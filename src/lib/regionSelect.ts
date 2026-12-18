// 지도에서 고른 지역(시·도 / 시·군·구)과 그 안의 이슈 판별. 경계는 public/geo/{sido,sgg}.json (scripts/build-boundaries.mjs).

import type { Issue } from "./types";

export type RegionLevel = "sido" | "sgg";

export interface SelectedRegion {
  level: RegionLevel;
  code: string;
  /** "강원" / "강원 강릉시" */
  name: string;
  /** 소속 시·도 짧은 이름 */
  sido: string;
  /** [경도, 위도] 링들 — 짝수·홀수 규칙으로 안팎 판정 (구멍 포함) */
  rings: [number, number][][];
  bbox: [number, number, number, number];
  /** 지역 검색으로 고른 것: 지도가 그곳으로 날아가야 함 */
  fly?: boolean;
}

export interface RegionFeature {
  type: "Feature";
  properties: { code: string; name: string; sido: string };
  geometry: { type: "MultiPolygon"; coordinates: [number, number][][][] };
}

export function toSelected(f: RegionFeature, level: RegionLevel): SelectedRegion {
  const rings = f.geometry.coordinates.flat();
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const ring of rings)
    for (const [x, y] of ring) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  return { level, code: f.properties.code, name: f.properties.name, sido: f.properties.sido, rings, bbox: [minX, minY, maxX, maxY] };
}

export function pointInRegion(lat: number, lng: number, r: SelectedRegion): boolean {
  const [minX, minY, maxX, maxY] = r.bbox;
  if (lng < minX || lng > maxX || lat < minY || lat > maxY) return false;
  let inside = false;
  for (const ring of r.rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** 지역 안 이슈인지: 위치가 있으면 경계 안인지, 없으면(넓은 특보 등) 지역 이름이 적혀 있는지 */
export function issueInRegion(i: Issue, r: SelectedRegion): boolean {
  if (i.location) return pointInRegion(i.location.lat, i.location.lng, r);
  const word = r.level === "sido" ? r.name : (r.name.split(" ").at(-1) ?? r.name);
  return i.regionLabel.includes(word);
}

/** 확대 수준에 따라 보여 줄 경계 단계 */
export const SGG_ZOOM = 9;
