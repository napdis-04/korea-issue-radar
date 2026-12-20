"use client";

// 경로 확인 → "CCTV만 보기" (2026-12-20 사용자: "경로를 눌렀을 때 CCTV만 보기 칸을 하나 만들어서 체크하면
// 출발지와 목적지 사이의 CCTV가 나와서 확인할 수 있게"). 목록 자리에 가는 길 CCTV를 출발지에서 가까운 순서로.
// 지도 번호(CctvLayer)와 같은 번호, 줄을 누르면 그 자리에서 실시간 영상 + 지도가 그 카메라로.
import { useEffect, useState } from "react";
import { CCTV_EVENT, CCTV_PICK_EVENT, ROUTE_CCTV_MAX, type CctvSignal, type RouteCctv } from "@/lib/cctv";
import { formatKm } from "@/lib/routeMatch";
import { CctvPlayer } from "./CctvBox";

export default function RouteCctvList({ path }: { path: [number, number][] }) {
  const [res, setRes] = useState<{ path: [number, number][]; items: RouteCctv[]; failed?: boolean } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/cctv/route", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path }) })
      .then((r) => (r.ok ? (r.json() as Promise<{ items: RouteCctv[] }>) : Promise.reject()))
      .then((d) => alive && setRes({ path, items: d.items }))
      .catch(() => alive && setRes({ path, items: [], failed: true }));
    return () => {
      alive = false;
    };
  }, [path]);

  const cur = res?.path === path ? res : null;
  const items = cur?.items;
  const openIdx = items ? items.findIndex((c) => c.url === open) : -1;
  const active = hover ?? (openIdx >= 0 ? openIdx : null);

  useEffect(() => {
    const detail: CctvSignal = { at: null, items: items ?? [], active, focus: openIdx >= 0 ? openIdx : null };
    window.dispatchEvent(new CustomEvent(CCTV_EVENT, { detail }));
  }, [items, active, openIdx]);
  useEffect(() => () => void window.dispatchEvent(new CustomEvent(CCTV_EVENT, { detail: { at: null, items: [], active: null, focus: null } satisfies CctvSignal })), []);
  useEffect(() => {
    const onPick = (e: Event) => {
      const c = items?.[(e as CustomEvent<number>).detail];
      if (!c) return;
      setOpen(c.url);
      document.getElementById(`rc-${(e as CustomEvent<number>).detail}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    window.addEventListener(CCTV_PICK_EVENT, onPick);
    return () => window.removeEventListener(CCTV_PICK_EVENT, onPick);
  }, [items]);

  if (!cur) return <p className="py-10 text-center text-[length:calc(14px*var(--fs,1))] text-mute">가는 길의 CCTV를 찾는 중…</p>;
  if (cur.failed) return <p className="py-10 text-center text-[length:calc(14px*var(--fs,1))] text-warn-ink">CCTV 목록을 불러오지 못했어요. 잠시 뒤 다시 켜 주세요.</p>;
  if (cur.items.length === 0)
    return <p className="px-4 py-10 text-center text-[length:calc(14px*var(--fs,1))] leading-relaxed text-mute">이 길 300m 안에는 고속도로·국도 CCTV가 없어요.<br />(시내 도로 CCTV는 아직 받지 않아요)</p>;

  return (
    <div>
      <div className="flex items-center justify-between px-4 py-2 text-[length:calc(12.5px*var(--fs,1))] text-mute">
        <span>
          가는 길 CCTV <b className="tabular-nums text-ink">{cur.items.length}대</b>
          {cur.items.length >= ROUTE_CCTV_MAX && " (앞쪽부터)"} · 출발지에서 가까운 순
        </span>
        <span>번호 = 지도</span>
      </div>
      <ul className="divide-y divide-line-soft border-t border-line-soft">
        {cur.items.map((c, n) => {
          const on = open === c.url;
          const lit = active === n;
          return (
            <li key={c.url} id={`rc-${n}`}>
              <button
                onClick={() => setOpen(on ? null : c.url)}
                onMouseEnter={() => setHover(n)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(n)}
                onBlur={() => setHover(null)}
                aria-expanded={on}
                className={`flex w-full items-center gap-2 px-4 py-2 text-left ${lit ? "bg-panel-2" : "hover:bg-panel-2"}`}
              >
                <span className={`flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-[3px] px-0.5 text-[11px] font-bold tabular-nums ${lit ? "bg-[#f59e0b] text-[#1f2a44]" : "bg-focus text-card"}`}>{n + 1}</span>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-mute" aria-hidden>
                  {on ? <path d="M6 6h12v12H6z" /> : <path d="m8 5 11 7-11 7z" />}
                </svg>
                <span className="min-w-0 flex-1 truncate text-[length:calc(14px*var(--fs,1))] text-ink">{c.name}</span>
                <span className="shrink-0 text-[length:calc(12px*var(--fs,1))] text-mute">{c.road}</span>
                <span className="w-[4.5rem] shrink-0 text-right text-[length:calc(12.5px*var(--fs,1))] tabular-nums text-ink-2">출발 {formatKm(c.alongKm)}</span>
              </button>
              {on && (
                <div className="pt-0.5">
                  <CctvPlayer url={c.url} name={c.name} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="border-t border-line-soft px-4 py-2 text-[length:calc(12px*var(--fs,1))] text-mute">영상: 국가교통정보센터(ITS) · 길에서 300m 안의 고속도로·국도 CCTV</p>
    </div>
  );
}
