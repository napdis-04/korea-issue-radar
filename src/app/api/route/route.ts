// GET /api/route?o=lat,lng&d=lat,lng → 카카오모빌리티 자동차 추천 경로 (거리·시간·경로 선·도로 이름)
import { findRoute, KakaoError } from "@/lib/kakao";

/** "37.5,127.0" → 한국 근처 좌표만 받음 */
function point(raw: string | null): { lat: number; lng: number } | null {
  const m = raw?.match(/^(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return lat >= 32 && lat <= 39.5 && lng >= 124 && lng <= 132 ? { lat, lng } : null;
}

export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;
  const o = point(sp.get("o"));
  const d = point(sp.get("d"));
  if (!o || !d) return Response.json({ error: "출발지·도착지 좌표가 올바르지 않아요." }, { status: 400 });
  try {
    // 길 막힘을 반영하는 경로라 짧게 (5분)
    return Response.json(await findRoute(o, d), { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } });
  } catch (e) {
    if (e instanceof KakaoError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
