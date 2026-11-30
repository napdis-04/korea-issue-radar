// GET /api/briefing            → 오늘(KST) 브리핑 + 날짜 목록
// GET /api/briefing?date=YYYY-MM-DD → 해당 날짜 브리핑 + 날짜 목록
import { DataUnavailableError, getAvailableDates, getBriefing } from "@/lib/briefing";

export async function GET(request: Request) {
  const param = new URL(request.url).searchParams.get("date");
  if (param !== null && !/^\d{4}-\d{2}-\d{2}$/.test(param)) {
    return Response.json({ error: "date 파라미터는 YYYY-MM-DD 형식이어야 합니다." }, { status: 400 });
  }
  try {
    const dates = await getAvailableDates();
    const date = param ?? dates[0];
    if (!dates.includes(date)) {
      return Response.json({ error: "해당 날짜의 데이터가 없습니다." }, { status: 404 });
    }
    const briefing = await getBriefing(date);
    return Response.json({ dates, briefing }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof DataUnavailableError) return Response.json({ error: e.message }, { status: 503 });
    throw e;
  }
}
