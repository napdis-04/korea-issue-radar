"use client";

import { BaseEdge, EdgeLabelRenderer, useInternalNode, type Edge, type EdgeProps, type InternalNode } from "@xyflow/react";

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

export default function FloatingEdge({ id, source, target, markerEnd, data }: EdgeProps<MindEdge>) {
  const s = useInternalNode(source);
  const t = useInternalNode(target);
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
    const bend = Math.min(80, len * 0.22);
    const cx = lx - (dy / len) * bend;
    const cy = ly + (dx / len) * bend;
    path = `M ${p1.x},${p1.y} Q ${cx},${cy} ${p2.x},${p2.y}`;
    lx = 0.25 * p1.x + 0.5 * cx + 0.25 * p2.x;
    ly = 0.25 * p1.y + 0.5 * cy + 0.25 * p2.y;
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
            ? { stroke: data?.highlight ? "#d24a12" : "#1f2a44", strokeWidth: data?.highlight ? 2.2 : 1.6, strokeDasharray: "6 4", opacity }
            : { stroke: "#b4bfcd", strokeWidth: 1.4, opacity }
        }
      />
      {relation && data?.label && (
        <EdgeLabelRenderer>
          <div
            className={`nodrag nopan pointer-events-none absolute whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[12.5px] font-semibold shadow-sm ${
              data.highlight ? "border-hot/40 bg-[#fff4ee] text-hot" : "border-line bg-white text-ink-2"
            }`}
            style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)`, opacity }}
          >
            {data.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
