// 공식 데이터 수집 실행기
//   npm run collect                         → 전체 수집 후 Supabase 저장
//   npm run collect -- disaster weather     → 일부만
//   npm run collect -- traffic --dry-run    → 저장 없이 연결·정규화만 확인
//   --trigger=schedule                      → GitHub Actions 에서 사용
//   --since=20261101                        → 과거 데이터 채우기 (그 날짜부터 조회, 이미 있는 건 갱신만)
// 하나라도 실패하면 종료 코드 1 (Actions 화면에 실패로 표시됨)

import { randomUUID } from "node:crypto";
import { COLLECTORS, runCollector } from "@/lib/collectors";
import { maskSecrets } from "@/lib/collectors/http";
import { getSupabase, persistResult, type Trigger } from "@/lib/store";

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const trigger = (args.find((a) => a.startsWith("--trigger="))?.split("=")[1] ?? "manual") as Trigger;
  const since = args.find((a) => a.startsWith("--since="))?.split("=")[1];
  if (since !== undefined && !/^\d{8}$/.test(since)) {
    console.error("--since 는 YYYYMMDD 형식이어야 합니다 (예: --since=20261101)");
    process.exit(2);
  }
  const names = args.filter((a) => !a.startsWith("--"));
  const unknown = names.filter((n) => !COLLECTORS[n]);
  if (unknown.length) {
    console.error(`알 수 없는 수집기: ${unknown.join(", ")} (사용 가능: ${Object.keys(COLLECTORS).join(", ")})`);
    process.exit(2);
  }
  const targets = (names.length ? names : Object.keys(COLLECTORS)).map((n) => COLLECTORS[n]);

  const db = dryRun ? null : getSupabase();
  if (!dryRun && !db) {
    console.error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 없습니다. 저장 없이 확인하려면 --dry-run 을 붙이세요.");
    process.exit(2);
  }

  const runId = randomUUID();
  const now = new Date();
  console.log(`[collect] run=${runId.slice(0, 8)} trigger=${trigger}${since ? ` since=${since}` : ""}${dryRun ? " (dry-run)" : ""} ${now.toISOString()}`);

  const results = await Promise.all(targets.map((c) => runCollector(c, now, since ? { since } : undefined)));
  let failed = 0;

  for (const r of results) {
    let line = `${r.ok ? "✔" : "✘"} ${r.label.padEnd(14)} ${String(r.durationMs).padStart(5)}ms  응답 ${r.fetchedCount}건, 유효 ${r.events.length}건, 제외 ${r.skippedCount}건`;
    if (db) {
      const saved = await persistResult(db, r, trigger, runId);
      line += `  → 신규 ${saved.inserted} / 갱신 ${saved.updated}`;
      if (saved.error) {
        line += `\n    저장 오류: ${saved.error}`;
        failed++;
      }
    }
    if (!r.ok) {
      line += `\n    오류: ${r.error}`;
      failed++;
    }
    console.log(line);
    if (dryRun && r.events[0]) {
      const { rawPayload: _raw, ...sample } = r.events[0];
      void _raw;
      console.log("    예시:", JSON.stringify(sample, null, 0));
    }
  }

  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("[collect] 예기치 못한 오류:", maskSecrets(e instanceof Error ? e.message : String(e)));
  process.exit(1);
});
