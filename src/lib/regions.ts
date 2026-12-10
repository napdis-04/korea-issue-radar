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
 * 바다 구역(…앞바다, …먼바다)은 육지 지역이 하나도 없을 때만 바다 위 대략 위치에 찍는다 (2026-12-10).
 * tagged: 지점마다 어느 이름(시·도 / 바다 구역)에서 왔는지 — 멀리 떨어진 지역을 나눠 찍을 때 쓴다.
 */
export function locateWarningAreas(text: string): { points: Point[]; names: string[]; tagged: { name: string; point: Point }[]; sea: boolean } {
  const points: Point[] = [];
  const names: string[] = [];
  const tagged: { name: string; point: Point }[] = [];
  const seaTagged: { name: string; point: Point }[] = [];
  const push = (name: string, p: Point | null) => {
    if (!p) return;
    points.push(p);
    tagged.push({ name, point: p });
  };
  for (const area of splitTopLevel(text)) {
    if (/바다|해상/.test(area)) {
      const s = locateSea(area);
      if (s) seaTagged.push(s);
      continue;
    }
    const m = area.match(/^([^(]+)(?:\((.*)\))?$/);
    if (!m) continue;
    const head = m[1].trim();
    const special = SPECIAL_AREAS[head];
    if (special) {
      push(head, toPoint(POINTS[special]));
      names.push(head);
      continue;
    }
    const sido = canonicalSido(head);
    if (!POINTS[sido]) continue;
    const short = SIDO_SHORT[sido] ?? sido;
    names.push(short);
    const zones = m[2] ? splitTopLevel(m[2]) : [];
    const found = new Set<string>();
    for (const zone of zones) {
      const sgg = matchZone(sido, zone);
      if (sgg) found.add(sgg);
    }
    if (found.size === 0) push(short, toPoint(POINTS[sido]));
    else for (const sgg of found) push(short, toPoint(POINTS[sido + sgg]));
  }
  if (points.length === 0 && seaTagged.length > 0) {
    return { points: seaTagged.map((t) => t.point), names: [...new Set(seaTagged.map((t) => t.name))], tagged: seaTagged, sea: true };
  }
  return { points, names: [...new Set(names)], tagged, sea: false };
}

/**
 * 기상청 해상 특보구역의 대략 바다 위 위치 (구역 한가운데쯤, 지도에 핀을 찍기 위한 근사값).
 * 이름은 띄어쓰기·가운뎃점을 뺀 모양으로 맞춘다. 저장된 특보에 나온 구역 + 같은 체계의 이웃 구역.
 */
const SEA_POINTS: Record<string, [number, number]> = {
  // 앞바다
  서해중부앞바다: [36.8, 126.2], 인천경기북부앞바다: [37.55, 126.35], 인천경기남부앞바다: [37.15, 126.45], 충남북부앞바다: [36.85, 126.05], 충남남부앞바다: [36.25, 126.35],
  서해남부앞바다: [35.1, 126.1], 전북북부앞바다: [35.9, 126.45], 전북남부앞바다: [35.55, 126.35], 전남북부서해앞바다: [35.2, 126.1], 전남중부서해앞바다: [34.8, 126.0], 전남남부서해앞바다: [34.4, 126.0],
  남해서부앞바다: [34.35, 127.0], 전남서부남해앞바다: [34.3, 126.6], 전남동부남해앞바다: [34.5, 127.6],
  남해동부앞바다: [34.8, 128.4], 경남서부남해앞바다: [34.7, 127.95], 경남중부남해앞바다: [34.75, 128.35], 거제시동부앞바다: [34.85, 128.8], 부산앞바다: [35.05, 129.1],
  동해남부앞바다: [36.0, 129.6], 울산앞바다: [35.5, 129.5], 경북남부앞바다: [35.95, 129.6], 경북북부앞바다: [36.6, 129.5],
  동해중부앞바다: [37.7, 129.1], 강원북부앞바다: [38.3, 128.65], 강원중부앞바다: [37.8, 129.0], 강원남부앞바다: [37.35, 129.35],
  제주도앞바다: [33.4, 126.55], 제주도북부앞바다: [33.62, 126.55], 제주도남부앞바다: [33.15, 126.55], 제주도동부앞바다: [33.45, 127.0], 제주도서부앞바다: [33.35, 126.1],
  // 먼바다
  서해북부안쪽먼바다: [37.8, 125.3], 서해북부바깥먼바다: [37.8, 124.6],
  서해중부안쪽먼바다: [36.9, 125.6], 서해중부바깥먼바다: [36.7, 124.8],
  서해중부북쪽안쪽먼바다: [37.3, 125.7], 서해중부북쪽바깥먼바다: [37.2, 124.8], 서해중부남쪽안쪽먼바다: [36.4, 125.7], 서해중부남쪽바깥먼바다: [36.2, 124.8],
  서해남부안쪽먼바다: [35.0, 125.5], 서해남부바깥먼바다: [34.9, 124.7],
  서해남부북쪽안쪽먼바다: [35.4, 125.6], 서해남부북쪽바깥먼바다: [35.3, 124.8], 서해남부남쪽안쪽먼바다: [34.6, 125.4], 서해남부남쪽바깥먼바다: [34.5, 124.6],
  남해서부서쪽먼바다: [33.9, 125.9], 남해서부동쪽먼바다: [33.9, 127.2],
  남해동부안쪽먼바다: [34.4, 128.5], 남해동부중간먼바다: [34.0, 128.7], 남해동부바깥먼바다: [33.6, 128.9],
  동해남부안쪽먼바다: [36.1, 130.0], 동해남부바깥먼바다: [36.1, 130.9],
  동해남부북쪽안쪽먼바다: [36.5, 130.0], 동해남부북쪽바깥먼바다: [36.5, 130.9], 동해남부남쪽안쪽먼바다: [35.7, 130.0], 동해남부남쪽바깥먼바다: [35.6, 130.8],
  동해중부안쪽먼바다: [37.6, 129.9], 동해중부바깥먼바다: [37.5, 131.0],
  동해북부안쪽먼바다: [38.4, 129.4], 동해북부바깥먼바다: [38.4, 130.4],
  제주도남쪽안쪽먼바다: [32.85, 126.6], 제주도남쪽바깥먼바다: [32.4, 126.6],
  // 전해상 (앞바다 + 먼바다 전체)
  서해중부전해상: [36.8, 125.6], 서해남부전해상: [35.0, 125.5], 남해서부전해상: [34.0, 126.6], 남해동부전해상: [34.3, 128.6],
  동해남부전해상: [36.0, 130.0], 동해중부전해상: [37.6, 129.6], 동해북부전해상: [38.4, 129.6], 제주도전해상: [33.1, 126.6],
  제주도남서쪽안쪽먼바다: [32.95, 125.9], 제주도남서쪽바깥먼바다: [32.5, 125.4], 제주도남동쪽안쪽먼바다: [32.95, 127.3], 제주도남동쪽바깥먼바다: [32.5, 127.8],
};
const seaKey = (s: string) => s.replace(/[\s·.]/g, "");

/** "남해동부앞바다(부산앞바다, 거제시동부앞바다)" → 세부 구역 평균(없으면 큰 구역) 위치. 모르는 구역이면 null */
export function locateSea(area: string): { name: string; point: Point } | null {
  const m = area.trim().match(/^([^(]+)(?:\((.*)\))?$/);
  if (!m) return null;
  const head = m[1].trim();
  const subs = (m[2] ? m[2].split(",") : []).map((z) => SEA_POINTS[seaKey(z)]).filter(Boolean);
  const pts = subs.length ? subs : SEA_POINTS[seaKey(head)] ? [SEA_POINTS[seaKey(head)]] : [];
  if (pts.length === 0) return null;
  const lat = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const lng = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return { name: head, point: { lat: Number(lat.toFixed(4)), lng: Number(lng.toFixed(4)) } };
}

/** 멀리 떨어진 지점들을 한 점으로 찍을 수 있는 무리끼리 나눈다 (앞에서부터 들어갈 수 있는 무리에 넣음) */
export function clusterTagged(tagged: { name: string; point: Point }[]): { names: string[]; points: Point[] }[] {
  const out: { names: string[]; points: Point[] }[] = [];
  for (const t of tagged) {
    const c = out.find((g) => representativePoint([...g.points, t.point]));
    if (c) {
      c.points.push(t.point);
      if (!c.names.includes(t.name)) c.names.push(t.name);
    } else out.push({ names: [t.name], points: [t.point] });
  }
  return out;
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
