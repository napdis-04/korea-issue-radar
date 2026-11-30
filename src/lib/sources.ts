// 출처 표기 (이용조건 준수용). 클라이언트·서버 공용.
import type { Provider } from "./types";

export interface SourceMeta {
  /** 카드에 쓰는 짧은 이름 */
  short: string;
  /** 출처 표기 문구 */
  credit: string;
  license: string;
  url: string;
}

export const SOURCES: Record<Provider, SourceMeta> = {
  safetydata_sms: {
    short: "재난문자",
    credit: "행정안전부 「긴급재난문자」 · 재난안전데이터공유플랫폼",
    license: "공공누리 제3유형(출처표시·변경금지) — 원문을 변경 없이 표시합니다",
    url: "https://www.safetydata.go.kr",
  },
  kma_warning: {
    short: "기상특보",
    credit: "기상청 「기상특보 조회서비스」 · 공공데이터포털",
    license: "공공누리 제1유형(출처표시)",
    url: "https://www.data.go.kr",
  },
};

export const BOUNDARY_CREDIT = "지역 위치: 통계청 SGIS 행정동 경계(공공누리 제1유형) · vuski/admdongkor (CC BY 4.0)";
