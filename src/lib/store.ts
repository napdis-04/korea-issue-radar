// Supabase 저장 계층 (서버 전용). service_role 키는 NEXT_PUBLIC_ 접두사 없이 서버에서만 읽는다.
// 원칙: 검증을 통과한 데이터만 upsert, 삭제는 하지 않는다. 실패 시 로그만 남긴다.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { maskSecrets } from "./collectors/http";
import { COLLECTORS } from "./collectors";
import { addressInText, geocodeAddress } from "./kakao";
import type { CollectorResult, Provider, RawEvent } from "./collectors/types";

export type Trigger = "schedule" | "manual" | "api";

export function getSupabase(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function toRow(e: RawEvent) {
  return {
    provider: e.provider,
    external_id: e.externalId,
    title: e.title,
    content: e.content,
    source_url: e.sourceUrl,
    occurred_at: e.occurredAt,
    published_at: e.publishedAt,
    // collected_at(최초 수집)·last_seen_at(마지막 확인)은 DB 시계로 기록한다.
    // 앱 서버 시계가 어긋나도 두 시각의 순서가 뒤집히지 않도록 (실측: PC 시계 약 45초 차이).
    location_name: e.locationName,
    latitude: e.latitude,
    longitude: e.longitude,
    raw_payload: e.rawPayload,
  };
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export interface SaveOutcome {
  inserted: number;
  updated: number;
  error: string | null;
}

/** 이벤트 upsert. 같은 (provider, external_id)는 갱신만 되고 새로 생기지 않는다. */
export async function saveEvents(db: SupabaseClient, provider: Provider, events: RawEvent[]): Promise<SaveOutcome> {
  // 한 응답 안의 중복 제거 (마지막 값 유지)
  const unique = [...new Map(events.map((e) => [e.externalId, e])).values()];
  if (unique.length === 0) return { inserted: 0, updated: 0, error: null };

  const existing = new Set<string>();
  const coords = new Map<string, { lat: number; lng: number }>();
  for (const ids of chunk(unique.map((e) => e.externalId), 200)) {
    const { data, error } = await db.from("raw_events").select("external_id, latitude, longitude").eq("provider", provider).in("external_id", ids);
    if (error) return { inserted: 0, updated: 0, error: maskSecrets(`기존 데이터 조회 실패: ${error.message}`) };
    for (const r of data) {
      existing.add(r.external_id as string);
      if (r.latitude !== null && r.longitude !== null) coords.set(r.external_id as string, { lat: r.latitude as number, lng: r.longitude as number });
    }
  }
  if (provider === "safetydata_sms") await locateSms(unique, existing, coords);

  for (const rows of chunk(unique.map(toRow), 500)) {
    const { error } = await db.from("raw_events").upsert(rows, { onConflict: "provider,external_id" });
    if (error) return { inserted: 0, updated: 0, error: maskSecrets(`저장 실패: ${error.message}`) };
  }
  const updated = unique.filter((e) => existing.has(e.externalId)).length;
  return { inserted: unique.length - updated, updated, error: null };
}

/** 한 번에 주소를 찾아 볼 새 재난문자 수 (과거 채우기 때 카카오 호출이 몰리지 않게) */
const GEOCODE_MAX = 30;

/**
 * 재난문자: 본문에 주소("남산면 서천리 28-5")가 있으면 그 자리 좌표를 붙인다 (2026-12-20).
 * 이미 저장된 문자는 예전에 찾은 좌표를 그대로 이어 쓴다 (수집기는 늘 null 을 주므로 덮어쓰지 않게).
 */
async function locateSms(events: RawEvent[], existing: Set<string>, coords: Map<string, { lat: number; lng: number }>) {
  const todo: RawEvent[] = [];
  for (const e of events) {
    const old = coords.get(e.externalId);
    if (old) {
      e.latitude = old.lat;
      e.longitude = old.lng;
    } else if (!existing.has(e.externalId) && todo.length < GEOCODE_MAX) todo.push(e);
  }
  await Promise.all(
    todo.map(async (e) => {
      const region = (e.locationName ?? "").split(",")[0].replace(/\s+전체$/, "").trim();
      const addr = addressInText(e.content ?? "");
      // 시·군·구까지 있는 문자만 (시·도 전체 문자는 같은 이름의 동네가 여럿일 수 있음)
      if (!addr || region.split(/\s+/).length < 2) return;
      const p = await geocodeAddress(region, addr);
      if (p) {
        e.latitude = p.lat;
        e.longitude = p.lng;
      }
    }),
  );
}

/** 수집 결과 저장 + 수집 로그 기록 */
export async function persistResult(db: SupabaseClient, result: CollectorResult, trigger: Trigger, runId: string): Promise<SaveOutcome> {
  const save = result.ok ? await saveEvents(db, result.provider, result.events) : { inserted: 0, updated: 0, error: null };
  const success = result.ok && !save.error;

  const { error } = await db.from("collection_logs").insert({
    run_id: runId,
    provider: result.provider,
    trigger,
    started_at: result.startedAt,
    finished_at: result.finishedAt,
    duration_ms: result.durationMs,
    success,
    fetched_count: result.fetchedCount,
    valid_count: result.events.length,
    skipped_count: result.skippedCount,
    inserted_count: save.inserted,
    updated_count: save.updated,
    source_latest_at: result.sourceLatestAt,
    error_message: result.error ?? save.error,
  });
  if (error) {
    return { ...save, error: [save.error, maskSecrets(`로그 기록 실패: ${error.message}`)].filter(Boolean).join(" / ") };
  }
  return save;
}

export interface ProviderStatus {
  provider: Provider;
  label: string;
  /** 필요한 환경 변수가 모두 있는지 (값은 노출하지 않음) */
  configured: boolean;
  lastRunAt: string | null;
  lastRunSuccess: boolean | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastDurationMs: number | null;
  lastFetchedCount: number | null;
  lastInsertedCount: number | null;
  sourceLatestAt: string | null;
  storedCount: number | null;
}

export async function getCollectorStatus(db: SupabaseClient): Promise<ProviderStatus[]> {
  return Promise.all(
    Object.values(COLLECTORS).map(async (c) => {
      const [last, lastOk, count] = await Promise.all([
        db.from("collection_logs").select("*").eq("provider", c.provider).order("started_at", { ascending: false }).limit(1).maybeSingle(),
        db
          .from("collection_logs")
          .select("finished_at, source_latest_at")
          .eq("provider", c.provider)
          .eq("success", true)
          .order("started_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        db.from("raw_events").select("id", { count: "exact", head: true }).eq("provider", c.provider),
      ]);
      const l = last.data;
      return {
        provider: c.provider,
        label: c.label,
        configured: c.requiredEnv.every((n) => !!process.env[n]?.trim()),
        lastRunAt: l?.started_at ?? null,
        lastRunSuccess: l ? Boolean(l.success) : null,
        lastSuccessAt: lastOk.data?.finished_at ?? null,
        lastError: l?.success ? null : (l?.error_message ?? null),
        lastDurationMs: l?.duration_ms ?? null,
        lastFetchedCount: l?.fetched_count ?? null,
        lastInsertedCount: l?.inserted_count ?? null,
        sourceLatestAt: lastOk.data?.source_latest_at ?? null,
        storedCount: count.count ?? null,
      };
    }),
  );
}
