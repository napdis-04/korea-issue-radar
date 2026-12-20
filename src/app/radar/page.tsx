import type { Metadata } from "next";
import { after, connection } from "next/server";
import { Suspense, cache } from "react";
import { preload } from "react-dom";
import RadarApp from "@/components/RadarApp";
import { DataUnavailableError, getAvailableDates, getBriefing } from "@/lib/briefing";
import { shareTitle } from "@/lib/format";
import { refreshIfStale } from "@/lib/refresh";

const DESCRIPTION = "오늘 대한민국 재난·안전 이슈를 지도와 통계로 — 재난문자·기상특보·홍수·미세먼지·도로 사고 (공식 기관 7곳, AI 없음)";
// 카톡·SNS 에 지도 주소를 보내면 미리보기로 오늘의 리포트 카드(/api/report, 5분마다 새로 그림)가 뜬다 (2026-12-12)
const BASE_META: Metadata = {
  description: DESCRIPTION,
  openGraph: {
    title: "KOREA ISSUE RADAR — 오늘의 재난·안전 이슈",
    description: DESCRIPTION,
    type: "website",
    locale: "ko_KR",
    url: "/radar",
    siteName: "KOREA ISSUE RADAR",
    images: [{ url: "/api/report", width: 1200, height: 630, alt: "오늘의 재난 리포트 카드" }],
  },
  twitter: { card: "summary_large_image", images: ["/api/report"] },
};

// 사건 공유 링크 /radar?issue=<id>&date=YYYY-MM-DD (2026-12-20 사용자 "2번 실행"): 카톡 미리보기에 그 사건 카드(/api/share)
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const briefingOf = cache(async (date: string) => getBriefing(date));
async function sharedIssue(sp: Awaited<PageProps<"/radar">["searchParams"]>) {
  const id = typeof sp.issue === "string" ? sp.issue : null;
  const date = typeof sp.date === "string" && DATE_RE.test(sp.date) ? sp.date : null;
  if (!id || !date) return null;
  try {
    const dates = await getAvailableDates();
    if (!dates.includes(date)) return null;
    const issue = (await briefingOf(date)).issues.find((i) => i.id === id);
    return issue ? { id, date, issue } : null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ searchParams }: PageProps<"/radar">): Promise<Metadata> {
  const s = await sharedIssue(await searchParams);
  if (!s) return BASE_META;
  const { issue: i, date, id } = s;
  const title = shareTitle(i);
  const desc = `${i.resolved ? "끝남" : "진행 중"} · 공식 자료로 위치·원문·주변 CCTV 보기 — KOREA ISSUE RADAR`;
  const img = `/api/share?date=${date}&issue=${encodeURIComponent(id)}`;
  return {
    title,
    description: desc,
    openGraph: { title, description: desc, type: "article", locale: "ko_KR", url: `/radar?issue=${encodeURIComponent(id)}&date=${date}`, siteName: "KOREA ISSUE RADAR", images: [{ url: img, width: 1200, height: 630, alt: title }] },
    twitter: { card: "summary_large_image", title, description: desc, images: [img] },
  };
}

export default function RadarPage({ searchParams }: PageProps<"/radar">) {
  // 지도가 그리기 전에 꼭 받는 경계 파일을 HTML 과 함께 미리 받기 시작 (휴대폰 느린 회선에서 지도 첫 화면 약 1초 단축, 2026-12-03)
  preload("/geo/korea.json", { as: "fetch", crossOrigin: "anonymous" });
  preload("/geo/sido.json", { as: "fetch", crossOrigin: "anonymous" });
  return (
    <Suspense fallback={<RadarSkeleton />}>
      <Radar searchParams={searchParams} />
    </Suspense>
  );
}

async function Radar({ searchParams }: { searchParams: PageProps<"/radar">["searchParams"] }) {
  await connection(); // 매 요청마다 DB 에서 최신 데이터를 읽는다 (사전 렌더링 안 함)
  after(() => refreshIfStale()); // 데이터가 오래됐으면 화면을 보낸 뒤 뒤에서 수집
  const sp = await searchParams;
  const fresh = sp.fresh === "1"; // 첫 화면 '시작하기'로 들어옴 → 화면에서 최신 수집을 한 번 더
  // 공유 링크: 그날 자료로 열고 그 사건을 바로 펼침
  const shared = await sharedIssue(sp);
  const data = await loadInitial(shared?.date);
  if ("error" in data) return <Notice title="데이터베이스에 연결할 수 없습니다." detail={data.error} />;
  return <RadarApp initialDates={data.dates} initialBriefing={data.briefing} fresh={fresh && !shared} initialIssue={shared?.id ?? null} />;
}

async function loadInitial(date?: string) {
  try {
    const dates = await getAvailableDates();
    return { dates, briefing: await briefingOf(date && dates.includes(date) ? date : dates[0]) };
  } catch (e) {
    if (e instanceof DataUnavailableError) return { error: e.message };
    throw e;
  }
}

/** 서버가 오늘 자료를 읽는 동안: 빈 화면 글자 대신 위쪽 막대 + 어두운 지도 + 목록 칸 모양 (2026-12-20 최적화) */
function RadarSkeleton() {
  return (
    <div className="flex h-dvh flex-col bg-canvas" role="status" aria-label="지도를 불러오는 중">
      {/* 휴대폰 머리 막대는 세 줄(146px)이라 뼈대도 같은 높이로 — 아니면 실제 화면으로 바뀔 때 지도가 아래로 밀려 들썩임 (2026-12-20 속도 점검) */}
      <div className="flex h-[146px] flex-col justify-center gap-2.5 px-4 md:h-[60px] md:flex-row md:items-center md:justify-start md:gap-3">
        <div className="h-8 w-48 animate-pulse rounded-[4px] bg-line/70 md:h-9" />
        <div className="h-8 w-60 animate-pulse rounded-[4px] bg-line/70 md:hidden" />
        <div className="h-8 w-full animate-pulse rounded-[4px] bg-line/60 md:hidden" />
        <div className="hidden h-9 w-40 animate-pulse rounded-[4px] bg-line/70 md:block" />
        <div className="hidden h-9 w-[420px] animate-pulse rounded-[4px] bg-line/70 lg:block" />
      </div>
      <div className="flex min-h-0 flex-1 gap-3 md:p-3 md:pt-0">
        <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-[#0b1220] md:rounded-[4px]">
          <div className="aspect-square h-[60%] rounded-full border border-[#8cbeff]/20" />
          <span className="absolute bottom-8 text-[13px] font-semibold tracking-wide text-white/60">오늘 이슈를 불러오는 중…</span>
        </div>
        <div className="hidden w-[340px] animate-pulse flex-col gap-2 md:flex">
          <div className="h-24 rounded-[4px] bg-line/70" />
          <div className="h-16 rounded-[4px] bg-line/60" />
          <div className="h-16 rounded-[4px] bg-line/60" />
          <div className="h-16 rounded-[4px] bg-line/60" />
        </div>
      </div>
    </div>
  );
}

function Notice({ title, detail }: { title: string; detail?: string }) {
  return (
    <main className="flex h-full flex-col items-center justify-center gap-1.5 text-center">
      <p className="text-[15.5px] font-semibold text-ink-2">{title}</p>
      {detail && <p className="text-[13.5px] text-mute">{detail}</p>}
    </main>
  );
}
