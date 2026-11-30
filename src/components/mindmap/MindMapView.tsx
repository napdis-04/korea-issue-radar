"use client";

import "@xyflow/react/dist/style.css";
import { Background, Controls, MarkerType, ReactFlow, useEdgesState, useNodesState } from "@xyflow/react";
import { useEffect, useMemo } from "react";
import { CATEGORY_ORDER } from "@/lib/categories";
import { isHot } from "@/lib/format";
import type { DailyBriefing, Issue } from "@/lib/types";
import FloatingEdge, { type MindEdge } from "./FloatingEdge";
import { nodeTypes, type MindNode } from "./nodes";

const edgeTypes = { floating: FloatingEdge };

const SIZE = { briefing: [340, 170], category: [200, 56], issue: [290, 86] } as const;
const CAT_R = 250;
/** 이슈는 두 겹의 원에 번갈아 배치 (이웃한 노드가 다른 원에 오도록) */
const ISSUE_R = [550, 740];
const SPREAD_DEG = 24;
/** 한 분류의 이슈가 차지할 최대 각도 (실제로는 분류 간 간격에서 20°를 뺀 값과 비교해 작은 쪽) */
const MAX_FAN_DEG = 150;
/** 분류마다 중요도 상위 몇 건까지 그릴지 (많으면 노드가 겹친다) */
const MAX_PER_CATEGORY = 8;

const rad = (d: number) => (d * Math.PI) / 180;
const at = (r: number, deg: number, [w, h]: readonly [number, number]) => ({
  x: r * Math.cos(rad(deg)) - w / 2,
  y: r * Math.sin(rad(deg)) * 0.6 - h / 2, // 가로로 긴 화면에 맞게 세로 압축 (덜 축소돼 글자가 커 보임)
});

interface Props {
  briefing: DailyBriefing;
  issues: Issue[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

function buildGraph(briefing: DailyBriefing, issues: Issue[], selectedId: string | null) {
  const visible = new Set(issues.map((i) => i.id));
  const relations = briefing.relations.filter((r) => visible.has(r.from) && visible.has(r.to));

  // 선택 시 연관된 노드만 강조
  const focus = new Set<string>();
  if (selectedId && visible.has(selectedId)) {
    focus.add(selectedId);
    relations.forEach((r) => {
      if (r.from === selectedId) focus.add(r.to);
      if (r.to === selectedId) focus.add(r.from);
    });
  }
  const dimIssue = (id: string) => focus.size > 0 && !focus.has(id);

  const nodes: MindNode[] = [
    {
      id: "root",
      type: "briefing",
      position: at(0, 0, SIZE.briefing),
      data: { date: briefing.date, headline: briefing.headline, count: issues.length, hot: issues.filter(isHot).length },
      draggable: true,
    },
  ];
  const edges: MindEdge[] = [];

  // 이슈가 있는 분류만 원 위에 놓고, 그 분류들이 각도를 나눠 쓴다 (빈 분류가 자리를 차지하지 않게)
  const cats = CATEGORY_ORDER.filter((c) => issues.some((i) => i.category === c));
  const span = 360 / Math.max(1, cats.length);
  // 분류가 둘이면 좌우로 (가로로 긴 화면을 넓게 쓴다)
  const start = cats.length === 2 ? 180 : cats.length === 1 ? 0 : -90;
  const fan = Math.min(MAX_FAN_DEG, span - 20);

  cats.forEach((cat, ci) => {
    const angle = start + ci * span;
    const all = issues.filter((i) => i.category === cat).sort((a, b) => b.score - a.score || b.publishedAt.localeCompare(a.publishedAt));
    const list = all.slice(0, MAX_PER_CATEGORY);
    const catId = `cat-${cat}`;
    const catDim = list.length === 0 || (focus.size > 0 && !list.some((i) => focus.has(i.id)));
    nodes.push({ id: catId, type: "category", position: at(CAT_R, angle, SIZE.category), data: { category: cat, count: all.length, shown: list.length, dim: catDim } });
    edges.push({ id: `e-root-${cat}`, source: "root", target: catId, type: "floating", data: { kind: "tree", dim: catDim } });

    // 점수 높은 이슈가 가운데 오도록 좌우 번갈아 배치
    const order = list.map((_, k) => (k % 2 === 0 ? k / 2 : -(k + 1) / 2));
    list.forEach((issue, k) => {
      const step = Math.min(SPREAD_DEG, fan / Math.max(1, list.length - 1));
      const deg = angle + order[k] * step;
      const r = ISSUE_R[Math.abs(order[k]) % 2];
      nodes.push({
        id: issue.id,
        type: "issue",
        position: at(r, deg, SIZE.issue),
        data: { issue, selected: issue.id === selectedId, dim: dimIssue(issue.id) },
      });
      edges.push({ id: `e-${catId}-${issue.id}`, source: catId, target: issue.id, type: "floating", data: { kind: "tree", dim: dimIssue(issue.id) } });
    });
  });

  relations.forEach((r) => {
    const highlight = focus.size > 0 && (r.from === selectedId || r.to === selectedId);
    edges.push({
      id: `rel-${r.from}-${r.to}`,
      source: r.from,
      target: r.to,
      type: "floating",
      zIndex: 5,
      markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: highlight ? "#d24a12" : "#1f2a44" },
      data: { kind: "relation", label: r.label, highlight, dim: focus.size > 0 && !highlight },
    });
  });

  return { nodes, edges };
}

export default function MindMapView({ briefing, issues, selectedId, onSelect }: Props) {
  const graph = useMemo(() => buildGraph(briefing, issues, selectedId), [briefing, issues, selectedId]);
  const [nodes, setNodes, onNodesChange] = useNodesState<MindNode>(graph.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<MindEdge>(graph.edges);

  // 데이터/선택이 바뀌면 그래프 갱신 (사용자가 옮긴 노드 위치는 유지)
  useEffect(() => {
    setNodes((prev) => {
      const pos = new Map(prev.map((n) => [n.id, n.position]));
      return graph.nodes.map((n) => ({ ...n, position: pos.get(n.id) ?? n.position }) as MindNode);
    });
    setEdges(graph.edges);
  }, [graph, setNodes, setEdges]);

  return (
    <div className="relative h-full w-full">
      <ReactFlow
        key={`${briefing.date}-${issues.length}`}
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={(_, n) => {
          if (n.type === "issue") onSelect(n.id === selectedId ? null : n.id);
        }}
        onPaneClick={() => onSelect(null)}
        fitView
        fitViewOptions={{ padding: 0.08 }}
        minZoom={0.25}
        maxZoom={1.8}
        nodesConnectable={false}
        edgesFocusable={false}
        forceColorMode="light"      >
        <Background color="#c3ccd8" gap={22} size={1.2} />
        <Controls showInteractive={false} position="bottom-left" />
      </ReactFlow>
      <div className="pointer-events-none absolute right-3 top-3 rounded-lg border border-line bg-panel/95 px-3 py-2 text-[13px] text-ink-2 shadow-md">
        {briefing.relations.length > 0 ? (
          <>
            <div className="flex items-center gap-2">
              <svg width="28" height="8"><path d="M0 4h22" stroke="#1f2a44" strokeWidth="1.6" strokeDasharray="6 4" /><path d="M22 0l6 4-6 4z" fill="#1f2a44" /></svg>
              인과관계 · 파급효과
            </div>
            <div className="mt-1 text-mute">이슈를 클릭하면 연관 이슈만 강조됩니다</div>
          </>
        ) : (
          <div className="text-mute">분류별 중요도 상위 {MAX_PER_CATEGORY}건까지 표시합니다</div>
        )}
      </div>
    </div>
  );
}
