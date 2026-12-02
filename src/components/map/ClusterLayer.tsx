"use client";

/**
 * 하이브리드 레이더 마커 — 일반 이슈(8.5점 미만) 담당. 긴급(8.5+)·선택된 이슈는 LeafletMapView 가 따로 그려 묶음에서 빠진다.
 * - leaflet.markercluster 로 가까운 핀을 묶음. 묶음 원 = 반투명 다크 네이비 + 시안 네온 테두리 + 흰 숫자 (10 미만/10~49/50+ 세 크기).
 *   누르면 그 범위로 부드럽게 확대되며 풀림.
 * - 전국 뷰(확대 10 미만): 묶이지 않은 핀도 작은 발광 점(9px)으로 간소화.
 * - 상세 뷰(확대 10 이상): 묶음이 모두 풀리고 지금처럼 분류 아이콘이 든 핀.
 * 누르면 onSelect → 기존처럼 상세가 열림.
 */

import "leaflet.markercluster/dist/MarkerCluster.css";
import L from "leaflet";
import { useEffect, useRef, useState } from "react";
import { useMap, useMapEvents } from "react-leaflet";
import { markOf } from "@/lib/categories";
import { pinHtml } from "@/lib/format";
import type { Issue } from "@/lib/types";

/** 이 확대 단계부터 묶음을 풀고 상세 핀으로 */
export const DETAIL_ZOOM = 10;

// leaflet.markercluster 1.5 는 전역 L 에 덧붙는 방식이라, 전역에 L 을 둔 뒤에 불러온다
let ready: Promise<void> | null = null;
function loadCluster(): Promise<void> {
  (window as unknown as { L: typeof L }).L = L;
  return (ready ??= import("leaflet.markercluster").then(() => undefined));
}

const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

function dotIcon(i: Issue): L.DivIcon {
  return L.divIcon({
    className: "kir-icon",
    html: `<div class="kir-glow" style="--c:${markOf(i).color}" title="${esc(i.title)}"></div>`,
    iconSize: [0, 0],
  });
}

function clusterIcon(c: L.MarkerCluster): L.DivIcon {
  const n = c.getChildCount();
  const [cls, size] = n >= 50 ? ["l", 54] : n >= 10 ? ["m", 44] : ["s", 34];
  return L.divIcon({
    className: "kir-cluster-icon",
    html: `<div class="kir-cluster kir-cluster-${cls}"><span>${n}</span></div>`,
    iconSize: L.point(size, size),
  });
}

export default function ClusterLayer({ issues, onSelect }: { issues: Issue[]; onSelect: (id: string) => void }) {
  const map = useMap();
  const [group, setGroup] = useState<L.MarkerClusterGroup | null>(null);
  const [detailed, setDetailed] = useState(() => map.getZoom() >= DETAIL_ZOOM);
  useMapEvents({ zoomend: () => setDetailed(map.getZoom() >= DETAIL_ZOOM) });
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    let alive = true;
    let g: L.MarkerClusterGroup | null = null;
    loadCluster()
      .then(() => {
        if (!alive) return;
        g = L.markerClusterGroup({
          maxClusterRadius: 46,
          disableClusteringAtZoom: DETAIL_ZOOM,
          showCoverageOnHover: false,
          spiderfyOnMaxZoom: false,
          zoomToBoundsOnClick: true,
          animate: true,
          chunkedLoading: true,
          iconCreateFunction: clusterIcon,
        });
        g.addTo(map);
        setGroup(g);
      })
      .catch(() => {});
    return () => {
      alive = false;
      g?.remove();
    };
  }, [map]);

  useEffect(() => {
    if (!group) return;
    group.clearLayers();
    group.addLayers(
      issues.map((i) =>
        L.marker([i.location!.lat, i.location!.lng], {
          icon: detailed ? L.divIcon({ html: pinHtml(i, false), className: "kir-icon", iconSize: [0, 0] }) : dotIcon(i),
          keyboard: false,
        }).on("click", () => onSelectRef.current(i.id)),
      ),
    );
  }, [group, issues, detailed]);

  return null;
}
