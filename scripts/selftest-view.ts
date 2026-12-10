// 화면 변환 자체 테스트 (키·DB 없이): npm run selftest
// - 재난문자·기상특보 분류/점수, 지역 좌표, 같은 사건 묶기 — 실제 문자 문구를 바탕으로 한 샘플

import assert from "node:assert/strict";
import { buildBriefing, buildRelations, classifyAir, classifyDust, classifyEarthquake, classifyFlood, classifyExpressway, classifyIncident, classifySms, classifyWarning, kstDayRange, parseWarningTitle, type RawEventRow } from "@/lib/official";
import { issueInRegion, pointInRegion, toSelected, type RegionFeature } from "@/lib/regionSelect";
import { locateRegion, locateWarningAreas, representativePoint } from "@/lib/regions";
import { CATEGORIES, DUST_MARK, FLOOD_MARK, QUAKE_MARK, WEATHER_MARK, markOf } from "@/lib/categories";
import { airGrade, stationArea } from "@/lib/collectors/air";
import { locateDustArea, parseDustTime } from "@/lib/collectors/dust";
import { dmsToDeg } from "@/lib/collectors/flood";
import { SCORE_GUIDE } from "@/lib/scoreGuide";
import { issueTime } from "@/lib/format";
import { buildSpots } from "@/lib/spots";
import { regionStats, tierOf } from "@/lib/regionStats";
import { calloutText, pickCallouts, placeCallouts } from "@/lib/callouts";
import type { Issue } from "@/lib/types";

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`✔ ${name}`);
  } catch (e) {
    console.error(`✘ ${name}\n  ${e instanceof Error ? e.message : e}`);
    process.exitCode = 1;
  }
}

const NOW = new Date("2026-11-30T03:00:00Z");

test("재난문자 분류: 단계·예방·시험·해제", () => {
  const c = (step: string, kind: string, text: string) => classifySms({ step, kind, text });
  assert.equal(c("긴급재난", "산불", "사천시 곤양면 산불 발생. 주민은 즉시 대피하시기 바랍니다.").score, 9.0);
  assert.equal(c("안전안내", "산불", "산불 예방은 시민 여러분의 관심과 실천에서 시작됩니다. 소각 금지 등 산불 예방 수칙을 꼭 지켜주세요.").preventive, true);
  assert.equal(c("안전안내", "기타", "겨울철 난방기구 사용 증가로 생활화재 발생 위험이 높아짐에 따라 각별한 주의가 요구됩니다.").preventive, true);
  const fire = c("안전안내", "화재", "오늘 17:32경 진량읍 북리 공장 화재 발생. 인근 주민들은 창문을 닫아주시기 바랍니다.");
  assert.deepEqual([fire.preventive, fire.score, fire.category], [false, 6.5, "disaster"]);
  const t = c("위급재난", "기타", "(TEST ALERT) 수능 시험 부정 방지 문자입니다.");
  assert.equal(t.test, true);
  assert.ok(t.score < 8.5, "시험 발송은 핫이슈 아님");
  assert.equal(c("위급재난", "민방공", "07:52 항공기 영공침범, 울릉군지역 경계경보").category, "security");
  assert.equal(c("안전안내", "산불", "산불 주불 진화 완료. 현재 잔불 정리 중").resolved, true);
  assert.equal(
    c("안전안내", "기타", "열수송관 파손 사고로 열 공급이 중단될 예정입니다. 복구 완료 시까지 양해 바랍니다.").resolved,
    false,
    "'복구 완료 시까지'는 해제 아님",
  );
  const rally = c("안전안내", "기타", "마라톤 개최로 08:00~10:30 영서고 삼거리 방향 부분통제");
  assert.deepEqual([rally.category, rally.kind], ["rally", "행사·교통통제"], "행사는 집회·행사(깃발)");
  assert.equal(c("안전안내", "기타", "옥포동 일대 집회·행진으로 09:00~19:00 통제").category, "rally");
  assert.equal(c("안전안내", "기타", "중봉대로 3,4차선 통제중, 우회 바랍니다").category, "traffic", "일반 도로 통제는 교통");
  assert.equal(c("안전안내", "교통사고", "고속도로 교통사고로 양방향 통제").category, "traffic");
  assert.equal(c("안전안내", "기타", "(안내) 금일 공군 비행훈련이 22시까지 실시됩니다.").category, "security", "군 훈련은 안보·군사");
  const balloon = c("안전안내", "기타", "북한 대남 풍선(오물) 낙하 시 접촉하지 말고 군부대나 경찰에 신고 바랍니다.");
  assert.deepEqual([balloon.category, balloon.kind, balloon.preventive], ["security", "북한 관련", false]);
  assert.equal(c("안전안내", "수도", "송수관로 누수복구공사로 적수가 유입될 우려가 있으니 음용을 자제하여 주시기 바랍니다.").preventive, false, "수도 안내는 실제 상황");
  assert.equal(c("안전안내", "수도", "긴급 복구 중이며, 정상화 즉시 재안내 드리겠습니다.").resolved, false, "'정상화 즉시 재안내'는 해제 아님");
  assert.equal(c("안전안내", "한파", "오늘 21시부터 한파주의보 발효. 외출 시 보온에 유의").preventive, false, "기상 안내는 보이게");
});

test("기상특보 분류: 제목 해석과 점수", () => {
  assert.deepEqual(parseWarningTitle("강풍주의보·풍랑주의보 해제·풍랑주의보 변경"), [
    { name: "강풍주의보", action: "해제" },
    { name: "풍랑주의보", action: "해제" },
    { name: "풍랑주의보", action: "변경" },
  ]);
  assert.equal(classifyWarning("대설경보 발표").score, 8.5);
  assert.equal(classifyWarning("풍랑경보 변경").score, 7.0, "바다 경보는 낮게");
  assert.equal(classifyWarning("강풍주의보 발표").level, "주의보");
  const off = classifyWarning("강풍주의보·풍랑주의보 해제");
  assert.deepEqual([off.level, off.resolved], ["해제", true]);
  assert.equal(classifyWarning("풍랑주의보 해제예고연장").level, "해제예고");
});

test("지역 좌표: 재난문자 지역명·새 행정구역·특보구역", () => {
  const near = (p: { lat: number; lng: number } | null, lat: number, lng: number) =>
    assert.ok(p && Math.abs(p.lat - lat) < 0.15 && Math.abs(p.lng - lng) < 0.15, `${JSON.stringify(p)} ≈ ${lat},${lng}`);
  near(locateRegion("경상북도 경산시 진량읍"), 35.87, 128.83);
  near(locateRegion("전남광주통합특별시 무안군"), 34.96, 126.42);
  near(locateRegion("인천광역시 서해구"), 37.53, 126.65);
  near(locateRegion("경기도 고양시 전체"), 37.67, 126.84);
  near(locateRegion("강원도 강릉시"), 37.75, 128.88); // 옛 이름
  assert.equal(locateRegion("없는시 없는구"), null);
  const w = locateWarningAreas("강원도(동해평지, 삼척평지), 서해중부북쪽안쪽먼바다");
  assert.equal(w.points.length, 2, "바다 구역은 제외");
  assert.deepEqual(w.names, ["강원"]);
  // 바다만 있으면 바다 위 대략 위치에 찍음 (2026-12-10)
  const sea = locateWarningAreas("서해남부북쪽안쪽먼바다");
  assert.equal(sea.points.length, 1);
  assert.equal(sea.sea, true);
  near(sea.points[0], 35.4, 125.6);
  near(locateWarningAreas("남해동부앞바다(부산앞바다, 거제시동부앞바다)").points[0], 34.95, 128.95);
  assert.equal(locateWarningAreas("모르는먼바다").points.length, 0);
  assert.equal(representativePoint([{ lat: 37.5, lng: 127 }, { lat: 35.1, lng: 129 }]), null, "서울~부산은 한 점으로 안 찍음");
});

test("브리핑 변환: 같은 사건 묶기·원문 보존·날짜 범위", () => {
  const sms = (id: string, at: string, region: string, kind: string, text: string, step = "안전안내"): RawEventRow => ({
    id,
    provider: "safetydata_sms",
    external_id: id,
    title: "",
    content: text,
    published_at: at,
    location_name: region,
    raw_payload: { SN: id, MSG_CN: text, RCPTN_RGN_NM: region, EMRG_STEP_NM: step, DST_SE_NM: kind },
  });
  const rows = [
    sms("1", "2026-11-29T09:21:00Z", "경상북도 경산시 진량읍", "화재", "오늘 17:32분경 진량읍 공장 화재 발생. 창문을 닫아주시기 바랍니다."),
    sms("2", "2026-11-29T09:32:00Z", "경상북도 경산시 하양읍", "화재", "오늘 17:32경 진량읍 공장 화재 발생. 차량은 우회 바랍니다."),
    sms("3", "2026-11-29T14:00:00Z", "경상북도 경산시 진량읍", "화재", "다른 화재 발생"), // 4시간 뒤지만 2번과 이어짐
    sms("5", "2026-11-28T15:10:00Z", "경상북도 경산시 진량읍", "화재", "새벽 화재 발생"), // 6시간 넘게 앞 → 별도
    sms("4", "2026-11-29T10:00:00Z", "세종특별자치시", "산불", "산불 예방 수칙을 지켜주세요."),
  ];
  const b = buildBriefing("2026-11-29", rows, NOW);
  const fires = b.issues.filter((i) => i.kind === "화재");
  assert.equal(fires.length, 2);
  const grouped = fires.find((i) => i.messages.length === 3)!;
  assert.ok(grouped, "같은 시·군·구 6시간 안 → 한 이슈");
  assert.equal(grouped.messages[0].text, "다른 화재 발생", "원문 그대로, 최신순");
  assert.equal(grouped.regionLabel, "경북 경산시 진량읍 외 1곳");
  assert.ok(grouped.location, "지도 위치 있음");
  assert.equal(grouped.publishedAt, "2026-11-29T23:00:00+09:00");
  assert.equal(b.issues.find((i) => i.kind === "산불")!.preventive, true);
  assert.ok(!b.headline.includes("예방"), "헤드라인은 예방 문자 제외하고 셈");
  assert.deepEqual(kstDayRange("2026-11-29"), { from: "2026-11-28T15:00:00.000Z", to: "2026-11-29T15:00:00.000Z" });
});

test("지진: 국내·국외 구분과 규모별 점수", () => {
  assert.equal(classifyEarthquake(4.2, true).score, 8.5, "국내 4.0 이상 핫이슈");
  assert.equal(classifyEarthquake(2.3, true).score, 4.5);
  assert.ok(classifyEarthquake(6.5, false).score < 8.5, "국외는 핫이슈 아님");
  const row = (id: string, lat: number | null, lng: number | null, mt: string, loc: string): RawEventRow => ({
    id,
    provider: "kma_earthquake",
    external_id: id,
    title: "",
    content: null,
    published_at: "2026-11-29T01:20:00Z",
    location_name: loc,
    latitude: lat,
    longitude: lng,
    raw_payload: { tmFc: "202611291020", tmEqk: "20261129101530", mt, loc, inT: "III", lat, lon: lng },
  });
  const b = buildBriefing(
    "2026-11-29",
    [row("a", 35.8, 129.2, "3.1", "경북 경주시 남남서쪽 9km"), row("b", null, null, "6.8", "일본 홋카이도 남쪽 해역")],
    NOW,
  );
  const dom = b.issues.find((i) => i.id === "eqk-a")!;
  assert.deepEqual([dom.score, dom.location?.lat, dom.title], [6.5, 35.8, "규모 3.1 지진 · 경북 경주시 남남서쪽 9km"]);
  assert.ok(dom.messages[0].text.includes("11월 29일 10:15:30"), "발생시각 표시");
  const abroad = b.issues.find((i) => i.id === "eqk-b")!;
  assert.equal(abroad.location, null, "국외 지진은 지도에 안 찍음");
  assert.ok(b.headline.includes("국내 지진 1건"));
});

test("도로 돌발: 공사·정체는 빼고 사고·재난만", () => {
  assert.equal(classifyIncident("공사", "시설물보수작업"), null);
  assert.equal(classifyIncident("기타", "이벤트/홍보"), null);
  assert.equal(classifyIncident("기타돌발", "차량증가/정체"), null);
  assert.equal(classifyIncident("교통사고", "화재사고")!.score, 6.5);
  assert.equal(classifyIncident("재난", "땅꺼짐")!.score, 6.5);
  assert.equal(classifyIncident("기타돌발", "고장")!.category, "traffic");
  assert.equal(classifyIncident("교통사고", "사고")!.category, "traffic");
  assert.equal(classifyIncident("재난", "땅꺼짐")!.category, "disaster", "도로 재난은 재난/사고");
  const row = (id: string, eventType: string, detail: string): RawEventRow => ({
    id,
    provider: "its_incident",
    external_id: id,
    title: "",
    content: null,
    published_at: "2026-11-30T09:31:00Z",
    location_name: "고속도로 경부선",
    latitude: 36.08,
    longitude: 127.1,
    raw_payload: { type: "고속도로", eventType, eventDetailType: detail, roadName: "경부선", message: "1차로 사고 처리 중", roadDrcType: "서울방향" },
  });
  const b = buildBriefing("2026-11-30", [row("a", "교통사고", "사고"), row("b", "공사", "작업")], NOW);
  assert.equal(b.issues.length, 1, "공사는 화면에서 제외");
  assert.equal(b.issues[0].title, "고속도로 경부선 교통사고");
  assert.ok(b.issues[0].messages[0].text.includes("서울방향"));
  assert.ok(b.headline.includes("도로 사고·돌발 1건"));
});

test("고속도로 돌발: 홍보·작업 제외, 고속도로는 ITS 와 중복 표시 안 함", () => {
  assert.equal(classifyExpressway("이벤트/홍보", "상황실 문의"), null);
  assert.equal(classifyExpressway("작업", "2차로 작업중"), null);
  assert.equal(classifyExpressway("차량증가/정체", ""), null);
  assert.equal(classifyExpressway("사고", "2차로 2중추돌사고")!.score, 6.5);
  assert.equal(classifyExpressway("강풍", "\"강풍\"주의")!.kind, "도로 강풍");
  const ex: RawEventRow = {
    id: "e1",
    provider: "ex_incident",
    external_id: "e1",
    title: "",
    content: null,
    published_at: "2026-11-30T05:27:38Z",
    location_name: "고속도로 동해선",
    latitude: 37.39,
    longitude: 129.2,
    raw_payload: { accType: "사고", accProcessNM: "진행", roadNM: "동해선", startEndTypeCode: "속초방향", smsText: "1차로 사고 처리중" },
  };
  const its = (id: string, type: string): RawEventRow => ({
    id,
    provider: "its_incident",
    external_id: id,
    title: "",
    content: null,
    published_at: "2026-11-30T05:00:00Z",
    location_name: null,
    latitude: 36,
    longitude: 127,
    raw_payload: { type, eventType: "교통사고", eventDetailType: "사고", roadName: "가상로" },
  });
  const b = buildBriefing("2026-11-30", [ex, its("i1", "고속도로"), its("i2", "국도")], NOW);
  const ids = b.issues.map((i) => i.id).sort();
  assert.deepEqual(ids, ["ex-e1", "its-i2"], "ITS 고속도로는 빠지고 국도는 남음");
  const e = b.issues.find((i) => i.id === "ex-e1")!;
  assert.deepEqual([e.category, e.title, e.regionLabel], ["traffic", "고속도로 동해선 교통사고", "고속도로 동해선 (속초방향)"]);
});

test("마인드맵 연결: 종류·거리·시간이 맞는 다른 분류끼리만 잇기", () => {
  const base = { date: "2026-11-30", provider: "safetydata_sms" as const, preventive: false, test: false, resolved: false, messages: [] };
  const mk = (o: Partial<Issue> & Pick<Issue, "id" | "category" | "kind" | "provider">, lat: number, lng: number, at = "2026-11-30T12:00:00+09:00"): Issue => ({
    ...base,
    title: o.id,
    score: 5,
    level: "주의보",
    regionLabel: "",
    location: { name: "", lat, lng },
    publishedAt: at,
    ...o,
  });
  const wind = mk({ id: "w", category: "weather", kind: "강풍 특보", provider: "kma_warning", level: "주의보" }, 37.7, 128.9);
  const sea = mk({ id: "s", category: "weather", kind: "풍랑 특보", provider: "kma_warning", level: "주의보" }, 37.7, 128.9);
  const roadWind = mk({ id: "r1", category: "traffic", kind: "도로 강풍", provider: "ex_incident" }, 37.6, 128.7);
  const roadWind2 = mk({ id: "r2", category: "traffic", kind: "도로 강풍", provider: "ex_incident" }, 37.65, 128.75);
  const crash = mk({ id: "c", category: "traffic", kind: "교통사고", provider: "its_incident" }, 37.6, 128.7);
  const farRoad = mk({ id: "far", category: "traffic", kind: "도로 강풍", provider: "ex_incident" }, 35.1, 129.0);
  const festival = mk({ id: "f", category: "rally", kind: "행사·교통통제", provider: "safetydata_sms" }, 37.5665, 126.978);
  const closure = mk({ id: "t", category: "traffic", kind: "교통통제", provider: "safetydata_sms" }, 37.57, 126.99);
  const rel = buildRelations([wind, sea, roadWind, roadWind2, crash, farRoad, festival, closure]);
  const pairs = rel.map((r) => `${r.from}>${r.to}`).sort();
  assert.ok(pairs.includes("w>r1") && pairs.includes("w>r2"), "강풍 → 도로 강풍");
  assert.ok(!pairs.some((p) => p.startsWith("s>")), "풍랑(바다)은 도로와 안 엮음");
  assert.ok(!pairs.includes("w>c"), "강풍과 일반 교통사고는 종류가 안 맞음");
  assert.ok(!pairs.includes("w>far"), "100km 넘게 떨어지면 안 엮음");
  assert.ok(pairs.includes("f>t"), "행사 → 근처 교통통제");
  const wind2 = { ...wind, id: "w2" };
  const twice = buildRelations([wind, wind2, roadWind]);
  assert.equal(twice.length, 1, "같은 영향 이슈엔 원인 하나만");
});

test("점수 기준표: 화면 설명과 실제 규칙이 같음", () => {
  const g = (title: string, label: string) => {
    const row = SCORE_GUIDE.find((s) => s.title === title)!.rows.find((r) => r.label === label);
    assert.ok(row, `기준표에 '${label}' 없음`);
    return row!.score;
  };
  const c = (step: string, kind: string, text: string) => classifySms({ step, kind, text }).score;
  const S = "긴급재난문자";
  assert.equal(g(S, "위급재난 문자"), c("위급재난", "기타", "경계경보 발령"));
  assert.equal(g(S, "긴급재난 문자"), c("긴급재난", "산불", "산불 발생 대피"));
  // 규모 없는 지진 문자는 국내 규모 3.0 미만과 같게
  assert.equal(c("안전안내", "지진", "오늘 지진은 먼 바다에서 발생하여 피해는 없을 것으로 예상됩니다"), classifyEarthquake(null, true).score);
  // 규모가 적힌 지진 문자는 기상청 지진과 같은 규모 기준
  assert.equal(c("안전안내", "지진", "서귀포시 남남서쪽 40km 해역 규모 2.2 지진 발생"), classifyEarthquake(2.2, true).score);
  assert.equal(c("안전안내", "지진", "경북 경주시 남남서쪽 규모4.3 지진 발생"), classifyEarthquake(4.3, true).score);
  assert.equal(c("긴급재난", "지진", "규모 5.4 지진 발생. 대피하세요"), 9.0);
  assert.equal(g(S, "안전안내 · 화재·산불·붕괴·폭발·누출·싱크홀·환경오염·민방공"), c("안전안내", "화재", "공장 화재 발생"));
  assert.equal(g(S, "안전안내 · 정전·수도·교통사고·열차 장애·가축질병"), c("안전안내", "정전", "정전 발생"));
  assert.equal(g(S, "안전안내 · 북한 관련(오물풍선·GPS 교란 등)"), c("안전안내", "기타", "북한 대남 풍선 낙하 주의"));
  assert.equal(g(S, "안전안내 · 실종자 수색·야생동물 출몰·집회"), c("안전안내", "기타", "실종자를 찾습니다"));
  assert.equal(g(S, "안전안내 · 기상 안내(한파·대설·강풍 등)"), c("안전안내", "한파", "한파주의보 발효"));
  assert.equal(g(S, "안전안내 · 인파 혼잡, 그 밖의 안내"), c("안전안내", "기타", "광장 인파 혼잡이 예상됩니다"));
  assert.equal(g(S, "안전안내 · 행사·교통통제"), c("안전안내", "기타", "마라톤 개최로 전면 통제"));
  assert.equal(g(S, "안전안내 · 군 훈련"), c("안전안내", "기타", "공군 비행훈련 실시"));
  assert.equal(g(S, "해제·복구 완료 안내"), c("안전안내", "산불", "주불 진화 완료"));
  assert.equal(g(S, "시험 발송(TEST ALERT)"), c("위급재난", "기타", "(TEST ALERT) 시험 문자"));
  assert.equal(g(S, "예방·홍보 문자"), c("안전안내", "산불", "산불 예방 수칙을 지켜주세요"));
  const W = "기상특보";
  assert.equal(g(W, "태풍경보"), classifyWarning("태풍경보 발표").score);
  assert.equal(g(W, "경보 (대설·호우·한파·강풍 등)"), classifyWarning("대설경보 발표").score);
  assert.equal(g(W, "풍랑경보 (바다)"), classifyWarning("풍랑경보 발표").score);
  assert.equal(g(W, "태풍주의보"), classifyWarning("태풍주의보 발표").score);
  assert.equal(g(W, "주의보"), classifyWarning("강풍주의보 발표").score);
  assert.equal(g(W, "해제 예고·연장"), classifyWarning("풍랑주의보 해제예고연장").score);
  assert.equal(g(W, "해제"), classifyWarning("강풍주의보 해제").score);
  const E = "지진";
  assert.equal(g(E, "국내 규모 6.0 이상"), classifyEarthquake(6.1, true).score);
  assert.equal(g(E, "국내 규모 5.0 이상"), classifyEarthquake(5.2, true).score);
  assert.equal(g(E, "국내 규모 4.0 이상"), classifyEarthquake(4.1, true).score);
  assert.equal(g(E, "국내 규모 3.0 이상"), classifyEarthquake(3.3, true).score);
  assert.equal(g(E, "국내 규모 3.0 미만"), classifyEarthquake(2.2, true).score);
  assert.equal(g(E, "국외 규모 7.0 이상"), classifyEarthquake(7.4, false).score);
  assert.equal(g(E, "국외 규모 7.0 미만"), classifyEarthquake(6.8, false).score);
  const R = "도로 돌발상황";
  assert.equal(g(R, "교통사고 (추돌·화재·전복 등) · 도로 재난 (땅꺼짐·침수·산사태 등)"), classifyExpressway("사고", "2중추돌사고")!.score);
  assert.equal(g(R, "교통사고 (추돌·화재·전복 등) · 도로 재난 (땅꺼짐·침수·산사태 등)"), classifyIncident("교통사고", "화재사고")!.score);
  assert.equal(g(R, "교통사고"), classifyExpressway("사고", "사고 처리중")!.score);
  assert.equal(g(R, "교통사고"), classifyIncident("교통사고", "사고")!.score);
  assert.equal(g(R, "교통사고 (추돌·화재·전복 등) · 도로 재난 (땅꺼짐·침수·산사태 등)"), classifyIncident("재난", "땅꺼짐")!.score);
  assert.equal(g(R, "낙하물·역주행·포트홀(도로 파손)"), classifyExpressway("낙하물", "")!.score);
  assert.equal(g(R, "도로 기상 (강풍·강설·안개 등)"), classifyExpressway("강풍", "")!.score);
  assert.equal(g(R, "도로 기상 (강풍·강설·안개 등)"), classifyIncident("기상", "강설")!.score);
  assert.equal(g(R, "차량 고장 등 그 밖의 돌발"), classifyIncident("기타돌발", "고장")!.score);
  assert.equal(g(R, "공사·홍보 안내, 일상 정체"), null);
  assert.equal(classifyIncident("공사", "작업"), null);
});

test("포트홀 신고는 교통사고가 아니라 포트홀(도로 파손) 4.5점, 시각 없는 국가교통정보센터 자료는 '시각 미상'", () => {
  const msg = "<사고>::[국토교통부 도로안심ㆍ서비스 국민참여단] 포트홀이 발생하였습니다.";
  assert.deepEqual(classifyIncident("교통사고", "사고", msg), { score: 4.5, category: "traffic", kind: "포트홀(도로 파손)" });
  assert.equal(classifyIncident("교통사고", "사고", "1차로 추돌")!.kind, "교통사고");
  assert.equal(classifyExpressway("장애물", "(1차로) 장애물(포트홀)처리중")!.kind, "포트홀(도로 파손)");
  assert.equal(issueTime({ provider: "its_incident", publishedAt: "2026-12-08T00:00:00+09:00" }), "시각 미상");
  assert.equal(issueTime({ provider: "its_incident", publishedAt: "2026-12-08T13:05:00+09:00" }), "13:05");
  assert.equal(issueTime({ provider: "kma_warning", publishedAt: "2026-12-08T00:00:00+09:00" }), "00:00");
});

test("재난문자 묶음: 수습·해제처럼 나아지는 문자는 +0.2점 가산 안 함", () => {
  const sms = (id: string, at: string, text: string, region = "경상남도 창원시 의창구", kind = "교통사고"): RawEventRow => ({
    id,
    provider: "safetydata_sms",
    external_id: id,
    title: "",
    content: text,
    published_at: at,
    location_name: region,
    raw_payload: { SN: id, MSG_CN: text, RCPTN_RGN_NM: region, EMRG_STEP_NM: "안전안내", DST_SE_NM: kind },
  });
  const one = (rows: RawEventRow[]) => buildBriefing("2026-12-08", rows, NOW).issues.find((i) => i.messages.length === rows.length)!;
  const first = sms("a", "2026-12-08T09:13:00Z", "25번 국도 정병터널 교통사고로 전면통제중입니다. 차량은 우회바랍니다.");
  assert.equal(one([first, sms("b", "2026-12-08T09:47:00Z", "정병터널 교통사고 수습으로 2개 차로 차량운행중입니다.")]).score, 5.5);
  assert.equal(one([first, sms("c", "2026-12-08T09:30:00Z", "정병터널 교통사고로 정체가 이어지고 있습니다. 우회바랍니다.")]).score, 5.7);
  // 지진 문자 묶음: 규모가 적힌 문자로 매기고, 뒤의 "피해 없을 것" 안내가 고정 7.0 으로 끌어올리지 않음
  const quake = (id: string, at: string, text: string) => sms(id, at, text, "제주특별자치도 서귀포시", "지진");
  assert.equal(
    one([
      quake("q1", "2026-12-08T02:14:00Z", "금일 11시 03분 서귀포시 남남서쪽 40km 해역 규모 2.2 지진 발생. 추가 지진에 유의 바랍니다."),
      quake("q2", "2026-12-08T02:24:00Z", "오늘 지진은 먼 바다에서 발생하여 피해는 없을 것으로 예상되나 추가 지진 발생에 유의하여 주시기 바랍니다."),
    ]).score,
    4.5,
  );
  // 2026-12-10 5호선 광나루역: 발생은 '기타'(→교통 장애), 조치 완료는 '교통사고'로 와도 한 사건으로 묶고 끝난 것으로 3.0
  const seoul = (id: string, at: string, kind: string, text: string) => sms(id, at, text, "서울특별시", kind);
  const smoke = seoul("g1", "2026-12-09T23:45:00Z", "기타", "현재 5호선 광나루역 선로 연기 발생으로 군자역~강동역 구간 양방향 열차 운행이 중단되었습니다.");
  const done = seoul("g2", "2026-12-10T00:10:00Z", "교통사고", "오늘 08:03경 발생한 5호선 광나루역 하선(강동 방면) 선로 연기 발생은 현재 조치 완료되어 5호선 전 구간 열차 정상 운행합니다.");
  const g = one([smoke, done]);
  assert.ok(g, "발생·조치 완료 문자가 한 묶음이어야 함");
  assert.equal(g.resolved, true);
  assert.equal(g.score, 3.0);
  // 장소가 다른 해제 문자는 붙이지 않음
  const other = seoul("g3", "2026-12-10T00:20:00Z", "교통사고", "올림픽대로 잠실대교 부근 사고 처리 완료되어 정상 소통 중입니다.");
  assert.equal(buildBriefing("2026-12-10", [smoke, other], NOW).issues.find((i) => i.id === "sms-g1")!.resolved, false);
});

test("기상특보: 통보문 하나의 서로 다른 특보·동작 줄은 따로 나눔 (2026-12-10 전남광주)", () => {
  const row: RawEventRow = {
    id: "w1",
    provider: "kma_warning",
    external_id: "108-202612100900-99",
    title: "",
    content: "",
    published_at: "2026-12-10T00:00:00Z",
    location_name: null,
    raw_payload: {
      t1: "강풍주의보·풍랑주의보 해제·풍랑주의보 발표",
      t2: "(1) 강풍주의보 해제 : 전남광주통합시(거문도.초도)\n(2) 풍랑주의보 발표 : 서해중부북쪽바깥먼바다\n(3) 풍랑주의보 해제 : 남해동부앞바다(부산앞바다, 거제시동부앞바다)",
      t3: "(1) 강풍주의보 해제 : 2026년 12월 10일 09시 00분\n(2) 풍랑주의보 발표 : 2026년 12월 10일 11시 00분\n(3) 풍랑주의보 해제 : 2026년 12월 10일 11시 00분",
    },
  };
  const ws = buildBriefing("2026-12-10", [row], NOW).issues.filter((i) => i.provider === "kma_warning");
  assert.equal(ws.length, 3);
  const by = (t: string) => ws.find((i) => i.title === t)!;
  assert.equal(by("강풍주의보 해제").resolved, true);
  assert.equal(by("강풍주의보 해제").score, 3.0);
  assert.equal(by("풍랑주의보 발표").resolved, false);
  assert.equal(by("풍랑주의보 발표").score, 5.5);
  assert.ok(!/전남/.test(by("풍랑주의보 발표").regionLabel), "바다 발표에 전남광주 이름표가 붙으면 안 됨");
  assert.equal(by("풍랑주의보 해제").resolved, true);
  // 같은 특보·동작 줄 여러 개는 한 카드
  const one = { ...row, id: "w2", external_id: "x", raw_payload: { t1: "풍랑주의보 해제", t2: "(1) 풍랑주의보 해제 : 제주도앞바다\n(2) 풍랑주의보 해제 : 남해서부동쪽먼바다", t3: "" } };
  assert.equal(buildBriefing("2026-12-10", [one], NOW).issues.filter((i) => i.provider === "kma_warning").length, 1);
  // 바다 특보도 핀이 생기고, 이름표는 "첫 구역 외 n곳"
  const seaOne = buildBriefing("2026-12-10", [one], NOW).issues.find((i) => i.provider === "kma_warning")!;
  assert.ok(seaOne.location, "바다 특보 핀");
  assert.equal(seaOne.regionLabel, "제주도앞바다 외 1곳");
  // 멀리 떨어진 두 지역(강원 화천·인제 + 경북 봉화) → 가까운 것끼리 카드 2장, 둘 다 핀
  const snow = { ...row, id: "w3", external_id: "s", raw_payload: { t1: "대설주의보 발표", t2: "(1) 대설주의보 발표 : 강원도(화천, 인제평지), 경상북도(봉화산지)", t3: "" } };
  const snows = buildBriefing("2026-12-10", [snow], NOW).issues.filter((i) => i.provider === "kma_warning");
  assert.deepEqual(snows.map((i) => i.regionLabel).sort(), ["강원", "경북"]);
  assert.ok(snows.every((i) => i.location), "나눈 카드 모두 핀");
});

test("홍수예보: 관측소별 묶음, 최근 발표로 단계, 홍수 분류", () => {
  assert.equal(dmsToDeg("36-14-51 "), 36.2475);
  assert.equal(dmsToDeg(""), null);
  const row = (id: string, kind: string, at: string, sttnm = "3012680"): RawEventRow => ({
    id,
    provider: "hrfco_flood",
    external_id: id,
    title: "",
    content: null,
    published_at: at,
    location_name: "부여군(석동교)",
    latitude: 36.2475,
    longitude: 126.884,
    raw_payload: { kind, no: "홍수예보 제 2025-30 호", obsnm: "부여군(석동교)", rvrnm: "금천", sttnm, sttcurhgt: "5.62", sttcurdt: "202611301520", fctdt: "202611301630", wrnaranm: "부여군", ancnm: "환경부 금강홍수통제소장", stationAddr: "충청남도 부여군" },
  });
  const b = buildBriefing(
    "2026-11-30",
    [row("a", "홍수주의보 발령", "2026-11-30T06:30:00Z"), row("b", "홍수경보 변경발령", "2026-11-30T08:00:00Z"), row("c", "홍수주의보 해제", "2026-11-30T07:00:00Z", "999")],
    NOW,
  );
  const warn = b.issues.find((i) => i.messages.length === 2)!;
  assert.deepEqual([warn.category, warn.level, warn.score, warn.kind], ["flood", "경보", 8.5, "홍수경보"]);
  assert.equal(warn.title, "금천 부여군(석동교) 홍수경보 변경발령");
  assert.ok(warn.messages[0].text.includes("[현재 수위] 5.62m"));
  const off = b.issues.find((i) => i.messages.length === 1)!;
  assert.deepEqual([off.resolved, off.score], [true, 3.0]);
  assert.ok(b.headline.includes("홍수예보 1건"), "해제는 건수에서 뺌");
  assert.deepEqual([markOf(warn).icon, markOf(warn).color], [FLOOD_MARK.icon, FLOOD_MARK.color]);
  assert.notEqual(FLOOD_MARK.color, WEATHER_MARK.color, "홍수는 기상과 다른 색");
  const F = "홍수예보";
  const g = (label: string) => SCORE_GUIDE.find((s) => s.title === F)!.rows.find((r) => r.label === label)!.score;
  assert.equal(g("홍수경보 (발령·변경)"), classifyFlood("홍수경보 발령").score);
  assert.equal(g("홍수주의보 (발령·변경)"), classifyFlood("홍수주의보 변경발령").score);
  assert.equal(g("해제"), classifyFlood("홍수경보 해제").score);
});

test("미세먼지 경보: 권역 위치, 해제 여부, 재난·사고 분류", () => {
  assert.equal(parseDustTime("2026-02-22", "24:00"), "2026-02-22T15:00:00.000Z", "24:00 은 다음 날 0시");
  const seoul = locateRegion("서울")!;
  assert.deepEqual(locateDustArea("서울", "서울권역"), { point: seoul, approx: false });
  const gimhae = locateDustArea("경남", "김해·양산권역")!;
  assert.deepEqual([gimhae.point, gimhae.approx], [locateRegion("경남 김해시"), false]);
  const north = locateDustArea("경기", "북부권역")!;
  assert.ok(north.approx && north.point.lat > locateRegion("경기")!.lat, "북부권은 위쪽(대략)");
  const yd = locateDustArea("강원", "영동북부권역")!;
  assert.ok(yd.point.lng > locateRegion("강원")!.lng && yd.point.lat > locateRegion("강원")!.lat, "영동북부 = 동·북");
  assert.ok(Math.abs(locateDustArea("광주", "광주권역")!.point.lat - 35.16) < 0.01);

  const row = (id: string, issueGbn: string, clearDate: string, clearTime: string): RawEventRow => ({
    id,
    provider: "airkorea_dust",
    external_id: id,
    title: "",
    content: null,
    published_at: "2026-11-30T05:00:00Z",
    location_name: "경기 북부권역",
    latitude: 37.84,
    longitude: 127.18,
    raw_payload: { districtName: "경기", moveName: "북부권역", itemCode: "PM25", issueGbn, issueDate: "2026-11-30", issueTime: "14:00", issueVal: "78", clearDate, clearTime, clearVal: "30", approxLocation: true },
  });
  const b = buildBriefing("2026-11-30", [row("a", "주의보", "", ""), row("b", "경보", "2026-11-30", "10:00")], NOW);
  const on = b.issues.find((i) => i.id === "dust-a")!;
  assert.deepEqual([on.category, on.level, on.score, on.resolved, on.title], ["disaster", "주의보", 5.0, false, "경기 북부권역 초미세먼지 주의보"]);
  assert.ok(on.regionLabel.includes("대략 위치"));
  const off = b.issues.find((i) => i.id === "dust-b")!;
  assert.deepEqual([off.resolved, off.score], [true, 3.0]);
  assert.ok(b.headline.includes("미세먼지 경보·주의보 1건"));
  assert.equal(markOf(on).icon, CATEGORIES.disaster.icon, "경보 발령은 재난·사고 모양");
  const g = (label: string) => SCORE_GUIDE.find((s) => s.title === "미세먼지")!.rows.find((r) => r.label.startsWith(label))!.score;
  assert.equal(g("미세먼지·초미세먼지 경보 발령"), classifyDust("경보", false).score);
  assert.equal(g("미세먼지·초미세먼지 주의보 발령"), classifyDust("주의보", false).score);
  assert.equal(g("해제된 발령"), classifyDust("경보", true).score);
});

test("실시간 대기질: 시·군·구로 묶고 가장 나쁜 측정소로, 2시간 지나면 나아짐", () => {
  assert.equal(stationArea("전북특별자치도 정읍시 영파동 232-1"), "전북 정읍시");
  assert.equal(stationArea("경기 수원시 팔달구 신풍로 23번길 68"), "경기 수원시");
  assert.equal(airGrade("PM25", 51), 3);
  assert.equal(airGrade("PM10", 151), 4);
  const row = (id: string, at: string, g10: number, g25: number, lat: number): RawEventRow => ({
    id,
    provider: "airkorea_air",
    external_id: id,
    title: "",
    content: null,
    published_at: at,
    location_name: "경기 수원시",
    latitude: lat,
    longitude: 127.0,
    raw_payload: { stationName: id, area: "경기 수원시", dataTime: "2026-11-30 11:00", pm10Value: "90", pm25Value: "40", g10, g25 },
  });
  const b = buildBriefing(
    "2026-11-30",
    [row("신풍동", "2026-11-30T02:00:00Z", 3, 2, 37.2), row("인계동", "2026-11-30T02:00:00Z", 2, 4, 37.3), row("old", "2026-11-29T20:00:00Z", 2, 3, 37.25)],
    NOW,
  );
  const i = b.issues.find((x) => x.provider === "airkorea_air")!;
  assert.deepEqual([i.category, i.level, i.score, i.resolved], ["dust", "매우나쁨", 4.5, false]);
  assert.equal(i.title, "경기 수원시 초미세먼지 매우나쁨 (측정소 3곳)");
  assert.equal(i.location!.lat, 37.25, "측정소 평균 위치");
  assert.ok(b.headline.includes("대기질 나쁨 1개 지역"));
  assert.equal(markOf(i).icon, DUST_MARK.icon, "실시간 대기질은 미세먼지 모양");
  const stale = buildBriefing("2026-11-30", [row("old", "2026-11-29T20:00:00Z", 3, 2, 37.25)], NOW).issues[0];
  assert.deepEqual([stale.resolved, stale.score], [true, 3.0]);
  const g = (label: string) => SCORE_GUIDE.find((s) => s.title === "미세먼지")!.rows.find((r) => r.label.startsWith(label))!.score;
  assert.equal(g("실시간 매우나쁨"), classifyAir(4, true).score);
  assert.equal(g("실시간 나쁨"), classifyAir(3, true).score);
  assert.equal(g("해제된 발령 · 지금은 나아진 지역"), classifyAir(4, false).score);
});

test("마인드맵 연결(추가 규칙): 강풍→산불, 안개→교통사고, 화재→대기질, 주의보→대기질", () => {
  const mk = (o: Partial<Issue> & Pick<Issue, "id" | "category" | "kind" | "provider">, lat: number, lng: number): Issue => ({
    date: "2026-12-01", preventive: false, test: false, resolved: false, messages: [], title: o.id, score: 5, level: "주의보",
    regionLabel: "", location: { name: "", lat, lng }, publishedAt: "2026-12-01T10:00:00+09:00", ...o,
  });
  const wind = mk({ id: "wind", category: "weather", kind: "강풍 특보", provider: "kma_warning", level: "경보" }, 37.82, 128.63);
  const fire = mk({ id: "fire", category: "disaster", kind: "산불", provider: "safetydata_sms", resolved: true }, 37.71, 128.83);
  const promo = mk({ id: "promo", category: "disaster", kind: "산불", provider: "safetydata_sms", preventive: true }, 37.72, 128.8);
  const fog = mk({ id: "fog", category: "weather", kind: "안개", provider: "safetydata_sms" }, 36.2, 127.1);
  const crash = mk({ id: "crash", category: "traffic", kind: "교통사고", provider: "its_incident" }, 36.25, 127.15);
  const fire2 = mk({ id: "fire2", category: "disaster", kind: "화재", provider: "safetydata_sms" }, 35.28, 126.51);
  const air = mk({ id: "air", category: "dust", kind: "대기질 나쁨", provider: "airkorea_air" }, 35.3, 126.5);
  const pairs = buildRelations([wind, fire, promo, fog, crash, fire2, air]).map((r) => `${r.from}>${r.to}`);
  assert.ok(pairs.includes("wind>fire"), "강풍 → 산불 (진화 완료여도)");
  assert.ok(!pairs.some((p) => p.endsWith(">promo")), "산불 예방 홍보는 안 엮음");
  assert.ok(pairs.includes("fog>crash"), "안개 → 근처 교통사고");
  assert.ok(pairs.includes("fire2>air"), "화재 → 근처 대기질");
});

test("지역 고르기: 경계 안 이슈만, 위치 없는 이슈는 지역 이름으로", () => {
  const box: RegionFeature = {
    type: "Feature",
    properties: { code: "51150", name: "강원 강릉시", sido: "강원" },
    // 바깥 사각형 + 안쪽 구멍 (짝수·홀수 규칙)
    geometry: { type: "MultiPolygon", coordinates: [[[[128.6, 37.5], [129.1, 37.5], [129.1, 38.0], [128.6, 38.0], [128.6, 37.5]]], [[[128.8, 37.7], [128.9, 37.7], [128.9, 37.8], [128.8, 37.8], [128.8, 37.7]]]] },
  };
  const r = toSelected(box, "sgg");
  assert.equal(pointInRegion(37.6, 128.7, r), true);
  assert.equal(pointInRegion(37.75, 128.85, r), false, "구멍 안은 밖");
  assert.equal(pointInRegion(36.0, 127.0, r), false);
  const issue = (o: Partial<Issue>) => ({ regionLabel: "", location: null, ...o }) as Issue;
  assert.equal(issueInRegion(issue({ location: { name: "", lat: 37.6, lng: 128.7 } }), r), true);
  assert.equal(issueInRegion(issue({ regionLabel: "강원 강릉시 · 동해시" }), r), true, "위치 없어도 지역 이름이 있으면");
  assert.equal(issueInRegion(issue({ regionLabel: "강원" }), r), false);
  const sido = toSelected({ ...box, properties: { code: "51", name: "강원", sido: "강원" } }, "sido");
  assert.equal(issueInRegion(issue({ regionLabel: "강원·경북·울릉도.독도" }), sido), true);
});

test("기상 분류·표시 모양: 기상은 구름, 지진은 지진파, 나머지는 분류 아이콘", () => {
  const m = (provider: Issue["provider"], kind: string, category: Issue["category"] = "disaster") => markOf({ provider, kind, category });
  assert.equal(m("kma_warning", "강풍·풍랑 특보", "weather").icon, WEATHER_MARK.icon);
  for (const k of ["강풍", "대설", "호우", "안개", "한파"]) {
    const cls = classifySms({ step: "안전안내", kind: k, text: `${k} 주의 바랍니다` });
    assert.equal(cls.category, "weather", `${k} 문자는 기상 분류`);
    assert.equal(m("safetydata_sms", k, cls.category).color, WEATHER_MARK.color);
  }
  assert.equal(classifySms({ step: "안전안내", kind: "화재", text: "공장 화재 발생" }).category, "disaster", "화재는 재난·사고 그대로");
  assert.equal(classifySms({ step: "안전안내", kind: "기타", text: "실종자를 찾습니다" }).category, "disaster", "실종은 재난·사고 그대로");
  assert.equal(m("kma_earthquake", "지진"), QUAKE_MARK);
  assert.equal(m("safetydata_sms", "지진"), QUAKE_MARK);
  assert.equal(m("safetydata_sms", "산불").icon, CATEGORIES.disaster.icon);
  assert.equal(m("safetydata_sms", "실종자 수색").icon, CATEGORIES.disaster.icon);
  const road = m("its_incident", classifyIncident("기상", "강설")!.kind, "traffic");
  assert.deepEqual([road.icon, road.color], [WEATHER_MARK.icon, CATEGORIES.traffic.color]);
  assert.equal(m("ex_incident", classifyExpressway("안개", "")!.kind, "traffic").icon, WEATHER_MARK.icon);
  assert.equal(m("ex_incident", classifyExpressway("사고", "추돌")!.kind, "traffic").icon, CATEGORIES.traffic.icon);
  assert.equal(m("its_incident", classifyIncident("재난", "땅꺼짐")!.kind, "disaster").icon, CATEGORIES.disaster.icon);
});

test("해제 문자: 중간에 말이 끼어도 해제, 몇 시간 뒤 와도 앞선 사건에 붙음 (2026-12-02 싱크홀)", () => {
  const c = (text: string) => classifySms({ step: "안전안내", kind: "기타", text }).resolved;
  assert.equal(c("싱크홀 복구 작업으로 통제 중이던 중봉대로 일원의 도로 통제가 18:00부로 전면해제되어 정상 통행이 가능함"), true);
  assert.equal(c("도로 통제가 해제될 때까지 우회하시기 바랍니다"), false);
  assert.equal(c("통제 해제 시 다시 안내드리겠습니다"), false);
  // 2026-12-02 증평 암모니아 누출 종료 문자
  assert.equal(c("금일 도안면 노암리 암모니아 누출관련 긴급조치 완료되어 안심하고 외부활동 가능함을 알려드립니다"), true);
  assert.equal(c("방제 작업 완료 시까지 접근을 금지합니다"), false);
  const sms = (id: string, at: string, text: string): RawEventRow => ({
    id,
    provider: "safetydata_sms",
    external_id: id,
    title: "",
    content: null,
    published_at: at,
    location_name: null,
    raw_payload: { MSG_CN: text, RCPTN_RGN_NM: "인천광역시 서해구", EMRG_STEP_NM: "안전안내", DST_SE_NM: "기타" },
  });
  const b = buildBriefing(
    "2026-12-02",
    [
      sms("s1", "2026-12-01T22:08:49Z", "중봉대로 일원 싱크홀 발생으로 3,4차선 통제중, 안전운전에 유의하시기 바랍니다"),
      sms("s2", "2026-12-02T09:02:13Z", "싱크홀 복구 작업으로 통제 중이던 중봉대로 일원의 도로 통제가 18:00부로 전면해제되어 정상 통행이 가능함"),
    ],
    NOW,
  );
  assert.equal(b.issues.length, 1, "한 사건으로 묶임");
  assert.equal(b.issues[0].resolved, true, "마지막 문자가 해제 → 종료");
});

test("산불 예방 문자: '발생 증가 추세'는 실제 산불이 아님 (2026-12-02 세종)", () => {
  const c = (text: string) => classifySms({ step: "안전안내", kind: "산불", text });
  const prev = c(
    "세종지역 최근 산불 발생 증가 추세 ▲생활쓰레기 및 영농부산물 소각 금지 ▲산림지역 내 화기사용 금지 ▲차량 운전자 담배꽁초 무단투기 금지 등 산불 예방 수칙을 반드시 준수하여 주시기 바랍니다.[세종시청]",
  );
  assert.equal(prev.preventive, true, "예방 안내");
  assert.equal(c("금일 14:20 OO면 OO리 야산에 산불 발생, 인근 주민은 안전한 곳으로 대피 바랍니다").preventive, false, "실제 산불은 그대로");
});

test("고속도로: 같은 사고 반복 문자는 하나로, 목록에서 사라진 사고는 종료", () => {
  const ex = (id: string, at: string, seen: string, type = "터널내보행자", lng = 126.9062): RawEventRow => ({
    id,
    provider: "ex_incident",
    external_id: id,
    title: "",
    content: null,
    published_at: at,
    location_name: null,
    latitude: 35.1839,
    longitude: lng,
    last_seen_at: seen,
    raw_payload: { accType: type, roadNM: "호남선", startEndTypeCode: "천안방향", accProcessNM: "진행", smsText: "(갓길)보행자 처리중" },
  });
  const feedAt = { ex_incident: "2026-12-02T11:47:00Z" };
  const b = buildBriefing(
    "2026-12-02",
    [
      ex("a", "2026-12-02T10:29:16Z", "2026-12-02T11:47:00Z"),
      ex("b", "2026-12-02T10:30:14Z", "2026-12-02T11:47:00Z", "터널내보행자", 126.9007),
      ex("c", "2026-12-02T10:32:45Z", "2026-12-02T11:47:00Z"),
      ex("d", "2026-12-02T04:51:00Z", "2026-12-02T05:00:35Z", "고장"),
    ],
    NOW,
    feedAt,
  );
  const walk = b.issues.filter((i) => i.level === "터널내보행자");
  assert.equal(walk.length, 1, "3건 → 1건");
  assert.equal(walk[0].messages.length, 3);
  assert.equal(walk[0].resolved, false, "아직 목록에 있음 → 진행");
  const old = b.issues.find((i) => i.level === "고장")!;
  assert.equal(old.resolved, true, "오래전에 목록에서 사라짐 → 종료");
  assert.match(old.messages[0].text, /\[상태\] 종료/);
  const noFeed = buildBriefing("2026-12-02", [ex("d", "2026-12-02T04:51:00Z", "2026-12-02T05:00:35Z", "고장")], NOW);
  assert.equal(noFeed.issues[0].resolved, false, "수집 시각을 모르면 판단하지 않음");
});

test("대표 마커 압축: 가까우면 대표 1개 + 묶음, 긴급이 반드시 대표, 종료보다 진행 중, 대표끼리는 반경 밖", () => {
  const mk = (id: string, x: number, score: number, resolved = false): Issue => ({
    id,
    date: "2026-12-02",
    title: id,
    category: "disaster",
    score,
    provider: "safetydata_sms",
    level: "안전안내",
    kind: "화재",
    preventive: false,
    test: false,
    resolved,
    regionLabel: "",
    location: { name: "", lat: 37, lng: x },
    publishedAt: "2026-12-02T10:00:00+09:00",
    messages: [],
  });
  const px = (i: Issue) => ({ x: i.location!.lng * 10, y: 0 });
  const spots = buildSpots([mk("a", 0, 5), mk("hot", 1, 9), mk("b", 2, 6, true), mk("c", 3, 4), mk("far", 100, 3)], px, 40);
  assert.equal(spots.length, 2);
  const near = spots.find((s) => s.members.length > 1)!;
  assert.equal(near.rep.id, "hot", "긴급이 대표");
  assert.deepEqual(near.members.map((m) => m.id), ["hot", "b", "a", "c"], "목록은 점수순");
  const calm = buildSpots([mk("done", 0, 6.7, true), mk("live", 1, 5.5)], px, 40);
  assert.equal(calm[0].rep.id, "live", "종료된 이슈보다 진행 중이 대표");
  const many = buildSpots(Array.from({ length: 50 }, (_, k) => mk(String(k), k * 0.7, 3 + (k % 5))), px, 40);
  for (const a of many) for (const b of many) if (a !== b) assert.ok(Math.abs(px(a.rep).x - px(b.rep).x) >= 40, "대표끼리 겹치지 않음");
});

test("지역 색칠 집계: 경계 안 이슈 수·최고·평균, 종료는 수에만, 단계(긴급 8.5+/주의 7+/일반/없음)", () => {
  assert.deepEqual([tierOf(9, 1), tierOf(8.4, 2), tierOf(7, 1), tierOf(6.9, 3), tierOf(0, 0)], ["hot", "warn", "warn", "calm", "none"]);
  const sq = (code: string, x0: number): RegionFeature => ({
    type: "Feature",
    properties: { code, name: code, sido: code },
    geometry: { type: "MultiPolygon", coordinates: [[[[x0, 0], [x0 + 1, 0], [x0 + 1, 1], [x0, 1], [x0, 0]]]] },
  });
  const at = (id: string, lng: number, score: number, resolved = false): Issue => ({
    id,
    date: "2026-12-02",
    title: id,
    category: "disaster",
    score,
    provider: "safetydata_sms",
    level: "안전안내",
    kind: "화재",
    preventive: false,
    test: false,
    resolved,
    regionLabel: "",
    location: { name: "", lat: 0.5, lng },
    publishedAt: "2026-12-02T10:00:00+09:00",
    messages: [],
  });
  const st = regionStats([sq("A", 0), sq("B", 2), sq("C", 4)], "sido", [at("a1", 0.5, 9), at("a2", 0.6, 5), at("a3", 0.7, 9.5, true), at("b1", 2.5, 7.2)]);
  assert.deepEqual(st.get("A"), { count: 3, active: 2, max: 9, avg: 7, tier: "hot" });
  assert.equal(st.get("B")!.tier, "warn");
  assert.deepEqual(st.get("C"), { count: 0, active: 0, max: 0, avg: 0, tier: "none" });
});

test("주요 이슈 이름표: 진행 중 4.5점 이상 상위 n개, 짧은 글자, 서로·점과 안 겹치고 화면 안", () => {
  const mk = (id: string, score: number, o: Partial<Issue> = {}): Issue => ({
    id,
    date: "2026-12-02",
    title: id,
    category: "disaster",
    score,
    provider: "safetydata_sms",
    level: "안전안내",
    kind: "싱크홀",
    preventive: false,
    test: false,
    resolved: false,
    regionLabel: "인천 서해구",
    location: { name: "", lat: 37, lng: 126 },
    publishedAt: "2026-12-02T10:00:00+09:00",
    messages: [],
    ...o,
  });
  const picked = pickCallouts([mk("a", 9), mk("b", 3.5), mk("c", 7, { resolved: true }), mk("d", 6, { preventive: true }), mk("e", 5), mk("f", 6, { location: null })], 6);
  assert.deepEqual(picked.map((i) => i.id), ["a", "e"]);
  assert.equal(calloutText(mk("x", 5)), "인천 서해구 · 싱크홀");
  assert.equal(calloutText(mk("y", 5, { regionLabel: "시군도 경동로", kind: "교통사고" })), "경동로 · 교통사고");
  assert.equal(calloutText(mk("z", 5, { regionLabel: "고속도로 영동선 (인천방향)", kind: "교통사고" })), "고속도로 영동선 · 교통사고");
  const warn = (region: string) => mk("w", 5.5, { provider: "kma_warning", regionLabel: "경북", kind: "강풍 특보", messages: [{ id: "m", sentAt: "2026-12-08T17:00:00+09:00", level: "기상특보", region, text: "" }] });
  assert.equal(calloutText(warn("(1) 강풍주의보 발표 : 경상북도(포항, 울진평지, 경주동부)")), "경북 포항 등 · 강풍 특보");
  assert.equal(calloutText(warn("(1) 강풍주의보 발표 : 경상북도(영덕)")), "경북 영덕 · 강풍 특보");
  assert.equal(calloutText(warn("(1) 강풍주의보 발표 : 경상북도(영덕)"), true), "경북 · 강풍 특보");
  // 긴 글자는 자리가 없고 짧은 글자는 들어가면 짧은 글자로 놓는다
  const fit = placeCallouts([{ issue: mk("h", 8.5), x: 100, y: 100, text: "아주 긴 이름표 글자", alt: "짧게" }], {
    width: 200, height: 200, inset: { top: 0, right: 0, bottom: 0, left: 0 }, splitX: 0, width0: (t) => t.length * 15, h: 20,
  });
  assert.equal(fit.length, 1);
  assert.equal(fit[0].text, "짧게");
  // 수도권처럼 한곳에 몰린 점 6개 → 겹치지 않게
  const items = Array.from({ length: 6 }, (_, k) => ({ issue: mk(String(k), 9 - k), x: 300 + k * 4, y: 200 + k * 3, text: "서울 강남구 · 교통사고" }));
  const placed = placeCallouts(items, { width: 800, height: 600, inset: { top: 10, right: 10, bottom: 10, left: 10 }, splitX: 400, width0: () => 150, h: 26 });
  assert.ok(placed.length >= 5, `몰려도 대부분 자리 잡음 (${placed.length})`);
  for (const a of placed) {
    const ax = a.x + a.dx;
    const ay = a.y + a.dy;
    assert.ok(ax >= 10 && ay >= 10 && ax + a.w <= 790 && ay + a.h <= 590, "화면 안");
    for (const b of placed)
      if (a !== b) assert.ok(ax + a.w <= b.x + b.dx || b.x + b.dx + b.w <= ax || ay + a.h <= b.y + b.dy || b.y + b.dy + b.h <= ay, "이름표끼리 안 겹침");
  }
});

console.log(`\n화면 변환 ${passed}개 통과${process.exitCode ? " (실패 있음)" : ""}`);
