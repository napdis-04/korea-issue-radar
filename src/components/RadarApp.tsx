"use client";

import dynamic from "next/dynamic";
import { useCallback, useMemo, useState } from "react";
import { CATEGORY_ORDER } from "@/lib/categories";
import { inBounds, isHot } from "@/lib/format";
import type { Category, DailyBriefing, MapBounds } from "@/lib/types";
import TopBar from "./TopBar";
import Sidebar from "./Sidebar";

const MapView = dynamic(() => import("./map/MapView"), { ssr: false, loading: () => <CanvasLoading /> });
const MindMapView = dynamic(() => import("./mindmap/MindMapView"), { ssr: false, loading: () => <CanvasLoading /> });

function CanvasLoading() {
  return <div className="flex h-full items-center justify-center text-sm text-mute">불러오는 중…</div>;
}

export type ViewMode = "map" | "mindmap";
export type SortMode = "time" | "score";

export default function RadarApp({ dates, initialBriefing }: { dates: string[]; initialBriefing: DailyBriefing }) {
  const [briefing, setBriefing] = useState(initialBriefing);
  const [loadingDate, setLoadingDate] = useState<string | null>(null);
  const [view, setView] = useState<ViewMode>("map");
  const [hotOnly, setHotOnly] = useState(false);
  const [sort, setSort] = useState<SortMode>("time");
  const [activeCats, setActiveCats] = useState<Set<Category>>(() => new Set(CATEGORY_ORDER));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [bounds, setBounds] = useState<MapBounds | null>(null);
  const [includeNational, setIncludeNational] = useState(true);

  const changeDate = useCallback(
    async (date: string) => {
      if (date === briefing.date) return;
      setLoadingDate(date);
      try {
        const res = await fetch(`/api/briefing?date=${date}`);
        if (res.ok) {
          setBriefing(await res.json());
          setSelectedId(null);
        }
      } finally {
        setLoadingDate(null);
      }
    },
    [briefing.date],
  );

  const toggleCat = useCallback((c: Category) => {
    setActiveCats((prev) => {
      const next = new Set(prev);
      if (next.has(c)) {
        if (next.size > 1) next.delete(c);
      } else next.add(c);
      return next;
    });
  }, []);

  // 필터(핫이슈·카테고리)가 적용된 이슈 — 지도/마인드맵 공통
  const visibleIssues = useMemo(
    () => briefing.issues.filter((i) => activeCats.has(i.category) && (!hotOnly || isHot(i))),
    [briefing.issues, activeCats, hotOnly],
  );

  // 피드: 지도 뷰에서는 현재 지도 영역 내 이슈(+전국 이슈)만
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

  const counts = useMemo(() => {
    const located = visibleIssues.filter((i) => i.location);
    return {
      inArea: located.filter((i) => inBounds(i, bounds)).length,
      located: located.length,
      national: visibleIssues.length - located.length,
    };
  }, [visibleIssues, bounds]);

  return (
    <div className="flex h-full flex-col">
      <TopBar
        view={view}
        onView={setView}
        hotOnly={hotOnly}
        onHotOnly={setHotOnly}
        activeCats={activeCats}
        onToggleCat={toggleCat}
        dates={dates}
        date={briefing.date}
        loadingDate={loadingDate}
        onDate={changeDate}
      />
      <div className="flex min-h-0 flex-1 gap-3 p-3 pt-0">
        <main className="relative min-w-0 flex-1 overflow-hidden rounded-xl border border-line bg-panel-2 shadow-sm">
          {view === "map" ? (
            <MapView issues={visibleIssues} selectedId={selectedId} onSelect={setSelectedId} onBounds={setBounds} />
          ) : (
            <MindMapView briefing={briefing} issues={visibleIssues} selectedId={selectedId} onSelect={setSelectedId} />
          )}
        </main>
        <Sidebar
          view={view}
          briefing={briefing}
          issues={feedIssues}
          sort={sort}
          onSort={setSort}
          selected={selected}
          onSelect={setSelectedId}
          counts={counts}
          includeNational={includeNational}
          onIncludeNational={setIncludeNational}
        />
      </div>
    </div>
  );
}
