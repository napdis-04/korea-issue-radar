import { markOf, pathSvg } from "./categories";
import { HOT_THRESHOLD, type CollectedAt, type Issue, type MapBounds } from "./types";

/**
 * "마지막 수집" 기준 시각: 재난문자·기상특보 중 가장 최근 (도로 정보는 주기가 달라 뺀다).
 * 첫 화면과 지도 위쪽 막대가 같은 규칙을 쓴다 (2026-12-20: 둘이 다른 출처를 봐서 시각이 달랐음).
 */
export function mainCollectedAt(items: CollectedAt[] | undefined): string | null {
  return (
    (items ?? [])
      .filter((c) => (c.provider === "safetydata_sms" || c.provider === "kma_warning") && c.at)
      .map((c) => c.at!)
      .sort()
      .at(-1) ?? null
  );
}

/** 몇 분 전 → "방금" / "12분 전" / "2시간 전" */
export function agoLabel(minutes: number): string {
  return minutes < 1 ? "방금" : minutes >= 60 ? `${Math.floor(minutes / 60)}시간 전` : `${minutes}분 전`;
}

export const isHot = (i: Issue) => i.score >= HOT_THRESHOLD;

export function formatTime(iso: string): string {
  return iso.slice(11, 16);
}

/**
 * 국가교통정보센터는 발생 시각을 모르면 그날 0시(00:00:00)로 보낸다 → 자정에 난 일처럼 보이지 않게 "시각 미상" (2026-12-08).
 * 다른 기관은 정말 0시에 발표하는 일이 있어서(특보 등) 이 기관만.
 */
export const timeUnknown = (iso: string, provider: string) => provider === "its_incident" && iso.slice(11, 19) === "00:00:00";

/** 화면에 쓰는 이슈 시각 (HH:MM, 모르면 "시각 정보 없음" — "미상"은 데이터가 덜 된 것처럼 보여서 2026-12-18 바꿈) */
export function issueTime(i: Pick<Issue, "publishedAt" | "provider">, iso = i.publishedAt): string {
  return timeUnknown(iso, i.provider) ? "시각 정보 없음" : formatTime(iso);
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

/**
 * 카카오 CustomOverlay / Leaflet divIcon 에서 공통으로 쓰는 핀 HTML.
 * 슬림한 다크 반투명 원 + 분류색 네온 고리 + 분류색 아이콘. more = 이 거점에 같이 묶인 이슈 수(+N 배지).
 */
export function pinHtml(i: Issue, selected: boolean, more = 0): string {
  const hot = isHot(i);
  const mark = markOf(i);
  const title = more > 0 ? `${i.title} 외 ${more}건` : i.title;
  return `<div class="kir-pin" data-hot="${hot}" data-selected="${selected}" style="--c:${hot ? "#ff4d3d" : mark.color}" title="${title.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}">
    <span class="kir-pulse"></span><span class="kir-pulse d2"></span>
    <span class="kir-dot">${pathSvg(mark.icon, 13, "currentColor")}</span>
    ${more > 0 ? `<span class="kir-count">+${more}</span>` : ""}
    ${hot || selected ? `<span class="kir-score">${i.score.toFixed(1)}</span>` : ""}
  </div>`;
}

/** 공유 제목: 제목 + 지역. 지역 앞부분이 제목에 이미 있으면 겹치지 않게 (예: "고속도로 남해1지선 도로 강우 · (함안방향)") */
export function shareTitle(i: { title: string; regionLabel: string }): string {
  const base = i.regionLabel.split(" (")[0];
  const extra = base && i.title.includes(base) ? i.regionLabel.slice(base.length).trim() : i.regionLabel;
  return extra ? `${i.title} · ${extra}` : i.title;
}
