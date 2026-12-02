"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { pinHtml } from "@/lib/format";
import { SGG_ZOOM, toSelected, type RegionFeature, type RegionLevel, type SelectedRegion } from "@/lib/regionSelect";
import type { Issue, MapBounds } from "@/lib/types";
import { BASEMAPS, type Basemap, type MapViewProps } from "./MapView";

function BoundsWatcher({ onBounds, onClear }: { onBounds: (b: MapBounds) => void; onClear: () => void }) {
  const map = useMapEvents({
    moveend: () => emit(),
    click: () => onClear(),
  });
  const emit = () => {
    const b = map.getBounds();
    onBounds({ south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() });
  };
  useEffect(() => {
    emit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

/** 목록 칸 너비를 바꾸는 등 지도 영역 크기가 바뀌면 타일을 다시 맞춘다 */
/** 처음 화면: 제주까지 남한 전체. 아래 범례(휴대폰은 핫이슈 안내)에 제주가 가리지 않도록 아래쪽 여백 */
const homeBounds = (phone: boolean): L.LatLngBoundsExpression =>
  phone ? [[33.05, 125.8], [38.45, 129.6]] : [[33.05, 125.2], [38.65, 130.0]];
const homePadding = (phone: boolean) => ({ paddingTopLeft: [8, phone ? 8 : 16] as L.PointTuple, paddingBottomRight: [8, phone ? 52 : 72] as L.PointTuple });

/**
 * 지도 영역 크기가 바뀌면(목록 칸 너비 등) 타일을 다시 맞추고,
 * 축소 한계를 "대한민국 전체가 꽉 차는 크기"로 다시 정한다 → 그보다 더 멀리 줄어들지 않음.
 */
function AutoResize({ phone }: { phone: boolean }) {
  const map = useMap();
  useEffect(() => {
    const fitMin = () => {
      const { paddingTopLeft: a, paddingBottomRight: b } = homePadding(phone);
      const z = map.getBoundsZoom(L.latLngBounds(homeBounds(phone) as L.LatLngBoundsLiteral), false, L.point(a[0] + b[0], a[1] + b[1]));
      if (Number.isFinite(z)) map.setMinZoom(z);
    };
    fitMin();
    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
      fitMin();
    });
    ro.observe(map.getContainer());
    return () => ro.disconnect();
  }, [map, phone]);
  return null;
}

function PanToSelected({ issue, bottomInset = 0 }: { issue: Issue | undefined; bottomInset?: number }) {
  const map = useMap();
  const insetRef = useRef(bottomInset);
  useEffect(() => {
    insetRef.current = bottomInset;
  }, [bottomInset]);
  useEffect(() => {
    if (!issue?.location) return;
    // 서랍에 가려진 만큼 화면 중심을 아래로 → 핀이 보이는 지도 영역 가운데에 온다
    const p = map.project([issue.location.lat, issue.location.lng]).add([0, insetRef.current / 2]);
    map.panTo(map.unproject(p), { animate: true });
  }, [issue?.id, issue?.location, map]);
  return null;
}

function IssueMarker({ issue, selected, onSelect }: { issue: Issue; selected: boolean; onSelect: (id: string) => void }) {
  const icon = useMemo(
    () => L.divIcon({ html: pinHtml(issue, selected), className: "kir-icon", iconSize: [0, 0] }),
    [issue, selected],
  );
  return (
    <Marker
      position={[issue.location!.lat, issue.location!.lng]}
      icon={icon}
      zIndexOffset={selected ? 1000 : issue.score >= 8.5 ? 500 : 0}
      eventHandlers={{ click: () => onSelect(issue.id) }}
    />
  );
}

type Collection = { type: "FeatureCollection"; features: RegionFeature[] };
const geoCache: Partial<Record<RegionLevel, Promise<Collection>>> = {};
const loadGeo = (level: RegionLevel) => (geoCache[level] ??= fetch(`/geo/${level}.json`).then((r) => r.json() as Promise<Collection>));

/**
 * 지역 경계 (멀리서는 시·도, 확대하면 시·군·구). 누르면 그 지역을 고르고 그곳으로 확대한다.
 * 색은 CSS(.kir-region*)가 정한다 — 다크 모드 색 변수를 쓰기 위해.
 */
function RegionLayer({ region, onRegion }: { region: SelectedRegion | null; onRegion: (r: SelectedRegion | null) => void }) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const level: RegionLevel = zoom >= SGG_ZOOM ? "sgg" : "sido";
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

  // 지역 경계 층
  useEffect(() => {
    const fc = data[level];
    if (!fc) return;
    const dimmed = (f: RegionFeature) => {
      if (!region) return false;
      if (region.level === level) return f.properties.code !== region.code;
      // 시·도를 골랐는데 시·군·구가 보일 때: 같은 시·도면 밝게. 시·군·구를 골랐는데 시·도가 보일 때: 그 시·도만 밝게
      return f.properties.sido !== region.sido;
    };
    const layer = L.geoJSON(fc as unknown as GeoJSON.FeatureCollection, {
      style: (f) => ({
        className: `kir-region${dimmed(f as unknown as RegionFeature) ? " kir-region-dim" : ""}`,
        weight: level === "sido" ? 1.2 : 0.8,
      }),
      onEachFeature: (f, l) => {
        const feature = f as unknown as RegionFeature;
        l.bindTooltip(feature.properties.name, { sticky: true, direction: "top", offset: [0, -6], className: "kir-region-tip" });
        l.on("click", (e: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(e);
          onRegionRef.current(toSelected(feature, level));
          map.flyToBounds((l as L.Polygon).getBounds(), { padding: [36, 36], maxZoom: 11, duration: 0.6 });
        });
      },
    });
    layer.addTo(map);
    return () => {
      layer.remove();
    };
  }, [data, level, region, map]);

  // 고른 지역 테두리 (경계 단계가 바뀌어도 보이도록 따로 그림)
  useEffect(() => {
    if (!region) return;
    const outline = L.polygon(
      region.rings.map((ring) => ring.map(([x, y]) => [y, x] as [number, number])),
      { className: "kir-region-selected", interactive: false, weight: 2.4, fill: false },
    ).addTo(map);
    return () => {
      outline.remove();
    };
  }, [region, map]);

  return null;
}

/**
 * 대한민국 밖을 바다로 덮고, 바다에 레이더 느낌의 꾸밈을 얹는다.
 * - 가림: 세계 사각형 − 대한민국 윤곽(/geo/korea.json, 시·도를 합친 것). 짝홀 규칙으로 섬도 정확히 뚫림.
 * - 바다: 은은한 해도(海圖) 격자 무늬 + 해안선 빛 테두리 + 대전 중심 100km 간격 레이더 고리 + 서해·동해·남해 이름.
 * - 전용 SVG 렌더러에 여백(padding 1.5)을 크게 줘서, 확대한 채 끌거나 두 손가락으로 줄일 때도
 *   가장자리에 다른 나라가 비치지 않게 한다 (기본 여백 0.1 → 끄는 동안 바깥이 그대로 보였음).
 */
type Ring = [number, number][];

const SEA: Record<Basemap, { fill: string; grid: string; deco: string; coast: string; glow: string; label: string }> = {
  normal: { fill: "#c9dfe6", grid: "#b2ccd6", deco: "rgba(31,42,68,0.22)", coast: "rgba(60,96,120,0.55)", glow: "rgba(255,255,255,0.75)", label: "#6c8a9c" },
  dark: { fill: "#1b2530", grid: "#24313e", deco: "rgba(169,189,234,0.2)", coast: "rgba(169,189,234,0.45)", glow: "rgba(122,162,240,0.18)", label: "#5f7590" },
  satellite: { fill: "#0b1a2b", grid: "#13263b", deco: "rgba(169,189,234,0.25)", coast: "rgba(200,220,255,0.55)", glow: "rgba(122,162,240,0.22)", label: "#6f87a6" },
};

/** 레이더 중심 (대전 부근 — 남한 한가운데) */
const RADAR_CENTER: [number, number] = [36.35, 127.85];
/** 바다 이름 자리. phone 은 휴대폰 첫 화면 가장자리에 잘리지 않게 안쪽으로 */
const SEA_LABELS: { name: string; at: [number, number]; phone?: [number, number]; size: "lg" | "sm" }[] = [
  { name: "서 해", at: [36.15, 125.25], phone: [36.0, 125.72], size: "lg" },
  { name: "동 해", at: [37.05, 130.05], phone: [37.75, 129.78], size: "lg" },
  { name: "남 해", at: [33.95, 127.45], size: "lg" },
  { name: "대한해협", at: [34.55, 129.15], size: "sm" },
];

let koreaRings: Promise<Ring[]> | null = null;
const loadKorea = () =>
  (koreaRings ??= fetch("/geo/korea.json")
    .then((r) => r.json() as Promise<{ geometry: GeoJSON.MultiPolygon }>)
    .then((f) => f.geometry.coordinates.flatMap((poly) => poly.map((ring) => ring.map(([x, y]) => [y, x] as [number, number])))));

function ensurePattern(svg: SVGSVGElement, id: string, fill: string, grid: string) {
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
  // 바다색 바탕 + 가는 격자선 + 교차점의 작은 점 (해도 느낌)
  p.innerHTML = `<rect width="48" height="48" fill="${fill}"/><path d="M48 0H0V48" fill="none" stroke="${grid}" stroke-width="1"/><circle cx="0" cy="0" r="1.6" fill="${grid}"/>`;
  defs.appendChild(p);
}

function KoreaBackdrop({ basemap, phone }: { basemap: Basemap; phone: boolean }) {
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

  // 가림 + 해안선 (바탕이 바뀔 때만 다시)
  useEffect(() => {
    if (!rings) return;
    if (!map.getPane("kir-mask")) map.createPane("kir-mask").style.zIndex = "350";
    const renderer = L.svg({ pane: "kir-mask", padding: 1.5 });
    const c = SEA[basemap];
    const world: Ring = [[-85, -180], [-85, 180], [85, 180], [85, -180]];
    const mask = L.polygon([world, ...rings], {
      renderer,
      pane: "kir-mask",
      className: "kir-mask",
      interactive: false,
      stroke: false,
      fillColor: c.fill,
      fillOpacity: 1,
      fillRule: "evenodd",
    }).addTo(map);
    const svg = (mask.getElement() as SVGPathElement | undefined)?.ownerSVGElement;
    if (svg) {
      const id = `kir-sea-${basemap}`;
      ensurePattern(svg, id, c.fill, c.grid);
      mask.setStyle({ fillColor: `url(#${id})` });
    }
    // 해안선: 넓고 옅은 빛 + 가는 선 (땅이 바다 위로 살짝 떠 보이게)
    const glow = L.polygon(rings, { renderer, pane: "kir-mask", interactive: false, fill: false, color: c.glow, weight: 7, opacity: 1, lineJoin: "round" }).addTo(map);
    const coast = L.polygon(rings, { renderer, pane: "kir-mask", interactive: false, fill: false, color: c.coast, weight: 1.1, opacity: 1, lineJoin: "round" }).addTo(map);
    return () => {
      mask.remove();
      glow.remove();
      coast.remove();
      renderer.remove();
    };
  }, [rings, basemap, map]);

  // 레이더 고리·바다 이름 (멀리서 볼 때만 — 확대하면 길·동네 이름을 가리지 않게)
  const showDeco = zoom < 9;
  useEffect(() => {
    if (!showDeco) return;
    if (!map.getPane("kir-deco")) {
      const pane = map.createPane("kir-deco");
      pane.style.zIndex = "360";
      pane.style.pointerEvents = "none";
    }
    const c = SEA[basemap];
    const renderer = L.svg({ pane: "kir-deco", padding: 1.5 });
    const layers: L.Layer[] = [];
    for (const km of [100, 200, 300, 400]) {
      layers.push(
        L.circle(RADAR_CENTER, { renderer, pane: "kir-deco", radius: km * 1000, interactive: false, fill: false, color: c.deco, weight: 1, dashArray: km % 200 ? "2 6" : "6 6" }),
      );
      // 고리 거리 표시 (고리의 남서쪽 바다 위)
      const at = L.latLng(RADAR_CENTER[0] - (km / 111) * 0.7071, RADAR_CENTER[1] - (km / (111 * Math.cos((RADAR_CENTER[0] * Math.PI) / 180))) * 0.7071);
      layers.push(
        L.marker(at, {
          pane: "kir-deco",
          interactive: false,
          keyboard: false,
          icon: L.divIcon({ className: "kir-ring-label", html: `<span style="color:${c.label}">${km}km</span>`, iconSize: [0, 0] }),
        }),
      );
    }
    // 레이더 중심 십자
    layers.push(
      L.polyline([[RADAR_CENTER[0], RADAR_CENTER[1] - 4.3], [RADAR_CENTER[0], RADAR_CENTER[1] + 4.3]], { renderer, pane: "kir-deco", interactive: false, color: c.deco, weight: 1, dashArray: "1 7" }),
      L.polyline([[RADAR_CENTER[0] - 3.6, RADAR_CENTER[1]], [RADAR_CENTER[0] + 3.6, RADAR_CENTER[1]]], { renderer, pane: "kir-deco", interactive: false, color: c.deco, weight: 1, dashArray: "1 7" }),
    );
    for (const s of SEA_LABELS) {
      layers.push(
        L.marker((phone && s.phone) || s.at, {
          pane: "kir-deco",
          interactive: false,
          keyboard: false,
          icon: L.divIcon({ className: `kir-sea-label kir-sea-label-${s.size}`, html: `<span style="color:${c.label}">${s.name}</span>`, iconSize: [0, 0] }),
        }),
      );
    }
    for (const l of layers) l.addTo(map);
    return () => {
      for (const l of layers) l.remove();
      renderer.remove();
    };
  }, [showDeco, basemap, phone, map]);

  return null;
}

export default function LeafletMapView({ issues, selectedId, onSelect, onBounds, basemap = "normal", region = null, onRegion, bottomInset }: MapViewProps) {
  const selected = issues.find((i) => i.id === selectedId);
  // 휴대폰: 처음에 남한 전체가 화면에 꽉 차게, 확대·축소는 두 손가락으로 (+/- 버튼 숨김)
  const [phone] = useState(() => window.innerWidth < 768);
  return (
    <MapContainer
      bounds={homeBounds(phone)}
      boundsOptions={homePadding(phone)}
      zoomSnap={0.25}
      minZoom={5}
      // 대한민국 주변에서 너무 멀리 끌려가지 않게
      maxBounds={[[32.3, 123.8], [39.2, 132.3]]}
      maxBoundsViscosity={1}
      className="h-full w-full"
      zoomControl={!phone}
    >
      {BASEMAPS[basemap].layers.map((l) => (
        // key 에 바탕 이름을 넣어 바꿀 때 타일 층을 새로 만든다
        <TileLayer key={`${basemap}-${l.url}`} url={l.url} attribution={l.attribution} className={l.className} maxZoom={18} />
      ))}
      <KoreaBackdrop basemap={basemap} phone={phone} />
      <BoundsWatcher onBounds={onBounds} onClear={() => onSelect(null)} />
      <PanToSelected issue={selected} bottomInset={bottomInset} />
      <AutoResize phone={phone} />
      {onRegion && <RegionLayer region={region} onRegion={onRegion} />}
      {issues.filter((i) => i.location).map((i) => (
        <IssueMarker key={i.id} issue={i} selected={i.id === selectedId} onSelect={onSelect} />
      ))}
    </MapContainer>
  );
}
