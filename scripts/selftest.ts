// 키 없이 돌릴 수 있는 자체 테스트: npm run selftest
// - 각 수집기의 정규화 (문서에 나온 응답 형식을 본뜬 샘플)
// - 시간 변환(KST→UTC), 키 마스킹
// - 중복 방지(upsert), API 오류 시 기존 데이터 유지 (메모리 가짜 DB)

import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { runCollector } from "@/lib/collectors";
import { disasterCollector } from "@/lib/collectors/disaster";
import { maskSecrets } from "@/lib/collectors/http";
import { trafficCollector } from "@/lib/collectors/traffic";
import { weatherCollector } from "@/lib/collectors/weather";
import { persistResult } from "@/lib/store";
import { parseKst } from "@/lib/time";

let passed = 0;
async function test(name: string, fn: () => unknown | Promise<unknown>) {
  try {
    await fn();
    passed++;
    console.log(`✔ ${name}`);
  } catch (e) {
    console.error(`✘ ${name}\n  ${e instanceof Error ? e.message : e}`);
    process.exitCode = 1;
  }
}

// ── fetch 가짜 응답 ──
let nextResponse: { status: number; body: string } = { status: 200, body: "" };
const requested: string[] = [];
globalThis.fetch = (async (url: string | URL) => {
  requested.push(String(url));
  return new Response(nextResponse.body, { status: nextResponse.status });
}) as typeof fetch;

process.env.SAFETYDATA_SERVICE_KEY = "TEST-SAFETY-KEY-123456";
process.env.UTIC_API_KEY = "TEST-UTIC-KEY-123456";
process.env.DATA_GO_KR_SERVICE_KEY = "TEST/DATA+GO==KEY";
const NOW = new Date("2026-11-28T03:00:00Z"); // KST 12:00

// ── 가짜 DB (raw_events / collection_logs) ──
function fakeDb() {
  const events = new Map<string, Record<string, unknown>>();
  const logs: Record<string, unknown>[] = [];
  let clock = 0;
  const db = {
    from(table: string) {
      if (table === "collection_logs") {
        return { insert: async (row: Record<string, unknown>) => (logs.push(row), { error: null }) };
      }
      let provider = "";
      return {
        select() {
          return {
            eq(_c: string, v: string) {
              provider = v;
              return {
                in: async (_c2: string, ids: string[]) => ({
                  data: ids.filter((id) => events.has(`${provider}|${id}`)).map((external_id) => ({ external_id })),
                  error: null,
                }),
              };
            },
          };
        },
        upsert: async (rows: Record<string, unknown>[]) => {
          // 실제 DB 처럼: collected_at 은 최초 1회, last_seen_at 은 매번 DB 시계
          clock++;
          for (const r of rows) {
            const k = `${r.provider}|${r.external_id}`;
            const prev = events.get(k);
            events.set(k, { ...r, collected_at: prev?.collected_at ?? clock, last_seen_at: clock });
          }
          return { error: null };
        },
      };
    },
  };
  return { db: db as unknown as SupabaseClient, events, logs };
}

async function main() {
  await test("KST 문자열 → UTC 변환", () => {
    assert.equal(parseKst("202611281045"), "2026-11-28T01:45:00.000Z");
    assert.equal(parseKst("2026-11-28 10:45:00"), "2026-11-28T01:45:00.000Z");
    assert.equal(parseKst("2026/11/28 00:30:15"), "2026-11-27T15:30:15.000Z");
    assert.equal(parseKst("2018년 11월 28일 10시 45분"), "2018-11-28T01:45:00.000Z");
    assert.equal(parseKst("20261128"), "2026-11-27T15:00:00.000Z");
    assert.equal(parseKst("2026-02-30 10:00"), null, "존재하지 않는 날짜는 null");
    assert.equal(parseKst(""), null);
    assert.equal(parseKst("알수없음"), null);
  });

  await test("오류 메시지에서 API 키 가림", () => {
    const m = maskSecrets("GET https://x/api?serviceKey=TEST-SAFETY-KEY-123456&pageNo=1 key=abc authKey=zz");
    assert.ok(!m.includes("TEST-SAFETY-KEY-123456"));
    assert.ok(!m.includes("abc") && !m.includes("authKey=zz"));
  });

  await test("긴급재난문자 정규화", async () => {
    nextResponse = {
      status: 200,
      body: JSON.stringify({
        header: { resultCode: "00", resultMsg: "NORMAL SERVICE" },
        numOfRows: 100, pageNo: 1, totalCount: 2,
        body: [
          { SN: 230001, CRT_DT: "2026/11/28 10:15:00", MSG_CN: "[화성시] 남양읍 물류창고 화재 발생. 인근 주민은 안전에 유의 바랍니다.", RCPTN_RGN_NM: "경기도 화성시", EMRG_STEP_NM: "안전안내", DST_SE_NM: "화재" },
          { SN: 230002, CRT_DT: "2026/11/28 10:20:00" }, // MSG_CN 없음 → 제외
        ],
      }),
    };
    const r = await runCollector(disasterCollector, NOW);
    assert.equal(r.ok, true, r.error ?? "");
    assert.equal(r.fetchedCount, 2);
    assert.equal(r.skippedCount, 1);
    const e = r.events[0];
    assert.equal(e.externalId, "230001");
    assert.equal(e.content, "[화성시] 남양읍 물류창고 화재 발생. 인근 주민은 안전에 유의 바랍니다.", "본문은 원문 그대로");
    assert.equal(e.publishedAt, "2026-11-28T01:15:00.000Z");
    assert.equal(e.locationName, "경기도 화성시");
    assert.equal(e.latitude, null, "좌표 미제공 → null");
    assert.ok(requested.at(-1)!.includes("crtDt=20261127"), "전날(KST)부터 조회");
  });

  await test("긴급재난문자 인증 오류 → 실패 처리, 키 미노출", async () => {
    nextResponse = { status: 200, body: '{"header":{"resultMsg":"SERVICE KEY IS NOT REGISTERED ERROR","resultCode":"30","errorMsg":"등록되지 않은 서비스키"},"body":null}' };
    const r = await runCollector(disasterCollector, NOW);
    assert.equal(r.ok, false);
    assert.match(r.error!, /30/);
    assert.ok(!r.error!.includes("TEST-SAFETY-KEY"));
  });

  await test("UTIC 돌발정보 XML 정규화 + 범위 밖 좌표 제거", async () => {
    nextResponse = {
      status: 200,
      body: `<?xml version="1.0" encoding="UTF-8"?><result>
        <record><incidentId>L93104334664</incidentId><incidenteTypeCd>1</incidenteTypeCd><addressNew>경기 광명시 디지털로 64</addressNew>
          <locationDataX>126.8779694</locationDataX><locationDataY>37.4705321</locationDataY><incidentTitle>[사고] 철망산길 1차로 사고</incidentTitle>
          <startDate>2026년 11월 28일 10시 45분</startDate><endDate>2026년 11월 28일 11시 15분</endDate><updateDate>2026년 11월 28일 10시 50분</updateDate>
          <lane>1차로</lane><roadName>철망산길</roadName><controlType>부분통제</controlType></record>
        <record><incidentId>X1</incidentId><locationDataX>0</locationDataX><locationDataY>0</locationDataY><roadName>테스트로</roadName></record>
        <record><incidentTitle>ID 없음</incidentTitle></record>
      </result>`,
    };
    const r = await runCollector(trafficCollector, NOW);
    assert.equal(r.ok, true, r.error ?? "");
    assert.equal(r.events.length, 2);
    assert.equal(r.skippedCount, 1);
    const [a, b] = r.events;
    assert.equal(a.latitude, 37.4705321);
    assert.equal(a.longitude, 126.8779694);
    assert.equal(a.occurredAt, "2026-11-28T01:45:00.000Z");
    assert.equal(a.locationName, "경기 광명시 디지털로 64");
    assert.equal(b.latitude, null, "국내 범위 밖 좌표 → null");
    assert.equal(b.title, "테스트로 돌발상황");
  });

  await test("UTIC 비정상 응답(HTML 오류 페이지) → 실패 처리", async () => {
    nextResponse = { status: 200, body: "<html><body>인증키 오류 key=TEST-UTIC-KEY-123456</body></html>" };
    const r = await runCollector(trafficCollector, NOW);
    assert.equal(r.ok, false);
    assert.ok(!r.error!.includes("TEST-UTIC-KEY"));
  });

  await test("기상특보 JSON 정규화", async () => {
    nextResponse = {
      status: 200,
      body: JSON.stringify({
        response: {
          header: { resultCode: "00", resultMsg: "NORMAL_SERVICE" },
          body: {
            dataType: "JSON", pageNo: 1, numOfRows: 100, totalCount: 1,
            items: { item: [{ stnId: "108", tmFc: 202611280500, tmSeq: 12, warFc: "1", t1: "강풍주의보 변경·대설경보 발표", t2: "(1) 강풍주의보 변경 : 제주도(제주시북부)\r\n(2) 대설경보 발표 : 강원북부산지, 강원중부산지", t3: "(1) 강풍주의보 변경 : 2026년 11월 28일 07시 00분\r\n(2) 대설경보 발표 : 2026년 11월 28일 06시 00분", t4: "(2) 대설경보 발표\r\n  o 강원산지에 대설경보가 발표되었습니다." }] },
          },
        },
      }),
    };
    const r = await runCollector(weatherCollector, NOW);
    assert.equal(r.ok, true, r.error ?? "");
    const e = r.events[0];
    assert.equal(e.externalId, "108-202611280500-12");
    assert.equal(e.publishedAt, "2026-11-27T20:00:00.000Z");
    assert.equal(e.occurredAt, "2026-11-27T21:00:00.000Z", "여러 발효시각 중 가장 이른 시각");
    assert.equal(e.locationName, "제주도(제주시북부) / 강원북부산지, 강원중부산지");
    assert.equal(e.content, "(2) 대설경보 발표\n  o 강원산지에 대설경보가 발표되었습니다.");
    assert.ok(requested.at(-1)!.includes("serviceKey=TEST%2FDATA%2BGO%3D%3DKEY"), "디코딩 키는 인코딩해서 전송");
  });

  await test("기상특보 키 오류(XML 응답) → 실패 처리", async () => {
    nextResponse = { status: 200, body: "<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE ERROR</errMsg><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg><returnReasonCode>30</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>" };
    const r = await runCollector(weatherCollector, NOW);
    assert.equal(r.ok, false);
    assert.match(r.error!, /SERVICE_KEY_IS_NOT_REGISTERED_ERROR/);
  });

  await test("기상특보 NO_DATA(03) → 성공, 0건", async () => {
    nextResponse = { status: 200, body: JSON.stringify({ response: { header: { resultCode: "03", resultMsg: "NO_DATA" } } }) };
    const r = await runCollector(weatherCollector, NOW);
    assert.equal(r.ok, true);
    assert.equal(r.events.length, 0);
  });

  await test("HTTP 500 → 재시도 후 실패", async () => {
    nextResponse = { status: 500, body: "Internal Error" };
    const before = requested.length;
    const r = await runCollector(weatherCollector, NOW);
    assert.equal(r.ok, false);
    assert.equal(requested.length - before, 2, "1회 재시도");
  });

  await test("중복 재수집 방지 + 오류 시 기존 데이터 유지", async () => {
    const { db, events, logs } = fakeDb();
    const okBody = JSON.stringify({
      header: { resultCode: "00" },
      body: [{ SN: 1, CRT_DT: "2026/11/28 10:00:00", MSG_CN: "문자 1", RCPTN_RGN_NM: "서울특별시" }, { SN: 2, CRT_DT: "2026/11/28 10:05:00", MSG_CN: "문자 2" }],
    });

    nextResponse = { status: 200, body: okBody };
    const first = await persistResult(db, await runCollector(disasterCollector, NOW), "manual", "run1");
    assert.deepEqual([first.inserted, first.updated], [2, 0]);

    const later = new Date(NOW.getTime() + 5 * 60_000);
    const second = await persistResult(db, await runCollector(disasterCollector, later), "manual", "run2");
    assert.deepEqual([second.inserted, second.updated], [0, 2], "같은 SN 은 갱신만");
    assert.equal(events.size, 2, "중복 행 없음");
    const row = events.get("safetydata_sms|1")!;
    assert.equal(row.collected_at, 1, "최초 수집 시각 보존");
    assert.equal(row.last_seen_at, 2, "마지막 확인 시각 갱신");
    nextResponse = { status: 200, body: '{"header":{"resultCode":"99","resultMsg":"ERR"},"body":null}' };
    const failed = await persistResult(db, await runCollector(disasterCollector, NOW), "manual", "run3");
    assert.deepEqual([failed.inserted, failed.updated], [0, 0]);
    assert.equal(events.size, 2, "오류 시 기존 데이터 그대로");
    assert.equal(events.get("safetydata_sms|1")!.content, "문자 1");
    assert.equal(logs.length, 3);
    assert.equal(logs[2].success, false);
    assert.ok(String(logs[2].error_message).includes("99"));
  });

  console.log(`\n${passed}개 통과${process.exitCode ? " (실패 있음)" : ""}`);
}

main();
