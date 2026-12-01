"use client";

import { AIR_MARK, CATEGORIES, CATEGORY_ORDER, DUST_MARK, QUAKE_MARK, pathSvg } from "@/lib/categories";
import type { Issue, MapBounds } from "@/lib/types";
import KakaoMapView from "./KakaoMapView";
import LeafletMapView from "./LeafletMapView";

export interface MapViewProps {
  issues: Issue[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onBounds: (b: MapBounds) => void;
}

export const KOREA_CENTER = { lat: 35.9, lng: 127.6 };

const KAKAO_KEY = process.env.NEXT_PUBLIC_KAKAO_MAP_KEY;

/** 카카오 JS 키가 있으면 카카오맵, 없으면 OpenStreetMap 기반 임시 지도 */
export default function MapView(props: MapViewProps) {
  return (
    <div className="relative h-full w-full">
      {KAKAO_KEY ? <KakaoMapView appKey={KAKAO_KEY} {...props} /> : <LeafletMapView {...props} />}
      <Legend fallback={!KAKAO_KEY && process.env.NODE_ENV === "development"} />
    </div>
  );
}

function Legend({ fallback }: { fallback: boolean }) {
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 z-[500] flex flex-col gap-1.5">
      <div className="pointer-events-auto hidden rounded-lg border border-line bg-panel/95 px-3 py-2 shadow-md backdrop-blur sm:block">
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {CATEGORY_ORDER.map((c) => (
            <span key={c} className="flex items-center gap-1.5 text-[13px] text-ink-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: CATEGORIES[c].color }} />
              {CATEGORIES[c].short}
            </span>
          ))}
          {[
            { m: QUAKE_MARK, in: "재난·사고" },
            { m: DUST_MARK, in: "미세먼지" },
            { m: AIR_MARK, in: "미세먼지" },
          ].map(({ m, in: cat }) => (
            <span key={m.short} className="flex items-center gap-1.5 text-[13px] text-ink-2" title={`${m.label} 모양 (${cat} 분류에 포함)`}>
              <span className="flex h-4 w-4 items-center justify-center rounded-full" style={{ background: m.color }} dangerouslySetInnerHTML={{ __html: pathSvg(m.icon, 10) }} />
              {m.short}
            </span>
          ))}
          <span className="flex items-center gap-1.5 text-[13px] text-ink-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inset-0 animate-ping rounded-full bg-hot/60" />
              <span className="relative h-2.5 w-2.5 rounded-full bg-hot" />
            </span>
            8.5점 이상
          </span>
        </div>
      </div>
      {/* 모바일: 핫이슈 표시만 짧게 */}
      <div className="pointer-events-auto flex w-fit items-center gap-1.5 rounded-md border border-line bg-panel/95 px-2 py-1 text-[12.5px] text-ink-2 shadow sm:hidden">
        <span className="h-2 w-2 rounded-full bg-hot" />
        8.5점 이상 핫이슈
      </div>
      {fallback && (
        <div className="pointer-events-auto w-fit rounded-md bg-navy/85 px-2.5 py-1 text-[12.5px] text-white/90 shadow">
          (개발 화면에서만 보임) 임시 지도(OSM) 표시 중 · <code className="text-white">.env.local</code>에 카카오 키를 넣으면 카카오맵으로 전환됩니다
        </div>
      )}
    </div>
  );
}
