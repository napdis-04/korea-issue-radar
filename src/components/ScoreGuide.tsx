"use client";

import { useEffect, useState } from "react";
import { GUIDE_HOT_THRESHOLD, SCORE_GUIDE } from "@/lib/scoreGuide";
import { FlameIcon, ScoreBadge } from "./CategoryIcon";

/** 다른 곳(상세 패널 등)에서 열 때 쓰는 이벤트 이름 */
export const OPEN_SCORE_GUIDE = "kir:open-score-guide";

export function openScoreGuide() {
  window.dispatchEvent(new Event(OPEN_SCORE_GUIDE));
}

/** 상단 "점수 기준" 버튼 + 설명 창 */
export default function ScoreGuide() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener(OPEN_SCORE_GUIDE, onOpen);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(OPEN_SCORE_GUIDE, onOpen);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[14px] font-semibold text-ink-2 shadow-sm transition hover:border-navy/40"
        title="중요도 점수가 어떻게 매겨지는지 보기"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5.5 M12 7.8v.2" />
        </svg>
        <span className="hidden sm:inline">점수 기준</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[2000] flex items-center justify-center bg-navy/40 p-3 backdrop-blur-[2px]"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="중요도 점수 기준"
        >
          <div
            className="thin-scroll max-h-[88vh] w-full max-w-[680px] overflow-y-auto rounded-2xl border border-line bg-panel shadow-[0_20px_60px_-20px_rgba(20,30,50,0.5)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line-soft bg-panel px-5 pb-3 pt-4">
              <div>
                <h2 className="text-[18px] font-bold text-ink">중요도 점수 기준</h2>
                <p className="mt-1 text-[13px] leading-relaxed text-mute">
                  점수(1~10)는 AI 가 아니라 문자 단계·특보 단계·재난 종류·지진 규모에 따라 정해진 규칙으로 자동 계산해요.
                </p>
              </div>
              <button onClick={() => setOpen(false)} className="rounded p-1 text-mute hover:bg-panel-2 hover:text-ink" aria-label="닫기">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
              </button>
            </div>

            <div className="space-y-4 px-5 pb-5 pt-4">
              <div className="flex items-center gap-2.5 rounded-lg bg-hot/[0.07] px-3 py-2.5 text-[13.5px] text-ink-2 ring-1 ring-hot/20">
                <ScoreBadge score={GUIDE_HOT_THRESHOLD} hot />
                <span>
                  <b className="text-hot">{GUIDE_HOT_THRESHOLD}점 이상은 핫이슈</b>예요. 지도 핀이 <FlameIcon size={11} className="inline text-hot" /> 파동으로 깜빡이고,
                  위쪽 &lsquo;핫이슈만&rsquo; 버튼으로 모아 볼 수 있어요.
                </span>
              </div>

              {SCORE_GUIDE.map((sec) => (
                <section key={sec.title}>
                  <div className="mb-1.5 flex items-baseline gap-2">
                    <h3 className="text-[15px] font-bold text-ink">{sec.title}</h3>
                    <span className="text-[12.5px] text-mute">{sec.source}</span>
                  </div>
                  <table className="w-full overflow-hidden rounded-lg text-[13.5px] ring-1 ring-line-soft">
                    <tbody>
                      {sec.rows.map((r) => (
                        <tr key={r.label} className="border-b border-line-soft last:border-0 odd:bg-white/60">
                          <td className="px-3 py-1.5 text-ink-2">
                            {r.label}
                            {r.note && <span className="ml-1.5 text-[12px] text-mute">· {r.note}</span>}
                          </td>
                          <td className="w-[72px] px-3 py-1.5 text-right">
                            {r.score === null ? (
                              <span className="text-[12.5px] text-mute">제외</span>
                            ) : (
                              <ScoreBadge score={r.score} hot={r.score >= GUIDE_HOT_THRESHOLD} />
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {sec.notes?.map((n) => (
                    <p key={n} className="mt-1.5 text-[12.5px] leading-relaxed text-mute">
                      · {n}
                    </p>
                  ))}
                </section>
              ))}

              <p className="border-t border-line-soft pt-3 text-[12.5px] leading-relaxed text-mute">
                점수는 &ldquo;얼마나 먼저 확인해야 하는지&rdquo;를 가늠하는 참고값이에요. 실제 위험도나 공식 경보 단계를 대신하지 않으니, 대피 등 행동은 문자 원문과 기관 안내를 따라 주세요.
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
