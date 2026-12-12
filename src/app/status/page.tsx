import type { Metadata } from "next";
import Link from "next/link";
import { after, connection } from "next/server";
import { Suspense } from "react";
import { refreshIfStale } from "@/lib/refresh";
import ThemeToggle from "@/components/ThemeToggle";
import { getPublicStatus, type HealthState, type SourceStatus } from "@/lib/status";

export const metadata: Metadata = { title: "데이터 수집 현황 — KOREA ISSUE RADAR" };

const STATE: Record<HealthState, { label: string; dot: string; text: string }> = {
  ok: { label: "정상", dot: "bg-[#2f8a57]", text: "text-ok-ink" },
  stale: { label: "지연", dot: "bg-[#c98a16]", text: "text-warn-ink" },
  failed: { label: "실패", dot: "bg-hot", text: "text-hot" },
  none: { label: "기록 없음", dot: "bg-line", text: "text-mute" },
};

const fmt = (n: number) => n.toLocaleString("ko-KR");

function kst(iso: string) {
  const d = new Date(Date.parse(iso) + 9 * 3_600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

function ago(iso: string, now: number) {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (m < 1) return "방금";
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}시간 ${m % 60}분 전` : `${Math.floor(h / 24)}일 전`;
}

export default function StatusPage() {
  return (
    <main className="thin-scroll h-full overflow-y-auto bg-canvas">
      <div className="mx-auto max-w-[1080px] px-4 pb-12 pt-6 sm:px-6">
        {/* 휴대폰에서 테마 버튼이 설명 아래 홀로 한 줄을 차지했음 → "돌아가기"와 같은 줄 오른쪽 (2026-12-12) */}
        <div className="flex items-center justify-between gap-3">
          <Link href="/radar" className="text-[13.5px] font-semibold text-focus hover:underline">
            ← 지도로 돌아가기
          </Link>
          <ThemeToggle />
        </div>
        <h1 className="mt-1.5 text-[24px] font-bold text-ink">데이터 수집 현황</h1>
        <p className="mt-1 text-[14px] leading-relaxed text-mute">
          공식 기관 7곳의 데이터 9종을 사람 손 없이 자동으로 모으고 있어요. AI 없이 원문 그대로 저장하고 규칙으로 분류합니다.
        </p>
        <Suspense fallback={<p className="mt-8 text-[14px] text-mute">불러오는 중…</p>}>
          <StatusBody />
        </Suspense>
      </div>
    </main>
  );
}

async function StatusBody() {
  await connection();
  after(() => refreshIfStale()); // 이 페이지를 열어도 오래된 출처는 뒤에서 수집
  const status = await getPublicStatus();
  if (!status) return <p className="mt-8 text-[14px] text-mute">데이터베이스에 연결할 수 없습니다.</p>;
  const now = Date.parse(status.checkedAt);
  const s = status.sources;
  const okCount = s.filter((x) => x.state === "ok").length;
  const total = s.reduce((a, x) => a + (x.stored ?? 0), 0);
  const new24 = s.reduce((a, x) => a + x.new24h, 0);
  const runs = s.reduce((a, x) => a + x.runs24h, 0);
  const oks = s.reduce((a, x) => a + x.ok24h, 0);

  return (
    <>
      <section className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="정상 수집 중인 출처" value={`${okCount} / ${s.length}`} />
        <Stat label="저장된 공식 데이터" value={`${fmt(total)}건`} />
        <Stat label="지난 24시간 새 데이터" value={`${fmt(new24)}건`} />
        <Stat label="지난 24시간 수집 성공률" value={runs ? (oks === runs ? "100%" : `${(Math.floor((oks / runs) * 1000) / 10).toFixed(1)}%`) : "-"} sub={`${fmt(oks)} / ${fmt(runs)}회`} />
      </section>

      <section className="mt-5 overflow-hidden rounded-[4px] border border-line bg-panel">
        <div className="hidden grid-cols-[minmax(0,1.6fr)_120px_minmax(0,1.4fr)_88px_96px] gap-3 border-b border-line-soft bg-panel-2 px-4 py-2 text-[12.5px] font-semibold text-mute md:grid">
          <span>출처</span>
          <span>상태</span>
          <span>지난 24시간 (1칸 = 1시간)</span>
          <span className="text-right">24시간 신규</span>
          <span className="text-right">누적 저장</span>
        </div>
        {s.map((x) => (
          <Row key={x.provider} x={x} now={now} />
        ))}
      </section>

      <p className="mt-3 text-[12.5px] leading-relaxed text-mute">
        확인 시각 {kst(status.checkedAt)} · &lsquo;서버 예약&rsquo;은 사이트를 보는 사람이 없어도 서버가 15~30분마다 오래된 데이터를 다시 모아요 (무료 요금제라 실행 시각이 조금씩 밀려요). 누군가 사이트를 열면 그보다 자주 모아요. 국도·시내 도로 돌발과 경찰청 도시 교통(UTIC)은 공공 서버가 클라우드 접속을 막아서, 운영 PC 가 켜져 있을 때만 1시간마다 모아요.
      </p>
    </>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-[4px] border border-line bg-panel px-4 py-3">
      <div className="text-[12.5px] font-semibold text-mute">{label}</div>
      <div className="mt-1 text-[22px] font-bold tabular-nums text-ink">{value}</div>
      {sub && <div className="text-[12px] tabular-nums text-mute">{sub}</div>}
    </div>
  );
}

function Row({ x, now }: { x: SourceStatus; now: number }) {
  const st = STATE[x.state];
  return (
    <div className="grid grid-cols-1 gap-2 border-b border-line-soft px-4 py-3 last:border-b-0 md:grid-cols-[minmax(0,1.6fr)_120px_minmax(0,1.4fr)_88px_96px] md:items-center md:gap-3">
      <div className="min-w-0">
        <div className="text-[15px] font-bold text-ink">{x.label}</div>
        <div className="truncate text-[12.5px] text-mute" title={x.credit}>
          {x.credit}
        </div>
        <div className="text-[12px] text-mute/90">{x.how}</div>
      </div>
      <div>
        <div className={`flex items-center gap-1.5 text-[14px] font-bold ${st.text}`}>
          <span className={`h-2.5 w-2.5 rounded-full ${st.dot}`} />
          {st.label}
        </div>
        <div className="text-[12px] tabular-nums text-mute">{x.lastSuccessAt ? `${ago(x.lastSuccessAt, now)} 성공` : "성공 기록 없음"}</div>
      </div>
      <div>
        <div className="flex gap-[3px]" aria-label="지난 24시간 수집 기록">
          {x.hours.map((h, i) => (
            <span
              key={i}
              className={`h-5 flex-1 rounded-[1px] ${h === "ok" ? "bg-[#3d9a66]" : h === "fail" ? "bg-hot/80" : "bg-line-soft"}`}
              title={`${24 - i}시간 전 ~ ${23 - i}시간 전: ${h === "ok" ? "성공" : h === "fail" ? "실패" : "실행 없음"}`}
            />
          ))}
        </div>
        <div className="mt-0.5 flex justify-between text-[11px] text-mute">
          <span>24시간 전</span>
          <span>
            {fmt(x.ok24h)}/{fmt(x.runs24h)}회 성공
          </span>
          <span>지금</span>
        </div>
      </div>
      <div className="text-[14px] font-semibold tabular-nums text-ink md:text-right">
        <span className="text-[12px] font-normal text-mute md:hidden">24시간 신규 </span>
        {fmt(x.new24h)}건
      </div>
      <div className="text-[14px] tabular-nums text-ink-2 md:text-right">
        <span className="text-[12px] text-mute md:hidden">누적 </span>
        {x.stored === null ? "-" : `${fmt(x.stored)}건`}
      </div>
    </div>
  );
}
