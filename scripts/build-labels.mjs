// 지도 위 한글 지역 이름표 자리 만들기: public/geo/{sido,sgg}.json → public/geo/labels.json
// 이름표 자리 = 그 지역 가장 큰 땅덩이 안에서 경계에서 가장 먼 점(polylabel). 무게중심은 경기처럼 서울을
// 감싼 지역에서 바깥(서울 안)에 찍힐 수 있어서.  실행: node scripts/build-labels.mjs
import { readFileSync, writeFileSync } from "node:fs";

const geo = (n) => JSON.parse(readFileSync(new URL(`../public/geo/${n}.json`, import.meta.url), "utf8"));

function ringArea(r) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]);
  return a / 2;
}

/** 점에서 다각형(바깥+구멍) 경계까지 부호 있는 거리 (안이면 +) — 위도에 맞춰 경도를 줄여 계산 */
function signedDist(x, y, poly, kx) {
  let inside = false;
  let min = Infinity;
  for (const ring of poly) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[i];
      const [bx, by] = ring[j];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      const dx = (bx - ax) * kx;
      const dy = by - ay;
      const len = dx * dx + dy * dy;
      let t = len ? (((x - ax) * kx) * dx + (y - ay) * dy) / len : 0;
      t = Math.max(0, Math.min(1, t));
      const ex = (x - ax) * kx - t * dx;
      const ey = y - ay - t * dy;
      min = Math.min(min, ex * ex + ey * ey);
    }
  }
  return (inside ? 1 : -1) * Math.sqrt(min);
}

/** 단순 polylabel: 격자 → 가장 좋은 칸 주변을 점점 촘촘하게 */
function polylabel(poly) {
  const outer = poly[0];
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of outer) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const kx = Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
  let best = [(minX + maxX) / 2, (minY + maxY) / 2];
  let bestD = signedDist(best[0], best[1], poly, kx);
  let cx = best[0];
  let cy = best[1];
  let w = maxX - minX;
  let h = maxY - minY;
  for (let round = 0; round < 6; round++) {
    const n = 24;
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n; j++) {
        const x = cx - w / 2 + (w * i) / n;
        const y = cy - h / 2 + (h * j) / n;
        const d = signedDist(x, y, poly, kx);
        if (d > bestD) {
          bestD = d;
          best = [x, y];
        }
      }
    [cx, cy] = best;
    w /= 4;
    h /= 4;
  }
  return best;
}

function labelPoint(f) {
  const polys = f.geometry.coordinates;
  const biggest = polys.reduce((a, b) => (Math.abs(ringArea(b[0])) > Math.abs(ringArea(a[0])) ? b : a));
  const [x, y] = polylabel(biggest);
  return [+y.toFixed(4), +x.toFixed(4)];
}

const sido = geo("sido").features.map((f) => [f.properties.name, ...labelPoint(f)]);
const sgg = geo("sgg").features.map((f) => {
  const { name, sido: s } = f.properties;
  // "서울 종로구" → "종로구" (시·도 이름은 뺌)
  const short = name.startsWith(s + " ") ? name.slice(s.length + 1) : name;
  return [short, ...labelPoint(f)];
});
writeFileSync(new URL("../public/geo/labels.json", import.meta.url), JSON.stringify({ sido, sgg }));
console.log(`labels: 시·도 ${sido.length}, 시·군·구 ${sgg.length}`);
