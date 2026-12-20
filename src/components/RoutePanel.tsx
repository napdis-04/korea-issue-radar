"use client";

/**
 * 경로 확인 패널 (2026-12-17 사용자 요청 "출발지와 목적지 검색하면 가는 길 그 사이에 무슨 일이 있는지").
 * 출발·도착을 카카오 장소 검색(/api/places)으로 고르면 카카오 추천 경로(/api/route)를 받아,
 * RadarApp 이 그 길 근처의 오늘 이슈만 지도·목록에 남긴다. 이 패널은 검색 + 요약(거리·시간·분류별 건수)만.
 * 자동완성 목록은 자주 열리고 키보드로 다루므로 움직임 없음. 패널이 열릴 때만 짧게(200ms) 내려옴.
 */

import { useEffect, useId, useRef, useState } from "react";
import { CATEGORIES, CATEGORY_ORDER } from "@/lib/categories";
import { formatDuration, formatKm } from "@/lib/routeMatch";
import type { Category, Issue } from "@/lib/types";

export interface Place {
  name: string;
  address: string;
  category: string;
  lat: number;
  lng: number;
}

export interface RouteData {
  distance: number;
  duration: number;
  path: [number, number][];
  roads: string[];
}

export interface RouteState {
  from: Place;
  to: Place;
  result: RouteData;
}

const MY_PLACE_NAME = "내 위치";

export default function RoutePanel({
  route,
  onRoute,
  hits,
  compact,
  onClose,
  cctvOnly = false,
  onCctvOnly,
}: {
  route: RouteState | null;
  onRoute: (r: RouteState | null) => void;
  /** 경로 위 이슈 (출발지에서 가까운 순) */
  hits: Issue[];
  /** 휴대폰: 경로를 찾으면 한 줄 요약으로 접음 */
  compact: boolean;
  onClose: () => void;
  /** "CCTV만 보기": 이슈 대신 가는 길의 도로 CCTV만 (2026-12-20) */
  cctvOnly?: boolean;
  onCctvOnly?: (v: boolean) => void;
}) {
  const [from, setFrom] = useState<Place | null>(route?.from ?? null);
  const [to, setTo] = useState<Place | null>(route?.to ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [folded, setFolded] = useState(false);
  const reqRef = useRef(0);

  // 출발·도착이 둘 다 정해지면 바로 경로를 찾는다 (따로 누를 단추 없음)
  useEffect(() => {
    if (!from || !to) return;
    if (route && same(route.from, from) && same(route.to, to)) return;
    const req = ++reqRef.current;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(null);
    fetch(`/api/route?o=${from.lat},${from.lng}&d=${to.lat},${to.lng}`)
      .then(async (r) => {
        const data = await r.json().catch(() => null);
        if (req !== reqRef.current) return;
        if (!r.ok || !data?.path) {
          setError(data?.error ?? "경로를 찾지 못했어요.");
          onRoute(null);
          return;
        }
        onRoute({ from, to, result: data as RouteData });
        if (compact) setFolded(true);
      })
      .catch(() => req === reqRef.current && setError("인터넷 연결을 확인해 주세요."))
      .finally(() => req === reqRef.current && setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to]);

  const swap = () => {
    setFrom(to);
    setTo(from);
  };
  const clear = () => {
    reqRef.current++;
    setFrom(null);
    setTo(null);
    setError(null);
    setLoading(false);
    onRoute(null);
  };

  const byCat = CATEGORY_ORDER.map((c) => [c, hits.filter((i) => i.category === c).length] as [Category, number]).filter(([, n]) => n > 0);

  // 휴대폰에서 접힌 상태: 한 줄 요약 (누르면 다시 펼침)
  if (folded && route) {
    return (
      <div className="kir-route-panel absolute inset-x-2 top-2 z-[1050] flex items-center gap-2 rounded-[4px] border border-line bg-panel px-2.5 py-2 text-[13px] text-ink">
        <button onClick={() => setFolded(false)} className="kir-route-press flex min-w-0 flex-1 items-center gap-2 text-left" aria-label="경로 다시 고르기">
          <EndMark kind="from" />
          <span className="min-w-0 truncate font-semibold">{route.from.name}</span>
          <span className="text-mute">→</span>
          <EndMark kind="to" />
          <span className="min-w-0 truncate font-semibold">{route.to.name}</span>
          <span className="ml-auto flex shrink-0 flex-col items-end leading-tight tabular-nums text-ink-2">
            <span>{cctvOnly ? <b className="text-ink">CCTV만</b> : <>이슈 <b className={hits.length ? "text-hot" : ""}>{hits.length}</b></>}</span>
            <span className="text-[11.5px] text-mute">
              {formatKm(route.result.distance / 1000)} · {formatDuration(route.result.duration)}
            </span>
          </span>
        </button>
        <CloseButton onClick={onClose} />
      </div>
    );
  }

  return (
    <section
      aria-label="경로 확인"
      className="kir-route-panel absolute inset-x-2 top-2 z-[1050] rounded-[4px] border border-line bg-panel text-ink sm:inset-x-auto sm:left-3 sm:top-3 sm:w-[352px]"
    >
      <header className="flex items-center justify-between border-b border-line-soft px-3 py-2">
        <h2 className="text-[14px] font-bold">
          경로 확인 <span className="ml-1 text-[12.5px] font-medium text-mute">가는 길에 무슨 일이 있는지</span>
        </h2>
        <CloseButton onClick={onClose} />
      </header>
      <div className="flex gap-2 px-3 pt-2.5">
        <div className="min-w-0 flex-1 space-y-1.5">
          <PlaceInput kind="from" value={from} onChange={setFrom} placeholder="출발지 (예: 서울역)" allowMine />
          <PlaceInput kind="to" value={to} onChange={setTo} placeholder="도착지 (예: 강남역)" />
        </div>
        <button
          onClick={swap}
          disabled={!from && !to}
          className="kir-route-press flex w-8 shrink-0 items-center justify-center rounded-[3px] border border-line text-ink-2 hover:bg-panel-2 disabled:opacity-40"
          aria-label="출발지와 도착지 바꾸기"
          title="출발지 ↔ 도착지"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M7 4v16M7 4 3.5 7.5M7 4l3.5 3.5M17 20V4m0 16-3.5-3.5M17 20l3.5-3.5" />
          </svg>
        </button>
      </div>

      <div className="px-3 pb-3 pt-2.5" aria-live="polite">
        {loading ? (
          <p className="flex items-center gap-2 text-[13px] text-mute">
            <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-line border-t-accent" />
            경로를 찾는 중…
          </p>
        ) : error ? (
          <p className="text-[13px] font-semibold text-warn-ink">{error}</p>
        ) : route ? (
          <>
            <div className="grid grid-cols-3 divide-x divide-line-soft border-y border-line-soft py-1.5 text-center">
              <Stat label="거리" value={formatKm(route.result.distance / 1000)} />
              <Stat label="예상 시간" value={formatDuration(route.result.duration)} />
              <Stat label="가는 길 이슈" value={`${hits.length}건`} hot={hits.length > 0} />
            </div>
            {byCat.length > 0 ? (
              <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12.5px] text-ink-2">
                {byCat.map(([c, n]) => (
                  <li key={c} className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-[1px]" style={{ background: CATEGORIES[c].color }} />
                    {CATEGORIES[c].short} <b className="tabular-nums">{n}</b>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[13px] text-ok-ink">지금 이 길에 알려진 사고·특보가 없어요.</p>
            )}
            {route.result.roads.length > 0 && (
              <p className="mt-1.5 truncate text-[12.5px] text-mute" title={route.result.roads.join(" → ")}>
                {route.result.roads.slice(0, 5).join(" → ")}
                {route.result.roads.length > 5 ? " …" : ""}
              </p>
            )}
            {onCctvOnly && (
              <label className="mt-2 flex cursor-pointer items-center gap-2 border-t border-line-soft pt-2 text-[13px] font-semibold text-ink">
                <input type="checkbox" checked={cctvOnly} onChange={(e) => onCctvOnly(e.target.checked)} className="h-4 w-4 accent-[#f59e0b]" />
                CCTV만 보기
                <span className="font-normal text-mute">가는 길 고속도로·국도 CCTV</span>
              </label>
            )}
            <div className="mt-2 flex items-center justify-between text-[12px] text-mute">
              <span>{cctvOnly ? "목록·지도 번호는 출발지에서 가까운 순서예요" : hits.length > 0 ? "목록은 출발지에서 가까운 순서예요" : "공식 기관 자료 기준"}</span>
              <button onClick={clear} className="kir-route-press rounded-[3px] px-1.5 py-0.5 font-semibold text-accent hover:bg-accent/10">
                다시 고르기
              </button>
            </div>
          </>
        ) : (
          <p className="text-[12.5px] leading-relaxed text-mute">
            두 곳을 고르면 카카오 추천 경로를 따라 사고·통제·특보·재난문자가 있는지 보여 드려요.
          </p>
        )}
      </div>
    </section>
  );
}

function same(a: Place, b: Place) {
  return a.lat === b.lat && a.lng === b.lng && a.name === b.name;
}

function Stat({ label, value, hot }: { label: string; value: string; hot?: boolean }) {
  return (
    <div className="px-1">
      <div className="text-[11.5px] text-mute">{label}</div>
      <div className={`text-[15px] font-bold tabular-nums ${hot ? "text-hot" : "text-ink"}`}>{value}</div>
    </div>
  );
}

function EndMark({ kind }: { kind: "from" | "to" }) {
  return (
    <span
      aria-hidden
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[3px] text-[11px] font-bold text-[#0b1220] ${kind === "from" ? "bg-[#38bdf8]" : "bg-[#fbbf24]"}`}
    >
      {kind === "from" ? "출" : "도"}
    </span>
  );
}

function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="kir-route-press flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] text-ink-2 hover:bg-panel-2" aria-label="경로 확인 닫기" title="닫기 (모든 이슈 다시 보기)">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
    </button>
  );
}

/** 장소 자동완성 입력칸 (combobox). 위·아래 화살표로 고르고 Enter, Esc 로 닫기 */
function PlaceInput({
  kind,
  value,
  onChange,
  placeholder,
  allowMine = false,
}: {
  kind: "from" | "to";
  value: Place | null;
  onChange: (p: Place | null) => void;
  placeholder: string;
  allowMine?: boolean;
}) {
  const [text, setText] = useState(value?.name ?? "");
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Place[]>([]);
  const [active, setActive] = useState(0);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [msg, setMsg] = useState("");
  const listId = useId();
  const boxRef = useRef<HTMLDivElement>(null);

  // 바깥(바꾸기 단추 등)에서 값이 바뀌면 글자도 맞춤
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText(value?.name ?? "");
  }, [value]);

  // 글자를 치면 0.25초 쉬었다가 검색 (치는 동안 매번 부르지 않음)
  const typed = text.trim();
  useEffect(() => {
    if (!open || !typed || typed === value?.name) return;
    let alive = true;
    const t = setTimeout(async () => {
      setStatus("loading");
      try {
        const r = await fetch(`/api/places?q=${encodeURIComponent(typed)}`);
        const data = await r.json().catch(() => null);
        if (!alive) return;
        if (!r.ok) {
          setStatus("error");
          setMsg(data?.error ?? "검색하지 못했어요.");
          setItems([]);
          return;
        }
        setItems(data.places ?? []);
        setActive(0);
        setStatus("idle");
      } catch {
        if (alive) {
          setStatus("error");
          setMsg("인터넷 연결을 확인해 주세요.");
        }
      }
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [typed, open, value?.name]);

  // 바깥을 누르면 닫기
  useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => !boxRef.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", h);
    return () => document.removeEventListener("pointerdown", h);
  }, [open]);

  const showMine = allowMine && !typed && "geolocation" in navigator;
  const options: (Place | "mine")[] = showMine ? ["mine"] : typed && typed !== value?.name ? items : [];

  const choose = (o: Place | "mine") => {
    setOpen(false);
    if (o !== "mine") return onChange(o);
    setStatus("loading");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setStatus("idle");
        onChange({ name: MY_PLACE_NAME, address: "", category: "", lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {
        setStatus("error");
        setMsg("위치를 가져오지 못했어요. 브라우저에서 위치 권한을 허용해 주세요.");
        setOpen(true);
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 },
    );
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      if (options.length) setActive((a) => (a + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
    } else if (e.key === "Enter" && open && options[active]) {
      e.preventDefault();
      choose(options[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const showList = open && (options.length > 0 || status !== "idle" || (typed && typed !== value?.name));

  return (
    <div ref={boxRef} className="relative">
      <div className="flex h-9 items-center gap-2 rounded-[3px] border border-line bg-card pl-1.5 pr-1 focus-within:border-accent">
        <EndMark kind={kind} />
        <input
          role="combobox"
          aria-expanded={!!showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && options[active] ? `${listId}-${active}` : undefined}
          aria-label={kind === "from" ? "출발지" : "도착지"}
          value={text}
          placeholder={placeholder}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            if (value) onChange(null);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
          className="min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none sm:text-[14px] placeholder:text-mute"
          autoComplete="off"
          enterKeyHint="search"
        />
        {text && (
          <button
            onClick={() => {
              setText("");
              onChange(null);
              setOpen(true);
            }}
            className="flex h-6 w-6 items-center justify-center rounded-[3px] text-mute hover:bg-panel-2"
            aria-label={`${kind === "from" ? "출발지" : "도착지"} 지우기`}
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        )}
      </div>
      {showList && (
        <ul id={listId} role="listbox" className="thin-scroll absolute inset-x-0 top-[calc(100%+2px)] z-10 max-h-[min(16rem,calc(100dvh-26.5rem))] overflow-y-auto overscroll-contain rounded-[3px] border border-line bg-card py-0.5">
          {status === "loading" && <li className="px-3 py-2 text-[13px] text-mute">찾는 중…</li>}
          {status === "error" && <li className="px-3 py-2 text-[13px] font-semibold text-warn-ink">{msg}</li>}
          {status === "idle" && options.length === 0 && <li className="px-3 py-2 text-[13px] text-mute">찾는 곳이 없어요. 다른 이름으로 검색해 보세요.</li>}
          {status !== "error" &&
            options.map((o, n) => (
              <li
                key={o === "mine" ? "mine" : `${o.name}-${o.lat}-${o.lng}`}
                id={`${listId}-${n}`}
                role="option"
                aria-selected={n === active}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => choose(o)}
                onPointerMove={() => setActive(n)}
                className={`cursor-pointer border-b border-line-soft px-3 py-1.5 last:border-b-0 ${n === active ? "bg-panel-2" : ""}`}
              >
                {o === "mine" ? (
                  <span className="flex items-center gap-2 text-[13.5px] font-semibold text-accent">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                      <circle cx="12" cy="12" r="3.5" />
                      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
                    </svg>
                    내 위치에서 출발
                  </span>
                ) : (
                  <>
                    <div className="flex items-baseline gap-2">
                      <span className="truncate text-[13.5px] font-semibold text-ink">{o.name}</span>
                      {o.category && <span className="shrink-0 text-[11.5px] text-mute">{o.category}</span>}
                    </div>
                    <div className="truncate text-[12px] text-mute">{o.address}</div>
                  </>
                )}
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
