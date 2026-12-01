"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo } from "react";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { pinHtml } from "@/lib/format";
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

function PanToSelected({ issue }: { issue: Issue | undefined }) {
  const map = useMap();
  useEffect(() => {
    if (issue?.location) map.panTo([issue.location.lat, issue.location.lng], { animate: true });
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

export default function LeafletMapView({ issues, selectedId, onSelect, onBounds, basemap = "normal" }: MapViewProps) {
  const selected = issues.find((i) => i.id === selectedId);
  return (
    <MapContainer center={[KOREA_CENTER.lat, KOREA_CENTER.lng]} zoom={7} minZoom={5} className="h-full w-full" zoomControl>
      {BASEMAPS[basemap].layers.map((l) => (
        // key 에 바탕 이름을 넣어 바꿀 때 타일 층을 새로 만든다
        <TileLayer key={`${basemap}-${l.url}`} url={l.url} attribution={l.attribution} className={l.className} maxZoom={18} />
      ))}
      <BoundsWatcher onBounds={onBounds} onClear={() => onSelect(null)} />
      <PanToSelected issue={selected} />
      <AutoResize />
      {issues.filter((i) => i.location).map((i) => (
        <IssueMarker key={i.id} issue={i} selected={i.id === selectedId} onSelect={onSelect} />
      ))}
    </MapContainer>
  );
}
