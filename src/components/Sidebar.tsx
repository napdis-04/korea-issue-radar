"use client";

import { useEffect, useRef } from "react";
import { CATEGORIES } from "@/lib/categories";
import { formatTime, isHot } from "@/lib/format";
import type { DailyBriefing, Issue } from "@/lib/types";
import { CategoryIcon, ScoreBadge } from "./CategoryIcon";
import type { SortMode, ViewMode } from "./RadarApp";

interface Props {
  view: ViewMode;
  briefing: DailyBriefing;
  issues: Issue[];
  sort: SortMode;
  onSort: (s: SortMode) => void;
  selected: Issue | null;
  onSelect: (id: string | null) => void;
  counts: { inArea: number; located: number; national: number };
  includeNational: boolean;
  onIncludeNational: (v: boolean) => void;
}

export default function Sidebar(p: Props) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!p.selected) return;
    listRef.current
      ?.querySelector(`[data-issue="${p.selected.id}"]`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [p.selected]);

  return (
    <aside className="flex w-[380px] shrink-0 flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-sm">
      {/* 헤더 */}
      <div className="border-b border-line-soft px-4 pb-3 pt-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[14px] font-bold text-ink">
            실시간 타임라인 <span className="ml-1 font-semibold text-mute tabular-nums">{p.issues.length}</span>
          </h2>
          <div className="flex rounded-md bg-panel-2 p-0.5 ring-1 ring-line-soft">
            {(
              [
                ["time", "시간순"],
                ["score", "중요도순"],
              ] as const
            ).map(([s, label]) => (
              <button
                key={s}
                onClick={() => p.onSort(s)}
                className={`rounded px-2.5 py-1 text-[12px] font-semibold ${p.sort === s ? "bg-panel text-ink shadow-sm" : "text-mute"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-1.5 text-[12px] leading-snug text-mute">{p.briefing.headline}</p>
        {p.view === "map" && (
          <div className="mt-2.5 flex items-center justify-between rounded-md bg-panel-2 px-2.5 py-1.5 text-[12px] text-ink-2 ring-1 ring-line-soft">
            <span>
              지도 영역 내 <b className="tabular-nums">{p.counts.inArea}</b>
              <span className="text-mute">/{p.counts.located}</span>건
            </span>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={p.includeNational}
                onChange={(e) => p.onIncludeNational(e.target.checked)}
                className="h-3.5 w-3.5 accent-navy"
              />
              전국 이슈 포함 <span className="text-mute tabular-nums">({p.counts.national})</span>
            </label>
          </div>
        )}
      </div>

      {/* 피드 */}
      <div ref={listRef} className="thin-scroll min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {p.issues.length === 0 && (
          <div className="py-12 text-center text-[13px] text-mute">조건에 맞는 이슈가 없습니다.</div>
        )}
        {p.issues.map((i) => (
          <IssueCard key={i.id} issue={i} active={p.selected?.id === i.id} onClick={() => p.onSelect(p.selected?.id === i.id ? null : i.id)} />
        ))}
      </div>

      {/* 상세 패널 */}
      {p.selected && <DetailPanel issue={p.selected} briefing={p.briefing} onSelect={p.onSelect} />}
    </aside>
  );
}

function IssueCard({ issue: i, active, onClick }: { issue: Issue; active: boolean; onClick: () => void }) {
  const meta = CATEGORIES[i.category];
  return (
    <button
      data-issue={i.id}
      onClick={onClick}
      className={`group relative block w-full overflow-hidden rounded-lg border bg-white/70 py-2.5 pl-4 pr-3 text-left transition ${
        active ? "border-navy shadow-md ring-1 ring-navy" : "border-line-soft hover:border-line hover:bg-white"
      }`}
    >
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: meta.color }} />
      <div className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: meta.color }}>
        <CategoryIcon category={i.category} size={12} />
        {meta.label}
        <span className="font-medium text-mute">· {formatTime(i.publishedAt)}</span>
        <span className="ml-auto">
          <ScoreBadge score={i.score} hot={isHot(i)} />
        </span>
      </div>
      <div className="mt-1 line-clamp-2 text-[13.5px] font-semibold leading-snug text-ink">{i.title}</div>
      <div className="mt-1.5 flex items-center gap-2 text-[11.5px] text-mute">
        <span className="flex items-center gap-1 truncate">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            {i.location ? <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z M12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" /> : <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M3 12h18 M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9S9.5 5.5 12 3Z" />}
          </svg>
          {i.location?.name ?? "전국"}
        </span>
        <span className="ml-auto shrink-0 tabular-nums">기사 {i.articleCount}건</span>
      </div>
    </button>
  );
}

function DetailPanel({ issue: i, briefing, onSelect }: { issue: Issue; briefing: DailyBriefing; onSelect: (id: string | null) => void }) {
  const meta = CATEGORIES[i.category];
  const byId = new Map(briefing.issues.map((x) => [x.id, x]));
  const related = briefing.relations
    .filter((r) => r.from === i.id || r.to === i.id)
    .map((r) => ({ dir: r.from === i.id ? "out" : "in", label: r.label, other: byId.get(r.from === i.id ? r.to : r.from) }))
    .filter((r) => r.other);

  return (
    <section className="thin-scroll max-h-[58%] shrink-0 overflow-y-auto border-t border-line bg-white px-4 pb-4 pt-3 shadow-[0_-6px_16px_-10px_rgba(20,30,50,0.25)]">
      <div className="flex items-center gap-2">
        <span className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-bold text-white" style={{ background: meta.color }}>
          <CategoryIcon category={i.category} size={11} color="#fff" />
          {meta.label}
        </span>
        <ScoreBadge score={i.score} hot={isHot(i)} />
        <span className="text-[11.5px] text-mute">{formatTime(i.publishedAt)}</span>
        <button onClick={() => onSelect(null)} className="ml-auto rounded p-1 text-mute hover:bg-panel-2 hover:text-ink" aria-label="닫기">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      <h3 className="mt-2 text-[15.5px] font-bold leading-snug text-ink">{i.title}</h3>
      <div className="mt-1 text-[12px] text-mute">{i.location?.name ?? "전국 단위 이슈"}</div>

      <div className="mt-3 rounded-lg bg-panel-2 p-3 ring-1 ring-line-soft">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11.5px] font-bold tracking-wide text-navy">AI 3줄 핵심 요약</span>
          <span className="text-[11px] text-mute tabular-nums">관련 기사 {i.articleCount}건 분석</span>
        </div>
        <ol className="space-y-1.5">
          {i.summary.map((s, k) => (
            <li key={k} className="flex gap-2 text-[13px] leading-relaxed text-ink-2">
              <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded bg-navy text-[10px] font-bold text-white">{k + 1}</span>
              {s}
            </li>
          ))}
        </ol>
      </div>

      {related.length > 0 && (
        <div className="mt-3">
          <div className="mb-1.5 text-[11.5px] font-bold text-ink-2">연관 이슈</div>
          <div className="space-y-1">
            {related.map((r, k) => (
              <button key={k} onClick={() => onSelect(r.other!.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] hover:bg-panel-2">
                <span className="shrink-0 rounded bg-navy/[0.07] px-1.5 py-px text-[10.5px] font-semibold text-ink-2">
                  {r.dir === "out" ? "→ 영향" : "← 원인"}
                </span>
                <span className="truncate text-ink">{r.other!.title}</span>
                <span className="ml-auto shrink-0 text-[11px] text-mute">{r.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3">
        <div className="mb-1.5 text-[11.5px] font-bold text-ink-2">원문 기사</div>
        <ul className="space-y-1">
          {i.sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[12.5px] hover:bg-panel-2">
                <span className="shrink-0 text-[11px] font-semibold text-accent">{s.press}</span>
                <span className="truncate text-ink-2">{s.title}</span>
                <svg className="ml-auto shrink-0 text-mute" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M14 4h6v6 M20 4l-9 9 M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
