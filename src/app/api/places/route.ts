// GET /api/places?q=강남역 → 카카오 장소 검색 (최대 8곳). 경로 확인의 출발·도착 자동완성
import { KakaoError, searchPlaces } from "@/lib/kakao";

export async function GET(request: Request) {
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim();
  if (q.length < 1 || q.length > 60) return Response.json({ error: "검색어는 1~60자여야 해요." }, { status: 400 });
  try {
    // 같은 검색어는 CDN 에 하루 저장 (장소는 자주 안 바뀜, 무료 사용량 아끼기)
    return Response.json({ places: await searchPlaces(q) }, { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } });
  } catch (e) {
    if (e instanceof KakaoError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
