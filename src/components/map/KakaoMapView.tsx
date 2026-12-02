"use client";

import { useEffect, useRef, useState } from "react";
import { CustomOverlayMap, Map, useKakaoLoader } from "react-kakao-maps-sdk";
import { pinHtml } from "@/lib/format";
import type { MapViewProps } from "./MapView";
import { KOREA_CENTER } from "./MapView";

export default function KakaoMapView({ appKey, issues, selectedId, onSelect, onBounds, bottomInset = 0 }: MapViewProps & { appKey: string }) {
  const [loading, error] = useKakaoLoader({ appkey: appKey, libraries: ["services"] });
  const [map, setMap] = useState<kakao.maps.Map | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // 지도 영역 크기가 바뀌면(목록 칸 너비 조절 등) 다시 그린다
  useEffect(() => {
    if (!map || !boxRef.current) return;
    const ro = new ResizeObserver(() => map.relayout());
    ro.observe(boxRef.current);
    return () => ro.disconnect();
  }, [map]);

  const emitBounds = (m: kakao.maps.Map) => {
    const b = m.getBounds();
    const sw = b.getSouthWest();
    const ne = b.getNorthEast();
    onBounds({ south: sw.getLat(), west: sw.getLng(), north: ne.getLat(), east: ne.getLng() });
  };

  // 피드에서 선택 시 해당 위치로 이동
  useEffect(() => {
    if (!map || !selectedId) return;
    const loc = issues.find((i) => i.id === selectedId)?.location;
    if (!loc) return;
    // 서랍에 가려진 만큼 핀을 위로 (휴대폰)
    if (bottomInset > 0) map.setCenter(new kakao.maps.LatLng(loc.lat, loc.lng));
    else map.panTo(new kakao.maps.LatLng(loc.lat, loc.lng));
    if (bottomInset > 0) map.panBy(0, bottomInset / 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, selectedId]);

  if (error) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-sm text-mute">
        카카오맵을 불러오지 못했습니다. JS 키와 카카오 개발자 콘솔의 Web 플랫폼 도메인(http://localhost:3000) 등록을 확인하세요.
      </div>
    );
  }
  if (loading) return <div className="flex h-full items-center justify-center text-sm text-mute">카카오맵 불러오는 중…</div>;

  return (
    <div ref={boxRef} className="h-full w-full">
    <Map
      center={KOREA_CENTER}
      level={window.innerWidth < 768 ? 13 : 12}
      style={{ width: "100%", height: "100%" }}
      onCreate={(m) => {
        if (m !== map) {
          setMap(m);
          emitBounds(m);
        }
      }}
      onIdle={emitBounds}
      onClick={() => onSelect(null)}
    >
      {issues.map((i) =>
        i.location ? (
          <CustomOverlayMap key={i.id} position={{ lat: i.location.lat, lng: i.location.lng }} zIndex={i.id === selectedId ? 10 : i.score >= 8.5 ? 5 : 1} clickable>
            <div
              onClick={(e) => {
                e.stopPropagation();
                onSelect(i.id);
              }}
              dangerouslySetInnerHTML={{ __html: pinHtml(i, i.id === selectedId) }}
            />
          </CustomOverlayMap>
        ) : null,
      )}
    </Map>
    </div>
  );
}
