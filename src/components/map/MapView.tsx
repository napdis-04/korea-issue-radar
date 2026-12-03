"use client";

import { useEffect, useState } from "react";
import { CATEGORIES, CATEGORY_ORDER, QUAKE_MARK, pathSvg } from "@/lib/categories";
import { onThemeChange } from "@/lib/theme";
import type { SelectedRegion } from "@/lib/regionSelect";
import { NEON_FILL } from "@/lib/regionStats";
import type { Issue, MapBounds } from "@/lib/types";
import LeafletMapView from "./LeafletMapView";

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
}

export type Basemap = "normal" | "satellite" | "dark";

const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const ESRI = "Tiles &copy; Esri — Esri, Maxar, Earthstar Geographics, GIS User Community";
// 어두운 지도는 OSM 층도 함께 있어 OSM 출처는 그쪽이 표기 → 여기는 짧게 (휴대폰에서 두 줄이 되지 않게)
const ESRI_DARK = "&copy; Esri, HERE, Garmin";

/** 어두운 지도: 이 확대(타일 단계)부터는 글자 없는 Esri 바탕 대신 OpenStreetMap 을 뒤집은 상세 지도 (동·도로 이름) */
export const DARK_DETAIL_ZOOM = 12;

export interface BasemapLayer {
  url: string;
  attribution: string;
  className?: string;
  /** 이 타일 단계 범위에서만 보임 (Leaflet GridLayer min/maxZoom) */
  minZoom?: number;
  maxZoom?: number;
}

/**
 * 지도 바탕 (모두 무료·무키 타일, 출처 표기 포함).
 * 지명: Esri 위성 지명 층은 영어뿐이라 빼고, 위성·어두운 지도는 우리 한글 지역 이름표(RegionLabelLayer)를 얹는다.
 * `labels` = 한글 이름표를 보일 최대 확대 (그 위로는 바탕 지도 자체 글자).
 */
export const BASEMAPS: Record<Basemap, { label: string; layers: BasemapLayer[]; labels?: number }> = {
  normal: { label: "일반", layers: [{ url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", attribution: OSM, className: "kir-tiles" }] },
  satellite: {
    label: "위성",
    layers: [{ url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", attribution: ESRI }],
    labels: Infinity,
  },
  dark: {
    label: "어두운",
    // 전국~시·군 화면: 글자 없는 어두운 바탕 + 또렷한 한글 이름표 (OSM 을 뒤집은 글자는 흐리고 면 이름까지 빽빽했음, 2026-12-03)
    // 크게 확대하면: OSM 을 뒤집어 어둡게 (한글 동·도로 이름). CARTO 어두운 지도는 2026년부터 키 필요라 못 씀
    layers: [
      // 전국 화면(타일 8 이하): 짙은 회색 바탕은 "SOUTH KOREA·Yellow Sea" 영어 글자가 있어 → 글자 없는 어두운 지형 음영
      { url: "https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade_Dark/MapServer/tile/{z}/{y}/{x}", attribution: ESRI_DARK, className: "kir-tiles-shade", maxZoom: 8 },
      { url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}", attribution: ESRI_DARK, className: "kir-tiles-darkbase", minZoom: 9, maxZoom: DARK_DETAIL_ZOOM - 1 },
      { url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", attribution: OSM, className: "kir-tiles-dark", minZoom: DARK_DETAIL_ZOOM },
    ],
    labels: DARK_DETAIL_ZOOM - 0.5,
  },
};

const BASEMAP_KEY = "kir:basemap";

export const KOREA_CENTER = { lat: 35.9, lng: 127.6 };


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
  const choose = (b: Basemap) => {
    setBasemap(b);
    window.localStorage.setItem(BASEMAP_KEY, b);
  };
  return (
    <div className="relative h-full w-full">
      <LeafletMapView {...props} basemap={basemap} />
      <BasemapSwitch value={basemap} onChange={choose} />
      <Legend />
    </div>
  );
}

function BasemapSwitch({ value, onChange }: { value: Basemap; onChange: (b: Basemap) => void }) {
  return (
    <div className="absolute right-3 top-3 z-[500] flex overflow-hidden rounded-lg border border-line bg-panel/95 p-0.5 shadow-md backdrop-blur" role="group" aria-label="지도 바탕">
      {(Object.keys(BASEMAPS) as Basemap[]).map((b) => (
        <button
          key={b}
          onClick={() => onChange(b)}
          aria-pressed={value === b}
          className={`rounded-md px-2.5 py-1 text-[13px] font-semibold transition ${value === b ? "bg-navy text-white" : "text-ink-2 hover:bg-panel-2"}`}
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
      <div className="pointer-events-auto hidden rounded-lg border border-line bg-panel/95 px-3 py-2 shadow-md backdrop-blur sm:block">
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
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: CATEGORIES[c].color }} />
              {CATEGORIES[c].short}
            </span>
          ))}
          {[
            { m: QUAKE_MARK, in: "재난·사고" },
          ].map(({ m, in: cat }) => (
            <span key={m.short} className="flex items-center gap-1.5 text-[13px] text-ink-2" title={`${m.label} 모양 (${cat} 분류에 포함)`}>
              <span className="flex h-4 w-4 items-center justify-center rounded-full" style={{ background: m.color }} dangerouslySetInnerHTML={{ __html: pathSvg(m.icon, 10) }} />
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
