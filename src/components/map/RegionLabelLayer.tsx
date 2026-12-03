"use client";

/**
 * 한글 지역 이름표 (2026-12-03). 위성 지도는 Esri 지명이 영어뿐이고, 어두운 지도는 OSM 글자를 뒤집으면 흐려서
 * 우리가 직접 또렷한 한글 이름을 얹는다. 자리는 public/geo/labels.json (scripts/build-labels.mjs).
 * - 확대 9 미만: 시·도 이름(크게) / 9 이상: 시·군·구 이름 (지역 색칠 경계 단계와 같음)
 * - 화면 안의 것만, 서로 겹치면 나중 것을 뺀다 (확대하면 다시 보임)
 * - 누를 수 없는 글자 층(kir-labels 칸): 지역 색칠은 그 아래, 핀·이름표는 그 위.
 */

import L from "leaflet";
import { useEffect, useState } from "react";
import { useMap } from "react-leaflet";
import { SGG_ZOOM } from "@/lib/regionSelect";

type Label = [name: string, lat: number, lng: number];
type Labels = { sido: Label[]; sgg: Label[] };

let labelsPromise: Promise<Labels> | null = null;
const loadLabels = () => (labelsPromise ??= fetch("/geo/labels.json").then((r) => r.json() as Promise<Labels>));

const PANE = "kir-labels";

export default function RegionLabelLayer({ maxZoom }: { /** 이 확대 미만에서만 보임 */ maxZoom: number }) {
  const map = useMap();
  const [labels, setLabels] = useState<Labels | null>(null);

  useEffect(() => {
    let alive = true;
    loadLabels()
      .then((l) => alive && setLabels(l))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!labels) return;
    if (!map.getPane(PANE)) {
      const pane = map.createPane(PANE);
      pane.style.zIndex = "450";
      pane.style.pointerEvents = "none";
    }
    const group = L.layerGroup([], { pane: PANE }).addTo(map);
    // 같은 이름표 DOM 은 다시 쓰고(확대할 때마다 새로 만들지 않음), 보일 것만 그룹에 넣는다
    const cache = new Map<string, L.Marker>();
    const marker = (level: "sido" | "sgg", [name, lat, lng]: Label) => {
      const key = `${level}:${name}:${lat}`;
      let m = cache.get(key);
      if (!m) {
        m = L.marker([lat, lng], {
          pane: PANE,
          interactive: false,
          keyboard: false,
          icon: L.divIcon({ className: `kir-place kir-place-${level}`, html: `<span>${name}</span>`, iconSize: [0, 0] }),
        });
        cache.set(key, m);
      }
      return m;
    };

    const draw = () => {
      group.clearLayers();
      const z = map.getZoom();
      if (z >= maxZoom) return;
      const level = z >= SGG_ZOOM ? "sgg" : "sido";
      const size = map.getSize();
      // 글자 상자 대략: 시·도 15px·시군구 12.5px 굵은 한글 — 글자당 폭 ≈ 글자 크기, 위아래 여유 포함
      const fs = level === "sido" ? 15 : 12.5;
      const placed: [number, number, number, number][] = [];
      for (const l of labels[level]) {
        const p = map.latLngToContainerPoint([l[1], l[2]]);
        if (p.x < -40 || p.y < -20 || p.x > size.x + 40 || p.y > size.y + 20) continue;
        const hw = (l[0].length * fs) / 2 + 4;
        const hh = fs * 0.8;
        const box: [number, number, number, number] = [p.x - hw, p.y - hh, p.x + hw, p.y + hh];
        if (placed.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
        placed.push(box);
        group.addLayer(marker(level, l));
      }
    };
    draw();
    map.on("zoomend moveend", draw);
    return () => {
      map.off("zoomend moveend", draw);
      group.remove();
    };
  }, [labels, map, maxZoom]);

  return null;
}
