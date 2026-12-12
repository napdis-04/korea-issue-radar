"use client";

/**
 * 지도 위 주요 이슈 이름표 (관제 HUD 콜아웃). 전국·시도 화면(확대 9 미만, 지역 안 고름)에서만.
 * - 진행 중 이슈 점수 상위 6개(휴대폰 4개, 4.5점 미만 제외)를 위치 점 + 지시선 + 다크 글래스 이름표 "[점수] 지역 · 종류"로.
 * - 서쪽 점은 서해 쪽(왼쪽), 동쪽 점은 동해 쪽(오른쪽)으로 지시선을 뽑고, 겹치면 위아래로 비켜 둔다(lib/callouts.ts).
 * - 긴급(8.5+)은 붉은 이름표 + 점에서 붉은 파동.
 * - 누르면 기존 상세(onSelect). 확대가 끝나거나 지도를 옮기거나 크기가 바뀔 때 자리를 다시 계산.
 */

import L from "leaflet";
import { useEffect, useMemo, useState } from "react";
import { Marker, useMap, useMapEvents } from "react-leaflet";
import { calloutText, isHotIssue, pickCallouts, placeCallouts, type Placed } from "@/lib/callouts";
import { markOf } from "@/lib/categories";
import type { SelectedRegion } from "@/lib/regionSelect";
import type { Issue } from "@/lib/types";
import { pinZoom } from "./SpotLayer";

const H = 26;
/**
 * 이름표 폭을 글자에 딱 맞게 (2026-12-03 사용자 요청 "글씨에 칸 딱 맞게").
 * 실제 글꼴로 글자 폭을 재고(canvas), globals.css .kir-callout-card 의 여백을 더한다:
 * 테두리 1+1 · 왼쪽 여백 4 · 점수 칸 30×배율 · 사이 7 · 오른쪽 여백 10. s = 글자 크기 배율 (지도 글자 크기 설정)
 */
let ctx: CanvasRenderingContext2D | null = null;
function labelWidth(text: string, s = 1): number {
  ctx ??= document.createElement("canvas").getContext("2d");
  if (!ctx) return Math.round((46 + [...text].reduce((w, ch) => w + (/[가-힣]/.test(ch) ? 12.2 : 6.6), 0)) * s);
  ctx.font = `700 ${12.5 * s}px ${getComputedStyle(document.body).fontFamily}`;
  return Math.ceil(ctx.measureText(text).width + 1 + 4 + 30 * s + 7 + 10 + 1 + 1);
}

const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");

function html(p: Placed, text: string, selected: boolean): string {
  const hot = isHotIssue(p.issue);
  const color = hot ? "#ff4d3d" : markOf(p.issue).color;
  // 지시선: 점(0,0) → 이름표 가까운 쪽 가운데
  // 옆 자리: 상자 가까운 변 가운데로 꺾인 선. 위·아래 자리(휴대폰): 점 바로 위·아래 상자 변으로 곧은 선
  const ex = p.vertical ? Math.min(Math.max(0, p.dx + 12), p.dx + p.w - 12) : p.right ? p.dx : p.dx + p.w;
  const ey = p.vertical ? (p.dy > 0 ? p.dy : p.dy + p.h) : p.dy + p.h / 2;
  const elbow = p.vertical ? ex : p.right ? ex - 10 : ex + 10;
  return `<div class="kir-callout" data-hot="${hot}" data-selected="${selected}" style="--c:${color}">
    <svg class="kir-callout-line" width="1" height="1"><path d="M0 0 L${elbow} ${ey} L${ex} ${ey}"/></svg>
    <span class="kir-callout-pulse"></span><span class="kir-callout-dot"></span>
    <span class="kir-callout-card" style="left:${p.dx}px;top:${p.dy}px;width:${p.w}px;height:${p.h}px" title="${esc(p.issue.title)}">
      <span class="kir-callout-score">${p.issue.score.toFixed(1)}</span><span class="kir-callout-text">${esc(text)}</span>
    </span>
  </div>`;
}

function CalloutMarker({ p, text, selected, onSelect }: { p: Placed; text: string; selected: boolean; onSelect: (id: string) => void }) {
  const icon = useMemo(() => L.divIcon({ className: "kir-icon", html: html(p, text, selected), iconSize: [0, 0] }), [p, text, selected]);
  return (
    <Marker
      position={[p.issue.location!.lat, p.issue.location!.lng]}
      icon={icon}
      keyboard={false}
      // 긴급 이름표는 다른 이름표의 점이 글자를 가리지 않게 맨 위 (Leaflet 은 화면 y 를 더하므로 넉넉히)
      zIndexOffset={(isHotIssue(p.issue) ? 6000 : 2000) + Math.round(p.issue.score * 10)}
      eventHandlers={{ click: () => onSelect(p.issue.id) }}
    />
  );
}

export default function CalloutLayer({
  issues,
  selectedId,
  onSelect,
  phone,
  rightInset,
  region,
  fontScale = 1,
}: {
  issues: Issue[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  phone: boolean;
  /** 오른쪽을 가리는 패널 폭(px, PC 관제 피드) */
  rightInset: number;
  /** 지역을 고르면 이름표 대신 그 지역 핀(SpotLayer) */
  region: SelectedRegion | null;
  /** 이름표 글자 배율 — 상자 크기도 같이 키워 겹침 계산이 맞게 */
  fontScale?: number;
}) {
  const map = useMap();
  // 자리는 화면 좌표로 계산하므로 확대·이동·크기 변경이 끝날 때마다 다시
  const [tick, setTick] = useState(0);
  useMapEvents({ moveend: () => setTick((t) => t + 1), resize: () => setTick((t) => t + 1), zoomlevelschange: () => setTick((t) => t + 1) });
  useEffect(() => {
    map.whenReady(() => setTick((t) => t + 1));
    // 웹 글꼴(Pretendard)이 늦게 오면 글자 폭이 달라지므로 다 받은 뒤 한 번 더 잼
    void document.fonts?.ready.then(() => setTick((t) => t + 1));
  }, [map]);

  const top = useMemo(() => pickCallouts(issues, phone ? 4 : 6), [issues, phone]);
  const placed = useMemo(() => {
    void tick;
    if (region || map.getZoom() >= pinZoom(map)) return [];
    const size = map.getSize();
    const items = top.map((issue) => {
      const pt = map.latLngToContainerPoint([issue.location!.lat, issue.location!.lng]);
      return { issue, x: pt.x, y: pt.y, text: calloutText(issue), alt: calloutText(issue, true) };
    });
    const split = map.latLngToContainerPoint([36.3, 127.7]).x;
    return placeCallouts(items, {
      width: size.x,
      height: size.y,
      // 위: 글자 크기·바탕 버튼(휴대폰은 두 줄)·휴대폰 피드 알약, 아래: 범례, 오른쪽: PC 관제 피드
      inset: { top: phone ? 92 : 12, right: 10 + rightInset, bottom: phone ? 44 : 96, left: phone ? 8 : 56 },
      splitX: split,
      width0: (t) => labelWidth(t, fontScale),
      h: Math.round(H * fontScale),
      loose: phone,
    }).map((p) => ({ p, text: p.text }));
  }, [top, tick, map, phone, rightInset, region, fontScale]);

  return placed.map(({ p, text }) => <CalloutMarker key={p.issue.id} p={p} text={text} selected={p.issue.id === selectedId} onSelect={onSelect} />);
}
