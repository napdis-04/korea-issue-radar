import { markOf, pathSvg } from "./categories";
import { HOT_THRESHOLD, type Issue, type MapBounds } from "./types";

export const isHot = (i: Issue) => i.score >= HOT_THRESHOLD;

export function formatTime(iso: string): string {
  return iso.slice(11, 16);
}

export function formatDateLabel(date: string): string {
  const wd = ["일", "월", "화", "수", "목", "금", "토"][new Date(`${date}T12:00:00Z`).getUTCDay()];
  const [, m, day] = date.split("-");
  return `${Number(m)}월 ${Number(day)}일 (${wd})`;
}

export function inBounds(i: Issue, b: MapBounds | null): boolean {
  if (!i.location) return false;
  if (!b) return true;
  const { lat, lng } = i.location;
  return lat >= b.south && lat <= b.north && lng >= b.west && lng <= b.east;
}

/** 카카오 CustomOverlay / Leaflet divIcon 에서 공통으로 쓰는 핀 HTML */
export function pinHtml(i: Issue, selected: boolean): string {
  const hot = isHot(i);
  const mark = markOf(i);
  return `<div class="kir-pin" data-hot="${hot}" data-selected="${selected}" style="--c:${mark.color}" title="${i.title.replaceAll('"', "&quot;")}">
    <span class="kir-pulse"></span><span class="kir-pulse d2"></span>
    <span class="kir-dot">${pathSvg(mark.icon, 14)}</span>
    ${hot || selected ? `<span class="kir-score">${i.score.toFixed(1)}</span>` : ""}
  </div>`;
}
