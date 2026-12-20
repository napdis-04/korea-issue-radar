"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CATEGORY_ORDER } from "@/lib/categories";
import { inBounds, isHot } from "@/lib/format";
import { issueInRegion, type SelectedRegion } from "@/lib/regionSelect";
import { useIsMobile } from "@/lib/useIsMobile";
import type { Category, DailyBriefing, Issue, MapBounds } from "@/lib/types";
import type { AnomalyResult } from "@/lib/anomaly";
import TopBar from "./TopBar";
import Sidebar from "./Sidebar";
import HotTicker from "./map/HotTicker";
import ReplayBar from "./map/ReplayBar";
import { liveAt } from "@/lib/replay";
import { formatKm, matchRoute } from "@/lib/routeMatch";
import { regionKey, routeKey, useSaved } from "@/lib/saved";
import type { RouteState } from "./RoutePanel";
import Welcome from "./Welcome";

// 지도 코드(Leaflet)는 화면이 다 준비될 때까지 기다리지 않고 이 파일이 읽히자마자 받기 시작 → 지도가 더 빨리 뜸
const loadMap = () => import("./map/MapView");
if (typeof window !== "undefined") void loadMap();
const MapView = dynamic(loadMap, { ssr: false, loading: () => <MapLoading /> });
const StatsView = dynamic(() => import("./stats/StatsView"), { ssr: false, loading: () => <StatsSkeleton /> });
// 리포트 카드 창은 누를 때만 받는다 (첫 화면 코드에서 뺌, 2026-12-12 최적화)
const ReportDialog = dynamic(() => import("./ReportDialog"), { ssr: false });
// 경로 확인 패널도 누를 때만 받는다 (2026-12-17)
const RoutePanel = dynamic(() => import("./RoutePanel"), { ssr: false });

/** 지도 코드를 받는 1~2초 동안: 빈 칸 대신 레이더 원과 회전 띠 (2026-12-20 첫 방문 점검) */
function MapLoading() {
  return (
    <div className="relative flex h-full items-center justify-center overflow-hidden bg-[#0b1220]" role="status" aria-label="지도를 준비하는 중">
      <div className="relative aspect-square h-[min(70%,70vw)]">
        {[1, 0.7, 0.4].map((k) => (
          <div key={k} className="absolute rounded-full border border-[#8cbeff]/20" style={{ inset: `${((1 - k) / 2) * 100}%` }} />
        ))}
        <div className="absolute inset-0 animate-spin rounded-full [animation-duration:2.4s]" style={{ background: "conic-gradient(from 0deg, rgba(120,190,255,0.22), transparent 18%)" }} />
      </div>
      <span className="absolute bottom-8 text-[13px] font-semibold tracking-wide text-white/60">지도를 준비하는 중…</span>
    </div>
  );
}

/** 통계 코드를 받는 동안: 실제 배치와 비슷한 회색 칸 */
export function StatsSkeleton() {
  return (
    <div className="h-full overflow-hidden p-4" role="status" aria-label="통계를 불러오는 중">
      <div className="mx-auto grid max-w-[1200px] animate-pulse gap-3 lg:grid-cols-12">
        <div className="h-7 w-48 rounded-[3px] bg-line lg:col-span-12" />
        <div className="h-40 rounded-[4px] bg-line/70 lg:col-span-12" />
        <div className="h-56 rounded-[4px] bg-line/70 lg:col-span-7" />
        <div className="h-56 rounded-[4px] bg-line/70 lg:col-span-5" />
      </div>
    </div>
  );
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

/** CCTV만 보기일 때 지도에 이슈를 그리지 않음 (매번 새 배열이면 지도가 다시 그려져서 하나로) */
const NO_ISSUES: Issue[] = [];

export default function RadarApp({
  initialDates,
  initialBriefing,
  fresh = false,
  initialIssue = null,
}: {
  initialDates: string[];
  initialBriefing: DailyBriefing;
  fresh?: boolean;
  /** 사건 공유 링크(?issue=…&date=…)로 들어오면 그 사건을 바로 펼침 */
  initialIssue?: string | null;
}) {
  const [dates, setDates] = useState(initialDates);
  const [briefing, setBriefing] = useState(initialBriefing);
  const [loadingDate, setLoadingDate] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState(false);
  const [view, setView] = useState<ViewMode>("map");
  // 지도/통계를 주소에 남긴다 (?view=stats) — 새로고침·링크 공유·뒤로 가기 (2026-12-20 첫 방문 점검)
  useEffect(() => {
    const read = () => setView(new URL(window.location.href).searchParams.get("view") === "stats" ? "stats" : "map");
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const changeView = useCallback((v: ViewMode) => {
    setView(v);
    const url = new URL(window.location.href);
    if (v === "stats") url.searchParams.set("view", "stats");
    else url.searchParams.delete("view");
    if (url.href !== window.location.href) window.history.pushState(null, "", url.pathname + url.search);
  }, []);
  const [hotOnly, setHotOnly] = useState(false);
  const [showPreventive, setShowPreventive] = useState(false);
  // 해제된 특보·끝난 사고는 오늘 화면에서 자동으로 숨김 (2026-12-08 사용자 요청). 지난 날짜는 기록이라 그대로 보임
  const [showEnded, setShowEnded] = useState(false);
  // 처음 열면 중요도순 (2026-12-03 사용자 요청) — 시간순은 정렬 버튼으로
  const [sort, setSort] = useState<SortMode>("score");
  const [activeCats, setActiveCats] = useState<Set<Category>>(() => new Set(CATEGORY_ORDER));
  const [selectedId, setSelectedId] = useState<string | null>(initialIssue);
  const [bounds, setBounds] = useState<MapBounds | null>(null);
  const [includeNational, setIncludeNational] = useState(true);
  const mobile = useIsMobile();
  const [sheet, setSheet] = useState<SheetState>("peek");
  // 경로 확인 (아래 "경로 확인" 묶음) · 연쇄만 보기 — 하루 재생과 서로 끄므로 위에 둠
  const [routeOpen, setRouteOpen] = useState(false);
  const [route, setRoute] = useState<RouteState | null>(null);
  // 경로 확인 "CCTV만 보기" (2026-12-20): 지도·목록에 이슈 대신 가는 길의 도로 CCTV만
  const [routeCctv, setRouteCctv] = useState(false);
  const cctvMode = routeCctv && !!route;
  const [chainsOnly, setChainsOnly] = useState(false);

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

  // 평소 대비 (관제 피드 한 줄). 날짜를 바꾸면 그날 기준으로 다시, 오늘이면 새로고침 때마다 (서버가 1분 저장)
  const [anomaly, setAnomaly] = useState<AnomalyResult | null>(null);
  const isLatest = briefing.date === dates[0];
  useEffect(() => {
    let alive = true;
    fetch(isLatest ? "/api/anomaly" : `/api/anomaly?date=${briefing.date}`)
      .then((r) => (r.ok ? (r.json() as Promise<AnomalyResult>) : null))
      .then((d) => alive && setAnomaly(d && d.windowDays >= 7 ? d : null))
      .catch(() => alive && setAnomaly(null));
    return () => {
      alive = false;
    };
  }, [briefing.date, briefing.generatedAt, isLatest]);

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

  // ── 하루 재생 (2026-12-12): 그날 0시부터 이슈가 생기고 끝나는 모습을 지도에서 재생. 1배 = 1초에 30분
  const [replay, setReplay] = useState<{ t: number; playing: boolean; speed: number } | null>(null);
  const replayEnd = isLatest ? kstMinuteNow() : 1440;
  const tRef = useRef(0);
  const startReplay = useCallback(() => {
    tRef.current = 0;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setReplay({ t: 0, playing: !still, speed: 1 });
    setRouteOpen(false);
    setRoute(null);
    setSelectedId(null);
    setRegion(null);
  }, []);
  const playing = !!replay?.playing;
  const speed = replay?.speed ?? 1;
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      tRef.current = Math.min(replayEnd, tRef.current + ((now - last) / 1000) * 30 * speed);
      last = now;
      const done = tRef.current >= replayEnd;
      // 화면은 5분 단위로만 바꾼다 (지도 다시 그리기를 줄임)
      const step = done ? replayEnd : Math.floor(tRef.current / 5) * 5;
      setReplay((r) => (r ? (r.t === step && !done ? r : { ...r, t: step, playing: !done }) : r));
      if (!done) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, replayEnd]);
  // 날짜를 바꾸거나 통계로 가면 재생 끝
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReplay(null);
  }, [briefing.date, view]);
  const replayAt = replay ? replay.t : null;
  const [reportOpen, setReportOpen] = useState(false);

  // ── 경로 확인 (2026-12-17 사용자 요청 "출발지와 목적지 검색하면 가는 길 그 사이에 무슨 일이 있는지"):
  // 경로를 찾으면 지도·목록을 그 길 근처의 이슈만으로 줄이고, 목록은 출발지에서 가까운 순서로
  const openRoute = useCallback(() => {
    if (routeOpen) {
      setRouteOpen(false);
      setRoute(null);
      return;
    }
    // 하루 재생·연쇄·지역 고르기와 함께 쓰지 않음 (지도가 한 가지만 보여 주게)
    setReplay(null);
    setChainsOnly(false);
    setRegion(null);
    setSelectedId(null);
    setRouteOpen(true);
  }, [routeOpen]);
  const closeRoute = useCallback(() => {
    setRouteOpen(false);
    setRoute(null);
    setRouteCctv(false);
  }, []);
  const changeRoute = useCallback(
    (r: RouteState | null) => {
      setRoute(r);
      if (!r) setRouteCctv(false);
      setSelectedId(null);
      // 휴대폰: 경로 전체가 보이게 서랍을 접는다 (반쯤 올리면 지도 남는 높이가 100px 남짓이라 길이 잘림). 목록은 서랍을 올려서 봄.
      if (r && mobile) setSheet("peek");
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
  // 분류 버튼 옆 건수: 분류 필터만 빼고 지금 목록과 같은 조건 (2026-12-20)
  const catCounts = useMemo(() => {
    const m: Partial<Record<Category, number>> = {};
    for (const i of briefing.issues) {
      if ((!showPreventive && i.preventive) || (hotOnly && !isHot(i)) || (hideEnded && i.resolved !== endedOnly)) continue;
      m[i.category] = (m[i.category] ?? 0) + 1;
    }
    return m;
  }, [briefing.issues, showPreventive, hotOnly, hideEnded, endedOnly]);
  // 재생 중에는 그 시각에 진행 중이던 이슈만 (끝남 필터 대신 끝난 시각으로)
  const routeHits = useMemo(() => (route ? matchRoute(route.result.path, baseIssues) : null), [route, baseIssues]);
  const mapIssues = useMemo(
    () =>
      routeHits
        ? baseIssues.filter((i) => routeHits.has(i.id))
        : replayAt !== null
        ? baseIssues.filter((i) => liveAt(i, replayAt))
        : hideEnded
          ? baseIssues.filter((i) => i.resolved === endedOnly)
          : baseIssues,
    [baseIssues, hideEnded, endedOnly, replayAt, routeHits],
  );
  // 경로 위 이슈: 출발지에서 가까운 순 + 카드에 "출발 12km · 길에서 300m"
  const routeIssues = useMemo(
    () => (routeHits ? mapIssues.slice().sort((a, b) => routeHits.get(a.id)!.alongKm - routeHits.get(b.id)!.alongKm) : []),
    [mapIssues, routeHits],
  );
  const routeNotes = useMemo(() => {
    const m = new Map<string, string[]>();
    routeHits?.forEach((h, id) => m.set(id, [`경로 · 출발 ${formatKm(h.alongKm)} 지점${h.offKm >= 0.1 ? ` · 길에서 ${formatKm(h.offKm)}` : ""}`]));
    return m;
  }, [routeHits]);
  // ── 내 길·내 동네 (2026-12-20): 이 브라우저에 저장한 경로·지역. 목록 위에 "지금 이슈 N건"과 함께, 누르면 바로 그 화면
  const saved = useSaved();
  const savedRows = useMemo(() => {
    const live = hideEnded ? baseIssues.filter((i) => !i.resolved) : baseIssues;
    return saved.list.map((s) => ({
      key: s.key,
      kind: s.kind,
      label: s.label,
      count: s.kind === "route" ? matchRoute(s.route.result.path, live).size : live.filter((i) => issueInRegion(i, s.region)).length,
    }));
  }, [saved.list, baseIssues, hideEnded]);
  const openSaved = useCallback(
    (key: string) => {
      const s = saved.list.find((x) => x.key === key);
      if (!s) return;
      setReplay(null);
      setChainsOnly(false);
      setSelectedId(null);
      if (s.kind === "route") {
        setRegion(null);
        setRoute(s.route);
        setRouteOpen(true);
        if (mobile) setSheet("peek");
      } else {
        setRouteOpen(false);
        setRoute(null);
        chooseRegion({ ...s.region, fly: true });
      }
    },
    [saved.list, mobile, chooseRegion],
  );
  const routeSaveKey = route ? routeKey(route) : null;
  const regionSaveKey = region ? regionKey(region) : null;
  const toggleSaveRoute = useCallback(() => {
    if (!route) return;
    saved.toggle({ kind: "route", key: routeKey(route), label: `${route.from.name} → ${route.to.name}`, route });
  }, [route, saved]);
  const toggleSaveRegion = useCallback(() => {
    if (!region) return;
    const { fly: _fly, ...r } = region;
    void _fly;
    saved.toggle({ kind: "region", key: regionKey(region), label: region.name, region: r });
  }, [region, saved]);
  const savedKeys = useMemo(() => new Set(saved.list.map((s) => s.key)), [saved.list]);

  // ── 재난 연쇄 (2026-12-12 사용자 요청 "연쇄를 누르면 타임라인에 연쇄가 되는 것들만"):
  // 지도에 그릴 수 있는 연결(양쪽 다 지금 지도에 있고 위치가 있음)만. 켜면 목록도 그 이슈들만, 원인 → 영향 순서로 붙여서
  const chains = useMemo(() => {
    const byId = new Map(mapIssues.filter((i) => i.location).map((i) => [i.id, i]));
    const seen = new Set<string>();
    const rels = (briefing.relations ?? []).filter((r) => {
      const k = `${r.from}>${r.to}`;
      if (seen.has(k) || !byId.has(r.from) || !byId.has(r.to)) return false;
      seen.add(k);
      return true;
    });
    // 이슈마다 "원인 · 대설특보 → 고속도로 사고" 같은 설명 (목록 카드에 한 줄)
    const notes = new Map<string, string[]>();
    for (const r of rels) {
      notes.set(r.from, [...(notes.get(r.from) ?? []), `원인 · ${r.label}`]);
      notes.set(r.to, [...(notes.get(r.to) ?? []), `영향 · ${r.label}`]);
    }
    // 목록 순서: 최근 원인부터, 원인 바로 뒤에 그 영향
    const order: string[] = [];
    rels
      .slice()
      .sort((a, b) => byId.get(b.from)!.publishedAt.localeCompare(byId.get(a.from)!.publishedAt))
      .forEach((r) => [r.from, r.to].forEach((id) => !order.includes(id) && order.push(id)));
    return { count: rels.length, order, notes };
  }, [mapIssues, briefing.relations]);
  // 연쇄만 보기 중 지도에 그릴 이슈: 연쇄로 이어진 것만 (2026-12-20 사용자 "연쇄를 눌렀을 때 확 확대되면서 UI가 이상해졌어":
  // 목록만 줄고 지도에는 200개 넘는 핀이 그대로 남아, 확대되는 순간 화면이 핀으로 덮였음)
  const chainIssues = useMemo(() => {
    if (!chainsOnly) return null;
    const ids = new Set(chains.order);
    return mapIssues.filter((i) => ids.has(i.id));
  }, [chainsOnly, chains, mapIssues]);
  // 날짜를 바꾸면 끔 (그날 연쇄가 없을 수 있음)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setChainsOnly(false);
  }, [briefing.date]);

  // 지역까지 적용 — 목록
  const visibleIssues = useMemo(() => (region ? mapIssues.filter((i) => issueInRegion(i, region)) : mapIssues), [mapIssues, region]);

  // 피드: 지도 뷰에서는 현재 지도 영역 내 이슈(+위치 없는 이슈)만
  const feedIssues = useMemo(() => {
    if (routeHits && view === "map") return routeIssues;
    // 연쇄만 보기: 지도 영역·지역과 상관없이 그날 연쇄 이슈 전부 (연결된 짝이 화면 밖이어도 같이 보이게)
    if (chainsOnly && view === "map") {
      const byId = new Map(mapIssues.map((i) => [i.id, i]));
      return chains.order.map((id) => byId.get(id)!).filter(Boolean);
    }
    const list =
      view === "map"
        ? visibleIssues.filter((i) => (i.location ? inBounds(i, bounds) : includeNational))
        : visibleIssues.slice();
    return list.sort((a, b) =>
      sort === "score" ? b.score - a.score || b.publishedAt.localeCompare(a.publishedAt) : b.publishedAt.localeCompare(a.publishedAt),
    );
  }, [visibleIssues, view, bounds, includeNational, sort, chainsOnly, chains, mapIssues, routeHits, routeIssues]);

  const selected = useMemo(() => briefing.issues.find((i) => i.id === selectedId) ?? null, [briefing.issues, selectedId]);
  // 휴대폰에서 공유 링크로 들어오면 서랍을 올려 그 사건 내용을 바로 보여 줌
  const openedShared = useRef(false);
  useEffect(() => {
    if (!initialIssue || !mobile || openedShared.current) return;
    openedShared.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSheet((s) => (s === "peek" ? "half" : s));
  }, [initialIssue, mobile]);
  // 펼친 사건을 주소에 남김 (?issue=…&date=…) — 주소창을 복사해도 그 사건 링크가 되게. 기록이 쌓이지 않게 replaceState (2026-12-20)
  useEffect(() => {
    const url = new URL(window.location.href);
    if (selected) {
      url.searchParams.set("issue", selected.id);
      url.searchParams.set("date", briefing.date);
    } else {
      url.searchParams.delete("issue");
      url.searchParams.delete("date");
    }
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url.pathname + url.search);
  }, [selected, briefing.date]);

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
      <Welcome />
      <TopBar
        view={view}
        onView={changeView}
        hotOnly={hotOnly}
        onHotOnly={setHotOnly}
        activeCats={activeCats}
        onToggleCat={toggleCat}
        onToggleAllCats={toggleAllCats}
        catCounts={view === "map" && replayAt === null && !route ? catCounts : undefined}
        dates={dates}
        date={briefing.date}
        loadingDate={loadingDate}
        onDate={changeDate}
        lastCollected={briefing.lastCollected}
        refreshError={refreshError}
        compact={mobile}
        replaying={replay !== null}
        onReplay={() => (replay ? setReplay(null) : startReplay())}
        onReport={() => setReportOpen(true)}
      />
      {reportOpen && <ReportDialog date={briefing.date} isToday={isLatest} onClose={() => setReportOpen(false)} />}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row md:gap-3 md:p-3 md:pt-0">
        {/* 휴대폰: 지도가 화면을 가득 채우고, 목록은 아래 서랍(Sidebar)으로 */}
        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-t border-line bg-panel-2 md:rounded-[4px] md:border">
          {/* 실을 이슈가 없으면 띠를 아예 숨김 (2026-12-03 사용자 요청) */}
          {view === "map" && replayAt === null && hotNews.length > 0 && <HotTicker issues={hotNews} today={briefing.date === dates[0]} onSelect={select} />}
          <div className="relative min-h-0 flex-1">
          {view === "map" ? (
            <MapView
              collected={isLatest ? { items: briefing.lastCollected, refreshError } : null}
              issues={cctvMode ? NO_ISSUES : (chainIssues ?? mapIssues)}
              hudIssues={replayAt !== null ? mapIssues : baseIssues}
              relations={briefing.relations}
              showChains={chainsOnly}
              chainCount={chains.count}
              onToggleChains={() => {
                setChainsOnly((v) => !v);
                setRouteOpen(false);
                setRoute(null);
              }}
              anomaly={replayAt !== null ? null : anomaly}
              replayAt={replayAt}
              onReplay={() => (replay ? setReplay(null) : startReplay())}
              onReport={() => setReportOpen(true)}
              selectedId={selectedId}
              onSelect={select}
              onBounds={setBounds}
              region={region}
              onRegion={chooseRegion}
              bottomInset={mobile && sheet === "half" ? sheetCover() : 0}
              routeOpen={routeOpen}
              onToggleRoute={openRoute}
              route={route ? { path: route.result.path, from: route.from, to: route.to } : null}
            />
          ) : (
            <StatsView activeCats={activeCats} hotOnly={hotOnly} />
          )}
          {view === "map" && routeOpen && <RoutePanel route={route} onRoute={changeRoute} hits={routeIssues} compact={mobile} onClose={closeRoute} cctvOnly={cctvMode} onCctvOnly={(v) => { setRouteCctv(v); setSelectedId(null); }} />}
          {freshState !== "idle" && <FreshToast state={freshState} added={freshAdded} />}
          {view === "map" && replay && (
            <ReplayBar
              t={replay.t}
              end={replayEnd}
              playing={replay.playing}
              speed={replay.speed}
              count={mapIssues.length}
              onPlay={(v) => {
                // 끝에서 다시 누르면 처음부터
                if (v && tRef.current >= replayEnd) tRef.current = 0;
                setReplay((r) => r && { ...r, playing: v, t: v && r.t >= replayEnd ? 0 : r.t });
              }}
              onSeek={(t) => {
                tRef.current = t;
                setReplay((r) => r && { ...r, t });
              }}
              onSpeed={(s) => setReplay((r) => r && { ...r, speed: s })}
              onClose={() => setReplay(null)}
            />
          )}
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
          saved={view === "map" && replayAt === null ? { rows: savedRows, onOpen: openSaved, onRemove: saved.remove } : null}
          regionSaved={regionSaveKey ? { on: savedKeys.has(regionSaveKey), onToggle: toggleSaveRegion } : null}
          routeSaved={routeSaveKey ? { on: savedKeys.has(routeSaveKey), onToggle: toggleSaveRoute } : null}
          chains={chainsOnly && view === "map" && !route ? { count: chains.count, notes: chains.notes, onClear: () => setChainsOnly(false) } : null}
          route={route && view === "map" ? { from: route.from.name, to: route.to.name, count: routeIssues.length, notes: routeNotes, onClear: closeRoute, cctvPath: cctvMode ? route.result.path : null } : null}
        />
        )}
      </div>
    </div>
  );
}

/** 지금 한국 시각 (0시부터 몇 분) */
function kstMinuteNow(): number {
  const k = new Date(Date.now() + 9 * 3600_000);
  return k.getUTCHours() * 60 + k.getUTCMinutes();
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
