// 공식 데이터 수집 공통 타입. 화면용 타입(src/lib/types.ts)과 분리해 둔다.

export type Provider = "safetydata_sms" | "utic_incident" | "kma_warning" | "kma_earthquake" | "its_incident" | "ex_incident" | "hrfco_flood" | "airkorea_dust" | "airkorea_air";

/** 모든 출처를 하나의 형식으로 정규화한 원본 이벤트. 제공되지 않는 값은 null. */
export interface RawEvent {
  provider: Provider;
  /** 출처가 부여한 고유 ID (중복 방지 키) */
  externalId: string;
  title: string;
  content: string | null;
  sourceUrl: string | null;
  /** 사건 발생(발효) 시각, ISO 8601 UTC */
  occurredAt: string | null;
  /** 출처의 발표·송출·갱신 시각, ISO 8601 UTC */
  publishedAt: string | null;
  /** 이번 수집 시각, ISO 8601 UTC */
  collectedAt: string;
  locationName: string | null;
  latitude: number | null;
  longitude: number | null;
  /** 출처 응답 원본 레코드 (KST 원문 시각 문자열 포함) */
  rawPayload: unknown;
}

export interface CollectOutput {
  events: RawEvent[];
  /** 응답에 들어 있던 레코드 수 */
  fetchedCount: number;
  /** 검증 실패로 제외한 레코드 수 */
  skippedCount: number;
}

export interface CollectOptions {
  /** 과거 데이터 채우기: 이 날짜(KST, YYYYMMDD)부터 조회. 없으면 평소처럼 전날부터 */
  since?: string;
}

export interface Collector {
  provider: Provider;
  label: string;
  /** 이 수집기가 필요로 하는 서버 전용 환경 변수 */
  requiredEnv: string[];
  collect(now: Date, options?: CollectOptions): Promise<CollectOutput>;
}

export interface CollectorResult extends CollectOutput {
  provider: Provider;
  label: string;
  ok: boolean;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  /** 이번 응답 중 가장 최근 출처 시각 (API 갱신 지연과 수집 지연 구분용) */
  sourceLatestAt: string | null;
  error: string | null;
}

export class CollectorError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CollectorError";
  }
}
