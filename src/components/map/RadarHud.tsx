"use client";

/**
 * 지도 오른쪽 위 관제 피드 (PC 전용, Leaflet 지도 안에 띄움).
 * - 요약: 진행 중 이슈 수 · 긴급(8.5점 이상) 수
 * - TOP 5: 진행 중 이슈를 점수순으로. 누르면 지도가 그 핀으로 부드럽게 확대해 날아가고(onFly) 상세가 열린다(onSelect).
 * 지도 위에 떠 있으므로 누르기·휠이 지도로 새지 않게 막는다.
 */

import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { CATEGORIES, markOf } from "@/lib/categories";
import { HOT_THRESHOLD, type Issue } from "@/lib/types";

const active = (i: Issue) => !i.resolved && !i.preventive && !i.test;

export default function RadarHud({ issues, selectedId, onPick }: { issues: Issue[]; selectedId: string | null; onPick: (i: Issue) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (!ref.current) return;
    L.DomEvent.disableClickPropagation(ref.current);
    L.DomEvent.disableScrollPropagation(ref.current);
  }, []);

  const { total, hot, top } = useMemo(() => {
    const live = issues.filter(active);
    return {
      total: live.length,
      hot: live.filter((i) => i.score >= HOT_THRESHOLD).length,
      top: live
        .filter((i) => i.location)
        .sort((a, b) => b.score - a.score || b.publishedAt.localeCompare(a.publishedAt))
        .slice(0, 5),
    };
  }, [issues]);

  return (
    <div ref={ref} className="kir-hud absolute right-3 top-[3.6rem] z-[500] hidden w-[300px] md:block" aria-label="실시간 관제 피드">
      <div className="flex items-center gap-2 px-3.5 pb-2 pt-3">
        <span className="relative flex h-2 w-2">
          <span className="absolute inset-0 animate-ping rounded-full bg-[#38bdf8]/70" />
          <span className="relative h-2 w-2 rounded-full bg-[#38bdf8]" />
        </span>
        <span className="text-[11px] font-bold tracking-[0.18em] text-[#9fd8ff]">LIVE FEED</span>
        <button
          onClick={() => setOpen((v) => !v)}
          className="ml-auto rounded-md px-1.5 py-0.5 text-[11.5px] font-semibold text-white/55 transition hover:bg-white/10 hover:text-white"
          aria-expanded={open}
        >
          {open ? "접기" : "펼치기"}
        </button>
      </div>
      <div className="mx-3.5 grid grid-cols-2 gap-2 pb-3">
        <div className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2">
          <div className="text-[11px] font-medium text-white/55">진행 중 이슈</div>
          <div className="mt-0.5 text-[20px] font-extrabold tabular-nums text-white">
            {total}
            <span className="ml-0.5 text-[12px] font-semibold text-white/50">건</span>
          </div>
        </div>
        <div className={`rounded-lg border px-3 py-2 ${hot ? "border-[#ff7a3d]/50 bg-[#ff7a3d]/15" : "border-white/10 bg-white/[0.04]"}`}>
          <div className="text-[11px] font-medium text-white/55">긴급 8.5+</div>
          <div className={`mt-0.5 text-[20px] font-extrabold tabular-nums ${hot ? "text-[#ff9a6b]" : "text-white"}`}>
            {hot}
            <span className="ml-0.5 text-[12px] font-semibold text-white/50">건</span>
          </div>
        </div>
      </div>
      {open && (
        <div className="border-t border-white/10 pb-1.5">
          <div className="px-3.5 pb-1 pt-2.5 text-[11px] font-bold tracking-[0.12em] text-white/45">주요 이슈 TOP 5</div>
          {top.length === 0 ? (
            <div className="px-3.5 pb-3 pt-1 text-[12.5px] text-white/50">지금 진행 중인 이슈가 없어요.</div>
          ) : (
            <ol>
              {top.map((i, k) => {
                const mark = markOf(i);
                const hotOne = i.score >= HOT_THRESHOLD;
                return (
                  <li key={i.id}>
                    <button
                      onClick={() => onPick(i)}
                      className={`group flex w-full items-start gap-2.5 px-3.5 py-2 text-left transition hover:bg-white/[0.07] ${selectedId === i.id ? "bg-white/[0.09]" : ""}`}
                    >
                      <span className="mt-0.5 w-3 shrink-0 text-[11px] font-bold tabular-nums text-white/35">{k + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded px-1.5 py-[1px] text-[10.5px] font-bold" style={{ color: mark.color, background: `${mark.color}26`, boxShadow: `inset 0 0 0 1px ${mark.color}55` }}>
                            {CATEGORIES[i.category].short}
                          </span>
                          <span className="truncate text-[11.5px] text-white/50">{i.regionLabel}</span>
                        </span>
                        <span className="mt-0.5 block truncate text-[13px] font-semibold text-white/90 group-hover:text-white">{i.title}</span>
                      </span>
                      <span
                        className={`mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[12px] font-extrabold tabular-nums ${hotOne ? "bg-[#ff7a3d] text-white" : "bg-white/10 text-[#9fd8ff]"}`}
                      >
                        {i.score.toFixed(1)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
