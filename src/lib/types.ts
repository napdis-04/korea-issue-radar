// 화면에서 쓰는 데이터 구조. 서버(src/lib/official.ts)가 Supabase raw_events 를 이 형태로 바꿔 보낸다.

/** 지도에 위치가 찍히는 이슈만 다룬다 (경제·정치처럼 위치 없는 분류는 2026-11-30 에 제외) */
export type Category = "disaster" | "weather" | "flood" | "dust" | "rally" | "traffic" | "security";

export type Provider = "safetydata_sms" | "kma_warning" | "kma_earthquake" | "its_incident" | "ex_incident" | "utic_incident" | "hrfco_flood" | "airkorea_dust" | "airkorea_air";

export interface IssueLocation {
  /** 지도에 표시할 지역 이름 (예: "경북 경산시 진량읍") */
  name: string;
  lat: number;
  lng: number;
  /** 문자 속 주소로 찾은 실제 지점 (없으면 지역 중심) */
  exact?: boolean;
}

/** 출처 원문 한 건. text 는 출처가 준 그대로 (재난문자는 공공누리 제3유형 변경금지) */
export interface OfficialMessage {
  id: string;
  /** ISO 8601, +09:00 */
  sentAt: string;
  /** 위급재난 / 긴급재난 / 안전안내 / 기상특보 */
  level: string;
  region: string | null;
  text: string;
}

export interface Issue {
  id: string;
  /** KST 기준 날짜 YYYY-MM-DD */
  date: string;
  title: string;
  category: Category;
  /** 중요도 1~10 (소수점 1자리) — 공식 데이터는 규칙 기반 점수 */
  score: number;
  provider: Provider;
  /** 카드에 표시할 단계 (위급재난 / 긴급재난 / 안전안내 / 경보 / 주의보 / 해제 …) */
  level: string;
  /** 재난 종류 (산불, 화재, 강풍·풍랑주의보 …) */
  kind: string;
  /** 예방·홍보성 문자 (기본 숨김) */
  preventive: boolean;
  /** 시험 발송 문자 */
  test: boolean;
  /** 해제·복구 완료 안내 */
  resolved: boolean;
  /** 지역 표시 문구 (지도 핀이 없는 이슈도 있음) */
  regionLabel: string;
  /** 넓게 흩어진 지역·바다 구역은 null (피드에만 표시) */
  location: IssueLocation | null;
  /** 가장 최근 원문 시각, ISO 8601 (+09:00) */
  publishedAt: string;
  /** 시간순 원문 (같은 사건으로 묶인 문자들) */
  messages: OfficialMessage[];
}

export interface IssueRelation {
  from: string;
  to: string;
  /** 인과관계/파급효과 사유 */
  label: string;
}

export interface CollectedAt {
  provider: Provider;
  at: string | null;
}

export interface DailyBriefing {
  date: string;
  headline: string;
  issues: Issue[];
  /** AI 분석 단계에서 채운다. 공식 데이터만으로는 비어 있음 */
  relations: IssueRelation[];
  /** 서버가 이 데이터를 만든 시각 (ISO, +09:00) */
  generatedAt: string;
  /** 출처별 마지막 수집 성공 시각 (ISO, +09:00). 수집 기록이 없으면 null */
  lastCollected?: CollectedAt[];
}

export interface MapBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

export const HOT_THRESHOLD = 8.5;
