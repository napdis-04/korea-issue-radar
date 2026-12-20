"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CATEGORIES, CATEGORY_ORDER } from "@/lib/categories";
import { agoLabel, formatDateLabel, formatTime, mainCollectedAt } from "@/lib/format";
import { SOURCES } from "@/lib/sources";
import type { Category, CollectedAt } from "@/lib/types";
import { FlameIcon } from "./CategoryIcon";
import ScoreGuide from "./ScoreGuide";
import InstallButton from "./InstallButton";
import PhoneQR from "./PhoneQR";
import ThemeToggle from "./ThemeToggle";
import type { ViewMode } from "./RadarApp";

interface Props {
  view: ViewMode;
  onView: (v: ViewMode) => void;
  hotOnly: boolean;
  onHotOnly: (v: boolean) => void;
  activeCats: Set<Category>;
  onToggleCat: (c: Category) => void;
  /** 분류 전체 끄기(다 켜져 있을 때) / 전체 켜기 */
  onToggleAllCats: () => void;
  /** 분류별 지금 보이는 이슈 수 (지도 화면만). 0건 분류는 흐리게, 건수는 마우스를 올리면 — 눌러도 아무것도 안 나와 고장처럼 보였음 (2026-12-20). 숫자를 버튼에 붙이면 머리줄이 두 줄로 넘쳐서 뺐음 */
  catCounts?: Partial<Record<Category, number>>;
  dates: string[];
  date: string;
  loadingDate: string | null;
  onDate: (d: string) => void;
  lastCollected?: CollectedAt[];
  refreshError: boolean;
  /** 휴대폰: 날짜를 짧게 (12/2) */
  compact?: boolean;
  /** 하루 재생 중인가 / 켜기·끄기 */
  replaying?: boolean;
  onReplay?: () => void;
  /** 리포트 카드 열기 */
  onReport?: () => void;
}

/** "2026-12-02" → "12/2 (수)" */
function shortDate(date: string): string {
  const [, m, d] = date.split("-");
  const wd = ["일", "월", "화", "수", "목", "금", "토"][new Date(`${date}T12:00:00Z`).getUTCDay()];
  return `${Number(m)}/${Number(d)} (${wd})`;
}

/** 이보다 오래되면 "마지막 수집"을 주황색으로 표시 (수집 주기 5분 + 여유) */
const STALE_MIN = 15;

/** "2026-11-30T21:35:10+09:00" → "21:35" (오늘) / "11/29 21:35" (다른 날) */
function collectedLabel(iso: string, nowMs: number): string {
  const today = new Date(nowMs + 9 * 3600_000).toISOString().slice(0, 10);
  const [, m, d] = iso.slice(0, 10).split("-");
  return iso.slice(0, 10) === today ? formatTime(iso) : `${Number(m)}/${Number(d)} ${formatTime(iso)}`;
}

function LastCollected({ items, refreshError }: { items?: CollectedAt[]; refreshError: boolean }) {
  // 몇 분 전인지 계산용 현재 시각 (1분마다 갱신)
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  // 재난문자·기상특보 중 가장 최근 수집 (도로 정보는 주기가 달라 기준에서 뺀다)
  const main = mainCollectedAt(items);
  const minutes = main ? Math.max(0, Math.floor((nowMs - Date.parse(main)) / 60_000)) : null;
  const stale = minutes !== null && minutes >= STALE_MIN;
  const detail = [
    ...(items ?? []).map((c) => `${SOURCES[c.provider].short}: ${c.at ? collectedLabel(c.at, nowMs) : "기록 없음"}`),
    "",
    "사이트를 보는 사람이 없어도 서버가 15~30분마다 새로 수집하고, 누군가 보고 있으면 재난문자·기상특보는 약 5분마다 수집해요.",
    "국도·시내 도로 돌발과 경찰청 도시 교통(UTIC)은 운영 PC 가 켜져 있을 때만 1시간마다 수집해요.",
  ].join("\n");

  return (
    <a
      href="/status"
      className={`order-8 hidden text-[13px] tabular-nums underline-offset-2 hover:underline sm:inline md:order-none ${refreshError ? "text-hot" : stale ? "text-warn-ink" : "text-mute"}`}
      title={`${detail}

클릭하면 데이터 수집 현황 페이지가 열려요.`}
    >
      {refreshError ? "새로고침 실패 · " : ""}
      {main ? (
        <>
          마지막 수집 {collectedLabel(main, nowMs)}
          {stale && minutes !== null && <> ({agoLabel(minutes)})</>}
        </>
      ) : (
        "수집 기록 없음"
      )}
    </a>
  );
}

export default function TopBar(p: Props) {
  const idx = p.dates.indexOf(p.date); // dates 는 최신순
  const older = p.dates[idx + 1];
  const newer = p.dates[idx - 1];
  // 분류 줄이 화면보다 넓고 아직 끝까지 안 밀었으면 true
  const catRef = useRef<HTMLDivElement>(null);
  const [catMore, setCatMore] = useState(false);
  const updateMore = () => {
    const el = catRef.current;
    if (el) setCatMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
  };
  useEffect(() => {
    const el = catRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setCatMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    // 휴대폰(md 미만)에서는 order 로 줄을 다시 짠다:
    //   1줄 — 로고 · 날짜   2줄 — 지도/통계 · 핫이슈 · 테마/점수   3줄 — 카테고리(옆으로 밀기)
    <header className="flex flex-wrap items-center gap-x-2 gap-y-2 px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] md:gap-x-5 md:px-4 md:py-3">
      {/* 로고 */}
      {/* 지도 화면이 뜨자마자 첫 화면(/)을 미리 받아 오면 휴대폰 데이터에서 지도 그림과 통신을 나눠 씀 → 누를 때만 받음 (2026-12-08) */}
      <Link href="/" prefetch={false} title="첫 화면으로" className="order-1 flex min-w-0 items-center gap-2 md:order-none md:gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[5px] bg-navy">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="12" r="8.5" opacity=".45" />
            <circle cx="12" cy="12" r="4.5" opacity=".75" />
            <path d="M12 12 18 6" />
            <circle cx="12" cy="12" r="1.3" fill="#fff" />
          </svg>
        </div>
        <div className="leading-tight">
          <h1 translate="no" className="truncate text-[15px] font-extrabold tracking-tight text-focus max-[379px]:text-[13px] md:text-[16.5px]">KOREA ISSUE RADAR</h1>
          <div className="hidden items-center gap-1.5 text-[12.5px] text-mute sm:flex">
            <span className="live-dot inline-block h-1.5 w-1.5 rounded-full bg-hot" />
            실시간 재난·안전 이슈 지도
            <span className="ml-1 rounded bg-navy/[0.07] px-1.5 py-px font-semibold text-ink-2">공식 데이터</span>
          </div>
        </div>
      </Link>

      {/* 휴대폰: 여기서 줄 바꿈 */}
      <div className="order-3 h-0 basis-full md:hidden" aria-hidden />

      {/* 뷰 전환 */}
      <div className="kir-ctl order-4 flex rounded-[4px] border border-line bg-panel p-0.5 md:order-none">
        {(
          [
            ["map", "이슈 지도", "지도", "M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5 9 4Z M9 4v13 M15 6.5v13"],
            ["stats", "재난 통계", "통계", "M4 20h16 M7 16.5V11 M12 16.5V6 M17 16.5v-8"],
          ] as const
        ).map(([v, label, short, d]) => (
          <button
            key={v}
            onClick={() => p.onView(v)}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-[3px] px-2.5 py-1.5 text-[14px] md:px-3 font-semibold transition md:text-[14.5px] ${
              p.view === v ? "bg-navy text-white" : "text-ink-2 hover:bg-panel-2"
            }`}
          >
            {/* 휴대폰은 "점수" 버튼 글자가 들어갈 자리를 만들려고 그림을 뺌 (글자만으로 충분) */}
            <svg className="hidden sm:block" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
            <span className="md:hidden">{short}</span>
            <span className="hidden md:inline">{label}</span>
          </button>
        ))}
      </div>

      {/* 카테고리 필터 — 알약 모양 대신 하나로 이어진 계기판식 필터 줄 (2026-12-03 사용자 요청: 둥근 알약은 'AI 티') */}
      {/* PC(1920px 미만)도 한 줄에 다 안 들어가 오른쪽 버튼만 둘째 줄로 떨어져 어수선했음 → 분류 줄을 둘째 줄에 따로 (2026-12-12) */}
      {/* 휴대폰은 오른쪽이 잘려 교통·안보군사가 안 보이는데 밀면 나온다는 표시가 없었음 → 끝까지 밀기 전엔 오른쪽을 흐리게 (2026-12-08) */}
      <div className="relative order-last -mx-3 w-[calc(100%+1.5rem)] md:-mx-1 md:w-full 3xl:order-none 3xl:mx-0 3xl:w-auto">
      <div
        ref={catRef}
        onScroll={updateMore}
        className="no-scrollbar overflow-x-auto px-3 md:px-1 3xl:overflow-visible 3xl:px-0"
      >
        <div className="kir-ctl flex w-max items-stretch divide-x divide-line rounded-[4px] border border-line bg-panel">
          {/* 한 번에 끄기·켜기 → 다 끈 다음 보고 싶은 분류만 켠다 (2026-12-08) */}
          {(() => {
            const allOn = p.activeCats.size === CATEGORY_ORDER.length;
            return (
              <button
                onClick={p.onToggleAllCats}
                className="flex shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 py-[5px] text-[13.5px] font-semibold text-ink-2 transition-colors hover:bg-panel-2"
                title={allOn ? "분류를 한 번에 다 끄기 (그다음 보고 싶은 분류만 켜기)" : "분류를 한 번에 다 켜기"}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  {allOn ? <path d="M5 5h14v14H5Z M9 9l6 6M15 9l-6 6" /> : <path d="M5 5h14v14H5Z M8.5 12.5l2.5 2.5 4.5-5" />}
                </svg>
                {allOn ? "전체 끄기" : "전체 켜기"}
              </button>
            );
          })()}
          {CATEGORY_ORDER.map((c) => {
            const on = p.activeCats.has(c);
            const n = p.catCounts ? (p.catCounts[c] ?? 0) : null;
            const empty = on && n === 0;
            return (
              <button
                key={c}
                onClick={() => p.onToggleCat(c)}
                aria-pressed={on}
                className={`flex shrink-0 items-center gap-1.5 px-2.5 py-[5px] text-[13.5px] transition-colors ${
                  empty ? "font-medium text-mute/70 hover:bg-panel-2" : on ? "font-semibold text-ink hover:bg-panel-2" : "font-medium text-mute/60 hover:bg-panel-2 hover:text-mute"
                }`}
                title={`${CATEGORIES[c].label}${n !== null ? ` ${n}건` : ""}${n === 0 ? " (지금은 없음)" : ""} · 누르면 ${on ? "숨기기" : "보기"}`}
              >
                {/* 켜짐 = 분류색으로 채운 작은 사각형, 꺼짐 = 빈 사각형 */}
                <span
                  className="h-2 w-2 shrink-0 rounded-[1px] border"
                  style={on ? { background: CATEGORIES[c].color, borderColor: CATEGORIES[c].color } : { borderColor: "currentColor" }}
                />
                {CATEGORIES[c].short}
              </button>
            );
          })}
        </div>
      </div>
      {catMore && (
        <div className="pointer-events-none absolute inset-y-0 right-0 flex w-10 items-center justify-end bg-gradient-to-l from-canvas via-canvas/80 to-transparent pr-1 text-mute 3xl:hidden" aria-hidden>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg>
        </div>
      )}
      </div>

      {/* 휴대폰에서는 contents 로 풀어서 각 버튼이 위 order 에 따라 줄을 찾아간다 */}
      <div className="contents md:ml-auto md:flex md:items-center md:gap-3">
        <div className="order-6 ml-auto flex items-center gap-2 md:order-none md:ml-0 md:gap-3">
          <InstallButton />
          <PhoneQR />
          <ThemeToggle />
          <ScoreGuide />
        </div>
        {/* 핫이슈 토글 */}
        <button
          onClick={() => p.onHotOnly(!p.hotOnly)}
          className={`kir-tip kir-ctl order-5 flex items-center gap-1.5 whitespace-nowrap rounded-[4px] border px-2.5 py-1.5 text-[13.5px] md:px-3 font-semibold transition md:order-none md:gap-2 md:text-[14.5px] ${
            p.hotOnly ? "border-hot bg-hot text-white" : "border-line bg-panel text-ink-2 hover:border-hot/50"
          }`}
          aria-pressed={p.hotOnly}
          data-tip={p.hotOnly ? "모든 이슈 다시 보기" : "8.5점 이상 급한 이슈만 보기"}
        >
          <FlameIcon size={14} className={p.hotOnly ? "text-white" : "text-hot"} />
          {/* 좁은 휴대폰(갤럭시 360~412px)에선 "HOT" 만 — 둘째 줄(지도/통계 · 핫이슈 · 설치·테마·점수)이 한 줄에 들어가게 (2026-12-20) */}
          <span className="tracking-wide">
            HOT<span className="max-[419px]:hidden"> ISSUE</span>
          </span> <span className={`hidden text-[12.5px] font-medium sm:inline ${p.hotOnly ? "text-white/80" : "text-mute"}`}>8.5+</span>
        </button>

        {/* 날짜 아카이브 (통계 화면은 자기 기간 버튼을 쓰므로 숨김) */}
        <div className={`kir-ctl order-2 ml-auto shrink-0 items-center overflow-hidden rounded-[4px] border border-line bg-panel md:order-none md:ml-0 ${p.view === "stats" ? "hidden" : "flex"}`}>
          <button disabled={!older} onClick={() => older && p.onDate(older)} className="px-2 py-1.5 text-ink-2 disabled:opacity-30" aria-label="이전 날짜">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m15 5-7 7 7 7" /></svg>
          </button>
          <select
            value={p.date}
            onChange={(e) => p.onDate(e.target.value)}
            className="cursor-pointer appearance-none bg-transparent px-0.5 py-1.5 text-center text-[13.5px] font-semibold text-ink md:px-1 md:text-[14.5px]"
          >
            {p.dates.map((d, i) => (
              <option key={d} value={d}>
                {p.compact ? (i === 0 ? `오늘 ${shortDate(d)}` : shortDate(d)) : `${formatDateLabel(d)}${i === 0 ? " · 오늘" : ""}`}
              </option>
            ))}
          </select>
          <button disabled={!newer} onClick={() => newer && p.onDate(newer)} className="px-2 py-1.5 text-ink-2 disabled:opacity-30" aria-label="다음 날짜">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m9 5 7 7-7 7" /></svg>
          </button>
          {/* 하루 재생: 고른 날짜를 0시부터 지도에서 재생 (2026-12-12) */}
          {/* 휴대폰은 머리줄이 한 줄 더 늘어서 지도 설정 메뉴로 (MapView) */}
          {p.onReplay && (
            <button
              onClick={p.onReplay}
              aria-pressed={!!p.replaying}
              title="하루 재생: 이 날짜를 0시부터 지도에서 재생"
              aria-label="하루 재생"
              className={`hidden items-center gap-1 self-stretch border-l border-line px-2.5 text-[13px] md:flex font-semibold transition ${p.replaying ? "bg-navy text-white" : "text-ink-2 hover:bg-panel-2"}`}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M7 4.5v15l12.5-7.5z" /></svg>
              {/* 머리줄이 한 줄을 넘지 않게 글자는 아주 넓은 화면에서만 (나머지는 그림 + 마우스 올리면 설명) */}
              <span className="hidden min-[2000px]:inline">하루 재생</span>
            </button>
          )}
        </div>
        {/* 오늘의 재난 리포트 카드 (2026-12-12) */}
        {p.onReport && p.view === "map" && (
          <button
            onClick={p.onReport}
            data-tip="리포트 카드 (그림 저장·공유)"
            aria-label="리포트 카드: 이 날짜 상황을 그림 한 장으로 (저장·공유)"
            className="kir-tip kir-ctl order-3 hidden items-center gap-1.5 self-stretch whitespace-nowrap md:flex rounded-[4px] border border-line bg-panel px-2.5 py-1.5 text-[13.5px] font-semibold text-ink-2 transition hover:bg-panel-2 md:order-none md:text-[14.5px]"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 5h16v14H4Z M4 15l4.5-4 3.5 3 3-2.5L20 15" /></svg>
            <span className="hidden min-[2000px]:inline">리포트</span>
          </button>
        )}
        {p.loadingDate ? (
          <span className="order-8 text-[13.5px] text-mute md:order-none">불러오는 중…</span>
        ) : (
          // 지도 화면에선 관제 피드(LIVE)에 더 크게 나오므로 여기선 통계 화면에서만 (2026-12-20: 1280px 노트북에서 이 글자 때문에 머리 막대가 세 줄이 됐음)
          p.view === "stats" && <LastCollected items={p.lastCollected} refreshError={p.refreshError} />
        )}
      </div>
    </header>
  );
}
