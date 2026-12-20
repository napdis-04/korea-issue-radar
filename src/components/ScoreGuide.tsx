"use client";

import { useEffect, useState } from "react";
import { GUIDE_HOT_THRESHOLD, SCORE_GUIDE } from "@/lib/scoreGuide";
import { BAND_WORD, FlameIcon, ScoreBox } from "./CategoryIcon";
import { OPEN_WELCOME } from "./Welcome";

/** 점수 상자 (설명 창 전용) — 목록의 점수 상자와 같은 5단계 색·말 (2026-12-18 맞춤) */
function TierBadge({ score }: { score: number }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5">
      {score >= GUIDE_HOT_THRESHOLD && <FlameIcon size={11} className="text-hot" />}
      <ScoreBox score={score} />
    </span>
  );
}

const BAND_RANGES = ["4점 미만", "4~5.4점", "5.5~6.9점", "7~8.4점", "8.5점 이상"];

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
        className="kir-ctl flex items-center gap-1.5 rounded-[4px] border border-line bg-panel px-2 py-1.5 md:px-2.5 text-[14px] font-semibold text-ink-2 transition hover:border-focus/40"
        title="중요도 점수가 어떻게 매겨지는지 보기"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5.5 M12 7.8v.2" />
        </svg>
        {/* 휴대폰은 ⓘ 만 있어 무슨 버튼인지 몰랐음 → "점수" (2026-12-08) */}
        <span className="sm:hidden">점수</span>
        <span className="hidden sm:inline">점수 기준</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[2000] flex items-center justify-center bg-navy/45 p-3"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="중요도 점수 기준"
        >
          <div
            className="thin-scroll max-h-[88vh] w-full max-w-[680px] overflow-y-auto rounded-[4px] border border-line bg-panel shadow-[0_12px_32px_-16px_rgba(20,30,50,0.45)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line-soft bg-panel px-5 pb-3 pt-4">
              <div>
                <h2 className="text-[18px] font-bold text-ink">중요도 점수 기준</h2>
                <p className="mt-1 text-[13px] leading-relaxed text-mute">
                  점수(1~10)는 AI 가 아니라 문자 단계·특보 단계·재난 종류·지진 규모에 따라 정해진 규칙으로 자동 계산해요.
                </p>
                <p className="mt-1 text-[12.5px] leading-relaxed text-mute">
                  <b className="text-ink-2">자체 기준이에요.</b> 각 점수 값은 기관이 정한 값이 아니라 이 사이트가 정했어요. 대신 기관이 정한 단계의 순서(위급 &gt; 긴급 &gt; 안전안내 문자, 경보 &gt; 주의보, 지진 규모)는 그대로 지키고, 같은 단계 안에서는 사람이 다칠 가능성이 큰 종류일수록 높게 매겼어요.
                </p>
              </div>
              <button onClick={() => setOpen(false)} className="rounded p-1 text-mute hover:bg-panel-2 hover:text-ink" aria-label="닫기">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
              </button>
            </div>

            <div className="space-y-4 px-5 pb-5 pt-4">
              <div className="rounded-lg bg-card/70 px-3 py-2.5 ring-1 ring-line-soft">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-ink-2">
                  <span className="font-semibold text-ink">색 구분</span>
                  {BAND_WORD.map((w, k) => (
                    <span key={w} className="flex items-center gap-1.5">
                      <span className="h-3.5 w-3.5 rounded-[2px]" style={{ background: `var(--score-${k + 1})` }} />
                      <b className="text-ink">{w}</b>
                      <span className="text-mute">{BAND_RANGES[k]}</span>
                    </span>
                  ))}
                </div>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-mute">
                  <b className="text-hot">HOT ISSUE({GUIDE_HOT_THRESHOLD}점 이상)</b>는 지도 핀이 파동으로 깜빡이고, 위쪽 &lsquo;HOT ISSUE&rsquo; 버튼으로 모아 볼 수 있어요.
                </p>
              </div>

              <button
                onClick={() => {
                  setOpen(false);
                  window.dispatchEvent(new Event(OPEN_WELCOME));
                }}
                className="text-[13px] font-semibold text-accent underline-offset-2 hover:underline"
              >
                처음 사용법 다시 보기 →
              </button>

              {SCORE_GUIDE.map((sec) => (
                <section key={sec.title} className="overflow-hidden rounded-[3px] ring-1 ring-line-soft">
                  <div className="flex items-center gap-2 px-3 py-2" style={{ background: `${sec.color}14` }}>
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px]" style={{ background: sec.color }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={sec.icon} /></svg>
                    </span>
                    <h3 className="text-[15px] font-bold" style={{ color: sec.color }}>{sec.title}</h3>
                    <span className="truncate text-[12.5px] text-mute">{sec.source}</span>
                  </div>
                  <table className="w-full text-[13.5px]">
                    <tbody>
                      {sec.rows.map((r) => (
                        <tr key={r.label} className="border-t border-line-soft bg-card/80 even:bg-panel-2/60">
                          <td className="px-3 py-1.5 text-ink-2">
                            {r.label}
                            {r.note && <span className="ml-1.5 text-[12px] text-mute">· {r.note}</span>}
                          </td>
                          <td className="w-[76px] px-3 py-1.5 text-right">
                            {r.score === null ? (
                              <span className="inline-flex min-w-[52px] justify-center rounded-[2px] border border-dashed border-line px-2 py-0.5 text-[12.5px] text-mute">제외</span>
                            ) : (
                              <TierBadge score={r.score} />
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {sec.notes && (
                    <div className="space-y-0.5 border-t border-line-soft bg-card/60 px-3 py-2">
                      {sec.notes.map((n) => (
                        <p key={n} className="text-[12.5px] leading-relaxed text-mute">
                          · {n}
                        </p>
                      ))}
                    </div>
                  )}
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
