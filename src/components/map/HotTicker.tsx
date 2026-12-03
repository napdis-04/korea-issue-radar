"use client";

// 지도 위 "속보" 띠 (2026-12-03 사용자 요청: 뉴스 속보처럼 흘러가는 헤드라인).
// 아무 뉴스가 아니라 공식 기관 자료로 만든 그날 이슈 중 5.5점 이상을 최신순으로 차례로 (처음엔 8.5+ 만이었다가 허전하다고 해서 넓힘).
// 8.5점 이상은 붉은 점수, 나머지는 분류 색 점수. 누르면 지도에서 그 이슈를 고른다.
// 왼쪽 밖에서 들어와 오른쪽 끝으로 다 빠져나가면 다시 왼쪽에서 나오기를 되풀이 (2026-12-03 사용자 요청: 계속 붙여 흘리지 말고 한 번씩).
// 마우스를 올리면 멈춤, 움직임 줄이기 설정이면 멈춘 채 옆으로 밀기. 0건이면 RadarApp 이 띠를 숨긴다.

import { useLayoutEffect, useRef, useState } from "react";
import { CATEGORIES } from "@/lib/categories";
import { formatTime } from "@/lib/format";
import { HOT_THRESHOLD, type Issue } from "@/lib/types";

interface Props {
  /** 이미 골라(5.5점 이상) 최신순으로 정렬된 이슈 */
  issues: Issue[];
  /** 오늘 자료를 보고 있는지 (문구만 다름) */
  today: boolean;
  onSelect: (id: string) => void;
}

/** 글자 1px 이 지나가는 데 걸리는 시간 — 속도를 글 길이와 상관없이 일정하게 */
const MS_PER_PX = 10; // 22 는 너무 느리다고 해서 2배 넘게 빠르게 (2026-12-03, 초당 약 100px)

export default function HotTicker({ issues, today, onSelect }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  // 글 한 벌의 폭(tw)과 띠 폭(bw): 글이 -tw(왼쪽 밖) → bw(오른쪽 밖)까지 가는 데 (tw + bw) × 속도
  const [flow, setFlow] = useState({ tw: 0, bw: 0, ms: 20_000 });

  useLayoutEffect(() => {
    const box = boxRef.current;
    const row = rowRef.current;
    if (!box || !row) return;
    const measure = () => {
      const tw = Math.max(1, row.scrollWidth);
      const bw = box.clientWidth;
      setFlow({ tw, bw, ms: Math.max(5_000, (tw + bw) * MS_PER_PX) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    ro.observe(row);
    return () => ro.disconnect();
  }, [issues]);

  const items = () =>
    issues.map((i) => (
      <button
        key={i.id}
        onClick={() => onSelect(i.id)}
        className="group flex shrink-0 items-center gap-2 px-4 text-[13.5px] hover:bg-hot/[0.06]"
        title={`${i.title} · ${i.regionLabel} · ${formatTime(i.publishedAt)} · ${i.score.toFixed(1)}점 — 누르면 지도에서 보기`}
      >
        <span
          className="rounded-[2px] px-1.5 py-px text-[12px] font-bold tabular-nums text-white"
          style={{ background: i.score >= HOT_THRESHOLD ? "var(--color-hot)" : CATEGORIES[i.category].color }}
        >
          {i.score.toFixed(1)}
        </span>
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
    <div className="flex h-9 shrink-0 items-stretch border-b border-line bg-panel" role="region" aria-label="속보 (5.5점 이상)">
      {/* 8.5점 이상(긴급)이 하나라도 있으면 붉은 칸, 없으면 남색 칸 */}
      <div className={`flex shrink-0 items-center gap-1.5 px-3 text-[13px] font-extrabold tracking-wide text-white ${issues.some((i) => i.score >= HOT_THRESHOLD) ? "bg-hot" : "bg-navy"}`}>
        <span className="live-dot inline-block h-1.5 w-1.5 rounded-full bg-white" />
        속보
        <span className="hidden font-semibold text-white/75 sm:inline">5.5+</span>
        {issues.length > 0 && <span className="tabular-nums text-white/85">{issues.length}</span>}
      </div>
      <div ref={boxRef} className="kir-ticker relative min-w-0 flex-1 overflow-hidden">
        {issues.length === 0 ? (
          <div ref={rowRef} className="flex h-full items-center px-4 text-[13.5px] text-mute">
            {today ? "지금 5.5점 이상 이슈는 없어요" : "이날은 5.5점 이상 이슈가 없었어요"}
          </div>
        ) : (
          <div
            key={issues.map((i) => i.id).join(",")}
            ref={rowRef}
            className="kir-ticker-flow absolute inset-y-0 left-0 flex w-max items-center"
            style={{ animationDuration: `${flow.ms}ms`, "--tw": `${flow.tw}px`, "--bw": `${flow.bw}px` } as React.CSSProperties}
          >
            {items()}
          </div>
        )}
      </div>
    </div>
  );
}
