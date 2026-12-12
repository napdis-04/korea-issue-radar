import type { Metadata } from "next";
import { after, connection } from "next/server";
import { Suspense } from "react";
import { preload } from "react-dom";
import RadarApp from "@/components/RadarApp";
import { DataUnavailableError, getAvailableDates, getBriefing } from "@/lib/briefing";
import { refreshIfStale } from "@/lib/refresh";

const DESCRIPTION = "오늘 대한민국 재난·안전 이슈를 지도와 통계로 — 재난문자·기상특보·홍수·미세먼지·도로 사고 (공식 기관 7곳, AI 없음)";
// 카톡·SNS 에 지도 주소를 보내면 미리보기로 오늘의 리포트 카드(/api/report, 5분마다 새로 그림)가 뜬다 (2026-12-12)
export const metadata: Metadata = {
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

export default function RadarPage({ searchParams }: PageProps<"/radar">) {
  // 지도가 그리기 전에 꼭 받는 경계 파일을 HTML 과 함께 미리 받기 시작 (휴대폰 느린 회선에서 지도 첫 화면 약 1초 단축, 2026-12-03)
  preload("/geo/korea.json", { as: "fetch", crossOrigin: "anonymous" });
  preload("/geo/sido.json", { as: "fetch", crossOrigin: "anonymous" });
  return (
    <Suspense fallback={<Notice title="불러오는 중…" />}>
      <Radar searchParams={searchParams} />
    </Suspense>
  );
}

async function Radar({ searchParams }: { searchParams: PageProps<"/radar">["searchParams"] }) {
  await connection(); // 매 요청마다 DB 에서 최신 데이터를 읽는다 (사전 렌더링 안 함)
  after(() => refreshIfStale()); // 데이터가 오래됐으면 화면을 보낸 뒤 뒤에서 수집
  const fresh = (await searchParams).fresh === "1"; // 첫 화면 '시작하기'로 들어옴 → 화면에서 최신 수집을 한 번 더
  const data = await loadInitial();
  if ("error" in data) return <Notice title="데이터베이스에 연결할 수 없습니다." detail={data.error} />;
  return <RadarApp initialDates={data.dates} initialBriefing={data.briefing} fresh={fresh} />;
}

async function loadInitial() {
  try {
    const dates = await getAvailableDates();
    return { dates, briefing: await getBriefing(dates[0]) };
  } catch (e) {
    if (e instanceof DataUnavailableError) return { error: e.message };
    throw e;
  }
}

function Notice({ title, detail }: { title: string; detail?: string }) {
  return (
    <main className="flex h-full flex-col items-center justify-center gap-1.5 text-center">
      <p className="text-[15.5px] font-semibold text-ink-2">{title}</p>
      {detail && <p className="text-[13.5px] text-mute">{detail}</p>}
    </main>
  );
}
