"use client";

/**
 * 대표 마커 압축 레이어 (lib/spots.ts). 확대 단계가 바뀔 때마다 화면 거리로 거점을 다시 나누고, 거점마다 대표 1개만 그린다.
 * - 2건 이상 묶인 거점은 대표 핀 오른쪽 위에 +N 배지. 누르면 묶인 이슈 목록(점수순) 다크 패널(GroupPanel) → 고르면 기존 상세.
 *   (핀 위 팝업은 지도 위쪽 끝에서 잘려서, 지도 왼쪽 위에 고정된 패널로)
 * - 1건짜리 거점은 누르면 바로 상세.
 * - 긴급(8.5+)이 들어 있는 거점은 긴급이 대표(붉은 파동), 맨 위에.
 * - 지역 색칠(ChoroplethLayer)·주요 이슈 이름표(CalloutLayer)와 합침: 확대 9 미만 전국 화면은 선택된 이슈 핀만
 *   (주요·긴급 이슈는 이름표가 맡음), 지역을 고르면 그 지역 이슈 + 긴급 핀, 확대 9 이상은 모든 대표 마커.
 */

import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { Marker, useMap, useMapEvents } from "react-leaflet";
import { isHot, pinHtml } from "@/lib/format";
import { buildSpots, type Spot } from "@/lib/spots";
import { issueInRegion, type SelectedRegion } from "@/lib/regionSelect";
import type { Issue } from "@/lib/types";

/** 이 확대 단계부터 모든 대표 마커 (처음 화면 7.x 에서 두 번 확대하면 9 — 2026-12-05, 원래 10 = 세 번) */
export const PIN_ZOOM = 9;

function SpotMarker({ spot, selectedId, onOpen, onSelect }: { spot: Spot; selectedId: string | null; onOpen: (s: Spot) => void; onSelect: (id: string) => void }) {
  const { rep, members } = spot;
  const containsSelected = members.some((m) => m.id === selectedId);
  const more = members.length - 1;
  const icon = useMemo(
    () => L.divIcon({ html: pinHtml(rep, containsSelected, more), className: "kir-icon", iconSize: [0, 0] }),
    [rep, containsSelected, more],
  );
  return (
    <Marker
      position={[rep.location!.lat, rep.location!.lng]}
      icon={icon}
      // 긴급·선택은 항상 맨 위
      zIndexOffset={containsSelected ? 1100 : isHot(rep) ? 1000 : Math.round(rep.score * 10)}
      eventHandlers={{ click: () => (more > 0 ? onOpen(spot) : onSelect(rep.id)) }}
    />
  );
}

export default function SpotLayer({
  issues,
  region,
  selectedId,
  onSelect,
  radius,
  onGroup,
}: {
  issues: Issue[];
  region: SelectedRegion | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  radius: number;
  /** 묶음 목록 열기(null = 닫기) */
  onGroup: (s: Spot | null) => void;
}) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  const onGroupRef = useRef(onGroup);
  useEffect(() => {
    onGroupRef.current = onGroup;
  }, [onGroup]);
  // 확대 단계가 바뀌면 거점이 다시 나뉘므로 열린 목록은 닫는다
  useMapEvents({
    zoomstart: () => onGroupRef.current(null),
    zoomend: () => setZoom(map.getZoom()),
  });

  const shown = useMemo(
    () =>
      zoom >= PIN_ZOOM
        ? issues
        : issues.filter((i) => i.id === selectedId || (region !== null && (isHot(i) || issueInRegion(i, region)))),
    [issues, zoom, region, selectedId],
  );
  const spots = useMemo(
    () => buildSpots(shown, (i) => map.project([i.location!.lat, i.location!.lng], zoom), radius, selectedId),
    [shown, zoom, radius, selectedId, map],
  );

  // 이슈 목록이 바뀌면(날짜·필터) 열린 목록은 닫는다
  useEffect(() => {
    onGroupRef.current(null);
  }, [issues]);

  return spots.map((s) => <SpotMarker key={s.rep.id} spot={s} selectedId={selectedId} onOpen={onGroup} onSelect={onSelect} />);
}
