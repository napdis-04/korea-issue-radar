import { CATEGORIES, markOf } from "@/lib/categories";
import type { Category, Issue } from "@/lib/types";

export function CategoryIcon({ category, size = 14, color }: { category: Category; size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? CATEGORIES[category].color}
      strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={CATEGORIES[category].icon} />
    </svg>
  );
}

/** 이슈 종류별 아이콘 (기상특보는 구름, 지진은 지진파, 나머지는 분류 아이콘) */
export function IssueIcon({ issue, size = 14, color }: { issue: Issue; size?: number; color?: string }) {
  const mark = markOf(issue);
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? mark.color}
      strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={mark.icon} />
    </svg>
  );
}

export function FlameIcon({ size = 14, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M12.6 2.2c.4 3-1.3 4.6-2.8 6.2C8.3 10 7 11.6 7 14.2A5 5 0 0 0 12 19.5a5 5 0 0 0 5-5.1c0-1.6-.6-3-1.4-4.1-.2 1.2-.8 2.1-1.8 2.6.4-3.4-.4-7.3-1.2-10.7Z" />
    </svg>
  );
}

/** 점수 구간 1~5 (통계의 위험 점수 분포와 같은 구간·색: globals.css --score-1..5) */
export function scoreBand(score: number): 1 | 2 | 3 | 4 | 5 {
  return score >= 8.5 ? 5 : score >= 7 ? 4 : score >= 5.5 ? 3 : score >= 4 ? 2 : 1;
}

/** 점수 구간을 말로 (2026-12-18 처음 쓰는 사람 점검: 숫자만으론 높은지 낮은지 몰랐음) */
export const BAND_WORD = ["낮음", "보통", "관심", "높음", "위험"] as const;
export function scoreWord(score: number) {
  return BAND_WORD[scoreBand(score) - 1];
}

/** 타임라인용 점수 상자: 점수가 높을수록 진한 색 (노랑 → 진홍). 낮은 점수는 옅게 깔아 눈에 덜 띄게 (2026-12-12) */
export function ScoreBox({ score }: { score: number }) {
  const b = scoreBand(score);
  const fill = [28, 40, 62, 100, 100][b - 1];
  return (
    <span
      className={`inline-flex min-w-[2.7em] shrink-0 items-center justify-center rounded-[2px] px-1 py-px text-[length:calc(13px*var(--fs,1))] font-extrabold tabular-nums ${b >= 4 ? "text-white" : "text-ink"}`}
      style={{ background: `color-mix(in srgb, var(--score-${b}) ${fill}%, transparent)` }}
      title={`중요도 ${BAND_WORD[b - 1]} · ${score.toFixed(1)}점 / 10점 (높을수록 먼저 확인)`}
    >
      <span className={`mr-1 text-[0.85em] font-bold ${b >= 4 ? "text-white/90" : "text-ink-2"}`}>{BAND_WORD[b - 1]}</span>
      {score.toFixed(1)}
    </span>
  );
}

export function ScoreBadge({ score, hot }: { score: number; hot: boolean }) {
  return (
    <span
      // 계기판 숫자처럼: 상자 없이 고정 폭 숫자 (긴급만 붉은 글자 + 불꽃)
      className={`inline-flex min-w-[2.6em] shrink-0 items-center whitespace-nowrap justify-end gap-0.5 text-[length:calc(13px*var(--fs,1))] font-bold tabular-nums ${
        hot ? "text-hot" : "text-ink"
      }`}
    >
      {hot && <FlameIcon size={10} />}
      {score.toFixed(1)}
    </span>
  );
}

/** 문자 단계 / 특보 단계 표시 (위급·긴급·경보는 강조, 시험·해제는 흐리게) */
export function LevelBadge({ issue }: { issue: Issue }) {
  const label = issue.test ? "시험" : issue.preventive ? "홍보" : issue.resolved && issue.level !== "해제" ? `${issue.level}·해제` : issue.level;
  const tone =
    issue.test || issue.preventive || issue.resolved
      ? "text-mute ring-line-soft"
      : issue.level === "위급재난"
        ? "bg-hot text-white ring-hot"
        : issue.level === "긴급재난" || issue.level === "경보"
          ? "bg-hot/10 text-hot ring-hot/30"
          : issue.level === "주의보"
            ? "bg-[#b87211]/10 text-warn-ink ring-[#b87211]/30"
            : "text-ink-2 ring-line";
  return <span className={`shrink-0 whitespace-nowrap rounded-[2px] px-1.5 py-px text-[length:calc(12px*var(--fs,1))] font-semibold ring-1 ring-inset ${tone}`}>{label}</span>;
}
