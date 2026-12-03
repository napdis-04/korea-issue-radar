"use client";

/**
 * 관제 화면 바탕 (Leaflet 전용, LeafletMapView 안에서 씀).
 * - 반전 가림: 세계 사각형 − 대한민국 윤곽(/geo/korea.json). 주변 나라 지형은 지우지 않고 어두운 반투명(0.82)으로 덮어
 *   희미하게 남기고, 남한만 스포트라이트를 받은 듯 밝게. 해안선은 은은한 네온 테두리.
 * - 레이더: 대전 중심 100~400km 고리, 바깥 방위 눈금(5°/30°)과 N·E·S·W, 천천히 도는 부채꼴 스캔 빔(CSS, 클릭 통과).
 * - 전용 SVG 렌더러 padding 1.5: 확대한 채 끌거나 두 손가락으로 줄일 때도 가장자리가 덮이지 않은 채 비치지 않게.
 * 고리·눈금·빔·바다 이름은 멀리서 볼 때(확대 9 미만)만 — 확대하면 길·동네 이름을 가리지 않게.
 */

import L from "leaflet";
import { useEffect, useState } from "react";
import { useMap, useMapEvents } from "react-leaflet";

type Ring = [number, number][];

/** 주변 가림 (사용자 지정 색 — 처음 0.82, 2026-12-02 "조금 더 잘 보이게"로 0.64) */
const OVERLAY = "rgba(10, 15, 25, 0.64)";
const GRID = "rgba(125, 190, 255, 0.07)";
const NEON = "rgba(125, 211, 252, 0.95)";
const NEON_GLOW = "rgba(56, 189, 248, 0.32)";
const DECO = "rgba(125, 200, 255, 0.34)";
const DECO_STRONG = "rgba(125, 200, 255, 0.6)";

/** 레이더 중심 (대전 부근 — 남한 한가운데) */
export const RADAR_CENTER: [number, number] = [36.35, 127.85];
const RINGS_KM = [100, 200, 300, 400];
const OUTER_KM = 400;

/** 바다 이름 자리. phone 은 휴대폰 첫 화면 가장자리에 잘리지 않게 안쪽으로 */
const SEA_LABELS: { name: string; at: [number, number]; phone?: [number, number]; size: "lg" | "sm" }[] = [
  { name: "서 해", at: [36.15, 125.25], phone: [36.0, 125.72], size: "lg" },
  { name: "동 해", at: [37.05, 130.05], phone: [37.75, 129.78], size: "lg" },
  { name: "남 해", at: [33.95, 127.45], size: "lg" },
  { name: "대한해협", at: [34.55, 129.15], size: "sm" },
];

/** 독도(서도·동도 사이) — 섬 모양은 public/geo 경계 파일에 (scripts/add-dokdo.mjs) */
const DOKDO: [number, number] = [37.2415, 131.8665];

let koreaRings: Promise<Ring[]> | null = null;
const loadKorea = () =>
  (koreaRings ??= fetch("/geo/korea.json")
    .then((r) => r.json() as Promise<{ geometry: GeoJSON.MultiPolygon }>)
    .then((f) => f.geometry.coordinates.flatMap((poly) => poly.map((ring) => ring.map(([x, y]) => [y, x] as [number, number])))));

/** 중심에서 방위(도, 북=0 시계방향)·거리(km)만큼 간 점 (이 정도 거리에서는 평면 근사로 충분) */
function dest([lat, lng]: [number, number], bearing: number, km: number): [number, number] {
  const b = (bearing * Math.PI) / 180;
  return [lat + (km / 111.2) * Math.cos(b), lng + (km / (111.2 * Math.cos((lat * Math.PI) / 180))) * Math.sin(b)];
}

function ensurePattern(svg: SVGSVGElement, id: string) {
  const NS = "http://www.w3.org/2000/svg";
  let defs = svg.querySelector("defs");
  if (!defs) {
    defs = document.createElementNS(NS, "defs");
    svg.prepend(defs);
  }
  if (defs.querySelector(`#${id}`)) return;
  const p = document.createElementNS(NS, "pattern");
  p.setAttribute("id", id);
  p.setAttribute("patternUnits", "userSpaceOnUse");
  p.setAttribute("width", "48");
  p.setAttribute("height", "48");
  // 어두운 반투명 바탕 + 가는 격자선 + 교차점 점 (관제 화면 격자)
  p.innerHTML = `<rect width="48" height="48" fill="${OVERLAY}"/><path d="M48 0H0V48" fill="none" stroke="${GRID}" stroke-width="1"/><circle cx="0" cy="0" r="1.5" fill="${GRID}"/>`;
  defs.appendChild(p);
}

const label = (at: L.LatLngExpression, cls: string, text: string) =>
  L.marker(at, { pane: "kir-deco", interactive: false, keyboard: false, icon: L.divIcon({ className: cls, html: `<span>${text}</span>`, iconSize: [0, 0] }) });

export default function RadarBackdrop({ phone }: { phone: boolean }) {
  const map = useMap();
  const [rings, setRings] = useState<Ring[] | null>(null);
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  useEffect(() => {
    let alive = true;
    loadKorea()
      .then((r) => alive && setRings(r))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // 반전 가림 + 네온 해안선
  useEffect(() => {
    if (!rings) return;
    if (!map.getPane("kir-mask")) map.createPane("kir-mask").style.zIndex = "350";
    const renderer = L.svg({ pane: "kir-mask", padding: 1.5 });
    const world: Ring = [[-85, -180], [-85, 180], [85, 180], [85, -180]];
    const mask = L.polygon([world, ...rings], {
      renderer,
      pane: "kir-mask",
      className: "kir-mask",
      interactive: false,
      stroke: false,
      fillColor: OVERLAY,
      fillOpacity: 1,
      fillRule: "evenodd",
    }).addTo(map);
    const svg = (mask.getElement() as SVGPathElement | undefined)?.ownerSVGElement;
    if (svg) {
      ensurePattern(svg, "kir-sea-grid");
      mask.setStyle({ fillColor: "url(#kir-sea-grid)" });
    }
    const glow = L.polygon(rings, { renderer, pane: "kir-mask", className: "kir-coast-glow", interactive: false, fill: false, color: NEON_GLOW, weight: 7, lineJoin: "round" }).addTo(map);
    const coast = L.polygon(rings, { renderer, pane: "kir-mask", className: "kir-coast", interactive: false, fill: false, color: NEON, weight: 1.2, lineJoin: "round" }).addTo(map);
    return () => {
      mask.remove();
      glow.remove();
      coast.remove();
      renderer.remove();
    };
  }, [rings, map]);

  const showDeco = zoom < 9;

  // 레이더 고리·방위 눈금·바다 이름
  useEffect(() => {
    if (!showDeco) return;
    if (!map.getPane("kir-deco")) {
      const pane = map.createPane("kir-deco");
      pane.style.zIndex = "360";
      pane.style.pointerEvents = "none";
    }
    const renderer = L.svg({ pane: "kir-deco", padding: 1.5 });
    const line = (pts: L.LatLngExpression[], color: string, weight = 1, dash?: string) =>
      L.polyline(pts, { renderer, pane: "kir-deco", interactive: false, color, weight, dashArray: dash });
    const layers: L.Layer[] = [];
    for (const km of RINGS_KM) {
      const outer = km === OUTER_KM;
      layers.push(
        L.circle(RADAR_CENTER, { renderer, pane: "kir-deco", radius: km * 1000, interactive: false, fill: false, color: outer ? DECO_STRONG : DECO, weight: outer ? 1.3 : 1, dashArray: outer ? undefined : km % 200 ? "2 6" : "6 6" }),
        label(dest(RADAR_CENTER, 225, km), "kir-ring-label", `${km}km`),
      );
    }
    // 바깥 고리 방위 눈금: 5° 짧게, 30° 길게
    for (let b = 0; b < 360; b += 5) {
      const len = b % 30 === 0 ? 26 : 10;
      layers.push(line([dest(RADAR_CENTER, b, OUTER_KM), dest(RADAR_CENTER, b, OUTER_KM + len)], b % 30 === 0 ? DECO_STRONG : DECO, b % 30 === 0 ? 1.4 : 1));
    }
    for (const [b, t] of [[0, "N"], [90, "E"], [180, "S"], [270, "W"]] as const) layers.push(label(dest(RADAR_CENTER, b, OUTER_KM + 48), "kir-bearing-label", t));
    for (const b of [30, 60, 120, 150, 210, 240, 300, 330]) layers.push(label(dest(RADAR_CENTER, b, OUTER_KM + 42), "kir-deg-label", String(b).padStart(3, "0")));
    // 중심 십자
    layers.push(
      line([dest(RADAR_CENTER, 270, OUTER_KM), dest(RADAR_CENTER, 90, OUTER_KM)], DECO, 1, "1 7"),
      line([dest(RADAR_CENTER, 180, OUTER_KM), dest(RADAR_CENTER, 0, OUTER_KM)], DECO, 1, "1 7"),
    );
    for (const s of SEA_LABELS) layers.push(label((phone && s.phone) || s.at, `kir-sea-label kir-sea-label-${s.size}`, s.name));
    for (const l of layers) l.addTo(map);
    return () => {
      for (const l of layers) l.remove();
      renderer.remove();
    };
  }, [showDeco, phone, map]);

  // 독도 표시 (2026-12-03): 섬이 아주 작아 전국~도 화면에서는 점으로만 보이므로 위치 점 + "독도" 이름.
  // 확대 10부터는 섬 모양과 바탕 지도의 지명이 보이므로 숨김
  const showDokdo = zoom < 10;
  useEffect(() => {
    if (!showDokdo) return;
    if (!map.getPane("kir-deco")) {
      const pane = map.createPane("kir-deco");
      pane.style.zIndex = "360";
      pane.style.pointerEvents = "none";
    }
    const mark = L.marker(DOKDO, {
      pane: "kir-deco",
      interactive: false,
      keyboard: false,
      icon: L.divIcon({ className: "kir-dokdo", html: '<span class="kir-dokdo-dot"></span><span class="kir-dokdo-name">독도</span>', iconSize: [0, 0] }),
    }).addTo(map);
    return () => {
      mark.remove();
    };
  }, [showDokdo, map]);

  // 스캔 빔: 중심에 놓은 원판이 CSS 로 회전. 크기는 확대 단계마다 바깥 고리에 맞춤
  // (너무 확대하면 원판이 수천 px 이 되어 휴대폰이 무거워지므로 8.5 미만에서만)
  const showSweep = zoom < 8.5;
  useEffect(() => {
    if (!showSweep) return;
    const c = map.latLngToLayerPoint(RADAR_CENTER);
    const n = map.latLngToLayerPoint(dest(RADAR_CENTER, 0, OUTER_KM));
    const d = Math.round(Math.abs(c.y - n.y) * 2);
    const sweep = L.marker(RADAR_CENTER, {
      pane: "kir-deco",
      interactive: false,
      keyboard: false,
      icon: L.divIcon({ className: "kir-sweep", html: `<div class="kir-sweep-disc" style="width:${d}px;height:${d}px"><div class="kir-sweep-beam"></div></div>`, iconSize: [0, 0] }),
    }).addTo(map);
    return () => {
      sweep.remove();
    };
  }, [showSweep, zoom, map]);

  return null;
}
