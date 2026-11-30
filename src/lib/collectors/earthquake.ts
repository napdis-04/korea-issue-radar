// 기상청 지진통보문 — 공공데이터포털 "기상청_지진정보 조회서비스" (이용허락범위 제한 없음, 출처 기상청 표시)
//   https://apis.data.go.kr/1360000/EqkInfoService/getEqkMsg
// 진앙 위경도(lat, lon)를 주므로 지도에 그대로 찍는다. 국외 지진은 좌표를 버리고 피드에만 보낸다.
//
// 2026-11-30 실제 키로 확인: getEqkMsg, 최대 조회 기간 3일. 키는 DATA_GO_KR_SERVICE_KEY 와 같음.

import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import { kstYmd, parseKst } from "../time";
import { clean, encodeKey, fetchText, maskSecrets } from "./http";
import { CollectorError, type Collector, type RawEvent } from "./types";

const ENDPOINT = "https://apis.data.go.kr/1360000/EqkInfoService/getEqkMsg";
const PAGE_SIZE = 100;
const BACKFILL_MAX_PAGES = 10;
const MAX_LOOKBACK_DAYS = 3;

/** 한반도 주변(국내 지진 + 인근 해역). 이 밖이면 국외 지진으로 본다 */
const KOREA_BOX = { south: 32, north: 40, west: 123, east: 133 };

const Envelope = z.object({
  response: z.object({
    header: z.object({ resultCode: z.coerce.string(), resultMsg: z.string().optional() }),
    body: z
      .object({
        items: z.union([z.object({ item: z.union([z.array(z.unknown()), z.unknown()]) }), z.literal(""), z.null()]).optional(),
        totalCount: z.coerce.number().optional(),
      })
      .optional(),
  }),
});

const num = z.union([z.number(), z.string()]).transform((v) => (v === "" ? NaN : Number(v)));
const Item = z.looseObject({
  stnId: z.union([z.string(), z.number()]).optional(),
  tmFc: z.union([z.string(), z.number()]), // 발표시각 yyyyMMddHHmm
  tmSeq: z.union([z.string(), z.number()]).optional(),
  fcTp: z.union([z.string(), z.number()]).optional(), // 통보 종류
  tmEqk: z.union([z.string(), z.number()]).optional(), // 진앙시 yyyyMMddHHmmss
  lat: num.optional(),
  lon: num.optional(),
  mt: num.optional(), // 규모
  inT: z.union([z.string(), z.number()]).optional().nullable(), // 진도
  loc: z.string().optional().nullable(), // 진앙 위치
  dep: num.optional(), // 깊이 km (시범)
  rem: z.string().optional().nullable(), // 참고사항
});

function xmlErrorMessage(text: string): string | null {
  if (!text.trim().startsWith("<") && !text.includes("OpenAPI_ServiceResponse")) return null;
  try {
    if (text.trim().startsWith("{")) {
      const h = (JSON.parse(text) as { OpenAPI_ServiceResponse?: { cmmMsgHeader?: Record<string, unknown> } }).OpenAPI_ServiceResponse
        ?.cmmMsgHeader;
      if (h) return `${h.returnAuthMsg ?? h.errMsg ?? "오류"} (코드 ${h.returnReasonCode ?? "?"})`;
    }
    const doc = new XMLParser().parse(text) as Record<string, Record<string, Record<string, unknown>>>;
    const h = doc.OpenAPI_ServiceResponse?.cmmMsgHeader;
    if (h) return `${h.returnAuthMsg ?? h.errMsg ?? "오류"} (코드 ${h.returnReasonCode ?? "?"})`;
  } catch {
    /* ignore */
  }
  return text.trim().slice(0, 200);
}

export function isNearKorea(lat: number, lng: number): boolean {
  return lat >= KOREA_BOX.south && lat <= KOREA_BOX.north && lng >= KOREA_BOX.west && lng <= KOREA_BOX.east;
}

function serviceKey(): string {
  const v = process.env.EARTHQUAKE_SERVICE_KEY?.trim() || process.env.DATA_GO_KR_SERVICE_KEY?.trim();
  if (!v) throw new CollectorError("환경 변수 EARTHQUAKE_SERVICE_KEY 또는 DATA_GO_KR_SERVICE_KEY 가 설정되지 않았습니다.");
  return v;
}

async function fetchPage(key: string, page: number, from: string, to: string) {
  const url =
    `${ENDPOINT}?serviceKey=${encodeKey(key)}&dataType=JSON&pageNo=${page}&numOfRows=${PAGE_SIZE}` +
    `&fromTmFc=${from}&toTmFc=${to}`;
  const text = await fetchText(url);
  const err = xmlErrorMessage(text);
  if (err) throw new CollectorError(maskSecrets(`API 오류: ${err}`));
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new CollectorError(maskSecrets(`JSON 이 아닌 응답: ${text.trim().slice(0, 200)}`));
  }
  const parsed = Envelope.safeParse(json);
  if (!parsed.success) throw new CollectorError(`응답 형식이 예상과 다릅니다: ${parsed.error.issues[0]?.message ?? ""}`);
  const { header, body } = parsed.data.response;
  if (header.resultCode === "03") return null;
  if (header.resultCode !== "00") throw new CollectorError(`API 오류 ${header.resultCode}: ${header.resultMsg ?? ""}`);
  const raw = body?.items && typeof body.items === "object" ? body.items.item : [];
  const items = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return { items, totalCount: body?.totalCount ?? items.length };
}

export const earthquakeCollector: Collector = {
  provider: "kma_earthquake",
  label: "지진정보",
  requiredEnv: ["DATA_GO_KR_SERVICE_KEY"],

  async collect(now, options) {
    const key = serviceKey();
    const collectedAt = now.toISOString();
    // 기상청 지진 API 는 오늘 기준 3일 전까지만 조회된다 (더 이르면 오류 99) → 과거 채우기도 3일 전까지로 자른다
    const earliest = kstYmd(now, -MAX_LOOKBACK_DAYS);
    const from = options?.since ? (options.since < earliest ? earliest : options.since) : kstYmd(now, -1);
    const maxPages = options?.since ? BACKFILL_MAX_PAGES : 1;

    const items: unknown[] = [];
    for (let page = 1; page <= maxPages; page++) {
      const res = await fetchPage(key, page, from, kstYmd(now));
      if (!res) break;
      items.push(...res.items);
      if (items.length >= res.totalCount || res.items.length < PAGE_SIZE) break;
    }

    const events: RawEvent[] = [];
    let skippedCount = 0;
    for (const raw of items) {
      const r = Item.safeParse(raw);
      if (!r.success) {
        skippedCount++;
        continue;
      }
      const it = r.data;
      const lat = it.lat !== undefined && Number.isFinite(it.lat) ? it.lat : null;
      const lng = it.lon !== undefined && Number.isFinite(it.lon) ? it.lon : null;
      const domestic = lat !== null && lng !== null && isNearKorea(lat, lng);
      const mt = it.mt !== undefined && Number.isFinite(it.mt) ? it.mt : null;
      const loc = clean(it.loc);
      events.push({
        provider: "kma_earthquake",
        externalId: [it.stnId ?? "", String(it.tmFc), it.tmSeq ?? ""].join("-"),
        title: [mt !== null ? `규모 ${mt.toFixed(1)}` : null, "지진", loc].filter(Boolean).join(" · "),
        content: clean(it.rem),
        sourceUrl: null,
        occurredAt: parseKst(it.tmEqk),
        publishedAt: parseKst(it.tmFc),
        collectedAt,
        locationName: loc,
        latitude: domestic ? lat : null,
        longitude: domestic ? lng : null,
        rawPayload: raw,
      });
    }
    return { events, fetchedCount: items.length, skippedCount };
  },
};
