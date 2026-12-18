// 경로 확인: 경로 선 근처의 이슈 고르기 (화면에서 계산 — 이미 받은 그날 이슈를 씀)
import type { Issue, Provider } from "./types";

export interface RouteHit {
  /** 출발지에서 경로를 따라 몇 km 지점 */
  alongKm: number;
  /** 경로에서 떨어진 거리 km */
  offKm: number;
}

/**
 * 경로에서 이 거리(km) 안이면 "가는 길의 이슈".
 * 지도 점이 어떤 위치냐에 따라 다르다: 도로 사고는 사고 지점 그대로라 좁게,
 * 재난문자는 시·군·구/읍·면·동 가운데 점이라 넓게, 기상특보는 특보 구역 가운데 점이라 더 넓게.
 */
export const ROUTE_BUFFER_KM: Record<Provider, number> = {
  its_incident: 0.6,
  ex_incident: 0.6,
  utic_incident: 0.6,
  hrfco_flood: 2,
  airkorea_dust: 5,
  airkorea_air: 5,
  safetydata_sms: 3,
  kma_warning: 15,
  kma_earthquake: 30,
};

const RAD = Math.PI / 180;

/** 경로 선 위 각 이슈의 위치. 해제·예방·시험 문자는 뺀다 */
export function matchRoute(path: [number, number][], issues: Issue[]): Map<string, RouteHit> {
  const hits = new Map<string, RouteHit>();
  if (path.length < 2) return hits;
  // 경로 가운데 위도로 평면 근사 (km)
  const lat0 = path[Math.floor(path.length / 2)][0] * RAD;
  const kx = 111.32 * Math.cos(lat0);
  const ky = 110.54;
  const pts = path.map(([la, ln]) => [ln * kx, la * ky] as const);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  // 경로 둘레 상자 (가장 넓은 여유만큼) — 멀리 있는 이슈는 바로 거름
  const pad = Math.max(...Object.values(ROUTE_BUFFER_KM));
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const box = { x0: Math.min(...xs) - pad, x1: Math.max(...xs) + pad, y0: Math.min(...ys) - pad, y1: Math.max(...ys) + pad };

  for (const i of issues) {
    if (!i.location || i.resolved || i.preventive || i.test) continue;
    const x = i.location.lng * kx;
    const y = i.location.lat * ky;
    if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1) continue;
    const limit = ROUTE_BUFFER_KM[i.provider] ?? 3;
    let best = Infinity;
    let along = 0;
    for (let s = 0; s + 1 < pts.length; s++) {
      const [ax, ay] = pts[s];
      const [bx, by] = pts[s + 1];
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
      const d = Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
      if (d < best) {
        best = d;
        along = cum[s] + t * Math.sqrt(len2);
      }
    }
    if (best <= limit) hits.set(i.id, { alongKm: along, offKm: best });
  }
  return hits;
}

export function formatKm(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)}m` : km < 10 ? `${km.toFixed(1)}km` : `${Math.round(km)}km`;
}

export function formatDuration(sec: number): string {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m}분`;
  return `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ""}`;
}
