import { connection } from "next/server";
import { loadCctvList, nearestCctv } from "@/lib/cctv";
import { getSupabase } from "@/lib/store";

// GET /api/cctv?lat=37.39&lng=127.03 → 그 지점 3km 안의 도로 CCTV 최대 3대
export async function GET(req: Request) {
  await connection();
  const u = new URL(req.url);
  const lat = Number(u.searchParams.get("lat"));
  const lng = Number(u.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 32 || lat > 40 || lng < 123 || lng > 133) {
    return Response.json({ error: "lat, lng 가 필요합니다." }, { status: 400 });
  }
  const db = getSupabase();
  const list = db ? await loadCctvList(db) : null;
  if (!list) return Response.json({ at: null, items: [] }, { headers: { "Cache-Control": "no-store" } });
  return Response.json(
    { at: list.at, items: nearestCctv(list, lat, lng) },
    // 영상 주소가 목록을 받을 때마다 바뀌므로 짧게만 캐시
    { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } },
  );
}
