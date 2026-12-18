"use client";

/**
 * 지역 찾기 (2026-12-18, 처음 쓰는 사람 점검 1번: "우리 동네는?" 에 바로 답하기).
 * 지도 오른쪽 위 "지역" 단추 → 시·도 / 시·군·구 이름 검색 → 고르면 그 지역으로 날아가고 지도·목록이 그 지역 이슈만.
 * 경계 파일(public/geo/sido·sgg.json)을 처음 열 때 받아 이름 목록을 만든다 (지도 색칠과 같은 캐시).
 */

import L from "leaflet";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { toSelected, type RegionFeature, type RegionLevel, type SelectedRegion } from "@/lib/regionSelect";
import { loadGeo } from "./ChoroplethLayer";

type Entry = { f: RegionFeature; level: RegionLevel; name: string; key: string };

// 짧은 시·도 이름 → 정식 이름 (검색어 "경기도", "서울특별시" 도 찾게)
const SIDO_LONG: Record<string, string> = {
  서울: "서울특별시", 부산: "부산광역시", 대구: "대구광역시", 인천: "인천광역시", 광주: "광주광역시", 대전: "대전광역시", 울산: "울산광역시",
  세종: "세종특별자치시", 경기: "경기도", 강원: "강원특별자치도", 충북: "충청북도", 충남: "충청남도", 전북: "전북특별자치도", 전남: "전라남도",
  경북: "경상북도", 경남: "경상남도", 제주: "제주특별자치도",
};
const norm = (s: string) => s.replace(/\s+/g, "");

export default function RegionSearch({ onRegion, onOpen }: { onRegion: (r: SelectedRegion | null) => void; onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!boxRef.current) return;
    L.DomEvent.disableClickPropagation(boxRef.current);
    L.DomEvent.disableScrollPropagation(boxRef.current);
  }, []);

  useEffect(() => {
    if (!open) return;
    if (!entries)
      Promise.all([loadGeo("sido"), loadGeo("sgg")])
        .then(([a, b]) =>
          setEntries([
            ...a.features.map((f) => ({ f, level: "sido" as const, name: f.properties.name, key: norm(`${f.properties.name}${SIDO_LONG[f.properties.name] ?? ""}`) })),
            ...b.features.map((f) => ({ f, level: "sgg" as const, name: f.properties.name, key: norm(`${f.properties.name}${SIDO_LONG[f.properties.sido] ?? ""}`) })),
          ]),
        )
        .catch(() => setEntries([]));
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    const onDown = (e: PointerEvent) => !boxRef.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, entries]);

  const hits = useMemo(() => {
    const w = norm(q);
    if (!w || !entries) return [];
    // 이름이 검색어로 시작하는 것 → 마지막 낱말(구·시·군)이 시작하는 것 → 그 밖에 들어 있는 것, 시·도 먼저
    const score = (e: Entry) => {
      const last = norm(e.name.split(" ").at(-1) ?? e.name);
      const base = norm(e.name).startsWith(w) || last.startsWith(w) ? 0 : e.key.includes(w) ? 1 : 9;
      return base * 10 + (e.level === "sido" ? 0 : 1);
    };
    return entries
      .map((e) => [e, score(e)] as const)
      .filter(([, s]) => s < 90)
      .sort((a, b) => a[1] - b[1] || a[0].name.localeCompare(b[0].name, "ko"))
      .slice(0, 8)
      .map(([e]) => e);
  }, [q, entries]);

  const pick = (e: Entry) => {
    onRegion({ ...toSelected(e.f, e.level), fly: true });
    setOpen(false);
    setQ("");
  };

  const onKeyDown = (ev: React.KeyboardEvent) => {
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      if (hits.length) setActive((a) => (a + (ev.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length);
    } else if (ev.key === "Enter" && hits[active]) {
      ev.preventDefault();
      pick(hits[active]);
    }
  };

  return (
    <div ref={boxRef} className="relative">
      <button
        onClick={() => {
          setOpen((o) => !o);
          if (!open) onOpen?.();
        }}
        aria-expanded={open}
        title="지역 찾기: 시·도나 시·군·구 이름으로 그 지역 이슈만 보기"
        className={`kir-route-press flex h-[34px] items-center gap-1.5 rounded-[4px] border px-2.5 text-[13px] font-semibold shadow-sm transition-colors ${
          open ? "border-navy bg-navy text-white" : "border-line bg-panel/95 text-ink-2 hover:bg-panel-2"
        }`}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <circle cx="11" cy="11" r="6.5" />
          <path d="m20 20-4.2-4.2" />
        </svg>
        지역
      </button>
      {open && (
        <div className="absolute right-0 top-[calc(100%+6px)] z-[1100] w-[min(300px,calc(100vw-1.5rem))] rounded-[4px] border border-line bg-panel p-2 text-ink shadow-[0_12px_32px_-16px_rgba(20,30,50,0.45)]">
          <div className="flex h-9 items-center gap-2 rounded-[3px] border border-line bg-card px-2 focus-within:border-accent">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="shrink-0 text-mute" aria-hidden>
              <circle cx="11" cy="11" r="6.5" />
              <path d="m20 20-4.2-4.2" />
            </svg>
            <input
              ref={inputRef}
              autoFocus
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              placeholder="예: 강남구, 수원, 강원…"
              aria-label="지역 이름"
              role="combobox"
              aria-expanded={hits.length > 0}
              aria-controls={listId}
              autoComplete="off"
              enterKeyHint="search"
              className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-mute sm:text-[14px]"
            />
          </div>
          {q && (
            <ul id={listId} role="listbox" className="thin-scroll mt-1.5 max-h-[min(18rem,50dvh)] overflow-y-auto overscroll-contain">
              {!entries ? (
                <li className="px-2 py-2 text-[13px] text-mute">지역 목록을 불러오는 중…</li>
              ) : hits.length === 0 ? (
                <li className="px-2 py-2 text-[13px] text-mute">찾는 지역이 없어요. 시·군·구 이름으로 다시 찾아 보세요.</li>
              ) : (
                hits.map((e, i) => (
                  <li key={`${e.level}-${e.f.properties.code}`} role="option" aria-selected={i === active}>
                    <button
                      onClick={() => pick(e)}
                      onMouseEnter={() => setActive(i)}
                      className={`flex w-full items-center justify-between gap-2 rounded-[3px] px-2 py-2 text-left text-[14px] ${i === active ? "bg-panel-2" : ""}`}
                    >
                      <span className="truncate font-semibold">{e.name}</span>
                      <span className="shrink-0 text-[12px] text-mute">{e.level === "sido" ? "시·도" : "시·군·구"}</span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}
          {!q && <p className="px-1 pb-0.5 pt-2 text-[12.5px] leading-snug text-mute">고르면 지도와 목록이 그 지역 이슈만 보여 줘요. 지도에서 지역을 눌러도 돼요.</p>}
        </div>
      )}
    </div>
  );
}
