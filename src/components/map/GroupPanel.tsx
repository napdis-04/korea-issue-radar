"use client";

/**
 * +N 대표 마커를 누르면 뜨는 "이 구역 이슈" 목록 (다크 글래스, 점수순). 고르면 기존 상세가 열린다.
 * 지도 왼쪽 위에 고정 (핀 위 팝업은 지도 끝에서 잘려서). 휴대폰은 바탕 버튼 아래 가로 가득.
 * 지도로 누르기·휠이 새지 않게 막는다.
 */

import L from "leaflet";
import { useEffect, useRef } from "react";
import { CATEGORIES, markOf } from "@/lib/categories";
import { isHot } from "@/lib/format";
import type { Spot } from "@/lib/spots";

export default function GroupPanel({
  spot,
  selectedId,
  compact,
  onPick,
  onClose,
}: {
  spot: Spot;
  selectedId: string | null;
  compact: boolean;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    L.DomEvent.disableClickPropagation(ref.current);
    L.DomEvent.disableScrollPropagation(ref.current);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={`이 구역 이슈 ${spot.members.length}건`}
      className={`kir-hud kir-group absolute z-[600] flex flex-col ${
        compact ? "left-3 right-3 top-[3.4rem] max-h-[calc(100%-6.5rem)]" : "left-[4.25rem] top-3 max-h-[calc(100%-6rem)] w-[320px]"
      }`}
    >
      <div className="kir-group-head">
        <span className="kir-group-dot" />
        이 구역 이슈 <b>{spot.members.length}</b>건
        <span className="kir-group-sub">점수순</span>
        <button onClick={onClose} className="kir-group-close" aria-label="목록 닫기">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      <div className="kir-group-list min-h-0 flex-1">
        {spot.members.map((i) => {
          const mark = markOf(i);
          return (
            <button key={i.id} type="button" onClick={() => onPick(i.id)} className={`kir-group-item${i.id === selectedId ? " is-selected" : ""}`}>
              <span className={`kir-group-score${isHot(i) ? " is-hot" : ""}`}>{i.score.toFixed(1)}</span>
              <span className="kir-group-body">
                <span className="kir-group-meta">
                  <span className="kir-group-cat" style={{ "--c": mark.color } as React.CSSProperties}>
                    {CATEGORIES[i.category].short}
                  </span>
                  {i.regionLabel}
                  {i.resolved ? " · 종료" : ""}
                </span>
                <span className="kir-group-title">{i.title}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
