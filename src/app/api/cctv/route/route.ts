import { connection } from "next/server";
import { cctvAlong, loadCctvList } from "@/lib/cctv";
import { getSupabase } from "@/lib/store";

// POST /api/cctv/route  { path: [[위도, 경도], …] } → 그 길 300m 안의 도로 CCTV (출발지에서 가까운 순)
// 경로 확인의 "CCTV만 보기" (2026-12-20). 경로 좌표가 길어 주소 대신 본문으로 받는다.
export async function POST(req: Request) {
  await connection();
  const body = (await req.json().catch(() => null)) as { path?: unknown } | null;
  const path = Array.isArray(body?.path) ? (body.path as unknown[]) : null;
  const ok =
    path &&
    path.length >= 2 &&
    path.length <= 50_000 &&
    path.every((p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0] as number) <= 90 && Math.abs(p[1] as number) <= 180);
  if (!ok) return Response.json({ error: "path 가 필요합니다." }, { status: 400 });
  const db = getSupabase();
  const list = db ? await loadCctvList(db) : null;
  if (!list) return Response.json({ at: null, items: [] });
  return Response.json({ at: list.at, items: cctvAlong(list, path as [number, number][]) });
}
