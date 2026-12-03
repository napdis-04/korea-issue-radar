// 독도(서도·동도)를 지도 경계 파일에 넣는다 (2026-12-03).
// build-boundaries.mjs 는 "아주 작은 섬은 버린다"(면적 기준) 규칙 때문에 독도가 빠져,
// 지도에서 바깥 나라처럼 어둡게 가려지고 해안선도 안 그려졌음.
// 모양: scripts/data/dokdo.json (OpenStreetMap 해안선, © OpenStreetMap contributors, ODbL)
// 넣는 곳: korea.json(대한민국 윤곽) · sido.json(경북) · sgg.json(경북 울릉군)
// 여러 번 실행해도 같음(독도 자리의 고리는 먼저 지우고 다시 넣음). build-boundaries 를 다시 돌린 뒤에도 꼭 실행.
//   node scripts/add-dokdo.mjs

import { readFileSync, writeFileSync } from "node:fs";

const geo = (n) => new URL(`../public/geo/${n}.json`, import.meta.url);
const { rings } = JSON.parse(readFileSync(new URL("./data/dokdo.json", import.meta.url), "utf8"));
const dokdo = Object.values(rings).map((ring) => [ring]); // MultiPolygon 의 다각형들

// 독도 주변(경도 131.8~132.0, 위도 37.2~37.3)에만 있는 다각형 = 예전에 넣은 독도
const isDokdo = (poly) => poly[0].every(([x, y]) => x > 131.8 && x < 132 && y > 37.2 && y < 37.3);
const patch = (geometry) => {
  geometry.coordinates = geometry.coordinates.filter((p) => !isDokdo(p)).concat(dokdo);
};

const korea = JSON.parse(readFileSync(geo("korea"), "utf8"));
patch(korea.geometry);
writeFileSync(geo("korea"), JSON.stringify(korea));

for (const [file, code] of [
  ["sido", "47"],
  ["sgg", "47940"],
]) {
  const fc = JSON.parse(readFileSync(geo(file), "utf8"));
  const f = fc.features.find((x) => x.properties.code === code);
  if (!f) throw new Error(`${file}.json 에 ${code} 없음`);
  patch(f.geometry);
  writeFileSync(geo(file), JSON.stringify(fc));
}
console.log(`독도 다각형 ${dokdo.length}개를 korea·sido(경북)·sgg(울릉군)에 넣음`);
