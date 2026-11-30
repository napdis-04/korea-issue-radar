// 국가교통정보센터(ITS) 돌발상황정보 — 고속도로·국도·지방도·시군도의 사고, 고장, 공사, 재난, 기상
//   https://openapi.its.go.kr:9443/eventInfo  (월 1,000건 운영용 키 → 1시간에 1번 수집)
// 한 번 호출로 전국 현재 진행 중인 돌발상황 전체를 받는다. 좌표(coordX=경도, coordY=위도) 제공.
// 2026-11-30 실제 키로 확인: header.resultCode 0 = SUCCESS, body.items[] 필드
//   type, eventType, eventDetailType, startDate(yyyyMMddHHmmss), endDate, coordX, coordY, linkId, roadName, roadNo,
//   roadDrcType, lanesBlockType, lanesBlocked, message

import { z } from "zod";
import { parseKst } from "../time";
import { clean, fetchText, maskSecrets, requireEnv } from "./http";
import { CollectorError, type Collector, type RawEvent } from "./types";

const ENDPOINT = "https://openapi.its.go.kr:9443/eventInfo";
/** 전국 범위 (경도 124~132, 위도 33~39) */
const BOX = { minX: 124, maxX: 132, minY: 33, maxY: 39 };

const Envelope = z.object({
  header: z.object({ resultCode: z.coerce.number(), resultMsg: z.string().optional() }),
  body: z.object({ totalCount: z.coerce.number().optional(), items: z.array(z.unknown()).optional().nullable() }).optional().nullable(),
});

const Item = z.looseObject({
  type: z.string().optional().nullable(), // 고속도로 / 국도 / 지방도 / 시군도 / 기타
  eventType: z.string(), // 교통사고 / 공사 / 기상 / 재난 / 기타돌발 / 기타
  eventDetailType: z.string().optional().nullable(),
  startDate: z.union([z.string(), z.number()]),
  endDate: z.union([z.string(), z.number()]).optional().nullable(),
  coordX: z.union([z.string(), z.number()]),
  coordY: z.union([z.string(), z.number()]),
  linkId: z.union([z.string(), z.number()]).optional().nullable(),
  roadName: z.string().optional().nullable(),
  roadNo: z.union([z.string(), z.number()]).optional().nullable(),
  message: z.string().optional().nullable(),
});

export const itsCollector: Collector = {
  provider: "its_incident",
  label: "도로 돌발상황",
  requiredEnv: ["ITS_API_KEY"],

  async collect(now) {
    const key = requireEnv("ITS_API_KEY");
    const collectedAt = now.toISOString();
    const url =
      `${ENDPOINT}?apiKey=${encodeURIComponent(key)}&type=all&eventType=all` +
      `&minX=${BOX.minX}&maxX=${BOX.maxX}&minY=${BOX.minY}&maxY=${BOX.maxY}&getType=json`;
    // 월 호출 한도가 작아 재시도하지 않는다
    const text = await fetchText(url, { retries: 0 });

    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new CollectorError(maskSecrets(`JSON 이 아닌 응답: ${text.trim().slice(0, 200)}`));
    }
    const parsed = Envelope.safeParse(json);
    if (!parsed.success) throw new CollectorError(`응답 형식이 예상과 다릅니다: ${parsed.error.issues[0]?.message ?? ""}`);
    const { header, body } = parsed.data;
    if (header.resultCode !== 0) throw new CollectorError(maskSecrets(`API 오류 ${header.resultCode}: ${header.resultMsg ?? ""}`));

    const items = body?.items ?? [];
    const events: RawEvent[] = [];
    let skippedCount = 0;
    for (const raw of items) {
      const r = Item.safeParse(raw);
      if (!r.success) {
        skippedCount++;
        continue;
      }
      const it = r.data;
      const lng = Number(it.coordX);
      const lat = Number(it.coordY);
      const located = Number.isFinite(lat) && Number.isFinite(lng) && lat >= 32 && lat <= 40 && lng >= 123 && lng <= 133;
      const detail = clean(it.eventDetailType);
      const road = [clean(it.type), clean(it.roadName)].filter(Boolean).join(" ");
      events.push({
        provider: "its_incident",
        // 출처가 고유 ID를 주지 않으므로 링크·시작시각·종류로 만든다
        externalId: [it.linkId ?? "", String(it.startDate), it.eventType, detail ?? ""].join("|"),
        title: [it.eventType, detail, road].filter(Boolean).join(" · "),
        content: clean(it.message),
        sourceUrl: null,
        occurredAt: parseKst(it.startDate),
        publishedAt: parseKst(it.startDate),
        collectedAt,
        locationName: road || null,
        latitude: located ? lat : null,
        longitude: located ? lng : null,
        rawPayload: raw,
      });
    }
    return { events, fetchedCount: items.length, skippedCount };
  },
};
