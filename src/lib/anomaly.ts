// "평소보다 얼마나 많은가" (2026-12-12 사용자 요청 "추가 아이디어 1번"). 화면·서버 공용 계산 (DB 접근 없음).
//
// 고른 날(보통 오늘)의 이슈 수를 그 전 30일 평균과 시·도 × 분류별로 비교한다. 오늘은 아직 하루가 안 끝났으므로
// 평소 숫자도 "같은 시각까지"만 센다 (오후 3시면 지난 날들도 0~15시 이슈만).
// 수집을 중간에 시작했거나 PC 가 꺼져 빠진 날이 있는 출처는, 자료가 실제로 있는 날만으로 평균을 낸다 →
// "자료가 없던 날 = 0건"으로 잡혀 오늘이 급증처럼 보이는 일을 막는다. 자료가 7일 미만인 출처는 비교에서 뺀다.

import { isCounted, kindGroup } from "./statsFilters";
import type { StatsRow } from "./stats";
import type { Category, Provider } from "./types";

export const WINDOW_DAYS = 30;
const MIN_DAYS = 7;
/**
 * 수집만 되면 하루도 빠짐없이 자료가 생기는 출처 (교통 돌발·재난문자) — 자료가 있는 날만 센다 (PC 가 꺼져 수집이 빠진 날 제외).
 * 나머지(특보·지진·홍수·대기질)는 일이 없는 날도 있으므로 처음 자료가 생긴 날부터 기간 전체로 나눈다.
 */
const DAILY: Provider[] = ["safetydata_sms", "its_incident", "ex_incident", "utic_incident"];

export interface AnomalyItem {
  /** 시·도 (null = 전국 합계) */
  s: string | null;
  c: Category;
  today: number;
  /** 지난 날 같은 시각까지의 하루 평균 */
  avg: number;
  /** 가장 많은 재난 종류 */
  kind: string;
}

export interface AnomalyResult {
  date: string;
  /** 오늘이면 비교한 시각 (0~23, 이 시각대까지 포함). 지난 날이면 null (하루 전체) */
  untilHour: number | null;
  /** 실제로 비교에 쓴 지난 날 수 */
  windowDays: number;
  /** 평소보다 많은 시·도 × 분류 (많이 벗어난 순, 최대 8) */
  spikes: AnomalyItem[];
  /** 시·도 × 분류 전부 (오늘이나 평소가 있는 것) — 통계 화면의 시·도별 오늘 vs 평소 막대 (2026-12-20). 옛 응답엔 없음 */
  bySido?: AnomalyItem[];
  /** 분류별 전국 오늘 vs 평균 */
  national: AnomalyItem[];
  /** 전체 오늘 vs 평균 */
  total: { today: number; avg: number };
}

/** 오늘 이만큼은 돼야 "평소보다 많음" (가끔 1~2건 생기는 곳이 무한대 배로 뜨지 않게) */
export function isSpike(x: { today: number; avg: number }): boolean {
  return x.today >= 3 && x.today >= x.avg * 2 && x.today - x.avg >= 2;
}
/** 얼마나 벗어났나 (건수 차이를 평소 크기로 나눔 — 평소 1건 → 5건이 평소 40건 → 44건보다 큼) */
const strength = (x: { today: number; avg: number }) => (x.today - x.avg) / Math.sqrt(x.avg + 1);

/**
 * 평소 건수를 말로: 소수점 대신 "1건 미만" / "약 2건" (2026-12-20 사용자: "평소 0.9"의 소수점이 무슨 뜻인지 헷갈림)
 * withUnit=false 면 "1 미만" / "2" (좁은 칸용)
 */
export function usualText(avg: number, withUnit = true): string {
  if (avg < 1) return withUnit ? "1건 미만" : "1 미만";
  const n = Math.round(avg);
  return withUnit ? `약 ${n}건` : `${n}`;
}

/**
 * 건수가 적은 증가 (오늘 5건 미만). 평소 0.8건 → 3건이 "3.8배"로 떠서 큰일처럼 보였음 (2026-12-20 첫 방문 점검)
 * → 배수 대신 건수로 보여 주고, 통계 화면의 노란 "주의" 강조도 하지 않는다.
 */
export const isSmallSpike = (x: { today: number }) => x.today < 5;

/** 배수 표시: 평소가 거의 0이면 "평소 거의 없음", 건수가 적으면 "3건 (평소 1건)" */
export function ratioText(x: { today: number; avg: number }): string {
  if (isSmallSpike(x)) return `${x.today}건 (평소 ${usualText(x.avg)})`;
  if (x.avg < 0.3) return "평소 거의 없음";
  const r = x.today / x.avg;
  return `${r >= 10 ? Math.round(r) : r.toFixed(1)}배`;
}

/**
 * rows: 전체 기간 통계 행 (lib/stats getStats(0)). dates: 자료가 있는 날 (오래된 → 최근).
 * untilHour: 오늘처럼 하루가 덜 끝난 날이면 지금 시각(KST 0~23).
 */
export function computeAnomaly(
  rows: StatsRow[],
  dates: string[],
  date: string,
  untilHour: number | null,
  firstSeen: Partial<Record<Provider, string>> = {},
): AnomalyResult {
  const before = dates.filter((d) => d < date).slice(-WINDOW_DAYS);
  const inWindow = new Set(before);
  const counted = rows.filter(isCounted);
  // 출처별로 자료가 있는 날 (가벼운 행 포함 — 수집이 됐는지 보는 것이므로)
  const activeDays = new Map<Provider, Set<string>>();
  for (const r of rows) {
    if (!inWindow.has(r.d)) continue;
    let s = activeDays.get(r.p);
    if (!s) activeDays.set(r.p, (s = new Set()));
    s.add(r.d);
  }
  const daysOf = (p: Provider) =>
    DAILY.includes(p) ? (activeDays.get(p)?.size ?? 0) : before.filter((d) => !firstSeen[p] || d >= firstSeen[p]!).length;
  const usable = (p: Provider) => daysOf(p) >= MIN_DAYS;
  const inTime = (r: StatsRow) => untilHour === null || r.h <= untilHour; // 시각 모름(-1)은 양쪽 다 셈

  // 묶음 키 → { today, sum(출처별 평균의 합), kinds }
  type Acc = { s: string | null; c: Category; today: number; avg: number; kinds: Map<string, number> };
  const acc = new Map<string, Acc>();
  const get = (s: string | null, c: Category) => {
    const k = `${s ?? "*"}|${c}`;
    let a = acc.get(k);
    if (!a) acc.set(k, (a = { s, c, today: 0, avg: 0, kinds: new Map() }));
    return a;
  };
  let totalToday = 0;
  let totalAvg = 0;
  for (const r of counted) {
    if (!usable(r.p) || !inTime(r)) continue;
    if (r.d === date) {
      totalToday++;
      for (const a of [get(null, r.c), ...(r.s ? [get(r.s, r.c)] : [])]) {
        a.today++;
        a.kinds.set(kindGroup(r.k), (a.kinds.get(kindGroup(r.k)) ?? 0) + 1);
      }
    } else if (inWindow.has(r.d)) {
      const w = 1 / daysOf(r.p);
      totalAvg += w;
      get(null, r.c).avg += w;
      if (r.s) get(r.s, r.c).avg += w;
    }
  }
  const items = [...acc.values()].map(({ kinds, ...a }) => ({
    ...a,
    avg: Math.round(a.avg * 10) / 10,
    kind: [...kinds.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? "",
  }));
  return {
    date,
    untilHour,
    windowDays: before.length,
    spikes: items
      .filter((x) => x.s && isSpike(x))
      .sort((a, b) => strength(b) - strength(a))
      .slice(0, 8),
    national: items.filter((x) => !x.s).sort((a, b) => b.today - a.today),
    bySido: items.filter((x) => x.s && (x.today > 0 || x.avg >= 0.3)),
    total: { today: totalToday, avg: Math.round(totalAvg * 10) / 10 },
  };
}
