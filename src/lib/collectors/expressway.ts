// 한국도로공사 고속도로 공공데이터 포털 — 교통 돌발 정보 > 실시간 문자정보
//   https://data.ex.co.kr/openapi/burstInfo/realTimeSms  (키: EX_API_KEY)
// 국가교통정보센터(ITS)와 달리 클라우드(Vercel·GitHub)에서도 연결된다 (2026-11-30 GitHub 러너에서 확인).
// → PC 가 꺼져 있어도 고속도로 돌발상황은 공개 사이트가 직접 수집한다.
//
// 2026-11-30 실제 응답: { code:"SUCCESS", count, pageSize, realTimeSMSList:[...] }, 한 페이지 최대 99건
//   필드: accDate("2026.11.27"), accHour("14:27:38"), accType("사고"/"강풍"/"작업"/"이벤트/홍보"…), accProcessNM("진행"/"종료"),
//         roadNM, startEndTypeCode(방향), smsText, latitude, altitude(=경도, 이름이 이렇게 옴), seriesNM(일련번호), lateLength(정체길이)

import { z } from "zod";
import { parseKst } from "../time";
import { clean, fetchText, maskSecrets, requireEnv } from "./http";
import { CollectorError, type Collector, type RawEvent } from "./types";

const ENDPOINT = "https://data.ex.co.kr/openapi/burstInfo/realTimeSms";
const PAGE_SIZE = 99;
const MAX_PAGES = 5;

const Envelope = z.looseObject({
  code: z.string().optional(),
  message: z.string().optional().nullable(),
  count: z.coerce.number().optional(),
  realTimeSMSList: z.array(z.unknown()).optional().nullable(),
});

const Item = z.looseObject({
  seriesNM: z.union([z.string(), z.number()]),
  accDate: z.string(),
  accHour: z.string().optional().nullable(),
  accType: z.string(),
  accProcessNM: z.string().optional().nullable(),
  roadNM: z.string().optional().nullable(),
  startEndTypeCode: z.string().optional().nullable(),
  smsText: z.string().optional().nullable(),
  latitude: z.union([z.string(), z.number()]).optional().nullable(),
  altitude: z.union([z.string(), z.number()]).optional().nullable(),
});

export const expresswayCollector: Collector = {
  provider: "ex_incident",
  label: "고속도로 돌발",
  requiredEnv: ["EX_API_KEY"],

  async collect(now) {
    const key = requireEnv("EX_API_KEY");
    const collectedAt = now.toISOString();
    const items: unknown[] = [];
    let total = 0;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = `${ENDPOINT}?key=${encodeURIComponent(key)}&type=json&numOfRows=${PAGE_SIZE}&pageNo=${page}`;
      const text = await fetchText(url);
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        throw new CollectorError(maskSecrets(`JSON 이 아닌 응답: ${text.trim().slice(0, 200)}`));
      }
      const parsed = Envelope.safeParse(json);
      if (!parsed.success) throw new CollectorError(`응답 형식이 예상과 다릅니다: ${parsed.error.issues[0]?.message ?? ""}`);
      const { code, message, count, realTimeSMSList } = parsed.data;
      if (code && code !== "SUCCESS") throw new CollectorError(maskSecrets(`API 오류 ${code}: ${message ?? ""}`));
      const list = realTimeSMSList ?? [];
      items.push(...list);
      total = count ?? items.length;
      if (items.length >= total || list.length < PAGE_SIZE) break;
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
      const lat = Number(it.latitude);
      const lng = Number(it.altitude);
      const located = it.latitude != null && it.altitude != null && lat >= 32 && lat <= 40 && lng >= 123 && lng <= 133;
      const road = clean(it.roadNM);
      const when = parseKst(`${it.accDate} ${it.accHour ?? ""}`.trim());
      events.push({
        provider: "ex_incident",
        externalId: String(it.seriesNM),
        title: [it.accType, road && `${road}`, clean(it.startEndTypeCode)].filter(Boolean).join(" · "),
        content: clean(it.smsText),
        sourceUrl: null,
        occurredAt: when,
        publishedAt: when,
        collectedAt,
        locationName: road ? `고속도로 ${road}` : null,
        latitude: located ? lat : null,
        longitude: located ? lng : null,
        rawPayload: raw,
      });
    }
    return { events, fetchedCount: items.length, skippedCount };
  },
};
