// GET /api/anomaly            → 오늘(KST) 평소 대비 (같은 시각까지 지난 30일 평균과 비교)
// GET /api/anomaly?date=YYYY-MM-DD → 그날 하루 전체를 그 전 30일 평균과 비교
import { DataUnavailableError } from "@/lib/briefing";
import { computeAnomaly } from "@/lib/anomaly";
import { kstDate } from "@/lib/official";
import { getStats } from "@/lib/stats";

export async function GET(request: Request) {
  const param = new URL(request.url).searchParams.get("date");
  if (param !== null && !/^\d{4}-\d{2}-\d{2}$/.test(param)) {
    return Response.json({ error: "date 파라미터는 YYYY-MM-DD 형식이어야 합니다." }, { status: 400 });
  }
  try {
    const now = new Date();
    const today = kstDate(now);
    const date = param ?? today;
    const stats = await getStats(0);
    if (!stats.dates.includes(date)) return Response.json({ error: "해당 날짜의 데이터가 없습니다." }, { status: 404 });
    const hour = date === today ? new Date(now.getTime() + 9 * 3600_000).getUTCHours() : null;
    return Response.json(computeAnomaly(stats.rows, stats.dates, date, hour, stats.firstSeen), { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } });
  } catch (e) {
    if (e instanceof DataUnavailableError) return Response.json({ error: e.message }, { status: 503 });
    throw e;
  }
}
