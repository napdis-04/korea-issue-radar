"use client";

// 재난 통계 분석 (2026-12-03, 마인드맵 대신). 지도·타임라인과 같은 이슈(예방·홍보·시험 문자 제외)를 기간별로 센다.
// 그래프는 라이브러리 없이 div/SVG — 막대마다 실제 숫자를 붙이고, 마우스를 올리면 자세한 값(title).
// 들어올 때 막대는 0에서 자라고 도넛은 12시 방향부터 시계 방향으로 채워짐 (2026-12-12 사용자 요청, globals.css .kir-grow-*).
// 자료를 새로 받을 때마다(기간 바꿈) 다시 재생. 막대 사이 시간차는 짧게, 움직임 줄이기 설정이면 안 움직임.

import { useEffect, useId, useMemo, useState } from "react";
import { CATEGORIES, CATEGORY_ORDER } from "@/lib/categories";
import { HOT_THRESHOLD, type Category, type Provider } from "@/lib/types";
import type { StatsData, StatsRow } from "@/lib/stats";
import { isLightAir, isMinorTraffic, kindGroup } from "@/lib/statsFilters";
import { isSmallSpike, isSpike, ratioText, usualText, type AnomalyResult } from "@/lib/anomaly";

const RANGES = [
  { days: 1, label: "오늘" },
  { days: 7, label: "최근 7일" },
  { days: 30, label: "최근 30일" },
  { days: 0, label: "전체" },
] as const;

/** 출처 → 기관 (사이트 소개의 "기관 7곳") */
// 색 규칙 (2026-12-03 사용자 요청: 서로 상관없는 그래프가 같은 색이라 헷갈림)
//  · 분류 색(CATEGORIES)은 "분류"를 뜻할 때만 — 분류별 막대, 일별 쌓은 막대
//  · 기관 도넛은 기관이 주로 내는 분류의 색 (아래 AGENCIES)
//  · 나머지 그래프는 그래프마다 다른 색, 분류 색과도 안 겹치게 (globals.css :root):
//    지역 순위 = 남색, 유형 순위 = 올리브, 시간대 = 하늘(가장 많은 때 진하게), 점수 분포 = 노랑→진홍 (2026-12-03 다 회색은 싫다고 해서 다시 칠함)
// 기관 도넛은 사용자 요청(2026-12-03)으로 처음처럼 그 기관이 주로 내는 분류의 색:
// 행안부=재난·사고, 기상청=기상, 에어코리아=미세먼지, 도로공사·국가교통정보센터=교통(밝기 차이), UTIC=집회·행사, 홍수통제소=홍수
const AGENCIES: { name: string; providers: Provider[]; color: string }[] = [
  { name: "행정안전부", providers: ["safetydata_sms"], color: CATEGORIES.disaster.color },
  { name: "기상청", providers: ["kma_warning", "kma_earthquake"], color: CATEGORIES.weather.color },
  { name: "에어코리아", providers: ["airkorea_dust", "airkorea_air"], color: CATEGORIES.dust.color },
  { name: "한국도로공사", providers: ["ex_incident"], color: CATEGORIES.traffic.color },
  { name: "국가교통정보센터", providers: ["its_incident"], color: "#3E8FC2" },
  { name: "경찰청 UTIC", providers: ["utic_incident"], color: CATEGORIES.rally.color },
  { name: "한강홍수통제소", providers: ["hrfco_flood"], color: CATEGORIES.flood.color },
];
const SOURCE_NAME: Partial<Record<Provider, string>> = {
  safetydata_sms: "재난문자",
  kma_warning: "기상특보",
  its_incident: "국도 돌발",
  ex_incident: "고속도로 돌발",
  utic_incident: "도시 교통(UTIC)",
  airkorea_air: "대기질",
};

const SCORE_BANDS = [
  { label: "낮음 · 4 미만", min: 0, max: 4 },
  { label: "보통 · 4~5.4", min: 4, max: 5.5 },
  { label: "관심 · 5.5~6.9", min: 5.5, max: 7 },
  { label: "높음 · 7~8.4", min: 7, max: HOT_THRESHOLD },
  { label: "위험 · 8.5 이상", min: HOT_THRESHOLD, max: 99 },
];

const WD = ["일", "월", "화", "수", "목", "금", "토"];
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const wd = (d: string) => WD[new Date(`${d}T12:00:00Z`).getUTCDay()];
const fmt = (n: number) => n.toLocaleString("ko-KR");


function countBy<K extends string>(rows: StatsRow[], key: (r: StatsRow) => K | null): [K, number][] {
  const m = new Map<K, number>();
  for (const r of rows) {
    const k = key(r);
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"));
}

export default function StatsView({ activeCats, hotOnly }: { activeCats: Set<Category>; hotOnly: boolean }) {
  const [days, setDays] = useState<number>(7);
  const [data, setData] = useState<StatsData | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "fail">("loading");
  // 새 자료를 받을 때마다 +1 → 그래프 묶음을 새로 그려 자라는 애니메이션을 다시 재생
  const [loadId, setLoadId] = useState(0);

  useEffect(() => {
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState("loading");
    fetch(`/api/stats?days=${days}`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<StatsData>) : Promise.reject()))
      .then((d) => {
        if (!alive) return;
        setData(d);
        setLoadId((n) => n + 1);
        setState("ok");
      })
      .catch(() => alive && setState("fail"));
    return () => {
      alive = false;
    };
  }, [days]);

  const rows = useMemo(
    () => (data?.rows ?? []).filter((r) => activeCats.has(r.c) && (!hotOnly || r.v >= HOT_THRESHOLD)),
    [data, activeCats, hotOnly],
  );
  // 모든 통계는 대기질 '나쁨'을 빼고 '매우나쁨'만 센다 (2026-12-03 사용자 요청: 유형별 → 분류별·기관별 → 일별 → 전부로 맞춤). 지도는 그대로
  const counted = useMemo(() => rows.filter((r) => !isLightAir(r) && !isMinorTraffic(r)), [rows]);
  const lightAir = useMemo(() => rows.filter(isLightAir).length, [rows]);
  const minorTraffic = useMemo(() => rows.filter(isMinorTraffic).length, [rows]);
  const filtered = activeCats.size < CATEGORY_ORDER.length || hotOnly;
  // 유형별 막대는 그 유형이 가장 많이 속한 분류의 색 (2026-12-18 점검: 지도·범례와 같은 색 체계로)
  const kindColor = useMemo(() => {
    const by = new Map<string, Map<Category, number>>();
    for (const r of counted) {
      const k = kindGroup(r.k);
      const m = by.get(k) ?? new Map<Category, number>();
      m.set(r.c, (m.get(r.c) ?? 0) + 1);
      by.set(k, m);
    }
    const out = new Map<string, string>();
    for (const [k, m] of by) out.set(k, CATEGORIES[[...m].sort((a, b) => b[1] - a[1])[0][0]].color);
    return out;
  }, [counted]);

  return (
    <div className="thin-scroll h-full overflow-y-auto overscroll-contain bg-panel-2">
      <div className="mx-auto flex max-w-[1500px] flex-col gap-3 p-3 md:p-4">
        {/* 제목 · 기간 */}
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div>
            <h2 className="text-[19px] font-bold tracking-tight text-ink md:text-[21px]">재난 통계 분석</h2>
            <p className="mt-0.5 text-[12.5px] text-mute md:text-[13px]">
              {data && data.dates.length > 0 ? `${md(data.dates[0])}(${wd(data.dates[0])}) ~ ${md(data.dates.at(-1)!)}(${wd(data.dates.at(-1)!)}) · ${data.dates.length}일` : "기간 불러오는 중"}
              {" · "}공식 기관 자료로 만든 이슈 기준 (예방·홍보·시험 문자 제외)
              {filtered && <span className="font-semibold text-warn-ink"> · 위쪽 필터 적용 중</span>}
            </p>
          </div>
          <div className="flex rounded-[4px] border border-line bg-panel p-0.5" role="group" aria-label="기간">
            {RANGES.map((r) => (
              <button
                key={r.days}
                onClick={() => setDays(r.days)}
                aria-pressed={days === r.days}
                className={`rounded-[3px] px-2.5 py-1 text-[13px] font-semibold transition md:px-3 ${days === r.days ? "bg-navy text-white" : "text-ink-2 hover:bg-panel-2"}`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {state === "fail" && !data ? (
          <Panel className="py-16 text-center text-[14px] text-mute">통계를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</Panel>
        ) : !data ? (
          // 빈 칸 하나 대신 실제 배치와 비슷한 회색 칸 (2026-12-20)
          <div className="grid animate-pulse gap-3 lg:grid-cols-12" role="status" aria-label="통계를 계산하는 중">
            <div className="h-40 rounded-[4px] bg-line/70 lg:col-span-12" />
            <div className="h-56 rounded-[4px] bg-line/70 lg:col-span-7" />
            <div className="h-56 rounded-[4px] bg-line/70 lg:col-span-5" />
          </div>
        ) : (
          <div key={loadId} className={`grid gap-3 transition-opacity lg:grid-cols-12 ${state === "loading" ? "opacity-50" : ""}`}>
            <Anomaly activeCats={activeCats} />
            <div className="flex flex-col gap-3 lg:col-span-7">
              <Overview rows={counted} days={data.dates.length} lightAir={lightAir} minorTraffic={minorTraffic} />
              <div className="grid gap-3 sm:grid-cols-2">
                <Ranking title="지역별 이슈" note="시·군·구 · 위치가 시·도로 시작하는 이슈" items={countBy(counted, (r) => r.g)} color="var(--chart-region)" />
                <Ranking
                  title="유형별 이슈"
                  note="재난 종류"
                  items={countBy(counted, (r) => kindGroup(r.k))}
                  color="var(--chart-kind)"
                  colorOf={(name) => kindColor.get(name)}
                />
              </div>
            </div>
            <div className="flex flex-col gap-3 lg:col-span-5">
              <Daily rows={counted} dates={data.dates} firstSeen={data.firstSeen} />
              <Hourly rows={counted} />
              <Scores rows={counted} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** 애니메이션 시작을 늦출 시간 (globals.css 의 --d) */
const delay = (ms: number) => ({ "--d": `${Math.round(ms)}ms` }) as React.CSSProperties;

function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-[4px] border border-line bg-panel ${className}`}>{children}</section>;
}

function Title({ children, note }: { children: React.ReactNode; note?: string }) {
  return (
    <div className="mb-3 flex items-baseline gap-2">
      <h3 className="text-[14.5px] font-bold text-ink">{children}</h3>
      {note && <span className="truncate text-[12px] text-mute">{note}</span>}
    </div>
  );
}

/** 큰 숫자 · 분류별 막대 · 기관별 도넛 */
function Overview({ rows, days, lightAir, minorTraffic }: { rows: StatsRow[]; days: number; lightAir: number; minorTraffic: number }) {
  const total = rows.length;
  const hot = rows.filter((r) => r.v >= HOT_THRESHOLD).length;
  const avg = total ? rows.reduce((s, r) => s + r.v, 0) / total : 0;
  const cats = CATEGORY_ORDER.map((c) => [c, rows.filter((r) => r.c === c).length] as const);
  const catMax = Math.max(1, ...cats.map(([, n]) => n));
  const agencies = AGENCIES.map((a) => ({ ...a, n: rows.filter((r) => a.providers.includes(r.p)).length }))
    .filter((a) => a.n > 0)
    .sort((a, b) => b.n - a.n);

  return (
    <Panel className="grid gap-5 p-4 sm:grid-cols-[auto_1fr] xl:grid-cols-[auto_1fr_auto]">
      <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-1 sm:content-start">
        <Kpi label="전체 이슈" value={fmt(total)} unit="건" />
        <Kpi label="하루 평균" value={(total / Math.max(1, days)).toFixed(1)} unit="건" />
        <Kpi label="긴급 (8.5점 이상)" value={fmt(hot)} unit="건" hot={hot > 0} />
        <Kpi label="평균 위험 점수" value={avg.toFixed(1)} unit="점" />
      </div>

      <div className="min-w-0">
        <Title>분류별 이슈</Title>
        <div className="flex flex-col gap-1.5">
          {cats.map(([c, n], i) => (
            <div key={c} className="grid grid-cols-[4.8rem_1fr] items-center gap-2 text-[13px]" title={`${CATEGORIES[c].label} ${fmt(n)}건 (${total ? Math.round((n / total) * 100) : 0}%)`}>
              <span className="truncate font-medium text-ink-2">{CATEGORIES[c].short}</span>
              <div className="flex items-center gap-2">
                <div className="kir-grow-x h-[18px] rounded-[2px]" style={{ width: `${(n / catMax) * 100}%`, minWidth: n ? 3 : 0, background: CATEGORIES[c].color, ...delay(i * 60) }} />
                <span className="kir-fade-in shrink-0 font-semibold tabular-nums text-ink" style={delay(i * 60 + 450)}>{fmt(n)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="sm:col-span-2 xl:col-span-1">
        <Title>기관별 비율</Title>
        <div className="flex items-center gap-4">
          <Donut parts={agencies.map((a) => ({ n: a.n, color: a.color, label: a.name }))} total={total} />
          <ul className="flex flex-col gap-1 text-[12.5px]">
            {agencies.map((a) => (
              <li key={a.name} className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="h-2 w-2 shrink-0 rounded-[1px]" style={{ background: a.color }} />
                <span className="text-ink-2">{a.name}</span>
                <span className="ml-auto pl-2 font-semibold tabular-nums text-ink">{fmt(a.n)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {lightAir > 0 && (
        <p className="text-[12px] text-mute sm:col-span-2 xl:col-span-3">{`이 화면의 모든 숫자는 미세먼지를 '매우나쁨'·주의보만 셈 — 대기질 '나쁨' ${fmt(lightAir)}건은 가벼운 일이라 뺐어요 (지도에는 그대로 나와요)`}</p>
      )}
      {minorTraffic > 0 && (
        <p className="text-[12px] text-mute sm:col-span-2 xl:col-span-3">{`교통은 실제 교통사고만 셈 — 도로 노면 날씨 안내(강우·안개 등)와 차 고장·장애물 ${fmt(minorTraffic)}건은 뺐어요 (지도에는 그대로 나와요)`}</p>
      )}
    </Panel>
  );
}

function Kpi({ label, value, unit, hot = false }: { label: string; value: string; unit: string; hot?: boolean }) {
  return (
    <div>
      <div className="text-[12.5px] font-medium text-mute">{label}</div>
      <div className={`text-[28px] font-bold leading-tight tabular-nums tracking-tight ${hot ? "text-hot" : "text-ink"}`}>
        {value}
        <span className="ml-0.5 text-[14px] font-semibold text-mute">{unit}</span>
      </div>
    </div>
  );
}

function Donut({ parts, total }: { parts: { n: number; color: string; label: string }[]; total: number }) {
  const R = 38;
  const C = 2 * Math.PI * R;
  // 조각마다 시작 위치(누적 길이)를 미리 계산 — 조각 사이 1px 틈
  const starts = parts.map((_, i) => parts.slice(0, i).reduce((s, q) => s + (q.n / Math.max(1, total)) * C, 0));
  // 조각 전체를 가리는 고리(mask)를 12시부터 시계 방향으로 걷어 내며 채움
  const maskId = `kir-donut-${useId().replace(/[^\w-]/g, "")}`;
  return (
    <svg width="104" height="104" viewBox="0 0 104 104" className="shrink-0" role="img" aria-label="기관별 비율">
      <defs>
        <mask id={maskId}>
          <circle
            cx="52"
            cy="52"
            r={R}
            fill="none"
            stroke="#fff"
            strokeWidth="18"
            strokeDasharray={C}
            transform="rotate(-90 52 52)"
            className="kir-donut-sweep"
            style={{ "--len": C } as React.CSSProperties}
          />
        </mask>
      </defs>
      <circle cx="52" cy="52" r={R} fill="none" stroke="var(--color-line-soft)" strokeWidth="16" />
      <g mask={`url(#${maskId})`}>
      {parts.map((p, i) => {
        const len = (p.n / Math.max(1, total)) * C;
        return (
          <circle
            key={p.label}
            cx="52"
            cy="52"
            r={R}
            fill="none"
            stroke={p.color}
            strokeWidth="16"
            strokeDasharray={`${Math.max(0, len - 1)} ${C}`}
            strokeDashoffset={-starts[i]}
            transform="rotate(-90 52 52)"
          >
            <title>{`${p.label} ${fmt(p.n)}건 (${Math.round((p.n / Math.max(1, total)) * 100)}%)`}</title>
          </circle>
        );
      })}
      </g>
      <text x="52" y="50" textAnchor="middle" className="fill-ink text-[15px] font-bold">{fmt(total)}</text>
      <text x="52" y="65" textAnchor="middle" className="fill-mute text-[10.5px]">건</text>
    </svg>
  );
}

/** 가로 막대 순위 (상위 15) */
/** 순위 목록. 10위까지 (2026-12-18 점검: 15위면 왼쪽 칸이 오른쪽보다 훨씬 길어 아래가 비었음) */
const RANK_MAX = 10;
function Ranking({ title, note, items, color, colorOf, footnote }: { title: string; note: string; items: [string, number][]; color: string; colorOf?: (name: string) => string | undefined; footnote?: string }) {
  const top = items.slice(0, RANK_MAX);
  const max = Math.max(1, ...top.map(([, n]) => n));
  return (
    <Panel className="p-4">
      <Title note={note}>{title}</Title>
      {top.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-mute">해당 이슈가 없어요</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {/* 상위 1~3위 하이라이트 (2026-12-03 사용자 요청): 그래프 색으로 칠한 네모 순위, 굵은 글씨, 옅게 깐 바탕, 굵은 막대.
              4위부터는 막대를 흐리게 해서 상위가 먼저 보이게. 색 줄무늬·알약 모양은 쓰지 않음 */}
          {top.map(([name, n], i) => {
            const hi = i < 3;
            const c = colorOf?.(name) ?? color;
            return (
              <li
                key={name}
                title={`${name} ${fmt(n)}건`}
                className={hi ? "-mx-1.5 rounded-[3px] px-1.5 py-1" : ""}
                style={hi ? { background: `color-mix(in srgb, ${c} 9%, transparent)` } : undefined}
              >
                <div className="flex items-center gap-2 text-[13px]">
                  {hi ? (
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] text-[12px] font-bold tabular-nums text-panel" style={{ background: c }}>
                      {i + 1}
                    </span>
                  ) : (
                    <span className="w-5 shrink-0 text-right font-semibold tabular-nums text-mute">{i + 1}</span>
                  )}
                  <span className={`min-w-0 flex-1 truncate text-ink ${hi ? "text-[13.5px] font-bold" : "font-medium"}`}>{name}</span>
                  <span className={`shrink-0 tabular-nums text-ink ${hi ? "text-[14px] font-extrabold" : "font-semibold"}`}>{fmt(n)}</span>
                </div>
                <div
                  className={`kir-grow-x ml-7 mt-1 rounded-[1px] ${hi ? "h-[7px]" : "h-[5px]"}`}
                  style={{ width: `calc((100% - 1.75rem) * ${n / max})`, minWidth: 3, background: c, opacity: hi ? 1 : 0.55, ...delay(i * 45) }}
                />
              </li>
            );
          })}
        </ol>
      )}
      {items.length > RANK_MAX && <p className="mt-3 text-right text-[12px] text-mute">외 {items.length - RANK_MAX}곳·종류</p>}
      {footnote && <p className="mt-2 text-[12px] text-mute">{footnote}</p>}
    </Panel>
  );
}

/** 세로 막대 공통 (막대 위 숫자, 아래 이름) */
function Columns({
  cols,
  height = 120,
  labelEvery = 1,
  markers = {},
}: {
  cols: { key: string; label: string; total: number; parts?: { n: number; color: string; name: string }[]; color?: string; tip: string }[];
  height?: number;
  labelEvery?: number;
  /** 막대 key → 그 위에 붙일 표시 (자료 추가일) */
  markers?: Record<string, string>;
}) {
  const max = Math.max(1, ...cols.map((c) => c.total));
  const dense = cols.length > 16;
  // 막대 사이 시간차: 막대가 많아도 전체가 0.65초 안에 다 출발하게
  const step = Math.min(60, 650 / Math.max(1, cols.length));
  return (
    <div className="flex items-end gap-[3px]" style={{ height: height + 34 }}>
      {cols.map((c, i) => (
        <div key={c.key} className="relative flex min-w-0 flex-1 flex-col items-center justify-end" title={c.tip}>
          {markers[c.key] && <span className="text-[10px] font-bold leading-none text-warn-ink" aria-hidden>▼</span>}
          {(!dense || c.total === max) && c.total > 0 && <span className="kir-fade-in relative mb-0.5 text-[11px] font-semibold tabular-nums text-ink-2" style={delay(i * step + 500)}>{c.total}</span>}
          <div className="kir-grow-y relative flex w-full flex-col-reverse overflow-hidden rounded-t-[2px]" style={{ height: (c.total / max) * height, minHeight: c.total ? 2 : 0, ...delay(i * step) }}>
            {c.parts ? c.parts.map((p) => <div key={p.name} style={{ height: `${(p.n / c.total) * 100}%`, background: p.color }} />) : <div className="h-full" style={{ background: c.color }} />}
          </div>
          <span className={`mt-1 h-[14px] text-[11px] tabular-nums text-mute ${i % labelEvery === 0 ? "" : "invisible"}`}>{c.label}</span>
        </div>
      ))}
    </div>
  );
}

function Daily({ rows, dates, firstSeen }: { rows: StatsRow[]; dates: string[]; firstSeen: Partial<Record<Provider, string>> }) {
  const byDay = new Map(dates.map((d) => [d, [] as StatsRow[]]));
  for (const r of rows) byDay.get(r.d)?.push(r);
  // 보이는 기간 중간에 새로 들어온 자료 → 그날 막대 위에 ▼ + 아래 설명 (늘어난 게 사고가 아니라 자료 종류임을 알리기)
  const added = Object.entries(firstSeen)
    .filter(([, d]) => d && d > dates[0] && d <= dates.at(-1)!)
    .map(([p, d]) => ({ p: p as Provider, d: d! }))
    .sort((a, b) => a.d.localeCompare(b.d));
  const markers: Record<string, string> = {};
  for (const a of added) markers[a.d] = a.d;
  const cols = dates.map((d) => {
    const list = byDay.get(d) ?? [];
    const parts = CATEGORY_ORDER.map((c) => ({ name: c, n: list.filter((r) => r.c === c).length, color: CATEGORIES[c].color })).filter((p) => p.n > 0);
    const tip = [`${md(d)}(${wd(d)}) ${fmt(list.length)}건`, ...parts.map((p) => `${CATEGORIES[p.name as Category].short} ${p.n}`)].join("\n");
    return { key: d, label: md(d), total: list.length, parts, tip };
  });
  return (
    <Panel className="p-4">
      <Title note="분류 색으로 쌓은 막대">일별 이슈</Title>
      {dates.length === 1 ? (
        <p className="py-6 text-center text-[13px] text-mute">하루만 고르면 일별 그래프 대신 아래 시간대별을 보세요</p>
      ) : (
        <Columns cols={cols} height={170} labelEvery={Math.ceil(dates.length / 10)} markers={markers} />
      )}
      {added.length > 0 && dates.length > 1 && (
        <p className="mt-2 text-[12px] leading-relaxed text-warn-ink">
          ▼ 이날부터 새 자료가 더해짐 —{[...new Map(added.map((a) => [a.d, added.filter((x) => x.d === a.d).map((x) => SOURCE_NAME[x.p] ?? x.p).join("·")])).entries()].map(([d, names]) => `${md(d)} ${names}`).join(", ")}.
          막대가 커진 건 사고가 늘어서가 아니라 모으는 자료가 늘어서예요.
        </p>
      )}
    </Panel>
  );
}

function Hourly({ rows }: { rows: StatsRow[] }) {
  const counts = Array.from({ length: 24 }, (_, h) => rows.filter((r) => r.h === h).length);
  const peak = counts.indexOf(Math.max(...counts));
  const cols = counts.map((n, h) => ({ key: String(h), label: String(h), total: n, color: h === peak && n > 0 ? "var(--chart-hour-peak)" : "var(--chart-hour)", tip: `${h}시대 ${fmt(n)}건` }));
  return (
    <Panel className="p-4">
      <Title note={rows.length ? `처음 생긴 시각 기준 · 가장 많은 때 ${peak}시대` : "처음 생긴 시각 기준"}>시간대별 이슈 (0~23시)</Title>
      <Columns cols={cols} height={150} labelEvery={3} />
    </Panel>
  );
}

function Scores({ rows }: { rows: StatsRow[] }) {
  const cols = SCORE_BANDS.map((b, i) => {
    const n = rows.filter((r) => r.v >= b.min && r.v < b.max).length;
    return { key: b.label, label: b.label, total: n, color: `var(--score-${i + 1})`, tip: `위험 점수 ${b.label}: ${fmt(n)}건` };
  });
  return (
    <Panel className="p-4">
      <Title note="규칙 기반 점수 (점수 기준 참고)">위험 점수 분포</Title>
      <Columns cols={cols} height={130} />
    </Panel>
  );
}

/**
 * 평소 대비 (2026-12-12 사용자 요청 "추가 아이디어 1번"): 오늘 시·도 × 분류별 이슈 수를 지난 30일 같은 시각까지 평균과 비교.
 * 기간 버튼과 상관없이 항상 오늘 기준 (계산은 서버 /api/anomaly, lib/anomaly.ts).
 */
function Anomaly({ activeCats }: { activeCats: Set<Category> }) {
  const [a, setA] = useState<AnomalyResult | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/anomaly", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<AnomalyResult>) : null))
      .then((d) => alive && d && setA(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  if (!a || a.windowDays < 7) return null;
  const spikes = a.spikes.filter((x) => activeCats.has(x.c));
  const national = a.national.filter((x) => activeCats.has(x.c) && (x.today > 0 || x.avg >= 0.5));
  const diff = a.total.avg > 0 ? Math.round(((a.total.today - a.total.avg) / a.total.avg) * 100) : null;
  // 2026-12-12 사용자 요청: 평소와 비슷하면 맨 아래에, 늘어난 지역이 있을 때만 맨 위에 눈에 띄게
  const alert = spikes.some((x) => !isSmallSpike(x));
  // 건수가 적은 증가만 있으면 강조 없이 위에만 둔다 ("참고") — 2026-12-20
  const note = !alert && spikes.length > 0;
  return (
    <Panel className={`p-4 lg:col-span-12 ${alert ? "border-[#fbbf24]! ring-1 ring-[#fbbf24]/50" : note ? "" : "order-last"}`}>
      <div className="mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <h3 className="text-[14.5px] font-bold text-ink">
          {alert ? (
            <>
              <span className="mr-1.5 rounded-[3px] bg-[#fbbf24] px-1.5 py-0.5 text-[12px] text-[#1a1203]">주의</span>
              오늘 평소보다 늘어난 곳이 있어요
            </>
          ) : note ? (
            <>
              <span className="mr-1.5 rounded-[3px] bg-line-soft px-1.5 py-0.5 text-[12px] text-ink-2">참고</span>
              오늘 평소보다 조금 늘어난 곳이 있어요
            </>
          ) : (
            "오늘, 평소와 비교하면"
          )}
        </h3>
        <span className="text-[12px] text-mute">
          {a.untilHour !== null ? `오늘 ${a.untilHour}시대까지를 지난 ${a.windowDays}일의 같은 시각까지 평균과 비교` : `이날 하루를 그 전 ${a.windowDays}일 평균과 비교`} · 위쪽 분류 필터 적용
        </span>
      </div>
      <div className="grid gap-4 md:grid-cols-[minmax(180px,auto)_1fr]">
        <div className="flex flex-col gap-3 md:border-r md:border-line-soft md:pr-5">
          <div>
            {/* 지도의 "진행 중" 숫자와 헷갈리지 않게 무엇을 셌는지 밝힌다 (2026-12-20 첫 방문 점검) */}
            <div className="text-[12.5px] font-medium text-mute" title="오늘 0시부터 새로 생긴 이슈 수예요. 지도의 ‘진행 중 이슈’는 어제 시작해 아직 이어지는 것까지 세고, 이 화면은 미세먼지 ‘나쁨’과 도로 날씨 안내도 빼서 숫자가 달라요.">
              {a.untilHour !== null ? "오늘 새로 생긴 이슈" : "이날 생긴 이슈"}
            </div>
            <div className="text-[28px] font-bold leading-tight tabular-nums tracking-tight text-ink">
              {fmt(a.total.today)}
              <span className="ml-0.5 text-[14px] font-semibold text-mute">건</span>
            </div>
            <div className="text-[13px] tabular-nums text-mute">
              평소 {usualText(a.total.avg)}
              {diff !== null && (
                <b className={`ml-1.5 ${diff >= 20 ? "text-warn-ink" : diff <= -20 ? "text-ok-ink" : "text-ink-2"}`}>
                  {diff > 0 ? "▲" : diff < 0 ? "▼" : ""}
                  {Math.abs(diff)}%
                </b>
              )}
            </div>
          </div>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-[12.5px] md:grid-cols-1">
            {national.map((x) => {
              const up = x.today - x.avg;
              return (
                <li key={x.c} className="flex items-center gap-1.5">
                  <span className="h-2 w-2 shrink-0 rounded-[1px]" style={{ background: CATEGORIES[x.c].color }} />
                  <span className="text-ink-2">{CATEGORIES[x.c].short}</span>
                  <span className="ml-auto tabular-nums text-ink">{x.today}</span>
                  <span className="w-[4.2rem] text-right tabular-nums text-mute">
                    {up >= 1 ? <b className="text-warn-ink">▲{up.toFixed(0)}</b> : up <= -1 ? <span>▼{(-up).toFixed(0)}</span> : "평소"}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        {/* 오른쪽: 평소보다 많은 곳 + 시·도별 오늘 vs 평소 막대 (2026-12-20 사용자: 늘어난 곳이 한두 곳이면 칸이 비어 보임) */}
        <div className="grid min-w-0 gap-5 lg:grid-cols-2 lg:gap-6">
        <div className="min-w-0">
          <div className="mb-1.5 text-[13px] font-bold text-ink-2">평소보다 많은 곳</div>
          {spikes.length === 0 ? (
            <p className="py-6 text-center text-[13.5px] text-mute">크게 늘어난 지역이 없어요. 오늘은 평소와 비슷해요.</p>
          ) : (
            <ol className="divide-y divide-line-soft">
              {spikes.map((x, k) => (
                <li key={`${x.s}-${x.c}`} className="kir-fade-in flex items-center gap-3 py-2" style={delay(k * 60)}>
                  <span className="w-4 shrink-0 text-[12px] font-bold tabular-nums text-mute">{k + 1}</span>
                  <span className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: CATEGORIES[x.c].color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold text-ink">
                      {x.s} · {CATEGORIES[x.c].short}
                    </span>
                    {x.kind && <span className="block truncate text-[12px] text-mute">주로 {x.kind}</span>}
                  </span>
                  <span className="shrink-0 text-right text-[12.5px] tabular-nums text-mute">
                    오늘 <b className="text-ink">{x.today}</b> · 평소 {usualText(x.avg)}
                  </span>
                  <span className="w-[5.6rem] shrink-0 rounded-[3px] bg-warn-ink/12 px-1.5 py-1 text-center text-[12.5px] font-bold tabular-nums text-warn-ink">
                    {isSmallSpike(x) ? `▲ ${x.today - Math.round(x.avg)}건` : x.avg < 0.3 ? "평소 거의 없음" : `▲ ${ratioText(x)}`}
                  </span>
                </li>
              ))}
            </ol>
          )}
          <TodaySummary a={a} national={national} activeCats={activeCats} diff={diff} />
        </div>
        <SidoBars items={a.bySido ?? []} activeCats={activeCats} today={a.untilHour !== null} />
        </div>
      </div>
    </Panel>
  );
}

/** 오늘 한눈에: 전체 증감 · 가장 많은 분류 · 가장 많은 시·도 (2026-12-20: 늘어난 곳이 한두 곳이면 아래가 비어 보임. 같은 날 색 추가) */
function TodaySummary({ a, national, activeCats, diff }: { a: AnomalyResult; national: AnomalyResult["national"]; activeCats: Set<Category>; diff: number | null }) {
  const word = a.untilHour !== null ? "오늘" : "이날";
  const topCat = national.filter((x) => x.today > 0).sort((x, y) => y.today - x.today)[0];
  const sido = new Map<string, { n: number; cats: Map<Category, number> }>();
  for (const x of a.bySido ?? []) {
    if (!x.s || !activeCats.has(x.c) || x.today <= 0) continue;
    const r = sido.get(x.s) ?? { n: 0, cats: new Map() };
    r.n += x.today;
    r.cats.set(x.c, (r.cats.get(x.c) ?? 0) + x.today);
    sido.set(x.s, r);
  }
  const topSido = [...sido.entries()].sort((x, y) => y[1].n - x[1].n)[0];
  const topSidoCat = topSido ? [...topSido[1].cats.entries()].sort((x, y) => y[1] - x[1])[0][0] : null;
  const up = diff !== null && diff >= 10;
  const down = diff !== null && diff <= -10;
  const tone = up ? "var(--color-warn-ink)" : down ? "var(--color-ok-ink)" : "var(--color-mute)";
  const rows: { color: string; tag: string; body: React.ReactNode }[] = [];
  if (diff !== null)
    rows.push({
      color: tone,
      tag: "전체",
      body: (
        <>
          <b className="text-ink">{fmt(a.total.today)}건</b> · 평소보다{" "}
          {up || down ? (
            <b style={{ color: tone }}>
              {up ? "▲" : "▼"} {Math.abs(diff)}% {up ? "많아요" : "적어요"}
            </b>
          ) : (
            "비슷해요"
          )}
        </>
      ),
    });
  if (topCat)
    rows.push({
      color: CATEGORIES[topCat.c].color,
      tag: "분류",
      body: (
        <>
          <b style={{ color: CATEGORIES[topCat.c].color }}>{CATEGORIES[topCat.c].short}</b> {topCat.today}건이 가장 많아요
        </>
      ),
    });
  if (topSido && topSidoCat)
    rows.push({
      color: CATEGORIES[topSidoCat].color,
      tag: "시·도",
      body: (
        <>
          <b className="text-ink">{topSido[0]}</b> {topSido[1].n}건 · 주로 <span style={{ color: CATEGORIES[topSidoCat].color }}>{CATEGORIES[topSidoCat].short}</span>
        </>
      ),
    });
  if (!rows.length) return null;
  return (
    <div className="mt-3 border-t border-line-soft pt-3">
      <div className="mb-2 text-[13px] font-bold text-ink-2">{word} 한눈에</div>
      <ul className="space-y-1.5">
        {rows.map((r, k) => (
          <li key={k} className="flex items-center gap-2 text-[13.5px] text-ink-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: r.color }} />
            <span className="w-[2.4rem] shrink-0 text-[11.5px] font-bold tracking-wide" style={{ color: r.color }}>
              {r.tag}
            </span>
            <span className="min-w-0">{r.body}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 시·도별 오늘(분류 색으로 쌓은 막대) vs 평소(세로 눈금). 고른 분류만, 오늘 많은 순 상위 8곳 */
function SidoBars({ items, activeCats, today }: { items: AnomalyResult["spikes"]; activeCats: Set<Category>; today: boolean }) {
  const m = new Map<string, { today: number; avg: number; cats: Map<Category, number> }>();
  for (const x of items) {
    if (!x.s || !activeCats.has(x.c)) continue;
    const r = m.get(x.s) ?? { today: 0, avg: 0, cats: new Map<Category, number>() };
    r.today += x.today;
    r.avg += x.avg;
    if (x.today > 0) r.cats.set(x.c, (r.cats.get(x.c) ?? 0) + x.today);
    m.set(x.s, r);
  }
  const rows = [...m.entries()]
    .map(([s, r]) => ({ s, today: r.today, avg: Math.round(r.avg * 10) / 10, cats: r.cats }))
    .sort((a, b) => b.today - a.today || b.avg - a.avg)
    .slice(0, 8);
  if (rows.length === 0) return null;
  // 눈금은 화면 숫자와 같은 값에 (2026-12-20 사용자: "1 / 1"인데 눈금이 막대 끝과 달라 오류처럼 보임).
  // 1 이상은 반올림한 값, 1 미만은 실제 값(0~1 사이 = "1 미만")
  const tick = (avg: number) => (avg < 1 ? avg : Math.round(avg));
  const max = Math.max(1, ...rows.map((r) => Math.max(r.today, tick(r.avg))));
  // 막대에 나온 분류만 범례로
  const shown = CATEGORY_ORDER.filter((c) => rows.some((r) => r.cats.has(c)));
  return (
    <div className="min-w-0 lg:border-l lg:border-line-soft lg:pl-6">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-[13px] font-bold text-ink-2">시·도별 {today ? "오늘" : "이날"} · 평소</span>
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11.5px] text-mute">
          {shown.map((c) => (
            <span key={c} className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-[1px]" style={{ background: CATEGORIES[c].color }} />
              {CATEGORIES[c].short}
            </span>
          ))}
          <span className="flex items-center gap-1">
            <span className="h-3 w-[2px] bg-ink" />
            평소
          </span>
        </span>
      </div>
      <ol className="space-y-[7px]">
        {rows.map((r, k) => {
          const up = isSpike(r);
          return (
            <li key={r.s} className="kir-fade-in grid grid-cols-[3.2rem_1fr_5.4rem] items-center gap-2.5" style={delay(k * 40)} title={`${r.s}: ${today ? "오늘" : "이날"} ${r.today}건 · 평소 ${usualText(r.avg)}\n${[...r.cats.entries()].map(([c, n]) => `${CATEGORIES[c].short} ${n}`).join(" · ")}`}>
              <span className={`flex items-center gap-1 truncate text-[13px] font-semibold ${up ? "text-warn-ink" : "text-ink"}`}>
                {r.s}
                {up && <span className="text-[10px]">▲</span>}
              </span>
              <span className="relative h-[14px] rounded-[2px] bg-line-soft">
                <span className="absolute inset-y-0 left-0 flex overflow-hidden rounded-[2px]" style={{ width: `${(r.today / max) * 100}%` }}>
                  {CATEGORY_ORDER.filter((c) => r.cats.has(c)).map((c) => (
                    <span key={c} className="h-full border-r border-white/50 last:border-r-0" style={{ flexGrow: r.cats.get(c), background: CATEGORIES[c].color }} />
                  ))}
                </span>
                <span className="absolute -inset-y-[3px] w-[2px] bg-ink" style={{ left: `calc(${(tick(r.avg) / max) * 100}% - 1px)` }} />
              </span>
              <span className="text-right text-[12.5px] tabular-nums text-mute">
                <b className={up ? "text-warn-ink" : "text-ink"}>{r.today}</b> / {usualText(r.avg, false)}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
