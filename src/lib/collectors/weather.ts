// 기상청 기상특보 통보문 — 공공데이터포털 "기상청_기상특보 조회서비스" (공공누리 제1유형, 출처표시)
// stnId=108(기상청 본청)의 전국 특보 통보문을 수집한다. 좌표 미제공 → latitude/longitude null.
//
// ✅ 2026-11-29 실제 키로 호출 확인: getWthrWrnMsg, JSON, 필드 stnId/tmFc/tmSeq/t1~t7/other/warFc

import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import { kstYmd, parseKst } from "../time";
import { clean, encodeKey, fetchText, maskSecrets, requireEnv } from "./http";
import { CollectorError, type Collector, type RawEvent } from "./types";

const ENDPOINT = "https://apis.data.go.kr/1360000/WthrWrnInfoService/getWthrWrnMsg";
const STN_ID = "108";
const PAGE_SIZE = 100;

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

const Item = z.looseObject({
  stnId: z.union([z.string(), z.number()]),
  tmFc: z.union([z.string(), z.number()]),
  tmSeq: z.union([z.string(), z.number()]),
  t1: z.string().optional().nullable(), // 제목
  t2: z.string().optional().nullable(), // 해당구역
  t3: z.string().optional().nullable(), // 발효시각
  t4: z.string().optional().nullable(), // 내용
  t6: z.string().optional().nullable(), // 특보발효현황
});

// 실제 응답 예 (2026-11-29 확인):
//   t2 = "(1) 강풍주의보 변경 : 제주도(제주시북부)\r\n(2) 대설주의보 해제 : 제주도(제주도산지)"
//   t3 = "(1) 강풍주의보 변경 : 2026년 11월 28일 22시 00분\r\n(2) ..."
//   t4 = "(1) 강풍주의보 변경\r\n  o 해제 예고: ..."  (해제만 있는 통보문은 빈 문자열)

/** "(n) 특보명 : 값" 줄들에서 값만 추출 */
function lineValues(text: string | null | undefined): string[] {
  if (!text) return [];
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:\(\d+\)|o)\s*[^:]*:\s*/, "").trim())
    .filter(Boolean);
}

/** 여러 특보의 발효시각 중 가장 이른 시각 (해석 가능한 것만) */
function earliestKst(text: string | null | undefined): string | null {
  const times = lineValues(text).map(parseKst).filter((v): v is string => !!v);
  return times.length ? times.sort()[0] : null;
}

function normalizeNewlines(s: string | null): string | null {
  return s ? s.replace(/\r\n/g, "\n") : s;
}

/** 공공데이터포털은 키 오류 시 JSON 요청에도 XML 오류를 돌려주는 경우가 있다. */
function xmlErrorMessage(text: string): string | null {
  if (!text.trim().startsWith("<")) return null;
  try {
    const doc = new XMLParser().parse(text) as Record<string, Record<string, Record<string, unknown>>>;
    const h = doc.OpenAPI_ServiceResponse?.cmmMsgHeader;
    if (h) return `${h.returnAuthMsg ?? h.errMsg ?? "오류"} (코드 ${h.returnReasonCode ?? "?"})`;
    const r = doc.response?.header;
    if (r) return `${r.resultMsg ?? "오류"} (코드 ${r.resultCode ?? "?"})`;
  } catch {
    /* ignore */
  }
  return text.trim().slice(0, 200);
}

const BACKFILL_MAX_PAGES = 20;
const MAX_LOOKBACK_DAYS = 6;

/** 통보문 한 페이지. 데이터 없음(03)이면 null */
async function fetchPage(key: string, page: number, from: string, to: string): Promise<{ items: unknown[]; totalCount: number } | null> {
  const url =
    `${ENDPOINT}?serviceKey=${encodeKey(key)}&dataType=JSON&pageNo=${page}&numOfRows=${PAGE_SIZE}` +
    `&stnId=${STN_ID}&fromTmFc=${from}&toTmFc=${to}`;
  const text = await fetchText(url);

  const xmlErr = xmlErrorMessage(text);
  if (xmlErr) throw new CollectorError(maskSecrets(`API 오류: ${xmlErr}`));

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

  const rawItems = body?.items && typeof body.items === "object" ? body.items.item : [];
  const items = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];
  return { items, totalCount: body?.totalCount ?? items.length };
}

export const weatherCollector: Collector = {
  provider: "kma_warning",
  label: "기상특보",
  requiredEnv: ["DATA_GO_KR_SERVICE_KEY"],

  async collect(now, options) {
    const key = requireEnv("DATA_GO_KR_SERVICE_KEY");
    const collectedAt = now.toISOString();
    // 기상청 API 는 오늘 기준 6일 전까지만 조회된다 (그보다 이르면 오류 99) → 과거 채우기는 6일 전까지로 자른다
    const earliest = kstYmd(now, -MAX_LOOKBACK_DAYS);
    const from = options?.since ? (options.since < earliest ? earliest : options.since) : kstYmd(now, -1);
    const maxPages = options?.since ? BACKFILL_MAX_PAGES : 1;

    const items: unknown[] = [];
    let totalCount = 0;
    for (let page = 1; page <= maxPages; page++) {
      const res = await fetchPage(key, page, from, kstYmd(now));
      if (!res) break; // NO_DATA
      items.push(...res.items);
      totalCount = res.totalCount;
      if (items.length >= totalCount || res.items.length < PAGE_SIZE) break;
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
      const tmFc = String(it.tmFc);
      events.push({
        provider: "kma_warning",
        externalId: `${it.stnId}-${tmFc}-${it.tmSeq}`,
        title: clean(it.t1) ?? "기상특보",
        content: normalizeNewlines(clean(it.t4)), // 해제 통보문 등 내용 없으면 null
        sourceUrl: null,
        occurredAt: earliestKst(it.t3),
        publishedAt: parseKst(tmFc),
        collectedAt,
        locationName: [...new Set(lineValues(it.t2))].join(" / ") || null,
        latitude: null,
        longitude: null,
        rawPayload: raw,
      });
    }

    if (totalCount > items.length) {
      // 평소(하루치)에 100건을 넘는 경우는 드물지만, 넘으면 로그에서 알 수 있게 남긴다
      console.warn(`[kma_warning] totalCount ${totalCount} > 받은 ${items.length}건`);
    }
    return { events, fetchedCount: items.length, skippedCount };
  },
};
