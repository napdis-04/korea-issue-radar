"use client";

/**
 * 앱으로 설치 (2026-12-20 사용자 "7번(홈 화면에 앱처럼)도 좋아").
 * - 크롬·엣지(컴퓨터·안드로이드): 브라우저가 "설치 가능" 신호를 주면 누르자마자 설치 창.
 *   크롬은 사이트를 한동안 써야 그 신호를 주므로, 신호 전에는 누르면 브라우저 메뉴로 설치하는 법을 안내.
 * - 아이폰·아이패드 사파리: 설치 창을 띄우는 방법이 없어 "공유 → 홈 화면에 추가" 안내.
 * - 이미 설치한 앱으로 열었으면 숨김. 로그인·앱스토어 없음.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// 설치 가능 신호는 페이지가 뜨자마자 한 번 오므로, 단추가 그려지기 전에도 받아 두게 모듈에서 듣는다
let deferred: BeforeInstallPromptEvent | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    emit();
  });
}
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

function isIos() {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}
function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

/** 휴대폰 머리 막대의 설치 단추 (컴퓨터는 머리 막대가 가득 차 📱 창 안의 DesktopInstall 로) */
export default function InstallButton() {
  const prompt = useSyncExternalStore(subscribe, () => deferred, () => null);
  const [kind, setKind] = useState<"ios" | "android" | "desktop" | "installed" | null>(null);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setKind(isStandalone() ? "installed" : isIos() ? "ios" : /Android/.test(navigator.userAgent) ? "android" : "desktop");
  }, []);
  useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => !boxRef.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", h);
    return () => document.removeEventListener("pointerdown", h);
  }, [open]);

  // 처음부터 자리를 차지하게 늘 그림 (2026-12-20 속도 점검: 화면이 뜬 뒤에 단추가 나타나 머리 막대가 한 줄 늘며 지도가 43px 밀렸음).
  // 컴퓨터 폭(md+)에선 CSS 로 숨기고, 이미 앱으로 열었으면 CSS(display-mode)와 kind 로 숨김
  if (kind === "installed") return null;

  const onClick = async () => {
    if (!prompt) return setOpen((o) => !o);
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") {
      deferred = null;
      emit();
    }
  };

  return (
    <div ref={boxRef} className="relative md:hidden [@media(display-mode:standalone)]:hidden">
      <button
        onClick={onClick}
        aria-expanded={prompt ? undefined : open}
        data-tip="앱으로 설치 (로그인 없음)"
        aria-label="앱으로 설치: 홈 화면이나 바탕화면에 아이콘을 두고 앱처럼 열기"
        className="kir-tip kir-ctl flex items-center gap-1.5 rounded-[4px] border border-line bg-panel px-2 py-[7px] text-[14px] font-semibold text-ink-2 transition hover:border-focus/40 min-[2000px]:px-2.5"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5" />
          <path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
        </svg>
        {/* 머리 막대 둘째 줄이 넘치지 않게 그림만 (누르면 설명 창이 열리고, 길게 누르면 이름표) */}
        <span className="sr-only">설치</span>
      </button>
      {open && (
        <div role="dialog" aria-label="홈 화면에 추가하는 법" className="absolute right-0 top-[calc(100%+8px)] z-[2100] w-[264px] rounded-[4px] border border-line bg-panel p-3.5 text-[13.5px] leading-relaxed text-ink-2 shadow-[0_12px_32px_-16px_rgba(20,30,50,0.45)]">
          <b className="text-ink">홈 화면에 앱처럼 두기</b>
          {kind === "ios" ? (
            <ol className="mt-1.5 list-decimal space-y-0.5 pl-4">
              <li>
                Safari 아래 <b className="text-ink">공유</b> 단추(네모에 화살표)
              </li>
              <li>
                <b className="text-ink">홈 화면에 추가</b> → <b className="text-ink">추가</b>
              </li>
            </ol>
          ) : (
            <ol className="mt-1.5 list-decimal space-y-0.5 pl-4">
              <li>
                Chrome 오른쪽 위 <b className="text-ink">⋮</b>
              </li>
              <li>
                <b className="text-ink">홈 화면에 추가</b> → <b className="text-ink">설치</b>
              </li>
            </ol>
          )}
          <p className="mt-1.5 text-[12.5px] text-mute">로그인·앱스토어 없이, 아이콘을 누르면 바로 지도가 열려요.</p>
        </div>
      )}
    </div>
  );
}

/** 📱(휴대폰으로 보기) 창 안: 컴퓨터에 앱으로 설치. 브라우저 신호가 있으면 바로 설치 창, 없으면 메뉴 안내 */
export function DesktopInstall() {
  const prompt = useSyncExternalStore(subscribe, () => deferred, () => null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInstalled(isStandalone());
  }, []);
  if (installed) return <p className="mt-1.5 text-[13px] text-ok-ink">이미 앱으로 열려 있어요.</p>;
  return prompt ? (
    <button
      onClick={async () => {
        await prompt.prompt();
        if ((await prompt.userChoice).outcome === "accepted") {
          deferred = null;
          emit();
        }
      }}
      className="mt-1.5 flex items-center gap-1.5 rounded-[3px] border border-line px-2.5 py-1.5 text-[13px] font-semibold text-ink hover:bg-panel-2"
    >
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5" />
        <path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
      </svg>
      앱으로 설치
    </button>
  ) : (
    <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-2.5 gap-y-1.5 text-[13px] leading-snug">
      <dt className="font-semibold text-ink">Chrome</dt>
      <dd className="text-ink-2">
        주소창 오른쪽 <b className="text-ink">설치 아이콘</b>, 또는 <b className="text-ink">⋮</b> → 전송, 저장, 공유 → <b className="text-ink">페이지를 앱으로 설치</b>
      </dd>
      <dt className="font-semibold text-ink">Edge</dt>
      <dd className="text-ink-2">
        <b className="text-ink">⋯</b> → 앱 → <b className="text-ink">이 사이트를 앱으로 설치</b>
      </dd>
    </dl>
  );
}
