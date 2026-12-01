"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CATEGORIES, CATEGORY_ORDER } from "@/lib/categories";
import { formatDateLabel, formatTime } from "@/lib/format";
import { SOURCES } from "@/lib/sources";
import type { Category, CollectedAt } from "@/lib/types";
import { CategoryIcon, FlameIcon } from "./CategoryIcon";
import ScoreGuide from "./ScoreGuide";
import ThemeToggle from "./ThemeToggle";
import type { ViewMode } from "./RadarApp";

interface Props {
  view: ViewMode;
  onView: (v: ViewMode) => void;
  hotOnly: boolean;
  onHotOnly: (v: boolean) => void;
  activeCats: Set<Category>;
  onToggleCat: (c: Category) => void;
  dates: string[];
  date: string;
  loadingDate: string | null;
  onDate: (d: string) => void;
  lastCollected?: CollectedAt[];
  refreshError: boolean;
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
  const main = (items ?? [])
    .filter((c) => (c.provider === "safetydata_sms" || c.provider === "kma_warning") && c.at)
    .map((c) => c.at!)
    .sort()
    .at(-1);
  const minutes = main ? Math.max(0, Math.floor((nowMs - Date.parse(main)) / 60_000)) : null;
  const stale = minutes !== null && minutes >= STALE_MIN;
  const detail = [
    ...(items ?? []).map((c) => `${SOURCES[c.provider].short}: ${c.at ? collectedLabel(c.at, nowMs) : "기록 없음"}`),
    "",
    "사이트를 보는 사람이 있으면 재난문자·기상특보는 약 5분, 고속도로는 10분마다 새로 수집해요.",
    "국도·시내 도로 돌발과 경찰청 도시 교통(UTIC)은 운영 PC 가 켜져 있을 때 1시간마다 수집해요.",
  ].join("\n");

  return (
    <a
      href="/status"
      className={`hidden text-[13px] tabular-nums underline-offset-2 hover:underline sm:inline ${refreshError ? "text-hot" : stale ? "text-warn-ink" : "text-mute"}`}
      title={`${detail}

클릭하면 데이터 수집 현황 페이지가 열려요.`}
    >
      {refreshError ? "새로고침 실패 · " : ""}
      {main ? (
        <>
          마지막 수집 {collectedLabel(main, nowMs)}
          {stale && minutes !== null && <> ({minutes >= 60 ? `${Math.floor(minutes / 60)}시간 전` : `${minutes}분 전`})</>}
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

  return (
    <header className="flex flex-wrap items-center gap-x-5 gap-y-2 px-3 py-2.5 md:px-4 md:py-3">
      {/* 로고 */}
      <Link href="/" title="첫 화면으로" className="flex items-center gap-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="12" r="8.5" opacity=".45" />
            <circle cx="12" cy="12" r="4.5" opacity=".75" />
            <path d="M12 12 18 6" />
            <circle cx="12" cy="12" r="1.3" fill="#fff" />
          </svg>
        </div>
        <div className="leading-tight">
          <div className="text-[16.5px] font-extrabold tracking-tight text-focus">KOREA ISSUE RADAR</div>
          <div className="hidden items-center gap-1.5 text-[12.5px] text-mute sm:flex">
            <span className="live-dot inline-block h-1.5 w-1.5 rounded-full bg-hot" />
            실시간 재난·안전 이슈 지도
            <span className="ml-1 rounded bg-navy/[0.07] px-1.5 py-px font-semibold text-ink-2">공식 데이터</span>
          </div>
        </div>
      </Link>

      {/* 뷰 전환 */}
      <div className="flex rounded-lg border border-line bg-panel p-0.5 shadow-sm">
        {(
          [
            ["map", "이슈 지도", "M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5 9 4Z M9 4v13 M15 6.5v13"],
            ["mindmap", "마인드맵", "M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z M5 4.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z M19 4.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z M12 18a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z M6.7 7.6 10 10.5 M17.3 7.6 14 10.5 M12 14.5V18"],
          ] as const
        ).map(([v, label, d]) => (
          <button
            key={v}
            onClick={() => p.onView(v)}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[14.5px] font-semibold transition ${
              p.view === v ? "bg-navy text-white shadow-sm" : "text-ink-2 hover:bg-panel-2"
            }`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
            {label}
          </button>
        ))}
      </div>

      {/* 카테고리 필터 */}
      <div className="thin-scroll order-last -mx-1 flex w-full items-center gap-1.5 overflow-x-auto px-1 pb-0.5 lg:order-none lg:mx-0 lg:w-auto lg:flex-wrap lg:overflow-visible lg:px-0 lg:pb-0">
        {CATEGORY_ORDER.map((c) => {
          const on = p.activeCats.has(c);
          return (
            <button
              key={c}
              onClick={() => p.onToggleCat(c)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[13.5px] font-medium transition ${
                on ? "border-line bg-panel text-ink shadow-sm" : "border-transparent bg-transparent text-mute/70 line-through"
              }`}
              title={CATEGORIES[c].label}
            >
              <CategoryIcon category={c} size={12} color={on ? undefined : "#98a2b3"} />
              {CATEGORIES[c].short}
            </button>
          );
        })}
      </div>

      <div className="ml-auto flex items-center gap-2 md:gap-3">
        <ThemeToggle />
        <ScoreGuide />
        {/* 핫이슈 토글 */}
        <button
          onClick={() => p.onHotOnly(!p.hotOnly)}
          className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-[14.5px] font-semibold shadow-sm transition ${
            p.hotOnly ? "border-hot bg-hot text-white" : "border-line bg-panel text-ink-2 hover:border-hot/50"
          }`}
          aria-pressed={p.hotOnly}
        >
          <FlameIcon size={14} className={p.hotOnly ? "text-white" : "text-hot"} />
          핫이슈만 <span className={`hidden text-[12.5px] font-medium sm:inline ${p.hotOnly ? "text-white/80" : "text-mute"}`}>8.5+</span>
        </button>

        {/* 날짜 아카이브 */}
        <div className="flex items-center rounded-lg border border-line bg-panel shadow-sm">
          <button disabled={!older} onClick={() => older && p.onDate(older)} className="px-2 py-1.5 text-ink-2 disabled:opacity-30" aria-label="이전 날짜">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m15 5-7 7 7 7" /></svg>
          </button>
          <select
            value={p.date}
            onChange={(e) => p.onDate(e.target.value)}
            className="cursor-pointer appearance-none bg-transparent px-1 py-1.5 text-center text-[14.5px] font-semibold text-ink outline-none"
          >
            {p.dates.map((d, i) => (
              <option key={d} value={d}>
                {formatDateLabel(d)}{i === 0 ? " · 오늘" : ""}
              </option>
            ))}
          </select>
          <button disabled={!newer} onClick={() => newer && p.onDate(newer)} className="px-2 py-1.5 text-ink-2 disabled:opacity-30" aria-label="다음 날짜">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="m9 5 7 7-7 7" /></svg>
          </button>
        </div>
        {p.loadingDate ? (
          <span className="text-[13.5px] text-mute">불러오는 중…</span>
        ) : (
          <LastCollected items={p.lastCollected} refreshError={p.refreshError} />
        )}
      </div>
    </header>
  );
}
