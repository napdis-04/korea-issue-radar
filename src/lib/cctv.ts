// 도로 CCTV (국가교통정보센터 ITS cctvInfo, 2026-12-20 추가)
// - ITS 는 클라우드(Vercel·GitHub)에서 접속이 막혀, 이 PC 의 1시간 작업이 전국 목록(고속도로 ex + 국도 its)을
//   받아 Supabase Storage 비공개 버킷 cctv/list.json 에 올린다 (scripts/sync-cctv.ts).
// - 월 1,000건 한도: 2시간마다 2건 = 한 달 약 720건.
// - 영상 주소(cctvurl)는 받을 때마다 바뀌는 HTTPS HLS. 브라우저가 cctvsec.ktict.co.kr 에서 직접 재생 (CORS *).
import type { SupabaseClient } from "@supabase/supabase-js";

export const CCTV_BUCKET = "cctv";
export const CCTV_OBJECT = "list.json";

/** [경도, 위도, 이름, 영상 주소, 도로 구분] */
export type CctvRow = [number, number, string, string, "ex" | "its"];
export interface CctvList {
  /** 목록을 받은 시각 (ISO) */
  at: string;
  rows: CctvRow[];
}
export interface NearCctv {
  name: string;
  url: string;
  /** 이슈 지점에서 거리 (km) */
  km: number;
  road: "고속도로" | "국도";
  lat: number;
  lng: number;
}

/** 상세 패널(CctvBox) ↔ 지도(CctvLayer) 사이 신호 (2026-12-20 "3개 중 어떤 건지 하이라이트") */
export interface CctvSignal {
  /** 이슈 지점 */
  at: { lat: number; lng: number } | null;
  items: NearCctv[];
  /** 강조할 CCTV 번호 (0부터), 없으면 null */
  active: number | null;
  /** 재생을 연 CCTV 번호: 지도가 사고 지점과 그 카메라가 함께 보이게 확대 */
  focus: number | null;
}
export const CCTV_EVENT = "kir-cctv";
/** 지도에서 카메라를 누름 → 상세 패널이 그 영상을 연다 (detail: 번호) */
export const CCTV_PICK_EVENT = "kir-cctv-pick";

/** 이 거리 안의 CCTV만 보여 준다 (도로 사고 지점과 다른 길을 비추지 않게) */
export const CCTV_MAX_KM = 3;

function km(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r;
  const dLng = (lng2 - lng1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

export function nearestCctv(list: CctvList, lat: number, lng: number, n = 3): NearCctv[] {
  const out: NearCctv[] = [];
  for (const [x, y, name, url, kind] of list.rows) {
    if (Math.abs(y - lat) > 0.05 || Math.abs(x - lng) > 0.06) continue; // 약 5km 사각형으로 먼저 거름
    const d = km(lat, lng, y, x);
    if (d <= CCTV_MAX_KM) out.push({ name, url, km: Math.round(d * 10) / 10, road: kind === "ex" ? "고속도로" : "국도", lat: y, lng: x });
  }
  return out.sort((a, b) => a.km - b.km).slice(0, n);
}

let memo: { list: CctvList; until: number } | null = null;

/** 서버 인스턴스마다 5분 동안 기억 (목록 약 1MB) */
export async function loadCctvList(db: SupabaseClient): Promise<CctvList | null> {
  if (memo && memo.until > Date.now()) return memo.list;
  const { data, error } = await db.storage.from(CCTV_BUCKET).download(CCTV_OBJECT);
  if (error || !data) return memo?.list ?? null;
  const list = JSON.parse(await data.text()) as CctvList;
  memo = { list, until: Date.now() + 5 * 60_000 };
  return list;
}

/** 경로 CCTV: 길에서 이 거리(km) 안 (2026-12-20 사용자 "경로에서 CCTV만 보기 칸") */
export const ROUTE_CCTV_KM = 0.3;
/** 너무 긴 경로(서울→부산 등)에서 목록이 끝없이 길어지지 않게 */
export const ROUTE_CCTV_MAX = 150;
export interface RouteCctv extends NearCctv {
  /** 출발지에서 길을 따라 몇 km 지점 */
  alongKm: number;
}

/** path: [위도, 경도][] (카카오 경로). 길 근처 CCTV를 출발지에서 가까운 순서로 */
export function cctvAlong(list: CctvList, path: [number, number][]): RouteCctv[] {
  if (path.length < 2) return [];
  const RAD = Math.PI / 180;
  const lat0 = path[Math.floor(path.length / 2)][0] * RAD;
  const kx = 111.32 * Math.cos(lat0);
  const ky = 110.54;
  const pts = path.map(([la, ln]) => [ln * kx, la * ky] as const);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const pad = ROUTE_CCTV_KM;
  const x0 = Math.min(...xs) - pad;
  const x1 = Math.max(...xs) + pad;
  const y0 = Math.min(...ys) - pad;
  const y1 = Math.max(...ys) + pad;
  const out: RouteCctv[] = [];
  for (const [lng, lat, name, url, kind] of list.rows) {
    const x = lng * kx;
    const y = lat * ky;
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    let best = Infinity;
    let along = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1];
      const [bx, by] = pts[i];
      // 선분 상자 밖으로 멀면 건너뜀 (빠르게)
      if ((x < ax - pad && x < bx - pad) || (x > ax + pad && x > bx + pad) || (y < ay - pad && y < by - pad) || (y > ay + pad && y > by + pad)) continue;
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
      const d = Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
      if (d < best) {
        best = d;
        along = cum[i - 1] + t * Math.sqrt(len2);
      }
    }
    if (best <= pad) out.push({ name, url, lat, lng, road: kind === "ex" ? "고속도로" : "국도", km: Math.round(best * 10) / 10, alongKm: Math.round(along * 10) / 10 });
  }
  return out.sort((a, b) => a.alongKm - b.alongKm).slice(0, ROUTE_CCTV_MAX);
}
