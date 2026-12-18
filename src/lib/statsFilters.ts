// 통계에서 세지 않는 가벼운 행 (서버·화면 공용, 2026-12-12 StatsView 에서 옮김)
import type { StatsRow } from "./stats";

/** 대기질 '나쁨'(가벼운 단계) — 통계 숫자에서는 빼고 '매우나쁨'만 센다 */
// 글자가 깨져 들어온 "대기질 ?쁨" 한 건도 '나쁨'으로 본다 (매우나쁨만 센다)
export const isLightAir = (r: StatsRow) => r.p === "airkorea_air" && r.k.startsWith("대기질") && !r.k.includes("매우");
/**
 * 교통은 실제 사고만 센다 (2026-12-08 사용자 요청: 교통이 너무 많음) — 고속도로 노면 날씨 안내(강우·안개·노면습기…, 기상과 겹침)와
 * 차 고장·장애물(가벼운 돌발)은 뺀다. "교통사고(고장차)"처럼 사고인 것은 센다. 지도는 그대로
 */
export const isMinorTraffic = (r: StatsRow) =>
  r.c === "traffic" && !/사고/.test(r.k) && /강우|안개|노면|강설|결빙|적설|강풍|고장|장애물|낙하물|포트홀/.test(r.k);
export const isCounted = (r: StatsRow) => !isLightAir(r) && !isMinorTraffic(r);

/**
 * 통계 "유형별 이슈"에서 같은 재난을 한 이름으로 묶는다 (2026-12-18 점검: "대설 특보"와 "대설", "교통사고(추돌사고)"와 "교통사고"가 따로 셌음).
 * 기상청 특보 → 재난 이름(대설·풍랑…), 교통사고 세부(추돌·단독…) → 교통사고, 고장·낙하물 표기 통일. 원본 데이터와 지도는 그대로.
 */
export function kindGroup(k: string): string {
  const t = k.trim();
  if (/^교통사고(\(.*\))?$/.test(t) || t === "단독사고") return "교통사고";
  if (t === "고장" || t === "고장차" || t === "고장 차량") return "고장 차량";
  if (t === "낙하물" || t === "장애물" || t === "낙하물·장애물") return "낙하물·장애물";
  if (t === "도로 강설") return "도로 적설";
  const warn = t.match(/^(.+) 특보$/);
  if (warn) return warn[1];
  return t;
}
