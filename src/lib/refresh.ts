// 방문 시 수집: 누군가 사이트를 열거나 화면이 2분마다 새로고침할 때, 데이터가 오래됐으면 응답을 보낸 뒤(after) 뒤에서 수집한다.
// GitHub Actions 예약 실행이 멈추거나 늦어도 사이트를 보는 사람이 있으면 데이터가 갱신되게 하는 보조 장치.
//
// - "오래됨" 판단은 collection_logs 의 마지막 시도 시각 기준 (GitHub·수동·방문 수집 모두 같은 로그를 쓴다)
//   → 실패한 시도도 기록되므로, 출처 장애 때 매 방문마다 재시도하지 않는다.
// - 도로 돌발(ITS)은 월 1,000건 한도라 1시간 간격.
// 서버 전용.

import { randomUUID } from "node:crypto";
import { clearBriefingCache } from "./briefing";
import { COLLECTORS, runCollector } from "./collectors";
import { maskSecrets } from "./collectors/http";
import { getSupabase, persistResult } from "./store";

interface Plan {
  collector: string;
  provider: string;
  everyMs: number;
}

const PLANS: Plan[] = [
  { collector: "disaster", provider: "safetydata_sms", everyMs: 5 * 60_000 },
  { collector: "weather", provider: "kma_warning", everyMs: 5 * 60_000 },
  { collector: "earthquake", provider: "kma_earthquake", everyMs: 5 * 60_000 },
  // 고속도로 돌발(한국도로공사)은 클라우드에서도 연결됨. 한 번에 2번 호출이라 10분 간격
  { collector: "expressway", provider: "ex_incident", everyMs: 10 * 60_000 },
  // 홍수예보(한강홍수통제소): 한 번에 2번 호출(+관측소 좌표). 발령은 드물어 10분 간격
  { collector: "flood", provider: "hrfco_flood", everyMs: 10 * 60_000 },
  // 미세먼지 경보(에어코리아): 한 해 발령 목록을 한 번에 받는다. 10분 간격
  { collector: "dust", provider: "airkorea_dust", everyMs: 10 * 60_000 },
  // 실시간 대기질(에어코리아): 측정값이 1시간마다 바뀐다. 15분 간격 (+관측소 목록 6시간 캐시)
  { collector: "air", provider: "airkorea_air", everyMs: 15 * 60_000 },
  // 도로 돌발(ITS)은 클라우드 서버(Vercel·GitHub)에서 접속이 막혀(fetch failed) 여기서는 수집하지 않는다.
  // 2026-11-30 확인: 이 PC(국내 가정 회선)에서는 성공, Vercel 서울·GitHub 에서는 10초 후 연결 실패.
];

/** 같은 서버 인스턴스에서는 1분에 한 번만 DB 를 확인한다 */
const CHECK_GAP_MS = 60_000;
let lastCheck = 0;
let running: Promise<void> | null = null;

export function refreshIfStale(): Promise<void> {
  if (running) return running;
  const now = Date.now();
  if (now - lastCheck < CHECK_GAP_MS) return Promise.resolve();
  lastCheck = now;
  running = doRefresh()
    .catch((e) => console.error("[refresh] 실패:", maskSecrets(e instanceof Error ? e.message : String(e))))
    .finally(() => {
      running = null;
    });
  return running;
}

async function doRefresh(): Promise<void> {
  const db = getSupabase();
  if (!db) return;

  const due = [];
  for (const plan of PLANS) {
    const c = COLLECTORS[plan.collector];
    if (!c || !c.requiredEnv.every((n) => process.env[n]?.trim())) continue;
    const { data, error } = await db
      .from("collection_logs")
      .select("started_at")
      .eq("provider", plan.provider)
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) continue;
    const last = data?.started_at ? Date.parse(data.started_at as string) : 0;
    if (Date.now() - last >= plan.everyMs) due.push(c);
  }
  if (due.length === 0) return;

  const runId = `web-${randomUUID()}`;
  const now = new Date();
  const results = await Promise.all(due.map((c) => runCollector(c, now)));
  for (const r of results) {
    const saved = await persistResult(db, r, "api", runId);
    console.log(
      `[refresh] ${r.label} ${r.ok ? "성공" : "실패"} 신규 ${saved.inserted} / 갱신 ${saved.updated}${r.error ? ` (${r.error})` : ""}`,
    );
  }
  clearBriefingCache();
}
