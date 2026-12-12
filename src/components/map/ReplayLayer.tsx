"use client";

/**
 * 하루 재생 중 지도 점 (전국 화면에선 평소 핀이 안 보여서 재생이 밋밋했음).
 * 그 시각까지 생긴 진행 중 이슈를 분류 색 점(점수가 높을수록 크게)으로, 막 생긴 것(재생 시각 기준 40분 안)은 퍼지는 고리로.
 */

import L from "leaflet";
import { useMemo } from "react";
import { CircleMarker, Marker } from "react-leaflet";
import { isHot } from "@/lib/format";
import { markOf } from "@/lib/categories";
import { startMinute } from "@/lib/replay";
import type { Issue } from "@/lib/types";

const FRESH_MIN = 40;

export default function ReplayLayer({ issues, t, onSelect }: { issues: Issue[]; t: number; onSelect: (id: string) => void }) {
  const located = useMemo(() => issues.filter((i) => i.location).sort((a, b) => a.score - b.score), [issues]);
  return (
    <>
      {located.map((i) => {
        const c = isHot(i) ? "#ff4d3d" : markOf(i).color;
        return (
          <CircleMarker
            key={i.id}
            center={[i.location!.lat, i.location!.lng]}
            radius={3.5 + Math.max(0, i.score - 3) * 0.9}
            bubblingMouseEvents={false}
            className="kir-replay-dot"
            pathOptions={{ color: c, weight: 1.5, opacity: 1, fillColor: c, fillOpacity: 0.9 }}
            eventHandlers={{ click: () => onSelect(i.id) }}
          />
        );
      })}
      {located
        .filter((i) => t - startMinute(i) < FRESH_MIN)
        .map((i) => (
          <FreshRing key={`r-${i.id}`} issue={i} />
        ))}
    </>
  );
}

function FreshRing({ issue: i }: { issue: Issue }) {
  const icon = useMemo(
    () => L.divIcon({ className: "kir-icon", iconSize: [0, 0], html: `<span class="kir-replay-ring" style="--c:${isHot(i) ? "#ff4d3d" : markOf(i).color}"></span>` }),
    [i],
  );
  return <Marker position={[i.location!.lat, i.location!.lng]} icon={icon} interactive={false} keyboard={false} />;
}
