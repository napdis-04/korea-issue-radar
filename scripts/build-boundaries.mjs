// 행정동 경계(GeoJSON) → 시·도 / 시·군·구 경계로 합치고 작게 줄이기 (외부 라이브러리 없음)
//
// 1) 합치기: 같은 지역에 속한 행정동들의 링을 모아, 두 번 나오는(안쪽) 변을 지우고 남은 변으로 링을 다시 잇는다.
// 2) 줄이기: 이웃 지역과 공유하는 경계선(아크)을 한 번만 단순화(Douglas-Peucker)해서 양쪽이 같은 선을 쓰게 한다 → 틈 없음.
// 3) 아주 작은 섬은 버린다. → 독도도 빠지므로 이 스크립트를 돌린 뒤 꼭 `node scripts/add-dokdo.mjs` 실행.
//
// 사용: node build-boundaries.mjs <입력 geojson> <출력 폴더>

import fs from "node:fs";
import path from "node:path";

const [, , input, outDir] = process.argv;
const src = JSON.parse(fs.readFileSync(input, "utf8"));
fs.mkdirSync(outDir, { recursive: true });

const SIDO_SHORT = {
  서울특별시: "서울", 부산광역시: "부산", 대구광역시: "대구", 인천광역시: "인천", 광주광역시: "광주", 대전광역시: "대전",
  울산광역시: "울산", 세종특별자치시: "세종", 경기도: "경기", 강원특별자치도: "강원", 충청북도: "충북", 충청남도: "충남",
  전북특별자치도: "전북", 전라남도: "전남", 전남광주통합특별시: "전남광주", 경상북도: "경북", 경상남도: "경남", 제주특별자치도: "제주",
};

const key = (p) => `${p[0]},${p[1]}`;

function ringsOf(geom) {
  const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
  const out = [];
  for (const poly of polys) for (const ring of poly) out.push(ring);
  return out;
}

function signedArea(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return a / 2;
}

/** 지역 하나의 행정동 링들 → 안쪽 변을 지운 바깥 링들 */
function dissolve(rings) {
  const count = new Map();
  const dir = [];
  for (const ring of rings) {
    // 모든 링을 같은 방향(반시계)으로 맞춰야 공유 변이 서로 반대 방향이 된다 (구멍은 시계 방향 유지 → 원래 방향 기준 반전)
    for (let i = 0; i + 1 < ring.length; i++) {
      const a = ring[i];
      const b = ring[i + 1];
      if (key(a) === key(b)) continue;
      const u = key(a) < key(b) ? `${key(a)}|${key(b)}` : `${key(b)}|${key(a)}`;
      count.set(u, (count.get(u) ?? 0) + 1);
      dir.push([a, b, u]);
    }
  }
  const next = new Map();
  for (const [a, b, u] of dir) {
    if (count.get(u) !== 1) continue;
    const k = key(a);
    if (!next.has(k)) next.set(k, []);
    next.get(k).push(b);
  }
  const out = [];
  for (const [startKey] of next) {
    while (next.get(startKey)?.length) {
      const start = startKey.split(",").map(Number);
      const ring = [start];
      let cur = startKey;
      for (let guard = 0; guard < 2_000_000; guard++) {
        const list = next.get(cur);
        if (!list || list.length === 0) break;
        const b = list.pop();
        ring.push(b);
        cur = key(b);
        if (cur === startKey) break;
      }
      if (ring.length >= 4 && key(ring[0]) === key(ring[ring.length - 1])) out.push(ring);
    }
  }
  return out;
}

function dp(points, tol) {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  const t2 = tol * tol;
  while (stack.length) {
    const [s, e] = stack.pop();
    const [x1, y1] = points[s];
    const [x2, y2] = points[e];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    let best = -1;
    let bi = -1;
    for (let i = s + 1; i < e; i++) {
      const [px, py] = points[i];
      let d2;
      if (len2 === 0) d2 = (px - x1) ** 2 + (py - y1) ** 2;
      else {
        const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
        d2 = (px - (x1 + t * dx)) ** 2 + (py - (y1 + t * dy)) ** 2;
      }
      if (d2 > best) {
        best = d2;
        bi = i;
      }
    }
    if (best > t2) {
      keep[bi] = 1;
      stack.push([s, bi], [bi, e]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** 여러 지역의 링을 공유 경계 단위로 한 번씩만 단순화 */
function simplifyTopo(regions, tol) {
  // 변마다 어느 링들이 쓰는지
  const edgeRings = new Map();
  regions.forEach((r, ri) =>
    r.rings.forEach((ring, k) => {
      for (let i = 0; i + 1 < ring.length; i++) {
        const a = key(ring[i]);
        const b = key(ring[i + 1]);
        const u = a < b ? `${a}|${b}` : `${b}|${a}`;
        if (!edgeRings.has(u)) edgeRings.set(u, new Set());
        edgeRings.get(u).add(`${ri}:${k}`);
      }
    }),
  );
  const sig = (a, b) => {
    const u = key(a) < key(b) ? `${key(a)}|${key(b)}` : `${key(b)}|${key(a)}`;
    return [...edgeRings.get(u)].sort().join(";");
  };
  const arcCache = new Map();
  const simplifyArc = (pts) => {
    const fwd = pts.map(key).join(" ");
    const rev = [...pts].reverse().map(key).join(" ");
    const canon = fwd < rev ? fwd : rev;
    if (!arcCache.has(canon)) {
      const base = fwd < rev ? pts : [...pts].reverse();
      arcCache.set(canon, dp(base, tol));
    }
    const s = arcCache.get(canon);
    return fwd < rev ? s : [...s].reverse();
  };
  return regions.map((r) => ({
    ...r,
    rings: r.rings
      .map((ring) => {
        const n = ring.length - 1; // 마지막 = 처음
        // 경계 주인(공유 링 집합)이 바뀌는 꼭짓점 = 분기점
        const junction = [];
        for (let i = 0; i < n; i++) {
          const prev = ring[(i - 1 + n) % n];
          if (sig(prev, ring[i]) !== sig(ring[i], ring[i + 1])) junction.push(i);
        }
        if (junction.length === 0) {
          const s = dp(ring.slice(0, n), tol);
          return s.length >= 3 ? [...s, s[0]] : null;
        }
        const out = [];
        for (let j = 0; j < junction.length; j++) {
          const from = junction[j];
          const to = junction[(j + 1) % junction.length];
          const pts = [];
          for (let i = from; ; i = (i + 1) % n) {
            pts.push(ring[i]);
            if (i === to && pts.length > 1) break;
          }
          const s = simplifyArc(pts);
          out.push(...(out.length ? s.slice(1) : s));
        }
        if (key(out[0]) !== key(out[out.length - 1])) out.push(out[0]);
        return out.length >= 4 ? out : null;
      })
      .filter(Boolean),
  }));
}

const r4 = (v) => Math.round(v * 1e4) / 1e4;

function build(level, groupKey, nameOf, tol, minArea) {
  const groups = new Map();
  for (const f of src.features) {
    const k = groupKey(f.properties);
    if (!groups.has(k)) groups.set(k, { props: f.properties, rings: [] });
    groups.get(k).rings.push(...ringsOf(f.geometry));
  }
  let regions = [...groups.entries()].map(([code, g]) => ({ code, name: nameOf(g.props), sido: SIDO_SHORT[g.props.sidonm] ?? g.props.sidonm, rings: dissolve(g.rings) }));
  regions = simplifyTopo(regions, tol);
  const features = regions.map((r) => {
    const rings = r.rings
      .map((ring) => ring.map(([x, y]) => [r4(x), r4(y)]))
      .filter((ring) => Math.abs(signedArea(ring)) >= minArea);
    return {
      type: "Feature",
      properties: { code: r.code, name: r.name, sido: r.sido },
      // 링마다 따로 둔다 — 화면(Leaflet)은 evenodd 로 칠해 구멍(다른 지역에 둘러싸인 곳)이 그대로 뚫린다
      geometry: { type: "MultiPolygon", coordinates: rings.map((ring) => [ring]) },
    };
  });
  const file = path.join(outDir, `${level}.json`);
  fs.writeFileSync(file, JSON.stringify({ type: "FeatureCollection", features }));
  const pts = features.reduce((s, f) => s + f.geometry.coordinates.reduce((a, p) => a + p[0].length, 0), 0);
  console.log(`${level}: ${features.length} regions, ${pts} points, ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
}

build("sido", (p) => p.sido, (p) => SIDO_SHORT[p.sidonm] ?? p.sidonm, 0.006, 0.0008);
build("sgg", (p) => p.sgg, (p) => `${SIDO_SHORT[p.sidonm] ?? p.sidonm} ${p.sggnm ?? ""}`.trim(), 0.0025, 0.0002);
