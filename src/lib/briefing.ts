// 데이터 접근 계층 (서버 전용). Supabase raw_events 를 읽어 화면용 브리핑으로 변환한다.
// service_role 키를 쓰므로 클라이언트 컴포넌트에서 import 하지 말 것.

import { buildBriefing, kstDate, kstDayRange, toKstIso, type RawEventRow } from "./official";
import { getSupabase } from "./store";
import type { CollectedAt, DailyBriefing, Provider } from "./types";

const PROVIDERS = ["safetydata_sms", "kma_warning", "kma_earthquake", "hrfco_flood", "airkorea_dust", "airkorea_air", "its_incident", "ex_incident", "utic_incident"];
/** 날짜 목록 계산용. 도로 돌발은 몇 달 전에 시작한 장기 공사가 섞여 있어 제외한다 */
const DATE_PROVIDERS = ["safetydata_sms", "kma_warning", "kma_earthquake", "hrfco_flood", "airkorea_dust"];
const PAGE = 1000;
const MAX_ROWS = 5000;
/** 날짜 선택 목록에 보여줄 최대 일수 */
const MAX_DAYS = 60;

export class DataUnavailableError extends Error {}

// ── 짧은 메모리 캐시 ──
// 공개 사이트에서 방문자가 몰려도 DB 조회는 서버 인스턴스당 짧은 간격에 한 번만 한다.
// 수집 주기가 5분이라 1분 캐시는 체감 지연이 없다. 지난 날짜는 바뀔 일이 적어 더 오래 둔다.
const TODAY_TTL_MS = 60_000;
const PAST_TTL_MS = 10 * 60_000;
const cache = new Map<string, { at: number; value: Promise<unknown> }>();

function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && now - hit.at < ttl) return hit.value as Promise<T>;
  const value = load();
  cache.set(key, { at: now, value });
  value.catch(() => cache.delete(key)); // 실패는 캐시하지 않는다
  if (cache.size > 100) cache.delete(cache.keys().next().value!);
  return value;
}

/** 방문 수집으로 새 데이터가 들어온 뒤, 이 인스턴스의 캐시를 비운다 */
export function clearBriefingCache(): void {
  cache.clear();
}

function db() {
  const client = getSupabase();
  if (!client) throw new DataUnavailableError("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 설정되지 않았습니다.");
  return client;
}

/** 데이터가 있는 가장 이른 날부터 오늘(KST)까지, 최신순 */
export function getAvailableDates(now = new Date()): Promise<string[]> {
  return cached(`dates:${kstDate(now)}`, TODAY_TTL_MS, () => loadDates(now));
}

async function loadDates(now: Date): Promise<string[]> {
  const { data, error } = await db()
    .from("raw_events")
    .select("published_at")
    .in("provider", DATE_PROVIDERS)
    .not("published_at", "is", null)
    .order("published_at", { ascending: true })
    .limit(1);
  if (error) throw new DataUnavailableError(`날짜 조회 실패: ${error.message}`);

  const today = kstDate(now);
  const first = data[0]?.published_at ? kstDate(data[0].published_at as string) : today;
  const dates: string[] = [];
  for (let d = today; d >= first && dates.length < MAX_DAYS; ) {
    dates.push(d);
    const prev = new Date(`${d}T12:00:00Z`);
    prev.setUTCDate(prev.getUTCDate() - 1);
    d = prev.toISOString().slice(0, 10);
  }
  return dates;
}

export async function getBriefing(date: string, now = new Date()): Promise<DailyBriefing> {
  const ttl = date === kstDate(now) ? TODAY_TTL_MS : PAST_TTL_MS;
  const [briefing, lastCollected] = await Promise.all([
    cached(`briefing:${date}`, ttl, () => loadBriefing(date, now)),
    getLastCollected(),
  ]);
  return { ...briefing, lastCollected };
}

/** 화면 상단 "마지막 수집" 표시에 쓰는 출처 */
const STATUS_PROVIDERS: Provider[] = ["safetydata_sms", "kma_warning", "kma_earthquake", "hrfco_flood", "airkorea_dust", "airkorea_air", "ex_incident", "its_incident", "utic_incident"];
const STATUS_TTL_MS = 30_000;

/** 출처별 마지막 수집 성공 시각. 수집 상태는 날짜와 상관없이 같으므로 따로 짧게 캐시한다 */
export function getLastCollected(): Promise<CollectedAt[]> {
  return cached("last-collected", STATUS_TTL_MS, async () =>
    Promise.all(
      STATUS_PROVIDERS.map(async (provider) => {
        const { data } = await db()
          .from("collection_logs")
          .select("finished_at")
          .eq("provider", provider)
          .eq("success", true)
          .order("finished_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        const at = (data?.finished_at as string | undefined) ?? null;
        return { provider, at: at ? toKstIso(at) : null };
      }),
    ),
  );
}

async function loadBriefing(date: string, now: Date): Promise<DailyBriefing> {
  const { from, to } = kstDayRange(date);
  const rows: RawEventRow[] = [];
  for (let offset = 0; offset < MAX_ROWS; offset += PAGE) {
    const { data, error } = await db()
      .from("raw_events")
      .select("id, provider, external_id, title, content, published_at, location_name, latitude, longitude, raw_payload, last_seen_at")
      .in("provider", PROVIDERS)
      .gte("published_at", from)
      .lt("published_at", to)
      .order("published_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (error) throw new DataUnavailableError(`데이터 조회 실패: ${error.message}`);
    rows.push(...(data as RawEventRow[]));
    if (data.length < PAGE) break;
  }
  // 도로 돌발은 끝나면 출처 목록에서 사라진다 → 출처별 마지막 수집에서 안 보인 사건은 '종료'로 본다
  const last = await getLastCollected().catch(() => [] as CollectedAt[]);
  return buildBriefing(date, rows, now, Object.fromEntries(last.map((l) => [l.provider, l.at])));
}
