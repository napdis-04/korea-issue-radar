import { CATEGORIES } from "@/lib/categories";
import type { Category } from "@/lib/types";

export function CategoryIcon({ category, size = 14, color }: { category: Category; size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? CATEGORIES[category].color}
      strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={CATEGORIES[category].icon} />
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

export function ScoreBadge({ score, hot }: { score: number; hot: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
        hot ? "bg-hot/10 text-hot ring-1 ring-hot/25" : "bg-navy/[0.06] text-ink-2 ring-1 ring-line"
      }`}
    >
      {hot && <FlameIcon size={10} />}
      {score.toFixed(1)}
    </span>
  );
}
