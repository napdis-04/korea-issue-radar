"use client";

import { useSyncExternalStore } from "react";

/** 휴대폰 화면(폭 768px 미만)인지. Tailwind 의 md 기준과 같다. 서버에서는 false */
const QUERY = "(max-width: 767.98px)";

function subscribe(cb: () => void) {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

export function useIsMobile(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}
