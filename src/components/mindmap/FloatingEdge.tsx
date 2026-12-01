"use client";

import { BaseEdge, EdgeLabelRenderer, useInternalNode, useNodesStore, type Edge, type EdgeProps, type InternalNode } from "@xyflow/react";

export type MindEdgeData = { kind: "tree" | "relation"; label?: string; dim?: boolean; highlight?: boolean };
export type MindEdge = Edge<MindEdgeData, "floating">;

function center(n: InternalNode) {
  const w = n.measured.width ?? 0;
  const h = n.measured.height ?? 0;
  return { x: n.internals.positionAbsolute.x + w / 2, y: n.internals.positionAbsolute.y + h / 2, w, h };
}

/** 노드 사각형 경계와 중심선의 교점 */
function borderPoint(from: ReturnType<typeof center>, to: ReturnType<typeof center>, pad = 4) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return { x: from.x, y: from.y };
  const sx = (from.w / 2 + pad) / Math.abs(dx || 1e-9);
  const sy = (from.h / 2 + pad) / Math.abs(dy || 1e-9);
  const s = Math.min(sx, sy);
  return { x: from.x + dx * s, y: from.y + dy * s };
}

type Rect = { x1: number; y1: number; x2: number; y2: number };

/** 라벨 상자가 노드(카드)들과 겹치는 넓이 합 */
function overlapArea(r: Rect, rects: Rect[]): number {
  let sum = 0;
  for (const n of rects) {
    const w = Math.min(r.x2, n.x2) - Math.max(r.x1, n.x1);
    const h = Math.min(r.y2, n.y2) - Math.max(r.y1, n.y1);
    if (w > 0 && h > 0) sum += w * h;
  }
  return sum;
}

/** 라벨을 놓아 볼 곡선 위 위치들 (선 시작 쪽부터) */
const LABEL_TS = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.12, 0.88];

export default function FloatingEdge({ id, source, target, markerEnd, data }: EdgeProps<MindEdge>) {
  const s = useInternalNode(source);
  const t = useInternalNode(target);
  // 라벨이 카드를 가리지 않게 모든 노드 사각형을 본다 (관계선에만 필요)
  const nodeRects = useNodesStore((st) =>
    data?.kind === "relation" && data.label
      ? [...st.nodeLookup.values()]
          .map((n) => {
            const w = n.measured.width ?? 0;
            const h = n.measured.height ?? 0;
            const { x, y } = n.internals.positionAbsolute;
            return `${x},${y},${w},${h}`;
          })
          .join(";")
      : "",
  );
  if (!s || !t) return null;

  const sc = center(s);
  const tc = center(t);
  const relation = data?.kind === "relation";
  const p1 = borderPoint(sc, tc, relation ? 3 : 0);
  const p2 = borderPoint(tc, sc, relation ? 6 : 0);

  let path: string;
  let lx = (p1.x + p2.x) / 2;
  let ly = (p1.y + p2.y) / 2;
  if (relation) {
    // 트리 선과 겹치지 않도록 살짝 휘게
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy) || 1;
    // 기본은 살짝 휘게. 다른 분류끼리 이어져 직선이 가운데 브리핑 상자(원점)를 지나면, 상자를 피해 바깥쪽으로 크게 돌린다
    let nx = -dy / len;
    let ny = dx / len;
    let bend = Math.min(80, len * 0.22);
    const nearCenter = Math.hypot(lx, ly) < 260;
    if (nearCenter) {
      if (nx * lx + ny * ly < 0) {
        nx = -nx;
        ny = -ny;
      }
      // 이차 곡선의 꼭짓점은 제어점까지 거리의 절반만큼 나가므로 2배로 잡는다
      bend = Math.max(2 * (300 - (nx * lx + ny * ly)), len * 0.35);
    }
    const cx = lx + nx * bend;
    const cy = ly + ny * bend;
    path = `M ${p1.x},${p1.y} Q ${cx},${cy} ${p2.x},${p2.y}`;
    // 라벨은 곡선 위에서 카드와 가장 덜 겹치는 자리에 둔다 (시작 쪽부터 찾아 빈자리면 바로 결정)
    const at = (u: number) => ({
      x: (1 - u) * (1 - u) * p1.x + 2 * (1 - u) * u * cx + u * u * p2.x,
      y: (1 - u) * (1 - u) * p1.y + 2 * (1 - u) * u * cy + u * u * p2.y,
    });
    const rects: Rect[] = nodeRects
      ? nodeRects.split(";").map((v: string) => {
          const [x, y, w, h] = v.split(",").map(Number);
          return { x1: x, y1: y, x2: x + w, y2: y + h };
        })
      : [];
    const lw = (data?.label?.length ?? 0) * 12.5 + 18;
    const lh = 26;
    let best = { ...at(LABEL_TS[0]), area: Infinity };
    for (const u of LABEL_TS) {
      const p = at(u);
      const area = overlapArea({ x1: p.x - lw / 2, y1: p.y - lh / 2, x2: p.x + lw / 2, y2: p.y + lh / 2 }, rects);
      if (area < best.area) best = { ...p, area };
      if (area === 0) break;
    }
    lx = best.x;
    ly = best.y;
  } else {
    path = `M ${p1.x},${p1.y} L ${p2.x},${p2.y}`;
  }

  const opacity = data?.dim ? 0.18 : 1;
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={relation ? markerEnd : undefined}
        style={
          relation
            ? { stroke: data?.highlight ? "var(--color-hot)" : "var(--color-rel)", strokeWidth: data?.highlight ? 2.2 : 1.6, strokeDasharray: "6 4", opacity }
            : { stroke: "var(--color-tree)", strokeWidth: 1.4, opacity }
        }
      />
      {relation && data?.label && (
        <EdgeLabelRenderer>
          <div
            className={`nodrag nopan pointer-events-none absolute whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[12.5px] font-semibold shadow-sm ${
              data.highlight ? "border-hot/40 bg-card text-hot" : "border-line bg-card text-ink-2"
            }`}
            style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)`, opacity, zIndex: 1000 }}
          >
            {data.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
