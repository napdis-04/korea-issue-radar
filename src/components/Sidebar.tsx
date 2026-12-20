"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { markOf } from "@/lib/categories";
import { isHot, issueTime, shareTitle } from "@/lib/format";
import { BOUNDARY_CREDIT, SOURCES } from "@/lib/sources";
import type { DailyBriefing, Issue } from "@/lib/types";
import { IssueIcon, LevelBadge, ScoreBadge, ScoreBox } from "./CategoryIcon";
import CctvBox, { hasCctvSpot } from "./CctvBox";
import RouteCctvList from "./RouteCctvList";
import type { SheetState, SortMode, ViewMode } from "./RadarApp";
import { openScoreGuide } from "./ScoreGuide";
import type { SelectedRegion } from "@/lib/regionSelect";

/** 원문에 시·군·구/권역 이름만 있어 지역 중심에 핀을 찍는 출처 (지진·홍수 관측소·도로 돌발은 실제 좌표) */
const AREA_LEVEL_PROVIDERS = new Set<Issue["provider"]>(["safetydata_sms", "kma_warning", "airkorea_dust", "airkorea_air"]);

interface Props {
  /** 휴대폰 화면이면 아래에서 끌어올리는 서랍으로 보인다 */
  mobile: boolean;
  sheet: SheetState;
  onSheet: (s: SheetState) => void;
  view: ViewMode;
  briefing: DailyBriefing;
  issues: Issue[];
  sort: SortMode;
  onSort: (s: SortMode) => void;
  selected: Issue | null;
  onSelect: (id: string | null) => void;
  counts: { inArea: number; located: number; national: number; preventive: number; ended: number | null };
  includeNational: boolean;
  onIncludeNational: (v: boolean) => void;
  showPreventive: boolean;
  onShowPreventive: (v: boolean) => void;
  showEnded: boolean;
  onShowEnded: (v: boolean) => void;
  region: SelectedRegion | null;
  onClearRegion: () => void;
  /** 연쇄만 보기 중이면: 연결 수, 이슈별 "원인/영향 · …" 설명, 끄기 */
  chains?: { count: number; notes: Map<string, string[]>; onClear: () => void } | null;
  /** 경로 확인 중이면: 출발·도착 이름, 경로 위 이슈 수, 이슈별 "경로 · 출발 12km 지점", 끄기 */
  route?: { from: string; to: string; count: number; notes: Map<string, string[]>; onClear: () => void; cctvPath?: [number, number][] | null } | null;
  /** 내 길·내 동네 (이 브라우저에 저장): 이름 + 지금 이슈 수, 누르면 그 화면 */
  saved?: { rows: { key: string; kind: "route" | "region"; label: string; count: number }[]; onOpen: (key: string) => void; onRemove: (key: string) => void } | null;
  /** 지금 경로·지역을 저장했는지 + 저장/빼기 */
  routeSaved?: { on: boolean; onToggle: () => void } | null;
  regionSaved?: { on: boolean; onToggle: () => void } | null;
}

/** 목록 칸 너비 (PC). 기본 너비일 때 글자 배율 1, 넓히면 커지고 줄이면 작아진다 */
const BASE_W = 420;
const MIN_W = 320;
const MAX_W = 760;
const STORAGE_KEY = "kir.sidebarWidth";

function clampWidth(w: number): number {
  // 태블릿(768px 근처)에서 목록이 지도보다 넓었음 → 화면의 42% 까지만 (2026-12-12)
  const viewportMax = typeof window === "undefined" ? MAX_W : Math.max(MIN_W, Math.min(window.innerWidth - 420, window.innerWidth * 0.42));
  return Math.round(Math.min(Math.max(w, MIN_W), MAX_W, viewportMax));
}

function useSidebarWidth() {
  const [width, setWidth] = useState(BASE_W);
  const widthRef = useRef(width);
  useEffect(() => {
    widthRef.current = width;
  }, [width]);

  // 저장해 둔 너비 불러오기 (서버 렌더링과 어긋나지 않게 화면에 붙은 뒤 적용)
  useEffect(() => {
    const saved = Number(window.localStorage.getItem(STORAGE_KEY));
    // 저장값이 없어도 화면 폭에 맞춰 줄인다 (태블릿에서 기본 420px 이 그대로 쓰였음)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 브라우저 저장값은 마운트 후에만 읽을 수 있다
    setWidth(clampWidth(saved || BASE_W));
  }, []);

  const startDrag = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = widthRef.current;
    const move = (ev: PointerEvent) => setWidth(clampWidth(startW + (startX - ev.clientX)));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.localStorage.setItem(STORAGE_KEY, String(widthRef.current));
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }, []);

  const reset = useCallback(() => {
    setWidth(BASE_W);
    window.localStorage.removeItem(STORAGE_KEY);
  }, []);

  return { width, startDrag, reset };
}

/** 서랍 높이(px): 접힘 / 거의 전체 */
function sheetHeights() {
  const vh = window.visualViewport?.height ?? window.innerHeight;
  const peek = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--sheet-peek")) || 68;
  return { peek, full: Math.round(vh - 72) };
}

/**
 * 휴대폰 서랍: 손잡이를 위아래로 끌면 따라오고, 놓으면 두 높이 중 하나에 붙는다.
 *   내리면 → 접힘(지도가 꽉 차게) · 올리면 → 전체(타임라인과 사건 목록 전부)
 * 절반 높이는 지도에서 핀을 눌러 상세를 볼 때만 쓴다 (핀이 보이도록).
 */
function useSheetDrag(sheet: SheetState, onSheet: (s: SheetState) => void) {
  const [dragH, setDragH] = useState<number | null>(null);
  const start = useRef<{ y: number; h: number; t: number } | null>(null);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if ((e.target as HTMLElement).closest("button, label, input, select, a")) return;
      const aside = e.currentTarget.closest("aside");
      if (!aside) return;
      start.current = { y: e.clientY, h: aside.getBoundingClientRect().height, t: performance.now() };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [],
  );
  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const s = start.current;
    if (!s) return;
    const dy = s.y - e.clientY;
    if (Math.abs(dy) < 4 && dragH === null) return;
    const { peek, full } = sheetHeights();
    setDragH(Math.min(full, Math.max(peek, s.h + dy)));
  }, [dragH]);
  const onPointerUp = useCallback(
    (e: React.PointerEvent) => {
      const s = start.current;
      start.current = null;
      if (!s) return;
      const dy = s.y - e.clientY;
      setDragH(null);
      if (Math.abs(dy) < 6) {
        // 톡 누름: 접힘 ↔ 전체 (상세를 보던 절반 상태면 전체로)
        onSheet(sheet === "full" ? "peek" : "full");
        return;
      }
      const h = sheetHeights();
      const v = dy / Math.max(1, performance.now() - s.t); // px/ms, 위로 + 
      // 살짝 튕겨도 그 방향으로 (속도 반영), 아니면 더 가까운 쪽
      if (Math.abs(v) > 0.4) onSheet(v > 0 ? "full" : "peek");
      else onSheet(s.h + dy > (h.peek + h.full) / 2 ? "full" : "peek");
    },
    [sheet, onSheet],
  );
  return { dragH, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp } };
}

const SHEET_H: Record<SheetState, string> = {
  peek: "calc(var(--sheet-peek) + env(safe-area-inset-bottom))",
  half: "52dvh",
  full: "calc(100dvh - 72px)",
};

/** 목록은 처음에 이만큼만 그리고, 끝까지 내리면 이만큼씩 더 (이슈 200건+ 를 한꺼번에 그리면 휴대폰이 무거움) */
const LIST_STEP = 20; // 40 → 20: 첫 화면 글자·글꼴 조각을 덜 받게 (스크롤하면 20개씩 더, 2026-12-03 최적화)

/** 보이는 만큼만 그리기: 목록이 바뀌면 처음으로, 끝의 표시가 보이면 더, 고른 이슈가 뒤쪽이면 거기까지 */
function useIncremental(issues: Issue[], selectedId: string | null) {
  const [limit, setLimit] = useState(LIST_STEP);
  const [prev, setPrev] = useState(issues);
  if (prev !== issues) {
    setPrev(issues);
    setLimit(LIST_STEP);
  }
  const need = selectedId ? issues.findIndex((i) => i.id === selectedId) + 1 : 0;
  const shown = Math.max(limit, need);
  // 끝의 표시가 화면에 붙으면 관찰 시작 (콜백 ref)
  const sentinel = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const io = new IntersectionObserver((e) => e[0]?.isIntersecting && setLimit((l) => l + LIST_STEP), { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return { visible: issues.slice(0, shown), more: issues.length - shown, sentinel };
}

export default function Sidebar(p: Props) {
  const listRef = useRef<HTMLDivElement>(null);
  const { visible, more, sentinel } = useIncremental(p.issues, p.selected?.id ?? null);
  const { width, startDrag, reset } = useSidebarWidth();
  const { dragH, handlers } = useSheetDrag(p.sheet, p.onSheet);
  const sheetH = dragH !== null ? `${dragH}px` : SHEET_H[p.sheet];

  // 상세를 열면 목록 자리를 상세가 다 쓴다 (2026-12-20 첫 방문 점검: 목록 아래 좁은 칸에 원문이 잘림).
  // 닫으면 목록이 다시 보이므로, 방금 본 카드로 목록을 맞춘다.
  const lastSelected = useRef<string | null>(null);
  useEffect(() => {
    if (p.selected) {
      lastSelected.current = p.selected.id;
      return;
    }
    const id = lastSelected.current;
    if (!id) return;
    listRef.current?.querySelector(`[data-issue="${id}"]`)?.scrollIntoView({ block: "center" });
  }, [p.selected]);

  return (
    <>
      {/* 휴대폰: 서랍을 끝까지 올리면 뒤를 어둡게 — 누르면 다시 내려 지도로 */}
      {p.mobile && p.sheet === "full" && (
        <div className="fixed inset-0 z-[999] bg-navy/40 md:hidden" onClick={() => p.onSheet("peek")} aria-hidden />
      )}
    <aside
      className={`fixed inset-x-0 bottom-0 z-[1000] flex h-(--sheet-h) flex-col overflow-hidden rounded-t-[10px] border border-b-0 border-line bg-panel pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_28px_-6px_rgba(20,30,50,0.28)] [--fs:1] ${
        dragH === null ? "transition-[height] duration-300 ease-out" : ""
      } md:relative md:inset-auto md:z-auto md:h-auto md:w-(--sbw) md:shrink-0 md:rounded-[6px] md:border-b md:pb-0 md:shadow-none md:transition-none md:[--fs:var(--fsd)]`}
      style={{ "--sbw": `${width}px`, "--fsd": Math.max(0.9, width / BASE_W).toFixed(3), "--sheet-h": sheetH } as React.CSSProperties}
      aria-label="이슈 목록"
    >
      {/* 너비 조절 손잡이 (PC) — 끌어서 넓히면 글자도 커진다, 더블클릭하면 원래대로 */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="목록 너비 조절"
        title="끌어서 너비 조절 (넓히면 글자가 커져요) · 더블클릭하면 원래대로"
        onPointerDown={startDrag}
        onDoubleClick={reset}
        className="group absolute inset-y-0 left-0 z-20 hidden w-2.5 cursor-col-resize md:block"
      >
        <span className="absolute inset-y-0 left-0 w-[3px] bg-transparent transition group-hover:bg-navy/25" />
        <span className="absolute left-[3px] top-1/2 h-10 w-1 -translate-y-1/2 rounded-full bg-line transition group-hover:bg-navy/50" />
      </div>
      {/* 헤더 — 휴대폰에서는 여기를 끌어서 서랍을 올리고 내린다 */}
      <div className="touch-none border-b border-line-soft px-4 pb-3 pt-1 md:touch-auto md:pt-3.5" {...(p.mobile ? handlers : {})}>
        <div className="flex justify-center pb-2 pt-1 md:hidden" aria-hidden>
          <span className="h-1.5 w-10 rounded-full bg-line" />
        </div>
        <div className="flex items-center justify-between">
          <h2 className="text-[length:calc(15.5px*var(--fs,1))] font-bold text-ink">
            실시간 타임라인 <span className="ml-1 font-semibold text-mute tabular-nums">{p.issues.length}</span>
          </h2>
          <div className="flex rounded-[4px] border border-line bg-panel-2 p-0.5">
            {(
              [
                ["time", "시간순"],
                ["score", "중요도순"],
              ] as const
            ).map(([s, label]) => (
              <button
                key={s}
                onClick={() => p.onSort(s)}
                className={`rounded-[3px] px-2.5 py-1 text-[length:calc(13.5px*var(--fs,1))] font-semibold ${p.sort === s ? "bg-panel text-ink ring-1 ring-line" : "text-mute hover:text-ink-2"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {p.route ? (
          <div className="mt-2 flex items-center gap-2 rounded-[4px] bg-[#38bdf8]/12 px-2.5 py-1.5 text-[length:calc(13.5px*var(--fs,1))] ring-1 ring-[#38bdf8]/45">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-accent" aria-hidden>
              <circle cx="6" cy="18" r="2.2" />
              <circle cx="18" cy="6" r="2.2" />
              <path d="M8 18h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16" />
            </svg>
            <span className="min-w-0 flex-1 truncate">
              <b className="text-ink">
                {p.route.from} → {p.route.to}
              </b>{" "}
              <span className="text-mute">{p.route.cctvPath ? "가는 길 CCTV" : `가는 길 이슈 ${p.route.count}건`}</span>
            </span>
            {p.routeSaved && <SaveToggle {...p.routeSaved} what="경로를" />}
            <button onClick={p.route.onClear} className="shrink-0 rounded px-1.5 py-0.5 font-semibold text-accent hover:bg-[#38bdf8]/20" title="경로 확인 끝내고 모든 이슈 다시 보기">
              ✕ 전체 보기
            </button>
          </div>
        ) : p.chains ? (
          <div className="mt-2 flex items-center gap-2 rounded-[4px] bg-[#fbbf24]/12 px-2.5 py-1.5 text-[length:calc(13.5px*var(--fs,1))] ring-1 ring-[#fbbf24]/45">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-warn-ink" aria-hidden>
              <path d="M4 18c4-1 6-5 8-8s4-5 8-6" strokeDasharray="3 3" />
              <path d="m16 3 4 1-1 4" />
            </svg>
            <span className="min-w-0 flex-1 truncate">
              <b className="text-ink">재난 연쇄 {p.chains.count}개</b> <span className="text-mute">원인 → 영향으로 이어진 이슈만</span>
            </span>
            <button onClick={p.chains.onClear} className="shrink-0 rounded px-1.5 py-0.5 font-semibold text-warn-ink hover:bg-[#fbbf24]/20" title="모든 이슈 다시 보기">
              ✕ 전체 보기
            </button>
          </div>
        ) : p.region ? (
          <div className="mt-2 flex items-center gap-2 rounded-[4px] bg-accent/10 px-2.5 py-1.5 text-[length:calc(13.5px*var(--fs,1))] ring-1 ring-accent/30">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="shrink-0 text-accent" aria-hidden>
              <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z M12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />
            </svg>
            <span className="min-w-0 flex-1 truncate">
              <b className="text-ink">{p.region.name}</b> <span className="text-mute">지역 이슈만 보는 중</span>
            </span>
            {p.regionSaved && <SaveToggle {...p.regionSaved} what="지역을" />}
            <button onClick={p.onClearRegion} className="shrink-0 rounded px-1.5 py-0.5 font-semibold text-accent hover:bg-accent/15" title="전국 이슈 다시 보기">
              ✕ 전국 보기
            </button>
          </div>
        ) : (
          <p className={`mt-1.5 truncate text-[length:calc(13.5px*var(--fs,1))] leading-snug text-mute md:whitespace-normal ${p.sheet === "peek" ? "max-md:invisible" : ""}`}>{p.briefing.headline}</p>
        )}
        {p.saved && p.saved.rows.length > 0 && !p.route && !p.chains && !p.region && !p.selected && <SavedList {...p.saved} />}
        <div className={`mt-2.5 space-y-1 rounded-[4px] bg-panel-2 ${p.selected || p.route?.cctvPath ? "hidden" : ""} px-2.5 py-1.5 text-[length:calc(13.5px*var(--fs,1))] text-ink-2 ring-1 ring-line-soft`}>
          {p.view === "map" && (
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate">
                지도 영역 내 <b className="tabular-nums">{p.counts.inArea}</b>
                <span className="text-mute">/{p.counts.located}</span>건
              </span>
              <Check checked={p.includeNational} onChange={p.onIncludeNational}>
                위치 없는 이슈도 보기 <span className="text-mute tabular-nums">({p.counts.national})</span>
              </Check>
            </div>
          )}
          {/* 좁은 목록 칸(태블릿)에서 설명 글자가 두 줄로 쪼개졌음 → 설명은 한 줄로 줄이고(…), 체크 칸은 줄바꿈 안 함 (2026-12-12) */}
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-mute">‘산불 조심’ 같은 홍보 문자</span>
            <Check checked={p.showPreventive} onChange={p.onShowPreventive}>
              홍보 문자도 보기 <span className="text-mute tabular-nums">({p.counts.preventive})</span>
            </Check>
          </div>
          {p.counts.ended !== null && (
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-mute">지금은 진행 중인 것만 보여요</span>
              <Check checked={p.showEnded} onChange={p.onShowEnded}>
                이미 끝난 것 보기 <span className="text-mute tabular-nums">({p.counts.ended})</span>
              </Check>
            </div>
          )}
        </div>
      </div>

      {/* 피드 */}
      <div ref={listRef} className={`thin-scroll min-h-0 flex-1 divide-y divide-line-soft overflow-y-auto overscroll-contain ${p.selected ? "hidden" : ""}`}>
        {p.route?.cctvPath && <RouteCctvList path={p.route.cctvPath} />}
        {!p.route?.cctvPath && p.issues.length === 0 && (
          <div className="py-12 text-center text-[length:calc(14.5px*var(--fs,1))] text-mute">조건에 맞는 이슈가 없습니다.</div>
        )}
        {!p.route?.cctvPath && visible.map((i) => (
          <IssueCard key={i.id} issue={i} chainNotes={p.chains?.notes.get(i.id)} routeNote={p.route?.notes.get(i.id)?.[0]} active={p.selected?.id === i.id} onClick={() => p.onSelect(p.selected?.id === i.id ? null : i.id)} />
        ))}
        {!p.route?.cctvPath && more > 0 && (
          <div key={visible.length} ref={sentinel} className="py-3 text-center text-[length:calc(13px*var(--fs,1))] text-mute">
            이슈 {more}건 더 불러오는 중…
          </div>
        )}
      </div>

      {/* 상세 패널 */}
      {p.selected && <DetailPanel issue={p.selected} briefing={p.briefing} onSelect={p.onSelect} />}
    </aside>
    </>
  );
}

/**
 * 사건 하나 공유 (2026-12-20 사용자 "2번 실행"). 주소: /radar?issue=…&date=… — 카톡에 붙이면 사건 카드 미리보기.
 * 휴대폰은 기기 공유 창(카카오톡·문자 등), 컴퓨터는 링크 복사.
 */
function ShareButton({ issue, date }: { issue: Issue; date: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 2000);
    return () => clearTimeout(t);
  }, [done]);
  const share = async () => {
    const url = `${window.location.origin}/radar?issue=${encodeURIComponent(issue.id)}&date=${date}`;
    const title = shareTitle(issue);
    const touch = window.matchMedia("(pointer: coarse)").matches;
    if (touch && navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setDone(true);
    } catch {
      window.prompt("이 링크를 복사하세요", url);
    }
  };
  return (
    <button
      onClick={share}
      className="ml-auto flex items-center gap-1 rounded-[3px] px-1.5 py-1 text-[length:calc(13px*var(--fs,1))] font-semibold text-ink-2 hover:bg-panel-2"
      title="이 사건만 보여 주는 링크 — 카톡에 붙이면 사건 카드가 미리보기로 떠요"
      aria-live="polite"
    >
      {done ? (
        <span className="text-ok-ink">링크 복사됨</span>
      ) : (
        <>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="18" cy="5" r="2.5" />
            <circle cx="6" cy="12" r="2.5" />
            <circle cx="18" cy="19" r="2.5" />
            <path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4" />
          </svg>
          공유
        </>
      )}
    </button>
  );
}

/** 경로·지역 띠의 "☆ 저장" — 이 브라우저에만 저장 (로그인 없음) */
function SaveToggle({ on, onToggle, what }: { on: boolean; onToggle: () => void; what: string }) {
  return (
    <button
      onClick={onToggle}
      aria-pressed={on}
      title={on ? "저장한 목록에서 빼기" : `이 ${what} 저장 — 다음에 열면 목록 위에 바로 보여요 (이 브라우저에만 저장, 로그인 없음)`}
      className={`flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-semibold hover:bg-panel-2 ${on ? "text-[#d97706]" : "text-ink-2"}`}
    >
      <svg width="13" height="13" viewBox="0 0 24 24" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
        <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
      </svg>
      {on ? "저장됨" : "저장"}
    </button>
  );
}

/** 내 길·내 동네: 저장한 경로·지역과 지금 이슈 수. 누르면 그 경로·지역 화면 */
function SavedList({ rows, onOpen, onRemove }: { rows: { key: string; kind: "route" | "region"; label: string; count: number }[]; onOpen: (key: string) => void; onRemove: (key: string) => void }) {
  return (
    <div className="mt-2.5 rounded-[4px] ring-1 ring-line-soft">
      <div className="flex items-center justify-between border-b border-line-soft px-2.5 py-1 text-[length:calc(12.5px*var(--fs,1))]">
        <span className="font-bold text-ink-2">내 길 · 내 동네</span>
        <span className="text-mute">지금 이슈</span>
      </div>
      <ul className="divide-y divide-line-soft">
        {rows.map((r) => (
          <li key={r.key} className="group flex items-center">
            <button onClick={() => onOpen(r.key)} className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left hover:bg-panel-2" title={r.kind === "route" ? "이 경로의 이슈 보기" : "이 지역의 이슈 보기"}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-mute" aria-hidden>
                {r.kind === "route" ? (
                  <>
                    <circle cx="6" cy="18" r="2.2" />
                    <circle cx="18" cy="6" r="2.2" />
                    <path d="M8 18h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16" />
                  </>
                ) : (
                  <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z M12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />
                )}
              </svg>
              <span className="min-w-0 flex-1 truncate text-[length:calc(13.5px*var(--fs,1))] font-semibold text-ink">{r.label}</span>
              <span className={`shrink-0 text-[length:calc(13px*var(--fs,1))] font-bold tabular-nums ${r.count > 0 ? "text-hot" : "text-ok-ink"}`}>{r.count > 0 ? `${r.count}건` : "없음"}</span>
            </button>
            <button onClick={() => onRemove(r.key)} className="mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px] text-mute opacity-60 hover:bg-panel-2 hover:opacity-100" aria-label={`${r.label} 저장 빼기`} title="저장 빼기">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap">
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

function IssueCard({ issue: i, active, onClick, chainNotes, routeNote }: { issue: Issue; active: boolean; onClick: () => void; chainNotes?: string[]; routeNote?: string }) {
  const meta = markOf(i);
  const src = SOURCES[i.provider];
  return (
    <button
      data-issue={i.id}
      onClick={onClick}
      // 둥근 카드 + 왼쪽 색 띠(AI 티) 대신 가는 줄로 나뉜 기록표 한 줄 (2026-12-03). 고르면 옅은 바탕 + 제목 강조
      // 2026-12-12 사용자 요청 "다 같은 색이라 구분이 안 가": 왼쪽에 분류색 아이콘 칸(각진 네모) + 점수 상자를 점수 구간 색으로.
      // 왼쪽 색 띠·알약 모양은 여전히 쓰지 않음
      className={`group relative flex w-full gap-3 py-3 pl-3.5 pr-4 text-left transition-colors ${
        active ? "bg-focus/[0.07]" : "hover:bg-panel-2/70"
      } ${i.preventive || i.test ? "opacity-75" : ""}`}
    >
      <span
        className="mt-0.5 flex h-[calc(30px*var(--fs,1))] w-[calc(30px*var(--fs,1))] shrink-0 items-center justify-center rounded-[3px]"
        style={{ background: `color-mix(in srgb, ${meta.color} 14%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${meta.color} 30%, transparent)` }}
        aria-hidden
      >
        <IssueIcon issue={i} size={16} />
      </span>
      <span className="block min-w-0 flex-1">
      <div className="flex items-center gap-2 text-[length:calc(12.5px*var(--fs,1))]">
        <span className="shrink-0 font-semibold tabular-nums text-ink-2">{issueTime(i)}</span>
        <span className="min-w-0 truncate whitespace-nowrap font-semibold" style={{ color: meta.color }}>
          {meta.label}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          <LevelBadge issue={i} />
          <ScoreBox score={i.score} />
        </span>
      </div>
      <div className={`mt-1 line-clamp-2 text-[length:calc(15px*var(--fs,1))] font-semibold leading-snug ${active ? "text-focus" : "text-ink"}`}>{i.title}</div>
      {routeNote && (
        <div className="mt-1 flex items-center gap-1.5 text-[length:calc(12.5px*var(--fs,1))] font-semibold text-accent">
          <span className="rounded-[2px] bg-[#38bdf8]/20 px-1 py-px text-[length:calc(11.5px*var(--fs,1))]">경로</span>
          <span className="truncate tabular-nums">{routeNote.slice(5)}</span>
        </div>
      )}
      {chainNotes?.map((n) => (
        <div key={n} className="mt-1 flex items-center gap-1.5 text-[length:calc(12.5px*var(--fs,1))] font-semibold text-warn-ink">
          <span className="rounded-[2px] bg-[#fbbf24]/20 px-1 py-px text-[length:calc(11.5px*var(--fs,1))]">{n.startsWith("원인") ? "원인" : "영향"}</span>
          <span className="truncate">{n.slice(5)}</span>
        </div>
      ))}
      {i.provider === "safetydata_sms" && (
        <p className="mt-1 line-clamp-2 text-[length:calc(13.5px*var(--fs,1))] leading-snug text-ink-2/85">{i.messages[0]?.text}</p>
      )}
      <div className="mt-1.5 flex items-center gap-2 text-[length:calc(13px*var(--fs,1))] text-mute">
        <span className="flex min-w-0 items-center gap-1">
          <PinIcon located={!!i.location} />
          <span className="truncate">{i.regionLabel}</span>
        </span>
        <span className="ml-auto shrink-0 tabular-nums">
          {src.short}
          {i.messages.length > 1 ? ` ${i.messages.length}건` : ""}
        </span>
      </div>
      </span>
    </button>
  );
}

function DetailPanel({ issue: i, briefing, onSelect }: { issue: Issue; briefing: DailyBriefing; onSelect: (id: string | null) => void }) {
  const meta = markOf(i);
  const src = SOURCES[i.provider];
  const byId = new Map(briefing.issues.map((x) => [x.id, x]));
  const related = briefing.relations
    .filter((r) => r.from === i.id || r.to === i.id)
    .map((r) => ({ dir: r.from === i.id ? "out" : "in", label: r.label, other: byId.get(r.from === i.id ? r.to : r.from) }))
    .filter((r) => r.other);

  return (
    <section className="thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-line bg-card px-4 pb-4 pt-3 shadow-[0_-6px_16px_-10px_rgba(20,30,50,0.25)]">
      <button onClick={() => onSelect(null)} className="-ml-1 mb-2 flex items-center gap-1 rounded-[3px] px-1 py-0.5 text-[length:calc(13px*var(--fs,1))] font-semibold text-focus hover:bg-panel-2">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m15 5-7 7 7 7" /></svg>
        목록으로
      </button>
      <div className="flex items-center gap-2">
        <span className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[2px] px-1.5 py-0.5 text-[length:calc(12.5px*var(--fs,1))] font-bold text-white" style={{ background: meta.color }}>
          <IssueIcon issue={i} size={11} color="#fff" />
          {meta.label}
        </span>
        <LevelBadge issue={i} />
        <ScoreBadge score={i.score} hot={isHot(i)} />
        <span className="text-[length:calc(13px*var(--fs,1))] text-mute">{issueTime(i)}</span>
        <ShareButton issue={i} date={briefing.date} />
        <button onClick={() => onSelect(null)} className="rounded p-1 text-mute hover:bg-panel-2 hover:text-ink" aria-label="닫기">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      <h3 className="mt-2 text-[length:calc(17px*var(--fs,1))] font-bold leading-snug text-ink">{i.title}</h3>
      <div className="mt-1 flex flex-wrap items-center gap-1 text-[length:calc(13.5px*var(--fs,1))] text-mute">
        <PinIcon located={!!i.location} />
        {i.regionLabel}
        {!i.location && <span className="text-mute/80">· 지도 위치 없음 (넓은 지역·해상)</span>}
        {i.location?.exact ? (
          <span className="text-mute/80">· 핀은 문자 속 주소 위치</span>
        ) : (
          i.location && AREA_LEVEL_PROVIDERS.has(i.provider) && <span className="text-mute/80">· 핀은 지역 중심 (정확한 발생 지점 아님)</span>
        )}
      </div>

      {hasCctvSpot(i) && <CctvBox key={i.id} issue={i} />}

      <div className="mt-3 rounded-[4px] bg-panel-2 p-3 ring-1 ring-line-soft">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[length:calc(13px*var(--fs,1))] font-bold tracking-wide text-focus">원문</span>
          <span className="text-[length:calc(12.5px*var(--fs,1))] text-mute tabular-nums">
            {src.short} {i.messages.length}건
          </span>
        </div>
        <ol className="space-y-2.5">
          {i.messages.map((m) => (
            <li key={m.id} className="border-l-2 border-line pl-2.5">
              <div className="flex items-center gap-1.5 text-[length:calc(12.5px*var(--fs,1))] text-mute">
                <span className="font-semibold tabular-nums text-ink-2">{issueTime(i, m.sentAt)}</span>
                <span>· {m.level}</span>
                {i.provider === "safetydata_sms" && m.region && <span className="truncate">· {m.region}</span>}
              </div>
              <p className="mt-0.5 whitespace-pre-line break-keep text-[length:calc(14.5px*var(--fs,1))] leading-relaxed text-ink-2">{m.text}</p>
            </li>
          ))}
        </ol>
      </div>

      {related.length > 0 && (
        <div className="mt-3">
          <div className="mb-1.5 text-[length:calc(13px*var(--fs,1))] font-bold text-ink-2">연관 이슈</div>
          <div className="space-y-1">
            {related.map((r, k) => (
              <button key={k} onClick={() => onSelect(r.other!.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[length:calc(14px*var(--fs,1))] hover:bg-panel-2">
                <span className="shrink-0 rounded bg-navy/[0.07] px-1.5 py-px text-[length:calc(12px*var(--fs,1))] font-semibold text-ink-2">
                  {r.dir === "out" ? "→ 영향" : "← 원인"}
                </span>
                <span className="truncate text-ink">{r.other!.title}</span>
                <span className="ml-auto shrink-0 text-[length:calc(12.5px*var(--fs,1))] text-mute">{r.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3 space-y-0.5 text-[length:calc(12.5px*var(--fs,1))] leading-snug text-mute">
        <div>
          출처:{" "}
          <a href={src.url} target="_blank" rel="noreferrer" className="font-semibold text-accent hover:underline">
            {src.credit}
          </a>
        </div>
        <div>{src.license}</div>
        <div>
          중요도 점수는 문자 단계·재난 종류에 따른 자동 산정값입니다.{" "}
          <button onClick={openScoreGuide} className="font-semibold text-accent hover:underline">
            점수 기준 보기
          </button>
        </div>
        {i.location && <div>{BOUNDARY_CREDIT}</div>}
      </div>
    </section>
  );
}
