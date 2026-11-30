"use client";

import { useEffect, useRef } from "react";
import { CATEGORIES } from "@/lib/categories";
import { formatTime, isHot } from "@/lib/format";
import { BOUNDARY_CREDIT, SOURCES } from "@/lib/sources";
import type { DailyBriefing, Issue } from "@/lib/types";
import { CategoryIcon, LevelBadge, ScoreBadge } from "./CategoryIcon";
import type { SortMode, ViewMode } from "./RadarApp";

interface Props {
  view: ViewMode;
  briefing: DailyBriefing;
  issues: Issue[];
  sort: SortMode;
  onSort: (s: SortMode) => void;
  selected: Issue | null;
  onSelect: (id: string | null) => void;
  counts: { inArea: number; located: number; national: number; preventive: number };
  includeNational: boolean;
  onIncludeNational: (v: boolean) => void;
  showPreventive: boolean;
  onShowPreventive: (v: boolean) => void;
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
    <aside className="flex h-[52%] w-full shrink-0 flex-col md:h-auto md:w-[420px] overflow-hidden rounded-xl border border-line bg-panel shadow-sm">
      {/* 헤더 */}
      <div className="border-b border-line-soft px-4 pb-3 pt-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[15.5px] font-bold text-ink">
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
                className={`rounded px-2.5 py-1 text-[13.5px] font-semibold ${p.sort === s ? "bg-panel text-ink shadow-sm" : "text-mute"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-1.5 text-[13.5px] leading-snug text-mute">{p.briefing.headline}</p>
        <div className="mt-2.5 space-y-1 rounded-md bg-panel-2 px-2.5 py-1.5 text-[13.5px] text-ink-2 ring-1 ring-line-soft">
          {p.view === "map" && (
            <div className="flex items-center justify-between">
              <span>
                지도 영역 내 <b className="tabular-nums">{p.counts.inArea}</b>
                <span className="text-mute">/{p.counts.located}</span>건
              </span>
              <Check checked={p.includeNational} onChange={p.onIncludeNational}>
                위치 없는 이슈 포함 <span className="text-mute tabular-nums">({p.counts.national})</span>
              </Check>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-mute">산불 예방 캠페인 같은 홍보 문자</span>
            <Check checked={p.showPreventive} onChange={p.onShowPreventive}>
              예방·홍보 문자 보기 <span className="text-mute tabular-nums">({p.counts.preventive})</span>
            </Check>
          </div>
        </div>
      </div>

      {/* 피드 */}
      <div ref={listRef} className="thin-scroll min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {p.issues.length === 0 && (
          <div className="py-12 text-center text-[14.5px] text-mute">조건에 맞는 이슈가 없습니다.</div>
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

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-1.5">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-3.5 w-3.5 accent-navy" />
      {children}
    </label>
  );
}

function PinIcon({ located }: { located: boolean }) {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="shrink-0">
      {located ? (
        <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z M12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />
      ) : (
        <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M3 12h18 M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9S9.5 5.5 12 3Z" />
      )}
    </svg>
  );
}

function IssueCard({ issue: i, active, onClick }: { issue: Issue; active: boolean; onClick: () => void }) {
  const meta = CATEGORIES[i.category];
  const src = SOURCES[i.provider];
  return (
    <button
      data-issue={i.id}
      onClick={onClick}
      className={`group relative block w-full overflow-hidden rounded-lg border bg-white/70 py-2.5 pl-4 pr-3 text-left transition ${
        active ? "border-navy shadow-md ring-1 ring-navy" : "border-line-soft hover:border-line hover:bg-white"
      } ${i.preventive || i.test ? "opacity-75" : ""}`}
    >
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: meta.color }} />
      <div className="flex items-center gap-1.5 text-[12.5px] font-semibold" style={{ color: meta.color }}>
        <CategoryIcon category={i.category} size={12} />
        {meta.label}
        <span className="font-medium text-mute">· {formatTime(i.publishedAt)}</span>
        <span className="ml-auto flex items-center gap-1">
          <LevelBadge issue={i} />
          <ScoreBadge score={i.score} hot={isHot(i)} />
        </span>
      </div>
      <div className="mt-1 line-clamp-2 text-[15px] font-semibold leading-snug text-ink">{i.title}</div>
      {i.provider === "safetydata_sms" && (
        <p className="mt-1 line-clamp-2 text-[13.5px] leading-snug text-ink-2/85">{i.messages[0]?.text}</p>
      )}
      <div className="mt-1.5 flex items-center gap-2 text-[13px] text-mute">
        <span className="flex min-w-0 items-center gap-1">
          <PinIcon located={!!i.location} />
          <span className="truncate">{i.regionLabel}</span>
        </span>
        <span className="ml-auto shrink-0 tabular-nums">
          {src.short}
          {i.messages.length > 1 ? ` ${i.messages.length}건` : ""}
        </span>
      </div>
    </button>
  );
}

function DetailPanel({ issue: i, briefing, onSelect }: { issue: Issue; briefing: DailyBriefing; onSelect: (id: string | null) => void }) {
  const meta = CATEGORIES[i.category];
  const src = SOURCES[i.provider];
  const byId = new Map(briefing.issues.map((x) => [x.id, x]));
  const related = briefing.relations
    .filter((r) => r.from === i.id || r.to === i.id)
    .map((r) => ({ dir: r.from === i.id ? "out" : "in", label: r.label, other: byId.get(r.from === i.id ? r.to : r.from) }))
    .filter((r) => r.other);

  return (
    <section className="thin-scroll max-h-[62%] shrink-0 overflow-y-auto border-t border-line bg-white px-4 pb-4 pt-3 shadow-[0_-6px_16px_-10px_rgba(20,30,50,0.25)]">
      <div className="flex items-center gap-2">
        <span className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12.5px] font-bold text-white" style={{ background: meta.color }}>
          <CategoryIcon category={i.category} size={11} color="#fff" />
          {meta.label}
        </span>
        <LevelBadge issue={i} />
        <ScoreBadge score={i.score} hot={isHot(i)} />
        <span className="text-[13px] text-mute">{formatTime(i.publishedAt)}</span>
        <button onClick={() => onSelect(null)} className="ml-auto rounded p-1 text-mute hover:bg-panel-2 hover:text-ink" aria-label="닫기">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      <h3 className="mt-2 text-[17px] font-bold leading-snug text-ink">{i.title}</h3>
      <div className="mt-1 flex items-center gap-1 text-[13.5px] text-mute">
        <PinIcon located={!!i.location} />
        {i.regionLabel}
        {!i.location && <span className="text-mute/80">· 지도 위치 없음 (넓은 지역·해상)</span>}
      </div>

      <div className="mt-3 rounded-lg bg-panel-2 p-3 ring-1 ring-line-soft">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[13px] font-bold tracking-wide text-navy">원문</span>
          <span className="text-[12.5px] text-mute tabular-nums">
            {src.short} {i.messages.length}건
          </span>
        </div>
        <ol className="space-y-2.5">
          {i.messages.map((m) => (
            <li key={m.id} className="border-l-2 border-line pl-2.5">
              <div className="flex items-center gap-1.5 text-[12.5px] text-mute">
                <span className="font-semibold tabular-nums text-ink-2">{formatTime(m.sentAt)}</span>
                <span>· {m.level}</span>
                {i.provider === "safetydata_sms" && m.region && <span className="truncate">· {m.region}</span>}
              </div>
              <p className="mt-0.5 whitespace-pre-line break-keep text-[14.5px] leading-relaxed text-ink-2">{m.text}</p>
            </li>
          ))}
        </ol>
      </div>

      {related.length > 0 && (
        <div className="mt-3">
          <div className="mb-1.5 text-[13px] font-bold text-ink-2">연관 이슈</div>
          <div className="space-y-1">
            {related.map((r, k) => (
              <button key={k} onClick={() => onSelect(r.other!.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[14px] hover:bg-panel-2">
                <span className="shrink-0 rounded bg-navy/[0.07] px-1.5 py-px text-[12px] font-semibold text-ink-2">
                  {r.dir === "out" ? "→ 영향" : "← 원인"}
                </span>
                <span className="truncate text-ink">{r.other!.title}</span>
                <span className="ml-auto shrink-0 text-[12.5px] text-mute">{r.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3 space-y-0.5 text-[12.5px] leading-snug text-mute">
        <div>
          출처:{" "}
          <a href={src.url} target="_blank" rel="noreferrer" className="font-semibold text-accent hover:underline">
            {src.credit}
          </a>
        </div>
        <div>{src.license}</div>
        <div>중요도 점수는 문자 단계·재난 종류에 따른 자동 산정값입니다.</div>
        {i.location && <div>{BOUNDARY_CREDIT}</div>}
      </div>
    </section>
  );
}
