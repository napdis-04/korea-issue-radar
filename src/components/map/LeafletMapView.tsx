"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useRef, useState } from "react";
import { MapContainer, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { issueInRegion } from "@/lib/regionSelect";
import type { Spot } from "@/lib/spots";
import type { Issue, MapBounds } from "@/lib/types";
import { BASEMAPS, type MapViewProps } from "./MapView";
import RadarBackdrop from "./RadarBackdrop";
import CalloutLayer from "./CalloutLayer";
import CctvLayer from "./CctvLayer";
import ChoroplethLayer from "./ChoroplethLayer";
import GroupPanel from "./GroupPanel";
import RadarHud from "./RadarHud";
import RelationLayer from "./RelationLayer";
import RouteLayer from "./RouteLayer";
import MyLocationLayer from "./MyLocationLayer";
import ReplayLayer from "./ReplayLayer";
import SpotLayer from "./SpotLayer";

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
// PC 처음 화면의 확대 단계는 오른쪽 피드 자리를 비운 채로 정하고, 가로 위치는 CenterHome 이 다시 맞춘다
const HOME_RIGHT = 240;

/**
 * PC 처음 화면: 남한을 지도 가운데에 두되, 오른쪽 관제 피드(HUD_SPACE)에 닿지 않는 만큼만 왼쪽으로.
 * (넓은 화면에서는 정가운데, 좁은 화면에서는 피드 바로 왼쪽) — 2026-12-02 사용자 요청 "왼쪽으로 치우쳐 보여"
 */
/**
 * 줄일 때 바깥 지도가 늦게 뜨던 것 (2026-12-08 사용자 요청): 확대해 있으면 한두 단계 위(넓은) 타일은 아직 안 받아 둔 상태라
 * 줄이는 순간 새로 받느라 회색 빈칸이 보였다. 지도가 멈출 때마다 지금 화면(+주변 절반)을 덮는 한·두 단계 위 타일을
 * 브라우저에 미리 받아 둔다. 위 단계일수록 장수가 1/4 씩 줄어 몇 장 안 됨. 이미 받은 주소는 다시 받지 않음.
 */
const PREFETCH_MAX = 48;
function TilePrefetch({ urls }: { urls: string[] }) {
  const done = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const map = useMapEvents({
    moveend: () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(prefetch, 400);
    },
  });
  const prefetch = () => {
    const z = Math.round(map.getZoom());
    const bounds = map.getBounds().pad(0.5);
    const lowest = Math.floor(map.getMinZoom() + 1e-6);
    const uniq = [...new Set(urls)];
    let left = PREFETCH_MAX;
    for (let zz = z - 1; zz >= Math.max(lowest, z - 2) && left > 0; zz--) {
      const nw = map.project(bounds.getNorthWest(), zz).divideBy(256).floor();
      const se = map.project(bounds.getSouthEast(), zz).divideBy(256).floor();
      const n = 2 ** zz;
      for (let x = Math.max(0, nw.x); x <= Math.min(n - 1, se.x) && left > 0; x++) {
        for (let y = Math.max(0, nw.y); y <= Math.min(n - 1, se.y) && left > 0; y++) {
          for (const u of uniq) {
            const src = L.Util.template(u, { z: zz, x, y, s: "a" });
            if (done.current.has(src)) continue;
            done.current.add(src);
            new Image().src = src; // 타일 층(<img>)과 같은 방식으로 받아 브라우저 저장분을 그대로 씀
            left--;
          }
        }
      }
    }
  };
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return null;
}

function CenterHome({ phone, narrow }: { phone: boolean; narrow: boolean }) {
  const map = useMap();
  useEffect(() => {
    if (phone || narrow) return;
    map.whenReady(() => {
      // 가운데 맞춤은 본토(서해안~포항) 기준 — 울릉도·바다까지 넣으면 피드에 막혀 왼쪽에 머묾
      const b = L.latLngBounds([[34.3, 126.1], [38.3, 129.6]]);
      const west = map.latLngToContainerPoint(b.getSouthWest()).x;
      const east = map.latLngToContainerPoint(b.getNorthEast()).x;
      const width = map.getSize().x;
      const half = (east - west) / 2;
      const want = Math.min(width / 2, width - HUD_SPACE - half);
      const now = (west + east) / 2;
      if (Math.abs(want - now) > 2) map.panBy([now - want, 0], { animate: false });
    });
  }, [map, phone, narrow]);
  return null;
}
const homePadding = (phone: boolean, narrow = false) => ({ paddingTopLeft: [8, phone ? 8 : 16] as L.PointTuple, paddingBottomRight: [phone ? 8 : narrow ? 16 : HOME_RIGHT, phone ? 52 : 72] as L.PointTuple });

/**
 * 지도 영역 크기가 바뀌면(목록 칸 너비 등) 타일을 다시 맞추고,
 * 축소 한계를 "대한민국 전체가 꽉 차는 크기"로 다시 정한다 → 그보다 더 멀리 줄어들지 않음.
 */
function AutoResize({ phone, narrow }: { phone: boolean; narrow: boolean }) {
  const map = useMap();
  useEffect(() => {
    const fitMin = () => {
      const { paddingTopLeft: a, paddingBottomRight: b } = homePadding(phone, narrow);
      const z = map.getBoundsZoom(L.latLngBounds(homeBounds(phone) as L.LatLngBoundsLiteral), false, L.point(a[0] + b[0], a[1] + b[1]));
      if (Number.isFinite(z)) map.setMinZoom(z);
    };
    fitMin();
    // 처음 화면만 남한이 꽉 차게 0.25 단위(예: 7.25)로 맞추고, 그 뒤 확대·축소는 정수 단계로.
    // 7.25·8.5 같은 단계에서는 지도 그림(타일)이 1.19배·0.71배로 늘거나 줄어 글자가 번져 보였음 (2026-12-03)
    L.Util.setOptions(map, { zoomSnap: 1 });
    // 개발 화면에서만: 화면 캡처 스크립트가 확대·이동을 조종할 수 있게
    if (process.env.NODE_ENV !== "production") (window as unknown as { __kirMap?: L.Map }).__kirMap = map;
    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
      fitMin();
    });
    ro.observe(map.getContainer());
    return () => ro.disconnect();
  }, [map, phone, narrow]);
  return null;
}

/** 고른 핀으로 지도를 옮긴다. flyRef 가 켜져 있으면(관제 피드에서 고름) 확대하며 부드럽게 날아간다 */
function PanToSelected({ issue, bottomInset = 0, flyRef }: { issue: Issue | undefined; bottomInset?: number; flyRef: { current: boolean } }) {
  const map = useMap();
  const insetRef = useRef(bottomInset);
  const firstRef = useRef(true);
  useEffect(() => {
    insetRef.current = bottomInset;
  }, [bottomInset]);
  useEffect(() => {
    if (!issue?.location) return;
    if (flyRef.current) {
      flyRef.current = false;
      const loc = issue.location;
      // 휴대폰은 상세 서랍이 아래를 가리므로, 그 높이의 절반만큼 중심을 내려 핀이 보이는 곳에 오게
      const go = () => {
        const z = Math.max(map.getZoom(), 11);
        const target = map.unproject(map.project([loc.lat, loc.lng], z).add([0, insetRef.current / 2]), z);
        map.flyTo(target, z, { duration: 1.2 });
      };
      // 공유 링크로 막 열린 지도: 처음 '한국 전체 맞추기'가 끝난 뒤에 날아가야 덮어쓰이지 않음
      if (!firstRef.current) return go();
      firstRef.current = false;
      const t = setTimeout(go, 700);
      return () => clearTimeout(t);
    }
    firstRef.current = false;
    // 서랍에 가려진 만큼 화면 중심을 아래로 → 핀이 보이는 지도 영역 가운데에 온다
    const p = map.project([issue.location.lat, issue.location.lng]).add([0, insetRef.current / 2]);
    map.panTo(map.unproject(p), { animate: true });
  }, [issue?.id, issue?.location, map, flyRef]);
  return null;
}

export default function LeafletMapView({ issues, selectedId, onSelect, onBounds, basemap = "normal", region = null, onRegion, bottomInset, fontScale = 1, hudIssues, relations = [], showChains = false, anomaly = null, replayAt = null, route = null, collected = null }: MapViewProps) {
  // 관제 피드 폭은 글자 크기를 따라 커지므로 오른쪽 비움도 같이
  const hudSpace = Math.round(20 + 300 * fontScale);
  const selected = issues.find((i) => i.id === selectedId);
  // 휴대폰: 처음에 남한 전체가 화면에 꽉 차게, 확대·축소는 두 손가락으로 (+/- 버튼 숨김)
  const [phone] = useState(() => window.innerWidth < 768);
  // 태블릿·좁은 PC(1280px 미만): 지도 칸이 좁아 300px 관제 피드가 지도 절반을 가렸음 → 오른쪽 위 접힌 알약으로 시작하고
  // 남한을 피드 옆으로 밀지 않음 (2026-12-12)
  const [narrow] = useState(() => !phone && window.innerWidth < 1280);
  const hudInset = phone || narrow ? 0 : hudSpace;
  // 휴대폰: 지역을 누르면 목록 서랍이 절반(52dvh)까지 올라오므로, 그 지역으로 확대할 때 그만큼 아래를 비운다
  const [halfSheet] = useState(() => Math.round(window.innerHeight * 0.52) - 40);
  // 공유 링크(?issue=…)로 열려 처음부터 고른 사건이 있으면 그곳으로 확대해 날아간다 (2026-12-20)
  const flyRef = useRef(!!selectedId);
  // +N 대표 마커를 눌러 연 "이 구역 이슈" 목록
  const [group, setGroup] = useState<Spot | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const toggleSelect = (id: string) => onSelect(id === selectedId ? null : id);
  return (
    <MapContainer
      bounds={homeBounds(phone)}
      boundsOptions={homePadding(phone, narrow)}
      zoomSnap={0.25}
      minZoom={5}
      // 대한민국 주변에서 너무 멀리 끌려가지 않게
      // PC 는 오른쪽 관제 피드 자리까지 동쪽으로 여유 (모자라면 처음 화면이 다시 가운데로 밀림).
      // 휴대폰은 지역을 고르면 아래 목록 서랍이 올라와 지도가 남쪽으로 내려가야 하므로 남쪽 여유
      // PC 서쪽도 여유: 넓은 화면에서 남한을 가운데로 옮길 때 서쪽 끝에 걸려 다시 밀리지 않게
      maxBounds={[[phone ? 30.0 : 32.3, phone ? 123.8 : 120.5], [39.2, phone ? 132.3 : 135.5]]}
      maxBoundsViscosity={1}
      className="h-full w-full"
      zoomControl={!phone}
      ref={mapRef}
    >
      {BASEMAPS[basemap].layers.map((l, i) => (
        // key 에 바탕 이름을 넣어 바꿀 때 타일 층을 새로 만든다 (같은 주소 층이 두 개일 수 있어 순번도)
        <TileLayer key={`${basemap}-${i}`} url={l.url} attribution={l.attribution} className={l.className} maxZoom={18} updateWhenZooming={false} keepBuffer={4} />
      ))}
      <TilePrefetch urls={BASEMAPS[basemap].layers.map((l) => l.url)} />
      <RadarBackdrop phone={phone} />
      <BoundsWatcher
        onBounds={onBounds}
        onClear={() => {
          setGroup(null);
          onSelect(null);
        }}
      />
      <PanToSelected issue={selected} bottomInset={bottomInset} flyRef={flyRef} />
      <AutoResize phone={phone} narrow={narrow} />
      <CenterHome phone={phone} narrow={narrow} />
      {/* 네온 지역 색칠: 지역별 이슈 단계로 경계를 채움. 누르면 그 지역 고르기 */}
      {onRegion && <ChoroplethLayer issues={issues} region={region} onRegion={onRegion} rightInset={hudInset} bottomInset={phone ? halfSheet : 60} />}
      {/* 하루 재생: 그 시각까지 생긴 이슈를 점으로 + 막 생긴 것은 퍼지는 고리 */}
      {replayAt !== null && <ReplayLayer issues={issues} t={replayAt} onSelect={(id) => onSelect(id)} />}
      {/* 경로 확인: 경로 선 + 출발·도착 (핀 아래에 깔림) */}
      {route && <RouteLayer route={route} phone={phone} bottomInset={phone ? (bottomInset ?? 0) : 0} rightInset={hudInset} />}
      {/* 내 위치: 휴대폰은 열자마자 위치 허용을 묻고, 허용하면 파란 점 (2026-12-18) */}
      <CctvLayer />
      <MyLocationLayer phone={phone} bottomInset={phone ? (bottomInset ?? 0) : 0} issues={hudIssues ?? issues} onSelect={(id) => onSelect(id)} />
      {/* 재난 연쇄 연결선 (원인 → 영향 점선 화살표). 핀·이름표 아래에 깔림 */}
      <RelationLayer issues={issues} relations={relations} selectedId={selectedId} showAll={showChains} onSelect={(id) => onSelect(id)} bottomInset={bottomInset} rightInset={hudInset} />
      {/* 대표 마커 압축: 화면에서 가까운 이슈는 대표 1개 + "+N" (겹침 0). 긴급(8.5+)은 항상 대표 */}
      {/* 같은 표시를 한 번 더 누르면 선택·묶음 목록이 취소된다 (2026-12-08 사용자 요청) */}
      <SpotLayer
        issues={issues}
        region={region}
        selectedId={selectedId}
        onSelect={toggleSelect}
        radius={phone ? 36 : 42}
        onGroup={(s) => setGroup((g) => (s && g?.rep.id === s.rep.id ? null : s))}
      />
      {/* 주요 이슈 TOP 6 이름표 (전국 화면) */}
      <CalloutLayer issues={issues} selectedId={selectedId} onSelect={toggleSelect} phone={phone} rightInset={hudInset} region={region} fontScale={fontScale} />
      {group && (
        <GroupPanel
          spot={group}
          selectedId={selectedId}
          compact={phone}
          onClose={() => setGroup(null)}
          onPick={(id) => {
            setGroup(null);
            onSelect(id);
          }}
        />
      )}
      {/* 관제 피드: PC 는 오른쪽 위 펼침, 휴대폰은 왼쪽 위 접힌 알약 */}
      <RadarHud
        compact={phone || narrow}
        side={phone ? "left" : "right"}
        // 지역을 고르면 관제 피드도 그 지역 숫자로 (2026-12-20 첫 방문 점검: 목록은 0건인데 피드는 전국 74건)
        issues={region ? (hudIssues ?? issues).filter((i) => issueInRegion(i, region)) : (hudIssues ?? issues)}
        regionName={region?.name}
        anomaly={anomaly && region ? { ...anomaly, spikes: anomaly.spikes.filter((x) => x.s === region.sido) } : anomaly}
        replaying={replayAt !== null}
        collected={replayAt === null ? collected : null}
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
