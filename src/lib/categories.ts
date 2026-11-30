import type { Category } from "./types";

export interface CategoryMeta {
  label: string;
  short: string;
  color: string;
  /** 24x24 viewBox 라인 아이콘 path */
  icon: string;
}

export const CATEGORY_ORDER: Category[] = ["disaster", "rally", "traffic", "security", "economy", "politics"];

export const CATEGORIES: Record<Category, CategoryMeta> = {
  disaster: {
    label: "긴급재난/사고",
    short: "재난·사고",
    color: "#C2412D",
    icon: "M12 3.5 2.5 20h19L12 3.5Z M12 10v4.5 M12 17.2v.3",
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
    label: "안보/외교",
    short: "안보·외교",
    color: "#5A58AD",
    icon: "M12 3 19.5 6v5.6c0 4.6-3.2 7.9-7.5 9.4-4.3-1.5-7.5-4.8-7.5-9.4V6L12 3Z",
  },
  economy: {
    label: "경제/산업",
    short: "경제·산업",
    color: "#0E8573",
    icon: "M3 17.5 9 11.5l4 4 8-8 M15 7.5h6v6",
  },
  politics: {
    label: "정치/정책",
    short: "정치·정책",
    color: "#2E62C4",
    icon: "M3 20.5h18 M5.5 20.5v-9 M10 20.5v-9 M14 20.5v-9 M18.5 20.5v-9 M2.5 10 12 4.5l9.5 5.5",
  },
};

export function iconSvg(category: Category, size = 14, stroke = "#fff"): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${CATEGORIES[category].icon}"/></svg>`;
}
