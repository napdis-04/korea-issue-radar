// 2단계에서 Gemini Structured Output 스키마와 Supabase 테이블이 이 타입을 그대로 따른다.

export type Category = "disaster" | "rally" | "security" | "economy" | "politics";

export interface IssueLocation {
  /** AI가 추출한 장소명 (예: "서울 여의도 국회의사당") */
  name: string;
  lat: number;
  lng: number;
}

export interface SourceArticle {
  title: string;
  press: string;
  url: string;
}

export interface Issue {
  id: string;
  /** KST 기준 브리핑 날짜 YYYY-MM-DD */
  date: string;
  title: string;
  category: Category;
  /** 중요도 1~10 (소수점 1자리) */
  score: number;
  /** AI 3줄 핵심 요약 */
  summary: [string, string, string];
  /** 같은 군집으로 묶인 기사 수 */
  articleCount: number;
  sources: SourceArticle[];
  /** 전국 단위 이슈는 null */
  location: IssueLocation | null;
  /** ISO 8601 (KST 오프셋 포함) */
  publishedAt: string;
}

export interface IssueRelation {
  from: string;
  to: string;
  /** 인과관계/파급효과 사유 */
  label: string;
}

export interface DailyBriefing {
  date: string;
  headline: string;
  issues: Issue[];
  relations: IssueRelation[];
}

export interface MapBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

export const HOT_THRESHOLD = 8.5;
