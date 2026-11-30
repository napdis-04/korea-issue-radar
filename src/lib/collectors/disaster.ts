// 행정안전부 긴급재난문자 — 재난안전데이터공유플랫폼 (DSSP-IF-00247)
// 이용조건: 공공누리 제3유형(출처표시·변경금지)으로 안내됨 → 본문(MSG_CN)은 가공하지 않고 원문 그대로 저장.
// 좌표를 제공하지 않으므로 latitude/longitude 는 null.
//
// 2026-11-30 실제 키로 확인: crtDt=YYYYMMDD 는 '그 날짜 이후 전체', CRT_DT 는 KST "YYYY/MM/DD HH:mm:ss",
// 응답은 body 배열 + totalCount. 필드명은 아래 Item 스키마와 일치.

import { z } from "zod";
import { kstYmd, parseKst } from "../time";
import { clean, encodeKey, fetchText, parseJson, requireEnv } from "./http";
import { CollectorError, type Collector, type RawEvent } from "./types";

const ENDPOINT = "https://www.safetydata.go.kr/V2/api/DSSP-IF-00247";
const PAGE_SIZE = 100;
const MAX_PAGES = 5;
/** 과거 데이터 채우기(--since)일 때 최대 페이지 (100건 × 50 = 5,000건) */
const BACKFILL_MAX_PAGES = 50;

const Envelope = z.object({
  header: z.object({
    resultCode: z.coerce.string(),
    resultMsg: z.string().optional().nullable(),
    errorMsg: z.string().optional().nullable(),
  }),
  body: z.unknown(),
  totalCount: z.coerce.number().optional().nullable(),
});

const Item = z.looseObject({
  SN: z.union([z.string(), z.number()]),
  MSG_CN: z.string().min(1),
  CRT_DT: z.string().optional().nullable(),
  RCPTN_RGN_NM: z.string().optional().nullable(),
  EMRG_STEP_NM: z.string().optional().nullable(),
  DST_SE_NM: z.string().optional().nullable(),
  REG_YMD: z.string().optional().nullable(),
});

function extractItems(body: unknown): unknown[] {
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    if (Array.isArray(b.items)) return b.items;
    const inner = (b.items as Record<string, unknown> | undefined)?.item;
    if (Array.isArray(inner)) return inner;
    if (inner && typeof inner === "object") return [inner];
  }
  return [];
}

export const disasterCollector: Collector = {
  provider: "safetydata_sms",
  label: "긴급재난문자",
  requiredEnv: ["SAFETYDATA_SERVICE_KEY"],

  async collect(now, options) {
    const key = requireEnv("SAFETYDATA_SERVICE_KEY");
    const collectedAt = now.toISOString();
    // 자정 직후 누락을 막기 위해 전날(KST)부터 조회
    const fromDate = options?.since ?? kstYmd(now, -1);
    const maxPages = options?.since ? BACKFILL_MAX_PAGES : MAX_PAGES;

    const events: RawEvent[] = [];
    let fetchedCount = 0;
    let skippedCount = 0;

    for (let page = 1; page <= maxPages; page++) {
      const url =
        `${ENDPOINT}?serviceKey=${encodeKey(key)}&returnType=json` +
        `&pageNo=${page}&numOfRows=${PAGE_SIZE}&crtDt=${fromDate}`;
      const parsed = Envelope.safeParse(parseJson(await fetchText(url)));
      if (!parsed.success) throw new CollectorError(`응답 형식이 예상과 다릅니다: ${parsed.error.issues[0]?.message ?? ""}`);

      const { header, body } = parsed.data;
      if (header.resultCode === "03") break; // 데이터 없음
      if (header.resultCode !== "00") {
        throw new CollectorError(`API 오류 ${header.resultCode}: ${header.errorMsg ?? header.resultMsg ?? ""}`);
      }

      const items = extractItems(body);
      fetchedCount += items.length;
      for (const raw of items) {
        const r = Item.safeParse(raw);
        if (!r.success) {
          skippedCount++;
          continue;
        }
        const it = r.data;
        const region = clean(it.RCPTN_RGN_NM);
        const kind = clean(it.DST_SE_NM);
        const step = clean(it.EMRG_STEP_NM);
        events.push({
          provider: "safetydata_sms",
          externalId: String(it.SN),
          title: [step, kind ?? "재난문자", region].filter(Boolean).join(" · "),
          content: it.MSG_CN, // 원문 그대로 (변경금지)
          sourceUrl: null,
          occurredAt: null,
          publishedAt: parseKst(it.CRT_DT),
          collectedAt,
          locationName: region,
          latitude: null,
          longitude: null,
          rawPayload: raw,
        });
      }
      if (items.length < PAGE_SIZE) break;
    }

    return { events, fetchedCount, skippedCount };
  },
};
