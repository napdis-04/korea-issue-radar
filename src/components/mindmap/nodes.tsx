"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { CATEGORIES } from "@/lib/categories";
import { formatDateLabel, isHot } from "@/lib/format";
import type { Category, Issue } from "@/lib/types";
import { CategoryIcon, FlameIcon } from "../CategoryIcon";

// 엣지는 FloatingEdge 가 노드 경계를 직접 계산하므로 핸들은 숨김 처리
const hidden = { opacity: 0, width: 1, height: 1, minWidth: 0, minHeight: 0, border: 0, left: "50%", top: "50%" } as const;
function Handles() {
  return (
    <>
      <Handle type="source" position={Position.Top} style={hidden} isConnectable={false} />
      <Handle type="target" position={Position.Top} style={hidden} isConnectable={false} />
    </>
  );
}

export type BriefingNode = Node<{ date: string; headline: string; count: number; hot: number }, "briefing">;
export type CategoryNode = Node<{ category: Category; count: number; shown: number; dim: boolean }, "category">;
export type IssueNode = Node<{ issue: Issue; selected: boolean; dim: boolean }, "issue">;
export type MindNode = BriefingNode | CategoryNode | IssueNode;

export function BriefingNodeView({ data }: NodeProps<BriefingNode>) {
  return (
    <div className="w-[288px] rounded-2xl bg-navy px-5 py-4 text-center text-white shadow-[0_8px_24px_-8px_rgba(31,42,68,0.6)]">
      <Handles />
      <div className="text-[12.5px] font-semibold tracking-[0.12em] text-white/60">TODAY&apos;S BRIEFING</div>
      <div className="mt-0.5 text-[17.5px] font-bold">{formatDateLabel(data.date)} 브리핑</div>
      <div className="mt-1.5 text-[13.5px] leading-snug text-white/80">{data.headline}</div>
      <div className="mt-2.5 flex justify-center gap-3 text-[13px] text-white/70">
        <span>이슈 <b className="text-white">{data.count}</b></span>
        <span className="flex items-center gap-1"><FlameIcon size={11} className="text-[#ff8a50]" />핫이슈 <b className="text-white">{data.hot}</b></span>
      </div>
    </div>
  );
}

export function CategoryNodeView({ data }: NodeProps<CategoryNode>) {
  const meta = CATEGORIES[data.category];
  return (
    <div
      className="flex w-[166px] items-center gap-2 rounded-full border-2 bg-white px-3.5 py-2 shadow-sm transition-opacity"
      style={{ borderColor: meta.color, opacity: data.dim ? 0.35 : 1 }}
    >
      <Handles />
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ background: meta.color }}>
        <CategoryIcon category={data.category} size={13} color="#fff" />
      </span>
      <span className="text-[14.5px] font-bold text-ink">{meta.short}</span>
      <span className="ml-auto text-[13.5px] font-semibold text-mute tabular-nums" title={data.shown < data.count ? `중요도 상위 ${data.shown}건만 표시` : undefined}>
        {data.shown < data.count ? `${data.shown}/${data.count}` : data.count}
      </span>
    </div>
  );
}

export function IssueNodeView({ data }: NodeProps<IssueNode>) {
  const i = data.issue;
  const meta = CATEGORIES[i.category];
  const hot = isHot(i);
  return (
    <div
      className={`w-[236px] cursor-pointer rounded-lg border bg-white px-3 py-2 shadow-sm transition ${
        data.selected ? "border-navy ring-2 ring-navy" : hot ? "border-hot/50" : "border-line"
      }`}
      style={{ opacity: data.dim ? 0.3 : 1 }}
    >
      <Handles />
      <div className="flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-full" style={{ background: meta.color }} />
        <span className="text-[12px] font-semibold text-mute">{i.regionLabel.split(" ").slice(0, 2).join(" ")}</span>
        <span className={`ml-auto flex items-center gap-0.5 text-[12.5px] font-bold tabular-nums ${hot ? "text-hot" : "text-ink-2"}`}>
          {hot && <FlameIcon size={10} />}
          {i.score.toFixed(1)}
        </span>
      </div>
      <div className="mt-1 line-clamp-2 text-[14px] font-semibold leading-snug text-ink">{i.title}</div>
    </div>
  );
}

export const nodeTypes = { briefing: BriefingNodeView, category: CategoryNodeView, issue: IssueNodeView };
