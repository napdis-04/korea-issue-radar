"use client";

import { setTheme, useTheme } from "@/lib/theme";

/** 밝게/어둡게 전환 버튼 (지도·목록·마인드맵·수집 현황 전체에 적용) */
export default function ThemeToggle() {
  const theme = useTheme();
  const dark = theme === "dark";
  return (
    <button
      onClick={() => setTheme(dark ? "light" : "dark")}
      className="flex items-center gap-1.5 rounded-lg border border-line bg-panel px-2 py-1.5 md:px-2.5 text-[14px] font-semibold text-ink-2 shadow-sm transition hover:border-focus/40"
      title={dark ? "밝은 화면으로 바꾸기" : "어두운 화면으로 바꾸기"}
      aria-label={dark ? "밝은 화면으로 바꾸기" : "어두운 화면으로 바꾸기"}
    >
      {dark ? (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
          <circle cx="12" cy="12" r="4.2" />
          <path d="M12 2.8v2.1M12 19.1v2.1M2.8 12h2.1M19.1 12h2.1M5.5 5.5l1.5 1.5M17 17l1.5 1.5M5.5 18.5 7 17M17 7l1.5-1.5" />
        </svg>
      ) : (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        </svg>
      )}
      <span className="hidden lg:inline">{dark ? "밝게" : "어둡게"}</span>
    </button>
  );
}
