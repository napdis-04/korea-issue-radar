"use client";

import { useEffect, useState } from "react";
import { CATEGORIES, CATEGORY_ORDER, QUAKE_MARK } from "@/lib/categories";
import { onThemeChange } from "@/lib/theme";
import type { SelectedRegion } from "@/lib/regionSelect";
import { NEON_FILL } from "@/lib/regionStats";
import type { Issue, IssueRelation, MapBounds } from "@/lib/types";
import type { AnomalyResult } from "@/lib/anomaly";
import RegionSearch from "./RegionSearch";
import LeafletMapView from "./LeafletMapView";
import type { RouteDraw } from "./RouteLayer";
import type { CollectedInfo } from "./CollectedStamp";

export interface MapViewProps {
  issues: Issue[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onBounds: (b: MapBounds) => void;
  basemap?: Basemap;
  /** 지도에서 고른 지역 (없으면 전국) */
  region?: SelectedRegion | null;
  onRegion?: (r: SelectedRegion | null) => void;
  /** 지도 아래쪽이 서랍에 가려진 높이(px, 휴대폰). 고른 핀을 그만큼 위로 올려 보이게 한다 */
  bottomInset?: number;
  /** 관제 피드·이름표 글자 배율 (MapView 의 글자 크기 설정) */
  fontScale?: number;
  /** 관제 피드(LIVE)가 셀 이슈 — 지도 핀이 끝난 상황만 보일 때도 진행 중을 센다. 없으면 issues */
  hudIssues?: Issue[];
  /** 재난 연쇄 (원인 → 영향). 이슈를 고르면 그 연결선, "연쇄 보기"를 켜면 전부 */
  relations?: IssueRelation[];
  /** 평소 대비 (관제 피드에 한 줄) */
  anomaly?: AnomalyResult | null;
  /** 하루 재생 중이면 지금 재생 시각(분), 아니면 null */
  replayAt?: number | null;
  /** 휴대폰: 머리줄 대신 지도 설정 메뉴에 두는 하루 재생·리포트 */
  onReplay?: () => void;
  onReport?: () => void;
  /** 연쇄만 보기 (RadarApp 이 가짐 — 켜면 목록도 연쇄 이슈만) */
  showChains?: boolean;
  /** 지도에 그릴 수 있는 연결 수 */
  chainCount?: number;
  onToggleChains?: () => void;
  /** 경로 확인 패널이 열려 있는지 · 열고 닫기 (RadarApp 이 가짐) */
  routeOpen?: boolean;
  onToggleRoute?: () => void;
  /** 찾은 경로 (선 + 출발·도착) */
  route?: RouteDraw | null;
  /** 관제 피드의 "마지막 수집" (오늘 화면일 때만) */
  collected?: CollectedInfo | null;
}

export type Basemap = "normal" | "satellite" | "dark";

const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const ESRI = "Tiles &copy; Esri — Esri, Maxar, Earthstar Geographics, GIS User Community";
const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

export interface BasemapLayer {
  url: string;
  attribution: string;
  className?: string;
}

/**
 * 지도 바탕 (모두 무료·무키 타일, 출처 표기 포함).
 * 지명은 세 바탕 모두 일반 지도(OpenStreetMap)의 한글 글자 그대로 (2026-12-03 사용자 요청).
 * - 위성: Esri 지명 층은 영어뿐이라 빼고, 같은 OSM 타일을 "글자만" 층(kir-tiles-labels)으로 위성 사진 위에 겹침
 *   (색을 뒤집어 바탕은 검게 → 화면(screen) 섞기로 검정은 사라지고 글자만 밝게 남음)
 * - 어두운: OSM 을 뒤집어 어둡게 + 같은 "글자만" 층을 한 번 더 겹쳐 지역 이름을 밝게
 * 글자 뒤 테두리(kir-tiles-halo): 글자만 검게 뽑아 살짝 번지게 한 층을 곱하기(multiply)로 깔아, 흰 글자가 바탕과 섞여 흐려 보이지 않게.
 * 같은 주소의 타일이라 겹친 층들은 브라우저에 받아 둔 그림을 다시 씀 (추가 다운로드 없음).
 */
export const BASEMAPS: Record<Basemap, { label: string; layers: BasemapLayer[] }> = {
  normal: { label: "일반", layers: [{ url: OSM_TILES, attribution: OSM, className: "kir-tiles" }] },
  satellite: {
    label: "위성",
    layers: [
      { url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", attribution: ESRI, className: "kir-tiles-sat" },
      { url: OSM_TILES, attribution: "", className: "kir-tiles-halo" },
      { url: OSM_TILES, attribution: OSM, className: "kir-tiles-labels" },
    ],
  },
  dark: {
    label: "어두운",
    // CARTO 어두운 지도는 2026년부터 키 필요("API KEY REQUIRED") → 일반 지도 색을 뒤집어 어둡게 (한글 지명 유지)
    layers: [
      { url: OSM_TILES, attribution: OSM, className: "kir-tiles-dark" },
      { url: OSM_TILES, attribution: "", className: "kir-tiles-halo" },
      { url: OSM_TILES, attribution: "", className: "kir-tiles-labels kir-tiles-labels-dark" },
    ],
  },
};
const BASEMAP_KEY = "kir:basemap";
/** 지도 글자 크기 (LIVE FEED·이름표) — 2026-12-03 사용자 요청. 이 브라우저에 기억 */
const FONT_KEY = "kir:mapfs";
const FONT_STEPS = [
  { v: 0.85, label: "작게" },
  { v: 1, label: "보통" },
  { v: 1.15, label: "크게" },
  { v: 1.3, label: "아주 크게" },
];

/** 지도 (Leaflet + OpenStreetMap/Esri 타일). 카카오맵 경로는 2026-12-02 삭제 — 지역 색칠·레이더 등 새 기능이 Leaflet 전용이라 */
export default function MapView(props: MapViewProps) {
  const [basemap, setBasemap] = useState<Basemap>("normal");
  // 고른 바탕은 이 브라우저에 기억 (처음 그릴 때는 서버 화면과 같게 "일반" → 읽어 온 뒤 바꿈)
  useEffect(() => {
    const saved = window.localStorage.getItem(BASEMAP_KEY);
    // 저장된 바탕이 없으면 어두운 지도 (네온 지역 색이 가장 잘 보임, 2026-12-02)
    const initial = saved && saved in BASEMAPS ? (saved as Basemap) : "dark";
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBasemap(initial);
    // 화면 테마를 바꾸면 일반↔어두운 지도도 함께 바꾼다 (위성은 그대로)
    return onThemeChange((t) => {
      setBasemap((b) => {
        const next = t === "dark" && b === "normal" ? "dark" : t === "light" && b === "dark" ? "normal" : b;
        if (next !== b) window.localStorage.setItem(BASEMAP_KEY, next);
        return next;
      });
    });
  }, []);
  const [fsStep, setFsStep] = useState(1);
  useEffect(() => {
    const raw = window.localStorage.getItem(FONT_KEY);
    if (raw === null) return; // 처음이면 "보통"
    const saved = Number(raw);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (Number.isInteger(saved) && saved >= 0 && saved < FONT_STEPS.length) setFsStep(saved);
  }, []);
  const changeFs = (d: number) =>
    setFsStep((s) => {
      const n = Math.min(FONT_STEPS.length - 1, Math.max(0, s + d));
      window.localStorage.setItem(FONT_KEY, String(n));
      return n;
    });
  const fontScale = FONT_STEPS[fsStep].v;
  const [toolsOpen, setToolsOpen] = useState(false);
  const choose = (b: Basemap) => {
    setBasemap(b);
    window.localStorage.setItem(BASEMAP_KEY, b);
  };
  return (
    <div className="relative h-full w-full" role="region" aria-label="이슈 지도 (같은 이슈를 이슈 목록에서 글로도 볼 수 있어요)" data-basemap={basemap} style={{ "--mfs": fontScale } as React.CSSProperties}>
      <LeafletMapView {...props} basemap={basemap} fontScale={fontScale} />
      {/* 오른쪽 위: 글자 크기 · 지도 바탕. 휴대폰은 지도를 많이 가려서 "지도 설정" 버튼 하나로 접어 둠 (2026-12-08) */}
      <div className="absolute right-3 top-3 z-[500] flex flex-col items-end gap-1.5 sm:flex-row sm:items-center">
        {/* 경로 확인은 휴대폰에서도 바로 보이게 지도 설정 밖에 둠 */}
        {/* 지역 찾기 + 경로 확인 (휴대폰에서도 바로 보이게 한 줄로) */}
        <div className="flex items-center gap-1.5">
          {props.onRegion && <RegionSearch onRegion={props.onRegion} onOpen={() => props.routeOpen && props.onToggleRoute?.()} />}
          {props.onToggleRoute && <RouteToggle on={!!props.routeOpen} onToggle={props.onToggleRoute} />}
        </div>
        <button
          onClick={() => setToolsOpen((o) => !o)}
          aria-expanded={toolsOpen}
          className={`flex items-center gap-1.5 rounded-[4px] border border-line px-2.5 py-1.5 text-[13px] font-semibold shadow-sm sm:hidden ${toolsOpen ? "bg-navy text-white" : "bg-panel/95 text-ink-2"}`}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /></svg>
          지도 설정
        </button>
        <div className={`${toolsOpen ? "flex" : "hidden"} flex-col items-end gap-1.5 sm:flex sm:flex-row sm:items-center`}>
          {/* 휴대폰 전용: 머리줄에 자리가 없어 여기로 */}
          {(props.onReplay || props.onReport) && (
            <div className="flex gap-1.5 sm:hidden">
              {props.onReplay && (
                <button onClick={() => { setToolsOpen(false); props.onReplay!(); }} className="flex h-[34px] items-center gap-1.5 rounded-[4px] border border-line bg-panel/95 px-2.5 text-[13px] font-semibold text-ink-2 shadow-sm">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M7 4.5v15l12.5-7.5z" /></svg>
                  하루 재생
                </button>
              )}
              {props.onReport && (
                <button onClick={() => { setToolsOpen(false); props.onReport!(); }} className="flex h-[34px] items-center gap-1.5 rounded-[4px] border border-line bg-panel/95 px-2.5 text-[13px] font-semibold text-ink-2 shadow-sm">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 5h16v14H4Z M4 15l4.5-4 3.5 3 3-2.5L20 15" /></svg>
                  리포트
                </button>
              )}
            </div>
          )}
          {props.onToggleChains && <ChainToggle on={!!props.showChains} count={props.chainCount ?? 0} onToggle={props.onToggleChains} />}
          <FontSizeControl step={fsStep} onChange={changeFs} />
          <BasemapSwitch value={basemap} onChange={choose} />
        </div>
      </div>
      {/* 재생 중엔 아래 재생 막대가 그 자리를 씀 */}
      {props.replayAt == null && <Legend />}
    </div>
  );
}

/** 경로 확인 패널 열기·닫기 (2026-12-17) */
function RouteToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      aria-pressed={on}
      title="경로 확인: 출발지와 도착지를 고르면 가는 길의 사고·통제·특보만 보여 줘요"
      className={`kir-route-press flex h-[34px] items-center gap-1.5 rounded-[4px] border px-2.5 text-[13px] font-semibold shadow-sm transition-colors ${
        on ? "border-[#38bdf8] bg-[#38bdf8] text-[#0b1220]" : "border-line bg-panel/95 text-ink-2 hover:bg-panel-2"
      }`}
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="6" cy="18" r="2.2" />
        <circle cx="18" cy="6" r="2.2" />
        <path d="M8 18h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16" />
      </svg>
      경로
    </button>
  );
}

/** 재난 연쇄 전부 보기 켜기·끄기. 숫자 = 오늘 지도에 그릴 수 있는 연결 수 */
function ChainToggle({ on, count, onToggle }: { on: boolean; count: number; onToggle: () => void }) {
  const none = count === 0 && !on;
  // 이어진 이슈가 없으면 숨김 (2026-12-20 첫 방문 점검: 회색 "연쇄 0"이 뭔지 몰랐음)
  if (none) return null;
  return (
    <button
      onClick={onToggle}
      aria-pressed={on}
      disabled={none}
      title={none ? "지금 지도에는 서로 이어진 이슈가 없어요" : "연쇄만 보기: 원인 → 영향으로 이어진 이슈만 지도에 화살표로, 목록에도 그 이슈만 (예: 대설특보 → 고속도로 사고)"}
      className={`flex h-[34px] items-center gap-1.5 rounded-[4px] border px-2.5 text-[13px] font-semibold shadow-sm transition ${
        on ? "border-[#fbbf24] bg-[#fbbf24] text-[#1a1203]" : "border-line bg-panel/95 text-ink-2 hover:bg-panel-2"
      } disabled:cursor-not-allowed disabled:opacity-50`}
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 18c4-1 6-5 8-8s4-5 8-6" strokeDasharray="3 3" />
        <path d="m16 3 4 1-1 4" />
      </svg>
      연쇄
      <span className="tabular-nums opacity-80">{count}</span>
    </button>
  );
}

/** 지도 글자 크기: [가−] 보통 [가+] */
function FontSizeControl({ step, onChange }: { step: number; onChange: (d: number) => void }) {
  const btn = "flex h-7 w-7 items-center justify-center rounded-[3px] font-bold text-ink-2 transition hover:bg-panel-2 disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <div className="flex items-center overflow-hidden rounded-[4px] border border-line bg-panel/95 p-0.5 shadow-sm" role="group" aria-label="지도 글자 크기 (관제 피드·이름표)">
      <button className={`${btn} text-[12px]`} onClick={() => onChange(-1)} disabled={step === 0} aria-label="글자 작게" title="LIVE FEED·지도 이름표 글자 작게">
        가−
      </button>
      <span className="min-w-[4.4rem] px-1 text-center text-[12.5px] font-semibold text-ink tabular-nums" aria-live="polite" title="지도 글자 크기">
        글자 {FONT_STEPS[step].label}
      </span>
      <button className={`${btn} text-[14px]`} onClick={() => onChange(1)} disabled={step === FONT_STEPS.length - 1} aria-label="글자 크게" title="LIVE FEED·지도 이름표 글자 크게">
        가+
      </button>
    </div>
  );
}

function BasemapSwitch({ value, onChange }: { value: Basemap; onChange: (b: Basemap) => void }) {
  return (
    <div className="flex overflow-hidden rounded-[4px] border border-line bg-panel/95 p-0.5 shadow-sm" role="group" aria-label="지도 바탕">
      {(Object.keys(BASEMAPS) as Basemap[]).map((b) => (
        <button
          key={b}
          onClick={() => onChange(b)}
          aria-pressed={value === b}
          className={`rounded-[3px] px-2.5 py-1 text-[13px] font-semibold transition ${value === b ? "bg-navy text-white" : "text-ink-2 hover:bg-panel-2"}`}
        >
          {BASEMAPS[b].label}
        </button>
      ))}
    </div>
  );
}

/** 지역 색 단계 (globals.css .kir-choro-* 와 같은 색) */
const TIERS = [
  { label: "일반 7점 미만", short: "일반", color: "#22d3ee" },
  { label: "주의 7~8.4", short: "주의 7+", color: "#f59e0b" },
  { label: "긴급 8.5+", short: "긴급 8.5+", color: "#ff2d55" },
];

function Legend() {
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 z-[500] flex flex-col gap-1.5">
      <div className="pointer-events-auto hidden rounded-[4px] border border-line bg-panel/95 px-3 py-2 shadow-sm sm:block">
        {/* 지역 색 단계 (ChoroplethLayer) — 네온 색칠을 끄면 숨김 */}
        {NEON_FILL && (
          <div className="mb-1.5 flex items-center gap-3 border-b border-line pb-1.5 text-[13px] text-ink-2">
            <span className="font-semibold text-ink">지역 색</span>
            {TIERS.map((t) => (
              <span key={t.label} className="flex items-center gap-1.5">
                <span className="h-2.5 w-4 rounded-sm" style={{ background: t.color, boxShadow: `0 0 6px ${t.color}` }} />
                {t.label}
              </span>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {CATEGORY_ORDER.map((c) => (
            <span key={c} className="flex items-center gap-1.5 text-[13px] text-ink-2">
              <span className="h-2 w-2 rounded-[1px]" style={{ background: CATEGORIES[c].color }} />
              {CATEGORIES[c].short}
            </span>
          ))}
          {[
            { m: QUAKE_MARK, in: "재난·사고" },
          ].map(({ m, in: cat }) => (
            <span key={m.short} className="flex items-center gap-1.5 text-[13px] text-ink-2" title={`${m.label} 모양 (${cat} 분류에 포함)`}>
              {/* 다른 분류처럼 작은 네모 (2026-12-08 사용자 요청: 동그란 지진 아이콘만 달라 보였음) */}
              <span className="h-2 w-2 rounded-[1px]" style={{ background: m.color }} />
              {m.short}
            </span>
          ))}
          <span className="flex items-center gap-1.5 text-[13px] text-ink-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inset-0 animate-ping rounded-full bg-hot/60" />
              <span className="relative h-2.5 w-2.5 rounded-full bg-hot" />
            </span>
            8.5점 이상
          </span>
        </div>
        {/* 처음 보는 사람이 8.5·6.5 같은 숫자가 뭔지 몰라서 한 줄 (2026-12-08) */}
        {/* 좁은 화면에선 범례가 지도를 많이 가려서 설명 줄은 넓은 PC 에서만 */}
        <p className="mt-1 hidden text-[12px] text-mute xl:block">숫자는 중요도 점수 (10점 만점, 높을수록 먼저 확인)</p>
      </div>
      {/* 모바일: 지역 색 단계만 짧게 (네온 색칠을 끄면 숨김) */}
      {NEON_FILL && (
        <div className="pointer-events-auto flex w-fit items-center gap-2 rounded-md border border-line bg-panel/95 px-2 py-1 text-[12px] text-ink-2 shadow sm:hidden">
          {TIERS.map((t) => (
            <span key={t.label} className="flex items-center gap-1">
              <span className="h-2 w-3 rounded-sm" style={{ background: t.color }} />
              {t.short}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
