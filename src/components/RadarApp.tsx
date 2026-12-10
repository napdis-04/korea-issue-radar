"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CATEGORY_ORDER } from "@/lib/categories";
import { inBounds, isHot } from "@/lib/format";
import { issueInRegion, type SelectedRegion } from "@/lib/regionSelect";
import { useIsMobile } from "@/lib/useIsMobile";
import type { Category, DailyBriefing, MapBounds } from "@/lib/types";
import TopBar from "./TopBar";
import Sidebar from "./Sidebar";
import HotTicker from "./map/HotTicker";

// 지도 코드(Leaflet)는 화면이 다 준비될 때까지 기다리지 않고 이 파일이 읽히자마자 받기 시작 → 지도가 더 빨리 뜸
const loadMap = () => import("./map/MapView");
if (typeof window !== "undefined") void loadMap();
const MapView = dynamic(loadMap, { ssr: false, loading: () => <CanvasLoading /> });
const StatsView = dynamic(() => import("./stats/StatsView"), { ssr: false, loading: () => <CanvasLoading /> });

function CanvasLoading() {
  return <div className="flex h-full items-center justify-center text-sm text-mute">불러오는 중…</div>;
}

/** 이슈 지도 / 재난 통계 (마인드맵은 2026-12-03 사용자 요청으로 통계로 바꿈) */
export type ViewMode = "map" | "stats";
export type SortMode = "time" | "score";
/** 휴대폰에서 목록 서랍의 높이: 제목만 / 절반 / 거의 전체 */
export type SheetState = "peek" | "half" | "full";

/** 속보 띠에 싣는 최소 점수 · 최대 건수 (한 바퀴가 너무 길어지지 않게) */
const TICKER_MIN_SCORE = 5.5;
const TICKER_MAX = 20;

/** 화면을 열어두면 이 간격으로 새 데이터를 불러온다 (수집 주기 5분) */
const REFRESH_MS = 2 * 60_000;

interface ApiResponse {
  dates: string[];
  briefing: DailyBriefing;
}

export default function RadarApp({
  initialDates,
  initialBriefing,
  fresh = false,
}: {
  initialDates: string[];
  initialBriefing: DailyBriefing;
  fresh?: boolean;
}) {
  const [dates, setDates] = useState(initialDates);
  const [briefing, setBriefing] = useState(initialBriefing);
  const [loadingDate, setLoadingDate] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState(false);
  const [view, setView] = useState<ViewMode>("map");
  const [hotOnly, setHotOnly] = useState(false);
  const [showPreventive, setShowPreventive] = useState(false);
  // 해제된 특보·끝난 사고는 오늘 화면에서 자동으로 숨김 (2026-12-08 사용자 요청). 지난 날짜는 기록이라 그대로 보임
  const [showEnded, setShowEnded] = useState(false);
  // 처음 열면 중요도순 (2026-12-03 사용자 요청) — 시간순은 정렬 버튼으로
  const [sort, setSort] = useState<SortMode>("score");
  const [activeCats, setActiveCats] = useState<Set<Category>>(() => new Set(CATEGORY_ORDER));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [bounds, setBounds] = useState<MapBounds | null>(null);
  const [includeNational, setIncludeNational] = useState(true);
  const mobile = useIsMobile();
  const [sheet, setSheet] = useState<SheetState>("peek");

  // 휴대폰: 지도에서 핀을 누르면 아래 서랍을 올려 상세 내용을 보여 준다
  const select = useCallback(
    (id: string | null) => {
      setSelectedId(id);
      if (id && mobile) setSheet((s) => (s === "peek" ? "half" : s));
    },
    [mobile],
  );

  const load = useCallback(async (date: string | null): Promise<ApiResponse | null> => {
    try {
      const res = await fetch(date ? `/api/briefing?date=${date}` : "/api/briefing", { cache: "no-cache" }); // 브라우저가 ETag 로 확인 → 바뀐 게 없으면 본문을 다시 받지 않음
      if (!res.ok) return null;
      return (await res.json()) as ApiResponse;
    } catch {
      return null;
    }
  }, []);

  const changeDate = useCallback(
    async (date: string) => {
      if (date === briefing.date) return;
      setLoadingDate(date);
      try {
        const data = await load(date);
        if (data) {
          setDates(data.dates);
          setBriefing(data.briefing);
          setSelectedId(null);
        }
      } finally {
        setLoadingDate(null);
      }
    },
    [briefing.date, load],
  );

  // 첫 화면에서 '시작하기'로 들어오면(?fresh=1) 공식 기관에서 최신 정보를 먼저 모은 뒤 화면을 바꾼다
  const [freshState, setFreshState] = useState<"idle" | "loading" | "done" | "fail">(fresh ? "loading" : "idle");
  const [freshAdded, setFreshAdded] = useState(0);
  useEffect(() => {
    if (!fresh) return;
    // 새로고침하면 다시 수집하지 않도록 주소에서 ?fresh=1 을 지운다
    const url = new URL(window.location.href);
    url.searchParams.delete("fresh");
    window.history.replaceState(null, "", url.pathname + url.search);
    const before = new Set(initialBriefing.issues.map((i) => i.id));
    let alive = true;
    let hide: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      try {
        const res = await fetch("/api/briefing?fresh=1", { cache: "no-store" });
        const data = res.ok ? ((await res.json()) as ApiResponse) : null;
        if (!alive) return;
        if (!data) {
          setFreshState("fail");
        } else {
          setDates(data.dates);
          setBriefing(data.briefing);
          setFreshAdded(data.briefing.issues.filter((i) => !before.has(i.id)).length);
          setFreshState("done");
        }
      } catch {
        if (alive) setFreshState("fail");
      }
      if (alive) hide = setTimeout(() => setFreshState("idle"), 3500);
    })();
    return () => {
      alive = false;
      clearTimeout(hide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 자동 새로고침: 오늘 화면이면 최신 브리핑(자정이 지나면 새 날짜로), 지난 날짜면 날짜 목록만 갱신
  const viewingLatest = useRef(true);
  const currentDate = useRef(briefing.date);
  useEffect(() => {
    viewingLatest.current = briefing.date === dates[0];
    currentDate.current = briefing.date;
  }, [briefing.date, dates]);
  useEffect(() => {
    const timer = setInterval(async () => {
      if (document.hidden) return;
      const latest = viewingLatest.current;
      const data = await load(latest ? null : currentDate.current);
      setRefreshError(!data);
      if (!data) return;
      setDates(data.dates);
      if (latest || data.briefing.date === currentDate.current) {
        setBriefing(data.briefing);
        // 선택한 이슈가 사라졌으면 선택 해제
        setSelectedId((id) => (id && data.briefing.issues.some((i) => i.id === id) ? id : null));
      }
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const toggleCat = useCallback((c: Category) => {
    setActiveCats((prev) => {
      const next = new Set(prev);
      // 전체 끄기가 생겨 다 꺼진 상태도 있으므로 마지막 하나도 끌 수 있게 (2026-12-08)
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return next;
    });
  }, []);

  // 분류 한 번에 끄기·켜기 (2026-12-08 사용자 요청: 다 끈 다음 기상만 켜는 식으로 쓰고 싶은데 하나씩 누르기 번거로움).
  // 다 켜져 있으면 다 끄고, 하나라도 꺼져 있으면 다 켠다
  const toggleAllCats = useCallback(() => {
    setActiveCats((prev) => (prev.size === CATEGORY_ORDER.length ? new Set() : new Set(CATEGORY_ORDER)));
  }, []);

  // 지도에서 누른 지역 (시·도 / 시·군·구). 고르면 지도·목록 모두 그 지역 이슈만
  const [region, setRegion] = useState<SelectedRegion | null>(null);
  // 지도에서 지역을 누르면: 목록은 그 지역 이슈를 점수순으로, 휴대폰은 서랍을 올려 목록을 보여 준다
  const chooseRegion = useCallback(
    (r: SelectedRegion | null) => {
      setRegion(r);
      if (!r) return;
      setSort("score");
      setSelectedId(null);
      if (mobile) setSheet((s) => (s === "peek" ? "half" : s));
    },
    [mobile],
  );

  const hideEnded = briefing.date === dates[0];
  // 필터(예방문자·핫이슈·카테고리)가 적용된 이슈 — 지도 핀은 지역을 골라도 전국을 그대로 보여 준다
  const baseIssues = useMemo(
    () => briefing.issues.filter((i) => (showPreventive || !i.preventive) && activeCats.has(i.category) && (!hotOnly || isHot(i))),
    [briefing.issues, activeCats, hotOnly, showPreventive],
  );
  // 오늘: 기본은 진행 중만, '끝난 상황만 보기'를 켜면 끝난 것만 (2026-12-10 사용자 요청). 지난 날짜는 모두.
  const endedOnly = hideEnded && showEnded;
  const mapIssues = useMemo(
    () => (hideEnded ? baseIssues.filter((i) => i.resolved === endedOnly) : baseIssues),
    [baseIssues, hideEnded, endedOnly],
  );
  // 지역까지 적용 — 목록
  const visibleIssues = useMemo(() => (region ? mapIssues.filter((i) => issueInRegion(i, region)) : mapIssues), [mapIssues, region]);

  // 피드: 지도 뷰에서는 현재 지도 영역 내 이슈(+위치 없는 이슈)만
  const feedIssues = useMemo(() => {
    const list =
      view === "map"
        ? visibleIssues.filter((i) => (i.location ? inBounds(i, bounds) : includeNational))
        : visibleIssues.slice();
    return list.sort((a, b) =>
      sort === "score" ? b.score - a.score || b.publishedAt.localeCompare(a.publishedAt) : b.publishedAt.localeCompare(a.publishedAt),
    );
  }, [visibleIssues, view, bounds, includeNational, sort]);

  const selected = useMemo(() => briefing.issues.find((i) => i.id === selectedId) ?? null, [briefing.issues, selectedId]);

  // 지도 위 속보 띠: 그날 5.5점 이상 (핫 이슈만은 허전하다고 해서 2026-12-03 넓힘), 최신순 최대 TICKER_MAX 건.
  // 해제·복구 안내와 시험 문자는 빼고, 분류·예방 문자 필터는 지도와 같이 따른다
  const hotNews = useMemo(
    () =>
      baseIssues
        .filter((i) => i.score >= TICKER_MIN_SCORE && !i.resolved && !i.test)
        .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
        .slice(0, TICKER_MAX),
    [baseIssues],
  );

  const counts = useMemo(() => {
    const located = visibleIssues.filter((i) => i.location);
    return {
      inArea: located.filter((i) => inBounds(i, bounds)).length,
      located: located.length,
      national: visibleIssues.length - located.length,
      preventive: briefing.issues.filter((i) => i.preventive).length,
      ended: hideEnded ? briefing.issues.filter((i) => i.resolved && !i.preventive).length : null,
    };
  }, [visibleIssues, bounds, briefing.issues, hideEnded]);

  return (
    <div className="flex h-full flex-col">
      <TopBar
        view={view}
        onView={setView}
        hotOnly={hotOnly}
        onHotOnly={setHotOnly}
        activeCats={activeCats}
        onToggleCat={toggleCat}
        onToggleAllCats={toggleAllCats}
        dates={dates}
        date={briefing.date}
        loadingDate={loadingDate}
        onDate={changeDate}
        lastCollected={briefing.lastCollected}
        refreshError={refreshError}
        compact={mobile}
      />
      <div className="flex min-h-0 flex-1 flex-col md:flex-row md:gap-3 md:p-3 md:pt-0">
        {/* 휴대폰: 지도가 화면을 가득 채우고, 목록은 아래 서랍(Sidebar)으로 */}
        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-t border-line bg-panel-2 md:rounded-[4px] md:border">
          {/* 실을 이슈가 없으면 띠를 아예 숨김 (2026-12-03 사용자 요청) */}
          {view === "map" && hotNews.length > 0 && <HotTicker issues={hotNews} today={briefing.date === dates[0]} onSelect={select} />}
          <div className="relative min-h-0 flex-1">
          {view === "map" ? (
            <MapView
              issues={mapIssues}
              hudIssues={baseIssues}
              selectedId={selectedId}
              onSelect={select}
              onBounds={setBounds}
              region={region}
              onRegion={chooseRegion}
              bottomInset={mobile && sheet === "half" ? sheetCover() : 0}
            />
          ) : (
            <StatsView activeCats={activeCats} hotOnly={hotOnly} />
          )}
          {freshState !== "idle" && <FreshToast state={freshState} added={freshAdded} />}
          </div>
        </main>
        {/* 휴대폰: 접힌 서랍 높이만큼 비워 둬서 지도 아래쪽(범례)이 가려지지 않게 */}
        {view === "map" && <div className="h-[calc(var(--sheet-peek)+env(safe-area-inset-bottom))] shrink-0 md:hidden" />}
        {/* 통계 화면은 넓게 쓰도록 타임라인을 숨김 */}
        {view === "map" && (
        <Sidebar
          mobile={mobile}
          sheet={sheet}
          onSheet={setSheet}
          view={view}
          briefing={briefing}
          issues={feedIssues}
          sort={sort}
          onSort={setSort}
          selected={selected}
          onSelect={select}
          counts={counts}
          includeNational={includeNational}
          onIncludeNational={setIncludeNational}
          showPreventive={showPreventive}
          onShowPreventive={setShowPreventive}
          showEnded={showEnded}
          onShowEnded={setShowEnded}
          region={region}
          onClearRegion={() => setRegion(null)}
        />
        )}
      </div>
    </div>
  );
}

/** 휴대폰에서 서랍을 절반 올렸을 때 지도를 가리는 높이(px) — 서랍 높이 52dvh 에서 접힌 높이를 뺀 값 */
function sheetCover(): number {
  const vh = window.visualViewport?.height ?? window.innerHeight;
  const peek = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--sheet-peek")) || 68;
  return Math.max(0, vh * 0.52 - peek);
}

/** '시작하기'로 들어왔을 때 최신 정보 수집 진행 표시 */
function FreshToast({ state, added }: { state: "loading" | "done" | "fail"; added: number }) {
  const text =
    state === "loading"
      ? "공식 기관 7곳에서 최신 이슈를 불러오는 중…"
      : state === "done"
        ? added > 0
          ? `최신 정보로 업데이트했어요 · 새 이슈 ${added}건`
          : "최신 정보로 업데이트했어요"
        : "최신 정보를 불러오지 못했어요. 잠시 후 자동으로 다시 시도해요";
  return (
    <div className="pointer-events-none absolute inset-x-0 top-3 z-[1100] flex justify-center px-3">
      <div
        role="status"
        className="flex items-center gap-2.5 rounded-[4px] border border-line bg-card px-4 py-2 text-[13.5px] font-semibold text-ink shadow-sm"
      >
        {state === "loading" ? (
          <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-line border-t-accent" />
        ) : (
          <span className={`inline-block h-2 w-2 rounded-full ${state === "done" ? "bg-ok-ink" : "bg-warn-ink"}`} />
        )}
        {text}
      </div>
    </div>
  );
}
