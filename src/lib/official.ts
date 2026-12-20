// Supabase raw_events (공식 데이터 원본) → 화면용 Issue 변환. AI 없이 규칙으로 분류·채점·묶음 처리한다.
// 원문(MSG_CN, 기상특보 t2~t4)은 바꾸지 않고 messages[].text 에 그대로 담는다.

import { clusterTagged, locateRegion, locateWarningAreas, representativePoint, shortRegion, splitTopLevel, type Point } from "./regions";
import { WEATHER_KINDS } from "./categories";
import { parseDustTime } from "./collectors/dust";
import type { Category, DailyBriefing, Issue, IssueLocation, IssueRelation, OfficialMessage } from "./types";

export interface RawEventRow {
  id: string;
  provider: string;
  external_id: string;
  title: string;
  content: string | null;
  published_at: string | null;
  location_name: string | null;
  latitude?: number | null;
  longitude?: number | null;
  raw_payload: Record<string, unknown>;
  /** 마지막으로 출처 응답에서 확인된 시각 (DB 시계) */
  last_seen_at?: string | null;
}

// ── 시간 ───────────────────────────────────────────────────
const KST_MS = 9 * 3600_000;

/** UTC ISO → "2026-11-29T17:11:27+09:00" */
export function toKstIso(utcIso: string): string {
  const d = new Date(new Date(utcIso).getTime() + KST_MS);
  return d.toISOString().replace(/\.\d{3}Z$/, "+09:00");
}

/** 아무 시각 → KST 날짜 "YYYY-MM-DD" */
export function kstDate(iso: string | Date): string {
  const t = typeof iso === "string" ? new Date(iso).getTime() : iso.getTime();
  return new Date(t + KST_MS).toISOString().slice(0, 10);
}

/** KST 날짜의 하루 범위 (UTC ISO) */
export function kstDayRange(date: string): { from: string; to: string } {
  const start = new Date(`${date}T00:00:00+09:00`);
  return { from: start.toISOString(), to: new Date(start.getTime() + 86400_000).toISOString() };
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim());

// ── 재난문자 분류 ──────────────────────────────────────────

/** 예방 캠페인이 거의 없는 종류 — 본문에 사건 단어가 없어도 실제 상황 안내로 본다 */
const INCIDENT_KINDS = new Set(["수도", "정전", "교통사고", "붕괴", "환경오염사고", "가축질병", "지진", "민방공", "교통 장애", "북한 관련", "군 훈련"]);

const TEST_RE = /TEST\s*ALERT|시험\s*발송|훈련\s*(상황|메시지|문자)/i;
const RESOLVED_RE =
  /(통제|특보|대피명령|경보)[^.\n]{0,20}?해제(?!\s*(될|시|예정|까지|되는|되면|할|하는|하기))|복구(가|를)?\s*(모두\s*)?(완료(?!\s*(시|될|예정|까지))|되어|되었)|(조치|방제|처리|수습|정리)\s*(가|이)?\s*(모두\s*)?완료(?!\s*(시|될|예정|까지))|외부\s*활동(이|을)?\s*(가능|재개)|정상\s*(운행|공급|운영|개통)|진화\s*(완료|되었)|주불\s*(을|이)?\s*진화|완진|(발견|찾았|귀가)(되었|하였|했|습니다)/;
/** 상황이 나아지는 문자 (완전히 끝난 RESOLVED_RE 보다 넓게) — 묶음 가산에서만 뺀다 */
const IMPROVING_RE =
  /해제|수습(으로|되|하여|완료)|재개|정상\s*(운행|소통|화|공급|운영)|복구|하강|진화|개통|소통\s*(이\s*)?원활|차로\s*(로\s*)?(차량\s*)?(운행|통행)\s*(중|가능)|피해(는|가)?\s*없/;
/**
 * "화재 발생 위험", "발생하지 않도록" 처럼 실제 사건이 아닌 표현은 사건 판정에서 지운다.
 * "최근 산불 발생 증가 추세"처럼 통계·추세를 말하는 예방 문자도 사건이 아님 (2026-12-02 세종 산불 예방 문자 오분류)
 */
const NOT_EVENT_RE = /(발생|화재|산불)\s*(위험|우려|가능성|예방|시)|발생\s*(이\s*)?(증가|급증|늘|잦|빈발|추세|건수|사례)|발생\s*(하지|되지)\s*않도록|발생할\s*수|발생\s*할\s*수|예방/g;
const EVENT_RE =
  /발생|발견|통제|대피|실종|찾습니다|찾고|배회|정전|단수|누출|폭발|출몰|목격|침수|붕괴|사고|장애|중단|지연|폐쇄|진화|싱크홀|땅꺼짐|지진|낙석|고립|추락|전복|침몰|혼잡|밀집|소음|비행|훈련|집회|행진|개최|영공|대피소/;

interface Keyword {
  re: RegExp;
  kind: string;
  category: Category;
}
/** DST_SE_NM 이 "기타" 일 때 본문으로 종류를 추정 (위에서부터 먼저 맞는 것) */
const ETC_KEYWORDS: Keyword[] = [
  { re: /민방공|공습|영공|미사일|경계경보/, kind: "민방공", category: "security" },
  { re: /오물|대남\s*풍선|GPS|전파\s*교란|북한/, kind: "북한 관련", category: "security" },
  { re: /사격|군\s*훈련|비행\s*훈련|군사\s*훈련/, kind: "군 훈련", category: "security" },
  { re: /집회|행진|시위/, kind: "집회·행진", category: "rally" },
  { re: /에어쇼|블랙이글스/, kind: "행사 비행", category: "rally" },
  { re: /마라톤|축제|불꽃|대회|행사/, kind: "행사·교통통제", category: "rally" },
  { re: /실종|찾습니다|배회/, kind: "실종자 수색", category: "disaster" },
  { re: /멧돼지|야생|들개|곰\s/, kind: "야생동물 출몰", category: "disaster" },
  { re: /싱크홀|땅꺼짐|지반\s*침하/, kind: "싱크홀", category: "disaster" },
  { re: /누출/, kind: "누출 사고", category: "disaster" },
  { re: /폭발/, kind: "폭발", category: "disaster" },
  { re: /화재/, kind: "화재", category: "disaster" },
  { re: /정전/, kind: "정전", category: "disaster" },
  { re: /단수|수돗물|적수/, kind: "수도", category: "disaster" },
  { re: /인파|혼잡/, kind: "인파 혼잡", category: "rally" },
  { re: /열차|경전철|지하철|운행/, kind: "교통 장애", category: "traffic" },
  { re: /통제|우회/, kind: "교통통제", category: "traffic" },
];

const KIND_SCORE: [string[], number][] = [
  [["화재", "산불", "붕괴", "환경오염사고", "폭발", "누출 사고", "싱크홀", "민방공"], 6.5],
  [["정전", "수도", "교통사고", "가축질병", "교통 장애"], 5.5],
  [["북한 관련"], 5.5],
  [["실종자 수색", "야생동물 출몰", "집회·행진"], 5.0],
  [["인파 혼잡"], 4.5],
  [["행사·교통통제", "교통통제", "행사 비행"], 4.0],
  [["군 훈련"], 3.5],
];

/**
 * 지진 문자 본문의 규모 ("규모 2.2", "규모2.2", "M3.1"). 없으면 null.
 * 문자에 규모가 있으면 기상청 지진과 같은 규모 기준으로 매긴다 (2026-12-08 사용자 요청:
 * 제주 먼바다 규모 2.2 지진이 문자로는 고정 7.0, 기상청 자료로는 4.5 로 따로 떠 있었음)
 */
function quakeMagnitude(text: string): number | null {
  const m = text.match(/규모\s*(\d+(?:\.\d+)?)|(?<![A-Za-z])M\s*(\d\.\d)/);
  const v = m ? Number(m[1] ?? m[2]) : NaN;
  return Number.isFinite(v) && v > 0 && v < 10 ? v : null;
}

export interface SmsClass {
  level: string;
  kind: string;
  category: Category;
  score: number;
  preventive: boolean;
  test: boolean;
  resolved: boolean;
}

export function classifySms(p: { step: string; kind: string; text: string }): SmsClass {
  const level = p.step || "안전안내";
  const text = p.text;
  let kind = p.kind || "기타";
  let category: Category = kind === "민방공" ? "security" : kind === "교통사고" ? "traffic" : WEATHER_KINDS.has(kind) ? "weather" : "disaster";
  if (kind === "기타") {
    const hit = ETC_KEYWORDS.find((k) => k.re.test(text));
    if (hit) ({ kind, category } = hit);
    else kind = "안전안내";
  }

  const test = TEST_RE.test(text);
  const resolved = !test && RESOLVED_RE.test(text);
  const isEvent = EVENT_RE.test(text.replace(NOT_EVENT_RE, " "));
  const preventive = !test && !resolved && level === "안전안내" && !isEvent && !WEATHER_KINDS.has(kind) && !INCIDENT_KINDS.has(kind);

  let score: number;
  if (test) score = 3.0;
  else if (level === "위급재난") score = 9.5;
  else if (level === "긴급재난") score = 9.0;
  else if (resolved) score = 3.5;
  else if (preventive) score = 2.0;
  // 지진 문자는 기상청 지진과 같은 규모 기준. 규모가 없는 문자(실제로는 "먼 바다라 피해 없을 것" 같은 뒤따르는 안내뿐)는
  // 가장 낮은 국내 단계(3.0 미만)로 본다 (2026-12-08 사용자 요청: 기준표의 '지진 7.0' 줄 삭제)
  else if (kind === "지진") score = classifyEarthquake(quakeMagnitude(text) ?? 0, true).score;
  else if (WEATHER_KINDS.has(kind)) score = 4.5;
  else score = KIND_SCORE.find(([kinds]) => kinds.includes(kind))?.[1] ?? 4.5;

  return { level, kind, category, score, preventive, test, resolved };
}

// ── 기상특보 분류 ──────────────────────────────────────────
/** "강풍주의보·풍랑주의보 해제·풍랑주의보 변경" → [{강풍주의보, 해제}, {풍랑주의보, 해제}, {풍랑주의보, 변경}] */
export function parseWarningTitle(t1: string): { name: string; action: string }[] {
  const out: { name: string; action: string }[] = [];
  let pending: string[] = [];
  for (const seg of t1.split("·").map((s) => s.trim()).filter(Boolean)) {
    const m = seg.match(/^(\S+?)\s+(\S.*)$/);
    if (m) {
      pending.push(m[1]);
      for (const name of pending) out.push({ name, action: m[2] });
      pending = [];
    } else pending.push(seg);
  }
  for (const name of pending) out.push({ name, action: "" });
  return out;
}

export function classifyWarning(t1: string): { level: string; kind: string; score: number; resolved: boolean } {
  const items = parseWarningTitle(t1);
  const active = items.filter((i) => /발표|변경|연장/.test(i.action) && !/해제예고/.test(i.action));
  const warnings = active.filter((i) => /경보$/.test(i.name));
  const advisories = active.filter((i) => /주의보$/.test(i.name));
  const names = [...new Set(items.map((i) => i.name.replace(/(경보|주의보)$/, "")))].join("·");
  const kind = names ? `${names} 특보` : "기상특보";

  if (warnings.some((i) => i.name.startsWith("태풍"))) return { level: "경보", kind, score: 9.0, resolved: false };
  if (warnings.some((i) => !i.name.startsWith("풍랑"))) return { level: "경보", kind, score: 8.5, resolved: false };
  if (warnings.length) return { level: "경보", kind, score: 7.0, resolved: false }; // 풍랑경보 (바다)
  if (advisories.some((i) => i.name.startsWith("태풍"))) return { level: "주의보", kind, score: 6.5, resolved: false };
  if (advisories.length) return { level: "주의보", kind, score: 5.5, resolved: false };
  if (items.some((i) => /해제예고|연장/.test(i.action))) return { level: "해제예고", kind, score: 4.0, resolved: false };
  return { level: "해제", kind, score: 3.0, resolved: true };
}

/** "(1) 강풍주의보 발표 : 강원도(…)\n(2) …" → 각 줄의 값 */
function warningLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:\(\d+\)|o)\s*[^:]*:\s*/, "").trim())
    .filter(Boolean);
}

/** 머리말("강풍경보 변경")이 조건에 맞는 줄의 지역 값만 */
function warningLinesOf(text: string, keep: (head: string) => boolean): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.match(/^\s*(?:\(\d+\)|o)\s*([^:]*):\s*(.*)$/))
    .filter((m): m is RegExpMatchArray => !!m && keep(m[1]) && !!m[2].trim())
    .map((m) => m[2].trim());
}

// ── 변환 ──────────────────────────────────────────────────
interface SmsItem {
  row: RawEventRow;
  sentAt: string; // UTC ISO
  regions: string[];
  text: string;
  cls: SmsClass;
}

/** 같은 시·군·구에서 이 시간 안에 이어진 같은 종류의 문자는 한 이슈로 묶는다 */
export const GROUP_WINDOW_MS = 6 * 3600_000;

function splitRegions(v: string): string[] {
  return v
    .split(",")
    .map((s) => s.trim().replace(/\s+전체$/, ""))
    .filter(Boolean);
}

/** 그룹 키용: "경상북도 경산시 진량읍" → "경상북도 경산시" */
function sggKey(region: string): string {
  return region.split(/\s+/).slice(0, 2).join(" ");
}

function regionsLabel(regions: string[]): string {
  if (regions.length === 0) return "전국";
  const first = shortRegion(regions[0]);
  return regions.length > 1 ? `${first} 외 ${regions.length - 1}곳` : first;
}

function makeLocation(label: string, points: (Point | null)[]): IssueLocation | null {
  const rep = representativePoint(points.filter((p): p is Point => !!p));
  return rep ? { name: label, ...rep } : null;
}

/** 문자 본문의 장소 이름: "5호선", "광나루역", "서해안고속도로", "OO터널", "OOIC" 등 */
const PLACE_RE = /[가-힣A-Za-z0-9]+(?:호선|역|고속도로|터널|대교|교차로|나들목|IC|JC|톨게이트)(?![가-힣])/g;
function placeTokens(text: string): Set<string> {
  return new Set((text.match(PLACE_RE) ?? []).filter((t) => t.length >= 3 && !/(지역|구역|영역|전역)$/.test(t)));
}

/** 해제·조치 완료 문자가 붙을 앞선 사건: 같은 시군구·분류, 아직 안 끝났고, 같은 장소 이름이 들어 있는 가장 최근 묶음 */
function findResolvedTarget(groups: SmsItem[][], it: SmsItem): SmsItem[] | undefined {
  const mine = placeTokens(it.text);
  if (mine.size === 0) return undefined;
  const region = it.regions[0] ? sggKey(it.regions[0]) : "";
  for (let k = groups.length - 1; k >= 0; k--) {
    const g = groups[k];
    const head = g[0];
    if (g.at(-1)!.cls.resolved || head.cls.preventive || head.cls.test) continue;
    if (head.cls.category !== it.cls.category) continue;
    if ((head.regions[0] ? sggKey(head.regions[0]) : "") !== region) continue;
    if (g.some((x) => [...placeTokens(x.text)].some((t) => mine.has(t)))) return g;
  }
  return undefined;
}

/** 문자 속 주소로 찾은 좌표가 있으면 그 자리 (첫 문자 = 처음 알린 장소). lib/store locateSms (2026-12-20) */
function exactSmsLocation(g: SmsItem[], label: string): IssueLocation | null {
  const r = g.find((i) => i.row.latitude != null && i.row.longitude != null)?.row;
  return r ? { name: label, lat: r.latitude!, lng: r.longitude!, exact: true } : null;
}

function smsIssues(rows: RawEventRow[], date: string): Issue[] {
  const items: SmsItem[] = rows
    .filter((r) => r.published_at)
    .map((row) => {
      const p = row.raw_payload;
      const text = str(p.MSG_CN) || row.content || "";
      return {
        row,
        sentAt: row.published_at!,
        regions: splitRegions(str(p.RCPTN_RGN_NM) || row.location_name || ""),
        text,
        cls: classifySms({ step: str(p.EMRG_STEP_NM), kind: str(p.DST_SE_NM), text }),
      };
    })
    .sort((a, b) => a.sentAt.localeCompare(b.sentAt));

  const groups: SmsItem[][] = [];
  const open = new Map<string, SmsItem[]>();
  for (const it of items) {
    const key = [it.regions[0] ? sggKey(it.regions[0]) : "", it.cls.kind, it.cls.category, it.cls.preventive, it.cls.test].join("|");
    // 해제·복구 문자는 종류가 달라도 같은 지역·분류에서 같은 장소(역·노선·IC·터널…)를 말하는 앞선 사건에 붙인다
    // (2026-12-10 5호선 광나루역 연기: 발생 문자는 '기타', 조치 완료 문자는 '교통사고'로 와서 따로 떴음)
    const g = open.get(key) ?? (it.cls.resolved ? findResolvedTarget(groups, it) : undefined);
    // 해제·복구 문자는 몇 시간 뒤에 와도 같은 날 같은 지역·종류의 앞선 사건에 붙인다 (따로 떠서 '진행 중'처럼 보이지 않게)
    if (g && (it.cls.resolved || new Date(it.sentAt).getTime() - new Date(g.at(-1)!.sentAt).getTime() <= GROUP_WINDOW_MS)) g.push(it);
    else {
      const ng = [it];
      groups.push(ng);
      open.set(key, ng);
    }
  }

  return groups.map((g) => {
    const latest = g.at(-1)!;
    const top = g.reduce((a, b) => (b.cls.score > a.cls.score ? b : a));
    const regions = [...new Set(g.flatMap((i) => i.regions))];
    const label = regionsLabel(regions);
    // 수습·해제·복구처럼 상황이 나아지는 문자는 가산하지 않는다 (2026-12-08 사용자 요청:
    // 창원 터널 사고 "수습으로 2개 차로 운행중", 대구 잠수교 "통제 해제" 문자가 오히려 +0.2점을 올렸음)
    const distinct = Math.max(1, new Set(g.filter((i) => !i.cls.resolved && !IMPROVING_RE.test(i.text)).map((i) => i.text)).size);
    // 긴급·위급재난은 이미 최고 단계라 묶음 가산을 하지 않는다 (긴급 9.0 이 위급 9.5 를 넘지 않게)
    const topTier = top.cls.level === "위급재난" || top.cls.level === "긴급재난";
    // 지진 문자 묶음: 규모가 적힌 문자가 하나라도 있으면 그 규모로 매긴다 (뒤따르는 "피해 없을 것" 안내 문자가 고정 7.0 을 끌어올리지 않게)
    const mags = top.cls.kind === "지진" && !topTier ? g.map((i) => quakeMagnitude(i.text)).filter((v): v is number => v !== null) : [];
    const base = mags.length ? classifyEarthquake(Math.max(...mags), true).score : top.cls.score;
    let score = base + (topTier ? 0 : Math.min(0.6, 0.2 * (distinct - 1)));
    if (top.cls.level === "안전안내") score = Math.min(score, 8.4); // 안전안내는 핫이슈(8.5+)로 올리지 않는다
    // 마지막 문자가 해제·조치 완료면 끝난 사건 → 다른 끝난 사건(특보 해제·도로 종료)처럼 3.0 이하 (2026-12-10 사용자 요청)
    if (latest.cls.resolved) score = Math.min(score, 3.0);
    const messages: OfficialMessage[] = g
      .map((i) => ({
        id: i.row.id,
        sentAt: toKstIso(i.sentAt),
        level: i.cls.level,
        region: str(i.row.raw_payload.RCPTN_RGN_NM) || null,
        text: i.text,
      }))
      .reverse();
    return {
      id: `sms-${g[0].row.external_id}`,
      date,
      title: `${label} ${top.cls.test ? "시험 발송" : top.cls.preventive ? `${top.cls.kind === "안전안내" ? "안전" : top.cls.kind} 예방 안내` : top.cls.kind}`,
      category: top.cls.category,
      score: round1(score),
      provider: "safetydata_sms",
      level: top.cls.level,
      kind: top.cls.kind,
      preventive: top.cls.preventive,
      test: top.cls.test,
      resolved: latest.cls.resolved,
      regionLabel: label,
      location: exactSmsLocation(g, label) ?? makeLocation(label, regions.map(locateRegion)),
      publishedAt: toKstIso(latest.sentAt),
      messages,
    } satisfies Issue;
  });
}

/**
 * 통보문 하나에 서로 다른 특보·동작 줄이 섞여 있으면 "특보명 동작"별로 나눈다 (2026-12-10 사용자 요청).
 * 예: "(1) 강풍주의보 해제 : 전남광주통합시(거문도.초도) (2) 풍랑주의보 발표 : 서해중부북쪽바깥먼바다 (3) 풍랑주의보 해제 : 남해동부앞바다…"
 *  → 한 카드로 "전남광주 · 5.5 진행 중"처럼 보였음. 나누면 전남광주 강풍 해제(끝남) / 서해 먼바다 풍랑 발표(진행) / 남해 풍랑 해제(끝남).
 * 나눌 수 없는 모양(머리말 없는 줄)이면 원래 그대로 하나.
 */
export function splitWarning(t1: string, t2: string, t3: string): { t1: string; t2: string; t3: string }[] {
  const LINE = /^\s*(?:\(\d+\)|o)\s*([^:]*?)\s*:\s*(.*)$/;
  const lines = t2.split(/\r?\n/).filter((l) => l.trim());
  const parsed = lines.map((l) => l.match(LINE));
  if (parsed.length < 2 || parsed.some((m) => !m || !/(주의보|경보)\s*\S/.test(m[1]))) return [{ t1, t2, t3 }];
  const heads = [...new Set(parsed.map((m) => m![1].replace(/\s+/g, " ")))];
  if (heads.length < 2) return [{ t1, t2, t3 }];
  const timeLines = t3.split(/\r?\n/).map((l) => l.match(LINE)).filter((m): m is RegExpMatchArray => !!m);
  return heads.map((head) => {
    const areas = parsed.filter((m) => m![1].replace(/\s+/g, " ") === head).map((m) => m![2].trim());
    const times = [...new Set(timeLines.filter((m) => m[1].replace(/\s+/g, " ") === head).map((m) => m[2].trim()))];
    return {
      t1: head,
      t2: areas.map((a, k) => `(${k + 1}) ${head} : ${a}`).join("\n"),
      t3: times.map((t, k) => `(${k + 1}) ${head} : ${t}`).join("\n"),
    };
  });
}

function warningIssues(rows: RawEventRow[], date: string): Issue[] {
  return rows
    .filter((r) => r.published_at)
    .flatMap((row) => {
      const p = row.raw_payload;
      const parts = splitWarning(str(p.t1) || row.title, str(p.t2), str(p.t3));
      return parts.map((part, k) => ({ row, part, id: parts.length > 1 ? `kma-${row.external_id}-${k + 1}` : `kma-${row.external_id}` }));
    })
    .flatMap(({ row, part, id }) => {
      const p = row.raw_payload;
      const { t1, t2, t3 } = part;
      const t4 = str(p.t4);
      const cls = classifyWarning(t1);
      const areaLines = warningLines(t2);
      const located = locateWarningAreas(areaLines.join(", "));
      // 바다 구역 여러 곳이면 "서해중부북쪽바깥먼바다 외 1곳", 육지는 "강원·경북"
      const nameLabel = (names: string[], sea: boolean) => (sea && names.length > 1 ? `${names[0]} 외 ${names.length - 1}곳` : names.join("·"));
      // 핀 자리: 한 점으로 찍을 수 있으면 하나.
      // 경보·주의보가 멀리 떨어진 곳에 함께 나오면(예: 흑산도 강풍경보 + 제주 강풍주의보) 가장 센 줄(경보 발표·변경·연장)의 지역에 (2026-12-05).
      // 그래도 안 되면 가까운 지역끼리 묶어 카드를 나눔 (2026-12-10: 강원(화천·인제)+경북(봉화) 대설주의보가 핀 없이 목록에만 있었음).
      let spots: { names: string[]; points: Point[] }[] = [];
      if (representativePoint(located.points)) spots = [{ names: located.names, points: located.points }];
      else {
        const strong = warningLinesOf(t2, (head) => /경보\s*(발표|변경|연장)/.test(head) && !/풍랑|해제/.test(head));
        const s = strong.length ? locateWarningAreas(strong.join(", ")) : null;
        if (s && representativePoint(s.points)) spots = [{ names: s.names, points: s.points }];
        else spots = clusterTagged(located.tagged);
      }
      const allSea = areaLines.length > 0 && areaLines.every((l) => splitTopLevel(l).every((a) => /바다|해상/.test(a)));
      const fullLabel = located.names.length ? nameLabel(located.names, located.sea) : allSea ? "해상" : "전국";
      const text = [
        t2 && `[해당구역]\n${t2}`,
        t3 && `[발효시각]\n${t3}`,
        t4 && `[내용]\n${t4}`,
      ]
        .filter(Boolean)
        .join("\n\n")
        .replace(/\r\n/g, "\n");
      const sentAt = toKstIso(row.published_at!);
      const base = {
        date,
        title: t1,
        category: "weather" as const,
        score: cls.score,
        provider: "kma_warning" as const,
        level: cls.level,
        kind: cls.kind,
        preventive: false,
        test: false,
        resolved: cls.resolved,
        publishedAt: sentAt,
        messages: [{ id: row.id, sentAt, level: "기상특보", region: t2 || null, text: text || t1 }],
      };
      if (spots.length <= 1) {
        const spot = spots[0];
        return [{ ...base, id, regionLabel: fullLabel, location: spot ? makeLocation(nameLabel(spot.names, located.sea), spot.points) : null } satisfies Issue];
      }
      return spots.map((spot, k) => {
        const label = nameLabel(spot.names, located.sea);
        return { ...base, id: `${id}-${String.fromCharCode(97 + k)}`, regionLabel: label, location: makeLocation(label, spot.points) } satisfies Issue;
      });
    });
}

// ── 지진 ──────────────────────────────────────────────────
/** 규모·국내외에 따른 점수. 국내 규모 4.0 이상은 핫이슈(8.5+) */
export function classifyEarthquake(mt: number | null, domestic: boolean): { score: number; level: string } {
  const m = mt ?? 0;
  if (!domestic) return m >= 7 ? { score: 6.0, level: "국외" } : { score: 3.0, level: "국외" };
  // 기상청 지진 재난문자 단계에 맞춤 (2026-12-08 사용자 요청): 규모 6.0 이상 위급(9.5), 그 아래 긴급 수준(9.0)
  if (m >= 6) return { score: 9.5, level: "규모 6.0+" };
  if (m >= 5) return { score: 9.0, level: "규모 5.0+" };
  if (m >= 4) return { score: 8.5, level: "규모 4.0+" };
  if (m >= 3) return { score: 6.5, level: "규모 3.0+" };
  return { score: 4.5, level: "규모 3.0 미만" };
}

function earthquakeIssues(rows: RawEventRow[], date: string): Issue[] {
  return rows
    .filter((r) => r.published_at)
    .map((row) => {
      const p = row.raw_payload;
      const mtNum = Number(p.mt);
      const mt = p.mt !== undefined && p.mt !== "" && Number.isFinite(mtNum) ? mtNum : null;
      const lat = row.latitude ?? null;
      const lng = row.longitude ?? null;
      const domestic = lat !== null && lng !== null;
      const cls = classifyEarthquake(mt, domestic);
      const loc = str(p.loc) || row.location_name || "위치 미상";
      const label = domestic ? loc : `국외 · ${loc}`;
      const sentAt = toKstIso(row.published_at!);
      const occurred = parseKstLoose(p.tmEqk);
      const lines = [
        `[발생시각] ${occurred ?? "-"}`,
        `[진앙] ${loc}${lat !== null && lng !== null ? ` (${lat.toFixed(2)}, ${lng.toFixed(2)})` : ""}`,
        `[규모] ${mt !== null ? mt.toFixed(1) : "-"}`,
        str(p.inT) && `[최대진도] ${str(p.inT)}`,
        str(p.dep) && `[깊이] ${str(p.dep)}km`,
        str(p.rem) && `[참고] ${str(p.rem)}`,
      ].filter(Boolean);
      return {
        id: `eqk-${row.external_id}`,
        date,
        title: `${mt !== null ? `규모 ${mt.toFixed(1)} ` : ""}지진 · ${loc}`,
        category: "disaster",
        score: cls.score,
        provider: "kma_earthquake",
        level: cls.level,
        kind: "지진",
        preventive: false,
        test: false,
        resolved: false,
        regionLabel: label,
        location: domestic ? { name: loc, lat: lat!, lng: lng! } : null,
        publishedAt: sentAt,
        messages: [{ id: row.id, sentAt, level: "지진정보", region: loc, text: lines.join("\n") }],
      } satisfies Issue;
    });
}

/** "제주도(제주도산지, 추자도), 남해동부중간먼바다" → ["제주도/제주도산지", "제주도/추자도", "남해동부중간먼바다"] */
function warningAreaLeaves(areas: string): string[] {
  return splitTopLevel(areas).flatMap((a) => {
    const m = a.trim().match(/^([^(]+)\((.*)\)$/);
    return m ? m[2].split(/[,.]/).map((c) => `${m[1].trim()}/${c.trim()}`).filter((x) => !x.endsWith("/")) : [a.trim()];
  });
}

/** 통보문 "(1) 강풍주의보 발표 : 지역" 줄들 → [{특보명, 동작, 지역 하나}] */
function warningEntries(t2: string): { name: string; action: string; area: string }[] {
  return t2.split(/\r?\n/).flatMap((l) => {
    const m = l.match(/^\s*(?:\(\d+\)|o)\s*(\S+?(?:주의보|경보))\s*([^:]*):\s*(.*)$/);
    return m ? warningAreaLeaves(m[3]).map((area) => ({ name: m[1], action: m[2].trim(), area })) : [];
  });
}

/**
 * 먼저 나온 특보(발표·변경·연장·해제예고)가 그날 나중 통보문에서 같은 특보·같은 지역 모두 해제됐으면 '해제'로 바꾼다.
 * 예: 00시 풍랑주의보 연장(남해동부중간먼바다) → 04시 풍랑주의보 해제(같은 바다) 인데 00시 것이 계속 '진행'으로 보였음 (2026-12-08)
 */
function markLiftedWarnings(issues: Issue[]): Issue[] {
  const ordered = [...issues].sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
  const lifted = (i: Issue) => {
    const mine = warningEntries(i.messages[0]?.region ?? "").filter((e) => !/해제$/.test(e.action));
    if (mine.length === 0) return false;
    const later = ordered.filter((o) => o.publishedAt > i.publishedAt).flatMap((o) => warningEntries(o.messages[0]?.region ?? ""));
    // 같은 곳에 나중에 다시 발표·변경됐으면 그 줄이 살아 있는 것 → 가장 마지막 동작이 '해제'인지로 판단
    return mine.every((e) => {
      const last = later.filter((o) => o.name === e.name && o.area === e.area).at(-1);
      return !!last && /해제$/.test(last.action);
    });
  };
  const done = new Set(ordered.filter((i) => !i.resolved && lifted(i)).map((i) => i.id));
  if (done.size === 0) return issues;
  return issues.map((i) =>
    done.has(i.id) ? { ...i, resolved: true, score: Math.min(i.score, 3.0) } : i,
  );
}

// ── 홍수예보 (환경부 홍수통제소) ─────────────────────────────
/** "홍수경보 변경발령" → 단계·점수. 홍수경보는 핫이슈(8.5) */
export function classifyFlood(kind: string): { level: string; kind: string; score: number; resolved: boolean } {
  const name = /경보/.test(kind) ? "홍수경보" : "홍수주의보";
  if (/해제/.test(kind)) return { level: "해제", kind: name, score: 3.0, resolved: true };
  return name === "홍수경보" ? { level: "경보", kind: name, score: 8.5, resolved: false } : { level: "주의보", kind: name, score: 6.5, resolved: false };
}

/** 같은 관측소(지점)의 그날 발표는 한 이슈로 묶고, 가장 최근 발표로 단계를 정한다 */
function floodIssues(rows: RawEventRow[], date: string): Issue[] {
  const groups = new Map<string, RawEventRow[]>();
  for (const r of rows.filter((x) => x.published_at)) {
    const key = str(r.raw_payload.sttnm) || str(r.raw_payload.obsnm) || r.id;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()].map((list) => {
    list.sort((a, b) => a.published_at!.localeCompare(b.published_at!));
    const last = list[list.length - 1];
    const p = last.raw_payload;
    const cls = classifyFlood(str(p.kind));
    const obs = str(p.obsnm) || last.location_name || "관측 지점";
    const river = str(p.rvrnm);
    const lat = last.latitude ?? null;
    const lng = last.longitude ?? null;
    return {
      id: `fld-${str(p.sttnm) || last.external_id}-${date}`,
      date,
      title: `${river ? `${river} ` : ""}${obs} ${str(p.kind)}`,
      category: "flood",
      score: cls.score,
      provider: "hrfco_flood",
      level: cls.level,
      kind: cls.kind,
      preventive: false,
      test: false,
      resolved: cls.resolved,
      regionLabel: [str(p.stationAddr), str(p.wrnaranm) && `주의 지역 ${str(p.wrnaranm)}`].filter(Boolean).join(" · ") || obs,
      location: lat !== null && lng !== null ? { name: obs, lat, lng } : null,
      publishedAt: toKstIso(last.published_at!),
      messages: list.map((row) => {
        const q = row.raw_payload;
        const text = [
          `[${str(q.kind)}] ${str(q.no)}`,
          `[지점] ${str(q.obsnm)}${str(q.rvrnm) ? ` · ${str(q.rvrnm)}` : ""}`,
          str(q.sttcurhgt) && `[현재 수위] ${str(q.sttcurhgt)}m${parseKstLoose(q.sttcurdt) ? ` (${parseKstLoose(q.sttcurdt)})` : ""}`,
          parseKstLoose(q.fctdt) && `[예상 도달] ${parseKstLoose(q.fctdt)}`,
          str(q.wrnaranm) && `[주의 지역] ${str(q.wrnaranm)}`,
          str(q.ancnm) && `[발표] ${str(q.ancnm)}`,
        ]
          .filter(Boolean)
          .join("\n");
        return { id: row.id, sentAt: toKstIso(row.published_at!), level: "홍수예보", region: str(q.wrnaranm) || null, text };
      }),
    } satisfies Issue;
  });
}

// ── 미세먼지 경보 (에어코리아) ───────────────────────────────
export function classifyDust(issueGbn: string, cleared: boolean): { level: string; score: number } {
  const level = /경보/.test(issueGbn) ? "경보" : "주의보";
  if (cleared) return { level, score: 3.0 };
  return { level, score: level === "경보" ? 7.0 : 5.0 };
}

function dustIssues(rows: RawEventRow[], date: string, now: Date): Issue[] {
  return rows
    .filter((r) => r.published_at)
    .map((row) => {
      const p = row.raw_payload;
      const item = str(p.itemCode) === "PM25" ? "초미세먼지" : "미세먼지";
      const clearedAt = parseDustTime(str(p.clearDate), str(p.clearTime));
      const cleared = !!clearedAt && new Date(clearedAt) <= now;
      const cls = classifyDust(str(p.issueGbn), cleared);
      const area = row.location_name || str(p.districtName);
      const approx = p.approxLocation === true;
      const ug = (v: unknown) => (str(v) ? ` · 농도 ${str(v)}㎍/㎥` : "");
      const sentAt = toKstIso(row.published_at!);
      const text = [
        `[${item} ${cls.level} 발령] ${str(p.issueDate)} ${str(p.issueTime)}${ug(p.issueVal)}`,
        clearedAt ? `[해제] ${str(p.clearDate)} ${str(p.clearTime)}${ug(p.clearVal)}` : "[해제] 아직 발령 중",
        `[권역] ${area}`,
      ].join("\n");
      return {
        id: `dust-${row.external_id}`,
        date,
        title: `${area} ${item} ${cls.level}`,
        category: "disaster",
        score: cls.score,
        provider: "airkorea_dust",
        level: cls.level,
        kind: `${item} ${cls.level}`,
        preventive: false,
        test: false,
        resolved: cleared,
        regionLabel: approx ? `${area} (권역 대략 위치)` : area,
        location: row.latitude !== null && row.longitude !== null ? { name: area, lat: row.latitude!, lng: row.longitude! } : null,
        publishedAt: sentAt,
        messages: [{ id: row.id, sentAt, level: "미세먼지 경보", region: area, text }],
      } satisfies Issue;
    });
}

// ── 실시간 대기질 나쁨 이상 (에어코리아) ──────────────────────
const GRADE_NAME: Record<number, string> = { 3: "나쁨", 4: "매우나쁨" };
/** 지금도 나쁨인지: 마지막 나쁨 측정이 2시간 안이면 진행 중 (측정값은 1시간마다, 30분쯤 늦게 올라옴) */
const AIR_CURRENT_MS = 2 * 3600_000;

export function classifyAir(worstGrade: number, current: boolean): { level: string; score: number } {
  const level = GRADE_NAME[worstGrade >= 4 ? 4 : 3];
  if (!current) return { level, score: 3.0 };
  return { level, score: worstGrade >= 4 ? 4.5 : 3.5 };
}

/** 측정소별 행 → 시·군·구 단위 이슈 (같은 지역 측정소를 묶음) */
function airIssues(rows: RawEventRow[], date: string, now: Date): Issue[] {
  const groups = new Map<string, RawEventRow[]>();
  for (const r of rows.filter((x) => x.published_at)) {
    const key = str(r.raw_payload.area) || r.location_name || str(r.raw_payload.stationName);
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.entries()].map(([area, list]) => {
    list.sort((a, b) => b.published_at!.localeCompare(a.published_at!));
    const latest = list[0];
    const current = list.filter((r) => now.getTime() - new Date(r.published_at!).getTime() <= AIR_CURRENT_MS);
    const basis = current.length ? current : list;
    const grade = (r: RawEventRow) => Math.max(Number(r.raw_payload.g10) || 0, Number(r.raw_payload.g25) || 0);
    const worst = Math.max(...basis.map(grade));
    // 가장 나쁜 항목 이름 (초미세먼지가 같거나 더 나쁘면 초미세먼지)
    const worstRow = basis.find((r) => grade(r) === worst)!;
    const item = (Number(worstRow.raw_payload.g25) || 0) >= (Number(worstRow.raw_payload.g10) || 0) ? "초미세먼지" : "미세먼지";
    const cls = classifyAir(worst, current.length > 0);
    const located = list.filter((r) => r.latitude !== null && r.longitude !== null);
    const lat = located.length ? located.reduce((s, r) => s + r.latitude!, 0) / located.length : null;
    const lng = located.length ? located.reduce((s, r) => s + r.longitude!, 0) / located.length : null;
    const gname = (g: number) => (g >= 4 ? "매우나쁨" : g >= 3 ? "나쁨" : g === 2 ? "보통" : g === 1 ? "좋음" : "-");
    return {
      id: `air-${area}-${date}`,
      date,
      title: `${area} ${item} ${cls.level}${list.length > 1 ? ` (측정소 ${list.length}곳)` : ""}`,
      category: "dust",
      score: cls.score,
      provider: "airkorea_air",
      level: cls.level,
      kind: `대기질 ${cls.level}`,
      preventive: false,
      test: false,
      resolved: current.length === 0,
      regionLabel: area,
      location: lat !== null && lng !== null ? { name: area, lat: Math.round(lat * 1e4) / 1e4, lng: Math.round(lng * 1e4) / 1e4 } : null,
      publishedAt: toKstIso(latest.published_at!),
      messages: [...list].reverse().map((row) => {
        const q = row.raw_payload;
        const sentAt = toKstIso(row.published_at!);
        const text = [
          `[측정소] ${str(q.stationName)} · ${str(q.dataTime)} 측정`,
          `미세먼지(PM10) ${str(q.pm10Value) || "-"}㎍/㎥ ${gname(Number(q.g10) || 0)} · 초미세먼지(PM2.5) ${str(q.pm25Value) || "-"}㎍/㎥ ${gname(Number(q.g25) || 0)}`,
        ].join("\n");
        return { id: row.id, sentAt, level: "대기질", region: area, text };
      }),
    } satisfies Issue;
  });
}

// ── 도로 돌발상황 (국가교통정보센터) ─────────────────────────
/** 포트홀(도로 파인 곳) — 사고가 아니라 낙하물처럼 차로 위 위험으로 본다 */
const POTHOLE_RE = /포트홀|포장\s*파손|도로\s*파손/;
const POTHOLE_KIND = "포트홀(도로 파손)";
/**
 * 화면에 보여줄 돌발상황만 고르고 점수를 매긴다. null 이면 화면에서 제외.
 * 공사·영업중단 같은 장기 안내와 일상 정체(실측 158건 중 약 85%)는 지도를 덮어버려서 뺀다.
 * 사고·고장·낙하물·도로 기상은 "교통", 땅꺼짐 같은 도로 재난은 "재난/사고"로 보낸다.
 */
export function classifyIncident(eventType: string, detail: string, message = ""): { score: number; category: Category; kind: string } | null {
  const d = detail || eventType;
  if (eventType === "공사" || eventType === "기타") return null;
  // 국민참여단 포트홀 신고가 '교통사고' 종류로 들어와 "교통사고" 제목에 내용은 포트홀이던 것 (2026-12-08)
  if (POTHOLE_RE.test(message) || POTHOLE_RE.test(d)) return { score: 4.5, category: "traffic", kind: POTHOLE_KIND };
  if (eventType === "교통사고") return { score: /화재|다중|전복|사망/.test(d) ? 6.5 : 5.5, category: "traffic", kind: `교통사고${detail && detail !== "사고" ? `(${detail})` : ""}` };
  if (eventType === "재난") return { score: /땅꺼짐|싱크홀|붕괴|침수|산사태/.test(d) ? 6.5 : 4.0, category: "disaster", kind: `도로 ${d}` };
  if (eventType === "기상") return { score: 4.0, category: "traffic", kind: `도로 ${d}` };
  if (eventType === "기타돌발") {
    if (/정체|차량증가/.test(d)) return null; // 일상 정체는 이슈가 아님
    return { score: /낙하물|역주행/.test(d) ? 4.5 : 3.5, category: "traffic", kind: d.split("/")[0] || "돌발" };
  }
  return { score: 3.5, category: "traffic", kind: d };
}

function incidentIssues(rows: RawEventRow[], date: string): Issue[] {
  const out: Issue[] = [];
  for (const row of rows) {
    if (!row.published_at) continue;
    const p = row.raw_payload;
    const eventType = str(p.eventType);
    const detail = str(p.eventDetailType);
    const cls = classifyIncident(eventType, detail, str(p.message));
    if (!cls) continue;
    const road = [str(p.type), str(p.roadName)].filter(Boolean).join(" ") || "도로";
    const lat = row.latitude ?? null;
    const lng = row.longitude ?? null;
    const sentAt = toKstIso(row.published_at);
    const text = [
      str(p.message) || `${eventType} ${detail}`.trim(),
      str(p.roadDrcType) && `[방향] ${str(p.roadDrcType)}`,
      str(p.lanesBlocked) && `[차단 차로] ${str(p.lanesBlocked)}`,
      str(p.endDate) && `[종료 예정] ${parseKstLoose(p.endDate) ?? str(p.endDate)}`,
    ]
      .filter(Boolean)
      .join("\n");
    out.push({
      id: `its-${row.id}`,
      date,
      title: `${road} ${cls.kind}`,
      category: cls.category,
      score: cls.score,
      provider: "its_incident",
      level: cls.kind === POTHOLE_KIND ? "도로 파손" : eventType,
      kind: cls.kind,
      preventive: false,
      test: false,
      resolved: false,
      regionLabel: road,
      location: lat !== null && lng !== null ? { name: road, lat, lng } : null,
      publishedAt: sentAt,
      messages: [{ id: row.id, sentAt, level: "도로 돌발", region: road, text }],
    });
  }
  return out;
}

// ── 고속도로 돌발 (한국도로공사) ─────────────────────────────
/** 고속도로 문자정보 분류. null 이면 화면에서 제외 (홍보·작업·일상 정체) */
export function classifyExpressway(accType: string, text: string): { score: number; kind: string } | null {
  if (/이벤트|홍보|작업|공사/.test(accType)) return null;
  if (/정체|차량증가/.test(accType)) return null;
  if (POTHOLE_RE.test(text) && !/사고/.test(accType)) return { score: 4.5, kind: POTHOLE_KIND };
  if (/사고/.test(accType)) return { score: /화재|다중|추돌|전복|사망/.test(text) ? 6.5 : 5.5, kind: "교통사고" };
  if (/강우|강설|안개|강풍|결빙|기상/.test(accType)) return { score: 4.0, kind: `도로 ${accType}` };
  if (/낙하물|역주행/.test(accType)) return { score: 4.5, kind: accType };
  return { score: 3.5, kind: accType };
}

function expresswayIssues(rows: RawEventRow[], date: string): Issue[] {
  const out: Issue[] = [];
  for (const row of rows) {
    if (!row.published_at) continue;
    const p = row.raw_payload;
    const accType = str(p.accType);
    const text = str(p.smsText) || row.content || "";
    const cls = classifyExpressway(accType, text);
    if (!cls) continue;
    const ended = str(p.accProcessNM) === "종료";
    const road = `고속도로 ${str(p.roadNM) || ""}`.trim();
    const dir = str(p.startEndTypeCode);
    const lat = row.latitude ?? null;
    const lng = row.longitude ?? null;
    const sentAt = toKstIso(row.published_at);
    const lines = [
      text,
      dir && `[방향] ${dir}`,
      str(p.lateLength) && str(p.lateLength) !== "0" && `[정체] ${str(p.lateLength)}km`,
      `[상태] ${str(p.accProcessNM) || "진행"}`,
    ].filter(Boolean);
    out.push({
      id: `ex-${row.external_id}`,
      date,
      title: `${road} ${cls.kind}`,
      category: "traffic",
      score: ended ? 3.0 : cls.score,
      provider: "ex_incident",
      level: accType,
      kind: cls.kind,
      preventive: false,
      test: false,
      resolved: ended,
      regionLabel: dir ? `${road} (${dir})` : road,
      location: lat !== null && lng !== null ? { name: road, lat, lng } : null,
      publishedAt: sentAt,
      messages: [{ id: row.id, sentAt, level: "고속도로 돌발", region: road, text: lines.join("\n") }],
    });
  }
  return out;
}

// ── 도시 교통 돌발 (경찰청 UTIC) ─────────────────────────────
/**
 * UTIC 유형: 1 사고(고장·장애물 포함), 2 공사, 3 행사(집회 포함), 5 통제(대부분 공사 통제).
 * 공사·공사 통제는 장기 안내라 지도를 덮어서 뺀다 (실측 152건 중 약 87%).
 */
export function classifyUtic(typeCd: string, title: string): { score: number; category: Category; kind: string } | null {
  if (typeCd === "1") {
    if (/고장/.test(title)) return { score: 3.5, category: "traffic", kind: "고장 차량" };
    if (POTHOLE_RE.test(title)) return { score: 4.5, category: "traffic", kind: POTHOLE_KIND };
    if (/장애물|낙하물/.test(title)) return { score: 4.5, category: "traffic", kind: "낙하물·장애물" };
    return { score: /화재|다중|전복|사망/.test(title) ? 6.5 : 5.5, category: "traffic", kind: "교통사고" };
  }
  if (typeCd === "3" || (typeCd === "5" && /집회|행진|행사|축제|마라톤/.test(title))) {
    if (/집회|행진|시위/.test(title)) return { score: 4.5, category: "rally", kind: "집회·행진" };
    return { score: 4.0, category: "rally", kind: "행사·교통통제" };
  }
  return null;
}

/** 경찰청 원문 제목에서 앞의 [유형] 과 여러 칸 공백을 정리 */
function tidyUticTitle(t: string): string {
  return t.replace(/^\[[^\]]+\]\s*/, "").replace(/\s{2,}/g, " ").trim();
}

function uticIssues(rows: RawEventRow[], date: string, others: Issue[], hasExpressway: boolean): Issue[] {
  const roadsNearby = others.filter((i) => (i.provider === "its_incident" || i.provider === "ex_incident") && i.location);
  const out: Issue[] = [];
  for (const row of rows) {
    if (!row.published_at) continue;
    const p = row.raw_payload;
    const cls = classifyUtic(str(p.incidenteTypeCd), row.title);
    if (!cls) continue;
    const road = str(p.roadName) || row.location_name || "도로";
    // 고속도로는 한국도로공사 자료가 담당 (같은 사고 중복 방지)
    if (hasExpressway && cls.category === "traffic" && /고속도로|고속국도/.test(road)) continue;
    const lat = row.latitude ?? null;
    const lng = row.longitude ?? null;
    const sentAt = toKstIso(row.published_at);
    // 국가교통정보센터·도로공사에 같은 사고가 이미 있으면 (300m·1시간 이내) 뺀다
    if (cls.category === "traffic" && lat !== null && lng !== null) {
      const t = Date.parse(sentAt);
      const dup = roadsNearby.some(
        (o) => kmBetween(o.location!, { lat, lng }) <= 0.3 && Math.abs(Date.parse(o.publishedAt) - t) <= 3600_000,
      );
      if (dup) continue;
    }
    const lines = [
      tidyUticTitle(row.title),
      str(p.lane) && `[차로] ${str(p.lane)}`,
      str(p.endDate) && `[종료 예정] ${str(p.endDate).replace(/\s{2,}/g, " ")}`,
    ].filter(Boolean);
    out.push({
      id: `utic-${row.external_id}`,
      date,
      title: `${road} ${cls.kind}`,
      category: cls.category,
      score: str(p.important) === "01" ? Math.min(cls.score + 1, 7) : cls.score,
      provider: "utic_incident",
      level: cls.kind,
      kind: cls.kind,
      preventive: false,
      test: false,
      resolved: false,
      regionLabel: row.location_name || road,
      location: lat !== null && lng !== null ? { name: row.location_name || road, lat, lng } : null,
      publishedAt: sentAt,
      messages: [{ id: row.id, sentAt, level: "도시 교통", region: road, text: lines.join("\n") }],
    });
  }
  return out;
}

// ── 이슈 간 연관 (마인드맵 점선) ──────────────────────────────
// AI 없이, 서로 다른 분류의 이슈 중 "원인 → 영향"이 분명하고 위치·시간이 가까운 것만 잇는다.

function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

interface RelationRule {
  label: string;
  /** 원인 이슈 조건 */
  cause: (i: Issue) => boolean;
  /** 영향 이슈 조건 (원인과 다른 분류여야 함) */
  effect: (i: Issue, cause: Issue) => boolean;
  /** 두 지점 최대 거리(km) */
  maxKm: number;
  /** 두 시각 최대 차이(시간) */
  maxHours: number;
}

const isActiveWarning = (i: Issue) =>
  (i.provider === "kma_warning" || i.provider === "hrfco_flood") && !i.resolved && (i.level === "경보" || i.level === "주의보");
/** 재난문자의 기상 안내(강풍·대설 등)도 원인이 될 수 있다 */
const isWeatherNotice = (i: Issue) => i.provider === "safetydata_sms" && !i.preventive && !i.resolved && /강풍|대설|한파|호우|태풍|안개|건조/.test(i.kind);
/** 특보(해제예고 포함, 해제 제외) 또는 기상 안내 문자 */
const isWeatherCause = (i: Issue) => (i.provider === "kma_warning" && !i.resolved) || isWeatherNotice(i);
/** 실제 상황 문자 (예방·시험 제외). 진화 완료 등 해제된 사건도 그날 일어난 일이므로 연결 대상에 포함 */
const isRealSms = (i: Issue) => i.provider === "safetydata_sms" && !i.preventive && !i.test;

/** 특보·안내 종류 → 그에 맞는 도로 상황 (종류가 맞을 때만 잇는다) */
const WEATHER_TO_ROAD: [RegExp, RegExp][] = [
  [/강풍|태풍/, /강풍/],
  [/대설|한파/, /강설|대설|결빙/],
  [/호우|태풍|홍수/, /강우|호우|침수/],
  [/안개/, /안개/],
];
function weatherMatchesRoad(cause: Issue, road: Issue): boolean {
  return WEATHER_TO_ROAD.some(([c, r]) => c.test(cause.kind) && r.test(road.kind));
}

export const RELATION_RULES: RelationRule[] = [
  {
    label: "기상 → 도로 영향",
    cause: (i) => isActiveWarning(i) || isWeatherNotice(i),
    effect: (i, cause) => i.category === "traffic" && weatherMatchesRoad(cause, i),
    maxKm: 100,
    maxHours: 12,
  },
  {
    label: "사고 현장 주변 통제",
    cause: (i) =>
      i.category === "disaster" && i.provider === "safetydata_sms" && !i.preventive && !i.resolved && /화재|산불|폭발|누출|붕괴|싱크홀/.test(i.kind),
    effect: (i) => i.category === "traffic",
    maxKm: 15,
    maxHours: 6,
  },
  {
    label: "행사·집회 → 교통 혼잡",
    cause: (i) => i.category === "rally" && !i.preventive,
    effect: (i) => i.category === "traffic",
    maxKm: 10,
    maxHours: 6,
  },
  {
    label: "강풍·건조 → 산불 확산 위험",
    cause: (i) => isWeatherCause(i) && /강풍|건조|태풍/.test(i.kind),
    effect: (i) => i.category === "disaster" && isRealSms(i) && /산불/.test(i.kind),
    maxKm: 80,
    maxHours: 24,
  },
  {
    label: "안개·눈·비 → 사고 위험",
    cause: (i) => isWeatherCause(i) && /안개|대설|한파|호우|태풍/.test(i.kind),
    effect: (i) => i.category === "traffic" && /교통사고/.test(i.kind),
    maxKm: 30,
    maxHours: 12,
  },
  {
    label: "주의보 권역 대기질",
    cause: (i) => i.provider === "airkorea_dust" && !i.resolved,
    effect: (i) => i.provider === "airkorea_air",
    maxKm: 40,
    maxHours: 12,
  },
  {
    label: "화재 연기 → 근처 대기질",
    cause: (i) => isRealSms(i) && /산불|화재/.test(i.kind),
    effect: (i) => i.provider === "airkorea_air",
    maxKm: 20,
    maxHours: 12,
  },
  {
    label: "지진 → 도로 점검",
    cause: (i) => i.provider === "kma_earthquake" && !!i.location,
    effect: (i) => i.category === "traffic",
    maxKm: 50,
    maxHours: 6,
  },
];

/** 원인 하나에 이어 줄 최대 영향 수 / 하루 전체 최대 연결 수 (상세 창의 연관 이슈가 너무 많아지지 않게) */
const MAX_PER_CAUSE = 2;
const MAX_RELATIONS = 12;

export function buildRelations(issues: Issue[]): IssueRelation[] {
  const out: IssueRelation[] = [];
  /** 영향 이슈 하나에는 원인을 하나만 잇는다 (같은 특보가 여러 번 발표돼도 선 하나) */
  const linkedEffects = new Set<string>();
  const causes = issues.filter((i) => i.location).sort((a, b) => b.score - a.score);
  for (const cause of causes) {
    for (const rule of RELATION_RULES) {
      if (!rule.cause(cause)) continue;
      const t0 = Date.parse(cause.publishedAt);
      const effects = issues
        .filter((e) => e.id !== cause.id && e.category !== cause.category && e.location && !linkedEffects.has(e.id) && rule.effect(e, cause))
        .map((e) => ({ e, km: kmBetween(cause.location!, e.location!), h: Math.abs(Date.parse(e.publishedAt) - t0) / 3_600_000 }))
        .filter((x) => x.km <= rule.maxKm && x.h <= rule.maxHours)
        .sort((a, b) => b.e.score - a.e.score || a.km - b.km)
        .slice(0, MAX_PER_CAUSE);
      for (const { e } of effects) {
        linkedEffects.add(e.id);
        out.push({ from: cause.id, to: e.id, label: rule.label });
        if (out.length >= MAX_RELATIONS) return out;
      }
    }
  }
  return out;
}

/** "20261130101530" → "11월 30일 10:15:30" (KST 원문 그대로 표시용) */
function parseKstLoose(v: unknown): string | null {
  const s = str(v).replace(/\D/g, "");
  if (s.length < 12) return null;
  return `${Number(s.slice(4, 6))}월 ${Number(s.slice(6, 8))}일 ${s.slice(8, 10)}:${s.slice(10, 12)}${s.length >= 14 ? `:${s.slice(12, 14)}` : ""}`;
}

function makeHeadline(issues: Issue[]): string {
  const visible = issues.filter((i) => !i.preventive);
  if (visible.length === 0) return "아직 수집된 재난문자·기상특보가 없습니다.";
  const sms = visible.filter((i) => i.provider === "safetydata_sms");
  const urgent = sms.filter((i) => (i.level === "위급재난" || i.level === "긴급재난") && !i.test).length;
  // 해제된 특보는 빼고 지금 발효 중인 것만 (2026-12-08)
  const kma = visible.filter((i) => i.provider === "kma_warning" && !i.resolved);
  const warnings = kma.filter((i) => i.level === "경보").length;
  const quakes = visible.filter((i) => i.provider === "kma_earthquake" && i.location).length;
  const floods = visible.filter((i) => i.provider === "hrfco_flood" && !i.resolved).length;
  const dusts = visible.filter((i) => i.provider === "airkorea_dust" && !i.resolved).length;
  const airs = visible.filter((i) => i.provider === "airkorea_air" && !i.resolved).length;
  const roads = visible.filter((i) => !i.resolved).filter((i) => i.provider === "its_incident" || i.provider === "ex_incident" || (i.provider === "utic_incident" && i.category === "traffic")).length;
  const parts = [
    quakes && `국내 지진 ${quakes}건`,
    floods && `홍수예보 ${floods}건`,
    dusts && `미세먼지 경보·주의보 ${dusts}건`,
    airs && `대기질 나쁨 ${airs}개 지역`,
    urgent && `위급·긴급재난 ${urgent}건`,
    sms.length - urgent && `안전안내 ${sms.length - urgent}건`,
    kma.length && `기상특보 ${kma.length}건${warnings ? `(경보 ${warnings})` : ""}`,
    roads && `도로 사고·돌발 ${roads}건`,
  ].filter(Boolean);
  return parts.join(" · ");
}

/**
 * 실시간 목록형 출처(도로 돌발)는 사건이 끝나면 응답에서 그냥 사라진다.
 * 마지막 수집(feedAt)에서 더 이상 보이지 않은 행은 '종료'로 표시한다. feedAt 이 없으면 판단하지 않는다.
 */
const FEED_PROVIDERS = new Set(["ex_incident", "its_incident", "utic_incident"]);
const GONE_MARGIN_MS = 10 * 60_000;

function goneFromFeed(rows: RawEventRow[], feedAt: Partial<Record<string, string | null>>): Set<string> {
  const gone = new Set<string>();
  for (const r of rows) {
    const at = feedAt[r.provider];
    if (!FEED_PROVIDERS.has(r.provider) || !at || !r.last_seen_at) continue;
    if (Date.parse(r.last_seen_at) < Date.parse(at) - GONE_MARGIN_MS) gone.add(r.id);
  }
  return gone;
}

function markGone(issues: Issue[], gone: Set<string>): Issue[] {
  if (gone.size === 0) return issues;
  return issues.map((i) =>
    !i.resolved && i.messages.length > 0 && i.messages.every((m) => gone.has(m.id))
      ? {
          ...i,
          resolved: true,
          score: Math.min(i.score, 3.0),
          messages: i.messages.map((m) => ({ ...m, text: m.text.replace("[상태] 진행", "[상태] 종료") })),
        }
      : i,
  );
}

/**
 * 고속도로 문자정보는 같은 사고를 몇 분 사이에 여러 번 보낸다 (2026-12-02 실측: 터널내보행자 7건/3분).
 * 같은 노선·방향·유형이고 30분·2km 이내면 한 사건으로 묶는다 (최신 문자가 위).
 */
const EX_MERGE_MS = 30 * 60_000;
function mergeExpressway(list: Issue[]): Issue[] {
  const sorted = [...list].sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
  const out: Issue[] = [];
  for (const it of sorted) {
    const idx = out.findLastIndex(
      (o) =>
        o.regionLabel === it.regionLabel &&
        o.level === it.level &&
        Date.parse(it.publishedAt) - Date.parse(o.publishedAt) <= EX_MERGE_MS &&
        (!o.location || !it.location || kmBetween(o.location, it.location) <= 2),
    );
    if (idx < 0) {
      out.push(it);
      continue;
    }
    const prev = out[idx];
    out[idx] = {
      ...it,
      id: prev.id,
      score: Math.max(prev.score, it.score),
      resolved: prev.resolved && it.resolved,
      location: it.location ?? prev.location,
      messages: [...it.messages, ...prev.messages],
    };
  }
  return out;
}

export function buildBriefing(
  date: string,
  rows: RawEventRow[],
  now: Date,
  feedAt: Partial<Record<string, string | null>> = {},
): DailyBriefing {
  const gone = goneFromFeed(rows, feedAt);
  const expressway = mergeExpressway(markGone(expresswayIssues(rows.filter((r) => r.provider === "ex_incident"), date), gone));
  const base = [
    ...smsIssues(rows.filter((r) => r.provider === "safetydata_sms"), date),
    ...markLiftedWarnings(warningIssues(rows.filter((r) => r.provider === "kma_warning"), date)),
    ...earthquakeIssues(rows.filter((r) => r.provider === "kma_earthquake"), date),
    ...floodIssues(rows.filter((r) => r.provider === "hrfco_flood"), date),
    ...dustIssues(rows.filter((r) => r.provider === "airkorea_dust"), date, now),
    ...airIssues(rows.filter((r) => r.provider === "airkorea_air"), date, now),
    ...expressway,
    // 고속도로는 한국도로공사 자료가 있으면 그쪽을 쓰고, ITS 는 국도·지방도·시군도만 (같은 사고 중복 표시 방지)
    ...markGone(
      incidentIssues(
        rows.filter((r) => r.provider === "its_incident" && !(expressway.length > 0 && str(r.raw_payload.type) === "고속도로")),
        date,
      ),
      gone,
    ),
  ];
  const issues = [
    ...base,
    // 경찰청 UTIC: 시내 사고·집회. 위 도로 자료와 겹치는 사고는 뺀다
    ...markGone(uticIssues(rows.filter((r) => r.provider === "utic_incident"), date, base, expressway.length > 0), gone),
  ].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  return { date, headline: makeHeadline(issues), issues, relations: buildRelations(issues), generatedAt: toKstIso(now.toISOString()) };
}
