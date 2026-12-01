"use client";
// 사이트 테마(밝게/어둡게). <html data-theme="dark"> 로 색 변수만 바꾼다 (globals.css).
// 처음 그릴 때 깜빡임이 없도록 layout.tsx 의 짧은 스크립트가 저장된 값을 먼저 적용한다.

import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";
export const THEME_KEY = "kir:theme";
const EVENT = "kir:theme-change";

export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function setTheme(t: Theme) {
  if (t === "dark") document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
  try {
    window.localStorage.setItem(THEME_KEY, t);
    // 지도 바탕도 함께: 어둡게 → 일반 지도를 어두운 지도로, 밝게 → 어두운 지도를 일반으로 (위성은 그대로).
    // 지도가 없는 페이지(수집 현황)에서 바꿔도 다음에 지도를 열 때 맞도록 저장값을 고친다.
    const map = window.localStorage.getItem("kir:basemap");
    if (t === "dark" && (map === null || map === "normal")) window.localStorage.setItem("kir:basemap", "dark");
    if (t === "light" && map === "dark") window.localStorage.setItem("kir:basemap", "normal");
  } catch {
    /* 저장 불가(사생활 보호 모드 등)면 이번 방문에만 적용 */
  }
  window.dispatchEvent(new CustomEvent<Theme>(EVENT, { detail: t }));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

/** 현재 테마 (서버 렌더링 때는 light) */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme, () => "light");
}

/** 테마가 바뀔 때 한 번씩 알림 받기 */
export function onThemeChange(cb: (t: Theme) => void) {
  const h = (e: Event) => cb((e as CustomEvent<Theme>).detail);
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}

/** layout.tsx <head> 에 넣는 깜빡임 방지 스크립트 */
export const THEME_BOOT_SCRIPT = `try{if(localStorage.getItem("${THEME_KEY}")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}`;
