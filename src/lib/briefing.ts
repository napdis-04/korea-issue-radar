// 데이터 접근 계층 (서버 전용). Supabase raw_events 를 읽어 화면용 브리핑으로 변환한다.
// service_role 키를 쓰므로 클라이언트 컴포넌트에서 import 하지 말 것.

import { buildBriefing, kstDate, kstDayRange, type RawEventRow } from "./official";
import { getSupabase } from "./store";
import type { DailyBriefing } from "./types";

const PROVIDERS = ["safetydata_sms", "kma_warning"];
const PAGE = 1000;
const MAX_ROWS = 5000;
/** 날짜 선택 목록에 보여줄 최대 일수 */
const MAX_DAYS = 60;

export class DataUnavailableError extends Error {}

function db() {
  const client = getSupabase();
  if (!client) throw new DataUnavailableError("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 설정되지 않았습니다.");
  return client;
}

/** 데이터가 있는 가장 이른 날부터 오늘(KST)까지, 최신순 */
export async function getAvailableDates(now = new Date()): Promise<string[]> {
  const { data, error } = await db()
    .from("raw_events")
    .select("published_at")
    .in("provider", PROVIDERS)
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
  const { from, to } = kstDayRange(date);
  const rows: RawEventRow[] = [];
  for (let offset = 0; offset < MAX_ROWS; offset += PAGE) {
    const { data, error } = await db()
      .from("raw_events")
      .select("id, provider, external_id, title, content, published_at, location_name, raw_payload")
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
  return buildBriefing(date, rows, now);
}
