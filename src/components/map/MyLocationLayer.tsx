"use client";

/**
 * 내 위치 (2026-12-18 사용자 요청: "핸드폰에서는 자기 위치 허용하는 창이 뜨고 허용하면 내 위치가 표시").
 * 휴대폰은 지도를 열면 바로 위치를 물어본다(브라우저 허용 창). 허용하면 파란 점 + 정확도 원을 그리고 계속 따라간다.
 * 지도는 움직이지 않는다(전국 화면 유지) — 오른쪽 아래 단추를 누르면 내 위치로 간다.
 * PC 는 묻지 않고, 단추를 눌렀을 때만 묻는다.
 */

import L from "leaflet";
import { useEffect, useRef, useState } from "react";
import { Circle, Marker, useMap } from "react-leaflet";
import type { Issue } from "@/lib/types";

type Fix = { lat: number; lng: number; acc: number };
type State = "idle" | "asking" | "on" | "denied" | "unavailable";

const icon = L.divIcon({
  className: "kir-me",
  html: '<span class="kir-me-pulse"></span><span class="kir-me-dot"></span>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

/** 내 주변 요약 반경 (2026-12-18 처음 쓰는 사람 점검 1번: "우리 동네는?") */
const NEAR_KM = 10;
function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180;
  const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 6371;
}

const OPTS: PositionOptions = { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 };

export default function MyLocationLayer({ phone, bottomInset = 0, issues = [], onSelect }: { phone: boolean; bottomInset?: number; issues?: Issue[]; onSelect?: (id: string) => void }) {
  const map = useMap();
  const [fix, setFix] = useState<Fix | null>(null);
  const [state, setState] = useState<State>("idle");
  const [note, setNote] = useState<string | null>(null);
  const watchRef = useRef<number | null>(null);
  const flyNext = useRef(false);
  const btnRef = useRef<HTMLDivElement>(null);
  // 내 위치로 갔을 때 잠깐 보여 주는 "내 주변 10km" 요약
  const [near, setNear] = useState(false);

  const fly = (f: Fix) => {
    const z = Math.max(map.getZoom(), 13);
    // 휴대폰에서 서랍이 반쯤 올라와 있으면 그만큼 위로 올려 보이게
    const p = map.project([f.lat, f.lng], z).add([0, bottomInset / 2]);
    map.flyTo(map.unproject(p, z), z, { duration: 0.8 });
    setNear(true);
  };

  const start = () => {
    if (!("geolocation" in navigator)) {
      setState("unavailable");
      return;
    }
    if (watchRef.current !== null) return;
    setState("asking");
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const f = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy };
        setFix(f);
        setState("on");
        if (flyNext.current) {
          flyNext.current = false;
          fly(f);
        }
      },
      (err) => {
        if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
        const denied = err.code === err.PERMISSION_DENIED;
        setState(denied ? "denied" : "unavailable");
        if (flyNext.current) {
          flyNext.current = false;
          setNote(denied ? "위치 권한이 꺼져 있어요. 브라우저 설정에서 이 사이트의 위치를 허용해 주세요." : "지금은 위치를 찾지 못했어요. 잠시 뒤 다시 눌러 주세요.");
        }
      },
      OPTS,
    );
  };

  // 휴대폰: 지도를 열면 바로 위치 허용을 묻는다
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (phone) start();
    return () => {
      if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
      watchRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone]);

  useEffect(() => {
    if (!near) return;
    const t = setTimeout(() => setNear(false), 9000);
    return () => clearTimeout(t);
  }, [near]);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 5000);
    return () => clearTimeout(t);
  }, [note]);

  // 단추를 눌러도 지도가 눌린 것으로 치지 않게
  useEffect(() => {
    if (btnRef.current) {
      L.DomEvent.disableClickPropagation(btnRef.current);
      L.DomEvent.disableScrollPropagation(btnRef.current);
    }
  }, []);

  const onButton = () => {
    setNote(null);
    if (fix) return fly(fix);
    flyNext.current = true;
    if (state === "denied" || state === "unavailable") watchRef.current = null;
    start();
  };

  const nearby = fix
    ? issues
        .filter((i) => i.location && kmBetween(fix, i.location) <= NEAR_KM)
        .sort((a, b) => b.score - a.score)
    : [];
  const top = nearby[0];

  const label = state === "on" ? "내 위치로 가기" : state === "denied" ? "위치 권한이 꺼져 있어요" : "내 위치 보기";

  return (
    <>
      {fix && fix.acc < 3000 && (
        <Circle center={[fix.lat, fix.lng]} radius={fix.acc} pathOptions={{ color: "#3b82f6", weight: 1, opacity: 0.5, fillColor: "#3b82f6", fillOpacity: 0.12, interactive: false }} />
      )}
      {fix && near && (
        <Circle center={[fix.lat, fix.lng]} radius={NEAR_KM * 1000} pathOptions={{ color: "#3b82f6", weight: 1.2, opacity: 0.55, dashArray: "4 6", fill: false, interactive: false }} />
      )}
      {fix && <Marker position={[fix.lat, fix.lng]} icon={icon} interactive={false} keyboard={false} zIndexOffset={1000} />}
      <div ref={btnRef} className="absolute bottom-9 right-3 z-[1000] flex items-center gap-2">
        {near && fix && !note && (
          <div role="status" className="max-w-[250px] rounded-[4px] border border-line bg-panel px-2.5 py-2 text-ink shadow-sm">
            <p className="text-[12.5px] text-mute">내 주변 {NEAR_KM}km</p>
            <p className="text-[14px] font-bold">
              {nearby.length > 0 ? <>진행 중 이슈 <span className="tabular-nums">{nearby.length}</span>건</> : "지금은 이슈가 없어요"}
            </p>
            {top && (
              <button onClick={() => onSelect?.(top.id)} className="mt-1 block max-w-full truncate text-left text-[12.5px] text-ink-2 underline-offset-2 hover:underline">
                가장 높은 점수 <b className="tabular-nums text-ink">{top.score.toFixed(1)}</b> · {top.title}
              </button>
            )}
          </div>
        )}
        {note && (
          <p role="status" className="max-w-[230px] rounded-[4px] border border-line bg-panel px-2.5 py-1.5 text-[12.5px] leading-snug text-ink shadow-sm">
            {note}
          </p>
        )}
        <button
          onClick={onButton}
          aria-label={label}
          title={label}
          className={`kir-route-press flex h-10 w-10 items-center justify-center rounded-[4px] border border-line bg-panel/95 shadow-sm ${
            state === "on" ? "text-[#2563eb]" : state === "denied" ? "text-mute" : "text-ink-2"
          }`}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <circle cx="12" cy="12" r="7" />
            <circle cx="12" cy="12" r="2.6" fill={state === "on" ? "currentColor" : "none"} />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          </svg>
        </button>
      </div>
    </>
  );
}
