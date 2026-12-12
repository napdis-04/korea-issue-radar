// 하루 재생 (2026-12-12 사용자 요청 "추가 아이디어 3번"): 이슈가 그날 언제 생기고 언제 끝났는지(분 단위, 0~1440).
import type { Issue } from "./types";

/** "…T14:20:00+09:00" → 860. 그날보다 이전에 시작했으면 0 */
function minuteOf(iso: string, date: string): number {
  if (iso.slice(0, 10) < date) return 0;
  if (iso.slice(0, 10) > date) return 1440;
  return Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
}

/** 처음 생긴 시각 (묶인 문자 중 가장 이른 것) */
export function startMinute(i: Issue): number {
  const first = i.messages.reduce((m, x) => (x.sentAt < m ? x.sentAt : m), i.publishedAt);
  return minuteOf(first, i.date);
}

/** 끝난 시각 (해제·종료된 이슈만, 마지막 문자 시각). 진행 중이면 null */
export function endMinute(i: Issue): number | null {
  return i.resolved ? minuteOf(i.publishedAt, i.date) : null;
}

/** t 분 시점에 지도에 있는가 (생겼고, 아직 안 끝남) */
export function liveAt(i: Issue, t: number): boolean {
  if (startMinute(i) > t) return false;
  const end = endMinute(i);
  return end === null || end > t || end <= startMinute(i);
}

export const hhmm = (t: number) => `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
