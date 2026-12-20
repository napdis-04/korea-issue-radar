"use client";

// 이슈 상세의 "주변 도로 CCTV" (2026-12-20). 도로 사고·통제 등 정확한 지점이 있는 이슈만.
// 영상은 줄을 눌렀을 때만 재생 (휴대폰 데이터 아낌). hls.js 도 그때 불러와 첫 화면 크기는 그대로.
import { useEffect, useRef, useState } from "react";
import { CCTV_EVENT, CCTV_PICK_EVENT, type CctvSignal, type NearCctv } from "@/lib/cctv";
import type { Issue } from "@/lib/types";

const POINT_PROVIDERS = new Set(["its_incident", "ex_incident", "utic_incident"]);

export function hasCctvSpot(i: Issue): boolean {
  return !!i.location && (POINT_PROVIDERS.has(i.provider) || !!i.location.exact);
}

export default function CctvBox({ issue }: { issue: Issue }) {
  const loc = issue.location!;
  const key = `${loc.lat.toFixed(4)},${loc.lng.toFixed(4)}`;
  const [res, setRes] = useState<{ key: string; at: string | null; items: NearCctv[] } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    const [lat, lng] = key.split(",");
    // v=2: 좌표(lat·lng)가 들어간 응답. 예전 캐시(좌표 없음)를 피함
    fetch(`/api/cctv?lat=${lat}&lng=${lng}&v=2`)
      .then((r) => (r.ok ? (r.json() as Promise<{ at: string | null; items: NearCctv[] }>) : null))
      .then((d) => alive && d && setRes({ key, ...d }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [key]);

  const cur = res?.key === key ? res : null;
  const items = cur?.items;
  const openIdx = items ? items.findIndex((c) => c.url === open) : -1;
  // 지도 강조: 마우스를 올린 줄 → 재생 중인 줄 → 없음
  const active = hover ?? (openIdx >= 0 ? openIdx : null);

  // 지도에 번호 카메라 표시 + 강조 (CctvLayer)
  useEffect(() => {
    const detail: CctvSignal = { at: { lat: loc.lat, lng: loc.lng }, items: items ?? [], active, focus: openIdx >= 0 ? openIdx : null };
    window.dispatchEvent(new CustomEvent(CCTV_EVENT, { detail }));
  }, [items, active, openIdx, loc.lat, loc.lng]);
  useEffect(() => () => void window.dispatchEvent(new CustomEvent(CCTV_EVENT, { detail: { at: null, items: [], active: null, focus: null } satisfies CctvSignal })), []);
  // 지도에서 카메라를 누르면 그 영상 열기
  useEffect(() => {
    const onPick = (e: Event) => {
      const c = items?.[(e as CustomEvent<number>).detail];
      if (c) setOpen(c.url);
    };
    window.addEventListener(CCTV_PICK_EVENT, onPick);
    return () => window.removeEventListener(CCTV_PICK_EVENT, onPick);
  }, [items]);

  if (!cur || cur.items.length === 0) return null;
  const at = cur.at ? new Date(cur.at).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Seoul" }) : "";

  return (
    <div className="mt-3 rounded-[4px] ring-1 ring-line-soft">
      <div className="flex items-center justify-between border-b border-line-soft px-3 py-2">
        <span className="text-[length:calc(13px*var(--fs,1))] font-bold tracking-wide text-focus">주변 도로 CCTV</span>
        <span className="text-[length:calc(12.5px*var(--fs,1))] tabular-nums text-mute">
          {cur.items.length}대 · 3km 안
        </span>
      </div>
      <ul className="divide-y divide-line-soft">
        {cur.items.map((c, n) => {
          const on = open === c.url;
          const lit = active === n;
          return (
            <li key={c.url}>
              <button
                onClick={() => setOpen(on ? null : c.url)}
                onMouseEnter={() => setHover(n)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(n)}
                onBlur={() => setHover(null)}
                aria-expanded={on}
                className={`flex w-full items-center gap-2 px-3 py-2 text-left ${lit ? "bg-panel-2" : "hover:bg-panel-2"}`}
              >
                {/* 지도 카메라 표시와 같은 번호 */}
                <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[3px] text-[11px] font-bold tabular-nums ${lit ? "bg-[#f59e0b] text-[#1f2a44]" : "bg-focus text-card"}`}>
                  {n + 1}
                </span>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-mute" aria-hidden>
                  {on ? <path d="M6 6h12v12H6z" /> : <path d="m8 5 11 7-11 7z" />}
                </svg>
                <span className="min-w-0 flex-1 truncate text-[length:calc(14px*var(--fs,1))] text-ink">
                  {c.name}
                </span>
                <span className="shrink-0 text-[length:calc(12px*var(--fs,1))] text-mute">{c.road}</span>
                <span className="w-12 shrink-0 text-right text-[length:calc(12.5px*var(--fs,1))] tabular-nums text-ink-2">{c.km < 0.1 ? "0.1km 안" : `${c.km}km`}</span>
              </button>
              {on && <CctvPlayer url={c.url} name={c.name} />}
            </li>
          );
        })}
      </ul>
      <div className="border-t border-line-soft px-3 py-1.5 text-[length:calc(12px*var(--fs,1))] text-mute">
        {/* 2026-12-20 사용자 "가장 가까움이어도 CCTV 각도상 사고가 안 보여. 보이면 표시, 안 보이면 표시하지 마": ITS 자료에는 카메라가 보는 방향이 없어
            사고가 화면에 잡히는지 알 수 없음 → "가장 가까움"·"바로 앞" 같은 보인다는 듯한 표시를 빼고 거리만, 그리고 그 사실을 한 줄로 */}
        카메라가 보는 방향은 알 수 없어 가까워도 사고 장면이 안 잡힐 수 있어요 · 번호는 지도의 카메라 표시와 같아요 · 영상: 국가교통정보센터(ITS){at && ` · 목록 ${at} 기준`}
      </div>
    </div>
  );
}

export function CctvPlayer({ url, name }: { url: string; name: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"loading" | "playing" | "error">("loading");

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    let destroy = () => {};
    let alive = true;
    const fail = () => alive && setState("error");
    const ok = () => alive && setState("playing");
    v.addEventListener("playing", ok);
    v.addEventListener("error", fail);
    // hls.js 우선 (최근 크롬도 HLS 를 '재생 가능'이라 답하지만 이 CCTV 주소는 거부함, 2026-12-20 확인).
    // hls.js 가 안 되는 아이폰 사파리만 기본 재생
    import("hls.js/light").then(({ default: Hls }) => {
      if (!alive) return;
      if (!Hls.isSupported()) {
        if (!v.canPlayType("application/vnd.apple.mpegurl")) return fail();
        v.src = url;
        void v.play().catch(() => {});
        return;
      }
      const hls = new Hls({ lowLatencyMode: false, maxBufferLength: 10 });
      hls.on(Hls.Events.ERROR, (_e, d) => d.fatal && fail());
      hls.loadSource(url);
      hls.attachMedia(v);
      hls.on(Hls.Events.MANIFEST_PARSED, () => void v.play().catch(() => {}));
      destroy = () => hls.destroy();
    }, fail);
    const timer = setTimeout(() => alive && v.readyState < 2 && setState((s) => (s === "loading" ? "error" : s)), 15_000);
    return () => {
      alive = false;
      clearTimeout(timer);
      v.removeEventListener("playing", ok);
      v.removeEventListener("error", fail);
      destroy();
      v.removeAttribute("src");
      v.load();
    };
  }, [url]);

  return (
    <div className="relative mx-3 mb-2.5 aspect-video overflow-hidden rounded-[3px] bg-black">
      <video ref={ref} muted playsInline controls={state === "playing"} aria-label={`${name} 실시간 CCTV`} className="h-full w-full object-contain" />
      {state !== "playing" && (
        <div className="absolute inset-0 flex items-center justify-center px-4 text-center text-[13px] text-white/75">
          {state === "loading" ? "영상 연결 중…" : "지금은 이 CCTV 영상을 불러올 수 없어요. 잠시 뒤 다시 눌러 주세요."}
        </div>
      )}
    </div>
  );
}
