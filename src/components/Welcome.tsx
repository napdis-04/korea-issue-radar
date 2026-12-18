"use client";

/**
 * 처음 온 사람에게 한 번만 보이는 3단계 안내 (2026-12-18 처음 쓰는 사람 점검 3번).
 * 닫으면 이 브라우저에 기억해서 다시 안 뜬다. 점수 기준 창 아래 "사용법 다시 보기"로 다시 열 수 있다.
 */

import { useEffect, useState } from "react";

const SEEN_KEY = "kir-welcome-v1";
export const OPEN_WELCOME = "kir:open-welcome";

const STEPS = [
  {
    title: "점 하나가 이슈 하나예요",
    body: "색은 종류(재난·기상·교통 등), 점수는 중요도예요. 낮음 → 보통 → 관심 → 높음 → 위험 순으로, 높을수록 먼저 보세요.",
    icon: "M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z M12 12.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4Z",
  },
  {
    title: "우리 동네만 보려면",
    body: "지도 위 ‘지역’ 단추로 동네 이름을 찾거나 지도에서 지역을 누르세요. 오른쪽 아래 ◎ 단추는 내 주변 10km 이슈를 알려 줘요.",
    icon: "M11 17.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Z M20 20l-4.2-4.2",
  },
  {
    title: "이런 것도 할 수 있어요",
    body: "‘경로’로 가는 길의 사고·통제 확인, ▶ 단추로 하루 동안 생긴 일 다시 보기, ‘재난 통계’에서 지난 기록 보기.",
    icon: "M5 18.5 9.5 6l5 9 4.5-6.5 M4 20h16",
  },
];

export default function Welcome() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let seen = true;
    try {
      seen = !!window.localStorage.getItem(SEEN_KEY);
    } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!seen) setOpen(true);
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_WELCOME, onOpen);
    return () => window.removeEventListener(OPEN_WELCOME, onOpen);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function close() {
    setOpen(false);
    try {
      window.localStorage.setItem(SEEN_KEY, "1");
    } catch {}
  }

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[2000] flex items-end justify-center bg-navy/45 p-3 sm:items-center" onClick={close} role="dialog" aria-modal="true" aria-labelledby="kir-welcome-title">
      <div className="w-full max-w-[460px] rounded-[4px] border border-line bg-panel text-ink shadow-[0_12px_32px_-16px_rgba(20,30,50,0.45)]" onClick={(e) => e.stopPropagation()}>
        <div className="border-b border-line-soft px-5 pb-3 pt-4">
          <p className="text-[12.5px] font-bold tracking-wide text-accent">처음 오셨나요?</p>
          <h2 id="kir-welcome-title" className="mt-0.5 text-[18px] font-bold">이렇게 보시면 돼요</h2>
        </div>
        <ol className="space-y-3.5 px-5 py-4">
          {STEPS.map((s, k) => (
            <li key={s.title} className="flex gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[3px] bg-navy text-white" aria-hidden>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={s.icon} /></svg>
              </span>
              <div className="min-w-0">
                <h3 className="text-[15px] font-bold">
                  <span className="mr-1.5 tabular-nums text-mute">{k + 1}</span>
                  {s.title}
                </h3>
                <p className="mt-0.5 text-[13.5px] leading-relaxed text-ink-2">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="flex items-center justify-between gap-3 border-t border-line-soft px-5 py-3">
          <p className="text-[12.5px] text-mute">‘점수 기준’ 창에서 다시 볼 수 있어요.</p>
          <button autoFocus onClick={close} className="shrink-0 rounded-[4px] bg-navy px-4 py-2 text-[14px] font-bold text-white transition hover:opacity-90">
            지도 보기
          </button>
        </div>
      </div>
    </div>
  );
}
