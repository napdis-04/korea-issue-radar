"use client";

import "@xyflow/react/dist/style.css";
import { Background, Controls, MarkerType, ReactFlow, useEdgesState, useNodesState } from "@xyflow/react";
import { useEffect, useMemo } from "react";
import { CATEGORY_ORDER } from "@/lib/categories";
import { useTheme } from "@/lib/theme";
import { isHot } from "@/lib/format";
import type { DailyBriefing, Issue } from "@/lib/types";
import FloatingEdge, { type MindEdge } from "./FloatingEdge";
import { nodeTypes, type MindNode } from "./nodes";

const edgeTypes = { floating: FloatingEdge };

// issue 높이는 제목 두 줄 카드 기준 (실제보다 약간 크게 잡아 겹침 풀기에 여유)
const SIZE = { briefing: [340, 230], category: [200, 56], issue: [290, 96] } as const;
const CAT_R = 250;
/** 이슈는 두 겹의 원에 번갈아 배치 (이웃한 노드가 다른 원에 오도록) */
const ISSUE_R = [550, 740];
const SPREAD_DEG = 24;
/** 한 분류의 이슈가 차지할 최대 각도 (실제로는 분류 간 간격에서 20°를 뺀 값과 비교해 작은 쪽) */
const MAX_FAN_DEG = 150;
/** 분류마다 중요도 상위 몇 건까지 그릴지. 분류가 많으면 줄인다 (화면에 다 들어가면서 글자가 읽히게) */
const perCategory = (cats: number) => (cats >= 6 ? 5 : cats >= 5 ? 6 : 8);
/** 겹침 풀기에서 노드 사이에 둘 최소 간격(px) */
const GAP = 18;

/** 연결된 두 카드 중심 사이 목표 거리(px). 이보다 멀면 당긴다 */
const LINK_DIST = 380;

/**
 * 관계(점선)로 이어진 이슈 카드를 서로 쪽으로 당긴다. 분류 노드·브리핑은 움직이지 않는다.
 * 한 카드가 여러 관계에 걸리면 각각의 당김이 조금씩 더해진다.
 */
function attract(nodes: MindNode[], relations: { from: string; to: string }[]) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const size = (n: MindNode) => SIZE[n.type as keyof typeof SIZE] ?? SIZE.issue;
  for (let iter = 0; iter < 6; iter++) {
    for (const r of relations) {
      const a = byId.get(r.from);
      const b = byId.get(r.to);
      if (!a || !b || a.type !== "issue" || b.type !== "issue") continue;
      const [aw, ah] = size(a);
      const [bw, bh] = size(b);
      const dx = b.position.x + bw / 2 - (a.position.x + aw / 2);
      const dy = b.position.y + bh / 2 - (a.position.y + ah / 2);
      const dist = Math.hypot(dx, dy);
      if (dist <= LINK_DIST) continue;
      const k = ((dist - LINK_DIST) / dist) * 0.25;
      a.position = { x: a.position.x + dx * k, y: a.position.y + dy * k };
      b.position = { x: b.position.x - dx * k, y: b.position.y - dy * k };
    }
  }
}

/**
 * 원형으로 놓은 뒤 서로 겹친 노드를 밀어낸다 (가운데 브리핑은 고정).
 * 두 상자가 겹치면 덜 겹친 축(가로/세로) 방향으로 반씩 떼어 놓는 것을 겹침이 없어질 때까지 반복.
 */
function separate(nodes: MindNode[]) {
  const size = (n: MindNode) => SIZE[n.type as keyof typeof SIZE] ?? SIZE.issue;
  const box = nodes.map((n) => {
    const [w, h] = size(n);
    return { n, w, h, cx: n.position.x + w / 2, cy: n.position.y + h / 2, fixed: n.id === "root" };
  });
  for (let iter = 0; iter < 400; iter++) {
    let moved = false;
    for (let i = 0; i < box.length; i++) {
      for (let j = i + 1; j < box.length; j++) {
        const a = box[i];
        const b = box[j];
        const dx = b.cx - a.cx;
        const dy = b.cy - a.cy;
        const ox = (a.w + b.w) / 2 + GAP - Math.abs(dx);
        const oy = (a.h + b.h) / 2 + GAP - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        const [ka, kb] = a.fixed ? [0, 1] : b.fixed ? [1, 0] : [0.5, 0.5];
        // 세로로 떼는 편이 덜 움직이면 세로로 (같은 위치면 j 를 아래로)
        if (oy <= ox) {
          const s = dy === 0 ? 1 : Math.sign(dy);
          a.cy -= s * oy * ka;
          b.cy += s * oy * kb;
        } else {
          const s = dx === 0 ? 1 : Math.sign(dx);
          a.cx -= s * ox * ka;
          b.cx += s * ox * kb;
        }
      }
    }
    if (!moved) break;
  }
  for (const b of box) b.n.position = { x: b.cx - b.w / 2, y: b.cy - b.h / 2 };
}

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
  const linked = new Set(relations.flatMap((r) => [r.from, r.to]));

  // 이슈가 있는 분류만 원 위에 놓고, 그 분류들이 각도를 나눠 쓴다 (빈 분류가 자리를 차지하지 않게)
  const cats = CATEGORY_ORDER.filter((c) => issues.some((i) => i.category === c));
  // 분류별로 그릴 이슈: 다른 분류와 엮인(점선) 이슈를 먼저, 그다음 점수순 — 상위 몇 건만 그려도 연결선이 사라지지 않게
  const lists = new Map(
    cats.map((cat) => {
      const all = issues
        .filter((i) => i.category === cat)
        .sort((a, b) => Number(linked.has(b.id)) - Number(linked.has(a.id)) || b.score - a.score || b.publishedAt.localeCompare(a.publishedAt));
      return [cat, { all, list: all.slice(0, perCategory(cats.length)) }] as const;
    }),
  );
  const drawnIssues = new Set([...lists.values()].flatMap((v) => v.list.map((i) => i.id)));

  // 선택 시 연관된 노드만 강조 (선택한 이슈가 마인드맵에 그려진 경우만 — 아니면 전부 흐려져 읽기 어렵다)
  const focus = new Set<string>();
  if (selectedId && drawnIssues.has(selectedId)) {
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

  const span = 360 / Math.max(1, cats.length);
  // 분류가 둘이면 좌우로 (가로로 긴 화면을 넓게 쓴다)
  const start = cats.length === 2 ? 180 : cats.length === 1 ? 0 : -90;
  const fan = Math.min(MAX_FAN_DEG, span - 20);

  cats.forEach((cat, ci) => {
    const angle = start + ci * span;
    const { all, list } = lists.get(cat)!;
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

  // 점선으로 이어질 이슈끼리는 서로 끌어당겨 가깝게 놓는다 (그 뒤 겹침 풀기)
  attract(nodes, relations);
  separate(nodes);

  // 실제로 그려진 노드끼리만 점선을 잇는다 (분류별 상위 몇 건 밖의 이슈는 그리지 않으므로)
  const drawn = new Set(nodes.map((n) => n.id));
  // 같은 이슈에서 같은 이유로 여러 줄이 나가면 라벨은 첫 줄에만 단다 (겹침 방지)
  const labeled = new Set<string>();
  relations.filter((r) => drawn.has(r.from) && drawn.has(r.to)).forEach((r) => {
    const labelKey = `${r.from}|${r.label}`;
    const showLabel = !labeled.has(labelKey);
    labeled.add(labelKey);
    const highlight = focus.size > 0 && (r.from === selectedId || r.to === selectedId);
    edges.push({
      id: `rel-${r.from}-${r.to}`,
      source: r.from,
      target: r.to,
      type: "floating",
      markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: highlight ? "var(--color-hot)" : "var(--color-rel)" },
      data: { kind: "relation", label: showLabel ? r.label : undefined, highlight, dim: focus.size > 0 && !highlight },
    });
  });

  return { nodes, edges };
}

export default function MindMapView({ briefing, issues, selectedId, onSelect }: Props) {
  const theme = useTheme();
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
        forceColorMode={theme}      >
        <Background color={theme === "dark" ? "#323c4c" : "#c3ccd8"} gap={22} size={1.2} />
        <Controls showInteractive={false} position="bottom-left" />
      </ReactFlow>
      <div className="pointer-events-none absolute right-3 top-3 rounded-lg border border-line bg-panel/95 px-3 py-2 text-[13px] text-ink-2 shadow-md">
        {briefing.relations.length > 0 ? (
          <>
            <div className="flex items-center gap-2">
              <svg width="28" height="8"><path d="M0 4h22" stroke="var(--color-rel)" strokeWidth="1.6" strokeDasharray="6 4" /><path d="M22 0l6 4-6 4z" fill="var(--color-rel)" /></svg>
              인과관계 · 파급효과
            </div>
            <div className="mt-1 text-mute">이슈를 클릭하면 연관 이슈만 강조됩니다</div>
          </>
        ) : (
          <div className="text-mute">분류별 중요도 상위 {perCategory(new Set(issues.map((i) => i.category)).size)}건까지 표시합니다</div>
        )}
      </div>
    </div>
  );
}
