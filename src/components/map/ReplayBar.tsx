"use client";

/**
 * 하루 재생 막대 (지도 아래). ▶/❚❚ · 시간 막대(끌어서 이동) · 지금 시각·이슈 수 · 속도 · 닫기.
 * 1배 = 1초에 30분 (하루 48초). 움직임 줄이기 설정이면 처음에 멈춘 채로 열림.
 */

import { hhmm } from "@/lib/replay";

export const SPEEDS = [1, 2, 4] as const;

export default function ReplayBar({
  t,
  end,
  playing,
  speed,
  count,
  onPlay,
  onSeek,
  onSpeed,
  onClose,
}: {
  t: number;
  /** 막대 끝 (지난 날 1440, 오늘은 지금 시각) */
  end: number;
  playing: boolean;
  speed: number;
  count: number;
  onPlay: (v: boolean) => void;
  onSeek: (t: number) => void;
  onSpeed: (s: number) => void;
  onClose: () => void;
}) {
  const pct = (Math.min(t, end) / 1440) * 100;
  return (
    <div className="kir-hud absolute inset-x-2 bottom-2 z-[1000] flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[5px]! px-3 py-2 md:inset-x-3 md:bottom-3 md:flex-nowrap" role="group" aria-label="하루 재생">
      <button
        onClick={() => onPlay(!playing)}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] bg-[#38bdf8] text-[#06121f] hover:bg-[#7dd3fc]"
        aria-label={playing ? "일시 정지" : "재생"}
      >
        {playing ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /></svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l12.5-7.5z" /></svg>
        )}
      </button>
      <div className="order-last flex min-w-0 basis-full items-center gap-2 md:order-none md:basis-auto md:flex-1">
        <span className="shrink-0 text-[11.5px] font-semibold tabular-nums text-white/45">00시</span>
        <div className="relative h-6 min-w-0 flex-1">
          {/* 오늘은 지금 이후가 비어 있음 */}
          <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/10" />
          <div className="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/20" style={{ width: `${(end / 1440) * 100}%` }} />
          <div className="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-[#38bdf8]" style={{ width: `${pct}%` }} />
          <input
            type="range"
            min={0}
            max={end}
            step={5}
            value={Math.min(t, end)}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="kir-replay-range absolute inset-y-0 left-0 m-0"
            style={{ width: `${(end / 1440) * 100}%` }}
            aria-label="재생 시각"
            aria-valuetext={hhmm(t)}
          />
        </div>
        <span className="shrink-0 text-[11.5px] font-semibold tabular-nums text-white/45">24시</span>
      </div>
      <div className="flex shrink-0 items-baseline gap-1.5">
        <span className="text-[18px] font-extrabold tabular-nums text-white">{hhmm(Math.min(t, end))}</span>
        <span className="text-[12.5px] font-semibold tabular-nums text-white/60">· {count}건</span>
      </div>
      <div className="ml-auto flex shrink-0 overflow-hidden rounded-[4px] border border-white/15 md:ml-0" role="group" aria-label="재생 속도">
        {SPEEDS.map((s) => (
          <button
            key={s}
            onClick={() => onSpeed(s)}
            aria-pressed={speed === s}
            className={`px-2 py-1 text-[12px] font-bold tabular-nums ${speed === s ? "bg-white/90 text-[#06121f]" : "text-white/60 hover:bg-white/10"}`}
          >
            {s}x
          </button>
        ))}
      </div>
      <button onClick={onClose} className="shrink-0 rounded-[4px] px-1.5 py-1 text-white/60 hover:bg-white/10 hover:text-white" aria-label="하루 재생 닫기" title="재생 끝내기">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </div>
  );
}
