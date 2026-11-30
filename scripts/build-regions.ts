// 행정구역 중심 좌표표 생성 (한 번만 실행, 결과는 src/data/regions.json 으로 저장소에 포함)
//
// 원자료: vuski/admdongkor 행정동 경계 GeoJSON (CC BY 4.0, 원출처 통계청 SGIS 공공누리 제1유형)
//   https://github.com/vuski/admdongkor  예) ver20261001/HangJeongDong_ver20261001.geojson
//
// 사용: node --import tsx scripts/build-regions.ts <geojson 경로> [버전 문자열]
//
// 결과 키는 공백을 뺀 전체 이름: "경상북도경산시진량읍", "경기도고양시일산서구", "경기도고양시", "경기도"
// 시·군·구와 시·도 좌표는 하위 행정동 중심의 면적 가중 평균.

import fs from "node:fs";
import path from "node:path";

type Ring = [number, number][];
type Polygon = Ring[];

interface Feature {
  properties: { adm_nm: string; sidonm: string; sggnm: string };
  geometry: { type: "Polygon"; coordinates: Polygon } | { type: "MultiPolygon"; coordinates: Polygon[] };
}

/** 링의 면적(부호 있음)과 중심 — 위경도 평면 근사 (행정동 규모에서는 충분) */
function ringCentroid(ring: Ring): { a: number; x: number; y: number } {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x0, y0] = ring[j];
    const [x1, y1] = ring[i];
    const f = x0 * y1 - x1 * y0;
    a += f;
    cx += (x0 + x1) * f;
    cy += (y0 + y1) * f;
  }
  a /= 2;
  if (a === 0) return { a: 0, x: ring[0][0], y: ring[0][1] };
  return { a, x: cx / (6 * a), y: cy / (6 * a) };
}

function featureCentroid(f: Feature): { area: number; lng: number; lat: number } {
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  let area = 0;
  let sx = 0;
  let sy = 0;
  for (const poly of polys) {
    poly.forEach((ring, k) => {
      const c = ringCentroid(ring);
      const w = Math.abs(c.a) * (k === 0 ? 1 : -1); // 바깥 링은 더하고 구멍은 뺀다
      area += w;
      sx += c.x * w;
      sy += c.y * w;
    });
  }
  return { area, lng: sx / area, lat: sy / area };
}

const [, , src, version = path.basename(process.argv[2] ?? "").replace(/\D+/g, "")] = process.argv;
if (!src) {
  console.error("사용법: node --import tsx scripts/build-regions.ts <HangJeongDong_verYYYYMMDD.geojson>");
  process.exit(1);
}

const geo = JSON.parse(fs.readFileSync(src, "utf8")) as { features: Feature[] };
const acc = new Map<string, { area: number; sx: number; sy: number }>();
const add = (key: string, c: { area: number; lng: number; lat: number }) => {
  const e = acc.get(key) ?? { area: 0, sx: 0, sy: 0 };
  e.area += c.area;
  e.sx += c.lng * c.area;
  e.sy += c.lat * c.area;
  acc.set(key, e);
};

for (const f of geo.features) {
  const { adm_nm, sidonm, sggnm } = f.properties;
  const c = featureCentroid(f);
  if (!(c.area > 0)) continue;
  const emd = adm_nm.split(" ").at(-1)!;
  add(sidonm, c);
  if (sggnm) {
    add(sidonm + sggnm, c);
    add(sidonm + sggnm + emd, c);
    // "고양시일산서구" 같은 구가 있는 시는 상위 시("고양시")도 따로 만든다
    const city = sggnm.match(/^(.+?시)(.+구)$/);
    if (city) {
      add(sidonm + city[1], c);
      add(sidonm + city[1] + emd, c);
    }
  } else {
    add(sidonm + emd, c); // 세종특별자치시처럼 시·군·구가 없는 곳
  }
}

const points: Record<string, [number, number]> = {};
for (const [k, e] of [...acc.entries()].sort(([a], [b]) => a.localeCompare(b, "ko"))) {
  points[k] = [Number((e.sy / e.area).toFixed(4)), Number((e.sx / e.area).toFixed(4))];
}

// KMA 특보구역 해석용: 시·도별 시·군·구 이름 목록
const sgg: Record<string, string[]> = {};
for (const f of geo.features) {
  const { sidonm, sggnm } = f.properties;
  if (!sggnm) continue;
  const list = (sgg[sidonm] ??= []);
  if (!list.includes(sggnm)) list.push(sggnm);
}
for (const list of Object.values(sgg)) list.sort((a, b) => a.localeCompare(b, "ko"));

const out = {
  source: `vuski/admdongkor ver${version} (CC BY 4.0) · 원출처 통계청 SGIS 행정동 경계 (공공누리 제1유형)`,
  points,
  sgg,
};
const dest = path.join(import.meta.dirname, "..", "src", "data", "regions.json");
fs.writeFileSync(dest, JSON.stringify(out));
console.log(`좌표 ${Object.keys(points).length}개 → ${dest} (${(fs.statSync(dest).size / 1024).toFixed(0)} KB)`);
