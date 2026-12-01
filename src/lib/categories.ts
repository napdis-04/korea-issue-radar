import type { Category, Issue } from "./types";

export interface CategoryMeta {
  label: string;
  short: string;
  color: string;
  /** 24x24 viewBox 라인 아이콘 path */
  icon: string;
}

export const CATEGORY_ORDER: Category[] = ["disaster", "weather", "flood", "dust", "rally", "traffic", "security"];

export const CATEGORIES: Record<Category, CategoryMeta> = {
  disaster: {
    label: "긴급재난/사고",
    short: "재난·사고",
    color: "#C2412D",
    icon: "M12 3.5 2.5 20h19L12 3.5Z M12 10v4.5 M12 17.2v.3",
  },
  weather: {
    label: "기상/날씨",
    short: "기상",
    color: "#5B57B0",
    // 구름 + 빗줄기 (점수 기준표의 기상특보 아이콘과 같음)
    icon: "M7 17.5h10a4 4 0 0 0 .6-8 5.5 5.5 0 0 0-10.7 1A3.5 3.5 0 0 0 7 17.5Z M9 20.5l1-1.5 M13 20.5l1-1.5",
  },
  flood: {
    label: "홍수/하천",
    short: "홍수",
    color: "#0E8A8C",
    // 물결 세 줄
    icon: "M3 8.5c1.5-1.3 3-1.3 4.5 0s3 1.3 4.5 0 3-1.3 4.5 0 3 1.3 4.5 0 M3 13c1.5-1.3 3-1.3 4.5 0s3 1.3 4.5 0 3-1.3 4.5 0 3 1.3 4.5 0 M3 17.5c1.5-1.3 3-1.3 4.5 0s3 1.3 4.5 0 3-1.3 4.5 0 3 1.3 4.5 0",
  },
  dust: {
    label: "미세먼지/대기",
    short: "미세먼지",
    color: "#6A7586",
    // 바람결 + 먼지 알갱이
    icon: "M3 9h9.5a2.5 2.5 0 1 0-2.5-2.5 M3 13h14.5a2.5 2.5 0 1 1-2.5 2.5 M3 17h6 M18 7.5h.01 M20.5 11h.01 M12.5 18.5h.01",
  },
  rally: {
    label: "집회/행사",
    short: "집회·행사",
    color: "#B87211",
    icon: "M5.5 21V4 M5.5 4.5h11.5l-2.5 4 2.5 4H5.5",
  },
  traffic: {
    label: "교통/도로",
    short: "교통",
    color: "#1D78A8",
    // 자동차 정면 라인 아이콘 (차체·창·전조등·바퀴)
    icon: "M5 16.5v-4.3l1.7-4.6A2 2 0 0 1 8.6 6.3h6.8a2 2 0 0 1 1.9 1.3L19 12.2v4.3Z M5.2 12.2h13.6 M7.6 14.4h1.6 M14.8 14.4h1.6 M6.8 16.5v2.2 M17.2 16.5v2.2",
  },
  security: {
    label: "안보/군사",
    short: "안보·군사",
    color: "#3E7B4F",
    // 방패 + 계급장(V자 두 줄)
    icon: "M12 3 19.5 6v5.6c0 4.6-3.2 7.9-7.5 9.4-4.3-1.5-7.5-4.8-7.5-9.4V6L12 3Z M8.6 9.6 12 12l3.4-2.4 M8.6 13.2 12 15.6l3.4-2.4",
  },
};

export function iconSvg(category: Category, size = 14, stroke = "#fff"): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${CATEGORIES[category].icon}"/></svg>`;
}

// ── 이슈별 표시 모양 ──────────────────────────────────────
// 기본은 분류 아이콘. 지진(재난·사고 분류)과 도로 기상(교통 분류)만 분류 색은 두고 모양을 바꾼다.
// 아이콘은 "점수 기준" 창의 출처별 머리 아이콘과 같다 (scoreGuide.ts 가 여기 값을 씀).

/** 재난문자 재난 종류 중 날씨 관련 (기상 안내) → "기상" 분류 */
export const WEATHER_KINDS = new Set(["한파", "대설", "강풍", "안개", "호우", "풍랑", "태풍", "건조", "폭염", "황사", "미세먼지", "해일"]);

export const WEATHER_MARK = { label: CATEGORIES.weather.label, short: CATEGORIES.weather.short, color: CATEGORIES.weather.color, icon: CATEGORIES.weather.icon };

export const QUAKE_MARK = {
  label: "지진",
  short: "지진",
  color: "#94612A",
  // 지진파
  icon: "M2.5 12h3l2-5 3.5 10 3-8 2 3h5.5",
};

/** 미세먼지 분류 안에서: 주의보·경보 발령(바람결 아이콘)과 실시간 측정 나쁨(계기판 아이콘)을 구분한다 */
export const DUST_MARK = { label: "미세먼지 경보", short: "미세먼지 경보", color: CATEGORIES.dust.color, icon: CATEGORIES.dust.icon };

export const AIR_MARK = {
  label: "실시간 대기질",
  short: "대기질",
  color: CATEGORIES.dust.color,
  // 반원 계기판 + 바늘
  icon: "M4 16.5a8 8 0 0 1 16 0 M12 16.5l3.8-4.6 M6.6 12.2l1.2.8 M12 8.5v1.4 M17.4 12.2l-1.2.8 M12 16.5h.01",
};

export const FLOOD_MARK = { label: CATEGORIES.flood.label, short: CATEGORIES.flood.short, color: CATEGORIES.flood.color, icon: CATEGORIES.flood.icon };

/** 도로 돌발 중 날씨 때문에 생긴 상황. 교통 분류에서 "도로 …" 종류는 도로 기상뿐 (official.ts classifyIncident·classifyExpressway) */
const ROAD_WEATHER_RE = /^도로 /;

export interface IssueMark {
  label: string;
  color: string;
  icon: string;
}

type MarkInput = Pick<Issue, "category" | "provider" | "kind">;

/** 이슈 하나의 표시 모양 (색·아이콘·이름표) */
export function markOf(i: MarkInput): IssueMark {
  if (i.provider === "kma_earthquake" || (i.provider === "safetydata_sms" && i.kind === "지진")) return QUAKE_MARK;
  if (i.provider === "airkorea_dust") return DUST_MARK;
  if (i.provider === "airkorea_air") return AIR_MARK;
  const meta = CATEGORIES[i.category];
  // 도로 기상은 교통 분류 색을 유지하고 모양만 구름으로
  if (i.category === "traffic" && ROAD_WEATHER_RE.test(i.kind)) return { label: meta.label, color: meta.color, icon: WEATHER_MARK.icon };
  return { label: meta.label, color: meta.color, icon: meta.icon };
}

export function pathSvg(path: string, size = 14, stroke = "#fff"): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
}
