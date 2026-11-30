// 경찰청 도시교통정보센터(UTIC) 교통돌발정보
// 인증: 키 + 신청 IP. 출처 표기 의무: 『경찰청 도시교통정보센터(UTIC)』 제공 교통정보.
// 응답: XML <result><record>…</record></result>
//
// ⚠️ 좌표계는 문서에 명시되어 있지 않음(샘플상 WGS84 경위도로 보임).
//    국내 범위를 벗어난 좌표는 저장하지 않고 null 처리한다. 실제 응답으로 확정할 것.

import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import { parseKst } from "../time";
import { clean, encodeKey, fetchText, maskSecrets, requireEnv } from "./http";
import { CollectorError, type Collector, type RawEvent } from "./types";

const ENDPOINT = "http://www.utic.go.kr/guide/imsOpenData.do";

// 대한민국 영역(독도·마라도 포함) — 이 범위 밖 좌표는 근거 불충분으로 간주
const KOREA = { latMin: 32.8, latMax: 38.9, lngMin: 124.0, lngMax: 132.0 };

const Record_ = z.looseObject({
  incidentId: z.string().min(1),
  incidentTitle: z.string().optional(),
  incidenteTypeCd: z.string().optional(),
  incidenteSubTypeCd: z.string().optional(),
  addressJibun: z.string().optional(),
  addressNew: z.string().optional(),
  roadName: z.string().optional(),
  lane: z.string().optional(),
  controlType: z.string().optional(),
  locationDataX: z.string().optional(),
  locationDataY: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  updateDate: z.string().optional(),
  important: z.string().optional(),
});

const parser = new XMLParser({
  ignoreAttributes: true,
  parseTagValue: false, // 모든 값을 문자열로 유지 (ID 앞자리 0 보존)
  trimValues: true,
  isArray: (name) => name === "record",
});

function coord(xs: string | undefined, ys: string | undefined): { lat: number | null; lng: number | null } {
  const lng = Number(xs);
  const lat = Number(ys);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { lat: null, lng: null };
  if (lat < KOREA.latMin || lat > KOREA.latMax || lng < KOREA.lngMin || lng > KOREA.lngMax) return { lat: null, lng: null };
  return { lat, lng };
}

export const trafficCollector: Collector = {
  provider: "utic_incident",
  label: "UTIC 교통돌발정보",
  requiredEnv: ["UTIC_API_KEY"],

  async collect(now) {
    const key = requireEnv("UTIC_API_KEY");
    const collectedAt = now.toISOString();
    const xml = await fetchText(`${ENDPOINT}?key=${encodeKey(key)}`, { timeoutMs: 20_000 });

    let doc: Record<string, unknown>;
    try {
      doc = parser.parse(xml) as Record<string, unknown>;
    } catch {
      throw new CollectorError(maskSecrets(`XML 해석 실패: ${xml.trim().slice(0, 200)}`));
    }
    const result = doc.result as Record<string, unknown> | "" | undefined;
    if (result === undefined) {
      // 인증 실패 등은 다른 형식으로 오는 경우가 많음
      throw new CollectorError(maskSecrets(`예상하지 못한 응답: ${xml.trim().slice(0, 200)}`));
    }
    const records = (result && Array.isArray(result.record) ? result.record : []) as unknown[];

    const events: RawEvent[] = [];
    let skippedCount = 0;
    for (const raw of records) {
      const r = Record_.safeParse(raw);
      if (!r.success) {
        skippedCount++;
        continue;
      }
      const it = r.data;
      const { lat, lng } = coord(it.locationDataX, it.locationDataY);
      const road = clean(it.roadName);
      const details = [
        road && `도로: ${road}`,
        clean(it.lane) && `차선: ${clean(it.lane)}`,
        clean(it.controlType) && `통제: ${clean(it.controlType)}`,
      ].filter(Boolean);

      events.push({
        provider: "utic_incident",
        externalId: it.incidentId,
        title: clean(it.incidentTitle) ?? (road ? `${road} 돌발상황` : "교통 돌발상황"),
        content: details.length ? details.join(" / ") : null,
        sourceUrl: null,
        occurredAt: parseKst(it.startDate),
        publishedAt: parseKst(it.updateDate),
        collectedAt,
        locationName: clean(it.addressNew) ?? clean(it.addressJibun) ?? road,
        latitude: lat,
        longitude: lng,
        rawPayload: raw,
      });
    }

    return { events, fetchedCount: records.length, skippedCount };
  },
};
