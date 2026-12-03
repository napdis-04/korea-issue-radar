// GET /api/stats?days=7   → 최근 7일 재난 통계용 이슈 행 (days: 1~60, 0 = 전체 기간)
import { DataUnavailableError } from "@/lib/briefing";
import { getStats } from "@/lib/stats";

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("days") ?? "7";
  const days = Number(raw);
  if (!Number.isInteger(days) || days < 0 || days > 60) {
    return Response.json({ error: "days 는 0~60 사이 정수여야 합니다." }, { status: 400 });
  }
  try {
    return Response.json(await getStats(days), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof DataUnavailableError) return Response.json({ error: e.message }, { status: 503 });
    throw e;
  }
}
