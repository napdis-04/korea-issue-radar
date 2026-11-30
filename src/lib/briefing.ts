// 데이터 접근 계층. 2단계에서 내부 구현만 Supabase 조회로 교체한다.
import { MOCK_BRIEFINGS } from "@/data/mock";
import type { DailyBriefing } from "./types";

export async function getAvailableDates(): Promise<string[]> {
  return Object.keys(MOCK_BRIEFINGS).sort().reverse();
}

export async function getBriefing(date: string): Promise<DailyBriefing | null> {
  return MOCK_BRIEFINGS[date] ?? null;
}
