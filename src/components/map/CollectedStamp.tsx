"use client";

/**
 * 지도 위 관제 피드(LIVE)에 붙는 "마지막 수집" 표시 (2026-12-20 사용자 "마지막 수집 시간을 좀 더 잘 보이게").
 * 전엔 머리 막대 오른쪽 끝 작은 회색 글자라 눈에 안 띄었고, 1280px 노트북에선 그 글자 때문에 머리 막대가 세 줄이 됐음.
 * 지금 숫자(진행 중 이슈)가 언제 기준인지 바로 옆에서 보이게 관제 피드로 옮김.
 * - 초록 점: 15분 안에 수집 · 주황 점: 15분 넘게 새 수집 없음 · 빨간 점: 화면 새로고침 실패
 * - 지난 날짜를 보는 중엔 숨김 (그날 자료는 이미 끝난 것)
 */
import { useEffect, useState } from "react";
import { agoLabel, formatTime, mainCollectedAt } from "@/lib/format";
import type { CollectedAt } from "@/lib/types";

/** 이보다 오래되면 주황 (수집 주기 5분 + 여유) */
export const STALE_MIN = 15;

export interface CollectedInfo {
  items?: CollectedAt[];
  refreshError: boolean;
}

type State = "ok" | "stale" | "error";

export function useCollected(info: CollectedInfo | null | undefined) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  if (!info) return null;
  const at = mainCollectedAt(info.items);
  const minutes = at ? Math.max(0, Math.floor((nowMs - Date.parse(at)) / 60_000)) : null;
  const state: State = info.refreshError ? "error" : minutes === null || minutes >= STALE_MIN ? "stale" : "ok";
  return { at, time: at ? formatTime(at) : null, ago: minutes === null ? null : agoLabel(minutes), state };
}

const DOT: Record<State, string> = { ok: "bg-[#34d399]", stale: "bg-[#f59e0b]", error: "bg-[#f87171]" };

export function StampDot({ state }: { state: State }) {
  return <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${DOT[state]}`} aria-hidden />;
}

/** 펼친 관제 피드 안의 한 줄: "● 마지막 수집 18:56 · 3분 전" — 누르면 수집 현황 페이지 */
export function CollectedLine({ info }: { info: CollectedInfo | null | undefined }) {
  const c = useCollected(info);
  if (!c) return null;
  const tone = c.state === "error" ? "text-[#fca5a5]" : c.state === "stale" ? "text-[#fcd34d]" : "text-white";
  return (
    <a
      href="/status"
      title="재난문자·기상특보를 마지막으로 모은 시각. 누르면 출처별 수집 현황"
      className="mx-3.5 mb-2.5 flex items-center gap-2 border-t border-white/10 pt-2 text-[length:calc(12.5px*var(--mfs,1))] tabular-nums hover:underline"
    >
      <StampDot state={c.state} />
      <span className="text-white/65">마지막 수집</span>
      <span className={`font-bold ${tone}`}>{c.time ?? "기록 없음"}</span>
      {c.ago && <span className={c.state === "ok" ? "text-white/55" : tone}>· {c.ago}</span>}
      {c.state === "error" && <span className={`ml-auto font-semibold ${tone}`}>새로고침 실패</span>}
    </a>
  );
}
