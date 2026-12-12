// GET /api/report               → 오늘(KST)의 재난 리포트 카드 (PNG 1200×630)
// GET /api/report?date=YYYY-MM-DD → 그날 카드
// 2026-12-12 사용자 요청 "추가 아이디어 5번(리포트 카드)": 그날 상황을 그림 한 장으로. 저장·공유하거나, 카톡에 주소를 보내면 미리보기 그림으로 뜬다.
// AI 없이 그날 공식 자료(지도·목록과 같은 이슈)와 평소 대비 숫자로만 그린다.
// GET /api/report?format=json   → 같은 카드의 숫자 (화면의 리포트 창이 숫자가 올라가는 애니메이션으로 그림, lib/reportCard.tsx)
import { ImageResponse } from "next/og";
import { computeAnomaly } from "@/lib/anomaly";
import { DataUnavailableError, getAvailableDates, getBriefing } from "@/lib/briefing";
import { CATEGORY_ORDER, QUAKE_MARK, markOf } from "@/lib/categories";
import { formatDateLabel } from "@/lib/format";
import { kstDate } from "@/lib/official";
import { getStats, type StatsRow } from "@/lib/stats";
import { isCounted } from "@/lib/statsFilters";
import { HOT_THRESHOLD, type Issue } from "@/lib/types";
import { CARD_H, CARD_W, MAP_H, MAP_W, renderCard, type CardData } from "@/lib/reportCard";

const FONT = "https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/public/static";

// 글꼴(한글)은 서버 인스턴스마다 한 번만 받는다
let fonts: Promise<{ name: string; data: ArrayBuffer; weight: 500 | 700 | 800 }[]> | null = null;
function loadFonts() {
  fonts ??= Promise.all(
    (
      [
        ["Medium", 500],
        ["Bold", 700],
        ["ExtraBold", 800],
      ] as const
    ).map(async ([n, weight]) => {
      const r = await fetch(`${FONT}/Pretendard-${n}.otf`);
      if (!r.ok) throw new Error(`font ${n} ${r.status}`);
      return { name: "Pretendard", data: await r.arrayBuffer(), weight };
    }),
  ).catch((e) => {
    fonts = null;
    throw e;
  });
  return fonts;
}

// ── 작은 지도: 대한민국 윤곽(public/geo/korea.json)을 SVG 경로로 ──
const MAP = {
  w: MAP_W,
  h: MAP_H,
  west: 125.0,
  east: 130.0,
  south: 33.0,
  north: 38.7,
};
const K = Math.cos((36 * Math.PI) / 180);
function project(lng: number, lat: number): [number, number] {
  const sx = MAP.w / ((MAP.east - MAP.west) * K);
  const sy = MAP.h / (MAP.north - MAP.south);
  const s = Math.min(sx, sy);
  const ox = (MAP.w - (MAP.east - MAP.west) * K * s) / 2;
  return [ox + (lng - MAP.west) * K * s, (MAP.north - lat) * s];
}
// 2026-12-12 사용자 요청 "대한민국 지도를 좀 더 디테일하게": 해안선을 점을 빼지 않고 섬까지 전부 + 시·도 경계(public/geo/sido.json)
type Rings = number[][][];
const ringPath = (ring: number[][]) =>
  "M" +
  ring
    .map(([x, y]) =>
      project(x, y)
        .map((v) => v.toFixed(1))
        .join(" "),
    )
    .join("L") +
  "Z";
let outline: Promise<{ coast: string; sido: string }> | null = null;
function loadOutline(origin: string): Promise<{ coast: string; sido: string }> {
  outline ??= Promise.all([
    fetch(`${origin}/geo/korea.json`).then((r) => r.json() as Promise<{ geometry: { coordinates: Rings[] } }>),
    fetch(`${origin}/geo/sido.json`).then(
      (r) => r.json() as Promise<{ features: { geometry: { type: string; coordinates: Rings | Rings[] } }[] }>,
    ),
  ])
    .then(([k, s]) => ({
      coast: k.geometry.coordinates
        .flatMap((poly) => poly.slice(0, 1))
        .filter((ring) => ring.length > 3)
        .map(ringPath)
        .join(""),
      sido: s.features
        .flatMap((f) => (f.geometry.type === "Polygon" ? [f.geometry.coordinates as Rings] : (f.geometry.coordinates as Rings[])))
        .flatMap((poly) => poly.slice(0, 1))
        .filter((ring) => ring.length > 3)
        .map(ringPath)
        .join(""),
    }))
    .catch(() => {
      outline = null;
      return { coast: "", sido: "" };
    });
  return outline;
}

const real = (i: Issue) => !i.preventive && !i.test;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const param = url.searchParams.get("date");
  if (param !== null && !/^\d{4}-\d{2}-\d{2}$/.test(param)) {
    return Response.json({ error: "date 파라미터는 YYYY-MM-DD 형식이어야 합니다." }, { status: 400 });
  }
  try {
    const now = new Date();
    const today = kstDate(now);
    const dates = await getAvailableDates();
    const date = param ?? dates[0];
    if (!dates.includes(date)) return Response.json({ error: "해당 날짜의 데이터가 없습니다." }, { status: 404 });
    const isToday = date === today;
    const json = url.searchParams.get("format") === "json";
    const [briefing, stats, path, fontData] = await Promise.all([getBriefing(date), getStats(0), loadOutline(url.origin), json ? null : loadFonts()]);
    const hour = isToday ? new Date(now.getTime() + 9 * 3600_000).getUTCHours() : null;
    const anomaly = computeAnomaly(stats.rows, stats.dates, date, hour, stats.firstSeen);

    // 숫자(오늘 N건·분류 막대·평소 대비)는 재난 통계와 같은 기준 — 대기질 '나쁨'·가벼운 도로 안내는 뺀다.
    // 섞어 세면 "오늘 111건 · 평소 대비 -59%(28건 기준)"처럼 두 숫자가 안 맞아 보였음 (2026-12-12). 지도 점은 전부
    const all = briefing.issues.filter(real);
    const issues = all.filter((i) => isCounted({ p: i.provider, k: i.kind || "기타", c: i.category } as StatsRow));
    const seen = new Set<string>();
    const top = issues
      .slice()
      .sort((a, b) => b.score - a.score || b.publishedAt.localeCompare(a.publishedAt))
      .filter((i) => (seen.has(i.title) ? false : (seen.add(i.title), true)))
      .slice(0, 3);
    const diff = anomaly.windowDays >= 7 && anomaly.total.avg > 0 ? Math.round(((anomaly.total.today - anomaly.total.avg) / anomaly.total.avg) * 100) : null;
    const spike = anomaly.spikes[0];
    const markCat = (i: Issue) => (markOf(i) === QUAKE_MARK ? ("quake" as const) : i.category);
    const [, m, d] = date.split("-");
    const data: CardData = {
      date,
      dateText: `${date.slice(0, 4)}.${m}.${d} ${formatDateLabel(date).split(" ").pop()} · ${isToday ? `${String(hour).padStart(2, "0")}시 기준` : "하루 전체"}`,
      isToday,
      total: issues.length,
      hot: issues.filter((i) => i.score >= HOT_THRESHOLD).length,
      diff,
      spike: spike ? { s: spike.s, c: spike.c, today: spike.today, avg: spike.avg } : null,
      top: top.map((i) => ({ id: i.id, title: i.title, score: i.score, c: markCat(i), label: markOf(i).label, region: i.regionLabel })),
      cats: CATEGORY_ORDER.map((c) => ({ c, n: issues.filter((i) => i.category === c).length })).filter((x) => x.n > 0),
      // 지도 점: 점수 낮은 것부터 그려 높은 것이 위에
      dots: all
        .filter((i) => i.location)
        .sort((a, b) => a.score - b.score)
        .map((i) => {
          const [x, y] = project(i.location!.lng, i.location!.lat);
          return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, r: 3 + Math.max(0, i.score - 3) * 1.1, c: markCat(i), hot: i.score >= HOT_THRESHOLD, big: i.score >= 5.5 };
        })
        .filter((p) => p.x >= 0 && p.x <= MAP.w && p.y >= 0 && p.y <= MAP.h),
      path: path.coast,
      sido: path.sido,
    };
    const cache = isToday ? "public, s-maxage=300, stale-while-revalidate=600" : "public, s-maxage=86400";
    if (json) return Response.json(data, { headers: { "Cache-Control": cache } });

    const img = new ImageResponse(renderCard(data), { width: CARD_W, height: CARD_H, fonts: fontData! });
    // 오늘 카드는 5분, 지난 날은 하루 동안 CDN 에 저장 (카톡 미리보기·공유가 몰려도 그림은 한 번만 그림)
    img.headers.set("Cache-Control", cache);
    return img;
  } catch (e) {
    if (e instanceof DataUnavailableError) return Response.json({ error: e.message }, { status: 503 });
    throw e;
  }
}
