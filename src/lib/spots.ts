// 대표 마커 압축 (Spatial Deduplication) — 화면에서 가까운 이슈들을 한 "거점"으로 묶고 대표 1개만 그린다.
// 현재 확대 단계의 화면 좌표(px)로 계산하므로, 확대·축소 어느 단계에서도 대표 마커끼리 radius 보다 가까워지지 않는다(겹침 0).
// 대표 고르는 순서: 긴급(8.5+) → 선택된 이슈 → 진행 중(종료 아님) → 점수 → 최신. 긴급이 하나라도 있는 구역은 반드시 긴급이 대표.

import { HOT_THRESHOLD, type Issue } from "./types";

export interface Spot {
  /** 지도에 그릴 대표 이슈 */
  rep: Issue;
  /** 이 거점에 묶인 이슈 전체 (대표 포함, 점수순) */
  members: Issue[];
}

const priority = (selectedId: string | null) => (a: Issue, b: Issue) =>
  Number(b.score >= HOT_THRESHOLD) - Number(a.score >= HOT_THRESHOLD) ||
  Number(b.id === selectedId) - Number(a.id === selectedId) ||
  Number(a.resolved) - Number(b.resolved) ||
  b.score - a.score ||
  b.publishedAt.localeCompare(a.publishedAt);

const byScore = (a: Issue, b: Issue) => b.score - a.score || b.publishedAt.localeCompare(a.publishedAt);

/**
 * @param project 이슈 → 현재 확대 단계의 화면 좌표(px)
 * @param radius 대표 마커끼리 최소 간격(px)
 */
export function buildSpots(
  issues: Issue[],
  project: (i: Issue) => { x: number; y: number },
  radius: number,
  selectedId: string | null = null,
): Spot[] {
  const spots: (Spot & { x: number; y: number })[] = [];
  const r2 = radius * radius;
  for (const issue of issues.filter((i) => i.location).sort(priority(selectedId))) {
    const p = project(issue);
    let best: (typeof spots)[number] | null = null;
    let bestD = r2;
    for (const s of spots) {
      const d = (s.x - p.x) ** 2 + (s.y - p.y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    if (best) best.members.push(issue);
    else spots.push({ rep: issue, members: [issue], x: p.x, y: p.y });
  }
  return spots.map(({ rep, members }) => ({ rep, members: members.sort(byScore) }));
}
