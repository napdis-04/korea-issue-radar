// 지도에서 가까이 겹친 핀을 숫자 원 하나로 묶는다 (클라이언트·테스트 공용, 지도 라이브러리와 무관).
// 화면 픽셀 좌표를 받아, 점수 높은 이슈부터 반경 안의 이슈를 끌어모으는 단순한 방식.

import { markOf } from "./categories";
import { HOT_THRESHOLD, type Issue } from "./types";

export interface ScreenPoint {
  issue: Issue;
  x: number;
  y: number;
}

export interface Cluster {
  /** 묶인 이슈 (점수 높은 순). 1개면 일반 핀으로 그린다 */
  members: Issue[];
  /** 묶음 중심 (구성원 위경도 평균) */
  lat: number;
  lng: number;
}

/** 이 거리(px) 안의 핀은 묶는다 (핀 지름 28px — 반 이상 겹치면 누르기 어렵다) */
export const CLUSTER_RADIUS_PX = 34;

/**
 * 묶지 않는 이슈: 핫이슈(8.5+)는 깜빡이는 핀이 보여야 하고, 선택된 이슈는 위치를 보여 줘야 한다.
 */
export function keepAlone(i: Issue, selectedId: string | null): boolean {
  return i.id === selectedId || i.score >= HOT_THRESHOLD;
}

export function clusterPoints(points: ScreenPoint[], selectedId: string | null, radius = CLUSTER_RADIUS_PX): Cluster[] {
  const out: Cluster[] = [];
  const sorted = [...points].sort((a, b) => b.issue.score - a.issue.score || b.issue.publishedAt.localeCompare(a.issue.publishedAt));
  const used = new Set<string>();
  const r2 = radius * radius;
  for (const p of sorted) {
    if (used.has(p.issue.id)) continue;
    used.add(p.issue.id);
    if (keepAlone(p.issue, selectedId)) {
      out.push({ members: [p.issue], lat: p.issue.location!.lat, lng: p.issue.location!.lng });
      continue;
    }
    const members = [p.issue];
    for (const q of sorted) {
      if (used.has(q.issue.id) || keepAlone(q.issue, selectedId)) continue;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      if (dx * dx + dy * dy <= r2) {
        members.push(q.issue);
        used.add(q.issue.id);
      }
    }
    const lat = members.reduce((s, m) => s + m.location!.lat, 0) / members.length;
    const lng = members.reduce((s, m) => s + m.location!.lng, 0) / members.length;
    out.push({ members, lat, lng });
  }
  return out;
}

/** 숫자 원 HTML: 바깥 고리는 분류 구성 비율(원그래프), 가운데는 개수 */
export function clusterHtml(c: Cluster): string {
  const counts = new Map<string, number>();
  for (const m of c.members) {
    const color = markOf(m).color;
    counts.set(color, (counts.get(color) ?? 0) + 1);
  }
  let acc = 0;
  const stops = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([color, n]) => {
      const from = (acc / c.members.length) * 360;
      acc += n;
      const to = (acc / c.members.length) * 360;
      return `${color} ${from.toFixed(1)}deg ${to.toFixed(1)}deg`;
    })
    .join(", ");
  const n = c.members.length;
  const size = n >= 30 ? 46 : n >= 10 ? 40 : 34;
  const top = c.members[0];
  const label = `${top.title} 외 ${n - 1}건`.replaceAll('"', "&quot;");
  return `<div class="kir-cluster" style="--s:${size}px;--ring:conic-gradient(${stops})" title="${label}"><span>${n}</span></div>`;
}
