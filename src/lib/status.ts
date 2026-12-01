// 공개 "데이터 수집 현황" 페이지용 집계 (서버 전용). 오류 문구·키 설정 여부 같은 운영 정보는 내보내지 않는다.

import { COLLECTORS } from "./collectors";
import { SOURCES } from "./sources";
import { getSupabase } from "./store";
import type { Provider } from "./types";

/** 출처별 수집 경로와, 이보다 오래 성공이 없으면 "지연"으로 볼 시간(분) */
const ROUTE: Record<Provider, { how: string; staleMin: number; needsPc?: boolean }> = {
  safetydata_sms: { how: "GitHub 예약 5분 · 사이트 서버 5분", staleMin: 30 },
  kma_warning: { how: "GitHub 예약 5분 · 사이트 서버 5분", staleMin: 30 },
  kma_earthquake: { how: "GitHub 예약 5분 · 사이트 서버 5분", staleMin: 30 },
  hrfco_flood: { how: "사이트 서버 10분 (방문 시)", staleMin: 60 },
  airkorea_dust: { how: "사이트 서버 10분 (방문 시)", staleMin: 60 },
  airkorea_air: { how: "사이트 서버 15분 (방문 시)", staleMin: 60 },
  ex_incident: { how: "사이트 서버 10분 (방문 시)", staleMin: 60 },
  // 클라우드에서 접속이 막히거나(ITS) 키가 이 PC IP 에 묶여(UTIC) 운영 PC 가 켜져 있어야만 수집된다
  its_incident: { how: "운영 PC 1시간 (작업 스케줄러)", staleMin: 150, needsPc: true },
  utic_incident: { how: "운영 PC 1시간 (작업 스케줄러)", staleMin: 150, needsPc: true },
};

export type HealthState = "ok" | "stale" | "failed" | "none";

export interface SourceStatus {
  provider: Provider;
  label: string;
  credit: string;
  how: string;
  /** 운영 PC 가 켜져 있어야만 수집되는 출처 */
  needsPc: boolean;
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
        needsPc: ROUTE[provider].needsPc === true,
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
