// 지역 이름 → 대표 좌표. 외부 API 없이 src/data/regions.json (행정동 경계 중심점) 으로 찾는다.
// 서버 전용: 클라이언트 컴포넌트에서 import 하지 말 것 (238KB 표가 브라우저로 간다).

import REGIONS_JSON from "@/data/regions.json";

interface RegionTable {
  source: string;
  /** 공백 없는 전체 이름 → [위도, 경도] */
  points: Record<string, [number, number]>;
  /** 시·도 → 시·군·구 이름 목록 */
  sgg: Record<string, string[]>;
}
const REGIONS = REGIONS_JSON as unknown as RegionTable;
const POINTS = REGIONS.points;
const SGG = REGIONS.sgg;

export interface Point {
  lat: number;
  lng: number;
}

/** 옛 이름·약칭 → 현재 시·도 이름 (재난문자, 기상특보 구역명 공통) */
const SIDO_ALIAS: Record<string, string> = {
  서울: "서울특별시",
  부산: "부산광역시",
  대구: "대구광역시",
  인천: "인천광역시",
  대전: "대전광역시",
  울산: "울산광역시",
  세종: "세종특별자치시",
  경기: "경기도",
  강원도: "강원특별자치도",
  강원: "강원특별자치도",
  충북: "충청북도",
  충남: "충청남도",
  전라북도: "전북특별자치도",
  전북자치도: "전북특별자치도",
  전북: "전북특별자치도",
  전라남도: "전남광주통합특별시",
  광주광역시: "전남광주통합특별시",
  전남광주통합시: "전남광주통합특별시",
  전남: "전남광주통합특별시",
  광주: "전남광주통합특별시",
  경북: "경상북도",
  경남: "경상남도",
  제주도: "제주특별자치도",
  제주: "제주특별자치도",
};

const SIDO_SHORT: Record<string, string> = {
  서울특별시: "서울",
  부산광역시: "부산",
  대구광역시: "대구",
  인천광역시: "인천",
  대전광역시: "대전",
  울산광역시: "울산",
  세종특별자치시: "세종",
  경기도: "경기",
  강원특별자치도: "강원",
  충청북도: "충북",
  충청남도: "충남",
  전북특별자치도: "전북",
  전남광주통합특별시: "전남광주",
  경상북도: "경북",
  경상남도: "경남",
  제주특별자치도: "제주",
};

const toPoint = (p: [number, number] | undefined): Point | null => (p ? { lat: p[0], lng: p[1] } : null);

function canonicalSido(token: string): string {
  return SIDO_ALIAS[token] ?? token;
}

/**
 * 재난문자 수신지역 하나("경상북도 경산시 진량읍", "경기도 수원시 전체") → 좌표.
 * 가장 자세한 단계부터 찾고, 없으면 한 단계씩 넓힌다. 끝내 없으면 null.
 */
export function locateRegion(name: string): Point | null {
  const tokens = name.trim().split(/\s+/).filter((t) => t && t !== "전체");
  if (tokens.length === 0) return null;
  tokens[0] = canonicalSido(tokens[0]);
  for (let n = tokens.length; n >= 1; n--) {
    const p = toPoint(POINTS[tokens.slice(0, n).join("")]);
    if (p) return p;
  }
  return null;
}

/** "경상북도 경산시 진량읍" → "경북 경산시 진량읍" */
export function shortRegion(name: string): string {
  const tokens = name.trim().split(/\s+/).filter((t) => t && t !== "전체");
  if (tokens.length === 0) return name.trim();
  const sido = canonicalSido(tokens[0]);
  tokens[0] = SIDO_SHORT[sido] ?? tokens[0];
  return tokens.join(" ");
}

/** "a, b(c, d), e" → ["a", "b(c, d)", "e"] (괄호 안 쉼표는 나누지 않음) */
export function splitTopLevel(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** 시·군·구 이름에서 "시/군/구"를 뗀 앞부분: "고양시일산서구" → "고양", "서귀포시" → "서귀포" */
function sggBase(sgg: string): string {
  return sgg.replace(/^(.+?)[시군구].*$/, "$1");
}

/** 섬 특보구역 → 시·군·구+읍·면 (이름만으로는 시·군을 못 찾아 시·도 한가운데로 찍히던 것) */
const ISLAND_ZONES: Record<string, string> = {
  "흑산도.홍도": "신안군흑산면",
  "거문도.초도": "여수시삼산면",
  추자도: "제주시추자면",
};

/** 특보구역 세부 이름("동해평지", "서귀포시남부", "인천영종") → 해당 시·도 안의 시·군·구 */
function matchZone(sido: string, zone: string): string | null {
  const island = ISLAND_ZONES[zone.replace(/\s+/g, "")];
  if (island) return island;
  const list = SGG[sido];
  if (!list) return null;
  const shortSido = SIDO_SHORT[sido];
  const z = zone.replace(/\(.*\)/g, "").replace(/\s+/g, "");
  const candidates = [z, shortSido && z.startsWith(shortSido) ? z.slice(shortSido.length) : null].filter(Boolean) as string[];
  let best: string | null = null;
  for (const c of candidates) {
    for (const sgg of list) {
      const base = sggBase(sgg);
      if (base.length >= 2 && c.startsWith(base) && (!best || base.length > sggBase(best).length)) best = sgg;
    }
    if (best) return best;
  }
  return null;
}

/** 시·도 단위로 묶이지 않는 특보구역 */
const SPECIAL_AREAS: Record<string, string> = {
  "울릉도.독도": "경상북도울릉군",
  서해5도: "인천광역시옹진군백령면",
};

/**
 * 기상특보 해당구역 문자열 → 육상 지점 목록.
 * 예) "강원도(동해평지, 삼척평지), 경상북도(영덕, 포항)" → 동해시·삼척시·영덕군·포항시 좌표
 * 바다 구역(…앞바다, …먼바다)은 지도에 찍지 않는다.
 */
export function locateWarningAreas(text: string): { points: Point[]; names: string[] } {
  const points: Point[] = [];
  const names: string[] = [];
  for (const area of splitTopLevel(text)) {
    if (/바다/.test(area)) continue;
    const m = area.match(/^([^(]+)(?:\((.*)\))?$/);
    if (!m) continue;
    const head = m[1].trim();
    const special = SPECIAL_AREAS[head];
    if (special) {
      const p = toPoint(POINTS[special]);
      if (p) points.push(p);
      names.push(head);
      continue;
    }
    const sido = canonicalSido(head);
    if (!POINTS[sido]) continue;
    names.push(SIDO_SHORT[sido] ?? sido);
    const zones = m[2] ? splitTopLevel(m[2]) : [];
    const found = new Set<string>();
    for (const zone of zones) {
      const sgg = matchZone(sido, zone);
      if (sgg) found.add(sgg);
    }
    if (found.size === 0) {
      const p = toPoint(POINTS[sido]);
      if (p) points.push(p);
    } else {
      for (const sgg of found) {
        const p = toPoint(POINTS[sido + sgg]);
        if (p) points.push(p);
      }
    }
  }
  return { points, names: [...new Set(names)] };
}

/** 두 지점 거리(km) */
function km(a: Point, b: Point): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** 이 반경을 넘게 흩어진 지역 묶음은 한 점으로 찍지 않는다 (전국·광역 이슈로 표시) */
export const MAX_SPREAD_KM = 100;

/** 여러 지점의 대표 좌표. 너무 넓게 흩어져 있으면 null. */
export function representativePoint(points: Point[]): Point | null {
  if (points.length === 0) return null;
  const c = {
    lat: points.reduce((s, p) => s + p.lat, 0) / points.length,
    lng: points.reduce((s, p) => s + p.lng, 0) / points.length,
  };
  if (points.some((p) => km(c, p) > MAX_SPREAD_KM)) return null;
  return { lat: Number(c.lat.toFixed(4)), lng: Number(c.lng.toFixed(4)) };
}
