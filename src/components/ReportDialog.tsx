"use client";

/**
 * 오늘의 재난 리포트 카드 (2026-12-12). 서버가 그린 그림(/api/report)을 보여 주고 저장·공유.
 * 휴대폰은 공유 창(카톡 등)으로 그림 파일을 바로 보내고, 안 되는 브라우저는 사이트 주소를 복사.
 * 2026-12-12 사용자 요청 "숫자가 올라가다가 이슈 건수만큼 멈추는 애니메이션": 창 안의 카드는 같은 그림(lib/reportCard)을
 * 화면에서 직접 그려 숫자가 0 → 실제 건수로 올라가고 막대가 차오른다. 저장·공유는 서버가 그린 PNG 그대로.
 */

import { useEffect, useRef, useState } from "react";
import { formatDateLabel } from "@/lib/format";
import { CARD_H, CARD_W, renderCard, type CardData } from "@/lib/reportCard";

const SITE = "https://korea-issue-radar.vercel.app/radar";

export default function ReportDialog({ date, isToday, onClose }: { date: string; isToday: boolean; onClose: () => void }) {
  // 오늘 카드는 열 때마다 새로 (서버가 5분 저장)
  const [src] = useState(() => `/api/report${isToday ? "" : `?date=${date}`}`);
  const [state, setState] = useState<"loading" | "ok" | "fail">("loading");
  const [data, setData] = useState<CardData | null>(null);
  const [p, setP] = useState(0);
  const [scale, setScale] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  // 카드 숫자 받기 → 1.6초 동안 0 에서 실제 건수까지 (움직임 줄이기 설정이면 바로 끝 모습)
  useEffect(() => {
    let alive = true;
    let raf = 0;
    fetch(`${src}${src.includes("?") ? "&" : "?"}format=json`)
      .then((r) => (r.ok ? (r.json() as Promise<CardData>) : Promise.reject()))
      .then((d) => {
        if (!alive) return;
        setData(d);
        setState("ok");
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setP(1);
        const t0 = performance.now() + 150;
        const tick = (now: number) => {
          const v = Math.min(1, Math.max(0, (now - t0) / 1600));
          setP(v);
          if (v < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      })
      .catch(() => alive && setState("fail"));
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [src]);

  // 카드(1200×630)를 창 폭에 맞춰 줄이기
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / CARD_W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [note, setNote] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const file = `korea-issue-radar-${date}.png`;

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    ref.current?.focus();
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  const share = async () => {
    const text = `KOREA ISSUE RADAR · ${formatDateLabel(date)} 재난·안전 이슈`;
    try {
      const blob = await (await fetch(src)).blob();
      const f = new File([blob], file, { type: "image/png" });
      if (navigator.canShare?.({ files: [f] })) {
        await navigator.share({ files: [f], title: text, text: `${text}\n${SITE}` });
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: text, text, url: SITE });
        return;
      }
      await navigator.clipboard.writeText(`${text}\n${SITE}`);
      setNote("사이트 주소를 복사했어요. 그림은 '이미지 저장'으로 받아 함께 보내 주세요.");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setNote("공유하지 못했어요. '이미지 저장'으로 받아 보내 주세요.");
    }
  };

  return (
    <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-[rgba(8,12,20,0.6)] p-3" onClick={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="오늘의 재난 리포트 카드"
        onClick={(e) => e.stopPropagation()}
        className="kir-dialog w-full max-w-[860px] rounded-[6px] border border-line bg-panel p-4 shadow-xl outline-none md:p-5"
      >
        <div className="mb-3 flex items-start gap-3">
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold text-ink">{isToday ? "오늘의" : formatDateLabel(date)} 재난 리포트 카드</h2>
            <p className="mt-0.5 text-[12.5px] text-mute">그날 공식 자료로 자동으로 그린 그림이에요. 저장하거나 카톡·SNS로 공유하세요.</p>
          </div>
          <button onClick={onClose} className="ml-auto rounded p-1 text-mute hover:bg-panel-2 hover:text-ink" aria-label="닫기">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
        <div ref={boxRef} className="relative aspect-[1200/630] w-full overflow-hidden rounded-[4px] border border-line bg-[#0b1220]">
          {state !== "ok" && (
            <div className="absolute inset-0 flex items-center justify-center text-[13.5px] text-white/60">
              {state === "loading" ? "카드를 그리는 중…" : "카드를 만들지 못했어요. 잠시 후 다시 열어 주세요."}
            </div>
          )}
          {data && scale > 0 && (
            <div role="img" aria-label={`${formatDateLabel(date)} 재난 리포트 카드: 이슈 ${data.total}건, 긴급 ${data.hot}건`} style={{ width: CARD_W, height: CARD_H, transform: `scale(${scale})`, transformOrigin: "0 0" }} className="absolute left-0 top-0 font-sans">
              {renderCard(data, p)}
            </div>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <a
            href={src}
            download={file}
            className={`flex items-center gap-1.5 rounded-[4px] border border-line bg-panel px-3 py-2 text-[13.5px] font-semibold text-ink-2 hover:bg-panel-2 ${state !== "ok" ? "pointer-events-none opacity-40" : ""}`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19.5h14" /></svg>
            이미지 저장
          </a>
          <button
            onClick={share}
            disabled={state !== "ok"}
            className="flex items-center gap-1.5 rounded-[4px] bg-navy px-3 py-2 text-[13.5px] font-semibold text-white hover:bg-navy/90 disabled:opacity-40"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5M5 13v5.5h14V13" /></svg>
            공유하기
          </button>
          {note && <span className="text-[12.5px] text-mute">{note}</span>}
        </div>
      </div>
    </div>
  );
}
