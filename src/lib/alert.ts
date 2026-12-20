// 오류 알림 메일 (2026-12-20 사용자 "오류 발생 알람은 이메일로 받을게").
// Vercel 예약 수집(15~30분마다)이 끝날 때 점검하고, 문제가 "새로 생기거나 풀릴 때"만 메일을 보낸다.
// 같은 문제가 이어지면 24시간마다 한 번만 다시 알린다 (메일이 쏟아지지 않게).
//
// 설정 (Vercel 환경 변수 — 공개 저장소라 코드에 주소·키를 적지 않음):
//   RESEND_API_KEY  Resend 에서 만든 보내기 키 (resend.com, 받는 사람 계정으로 가입 → 도메인 없이 자기 주소로 발송 가능)
//   ALERT_EMAIL     받을 주소
//   ALERT_MUTE      (선택) 이미 알고 있어 알리지 않을 출처, 쉼표로 (예: utic_incident — IP 재승인 기다리는 중)
// 둘 중 하나라도 없으면 아무것도 하지 않음.
//
// 보는 것:
//   - 출처별 수집: /status 와 같은 기준(getPublicStatus). 지연·실패면 문제.
//     운영 PC 로만 모으는 출처(국도 돌발·도시 교통)는 PC 를 꺼 두는 밤마다 메일이 오지 않게 12시간 넘게 멈췄을 때만.
//   - 도로 CCTV 목록(운영 PC 가 갱신): 12시간 넘게 그대로면 문제.
//   - 데이터베이스 용량: 원본(raw_events)이 25만 건을 넘으면 (무료 500MB 의 약 80%) — 정리 작업이 필요하다는 뜻.
//   - 예약 수집 자체가 실패하면(예외) 그것도 문제.
// 상태는 Supabase Storage 의 ops/alert-state.json 에 둠 (표를 새로 만들 필요 없게).

import type { SupabaseClient } from "@supabase/supabase-js";
import { loadCctvList } from "./cctv";
import { getPublicStatus } from "./status";
import { getSupabase } from "./store";

const BUCKET = "ops";
const OBJECT = "alert-state.json";
const PC_ONLY = new Set(["its_incident", "utic_incident"]);
const PC_STALE_H = 12;
const CCTV_STALE_H = 12;
const DB_ROWS_WARN = 250_000;
const REMIND_H = 24;
const SITE = "https://korea-issue-radar.vercel.app";

interface Problem {
  key: string;
  text: string;
}
interface AlertState {
  /** 지금 이어지는 문제: key → { 처음 본 시각, 설명 } */
  open: Record<string, { since: string; text: string }>;
  lastSentAt: string | null;
}

const kst = (iso: string) =>
  new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const hoursSince = (iso: string | null, now: number) => (iso ? (now - Date.parse(iso)) / 3_600_000 : Infinity);

async function findProblems(db: SupabaseClient, now: Date, runError: unknown): Promise<Problem[]> {
  const out: Problem[] = [];
  if (runError) out.push({ key: "run", text: `예약 수집 실행 중 오류: ${String(runError instanceof Error ? runError.message : runError).slice(0, 200)}` });

  const status = await getPublicStatus(now);
  if (!status) {
    out.push({ key: "db", text: "데이터베이스(Supabase)에 연결할 수 없음 — 첫 화면에 '데이터베이스에 연결할 수 없습니다'가 나옴" });
    return out;
  }
  const mute = new Set((process.env.ALERT_MUTE ?? "").split(",").map((x) => x.trim()).filter(Boolean));
  for (const s of status.sources) {
    if (s.state === "ok" || s.state === "none" || mute.has(s.provider)) continue;
    const h = hoursSince(s.lastSuccessAt, now.getTime());
    if (PC_ONLY.has(s.provider) && h < PC_STALE_H) continue;
    const last = s.lastSuccessAt ? `마지막 성공 ${kst(s.lastSuccessAt)} (${h < 1 ? `${Math.round(h * 60)}분` : `${Math.floor(h)}시간`} 전)` : "성공 기록 없음";
    const why = PC_ONLY.has(s.provider) ? "운영 PC 가 꺼져 있거나 PC 수집 작업이 멈춤" : s.state === "failed" ? "최근 수집이 계속 실패 (API 장애·키 만료·호출 한도 의심)" : "한동안 새 수집이 없음";
    out.push({ key: `src:${s.provider}`, text: `${s.label}: ${why} · ${last}` });
  }

  const cctv = await loadCctvList(db).catch(() => null);
  const cctvH = hoursSince(cctv?.at ?? null, now.getTime());
  if (cctvH >= CCTV_STALE_H) {
    out.push({ key: "cctv", text: `도로 CCTV 목록이 ${cctv?.at ? `${Math.floor(cctvH)}시간째 그대로 (${kst(cctv.at)})` : "없음"} — 운영 PC 의 npm run cctv 확인. 오래되면 일부 영상이 안 나옴` });
  }

  const { count } = await db.from("raw_events").select("id", { count: "exact", head: true });
  if (count !== null && count >= DB_ROWS_WARN) {
    out.push({ key: "dbsize", text: `데이터베이스 원본이 ${count.toLocaleString("ko-KR")}건 — 무료 용량(500MB)에 가까움. 오래된 원본 정리 필요` });
  }
  return out;
}

async function readState(db: SupabaseClient): Promise<AlertState | null> {
  const { data, error } = await db.storage.from(BUCKET).download(OBJECT);
  if (error || !data) return null;
  try {
    return JSON.parse(await data.text()) as AlertState;
  } catch {
    return null;
  }
}

async function writeState(db: SupabaseClient, state: AlertState) {
  const body = JSON.stringify(state);
  let { error } = await db.storage.from(BUCKET).upload(OBJECT, body, { contentType: "application/json", upsert: true });
  if (error) {
    // 처음: 비공개 보관함을 만들고 다시
    await db.storage.createBucket(BUCKET, { public: false }).catch(() => undefined);
    ({ error } = await db.storage.from(BUCKET).upload(OBJECT, body, { contentType: "application/json", upsert: true }));
  }
  if (error) console.error("[alert] 상태 저장 실패", error.message);
}

async function sendMail(subject: string, lines: string[]): Promise<boolean> {
  const key = process.env.RESEND_API_KEY?.trim();
  const to = process.env.ALERT_EMAIL?.trim();
  if (!key || !to) return false;
  const text = [...lines, "", `수집 현황: ${SITE}/status`, `사이트: ${SITE}/radar`, "", "대처 방법은 저장소의 docs/OPERATIONS.md 참고."].join("\n");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: "KOREA ISSUE RADAR <onboarding@resend.dev>", to: [to], subject, text }),
    signal: AbortSignal.timeout(10_000),
  }).catch((e) => {
    console.error("[alert] 메일 요청 실패", e instanceof Error ? e.message : e);
    return null;
  });
  if (!res?.ok) console.error("[alert] 메일 발송 실패", res?.status, await res?.text().catch(() => ""));
  return !!res?.ok;
}

/** 예약 수집이 끝날 때 부름. 알림 설정이 없으면 바로 끝. 절대 throw 하지 않음 (수집을 망치지 않게) */
export async function checkAndAlert(runError: unknown = null, now = new Date()): Promise<void> {
  if (!process.env.RESEND_API_KEY?.trim() || !process.env.ALERT_EMAIL?.trim()) return;
  try {
    const db = getSupabase();
    if (!db) return;
    const problems = await findProblems(db, now, runError);
    const prev = await readState(db);
    const nowIso = now.toISOString();

    // 처음 켜졌을 때: 연결 확인 메일 한 통
    if (!prev) {
      const ok = await sendMail("[ISSUE RADAR] 오류 알림이 연결되었습니다", [
        "이제 사이트에 문제가 생기거나 풀리면 이 주소로 메일이 옵니다.",
        "",
        problems.length ? `지금 확인된 문제 ${problems.length}건:` : "지금은 모든 수집이 정상입니다.",
        ...problems.map((p) => `- ${p.text}`),
      ]);
      await writeState(db, { open: Object.fromEntries(problems.map((p) => [p.key, { since: nowIso, text: p.text }])), lastSentAt: ok ? nowIso : null });
      return;
    }

    const openNow: AlertState["open"] = {};
    for (const p of problems) openNow[p.key] = { since: prev.open[p.key]?.since ?? nowIso, text: p.text };
    const added = problems.filter((p) => !prev.open[p.key]);
    const solved = Object.entries(prev.open).filter(([k]) => !openNow[k]);
    const remind = problems.length > 0 && hoursSince(prev.lastSentAt, now.getTime()) >= REMIND_H;

    let sentAt = prev.lastSentAt;
    if (added.length || solved.length || remind) {
      const subject = added.length
        ? `[ISSUE RADAR] 문제 발생: ${added[0].text.split(":")[0]}${added.length > 1 ? ` 외 ${added.length - 1}건` : ""}`
        : problems.length === 0
          ? "[ISSUE RADAR] 복구됨: 모든 수집 정상"
          : solved.length
            ? `[ISSUE RADAR] 일부 복구 · 남은 문제 ${problems.length}건`
            : `[ISSUE RADAR] 아직 해결 안 됨: 문제 ${problems.length}건`;
      const lines = [
        `점검 시각: ${kst(nowIso)}`,
        "",
        ...(added.length ? ["새로 생긴 문제", ...added.map((p) => `- ${p.text}`), ""] : []),
        ...(solved.length ? ["풀린 문제", ...solved.map(([, v]) => `- ${v.text.split(":")[0]} (${kst(v.since)}부터 이어지다 복구)`), ""] : []),
        ...(problems.length && !added.length ? ["이어지는 문제", ...problems.map((p) => `- ${p.text} · ${kst(openNow[p.key].since)}부터`), ""] : []),
      ];
      // 못 보냈으면 상태를 바꾸지 않아 다음 점검(15~30분 뒤)에 다시 보냄
      if (!(await sendMail(subject, lines))) return;
      sentAt = nowIso;
    }
    await writeState(db, { open: openNow, lastSentAt: sentAt });
  } catch (e) {
    console.error("[alert] 점검 실패", e instanceof Error ? e.message : e);
  }
}

