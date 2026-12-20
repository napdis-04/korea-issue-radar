"use client";

// 상세 패널 "주변 도로 CCTV"의 카메라 위치를 지도에 번호로 표시 (2026-12-20 사용자: "3개 중 어떤 건지 하이라이트").
// 목록 줄에 마우스를 올리거나 재생 중이면 그 카메라가 주황으로 커지고, 사고 지점과 점선으로 이어진다.
// 지도의 카메라를 누르면 상세 패널에서 그 영상이 열린다.
import L from "leaflet";
import { useEffect, useState } from "react";
import { Marker, Polyline, useMap, useMapEvents } from "react-leaflet";
import { CCTV_EVENT, CCTV_PICK_EVENT, type CctvSignal } from "@/lib/cctv";

// 멀리서 볼 때(경로 CCTV 가 수십~백여 대) 번호 상자가 겹치지 않게 작은 점으로. 강조된 것만 번호
const DOT = L.divIcon({ className: "kir-cctv-dot", html: "<span></span>", iconSize: [9, 9], iconAnchor: [4.5, 4.5] });
const NUMBER_ZOOM = 11;

function icon(n: number, lit: boolean) {
  // 경로 CCTV 는 100대가 넘을 수 있어 세 자리면 조금 넓게
  const w = (lit ? 26 : 20) + (n >= 100 ? 8 : 0);
  const h = lit ? 26 : 20;
  return L.divIcon({
    className: `kir-cctv${lit ? " kir-cctv-lit" : ""}`,
    html: `<span>${n}</span>`,
    iconSize: [w, h],
    iconAnchor: [w / 2, h / 2],
  });
}

export default function CctvLayer() {
  const map = useMap();
  const [sig, setSig] = useState<CctvSignal>({ at: null, items: [], active: null, focus: null });
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  // 주변 CCTV(최대 3대)는 늘 번호, 경로 CCTV 는 가까이 확대했을 때만 번호
  const numbers = sig.items.length <= 3 || zoom >= NUMBER_ZOOM;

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
    if (!focused) return;
    // 경로 CCTV(사고 지점 없음): 그 카메라로 확대
    if (atLat === undefined || atLng === undefined) return void map.flyTo([focused.lat, focused.lng], Math.max(map.getZoom(), 14), { duration: 0.6 });
    const b = L.latLngBounds([atLat, atLng], [focused.lat, focused.lng]);
    map.flyToBounds(b, { padding: [90, 90], maxZoom: 16, duration: 0.6 });
  }, [focused, atLat, atLng, map]);

  // 경로 CCTV: 목록 줄에 커서를 올리면 지도도 그 카메라로 옮김 (확대 단계는 그대로).
  // 2026-12-20 사용자 "커서를 올려놓은 CCTV로 지도도 같이 옮겨줬으면". 줄을 훑고 지나갈 때 지도가 매번 흔들리지 않게 잠깐 머물면 옮김
  const routeMode = !sig.at;
  useEffect(() => {
    if (!routeMode || !lit) return;
    const t = setTimeout(() => map.panTo([lit.lat, lit.lng], { animate: true, duration: 0.4 }), 150);
    return () => clearTimeout(t);
  }, [routeMode, lit, map]);

  if (sig.items.length === 0) return null;
  return (
    <>
      {lit && sig.at && (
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
          icon={numbers || sig.active === n ? icon(n + 1, sig.active === n) : DOT}
          zIndexOffset={sig.active === n ? 2000 : 1000}
          title={`${n + 1}. ${c.name} (${c.km}km) — 누르면 영상`}
          eventHandlers={{ click: () => window.dispatchEvent(new CustomEvent(CCTV_PICK_EVENT, { detail: n })) }}
        />
      ))}
    </>
  );
}
