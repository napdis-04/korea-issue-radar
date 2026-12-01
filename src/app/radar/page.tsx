import { after, connection } from "next/server";
import { Suspense } from "react";
import RadarApp from "@/components/RadarApp";
import { DataUnavailableError, getAvailableDates, getBriefing } from "@/lib/briefing";
import { refreshIfStale } from "@/lib/refresh";

export default function RadarPage({ searchParams }: PageProps<"/radar">) {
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
