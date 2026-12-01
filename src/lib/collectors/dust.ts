// 미세먼지·초미세먼지 주의보/경보 발령 현황 — 공공데이터포털 "한국환경공단_에어코리아_미세먼지 경보 발령 현황"
//   https://apis.data.go.kr/B552584/UlfptcaAlarmInqireSvc/getUlfptcaAlarmInfo?year=2026
// 키는 DATA_GO_KR_SERVICE_KEY 와 같음 (2026-12-01 활용신청·호출 확인).
//
// 응답 한 건 = 발령 한 번 (해제되면 같은 건에 clearDate/clearTime 이 채워짐 → upsert 로 갱신).
//   districtName 시도("경기"), moveName 권역("북부권역", "김해·양산권역", "영동북부권역" …), itemCode PM10/PM25,
//   issueGbn 주의보/경보, issueDate "2026-02-22", issueTime "20:00", issueVal/clearVal 농도(㎍/㎥)
// 좌표가 없어 권역 이름으로 대략 위치를 정한다 (locateDustArea).

import { z } from "zod";
import { locateRegion, type Point } from "../regions";
import { kstYmd, parseKst } from "../time";
import { encodeKey, fetchText, maskSecrets, parseJson, requireEnv } from "./http";
import { CollectorError, type Collector, type RawEvent } from "./types";

const ENDPOINT = "https://apis.data.go.kr/B552584/UlfptcaAlarmInqireSvc/getUlfptcaAlarmInfo";
/** 평소에는 최근 2일 안에 발령된 건만 저장 (해제 갱신 포함) */
const RECENT_DAYS = 2;

const Item = z.looseObject({
  districtName: z.string(),
  moveName: z.string().optional().nullable(),
  itemCode: z.string(),
  issueGbn: z.string(),
  issueDate: z.string(),
  issueTime: z.string(),
  issueVal: z.coerce.string().optional().nullable(),
  clearDate: z.string().optional().nullable(),
  clearTime: z.string().optional().nullable(),
  clearVal: z.coerce.string().optional().nullable(),
  sn: z.coerce.string().optional().nullable(),
});

/** 시 경계 안의 권역은 조금만, 도 단위 권역은 크게 옮긴다 (도) */
const METRO = new Set(["서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종"]);
/** 통합 행정구역 등으로 시도 중심이 실제 도시와 먼 경우 */
const FIXED: Record<string, Point> = {
  "광주 광주권역": { lat: 35.16, lng: 126.85 },
  "인천 영종·영흥권역": { lat: 37.47, lng: 126.5 },
  // 인천 시 중심은 섬 때문에 서쪽 바다 쪽이라 방향 이동 대신 대표 구로
  "인천 동남부권역": { lat: 37.447, lng: 126.731 }, // 남동구
  "인천 서부권역": { lat: 37.545, lng: 126.676 }, // 서구
};

/** "날짜 시:분" → ISO. 해제 시각 "24:00" 은 다음 날 00:00 으로 */
export function parseDustTime(date: string | null | undefined, time: string | null | undefined): string | null {
  if (!date || !time) return null;
  const m = time.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  if (Number(m[1]) === 24) {
    const base = parseKst(`${date} 00:00`);
    return base ? new Date(new Date(base).getTime() + 86400_000).toISOString() : null;
  }
  return parseKst(`${date} ${time}`);
}

/**
 * 권역 → 대략 위치. ① 고정 표 ② 권역 이름 속 시·군("김해·양산" → 김해시) ③ 시도 중심에서 이름의 방향(동·서·남·북)으로 이동.
 * approx 는 ③처럼 실제 권역 경계가 아닌 짐작 위치일 때 true.
 */
export function locateDustArea(sido: string, moveName: string): { point: Point; approx: boolean } | null {
  const fixed = FIXED[`${sido} ${moveName}`];
  if (fixed) return { point: fixed, approx: false };
  const center = locateRegion(sido);
  if (!center) return null;
  const base = moveName.replace(/권역$|권$/, "");
  for (const token of base.split("·")) {
    for (const suffix of ["시", "군", "구"]) {
      const p = locateRegion(`${sido} ${token}${suffix}`);
      if (p && (p.lat !== center.lat || p.lng !== center.lng)) return { point: p, approx: false };
    }
  }
  // 방향만으로 된 이름("북부", "동남부", "영동북부")일 때만 옮긴다. "서울권역"의 '서' 같은 글자는 방향이 아님.
  // 강원 "영동"·"영서" 는 동·서 방향으로 본다
  if (!/^(영동|영서)?[동서남북중]{1,2}부?$/.test(base)) return { point: center, approx: false };
  const dir = base.replace(/^영동/, "동").replace(/^영서/, "서");
  const step = METRO.has(sido) ? 0.06 : 0.3;
  let lat = center.lat;
  let lng = center.lng;
  if (/북/.test(dir)) lat += step;
  if (/남/.test(dir)) lat -= step;
  if (/동/.test(dir)) lng += step * 1.2;
  if (/서/.test(dir)) lng -= step * 1.2;
  return { point: { lat: Math.round(lat * 1e4) / 1e4, lng: Math.round(lng * 1e4) / 1e4 }, approx: true };
}

async function fetchYear(year: string): Promise<unknown[]> {
  const key = requireEnv("DATA_GO_KR_SERVICE_KEY");
  const text = await fetchText(`${ENDPOINT}?serviceKey=${encodeKey(key)}&returnType=json&numOfRows=1000&pageNo=1&year=${year}`);
  const json = parseJson(text) as {
    response?: { header?: { resultCode?: string; resultMsg?: string }; body?: { items?: unknown[] } };
    OpenAPI_ServiceResponse?: { cmmMsgHeader?: { returnAuthMsg?: string; returnReasonCode?: string } };
  };
  const h = json.OpenAPI_ServiceResponse?.cmmMsgHeader;
  if (h) throw new CollectorError(maskSecrets(`API 오류: ${h.returnAuthMsg ?? "오류"} (코드 ${h.returnReasonCode ?? "?"})`));
  const code = json.response?.header?.resultCode;
  if (code && code !== "00" && code !== "03") throw new CollectorError(`API 오류 ${code}: ${json.response?.header?.resultMsg ?? ""}`);
  return json.response?.body?.items ?? [];
}

export const dustCollector: Collector = {
  provider: "airkorea_dust",
  label: "미세먼지 경보",
  requiredEnv: ["DATA_GO_KR_SERVICE_KEY"],

  async collect(now, options) {
    const collectedAt = now.toISOString();
    const today = kstYmd(now);
    const from = options?.since ?? kstYmd(now, -RECENT_DAYS);
    const years = [...new Set([from.slice(0, 4), today.slice(0, 4)])].sort();

    const items: unknown[] = [];
    for (const y of years) items.push(...(await fetchYear(y)));

    const events: RawEvent[] = [];
    let skippedCount = 0;
    for (const raw of items) {
      const r = Item.safeParse(raw);
      const publishedAt = r.success ? parseDustTime(r.data.issueDate, r.data.issueTime) : null;
      if (!r.success || !publishedAt) {
        skippedCount++;
        continue;
      }
      const it = r.data;
      if (it.issueDate.replace(/-/g, "") < from) continue;
      // 원본에 미래 날짜로 잘못 들어간 건이 있음 (2026-12-01 확인: 12-11 발령) → 1시간 넘게 미래면 제외
      if (new Date(publishedAt).getTime() > now.getTime() + 3600_000) {
        skippedCount++;
        continue;
      }
      const move = (it.moveName ?? "").trim() || it.districtName;
      const loc = locateDustArea(it.districtName, move);
      events.push({
        provider: "airkorea_dust",
        externalId: [it.issueDate, it.issueTime, it.itemCode, it.districtName, move].join("|"),
        title: `${it.districtName} ${move} ${it.itemCode === "PM25" ? "초미세먼지" : "미세먼지"} ${it.issueGbn}`,
        content: null,
        sourceUrl: null,
        occurredAt: publishedAt,
        publishedAt,
        collectedAt,
        locationName: `${it.districtName} ${move}`,
        latitude: loc?.point.lat ?? null,
        longitude: loc?.point.lng ?? null,
        rawPayload: { ...(raw as object), approxLocation: loc?.approx ?? true },
      });
    }
    return { events, fetchedCount: items.length, skippedCount };
  },
};
