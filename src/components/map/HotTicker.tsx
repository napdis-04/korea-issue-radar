"use client";

// 지도 위 "긴급 속보" 띠 (2026-12-03 사용자 요청: 뉴스 속보처럼 흘러가는 헤드라인, 단 8.5점 이상 핫 이슈만).
// 아무 뉴스가 아니라 공식 기관 자료로 만든 이슈 중 HOT(8.5+)만 최신순으로. 누르면 지도에서 그 이슈를 고른다.
// 띠처럼 늘 왼쪽 → 오른쪽으로 흐른다 (2026-12-03 사용자 요청). 글이 짧으면 띠를 채울 만큼 되풀이해 붙인다.
// 마우스를 올리면 멈춤, 움직임 줄이기 설정이면 멈춘 채 옆으로 밀기. 0건이면 RadarApp 이 띠를 숨긴다.

import { useLayoutEffect, useRef, useState } from "react";
import { CATEGORIES } from "@/lib/categories";
import { formatTime } from "@/lib/format";
import type { Issue } from "@/lib/types";

interface Props {
  /** 이미 8.5점 이상만 골라 최신순으로 정렬된 이슈 */
  issues: Issue[];
  /** 오늘 자료를 보고 있는지 (문구만 다름) */
  today: boolean;
  onSelect: (id: string) => void;
}

/** 글자 1px 이 지나가는 데 걸리는 시간 — 속도를 글 길이와 상관없이 일정하게 */
const MS_PER_PX = 22;

export default function HotTicker({ issues, today, onSelect }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  // reps: 한 바퀴(띠 폭 이상)를 채우는 데 필요한 글 벌 수. 화면에는 그 두 배를 붙여 반만큼 흘리면 끊김 없이 이어진다
  const [flow, setFlow] = useState<{ reps: number; ms: number }>({ reps: 1, ms: 20_000 });

  useLayoutEffect(() => {
    const box = boxRef.current;
    const row = rowRef.current;
    if (!box || !row) return;
    const measure = () => {
      const w = Math.max(1, row.scrollWidth);
      const reps = Math.max(1, Math.ceil(box.clientWidth / w));
      setFlow({ reps, ms: Math.max(12_000, reps * w * MS_PER_PX) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => ro.disconnect();
  }, [issues]);

  const items = (copy: number) =>
    issues.map((i) => (
      <button
        key={`${copy}-${i.id}`}
        onClick={() => onSelect(i.id)}
        tabIndex={copy === 0 ? 0 : -1}
        aria-hidden={copy === 0 ? undefined : true}
        className="group flex shrink-0 items-center gap-2 px-4 text-[13.5px] hover:bg-hot/[0.06]"
        title={`${i.title} · ${i.regionLabel} · ${formatTime(i.publishedAt)} · ${i.score.toFixed(1)}점 — 누르면 지도에서 보기`}
      >
        <span className="rounded-[2px] bg-hot px-1.5 py-px text-[12px] font-bold tabular-nums text-white">{i.score.toFixed(1)}</span>
        <span className="h-2 w-2 shrink-0 rounded-[1px]" style={{ background: CATEGORIES[i.category].color }} />
        <span className="font-semibold text-mute">{CATEGORIES[i.category].short}</span>
        <span className="font-bold text-ink group-hover:underline">{i.title}</span>
        <span className="text-ink-2">{i.regionLabel}</span>
        <span className="tabular-nums text-mute">{formatTime(i.publishedAt)}</span>
        <span className="pl-2 text-line" aria-hidden>
          ■
        </span>
      </button>
    ));

  return (
    <div className="flex h-9 shrink-0 items-stretch border-b border-line bg-panel" role="region" aria-label="긴급 속보 (8.5점 이상)">
      <div className={`flex shrink-0 items-center gap-1.5 px-3 text-[13px] font-extrabold tracking-wide text-white ${issues.length ? "bg-hot" : "bg-navy"}`}>
        {issues.length > 0 && <span className="live-dot inline-block h-1.5 w-1.5 rounded-full bg-white" />}
        긴급 속보
        <span className="hidden font-semibold text-white/75 sm:inline">8.5+</span>
        {issues.length > 0 && <span className="tabular-nums text-white/85">{issues.length}</span>}
      </div>
      <div ref={boxRef} className="kir-ticker relative min-w-0 flex-1 overflow-hidden">
        {issues.length === 0 ? (
          <div ref={rowRef} className="flex h-full items-center px-4 text-[13.5px] text-mute">
            {today ? "지금 8.5점 이상 긴급 이슈는 없어요 · 생기면 여기에 바로 흘러가요" : "이날은 8.5점 이상 긴급 이슈가 없었어요"}
          </div>
        ) : (
          <div
            key={issues.map((i) => i.id).join(",")}
            className="kir-ticker-flow flex h-full w-max items-center"
            style={{ animationDuration: `${flow.ms}ms` }}
          >
            <div ref={rowRef} className="flex items-center">
              {items(0)}
            </div>
            {/* 끊김 없이 이어지도록 같은 글을 (한 바퀴 × 2) 만큼 더 붙임 */}
            {Array.from({ length: flow.reps * 2 - 1 }, (_, k) => (
              <div key={k} className="flex items-center">
                {items(k + 1)}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
