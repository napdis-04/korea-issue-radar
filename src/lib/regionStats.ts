// 행정구역별 이슈 집계 → 네온 지역 색칠(코로플레스) 단계.
// 위치 있는 이슈는 경계 안인지(점-다각형), 위치 없는 이슈(넓은 특보 등)는 지역 이름으로 (regionSelect.issueInRegion).

import { issueInRegion, toSelected, type RegionFeature, type RegionLevel } from "./regionSelect";
import { HOT_THRESHOLD, type Issue } from "./types";

/** hot = 8.5점 이상 · warn = 7.0~8.4 · calm = 7.0 미만 · none = 진행 중 이슈 없음 */
export type Tier = "hot" | "warn" | "calm" | "none";

export interface RegionStat {
  /** 이 지역 이슈 수 (종료 포함) */
  count: number;
  /** 진행 중(종료 아님) 이슈 수 */
  active: number;
  /** 진행 중 이슈 최고 점수 (없으면 0) */
  max: number;
  /** 진행 중 이슈 평균 점수 (없으면 0) */
  avg: number;
  tier: Tier;
}

export const WARN_THRESHOLD = 7.0;

/** 지역 네온 색칠을 켤지 (2026-12-03 사용자 요청으로 끔). 끄면 모든 지역이 '이슈 없음' 모양(어두운 바탕·옅은 경계)이고
 *  범례의 '지역 색' 줄도 숨김. 툴팁·누르기·지역 고르기는 그대로. 다시 켜려면 true */
export const NEON_FILL = false;

export function tierOf(max: number, active: number): Tier {
  if (active === 0) return "none";
  if (max >= HOT_THRESHOLD) return "hot";
  if (max >= WARN_THRESHOLD) return "warn";
  return "calm";
}

export function regionStats(features: RegionFeature[], level: RegionLevel, issues: Issue[]): Map<string, RegionStat> {
  const out = new Map<string, RegionStat>();
  for (const f of features) {
    const r = toSelected(f, level);
    const inside = issues.filter((i) => issueInRegion(i, r));
    const live = inside.filter((i) => !i.resolved);
    const max = live.reduce((m, i) => Math.max(m, i.score), 0);
    const avg = live.length ? live.reduce((s, i) => s + i.score, 0) / live.length : 0;
    out.set(f.properties.code, { count: inside.length, active: live.length, max, avg, tier: tierOf(max, live.length) });
  }
  return out;
}
