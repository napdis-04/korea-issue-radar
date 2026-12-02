"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { isHot, pinHtml } from "@/lib/format";
import { SGG_ZOOM, toSelected, type RegionFeature, type RegionLevel, type SelectedRegion } from "@/lib/regionSelect";
import type { Issue, MapBounds } from "@/lib/types";
import { BASEMAPS, type MapViewProps } from "./MapView";
import ClusterLayer from "./ClusterLayer";
import RadarBackdrop from "./RadarBackdrop";
import RadarHud from "./RadarHud";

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

/** PC: 오른쪽 위 관제 피드(RadarHud, 폭 300px) 자리만큼 오른쪽을 비워 남한이 피드에 가리지 않게 */
const HUD_SPACE = 320;

/** 처음 화면: 제주까지 남한 전체. 아래 범례(휴대폰은 핫이슈 안내)에 제주가 가리지 않도록 아래쪽 여백 */
const homeBounds = (phone: boolean): L.LatLngBoundsExpression =>
  phone ? [[33.05, 125.8], [38.45, 129.6]] : [[33.05, 125.2], [38.65, 130.0]];
const homePadding = (phone: boolean) => ({ paddingTopLeft: [8, phone ? 8 : 16] as L.PointTuple, paddingBottomRight: [phone ? 8 : HUD_SPACE, phone ? 52 : 72] as L.PointTuple });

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

/** 고른 핀으로 지도를 옮긴다. flyRef 가 켜져 있으면(관제 피드에서 고름) 확대하며 부드럽게 날아간다 */
function PanToSelected({ issue, bottomInset = 0, flyRef }: { issue: Issue | undefined; bottomInset?: number; flyRef: { current: boolean } }) {
  const map = useMap();
  const insetRef = useRef(bottomInset);
  useEffect(() => {
    insetRef.current = bottomInset;
  }, [bottomInset]);
  useEffect(() => {
    if (!issue?.location) return;
    if (flyRef.current) {
      flyRef.current = false;
      // 휴대폰은 상세 서랍이 아래를 가리므로, 그 높이의 절반만큼 중심을 내려 핀이 보이는 곳에 오게
      const z = Math.max(map.getZoom(), 11);
      const target = map.unproject(map.project([issue.location.lat, issue.location.lng], z).add([0, insetRef.current / 2]), z);
      map.flyTo(target, z, { duration: 1.2 });
      return;
    }
    // 서랍에 가려진 만큼 화면 중심을 아래로 → 핀이 보이는 지도 영역 가운데에 온다
    const p = map.project([issue.location.lat, issue.location.lng]).add([0, insetRef.current / 2]);
    map.panTo(map.unproject(p), { animate: true });
  }, [issue?.id, issue?.location, map, flyRef]);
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
      // 긴급(8.5+)·선택된 핀은 묶음에서 빠져 항상 맨 위에
      zIndexOffset={selected ? 1100 : isHot(issue) ? 1000 : 0}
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
  const flyRef = useRef(false);
  const located = useMemo(() => issues.filter((i) => i.location), [issues]);
  const standalone = useMemo(() => located.filter((i) => isHot(i) || i.id === selectedId), [located, selectedId]);
  const normal = useMemo(() => located.filter((i) => !isHot(i) && i.id !== selectedId), [located, selectedId]);
  const mapRef = useRef<L.Map | null>(null);
  return (
    <MapContainer
      bounds={homeBounds(phone)}
      boundsOptions={homePadding(phone)}
      zoomSnap={0.25}
      minZoom={5}
      // 대한민국 주변에서 너무 멀리 끌려가지 않게
      // PC 는 오른쪽 관제 피드 자리까지 동쪽으로 여유 (모자라면 처음 화면이 다시 가운데로 밀림)
      maxBounds={[[32.3, 123.8], [39.2, phone ? 132.3 : 135.5]]}
      maxBoundsViscosity={1}
      className="h-full w-full"
      zoomControl={!phone}
      ref={mapRef}
    >
      {BASEMAPS[basemap].layers.map((l) => (
        // key 에 바탕 이름을 넣어 바꿀 때 타일 층을 새로 만든다
        <TileLayer key={`${basemap}-${l.url}`} url={l.url} attribution={l.attribution} className={l.className} maxZoom={18} />
      ))}
      <RadarBackdrop phone={phone} />
      <BoundsWatcher onBounds={onBounds} onClear={() => onSelect(null)} />
      <PanToSelected issue={selected} bottomInset={bottomInset} flyRef={flyRef} />
      <AutoResize phone={phone} />
      {onRegion && <RegionLayer region={region} onRegion={onRegion} />}
      {/* 하이브리드 레이더 마커: 일반 이슈는 묶음(ClusterLayer), 긴급(8.5+)·선택된 이슈는 따로 항상 보이게 */}
      <ClusterLayer issues={normal} onSelect={onSelect} />
      {standalone.map((i) => (
        <IssueMarker key={i.id} issue={i} selected={i.id === selectedId} onSelect={onSelect} />
      ))}
      {/* 관제 피드: PC 는 오른쪽 위 펼침, 휴대폰은 왼쪽 위 접힌 알약 */}
      <RadarHud
        compact={phone}
        issues={issues}
        selectedId={selectedId}
        onPick={(i) => {
          // 이미 고른 이슈를 다시 누르면 선택이 바뀌지 않으므로 바로 날아간다
          if (i.id === selectedId && i.location) {
            flyRef.current = false;
            return void mapRef.current?.flyTo([i.location.lat, i.location.lng], Math.max(mapRef.current.getZoom(), 11), { duration: 1.2 });
          }
          flyRef.current = true;
          onSelect(i.id);
        }}
      />
    </MapContainer>
  );
}
