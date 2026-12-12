// 통계에서 세지 않는 가벼운 행 (서버·화면 공용, 2026-12-12 StatsView 에서 옮김)
import type { StatsRow } from "./stats";

/** 대기질 '나쁨'(가벼운 단계) — 통계 숫자에서는 빼고 '매우나쁨'만 센다 */
export const isLightAir = (r: StatsRow) => r.p === "airkorea_air" && r.k === "대기질 나쁨";
/**
 * 교통은 실제 사고만 센다 (2026-12-08 사용자 요청: 교통이 너무 많음) — 고속도로 노면 날씨 안내(강우·안개·노면습기…, 기상과 겹침)와
 * 차 고장·장애물(가벼운 돌발)은 뺀다. "교통사고(고장차)"처럼 사고인 것은 센다. 지도는 그대로
 */
export const isMinorTraffic = (r: StatsRow) =>
  r.c === "traffic" && !/사고/.test(r.k) && /강우|안개|노면|강설|결빙|적설|강풍|고장|장애물|낙하물|포트홀/.test(r.k);
export const isCounted = (r: StatsRow) => !isLightAir(r) && !isMinorTraffic(r);
