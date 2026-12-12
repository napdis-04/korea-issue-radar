// 공개 "데이터 수집 현황" 페이지용 집계 (서버 전용). 오류 문구·키 설정 여부 같은 운영 정보는 내보내지 않는다.

import { COLLECTORS } from "./collectors";
import { SOURCES } from "./sources";
import { getSupabase } from "./store";
import type { Provider } from "./types";

/** 출처별 수집 경로와, 이보다 오래 성공이 없으면 "지연"으로 볼 시간(분)
 *  (2026-12-12 Vercel 예약 수집 반영: 무료 요금제라 15분 예약이 실제 15~30분 간격 → 재난문자·특보·지진 지연 기준 30→45분) */
const ROUTE: Record<Provider, { how: string; staleMin: number }> = {
  safetydata_sms: { how: "서버 예약 15~30분 · 방문 시 5분 · 운영 PC 10분 (켜져 있을 때)", staleMin: 45 },
  kma_warning: { how: "서버 예약 15~30분 · 방문 시 5분 · 운영 PC 10분 (켜져 있을 때)", staleMin: 45 },
  kma_earthquake: { how: "서버 예약 15~30분 · 방문 시 5분 · 운영 PC 10분 (켜져 있을 때)", staleMin: 45 },
  hrfco_flood: { how: "서버 예약 15~30분 · 방문 시 10분", staleMin: 60 },
  airkorea_dust: { how: "서버 예약 15~30분 · 방문 시 10분", staleMin: 60 },
  airkorea_air: { how: "서버 예약 15~30분 · 방문 시 15분", staleMin: 60 },
  ex_incident: { how: "서버 예약 15~30분 · 방문 시 10분", staleMin: 60 },
  its_incident: { how: "운영 PC 1시간 (PC 가 켜져 있을 때만)", staleMin: 150 },
  utic_incident: { how: "운영 PC 1시간 (PC 가 켜져 있을 때만)", staleMin: 150 },
};

export type HealthState = "ok" | "stale" | "failed" | "none";

export interface SourceStatus {
  provider: Provider;
  label: string;
  credit: string;
  how: string;
  state: HealthState;
  lastSuccessAt: string | null;
  runs24h: number;
  ok24h: number;
  new24h: number;
  stored: number | null;
  /** 지난 24시간을 1시간 칸으로: 성공 있음 / 실패만 / 실행 없음 (오래된 칸부터) */
  hours: ("ok" | "fail" | "none")[];
}

export interface PublicStatus {
  checkedAt: string;
  sources: SourceStatus[];
}

const HOUR = 3_600_000;

export async function getPublicStatus(now = new Date()): Promise<PublicStatus | null> {
  const db = getSupabase();
  if (!db) return null;
  const since = new Date(now.getTime() - 24 * HOUR).toISOString();
  const order: Provider[] = Object.keys(ROUTE) as Provider[];
  const collectors = Object.values(COLLECTORS);

  const sources = await Promise.all(
    order.map(async (provider): Promise<SourceStatus> => {
      const label = collectors.find((c) => c.provider === provider)?.label ?? provider;
      const [logs, lastOk, last, count] = await Promise.all([
        db.from("collection_logs").select("started_at, success, inserted_count").eq("provider", provider).gte("started_at", since).limit(2000),
        db.from("collection_logs").select("finished_at").eq("provider", provider).eq("success", true).order("started_at", { ascending: false }).limit(1).maybeSingle(),
        db.from("collection_logs").select("success").eq("provider", provider).order("started_at", { ascending: false }).limit(1).maybeSingle(),
        db.from("raw_events").select("id", { count: "exact", head: true }).eq("provider", provider),
      ]);
      const rows = (logs.data ?? []) as { started_at: string; success: boolean; inserted_count: number | null }[];
      const hours: SourceStatus["hours"] = Array.from({ length: 24 }, () => "none");
      for (const r of rows) {
        const idx = 23 - Math.floor((now.getTime() - Date.parse(r.started_at)) / HOUR);
        if (idx < 0 || idx > 23) continue;
        if (r.success) hours[idx] = "ok";
        else if (hours[idx] === "none") hours[idx] = "fail";
      }
      const lastSuccessAt = (lastOk.data?.finished_at as string | undefined) ?? null;
      const lastFailed = last.data ? !last.data.success : false;
      const fresh = lastSuccessAt !== null && now.getTime() - Date.parse(lastSuccessAt) <= ROUTE[provider].staleMin * 60_000;
      const state: HealthState = !last.data ? "none" : lastFailed && !fresh ? "failed" : fresh ? "ok" : "stale";
      return {
        provider,
        label,
        credit: SOURCES[provider].credit,
        how: ROUTE[provider].how,
        state,
        lastSuccessAt,
        runs24h: rows.length,
        ok24h: rows.filter((r) => r.success).length,
        new24h: rows.reduce((s, r) => s + (r.inserted_count ?? 0), 0),
        stored: count.count ?? null,
        hours,
      };
    }),
  );
  return { checkedAt: now.toISOString(), sources };
}
