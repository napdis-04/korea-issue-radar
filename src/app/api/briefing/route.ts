import { getBriefing } from "@/lib/briefing";

export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get("date") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return Response.json({ error: "date 파라미터는 YYYY-MM-DD 형식이어야 합니다." }, { status: 400 });
  }
  const briefing = await getBriefing(date);
  if (!briefing) {
    return Response.json({ error: "해당 날짜의 브리핑이 없습니다." }, { status: 404 });
  }
  return Response.json(briefing);
}
