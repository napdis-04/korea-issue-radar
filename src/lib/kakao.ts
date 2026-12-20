// 경로 확인 (2026-12-17 사용자 요청 "출발지와 목적지 검색하면 가는 길에 무슨 일이 있는지")
// 카카오 로컬(장소 검색) + 카카오모빌리티(자동차 길찾기). 키는 서버에만 있고 화면은 /api/places · /api/route 만 부른다.
// 키: Kakao Developers 앱의 "REST API 키" → 환경 변수 KAKAO_REST_KEY (같은 앱의 카카오맵 사용 설정 ON 필요)
import { maskSecrets } from "./collectors/http";

export interface Place {
  name: string;
  /** 도로명 주소가 있으면 도로명, 없으면 지번 */
  address: string;
  category: string;
  lat: number;
  lng: number;
}

export interface RouteResult {
  /** 미터 */
  distance: number;
  /** 초 */
  duration: number;
  /** 경로 선 [lat, lng] — 화면 전송량을 줄이려고 약 30m 간격으로 솎음 */
  path: [number, number][];
  /** 지나는 큰 도로 이름 (순서대로, 중복 제거) */
  roads: string[];
}

export class KakaoError extends Error {
  constructor(
    message: string,
    readonly status = 502,
  ) {
    super(message);
  }
}

function key(): string {
  const k = process.env.KAKAO_REST_KEY?.trim();
  if (!k) throw new KakaoError("길찾기 키(KAKAO_REST_KEY)가 아직 설정되지 않았어요.", 503);
  return k;
}

async function kakaoGet(url: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { Authorization: `KakaoAK ${key()}` }, signal: AbortSignal.timeout(8000), cache: "no-store" });
  } catch (e) {
    if (e instanceof KakaoError) throw e;
    throw new KakaoError("카카오 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
  if (!res.ok) {
    const body = maskSecrets((await res.text()).slice(0, 300));
    console.error(`[kakao] ${res.status} ${body}`);
    if (res.status === 401 || res.status === 403) throw new KakaoError("카카오 키가 맞지 않거나 이 기능이 켜져 있지 않아요.", 503);
    if (res.status === 429) throw new KakaoError("오늘 쓸 수 있는 검색 횟수를 넘었어요.", 429);
    throw new KakaoError("카카오 서버가 응답하지 않아요.");
  }
  return res.json();
}

interface KeywordDoc {
  place_name: string;
  address_name: string;
  road_address_name: string;
  category_group_name: string;
  category_name: string;
  x: string;
  y: string;
}

export async function searchPlaces(query: string): Promise<Place[]> {
  const q = encodeURIComponent(query);
  const data = (await kakaoGet(`https://dapi.kakao.com/v2/local/search/keyword.json?query=${q}&size=8`)) as { documents?: KeywordDoc[] };
  return (data.documents ?? [])
    .map((d) => ({
      name: d.place_name,
      address: d.road_address_name || d.address_name,
      category: d.category_group_name || d.category_name.split(" > ").at(-1) || "",
      lat: Number(d.y),
      lng: Number(d.x),
    }))
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
}

interface DirRoad {
  name: string;
  vertexes: number[];
}
interface DirResponse {
  routes?: {
    result_code: number;
    result_msg: string;
    summary?: { distance: number; duration: number };
    sections?: { roads?: DirRoad[] }[];
  }[];
}

/** 미터 단위 대략 거리 (짧은 구간용 평면 근사) */
function meters(a: [number, number], b: [number, number]): number {
  const kx = 111_320 * Math.cos(((a[0] + b[0]) / 2) * (Math.PI / 180));
  return Math.hypot((a[0] - b[0]) * 110_540, (a[1] - b[1]) * kx);
}

type LatLng = { lat: number; lng: number };

async function directions(o: LatLng, d: LatLng) {
  const url =
    `https://apis-navi.kakaomobility.com/v1/directions?origin=${o.lng},${o.lat}&destination=${d.lng},${d.lat}` +
    `&priority=RECOMMEND&summary=false`;
  const data = (await kakaoGet(url)) as DirResponse;
  return data.routes?.[0];
}

/** 출발·도착 점 바로 옆 도로가 막혀(유고) 길을 못 찾으면, 그 끝점을 100m·250m 옮겨 다시 찾는다. */
const NUDGES: [number, number][] = [
  [100, 0], [0, 100], [-100, 0], [0, -100],
  [250, 0], [0, 250], [-250, 0], [0, -250],
];
function nudge(p: LatLng, [dn, de]: [number, number]): LatLng {
  return { lat: p.lat + dn / 110_540, lng: p.lng + de / (111_320 * Math.cos(p.lat * (Math.PI / 180))) };
}

export async function findRoute(o: LatLng, d: LatLng): Promise<RouteResult> {
  let r = await directions(o, d);
  if (r && r.result_code !== 0 && r.result_code !== 104) {
    const fixOrigin = /출발/.test(r.result_msg ?? "");
    const fixDest = /도착/.test(r.result_msg ?? "") || !fixOrigin;
    for (const n of NUDGES) {
      const retry = await directions(fixOrigin ? nudge(o, n) : o, fixDest ? nudge(d, n) : d);
      if (retry && retry.result_code === 0 && retry.summary) {
        r = retry;
        break;
      }
    }
  }
  if (!r || r.result_code !== 0 || !r.summary) {
    // 104: 출발지와 도착지가 너무 가까움, 101~105: 길 없음 등
    const near = r?.result_code === 104;
    throw new KakaoError(near ? "출발지와 도착지가 너무 가까워요 (5m 이내)." : `자동차로 갈 수 있는 길을 찾지 못했어요${r?.result_msg ? ` (${r.result_msg})` : ""}.`, 422);
  }
  const path: [number, number][] = [];
  const roads: string[] = [];
  for (const s of r.sections ?? []) {
    for (const road of s.roads ?? []) {
      if (road.name && road.name !== roads.at(-1) && !roads.includes(road.name)) roads.push(road.name);
      const v = road.vertexes;
      for (let i = 0; i + 1 < v.length; i += 2) {
        const p: [number, number] = [Math.round(v[i + 1] * 1e5) / 1e5, Math.round(v[i] * 1e5) / 1e5];
        const last = path.at(-1);
        if (!last || meters(last, p) >= 30) path.push(p);
      }
    }
  }
  // 도착점은 솎음과 상관없이 넣는다
  const lastV = r.sections?.at(-1)?.roads?.at(-1)?.vertexes;
  if (lastV && lastV.length >= 2) path.push([lastV[lastV.length - 1], lastV[lastV.length - 2]]);
  return { distance: r.summary.distance, duration: r.summary.duration, path, roads };
}

/**
 * 재난문자 본문 속 주소 → 좌표 (2026-12-20 첫 방문 점검: "남산면 서천리 28-5" 화재가 춘천시 한가운데 찍힘).
 * 문자를 받은 시·군·구를 앞에 붙여 카카오 주소 검색(정확히 일치)에 넣고, 결과가 딱 하나일 때만 쓴다.
 * 키가 없거나 실패하면 null — 그러면 지금처럼 지역 중심에 찍힌다.
 */
const JIBUN_RE = /(?:[가-힣]+(?:읍|면)\s+)?[가-힣0-9]+(?:리|동|가)\s*산?\d{1,5}(?:-\d{1,5})?(?=번지|[^\d가-힣-]|$)/;
const ROAD_RE = /[가-힣0-9]+(?:로|길)\s*\d{1,4}(?:-\d{1,4})?(?=[^\d가-힣-]|$)/;

export function addressInText(text: string): string | null {
  const m = text.match(JIBUN_RE) ?? text.match(ROAD_RE);
  return m ? m[0].replace(/\s+/g, " ").trim() : null;
}

export async function geocodeAddress(region: string, address: string): Promise<{ lat: number; lng: number } | null> {
  if (!process.env.KAKAO_REST_KEY?.trim()) return null;
  const q = encodeURIComponent(`${region} ${address}`);
  try {
    const data = (await kakaoGet(`https://dapi.kakao.com/v2/local/search/address.json?analyze_type=exact&size=2&query=${q}`)) as {
      documents?: { x: string; y: string }[];
    };
    const docs = data.documents ?? [];
    if (docs.length !== 1) return null;
    const lat = Number(docs[0].y);
    const lng = Number(docs[0].x);
    // 남한 범위 밖이면 버림
    return lat > 33 && lat < 38.7 && lng > 124.5 && lng < 132 ? { lat, lng } : null;
  } catch {
    return null;
  }
}
