// 환경부 홍수통제소 홍수예보 발령정보 — 한강홍수통제소 오픈 API (약관: 출처 표시 조건 자유이용)
//   https://api.hrfco.go.kr/{키}/fldfct/list/{yyyyMMdd}.json   (그날 발표된 홍수주의보·경보)
//   https://api.hrfco.go.kr/{키}/waterlevel/info.json          (수위 관측소 제원: 위경도 "도-분-초")
// 홍수예보는 관측소(지점) 단위로 나오므로 관측소 좌표를 붙여 지도에 찍는다.
//
// 2026-12-01 실제 키로 확인 (이 PC): 발령이 없으면 code "990"(검색된 자료 없음).
//   kind 값: 홍수주의보 발령 / 홍수주의보 변경발령 / 홍수주의보 해제 / 홍수경보 발령 / 홍수경보 변경발령 / 홍수경보 해제
//   키가 URL 경로에 들어가므로 오류 메시지는 maskSecrets 로 가린다.

import { z } from "zod";
import { kstYmd, parseKst } from "../time";
import { clean, fetchText, maskSecrets, parseJson, requireEnv } from "./http";
import { CollectorError, type Collector, type RawEvent } from "./types";

const BASE = "https://api.hrfco.go.kr";
/** 과거 채우기 최대 일수 (하루 1번 호출) */
const BACKFILL_MAX_DAYS = 31;

const Envelope = z.looseObject({
  code: z.coerce.string().optional(),
  message: z.string().optional(),
  content: z.array(z.unknown()).optional(),
});

const Item = z.looseObject({
  ancdt: z.coerce.string(), // 발표일시 yyyyMMddHHmm
  ancnm: z.string().optional().nullable(), // 발표자
  kind: z.string(), // 홍수주의보 발령 …
  no: z.string().optional().nullable(), // 홍수예보 제 2025-30 호
  obsnm: z.string().optional().nullable(), // 지점 이름
  rvrnm: z.string().optional().nullable(), // 강 이름
  sttnm: z.coerce.string().optional().nullable(), // 관측소 코드
  wrnaranm: z.string().optional().nullable(), // 주의 지역
});

const Station = z.looseObject({
  wlobscd: z.coerce.string(),
  obsnm: z.string().optional().nullable(),
  addr: z.string().optional().nullable(),
  lat: z.string().optional().nullable(),
  lon: z.string().optional().nullable(),
});

/** "36-14-51 " (도-분-초) → 36.2475. 해석할 수 없으면 null */
export function dmsToDeg(v: string | null | undefined): number | null {
  const m = String(v ?? "").trim().match(/^(\d{1,3})-(\d{1,2})-(\d{1,2}(?:\.\d+)?)$/);
  if (!m) return null;
  const deg = Number(m[1]) + Number(m[2]) / 60 + Number(m[3]) / 3600;
  return Number.isFinite(deg) ? Math.round(deg * 1e6) / 1e6 : null;
}

async function getJson(path: string): Promise<z.infer<typeof Envelope>> {
  const key = requireEnv("HRFCO_API_KEY");
  const text = await fetchText(`${BASE}/${encodeURIComponent(key)}/${path}`, { timeoutMs: 20_000 });
  if (text.trim().startsWith("<")) {
    // 인증 오류 등은 XML 로 온다 (<code>940</code><message>…</message>)
    const code = text.match(/<code>([^<]*)<\/code>/)?.[1] ?? "?";
    const msg = text.match(/<message>([^<]*)<\/message>/)?.[1] ?? text.trim().slice(0, 200);
    throw new CollectorError(maskSecrets(`API 오류 ${code}: ${msg}`));
  }
  const parsed = Envelope.safeParse(parseJson(text));
  if (!parsed.success) throw new CollectorError("응답 형식이 예상과 다릅니다.");
  const { code, message } = parsed.data;
  if (code && code !== "990" && code !== "0" && code !== "200") throw new CollectorError(maskSecrets(`API 오류 ${code}: ${message ?? ""}`));
  return parsed.data;
}

/** 관측소 좌표는 거의 바뀌지 않으므로 서버 인스턴스에서 6시간 재사용 */
let stationCache: { at: number; map: Map<string, { lat: number; lng: number; addr: string | null }> } | null = null;
const STATION_TTL_MS = 6 * 3600_000;

async function stations() {
  if (stationCache && Date.now() - stationCache.at < STATION_TTL_MS) return stationCache.map;
  const data = await getJson("waterlevel/info.json");
  const map = new Map<string, { lat: number; lng: number; addr: string | null }>();
  for (const raw of data.content ?? []) {
    const s = Station.safeParse(raw);
    if (!s.success) continue;
    const lat = dmsToDeg(s.data.lat);
    const lng = dmsToDeg(s.data.lon);
    if (lat !== null && lng !== null) map.set(s.data.wlobscd, { lat, lng, addr: clean(s.data.addr) });
  }
  stationCache = { at: Date.now(), map };
  return map;
}

export const floodCollector: Collector = {
  provider: "hrfco_flood",
  label: "홍수예보",
  requiredEnv: ["HRFCO_API_KEY"],

  async collect(now, options) {
    const collectedAt = now.toISOString();
    // 평소: 어제·오늘 / 과거 채우기: since 부터 오늘까지 (최대 31일)
    const days: string[] = [];
    for (let d = 0; d <= BACKFILL_MAX_DAYS; d++) {
      const ymd = kstYmd(now, -d);
      days.push(ymd);
      if (options?.since ? ymd <= options.since : d >= 1) break;
    }

    const items: unknown[] = [];
    for (const ymd of days) items.push(...((await getJson(`fldfct/list/${ymd}.json`)).content ?? []));

    const events: RawEvent[] = [];
    let skippedCount = 0;
    const map = items.length > 0 ? await stations() : new Map();
    for (const raw of items) {
      const r = Item.safeParse(raw);
      const publishedAt = r.success ? parseKst(r.data.ancdt) : null;
      if (!r.success || !publishedAt) {
        skippedCount++;
        continue;
      }
      const it = r.data;
      const st = it.sttnm ? map.get(it.sttnm) : undefined;
      const obs = clean(it.obsnm);
      events.push({
        provider: "hrfco_flood",
        externalId: [clean(it.no) ?? "", it.sttnm ?? "", it.kind, it.ancdt].join("|"),
        title: [obs, it.kind].filter(Boolean).join(" "),
        content: clean(it.wrnaranm),
        sourceUrl: null,
        occurredAt: publishedAt,
        publishedAt,
        collectedAt,
        locationName: obs ?? st?.addr ?? null,
        latitude: st?.lat ?? null,
        longitude: st?.lng ?? null,
        rawPayload: { ...(raw as object), stationAddr: st?.addr ?? null },
      });
    }
    return { events, fetchedCount: items.length, skippedCount };
  },
};
