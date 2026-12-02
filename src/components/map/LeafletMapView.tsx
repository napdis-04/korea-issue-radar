"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { pinHtml } from "@/lib/format";
import { SGG_ZOOM, toSelected, type RegionFeature, type RegionLevel, type SelectedRegion } from "@/lib/regionSelect";
import type { Issue, MapBounds } from "@/lib/types";
import { BASEMAPS, type MapViewProps } from "./MapView";
import { KOREA_CENTER } from "./MapView";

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
function AutoResize() {
  const map = useMap();
  useEffect(() => {
    const ro = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    ro.observe(map.getContainer());
    return () => ro.disconnect();
  }, [map]);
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

export default function LeafletMapView({ issues, selectedId, onSelect, onBounds, basemap = "normal", region = null, onRegion, bottomInset }: MapViewProps) {
  const selected = issues.find((i) => i.id === selectedId);
  // 휴대폰: 처음에 남한 전체가 화면에 꽉 차게, 확대·축소는 두 손가락으로 (+/- 버튼 숨김)
  const [phone] = useState(() => window.innerWidth < 768);
  return (
    <MapContainer
      {...(phone
        ? { bounds: [[33.1, 125.8], [38.4, 129.6]] as L.LatLngBoundsExpression, zoomSnap: 0.25 }
        : { center: [KOREA_CENTER.lat, KOREA_CENTER.lng] as L.LatLngExpression, zoom: 7 })}
      minZoom={5}
      className="h-full w-full"
      zoomControl={!phone}
    >
      {BASEMAPS[basemap].layers.map((l) => (
        // key 에 바탕 이름을 넣어 바꿀 때 타일 층을 새로 만든다
        <TileLayer key={`${basemap}-${l.url}`} url={l.url} attribution={l.attribution} className={l.className} maxZoom={18} />
      ))}
      <BoundsWatcher onBounds={onBounds} onClear={() => onSelect(null)} />
      <PanToSelected issue={selected} bottomInset={bottomInset} />
      <AutoResize />
      {onRegion && <RegionLayer region={region} onRegion={onRegion} />}
      {issues.filter((i) => i.location).map((i) => (
        <IssueMarker key={i.id} issue={i} selected={i.id === selectedId} onSelect={onSelect} />
      ))}
    </MapContainer>
  );
}
