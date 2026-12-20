"use client";

/**
 * 재난 연쇄 연결선 (2026-12-12 사용자 요청 "추가 아이디어 2번").
 * 서로 다른 기관 자료 사이의 "원인 → 영향"(lib/official.ts RELATION_RULES: 대설특보 → 고속도로 사고, 화재 → 근처 대기질 …)을
 * 지도 위 점선 화살표로 잇는다. 7개 기관 자료를 한곳에 모았기 때문에 보이는 연결.
 * - 이슈를 고르면: 그 이슈와 이어진 선만 밝게 + 가운데 "원인 → 영향" 이름표 + 반대쪽 끝 점(눌러서 이동).
 * - "연쇄 보기"를 켜면: 그날 연결 전부를 흐리게 (고른 이슈의 선은 그대로 밝게).
 * - 점선이 원인에서 영향 쪽으로 천천히 흐른다 (움직임 줄이기 설정이면 멈춤).
 * 선은 살짝 휜 곡선 — 직선이면 다른 이름표·지역 경계와 겹쳐 잘 안 보였음.
 * 2026-12-12 사용자 요청 "연쇄 화살표가 잘 안 보여서 찾기 힘들어": 연쇄 보기를 켜면 모든 선을 밝게(굵은 선 + 어두운 테두리 +
 * 흐르는 점선 + 큰 화살표 + 이름표), 켜는 순간 연쇄가 다 보이게 지도를 맞춤.
 */

import L from "leaflet";
import { useEffect, useMemo, useRef } from "react";
import { CircleMarker, Marker, Polyline, useMap } from "react-leaflet";
import { markOf } from "@/lib/categories";
import type { Issue, IssueRelation } from "@/lib/types";

const CHAIN = "#fbbf24";
const N = 24;

type LatLng = [number, number];

/** 원인 → 영향 곡선 위 점들 (화면 기준으로 오른쪽으로 살짝 휨) */
function curve(a: LatLng, b: LatLng): LatLng[] {
  const [y1, x1] = a;
  const [y2, x2] = b;
  // 경도 1도는 위도 1도보다 짧으므로(위도 36° 근처 ≈0.81배) 그 비율로 수직 방향을 잡는다
  const k = Math.cos(((y1 + y2) / 2) * (Math.PI / 180));
  const dx = (x2 - x1) * k;
  const dy = y2 - y1;
  const bend = 0.18;
  const cx = (x1 + x2) / 2 + (dy * bend) / k;
  const cy = (y1 + y2) / 2 - dx * bend;
  const out: LatLng[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const u = 1 - t;
    out.push([u * u * y1 + 2 * u * t * cy + t * t * y2, u * u * x1 + 2 * u * t * cx + t * t * x2]);
  }
  return out;
}

/** 곡선 위 t 지점의 화면 방향(도) — 메르카토르는 각도를 지키므로 확대 단계와 상관없음 */
function angleAt(pts: LatLng[], i: number): number {
  const p = L.CRS.EPSG3857.latLngToPoint(L.latLng(pts[i - 1]), 10);
  const q = L.CRS.EPSG3857.latLngToPoint(L.latLng(pts[i + 1]), 10);
  return (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
}

const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

interface Drawn {
  key: string;
  rel: IssueRelation;
  from: Issue;
  to: Issue;
  pts: LatLng[];
  active: boolean;
}

export default function RelationLayer({
  issues,
  relations,
  selectedId,
  showAll,
  onSelect,
  bottomInset = 0,
  rightInset = 0,
}: {
  issues: Issue[];
  relations: IssueRelation[];
  selectedId: string | null;
  showAll: boolean;
  onSelect: (id: string) => void;
  /** 휴대폰 서랍에 가려진 아래 높이(px) */
  bottomInset?: number;
  /** 오른쪽 관제 피드 자리(px) */
  rightInset?: number;
}) {
  const map = useMap();
  const drawn = useMemo<Drawn[]>(() => {
    const byId = new Map(issues.map((i) => [i.id, i]));
    const seen = new Set<string>();
    const out: Drawn[] = [];
    for (const rel of relations) {
      const key = `${rel.from}>${rel.to}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const from = byId.get(rel.from);
      const to = byId.get(rel.to);
      // 필터로 한쪽이 지도에서 빠졌으면 선도 그리지 않음
      if (!from?.location || !to?.location) continue;
      const picked = selectedId === rel.from || selectedId === rel.to;
      if (!picked && !showAll) continue;
      // 연쇄 보기 중엔 전부 밝게. 그중 이슈를 고르면 고른 것과 이어진 선만 밝게
      const active = picked || (showAll && !selectedId);
      out.push({ key, rel, from, to, pts: curve([from.location.lat, from.location.lng], [to.location.lat, to.location.lng]), active });
    }
    // 밝은 선이 위에 오도록 흐린 선 먼저
    return out.sort((a, b) => Number(a.active) - Number(b.active));
  }, [issues, relations, selectedId, showAll]);

  // 이슈를 골랐는데 연결된 끝이 화면에서 너무 가깝거나(전국 화면에선 선이 점처럼 짧음) 화면 밖이면,
  // 원인·영향이 다 보이게 확대한다. 고른 핀으로 옮기는 움직임(PanToSelected)보다 조금 뒤에.
  const activeKey = drawn.filter((d) => d.active).map((d) => d.key).join(",");
  useEffect(() => {
    const act = drawn.filter((d) => d.active);
    if (act.length === 0) return;
    const pts = act.flatMap((d) => [d.from.location!, d.to.location!]).map((l) => L.latLng(l.lat, l.lng));
    const b = L.latLngBounds(pts);
    const t = setTimeout(() => {
      const nw = map.latLngToContainerPoint(b.getNorthWest());
      const se = map.latLngToContainerPoint(b.getSouthEast());
      const span = Math.max(se.x - nw.x, se.y - nw.y);
      const view = map.getBounds();
      if (span >= 110 && view.contains(b)) return;
      map.flyToBounds(b, { paddingTopLeft: [80, 90], paddingBottomRight: [80 + rightInset, 90 + bottomInset], maxZoom: 11, duration: 1.1 });
    }, 80);
    return () => clearTimeout(t);
    // 고른 이슈가 바뀔 때만 (필터·새로고침으로 다시 그려질 때는 움직이지 않음)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey, map]);

  // 연쇄 보기를 켜는 순간: 모든 연쇄가 한 화면에 보이게. 끄면 켜기 전 화면으로 돌아감
  // (2026-12-20 "확 확대되면서 UI가 이상해졌어": 연쇄가 가까이 모여 있으면 시·군 단위까지 급하게 파고들었음 →
  //  광역 단위(9)까지만, 지금 화면에 이미 다 보이면 움직이지 않음)
  const before = useRef<{ c: L.LatLng; z: number } | null>(null);
  useEffect(() => {
    if (!showAll) {
      const prev = before.current;
      before.current = null;
      if (prev) map.flyTo(prev.c, prev.z, { duration: 0.8 });
      return;
    }
    if (drawn.length === 0) return;
    const b = L.latLngBounds(drawn.flatMap((d) => [d.from.location!, d.to.location!]).map((l) => L.latLng(l.lat, l.lng)));
    if (map.getBounds().pad(-0.08).contains(b)) return;
    before.current = { c: map.getCenter(), z: map.getZoom() };
    const t = setTimeout(() => map.flyToBounds(b, { paddingTopLeft: [90, 100], paddingBottomRight: [90 + rightInset, 100 + bottomInset], maxZoom: 9, duration: 0.9 }), 60);
    return () => clearTimeout(t);
    // 켤 때만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showAll, map]);

  if (drawn.length === 0) return null;
  // 이름표는 너무 많으면 고른 것만 (지도가 글자로 덮임)
  const labelAll = drawn.length <= 8;
  return (
    <>
      {drawn.map((d) => (
        <ChainLine key={d.key + (d.active ? ":on" : "")} d={d} selectedId={selectedId} onSelect={onSelect} showLabel={d.active && (labelAll || !!selectedId)} />
      ))}
    </>
  );
}

function ChainLine({ d, selectedId, onSelect, showLabel }: { d: Drawn; selectedId: string | null; onSelect: (id: string) => void; showLabel: boolean }) {
  const mid = Math.round(N * 0.5);
  const tip = Math.round(N * 0.72);
  const arrow = useMemo(
    () =>
      L.divIcon({
        className: "kir-icon",
        iconSize: [0, 0],
        html: `<span class="kir-chain-arrow" data-active="${d.active}" style="transform:rotate(${angleAt(d.pts, tip).toFixed(1)}deg)"></span>`,
      }),
    [d, tip],
  );
  const label = useMemo(
    () =>
      showLabel
        ? L.divIcon({
            className: "kir-icon",
            iconSize: [0, 0],
            html: `<span class="kir-chain-label">${esc(d.rel.label)}</span>`,
          })
        : null,
    [d, showLabel],
  );
  // 고른 이슈의 반대쪽 끝: 전국 화면에선 핀이 안 보이므로 눌러서 이동할 수 있는 고리를 그린다
  const ends = d.active ? [d.from, d.to].filter((i) => i.id !== selectedId) : [d.from, d.to];
  return (
    <>
      {/* 넓은 투명 선: 가는 점선도 누르기 쉽게 → 누르면 영향(결과) 이슈로 */}
      <Polyline positions={d.pts} className="kir-chain-hit" pathOptions={{ color: CHAIN, weight: 14, opacity: 0 }} bubblingMouseEvents={false} eventHandlers={{ click: () => onSelect(d.active && selectedId === d.to.id ? d.from.id : d.to.id) }} />
      {/* 어두운 테두리: 밝은 지도·위성 사진 위에서도 노란 선이 묻히지 않게 */}
      <Polyline positions={d.pts} interactive={false} pathOptions={{ color: "#0b1220", weight: d.active ? 8 : 5, opacity: d.active ? 0.7 : 0.45, lineCap: "round" }} />
      <Polyline
        positions={d.pts}
        interactive={false}
        // react-leaflet 은 pathOptions 를 만든 뒤 setStyle 로 입혀서 className 이 안 붙음 → 따로 넘김
        className={d.active ? "kir-chain kir-chain-on" : "kir-chain"}
        pathOptions={{
          color: CHAIN,
          weight: d.active ? 4 : 2.4,
          opacity: d.active ? 1 : 0.6,
          dashArray: d.active ? "10 7" : "5 6",
          lineCap: "round",
        }}
      />
      <Marker position={d.pts[tip]} icon={arrow} interactive={false} keyboard={false} zIndexOffset={d.active ? 900 : 0} />
      {label && <Marker position={d.pts[mid]} icon={label} interactive={false} keyboard={false} zIndexOffset={950} />}
      {ends.map((i) => (
        <CircleMarker
          key={i.id}
          center={[i.location!.lat, i.location!.lng]}
          radius={d.active ? 8 : 5}
          className={d.active ? "kir-chain-end" : undefined}
          pathOptions={{ color: CHAIN, weight: d.active ? 3 : 1.5, fillColor: markOf(i).color, fillOpacity: 0.95, opacity: d.active ? 1 : 0.7 }}
          bubblingMouseEvents={false}
          eventHandlers={{ click: () => onSelect(i.id) }}
        />
      ))}
    </>
  );
}
