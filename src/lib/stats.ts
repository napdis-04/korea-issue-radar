// 재난 통계 (서버 전용, 2026-12-03 마인드맵 대신). 날짜별 브리핑(지도·타임라인과 같은 이슈)을 모아
// 화면이 직접 세기 좋게 짧은 행으로 보낸다. 분류·HOT 필터는 화면에서 적용한다.

import { timeUnknown } from "./format";
import { getAvailableDates, getBriefing } from "./briefing";
import type { Category, Issue, Provider } from "./types";

/** 시·도 짧은 이름 (지역 순위는 시·도로 시작하는 이슈만 — "고속도로 ○○선", "해상" 등은 순위에서 빠짐) */
const SIDO = new Set([
  "서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "경기", "강원",
  "충북", "충남", "전북", "전남", "전남광주", "경북", "경남", "제주",
]);

export interface StatsRow {
  /** 날짜 YYYY-MM-DD */
  d: string;
  /** 처음 생긴 시각(KST) 0~23 */
  h: number;
  c: Category;
  p: Provider;
  /** 재난 종류 (교통사고, 강풍주의보 …) */
  k: string;
  /** 시·도 (없으면 null) */
  s: string | null;
  /** 시·군·구 "경기 의정부시" (없으면 null) */
  g: string | null;
  /** 점수 */
  v: number;
}

export interface StatsData {
  /** 오래된 날 → 최근 */
  dates: string[];
  rows: StatsRow[];
  /** 출처별 첫 자료일 (YYYY-MM-DD, 전체 기간 기준). 일별 그래프에 "이날부터 자료 추가" 표시용 */
  firstSeen: Partial<Record<Provider, string>>;
  generatedAt: string;
}

function placeOf(i: Issue): { s: string | null; g: string | null } {
  const t = i.regionLabel.trim().split(/\s+/);
  if (!SIDO.has(t[0])) return { s: null, g: null };
  const g = t[1] && /[시군구]$/.test(t[1]) ? `${t[0]} ${t[1]}` : null;
  return { s: t[0], g };
}

function toRow(i: Issue): StatsRow {
  const { s, g } = placeOf(i);
  // 시각은 처음 생긴 때 (publishedAt 은 마지막 갱신 — 대기질은 밤 11시까지 매시간 갱신돼 23시로 몰림)
  const first = i.messages.reduce((m, x) => (x.sentAt < m ? x.sentAt : m), i.publishedAt);
  // 시각을 모르는 국가교통정보센터 자료(0시로 옴)는 시간대 그래프에서 빼려고 -1
  return { d: i.date, h: timeUnknown(first, i.provider) ? -1 : Number(first.slice(11, 13)) || 0, c: i.category, p: i.provider, k: i.kind || "기타", s, g, v: i.score };
}

/** 날마다 자료가 들어오는 출처만 "이날부터 추가" 표시 대상 (지진·홍수·미세먼지 주의보처럼 드문 출처는 첫 건 날짜가 수집 시작일이 아님) */
const DAILY_PROVIDERS: Provider[] = ["safetydata_sms", "kma_warning", "its_incident", "ex_incident", "utic_incident", "airkorea_air"];

/** 최근 days 일 (오늘 포함). 0 이면 데이터가 있는 전체 기간 */
export async function getStats(days: number): Promise<StatsData> {
  const all = (await getAvailableDates()).slice().reverse(); // 오래된 날 → 최근
  const briefings = await Promise.all(all.map((d) => getBriefing(d)));
  const allRows = briefings.flatMap((b) => b.issues.filter((i) => !i.preventive && !i.test).map(toRow));
  // 출처별 첫 자료일 (전체 기간 기준)
  const firstSeen: Partial<Record<Provider, string>> = {};
  for (const r of allRows) if (DAILY_PROVIDERS.includes(r.p) && (!firstSeen[r.p] || r.d < firstSeen[r.p]!)) firstSeen[r.p] = r.d;
  const dates = days > 0 ? all.slice(-days) : all;
  const from = dates[0];
  return { dates, rows: allRows.filter((r) => r.d >= from), firstSeen, generatedAt: new Date().toISOString() };
}