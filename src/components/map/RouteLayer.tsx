"use client";

/**
 * 경로 확인 (2026-12-17): 카카오 추천 경로 선 + 출발·도착 표시.
 * 선은 어두운 테두리 위에 밝은 선 두 겹 (위성·어두운 바탕 모두에서 보이게). 새 경로가 오면 경로 전체가 보이게 지도를 맞춤.
 * 경로 위 이슈 핀은 SpotLayer 가 그대로 그린다 (RadarApp 이 지도 이슈를 경로 위 이슈로 줄임).
 */

import L from "leaflet";
import { useEffect, useMemo } from "react";
import { Marker, Polyline, useMap } from "react-leaflet";

export interface RouteDraw {
  path: [number, number][];
  from: { name: string; lat: number; lng: number };
  to: { name: string; lat: number; lng: number };
}

const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

function endIcon(kind: "from" | "to", name: string): L.DivIcon {
  return L.divIcon({
    className: "kir-route-end",
    html: `<span class="kir-route-dot kir-route-dot-${kind}">${kind === "from" ? "출" : "도"}</span><span class="kir-route-name">${esc(name)}</span>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  });
}

/** 경로 전체가 보이게 맞출 때 비울 자리: PC 는 왼쪽 위 경로 패널(352px)·오른쪽 관제 피드, 휴대폰은 위쪽 한 줄 요약·아래 서랍 */
export default function RouteLayer({ route, phone, bottomInset = 0, rightInset = 0 }: { route: RouteDraw; phone: boolean; bottomInset?: number; rightInset?: number }) {
  const map = useMap();
  useEffect(() => {
    const b = L.latLngBounds(route.path);
    if (!b.isValid()) return;
    map.flyToBounds(b, { paddingTopLeft: phone ? [28, 84] : [392, 60], paddingBottomRight: phone ? [28, 32 + bottomInset] : [40 + rightInset, 70], duration: 0.9, maxZoom: 15 });
    // 새 경로일 때만 (서랍 높이가 바뀔 때마다 다시 맞추지 않음)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.path, map]);
  const icons = useMemo(() => ({ from: endIcon("from", route.from.name), to: endIcon("to", route.to.name) }), [route.from.name, route.to.name]);
  return (
    <>
      <Polyline positions={route.path} pathOptions={{ color: "#0b1220", weight: 9, opacity: 0.55, lineCap: "round", lineJoin: "round", interactive: false }} />
      <Polyline positions={route.path} pathOptions={{ color: "#38bdf8", weight: 5, opacity: 0.95, lineCap: "round", lineJoin: "round", interactive: false, className: "kir-route-line" }} />
      <Marker position={[route.from.lat, route.from.lng]} icon={icons.from} interactive={false} keyboard={false} zIndexOffset={900} />
      <Marker position={[route.to.lat, route.to.lng]} icon={icons.to} interactive={false} keyboard={false} zIndexOffset={900} />
    </>
  );
}
