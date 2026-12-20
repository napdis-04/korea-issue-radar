"use client";

/**
 * 지도 위 관제 피드 (Leaflet 지도 안에 띄움). PC: 오른쪽 위, 펼친 채로.
 * 휴대폰(compact): 왼쪽 위에 접힌 알약("LIVE 129 · 긴급 0") → 누르면 펼쳐지고, 이슈를 고르면 다시 접힘.
 * - 요약: 진행 중 이슈 수 · 긴급(8.5점 이상) 수
 * - TOP 5 (처음엔 접힘): 진행 중 이슈를 점수순으로. 누르면 지도가 그 핀으로 부드럽게 확대해 날아가고(onFly) 상세가 열린다(onSelect).
 * 지도 위에 떠 있으므로 누르기·휠이 지도로 새지 않게 막는다.
 */

import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { CATEGORIES, markOf } from "@/lib/categories";
import { HOT_THRESHOLD, type Issue } from "@/lib/types";
import { isSmallSpike, ratioText, type AnomalyResult } from "@/lib/anomaly";
import { CollectedLine, StampDot, useCollected, type CollectedInfo } from "./CollectedStamp";

const active = (i: Issue) => !i.resolved && !i.preventive && !i.test;

export default function RadarHud({
  issues,
  selectedId,
  onPick,
  compact = false,
  side = "left",
  anomaly = null,
  replaying = false,
  regionName,
  collected,
}: {
  /** 마지막 수집 (오늘 화면일 때만, 지난 날짜·하루 재생 중엔 없음) */
  collected?: CollectedInfo | null;
  issues: Issue[];
  selectedId: string | null;
  onPick: (i: Issue) => void;
  compact?: boolean;
  /** 접힌 알약·펼친 패널 자리: 휴대폰은 왼쪽 위, 좁은 PC 는 오른쪽 위(왼쪽 위엔 +/- 버튼) */
  side?: "left" | "right";
  /** 평소 대비 — 평소보다 많은 곳 한 줄 (2026-12-12) */
  anomaly?: AnomalyResult | null;
  /** 하루 재생 중: 받은 이슈가 이미 "그 시각에 진행 중"인 것들이라 해제 여부(지금 기준)로 거르지 않음 */
  replaying?: boolean;
  /** 지역을 골랐으면 그 이름 — 숫자가 그 지역 기준임을 보여 줌 */
  regionName?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // TOP 5 는 처음엔 접어 둔다 (2026-12-18 점검: 같은 이슈가 속보 띠·지도 이름표·TOP 5·목록에 네 번 나와 화면이 붐빔). "펼치기"로 볼 수 있음
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    L.DomEvent.disableClickPropagation(ref.current);
    L.DomEvent.disableScrollPropagation(ref.current);
  }, []);

  const { total, hot, top } = useMemo(() => {
    const live = replaying ? issues.filter((i) => !i.preventive && !i.test) : issues.filter(active);
    return {
      total: live.length,
      hot: live.filter((i) => i.score >= HOT_THRESHOLD).length,
      top: live
        .filter((i) => i.location)
        .sort((a, b) => b.score - a.score || b.publishedAt.localeCompare(a.publishedAt))
        .slice(0, 5),
    };
  }, [issues, replaying]);

  const pick = (i: Issue) => {
    if (compact) setOpen(false);
    onPick(i);
  };

  const stamp = useCollected(collected);
  if (compact && !open)
    return (
      <div ref={ref} className={`absolute z-[500] ${side === "right" ? "right-3 top-[3.6rem]" : "left-3 top-3"}`}>
        <button onClick={() => setOpen(true)} className="kir-hud flex items-center gap-2 rounded-[5px]! py-2 pl-3 pr-3.5" aria-expanded={false} aria-label="실시간 관제 피드 펼치기">
          <LiveDot />
          <span className="text-[length:calc(11px*var(--mfs,1))] font-bold tracking-[0.16em] text-[#9fd8ff]">LIVE</span>
          <span className="text-[length:calc(13px*var(--mfs,1))] font-extrabold tabular-nums text-white">{total}</span>
          <span className="h-3 w-px bg-white/20" />
          <span className={`text-[length:calc(12px*var(--mfs,1))] font-bold tabular-nums ${hot ? "text-[#ff9a6b]" : "text-white/60"}`}>긴급 {hot}</span>
          {/* 접힌 알약에도 마지막 수집 시각 (휴대폰에서 언제 기준 숫자인지) */}
          {stamp?.time && (
            <>
              <span className="h-3 w-px bg-white/20" />
              <StampDot state={stamp.state} />
              <span className={`text-[length:calc(12px*var(--mfs,1))] font-semibold tabular-nums ${stamp.state === "ok" ? "text-white/75" : stamp.state === "stale" ? "text-[#fcd34d]" : "text-[#fca5a5]"}`}>{stamp.time}</span>
            </>
          )}
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className="text-white/55"><path d="m6 9 6 6 6-6" /></svg>
        </button>
      </div>
    );

  return (
    <div
      ref={ref}
      className={`kir-hud absolute z-[500] ${compact && side === "right" ? "right-3 top-[3.6rem] max-h-[calc(100%-5.5rem)] w-[min(calc(300px*var(--mfs,1)),calc(100%-1.5rem))] overflow-y-auto" : compact ? "left-3 top-[5.6rem] max-h-[calc(100%-8.7rem)] w-[min(calc(320px*var(--mfs,1)),calc(100%-1.5rem))] overflow-y-auto" : "right-3 top-[3.6rem] w-[calc(300px*var(--mfs,1))]"}`}
      aria-label="실시간 관제 피드"
    >
      <div className="flex items-center gap-2 px-3.5 pb-2 pt-3">
        <LiveDot />
        <span className="text-[length:calc(11px*var(--mfs,1))] font-bold tracking-[0.18em] text-[#9fd8ff]">LIVE FEED</span>
        <span className="min-w-0 truncate text-[length:calc(11.5px*var(--mfs,1))] font-semibold text-white/70">{regionName ?? "전국"}</span>
        <button
          onClick={() => setOpen((v) => !v)}
          className="ml-auto rounded-md px-1.5 py-0.5 text-[length:calc(11.5px*var(--mfs,1))] font-semibold text-white/55 transition hover:bg-white/10 hover:text-white"
          aria-expanded={open}
        >
          {open ? "접기" : "펼치기"}
        </button>
      </div>
      <div className="mx-3.5 grid grid-cols-2 gap-2 pb-3">
        <div className="rounded-[3px] border border-white/10 bg-white/[0.04] px-3 py-2">
          <div className="text-[length:calc(11px*var(--mfs,1))] font-medium text-white/55">진행 중 이슈</div>
          <div className="mt-0.5 text-[length:calc(20px*var(--mfs,1))] font-extrabold tabular-nums text-white">
            {total}
            <span className="ml-0.5 text-[length:calc(12px*var(--mfs,1))] font-semibold text-white/50">건</span>
          </div>
        </div>
        <div className={`rounded-[3px] border px-3 py-2 ${hot ? "border-[#ff7a3d]/50 bg-[#ff7a3d]/15" : "border-white/10 bg-white/[0.04]"}`}>
          <div className="text-[length:calc(11px*var(--mfs,1))] font-medium text-white/55">긴급 8.5+</div>
          <div className={`mt-0.5 text-[length:calc(20px*var(--mfs,1))] font-extrabold tabular-nums ${hot ? "text-[#ff9a6b]" : "text-white"}`}>
            {hot}
            <span className="ml-0.5 text-[length:calc(12px*var(--mfs,1))] font-semibold text-white/50">건</span>
          </div>
        </div>
      </div>
      <CollectedLine info={collected} />
      {anomaly && anomaly.spikes.length > 0 && (
        <div className="mx-3.5 mb-3 flex items-start gap-2 rounded-[3px] border border-[#fbbf24]/35 bg-[#fbbf24]/10 px-2.5 py-1.5" title={`지난 ${anomaly.windowDays}일 같은 시각까지 평균과 비교 · 자세한 건 재난 통계`}>
          <span className="mt-px shrink-0 text-[length:calc(10.5px*var(--mfs,1))] font-bold tracking-[0.08em] text-[#fbbf24]">평소보다↑</span>
          <span className="min-w-0 text-[length:calc(12px*var(--mfs,1))] font-semibold leading-snug text-white/85">
            {anomaly.spikes.slice(0, 2).map((x, k) => (
              <span key={k} className="block truncate">
                {x.s} {CATEGORIES[x.c].short} <b className="tabular-nums text-[#fde68a]">{x.avg < 0.3 && !isSmallSpike(x) ? `${x.today}건 (평소 거의 없음)` : ratioText(x)}</b>
              </span>
            ))}
          </span>
        </div>
      )}
      {open && (
        <div className="border-t border-white/10 pb-1.5">
          <div className="px-3.5 pb-1 pt-2.5 text-[length:calc(11px*var(--mfs,1))] font-bold tracking-[0.12em] text-white/45">주요 이슈 TOP 5</div>
          {top.length === 0 ? (
            <div className="px-3.5 pb-3 pt-1 text-[length:calc(12.5px*var(--mfs,1))] text-white/50">지금 진행 중인 이슈가 없어요.</div>
          ) : (
            <ol>
              {top.map((i, k) => {
                const mark = markOf(i);
                const hotOne = i.score >= HOT_THRESHOLD;
                return (
                  <li key={i.id}>
                    <button
                      onClick={() => pick(i)}
                      className={`group flex w-full items-start gap-2.5 px-3.5 py-2 text-left transition hover:bg-white/[0.07] ${selectedId === i.id ? "bg-white/[0.09]" : ""}`}
                    >
                      <span className="mt-0.5 w-3 shrink-0 text-[length:calc(11px*var(--mfs,1))] font-bold tabular-nums text-white/35">{k + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[2px] px-1.5 py-[1px] text-[length:calc(10.5px*var(--mfs,1))] font-bold" style={{ color: mark.color, background: `${mark.color}26`, boxShadow: `inset 0 0 0 1px ${mark.color}55` }}>
                            {CATEGORIES[i.category].short}
                          </span>
                          <span className="truncate text-[length:calc(11.5px*var(--mfs,1))] text-white/50">{i.regionLabel}</span>
                        </span>
                        <span className="mt-0.5 block truncate text-[length:calc(13px*var(--mfs,1))] font-semibold text-white/90 group-hover:text-white">{i.title}</span>
                      </span>
                      <span
                        className={`mt-0.5 shrink-0 whitespace-nowrap rounded-[2px] px-1.5 py-0.5 text-[length:calc(12px*var(--mfs,1))] font-extrabold tabular-nums ${hotOne ? "bg-[#ff7a3d] text-white" : "bg-white/10 text-[#9fd8ff]"}`}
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

function LiveDot() {
  return (
    <span className="relative flex h-2 w-2">
      <span className="absolute inset-0 animate-ping rounded-full bg-[#38bdf8]/70" />
      <span className="relative h-2 w-2 rounded-full bg-[#38bdf8]" />
    </span>
  );
}
