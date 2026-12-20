"use client";

// 첫 화면: 제목·한 줄 소개·시작하기 버튼 + 오늘 실제 이슈 위치가 찍힌 레이더.
// '시작하기' → /radar?fresh=1 (지도 화면이 공식 기관에서 최신 정보를 먼저 모은다)

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CATEGORIES, CATEGORY_ORDER, markOf } from "@/lib/categories";
import { agoLabel, formatTime, isHot, mainCollectedAt } from "@/lib/format";
import { scoreWord } from "@/components/CategoryIcon";
import type { DailyBriefing, Issue } from "@/lib/types";

// 레이더 좌표계 (viewBox 0 0 600 600). 위도 1도 = SCALE px, 경도는 cos(36°) 만큼 줄인다
const C = 300;
const SCALE = 90;
const LNG0 = 127.6;
const LAT0 = 35.9;
const COS = Math.cos((36 * Math.PI) / 180);
const px = (lng: number, lat: number): [number, number] => [
  C + (lng - LNG0) * COS * SCALE,
  C - (lat - LAT0) * SCALE,
];

// 레이더 빛줄기 한 바퀴(초) — globals.css .landing-sweep 과 같아야 함. 점이 빛줄기가 지나갈 때 반짝이게 맞춘다
const SWEEP_S = 5.5;
// 위도 1도 ≈ 111km → 100km 고리 반지름(px)
const KM100 = (100 / 111) * SCALE;
/** 점의 방위(북쪽에서 시계 방향, 0~360) */
const bearing = (x: number, y: number) => ((Math.atan2(x - C, C - y) * 180) / Math.PI + 360) % 360;
/** 모든 애니메이션을 문서 시계에 맞춘 지연값 — 빛줄기와 점이 따로 그려져도 같은 박자 */
const phaseDelay = (offsetS: number) => {
  const now = (typeof performance !== "undefined" ? performance.now() : 0) / 1000;
  return `${(offsetS - (now % SWEEP_S)).toFixed(3)}s`;
};

type Ring = [number, number][];
interface Geo {
  features: { geometry: { coordinates: Ring[][] } }[];
}

function useKoreaPath() {
  const [d, setD] = useState("");
  useEffect(() => {
    let alive = true;
    fetch("/geo/sido.json")
      .then((r) => r.json() as Promise<Geo>)
      .then((g) => {
        if (!alive) return;
        const parts: string[] = [];
        for (const f of g.features)
          for (const poly of f.geometry.coordinates)
            for (const ring of poly) {
              const pts = ring.map(([x, y]) =>
                px(x, y)
                  .map((v) => v.toFixed(1))
                  .join(","),
              );
              parts.push(`M${pts.join("L")}Z`);
            }
        setD(parts.join(""));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return d;
}

function useToday() {
  const [briefing, setBriefing] = useState<DailyBriefing | null>(null);
  useEffect(() => {
    let alive = true;
    // cache 기본값: 미리 받은(preload) 응답을 그대로 씀. 서버가 no-cache + ETag 라 오래된 값은 안 나옴
    fetch("/api/briefing")
      .then((r) =>
        r.ok ? (r.json() as Promise<{ briefing: DailyBriefing }>) : null,
      )
      .then((data) => alive && data && setBriefing(data.briefing))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return briefing;
}

/** 첫 화면이 한가해지면 지도 화면에 필요한 코드·경계 파일을 미리 받아 둔다 → 시작하기를 누르면 지도가 바로 뜸 (2026-12-03 최적화) */
function useWarmRadar() {
  useEffect(() => {
    const warm = () => {
      void import("../map/MapView");
      void fetch("/geo/korea.json").catch(() => {});
    };
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(warm, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(warm, 2500);
    return () => clearTimeout(id);
  }, []);
}

export default function Landing() {
  const korea = useKoreaPath();
  const briefing = useToday();
  useWarmRadar();

  const real = useMemo(
    // 진행 중 이슈만 (종료·예방·시험 제외) — 지도 화면 관제 피드의 "진행 중 이슈"와 같은 수
    () => (briefing?.issues ?? []).filter((i) => !i.preventive && !i.test && !i.resolved),
    [briefing],
  );
  const hotCount = real.filter(isHot).length;
  const blips = useMemo(
    () => real.filter((i) => i.location).sort((a, b) => a.score - b.score),
    [real],
  );
  const top = useMemo(
    // 이름표: 아직 진행 중인 이슈를 먼저, 그다음 점수 순. 서로 겹치지 않게 자리를 잡는다
    () =>
      placeCallouts(
        [...blips]
          .sort((a, b) => Number(a.resolved) - Number(b.resolved) || b.score - a.score)
          .slice(0, 3),
      ),
    [blips],
  );
  // 빛줄기 박자 (서버 화면과 어긋나지 않게 그린 뒤에 정함)
  const [sweepDelay, setSweepDelay] = useState<string | undefined>(undefined);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setSweepDelay(phaseDelay(0)), []);
  const lastAt = useMemo(() => mainCollectedAt(briefing?.lastCollected), [briefing]);
  // "5분 전" — 서버 화면과 어긋나지 않게 그린 뒤에 계산
  const [ago, setAgo] = useState<string | null>(null);
  useEffect(() => {
    if (!lastAt) return;
    const tick = () => setAgo(agoLabel(Math.max(0, Math.floor((Date.now() - Date.parse(lastAt)) / 60_000))));
    tick();
    const t = setInterval(tick, 60_000);
    return () => clearInterval(t);
  }, [lastAt]);

  return (
    <main className="landing relative h-full overflow-y-auto overflow-x-hidden text-white">
      <div className="landing-grid pointer-events-none absolute inset-0" />
      <div className="relative mx-auto flex min-h-full max-w-[1340px] flex-col items-center justify-center gap-8 px-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))] sm:px-6 sm:py-10 lg:flex-row lg:gap-10">
        {/* 왼쪽: 제목과 버튼 */}
        <section className="w-full max-w-[600px] text-center lg:text-left">
          <div className="inline-flex items-center gap-2 rounded-[3px] border border-white/15 bg-white/[0.06] px-3 py-1 text-[13px] font-semibold tracking-wide text-white/85 lg:text-[14px]">
            <span className="live-dot inline-block h-1.5 w-1.5 rounded-full bg-[#ff7a3d]" />
            LIVE · 공식 데이터 실시간 수집
          </div>
          <h1 className="mt-5 text-[clamp(44px,7vw,82px)] font-black leading-[0.95] tracking-[-0.035em]">
            KOREA
            <br />
            ISSUE <span className="landing-accent">RADAR</span>
          </h1>
          <p className="mt-5 break-keep text-[clamp(17px,1.8vw,21px)] font-semibold text-white/90">
            지금, 대한민국 어디서 무슨 일이 일어나고 있을까?
          </p>
          <p className="mt-2.5 break-keep text-[15.5px] leading-relaxed text-white/70 lg:text-[17px]">
            재난문자·기상특보·홍수·미세먼지·도로 사고까지 공식 기관 7곳의
            데이터 9종을 AI 없이 자동으로 모아, 지도와 재난 통계로 중요한 것부터
            한눈에 보여 드립니다.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
            <Link
              href="/radar?fresh=1"
              className="group inline-flex w-full justify-center sm:w-auto items-center gap-2 rounded-[4px] bg-[#ff7a3d] px-7 py-3.5 text-[17px] font-bold text-white transition hover:bg-[#ff8a52]"
            >
              시작하기
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="transition group-hover:translate-x-0.5"
              >
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </Link>
            <Link
              href="/status"
              className="flex-1 rounded-[4px] border border-white/15 px-5 py-3.5 text-center text-[15px] font-semibold text-white/75 transition hover:border-white/30 hover:text-white sm:flex-none"
            >
              데이터 수집 현황
            </Link>
            <ShareButton />
          </div>

          {/* 오늘 숫자 */}
          {/* 핫이슈 칸은 핫이슈가 있을 때만 (2026-12-18 사용자 요청: "0건"·"없음" 모두 어색) — 없으면 두 칸 */}
          {/* 칸 수와 상관없이 숫자끼리 가깝게: 가운데 모아 얇은 구분선으로 나눔 (2026-12-18: 두 칸일 때 사이가 너무 벌어졌음) */}
          <dl className="mt-8 flex justify-center divide-x divide-white/10 rounded-[4px] border border-white/10 bg-white/[0.04] py-3 text-center [&>div]:px-5 sm:[&>div]:px-10">
            <Stat
              label="진행 중 이슈"
              value={briefing ? `${real.length}` : "—"}
              unit="건"
            />
            {hotCount > 0 && <Stat label="HOT ISSUE" value={`${hotCount}`} unit="건" hot />}
            <Stat
              label="마지막 수집"
              value={lastAt ? formatTime(lastAt) : "—"}
              unit={ago ?? undefined}
            />
          </dl>

          <ul className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-[13px] text-white/70 lg:justify-start lg:text-[14.5px]">
            {CATEGORY_ORDER.map((c) => (
              <li key={c} className="flex items-center gap-1.5">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-[1px]"
                  style={{ background: CATEGORIES[c].color }}
                />
                {CATEGORIES[c].short}
              </li>
            ))}
          </ul>

          {/* PC 화면에서만: 휴대폰 카메라로 찍어 바로 접속 (학술제 시연용) */}
          <div className="mt-6 hidden items-center gap-4 rounded-[4px] border border-white/10 bg-white/[0.04] p-3 pr-5 lg:flex">
            {/* eslint-disable-next-line @next/next/no-img-element -- 작은 고정 SVG */}
            <img src="/qr.svg" alt="사이트 주소 QR 코드" width={92} height={92} className="rounded-[2px] bg-white p-1" />
            <div>
              <div className="text-[16.5px] font-bold text-white">휴대폰으로 보기</div>
              <p className="mt-1 text-[14.5px] leading-snug text-white/70">
                카메라로 QR 코드를 비추면 바로 열려요.
                <br />
                휴대폰 화면에 맞춘 지도와 목록으로 볼 수 있어요.
              </p>
              <div className="mt-1.5 text-[13.5px] font-semibold tabular-nums text-white/55">korea-issue-radar.vercel.app</div>
            </div>
          </div>
        </section>

        {/* 오른쪽: 레이더 */}
        <section
          className="relative aspect-square w-full max-w-[min(620px,80vh)] shrink-0"
          aria-label="오늘 이슈 위치 레이더"
        >
          <div className="landing-sweep absolute inset-[6.35%] rounded-full" style={{ animationDelay: sweepDelay }} />
          <svg viewBox="0 0 600 600" className="absolute inset-0 h-full w-full">
            <defs>
              <radialGradient id="kir-scope" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#1f3260" stopOpacity="0.6" />
                <stop offset="70%" stopColor="#13203d" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#0b1222" stopOpacity="0.25" />
              </radialGradient>
              <linearGradient id="kir-land" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#5b8cff" stopOpacity="0.2" />
                <stop offset="100%" stopColor="#3a63c8" stopOpacity="0.08" />
              </linearGradient>
              <filter id="kir-glow" x="-10%" y="-10%" width="120%" height="120%">
                <feGaussianBlur stdDeviation="3.2" />
              </filter>
              <clipPath id="kir-scope-clip">
                <circle cx={C} cy={C} r={SCOPE_R} />
              </clipPath>
            </defs>
            {/* 화면(스코프) 바탕 + 이중 테두리 */}
            <circle cx={C} cy={C} r={SCOPE_R} fill="url(#kir-scope)" />
            <circle cx={C} cy={C} r={SCOPE_R} fill="none" stroke="rgba(150,185,255,0.45)" strokeWidth="1.2" />
            <circle cx={C} cy={C} r={BEZEL_R} fill="none" stroke="rgba(150,185,255,0.22)" strokeWidth="1" />
            {/* 방위 눈금: 5°마다 짧게, 30°마다 길게 */}
            <path d={TICKS} stroke="rgba(160,195,255,0.38)" strokeWidth="1" />
            <path d={TICKS_MAJOR} stroke="rgba(190,215,255,0.7)" strokeWidth="1.4" />
            {BEARINGS.map(({ label, x, y, cardinal }) => (
              <text
                key={label}
                className={cardinal ? undefined : "max-sm:hidden"}
                x={x}
                y={y}
                textAnchor="middle"
                dominantBaseline="central"
                fill={cardinal ? "rgba(214,229,255,0.85)" : "rgba(160,195,255,0.5)"}
                fontSize={cardinal ? 13 : 10}
                fontWeight={cardinal ? 800 : 600}
                letterSpacing="0.06em"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {label}
              </text>
            ))}
            {/* 거리 고리 100·200·300km + 십자선 */}
            {[1, 2, 3].map((k) => (
              <g key={k}>
                <circle cx={C} cy={C} r={Math.round(KM100 * k * 10) / 10} fill="none" stroke="rgba(140,175,255,0.13)" strokeWidth="1" strokeDasharray={k === 3 ? "2 5" : undefined} />
                <text className="max-sm:hidden" x={Math.round(C + KM100 * k * 0.7071 + 4)} y={Math.round(C - KM100 * k * 0.7071 - 4)} fill="rgba(160,195,255,0.45)" fontSize="10" fontWeight="600">
                  {k * 100}km
                </text>
              </g>
            ))}
            <path d={`M${C} ${C - SCOPE_R}V${C + SCOPE_R}M${C - SCOPE_R} ${C}H${C + SCOPE_R}`} stroke="rgba(140,175,255,0.1)" strokeWidth="1" />
            <g clipPath="url(#kir-scope-clip)">
              {korea && (
                <>
                  {/* 네온 해안선: 흐린 빛 한 겹 + 또렷한 선 (지도 화면의 네온 해안과 같은 느낌) */}
                  <path d={korea} fill="none" stroke="#4fb6ff" strokeOpacity="0.55" strokeWidth="2.6" filter="url(#kir-glow)" strokeLinejoin="round" />
                  <path d={korea} fill="url(#kir-land)" stroke="rgba(180,215,255,0.7)" strokeWidth="0.8" fillRule="evenodd" strokeLinejoin="round" />
                </>
              )}
              {blips.map((i) => (
                <Blip key={i.id} issue={i} />
              ))}
            </g>
            {top.map((c) => (
              <Callout key={c.issue.id} {...c} />
            ))}
          </svg>
        </section>
      </div>
    </main>
  );
}

/** 휴대폰에서만: 친구에게 사이트 주소 보내기 (공유 창 → 안 되면 주소 복사) */
function ShareButton() {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = window.location.origin;
    try {
      if (navigator.share) {
        await navigator.share({ title: "KOREA ISSUE RADAR", text: "지금 대한민국 어디서 무슨 일이? 실시간 재난·안전 이슈 지도", url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // 공유 창을 닫은 경우 등 — 아무것도 안 함
    }
  };
  return (
    <button
      onClick={share}
      className="flex-1 rounded-[4px] border border-white/15 px-5 py-3.5 text-[15px] font-semibold text-white/75 transition hover:border-white/30 hover:text-white sm:hidden"
    >
      {copied ? "주소 복사됨" : "친구에게 공유"}
    </button>
  );
}

function Stat({
  label,
  value,
  unit,
  hot,
}: {
  label: string;
  value: string;
  unit?: string;
  hot?: boolean;
}) {
  return (
    <div>
      <dt className="text-[13px] font-medium text-white/65 lg:text-[14px]">{label}</dt>
      <dd
        className={`mt-0.5 text-[24px] font-extrabold tabular-nums lg:text-[27px] ${hot ? "text-[#ff8a52]" : "text-white"}`}
      >
        {value}
        {unit && value !== "—" && (
          <span className="ml-0.5 text-[14px] font-semibold text-white/60">
            {unit}
          </span>
        )}
      </dd>
    </div>
  );
}

function Blip({ issue }: { issue: Issue }) {
  const [x, y] = px(issue.location!.lng, issue.location!.lat);
  const color = markOf(issue).color;
  const hot = isHot(issue);
  const r = 3 + Math.max(0, issue.score - 3) * 0.45;
  // 빛줄기가 이 점을 지나는 순간에 맞춰 한 번 반짝 (그린 뒤에 박자를 정함 — 서버 화면과 어긋나지 않게)
  const [delay, setDelay] = useState<string | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setDelay(phaseDelay((bearing(x, y) / 360) * SWEEP_S)), [x, y]);
  return (
    <g>
      {delay && <circle className="landing-ping" cx={x} cy={y} r={r + 1} fill="none" stroke={color} strokeWidth="1.6" style={{ animationDelay: delay }} />}
      {hot && (
        <circle
          cx={x}
          cy={y}
          r={r}
          fill="none"
          stroke="#ff7a3d"
          strokeWidth="2"
        >
          <animate
            attributeName="r"
            from={r}
            to={r + 16}
            dur="1.8s"
            repeatCount="indefinite"
          />
          <animate
            attributeName="opacity"
            from="0.9"
            to="0"
            dur="1.8s"
            repeatCount="indefinite"
          />
        </circle>
      )}
      <circle cx={x} cy={y} r={r + 2.5} fill={color} opacity="0.25" />
      <circle
        cx={x}
        cy={y}
        r={r}
        fill={color}
        stroke="rgba(255,255,255,0.85)"
        strokeWidth="1.2"
      />
    </g>
  );
}

interface Placed {
  issue: Issue;
  x: number;
  y: number;
  text: string;
  w: number;
  lx: number;
  ly: number;
  right: boolean;
}

// 스코프 반지름 · 눈금 테 (2026-12-18 레이더 꾸미기: 방위 눈금·방위 글자·거리 고리)
const SCOPE_R = 262;
const BEZEL_R = 292;
function tickPath(every: number, skip: number | null, r0: number, r1: number) {
  let d = "";
  for (let a = 0; a < 360; a += every) {
    if (skip !== null && a % skip === 0) continue;
    const t = (a * Math.PI) / 180;
    const s = Math.sin(t);
    const c = Math.cos(t);
    d += `M${(C + s * r0).toFixed(1)} ${(C - c * r0).toFixed(1)}L${(C + s * r1).toFixed(1)} ${(C - c * r1).toFixed(1)}`;
  }
  return d;
}
const TICKS = tickPath(5, 30, SCOPE_R + 2, SCOPE_R + 8);
const TICKS_MAJOR = tickPath(30, null, SCOPE_R + 2, SCOPE_R + 13);
const CARDINAL: Record<number, string> = { 0: "N", 90: "E", 180: "S", 270: "W" };
const BEARINGS = Array.from({ length: 12 }, (_, k) => {
  const a = k * 30;
  const t = (a * Math.PI) / 180;
  const rr = SCOPE_R + 21;
  // 좌표는 소수 첫째 자리로 — 서버와 브라우저의 sin/cos 끝자리가 달라 화면 맞추기 경고가 났음
  return { label: CARDINAL[a] ?? String(a).padStart(3, "0"), x: Math.round((C + Math.sin(t) * rr) * 10) / 10, y: Math.round((C - Math.cos(t) * rr) * 10) / 10, cardinal: a in CARDINAL };
});

// 이름표 글자 13 → 15px (2026-12-18 사용자 요청: 작은 글씨 더 잘 보이게)
const LABEL_FS = 15;
const LABEL_H = 32;

/** 이름표 자리 잡기: 점 오른쪽(또는 왼쪽) → 겹치면 반대쪽 → 위아래로 한 칸씩 옮겨 겹치지 않는 자리 */
/** 13px 굵은 Pretendard 대략 폭: 한글 12.7, 띄어쓰기 3.4, 가운뎃점 4.2, 그 밖(숫자·영문) 7.4 */
function textWidth(t: string): number {
  let w = 0;
  for (const ch of t) w += /[\uac00-\ud7a3]/.test(ch) ? 12.7 : ch === " " ? 3.4 : ch === "·" ? 4.2 : 7.4;
  return Math.ceil((w * LABEL_FS) / 13);
}

function placeCallouts(issues: Issue[]): Placed[] {
  const placed: Placed[] = [];
  const hit = (lx: number, ly: number, w: number) =>
    placed.some(
      (p) =>
        lx < p.lx + p.w + 4 &&
        lx + w + 4 > p.lx &&
        ly < p.ly + LABEL_H + 4 &&
        ly + LABEL_H + 4 > p.ly,
    );
  for (const issue of issues) {
    const [x, y] = px(issue.location!.lng, issue.location!.lat);
    const text =
      issue.title.length > 16 ? `${issue.title.slice(0, 15)}…` : issue.title;
    // 글자 수 × 13px 로 어림하면 띄어쓰기·숫자 자리까지 한글 폭으로 잡혀 이름표 오른쪽이 비었음 → 글자 종류별 폭 (2026-12-12)
    const w = 24 + textWidth(text) + 6 + textWidth(scoreWord(issue.score)) + 4 + 25 + 11; // 점수 앞 "높음" 같은 말 (2026-12-20)
    const prefer = x < 360;
    let best: Placed | null = null;
    outer: for (const dy of [0, -38, 38, -76, 76, -114, 114]) {
      for (const right of [prefer, !prefer]) {
        const lx = right ? x + 18 : x - 18 - w;
        const ly = y - LABEL_H / 2 + dy;
        if (lx < 4 || lx + w > 596 || ly < 4 || ly + LABEL_H > 596) continue;
        if (!hit(lx, ly, w)) {
          best = { issue, x, y, text, w, lx, ly, right };
          break outer;
        }
      }
    }
    if (best) placed.push(best);
  }
  return placed;
}

/** 이름표 (진행 중·점수 높은 이슈 3개) */
function Callout({ issue, x, y, text, w, lx, ly, right }: Placed) {
  return (
    <g style={{ pointerEvents: "none" }}>
      <path
        d={`M${x} ${y}L${right ? lx : lx + w} ${ly + LABEL_H / 2}`}
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="1"
      />
      <rect
        x={lx}
        y={ly}
        width={w}
        height={LABEL_H}
        rx={3}
        fill="rgba(11,18,34,0.88)"
        stroke="rgba(255,255,255,0.22)"
      />
      <circle cx={lx + 13} cy={ly + LABEL_H / 2} r={4.5} fill={markOf(issue).color} />
      <text
        x={lx + 24}
        y={ly + LABEL_H / 2 + 5.2}
        fill="#fff"
        fontSize={LABEL_FS}
        fontWeight="700"
      >
        {text}
        <tspan fill="#ff9a6b" dx="6">
          {scoreWord(issue.score)} {issue.score.toFixed(1)}
        </tspan>
      </text>
    </g>
  );
}
