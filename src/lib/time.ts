// 출처들은 한국 표준시(KST, UTC+9) 문자열을 주므로 UTC ISO 문자열로 변환해 저장한다.
// 원본 문자열은 rawPayload 에 그대로 남는다.

const KST_OFFSET_H = 9;

function toUtcIso(y: number, mo: number, d: number, h = 0, mi = 0, s = 0): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return null;
  const date = new Date(Date.UTC(y, mo - 1, d, h - KST_OFFSET_H, mi, s));
  // 2월 30일 같은 존재하지 않는 날짜 거르기
  const check = new Date(date.getTime() + KST_OFFSET_H * 3600_000);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return date.toISOString();
}

/**
 * KST 시각 문자열을 UTC ISO 로 변환. 해석할 수 없으면 null (임의 값 생성 금지).
 * 지원: "202611281045", "20261128104500", "2026-11-28 10:45:00", "2026/11/28 10:45",
 *       "2026년 11월 28일 10시 45분", "20261128"
 */
export function parseKst(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  if (!s) return null;

  if (/^\d{8}$/.test(s)) return toUtcIso(+s.slice(0, 4), +s.slice(4, 6), +s.slice(6, 8));
  if (/^\d{12}$/.test(s) || /^\d{14}$/.test(s)) {
    return toUtcIso(+s.slice(0, 4), +s.slice(4, 6), +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12), s.length === 14 ? +s.slice(12, 14) : 0);
  }
  // 앞의 글머리 기호("o ", "- ") 허용
  const m = s.match(/^[^\d]{0,4}(\d{4})\D+(\d{1,2})\D+(\d{1,2})\D*?(?:\s*(\d{1,2})\D+(\d{1,2})(?:\D+(\d{1,2}))?)?\D*$/);
  if (!m) return null;
  return toUtcIso(+m[1], +m[2], +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0, m[6] ? +m[6] : 0);
}

/** 주어진 시각의 KST 날짜 YYYYMMDD (offsetDays 만큼 이동) */
export function kstYmd(now: Date, offsetDays = 0): string {
  const k = new Date(now.getTime() + KST_OFFSET_H * 3600_000 + offsetDays * 86400_000);
  return `${k.getUTCFullYear()}${String(k.getUTCMonth() + 1).padStart(2, "0")}${String(k.getUTCDate()).padStart(2, "0")}`;
}

export function latestIso(values: (string | null)[]): string | null {
  let best: string | null = null;
  for (const v of values) if (v && (!best || v > best)) best = v;
  return best;
}
