// 실시간 대기질 "나쁨 이상" 측정소 — 공공데이터포털 한국환경공단 에어코리아 (키 = DATA_GO_KR_SERVICE_KEY)
//   대기오염정보  ArpltnInforInqireSvc/getCtprvnRltmMesureDnsty?sidoName=전국&ver=1.3  (전국 약 670곳의 최근 1시간 측정값)
//   측정소정보    MsrstnInfoInqireSvc/getMsrstnList                                  (측정소 위경도 dmX=위도, dmY=경도, 주소)
//
// 미세먼지(PM10)·초미세먼지(PM2.5) 1시간 등급(pm10Grade1h·pm25Grade1h, 3=나쁨 4=매우나쁨)이 나쁨 이상인 측정소만 저장한다.
// 한 측정소는 하루에 한 줄(externalId = 측정소|날짜) — 다시 나쁨이면 최근 측정값으로 덮어쓴다.
// 2026-12-01 20시 기준 674곳 중 110곳이 나쁨 이상 → 화면에서는 시·군·구 단위로 묶어 보여준다 (official.ts airIssues).

import { z } from "zod";
import { shortRegion } from "../regions";
import { encodeKey, fetchText, maskSecrets, parseJson, requireEnv } from "./http";
import { parseDustTime } from "./dust";
import { CollectorError, type Collector, type RawEvent } from "./types";

const BASE = "https://apis.data.go.kr/B552584";

/** 에어코리아 등급 기준 (㎍/㎥): 나쁨 PM10 81~150 · PM2.5 36~75, 매우나쁨 PM10 151+ · PM2.5 76+ */
export function airGrade(item: "PM10" | "PM25", value: number | null): number {
  if (value === null || !Number.isFinite(value)) return 0;
  const [bad, veryBad] = item === "PM10" ? [80, 150] : [35, 75];
  return value > veryBad ? 4 : value > bad ? 3 : value > (item === "PM10" ? 30 : 15) ? 2 : 1;
}

const Reading = z.looseObject({
  stationName: z.string(),
  sidoName: z.string().optional().nullable(),
  dataTime: z.string().nullable(),
  pm10Value: z.coerce.string().optional().nullable(),
  pm25Value: z.coerce.string().optional().nullable(),
  pm10Grade1h: z.coerce.string().optional().nullable(),
  pm25Grade1h: z.coerce.string().optional().nullable(),
});

const Station = z.looseObject({
  stationName: z.string(),
  addr: z.string().optional().nullable(),
  dmX: z.coerce.string().optional().nullable(),
  dmY: z.coerce.string().optional().nullable(),
});

async function getItems(path: string, opts?: { timeoutMs?: number; retries?: number }): Promise<unknown[]> {
  const key = requireEnv("DATA_GO_KR_SERVICE_KEY");
  const text = await fetchText(`${BASE}/${path}&serviceKey=${encodeKey(key)}`, opts);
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

/** 측정소 좌표·지역은 거의 바뀌지 않으므로 서버 인스턴스에서 6시간 재사용 */
let stationCache: { at: number; map: Map<string, { lat: number; lng: number; area: string }> } | null = null;
const STATION_TTL_MS = 6 * 3600_000;

/** "전북특별자치도 정읍시 영파동 232-1 …" → "전북 정읍시" (시·군·구까지) */
export function stationArea(addr: string | null | undefined): string {
  const tokens = String(addr ?? "").trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return "";
  const head = shortRegion(tokens[0]);
  // 세종처럼 시·군·구가 없으면 시도만
  const sgg = tokens[1] && /(시|군|구)$/.test(tokens[1]) ? tokens[1] : "";
  // "수원시 팔달구"처럼 구가 이어지면 시까지만 쓴다 (구 단위로 너무 잘게 나뉘지 않게)
  return [head, sgg].filter(Boolean).join(" ");
}

async function stations() {
  if (stationCache && Date.now() - stationCache.at < STATION_TTL_MS) return stationCache.map;
  const map = new Map<string, { lat: number; lng: number; area: string }>();
  for (const raw of await getItems("MsrstnInfoInqireSvc/getMsrstnList?returnType=json&numOfRows=1000&pageNo=1")) {
    const s = Station.safeParse(raw);
    if (!s.success) continue;
    const lat = Number(s.data.dmX);
    const lng = Number(s.data.dmY);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat > 30 && lng > 120) map.set(s.data.stationName, { lat, lng, area: stationArea(s.data.addr) });
  }
  stationCache = { at: Date.now(), map };
  return map;
}

const num = (v: string | null | undefined) => (v && v !== "-" && Number.isFinite(Number(v)) ? Number(v) : null);

export const airCollector: Collector = {
  provider: "airkorea_air",
  label: "실시간 대기질",
  requiredEnv: ["DATA_GO_KR_SERVICE_KEY"],

  async collect(now) {
    const collectedAt = now.toISOString();
    const items = await getItems("ArpltnInforInqireSvc/getCtprvnRltmMesureDnsty?returnType=json&numOfRows=1000&pageNo=1&sidoName=%EC%A0%84%EA%B5%AD&ver=1.3", {
      // 평소 2~3초(314KB)인데 가끔 서버가 15초 넘게 멈춰 10분 수집의 약 12%가 시간초과였음 (2026-12-10) → 20초 × 최대 3번
      timeoutMs: 20_000,
      retries: 2,
    });
    const map = await stations();

    const events: RawEvent[] = [];
    let skippedCount = 0;
    for (const raw of items) {
      const r = Reading.safeParse(raw);
      if (!r.success || !r.data.dataTime) {
        skippedCount++;
        continue;
      }
      const it = r.data;
      const dataTime = it.dataTime!;
      const pm10 = num(it.pm10Value);
      const pm25 = num(it.pm25Value);
      // 1시간 등급이 있으면 그대로, 없으면 농도로 계산
      const g10 = Number(it.pm10Grade1h) || airGrade("PM10", pm10);
      const g25 = Number(it.pm25Grade1h) || airGrade("PM25", pm25);
      if (Math.max(g10, g25) < 3) continue;
      const [d, t] = dataTime.split(" ");
      const publishedAt = parseDustTime(d, t);
      if (!publishedAt) {
        skippedCount++;
        continue;
      }
      const st = map.get(it.stationName);
      const ymd = new Date(new Date(publishedAt).getTime() + 9 * 3600_000).toISOString().slice(0, 10).replace(/-/g, "");
      events.push({
        provider: "airkorea_air",
        externalId: `${it.sidoName ?? ""}|${it.stationName}|${ymd}`,
        title: `${it.stationName} 대기질 ${Math.max(g10, g25) >= 4 ? "매우나쁨" : "나쁨"}`,
        content: null,
        sourceUrl: null,
        occurredAt: publishedAt,
        publishedAt,
        collectedAt,
        locationName: st?.area || it.sidoName || it.stationName,
        latitude: st?.lat ?? null,
        longitude: st?.lng ?? null,
        rawPayload: { ...(raw as object), area: st?.area ?? it.sidoName ?? "", g10, g25 },
      });
    }
    return { events, fetchedCount: items.length, skippedCount };
  },
};
