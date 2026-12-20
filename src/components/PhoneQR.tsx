"use client";

/**
 * 머리줄 "휴대폰" 단추 (PC 전용, 2026-12-18 사용자 요청: 이슈 지도·재난 통계에서도 휴대폰에 설치할 QR).
 * 누르면 단추 아래에 작은 창: 사이트 주소 QR + 홈 화면에 추가(설치)하는 법. 휴대폰에서는 숨김(이미 휴대폰이라).
 * 설치하면 manifest.ts 대로 주소창 없이 지도(/radar)에서 바로 시작한다.
 */

import { DesktopInstall } from "./InstallButton";
import { useEffect, useId, useRef, useState } from "react";

export default function PhoneQR() {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !boxRef.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={boxRef} className="relative hidden md:block">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={panelId}
        data-tip="휴대폰으로 보기 · 앱 설치"
        aria-label="휴대폰으로 보기: QR 코드로 열고 홈 화면에 앱처럼 설치"
        className={`kir-tip kir-ctl flex items-center gap-1.5 rounded-[4px] border px-2 py-1.5 text-[14px] font-semibold transition min-[2000px]:px-2.5 ${
          open ? "border-navy bg-navy text-white" : "border-line bg-panel text-ink-2 hover:border-focus/40"
        }`}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="6" y="2.5" width="12" height="19" rx="2" />
          <path d="M10.5 18.5h3" />
        </svg>
        <span className="hidden min-[2000px]:inline">휴대폰</span>
        <span className="sr-only min-[2000px]:hidden">휴대폰으로 보기</span>
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="휴대폰으로 보기"
          className="absolute right-0 top-[calc(100%+8px)] z-[2100] w-[344px] rounded-[4px] border border-line bg-panel p-4 text-ink shadow-[0_12px_32px_-16px_rgba(20,30,50,0.45)]"
        >
          <div className="flex gap-3.5">
            {/* eslint-disable-next-line @next/next/no-img-element -- 작은 고정 SVG */}
            <img src="/qr.svg" alt="사이트 주소 QR 코드" width={112} height={112} className="shrink-0 rounded-[2px] border border-line bg-white p-1.5" />
            <div className="min-w-0">
              <h2 className="text-[15.5px] font-bold">휴대폰으로 보기</h2>
              <p className="mt-1 text-[13px] leading-snug text-ink-2">휴대폰 카메라로 QR 코드를 비추면 바로 열려요.</p>
              <p className="mt-2 whitespace-nowrap text-[12px] font-semibold tabular-nums text-mute" translate="no">
                korea-issue-radar.vercel.app
              </p>
            </div>
          </div>
          <div className="mt-3.5 border-t border-line-soft pt-3">
            <h3 className="text-[13.5px] font-bold">앱처럼 설치하기</h3>
            <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-2.5 gap-y-1.5 text-[13px] leading-snug">
              <dt className="font-semibold text-ink">안드로이드</dt>
              <dd className="text-ink-2">
                Chrome 오른쪽 위 <b className="text-ink">⋮</b> → <b className="text-ink">홈 화면에 추가</b> (또는 앱 설치)
              </dd>
              <dt className="font-semibold text-ink">아이폰</dt>
              <dd className="text-ink-2">
                Safari 아래 <b className="text-ink">공유</b> 단추 → <b className="text-ink">홈 화면에 추가</b>
              </dd>
            </dl>
            <p className="mt-2 text-[12.5px] leading-snug text-mute">설치하면 주소창 없이 앱처럼 열리고, 바로 이슈 지도에서 시작해요.</p>
          </div>
          {/* 컴퓨터 설치 (2026-12-20 "7번"): 머리 막대에 단추를 더 두면 두 줄이 되어 이 창 안에 */}
          <div className="mt-3 border-t border-line-soft pt-3">
            <h3 className="text-[13.5px] font-bold">이 컴퓨터에 설치하기</h3>
            <DesktopInstall />
          </div>
        </div>
      )}
    </div>
  );
}
