"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useState } from "react";
import { MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { clusterHtml, clusterPoints, type Cluster } from "@/lib/cluster";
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

function ClusterMarker({ cluster, onSelect }: { cluster: Cluster; onSelect: (id: string) => void }) {
  const map = useMap();
  const icon = useMemo(() => L.divIcon({ html: clusterHtml(cluster), className: "kir-icon", iconSize: [0, 0] }), [cluster]);
  const bounds = useMemo(() => L.latLngBounds(cluster.members.map((m) => [m.location!.lat, m.location!.lng] as [number, number])), [cluster]);
  // 더 확대해도 안 갈라지면(같은 자리이거나 최대 확대) 목록 팝업을 연다
  const canZoom = map.getZoom() < map.getMaxZoom() && map.getBoundsZoom(bounds, false, L.point(60, 60)) > map.getZoom();
  return (
    <Marker
      position={[cluster.lat, cluster.lng]}
      icon={icon}
      zIndexOffset={200}
      eventHandlers={{
        click: (e) => {
          if (canZoom) {
            e.target.closePopup();
            map.flyToBounds(bounds, { padding: [60, 60], duration: 0.5 });
          }
        },
      }}
    >
      {!canZoom && (
        <Popup className="kir-popup" closeButton={false} autoPan>
          <div className="kir-cluster-list thin-scroll">
            <div className="kir-cluster-head">이 자리 이슈 {cluster.members.length}건</div>
            {cluster.members.map((m) => (
              <button key={m.id} type="button" onClick={() => onSelect(m.id)}>
                <b>{m.score.toFixed(1)}</b>
                <span>{m.title}</span>
              </button>
            ))}
          </div>
        </Popup>
      )}
    </Marker>
  );
}

/** 확대 수준이 바뀔 때마다 겹친 핀을 다시 묶는다 */
function ClusteredMarkers({ issues, selectedId, onSelect }: { issues: Issue[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const clusters = useMemo(
    () =>
      clusterPoints(
        issues
          .filter((i) => i.location)
          .map((issue) => {
            const p = map.project([issue.location!.lat, issue.location!.lng], zoom);
            return { issue, x: p.x, y: p.y };
          }),
        selectedId,
      ),
    [issues, selectedId, zoom, map],
  );
  return (
    <>
      {clusters.map((c) =>
        c.members.length === 1 ? (
          <IssueMarker key={c.members[0].id} issue={c.members[0]} selected={c.members[0].id === selectedId} onSelect={onSelect} />
        ) : (
          <ClusterMarker key={`c-${c.members[0].id}-${c.members.length}`} cluster={c} onSelect={onSelect} />
        ),
      )}
    </>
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
      <ClusteredMarkers issues={issues} selectedId={selectedId} onSelect={onSelect} />
    </MapContainer>
  );
}
