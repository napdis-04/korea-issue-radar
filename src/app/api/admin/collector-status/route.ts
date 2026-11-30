// 개발·관리자용 수집 상태 확인
//   GET /api/admin/collector-status
//   헤더: Authorization: Bearer <ADMIN_STATUS_TOKEN>
// API 키 값은 절대 응답에 포함하지 않는다 (설정 여부만 true/false).

import { timingSafeEqual } from "node:crypto";
import { getCollectorStatus, getSupabase } from "@/lib/store";

function authorized(header: string | null): boolean {
  const expected = process.env.ADMIN_STATUS_TOKEN?.trim();
  if (!expected || !header?.startsWith("Bearer ")) return false;
  const given = Buffer.from(header.slice(7).trim());
  const want = Buffer.from(expected);
  return given.length === want.length && timingSafeEqual(given, want);
}

export async function GET(request: Request) {
  // 헤더를 먼저 읽어 요청 시점 실행(캐시·사전 렌더링 없음)을 보장한다
  if (!authorized(request.headers.get("authorization"))) {
    return Response.json({ error: "인증이 필요합니다." }, { status: 401 });
  }
  const db = getSupabase();
  if (!db) {
    return Response.json({ error: "Supabase 환경 변수가 설정되지 않았습니다." }, { status: 503 });
  }
  try {
    const providers = await getCollectorStatus(db);
    return Response.json(
      { checkedAt: new Date().toISOString(), providers },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ error: "상태 조회 중 오류가 발생했습니다." }, { status: 500 });
  }
}
