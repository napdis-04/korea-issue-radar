// Vercel 예약 수집 (2026-12-12): 보는 사람이 없어도 15분마다 오래된 출처를 수집한다.
// PC 를 꺼도 재난문자·특보·지진·고속도로·홍수·미세먼지·대기질이 끊기지 않게 하는 장치.
// - vercel.json 의 schedule/v1beta 트리거로 공개 주소가 없는 함수가 되어, Vercel 예약 실행만 부를 수 있다.
// - 무엇을 언제 받을지는 방문 수집과 같은 refreshIfStale() 이 collection_logs 를 보고 정한다.
// - 도로 돌발(ITS)·도시 교통(UTIC)은 클라우드에서 막혀 여기서도 수집하지 않는다.

import { handleSchedule } from "@vercel/schedules";
import { checkAndAlert } from "@/lib/alert";
import { refreshIfStale } from "@/lib/refresh";

export const maxDuration = 60;

export const POST = handleSchedule(async (metadata) => {
  console.log(`[schedule] ${metadata.name} ${metadata.executionId} (${metadata.scheduledAt.toISOString()})`);
  let runError: unknown = null;
  try {
    await refreshIfStale();
  } catch (e) {
    runError = e;
  }
  // 수집이 끝나면 오류 알림 메일 점검 (2026-12-20, lib/alert.ts — RESEND_API_KEY·ALERT_EMAIL 이 있을 때만)
  await checkAndAlert(runError);
  if (runError) throw runError;
});
