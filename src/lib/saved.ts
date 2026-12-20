// 내 길·내 동네 저장 (2026-12-20 사용자 "3번 — 로그인 필요없이, 컴퓨터로도"):
// 경로 확인 결과와 고른 지역을 이 브라우저(localStorage)에만 저장. 서버로 보내지 않고 로그인도 없다.
// 휴대폰·컴퓨터는 따로 저장된다.
"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { RouteState } from "@/components/RoutePanel";
import type { SelectedRegion } from "./regionSelect";

export type SavedPlace =
  | { kind: "route"; key: string; label: string; route: RouteState }
  | { kind: "region"; key: string; label: string; region: SelectedRegion };

const KEY = "kir.saved";
/** 너무 많으면 목록이 길어져 이슈가 밀려 내려감 */
export const SAVED_MAX = 5;

export const routeKey = (r: RouteState) => `r:${r.from.lat.toFixed(5)},${r.from.lng.toFixed(5)}>${r.to.lat.toFixed(5)},${r.to.lng.toFixed(5)}`;
export const regionKey = (r: SelectedRegion) => `g:${r.code}`;

let cacheRaw: string | null = null;
let cacheList: SavedPlace[] = [];
const EMPTY: SavedPlace[] = [];
const subs = new Set<() => void>();

function read(): SavedPlace[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return EMPTY;
  }
  if (raw === cacheRaw) return cacheList;
  cacheRaw = raw;
  try {
    const v = raw ? (JSON.parse(raw) as SavedPlace[]) : [];
    cacheList = Array.isArray(v) ? v : [];
  } catch {
    cacheList = [];
  }
  return cacheList;
}
function write(list: SavedPlace[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // 저장 공간이 꽉 찼거나 막힘 (사생활 보호 모드) — 조용히 무시
  }
  subs.forEach((f) => f());
}
function subscribe(f: () => void) {
  subs.add(f);
  const onStorage = (e: StorageEvent) => e.key === KEY && f();
  window.addEventListener("storage", onStorage);
  return () => {
    subs.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}

export function useSaved() {
  const list = useSyncExternalStore(subscribe, read, () => EMPTY);
  const toggle = useCallback((p: SavedPlace) => {
    const cur = read();
    if (cur.some((x) => x.key === p.key)) write(cur.filter((x) => x.key !== p.key));
    else write([p, ...cur].slice(0, SAVED_MAX));
  }, []);
  const remove = useCallback((key: string) => write(read().filter((x) => x.key !== key)), []);
  return { list, toggle, remove };
}
