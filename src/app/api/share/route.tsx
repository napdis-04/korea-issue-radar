// GET /api/share?date=YYYY-MM-DD&issue=<id> → 사건 하나 공유 카드 (PNG 1200×630)
// 2026-12-20 사용자 "2번(사건 하나만 공유하는 링크) 실행": /radar?issue=…&date=… 주소를 카톡에 보내면 이 그림이 미리보기로 뜬다.
// 원문(재난문자)은 고치지 않는다는 이용 조건이 있어 그림에는 원문을 넣지 않고 제목·지역·상태·시각·점수만.
import { ImageResponse } from "next/og";
import { DataUnavailableError, getAvailableDates, getBriefing } from "@/lib/briefing";
import { markOf } from "@/lib/categories";
import { formatDateLabel, issueTime } from "@/lib/format";
import { loadFonts } from "@/lib/ogFonts";
import { SOURCES } from "@/lib/sources";

const W = 1200;
const H = 630;
const BAND = ["낮음", "보통", "관심", "높음", "위험"];
const BAND_COLOR = ["#64748b", "#ca8a04", "#ea580c", "#dc2626", "#9f1239"];
const band = (s: number) => (s >= 8.5 ? 4 : s >= 7 ? 3 : s >= 5.5 ? 2 : s >= 4 ? 1 : 0);

export async function GET(req: Request) {
  const u = new URL(req.url);
  const id = u.searchParams.get("issue") ?? "";
  const date = u.searchParams.get("date") ?? "";
  const found = await findIssue(id, date);
  if (!found) return Response.redirect(new URL("/api/report", u.origin), 302);
  {
    const { i, d, latest, fonts } = found;
    const mark = markOf(i);
    const b = band(i.score);
    const status = i.resolved ? "끝남" : latest ? "진행 중" : "기록";
    return new ImageResponse(
      (
        <div style={{ width: W, height: H, display: "flex", flexDirection: "column", background: "#0f1623", color: "#e8edf5", fontFamily: "Pretendard", padding: "56px 64px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 26, fontWeight: 700, color: "#9fb0c9" }}>
            <div style={{ width: 14, height: 14, borderRadius: 7, background: "#38bdf8" }} />
            KOREA ISSUE RADAR
            <div style={{ marginLeft: "auto", display: "flex", fontWeight: 500 }}>{formatDateLabel(d)}</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 64 }}>
            <div style={{ display: "flex", background: mark.color, color: "#fff", fontSize: 30, fontWeight: 800, padding: "6px 16px", borderRadius: 4 }}>{mark.label}</div>
            <div style={{ display: "flex", background: BAND_COLOR[b], color: "#fff", fontSize: 30, fontWeight: 800, padding: "6px 16px", borderRadius: 4 }}>
              {`${BAND[b]} ${i.score.toFixed(1)}`}
            </div>
            <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: i.resolved ? "#94a3b8" : "#fbbf24", marginLeft: 6 }}>{`● ${status}`}</div>
          </div>
          <div style={{ display: "flex", fontSize: i.title.length > 22 ? 58 : 70, fontWeight: 800, lineHeight: 1.2, marginTop: 30, color: "#ffffff" }}>{i.title}</div>
          <div style={{ display: "flex", fontSize: 34, fontWeight: 500, marginTop: 20, color: "#c3cede" }}>{`${i.regionLabel} · ${issueTime(i)}`}</div>
          <div style={{ display: "flex", marginTop: "auto", alignItems: "flex-end", justifyContent: "space-between", fontSize: 24, color: "#8a9bb5" }}>
            <div style={{ display: "flex" }}>{`출처: ${SOURCES[i.provider].short} · 공식 자료 원문은 링크에서`}</div>
            <div style={{ display: "flex", color: "#38bdf8", fontWeight: 700 }}>누르면 지도·주변 CCTV</div>
          </div>
        </div>
      ),
      { width: W, height: H, fonts, headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } },
    );
  }
}

async function findIssue(id: string, date: string) {
  try {
    const dates = await getAvailableDates();
    const d = dates.includes(date) ? date : dates[0];
    const [briefing, fonts] = await Promise.all([getBriefing(d), loadFonts()]);
    const i = briefing.issues.find((x) => x.id === id);
    return i ? { i, d, latest: d === dates[0], fonts } : null;
  } catch (e) {
    if (e instanceof DataUnavailableError) return null;
    throw e;
  }
}
