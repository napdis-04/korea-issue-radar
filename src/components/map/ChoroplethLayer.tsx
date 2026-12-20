"use client";

/**
 * 네온 발광 지역 색칠(코로플레스). 멀리서는 시·도, 확대 9 이상은 시·군·구 경계에 그 지역 이슈 단계로 색을 채운다.
 * - 단계(lib/regionStats): 긴급 8.5+ 빨강 발광 + 맥동 / 주의 7.0~8.4 주황 발광 / 일반 시안 옅게(이슈 많을수록 조금 진하게) / 없음 어둡게.
 * - 마우스를 올리면 밝아지고 다크 글래스 툴팁 [지역명 / 총 N건 / 최고 점수].
 * - 누르면 그 지역을 고르고(onRegion → 목록이 그 지역 이슈만, 점수순) 그 지역으로 부드럽게 확대.
 * - 지역을 고르면 나머지는 어둡게, 고른 지역은 파란 테두리.
 * 색은 CSS(.kir-choro-*)가 정하고, 진하기(fillOpacity)만 여기서.
 */

import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMap, useMapEvents } from "react-leaflet";
import { NEON_FILL, regionStats, type RegionStat } from "@/lib/regionStats";
import { SGG_ZOOM, toSelected, type RegionFeature, type RegionLevel, type SelectedRegion } from "@/lib/regionSelect";
import type { Issue } from "@/lib/types";

type Collection = { type: "FeatureCollection"; features: RegionFeature[] };
const geoCache: Partial<Record<RegionLevel, Promise<Collection>>> = {};
export const loadGeo = (level: RegionLevel) => (geoCache[level] ??= fetch(`/geo/${level}.json`).then((r) => r.json() as Promise<Collection>));

/**
 * 이만큼 확대하면 지역 경계는 누를 수 없고 마우스를 올려도 색이 안 바뀐다 (2026-12-20 사용자 요청:
 * 가까이서 핀 주변을 누르면 지역이 골라지고 색이 바뀌어 거슬림). 핀은 그대로 누를 수 있다.
 * 지역을 고르면 11까지 확대되므로 그보다 한 단계 위부터.
 */
const NO_PICK_ZOOM = 12;

const NONE: RegionStat ={ count: 0, active: 0, max: 0, avg: 0, tier: "none" };

/** 진하기: 단계별 기본값 + 같은 화면의 다른 지역과 비교한 이슈 수(많을수록 진하게, 제곱근으로 완만하게) */
function fillOpacity(s: RegionStat, maxActive: number): number {
  const share = maxActive > 0 ? Math.sqrt(s.active / maxActive) : 0;
  switch (s.tier) {
    // 이름표 글자가 잘 읽히게 은은하게 (2026-12-02 톤다운)
    case "hot":
      return 0.26 + 0.1 * share;
    case "warn":
      return 0.17 + 0.1 * share;
    case "calm":
      return 0.04 + 0.2 * share;
    default:
      return 0.08;
  }
}

function tipHtml(name: string, s: RegionStat): string {
  const body =
    s.count === 0
      ? `<span class="kir-tip-empty">이슈 없음</span>`
      : `총 <b>${s.count}</b>건${s.active < s.count ? ` <span class="kir-tip-dim">(진행 ${s.active})</span>` : ""}` +
        (s.active ? ` · 최고 <b class="kir-tip-score kir-tip-${s.tier}">${s.max.toFixed(1)}</b>점` : "");
  return `<div class="kir-tip-name"><span class="kir-tip-dot kir-tip-${s.tier}"></span>${name}</div><div class="kir-tip-row">${body}</div>`;
}

export default function ChoroplethLayer({
  issues,
  region,
  onRegion,
  rightInset = 0,
  bottomInset = 60,
}: {
  issues: Issue[];
  region: SelectedRegion | null;
  onRegion: (r: SelectedRegion | null) => void;
  /** 오른쪽을 가리는 패널 폭(px, PC 관제 피드) — 고른 지역으로 확대할 때 그만큼 비워 둔다 */
  rightInset?: number;
  /** 아래를 가리는 높이(px) — 휴대폰은 지역을 고르면 올라오는 목록 서랍 */
  bottomInset?: number;
}) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const level: RegionLevel = zoom >= SGG_ZOOM ? "sgg" : "sido";
  const pickable = zoom < NO_PICK_ZOOM;
  const [data, setData] = useState<Partial<Record<RegionLevel, Collection>>>({});
  const onRegionRef = useRef(onRegion);
  useEffect(() => {
    onRegionRef.current = onRegion;
  }, [onRegion]);

  useEffect(() => {
    if (data[level]) return;
    let alive = true;
    loadGeo(level)
      .then((fc) => alive && setData((d) => ({ ...d, [level]: fc })))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [level, data]);

  const fc = data[level];
  // 지역별 집계 (이슈·경계 단계가 바뀔 때만)
  const stats = useMemo(() => (fc ? regionStats(fc.features, level, issues) : null), [fc, level, issues]);

  useEffect(() => {
    if (!fc || !stats) return;
    const maxActive = Math.max(0, ...[...stats.values()].map((x) => x.active));
    const dimmed = (f: RegionFeature) => {
      if (!region) return false;
      if (region.level === level) return f.properties.code !== region.code;
      // 시·도를 골랐는데 시·군·구가 보일 때: 같은 시·도면 밝게. 시·군·구를 골랐는데 시·도가 보일 때: 그 시·도만 밝게
      return f.properties.sido !== region.sido;
    };
    const layer = L.geoJSON(fc as unknown as GeoJSON.FeatureCollection, {
      // 가까이 확대하면 마우스·클릭을 받지 않음 → 색 변화(:hover)와 툴팁도 없음
      interactive: pickable,
      style: (f) => {
        const feature = f as unknown as RegionFeature;
        const s = stats.get(feature.properties.code) ?? NONE;
        // 2026-12-03 사용자 요청: 네온 색칠 없이 모든 지역을 어두운 바탕 + 옅은 경계로 (단계 색은 툴팁 점에만)
        if (!NEON_FILL) {
          return {
            className: `kir-choro kir-choro-none${dimmed(feature) ? " kir-region-dim" : ""}`,
            weight: level === "sido" ? 1.3 : 0.9,
            fillOpacity: 0.08,
          };
        }
        return {
          className: `kir-choro kir-choro-${s.tier}${dimmed(feature) ? " kir-region-dim" : ""}`,
          weight: level === "sido" ? (s.tier === "hot" ? 2 : 1.3) : s.tier === "hot" ? 1.6 : 0.9,
          fillOpacity: fillOpacity(s, maxActive),
        };
      },
      onEachFeature: (f, l) => {
        if (!pickable) return;
        const feature = f as unknown as RegionFeature;
        const s = stats.get(feature.properties.code) ?? NONE;
        l.bindTooltip(tipHtml(feature.properties.name, s), { sticky: true, direction: "top", offset: [0, -10], className: "kir-region-tip" });
        l.on("click", (e: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(e);
          // 이미 고른 지역을 한 번 더 누르면 선택 취소 (2026-12-08 사용자 요청)
          // 도(시·도)를 고르면 확대되며 시·군 경계로 바뀌므로, 고른 도 안의 시·군을 눌러도 같은 곳을 다시 누른 것으로 본다
          const same =
            region &&
            (region.level === level ? region.code === feature.properties.code : region.level === "sido" && feature.properties.sido === region.sido);
          if (same) return void onRegionRef.current(null);
          onRegionRef.current(toSelected(feature, level));
          map.flyToBounds((l as L.Polygon).getBounds(), { paddingTopLeft: [36, 36], paddingBottomRight: [36 + rightInset, bottomInset], maxZoom: 11, duration: 0.8 });
        });
      },
    });
    layer.addTo(map);
    return () => {
      layer.remove();
    };
  }, [fc, stats, level, region, map, rightInset, bottomInset, pickable]);

  // 고른 지역 테두리 (경계 단계가 바뀌어도 보이도록 따로 그림)
  useEffect(() => {
    if (!region) return;
    const outline = L.polygon(
      region.rings.map((ring) => ring.map(([x, y]) => [y, x] as [number, number])),
      { className: "kir-region-selected", interactive: false, weight: 2.4, fill: false },
    ).addTo(map);
    // 지역 검색으로 고른 지역은 그곳으로 날아감 (지도에서 누른 지역은 누를 때 이미 날아감)
    if (region.fly) {
      const [minX, minY, maxX, maxY] = region.bbox;
      map.flyToBounds([[minY, minX], [maxY, maxX]], { paddingTopLeft: [36, 36], paddingBottomRight: [36 + rightInset, bottomInset], maxZoom: 11, duration: 0.8 });
    }
    return () => {
      outline.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [region, map]);

  return null;
}
