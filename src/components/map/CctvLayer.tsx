"use client";

// 상세 패널 "주변 도로 CCTV"의 카메라 위치를 지도에 번호로 표시 (2026-12-20 사용자: "3개 중 어떤 건지 하이라이트").
// 목록 줄에 마우스를 올리거나 재생 중이면 그 카메라가 주황으로 커지고, 사고 지점과 점선으로 이어진다.
// 지도의 카메라를 누르면 상세 패널에서 그 영상이 열린다.
import L from "leaflet";
import { useEffect, useState } from "react";
import { Marker, Polyline, useMap } from "react-leaflet";
import { CCTV_EVENT, CCTV_PICK_EVENT, type CctvSignal } from "@/lib/cctv";

function icon(n: number, lit: boolean) {
  return L.divIcon({
    className: `kir-cctv${lit ? " kir-cctv-lit" : ""}`,
    html: `<span>${n}</span>`,
    iconSize: lit ? [26, 26] : [20, 20],
    iconAnchor: lit ? [13, 13] : [10, 10],
  });
}

export default function CctvLayer() {
  const map = useMap();
  const [sig, setSig] = useState<CctvSignal>({ at: null, items: [], active: null, focus: null });

  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<CctvSignal>).detail;
      // 좌표가 없는 항목(예전 캐시 응답)은 지도에 그리지 않음 — 그리면 Leaflet 이 멈춤
      const items = d.items.filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng));
      const ok = (n: number | null) => (n !== null && items[n] ? n : null);
      setSig({ ...d, items, active: ok(d.active), focus: ok(d.focus) });
    };
    window.addEventListener(CCTV_EVENT, on);
    return () => window.removeEventListener(CCTV_EVENT, on);
  }, []);

  const lit = sig.active !== null ? sig.items[sig.active] : undefined;
  // 영상을 열면: 사고 지점과 그 카메라가 함께 보이게 확대 (전국 화면에선 카메라가 핀에 겹쳐 구분이 안 됨).
  // 마우스만 올렸을 때는 지도를 움직이지 않고 강조만 (화면이 흔들리지 않게)
  const focused = sig.focus !== null ? sig.items[sig.focus] : undefined;
  // 좌표 숫자로 비교: 마우스를 옮길 때마다 새 신호가 와도 다시 날아가지 않게
  const atLat = sig.at?.lat;
  const atLng = sig.at?.lng;
  useEffect(() => {
    if (!focused || atLat === undefined || atLng === undefined) return;
    const b = L.latLngBounds([atLat, atLng], [focused.lat, focused.lng]);
    map.flyToBounds(b, { padding: [90, 90], maxZoom: 16, duration: 0.6 });
  }, [focused, atLat, atLng, map]);

  if (!sig.at || sig.items.length === 0) return null;
  return (
    <>
      {lit && (
        <Polyline
          positions={[
            [sig.at.lat, sig.at.lng],
            [lit.lat, lit.lng],
          ]}
          pathOptions={{ color: "#f59e0b", weight: 2.5, dashArray: "6 6", interactive: false }}
        />
      )}
      {sig.items.map((c, n) => (
        <Marker
          key={c.url}
          position={[c.lat, c.lng]}
          icon={icon(n + 1, sig.active === n)}
          zIndexOffset={sig.active === n ? 2000 : 1000}
          title={`${n + 1}. ${c.name} (${c.km}km) — 누르면 영상`}
          eventHandlers={{ click: () => window.dispatchEvent(new CustomEvent(CCTV_PICK_EVENT, { detail: n })) }}
        />
      ))}
    </>
  );
}
