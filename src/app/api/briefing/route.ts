// GET /api/briefing            → 오늘(KST) 브리핑 + 날짜 목록
// GET /api/briefing?date=YYYY-MM-DD → 해당 날짜 브리핑 + 날짜 목록
// GET /api/briefing?fresh=1         → 오래된 출처를 먼저 수집하고(최대 25초) 최신 브리핑을 돌려준다 (첫 화면 '시작하기')
import { createHash } from "node:crypto";
import { after } from "next/server";
import { DataUnavailableError, getAvailableDates, getBriefing } from "@/lib/briefing";
import { refreshIfStale } from "@/lib/refresh";

const FRESH_WAIT_MS = 25_000;

export async function GET(request: Request) {
  const param = new URL(request.url).searchParams.get("date");
  if (param !== null && !/^\d{4}-\d{2}-\d{2}$/.test(param)) {
    return Response.json({ error: "date 파라미터는 YYYY-MM-DD 형식이어야 합니다." }, { status: 400 });
  }
  if (new URL(request.url).searchParams.get("fresh") === "1") {
    // 출처별 수집 간격은 그대로 지킨다 (방금 모은 출처는 다시 부르지 않음)
    await Promise.race([refreshIfStale(), new Promise((r) => setTimeout(r, FRESH_WAIT_MS))]);
  } else {
    // 화면을 열어둔 사람이 2분마다 부르므로, 이때 데이터가 오래됐으면 응답 뒤에 수집한다
    after(() => refreshIfStale());
  }
  try {
    const dates = await getAvailableDates();
    const date = param ?? dates[0];
    if (!dates.includes(date)) {
      return Response.json({ error: "해당 날짜의 데이터가 없습니다." }, { status: 404 });
    }
    const briefing = await getBriefing(date);
    // 2분마다 부르는 화면이 내용이 그대로면 본문(압축 30KB 안팎)을 다시 받지 않도록 ETag 로 304 를 돌려준다.
    // generatedAt 은 1분마다 바뀌는 계산 시각이라 비교에서 뺀다. private: CDN 에는 저장하지 않는다.
    const body = JSON.stringify({ dates, briefing });
    const tag = `W/"${createHash("sha1").update(JSON.stringify({ dates, briefing: { ...briefing, generatedAt: "" } })).digest("base64url")}"`;
    const headers = { "Cache-Control": "private, no-cache", ETag: tag };
    if (request.headers.get("if-none-match") === tag) return new Response(null, { status: 304, headers });
    return new Response(body, { headers: { ...headers, "Content-Type": "application/json" } });
  } catch (e) {
    if (e instanceof DataUnavailableError) return Response.json({ error: e.message }, { status: 503 });
    throw e;
  }
}
