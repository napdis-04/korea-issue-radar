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
  kma_earthquake: {
    short: "지진정보",
    credit: "기상청 「지진정보 조회서비스」 · 공공데이터포털",
    license: "이용허락범위 제한 없음 (출처: 기상청)",
    url: "https://www.data.go.kr/data/15000420/openapi.do",
  },
  its_incident: {
    short: "도로 돌발",
    credit: "국토교통부 국가교통정보센터 「돌발상황정보」",
    license: "국가교통정보센터 오픈데이터 (출처 표시)",
    url: "https://www.its.go.kr/opendata/",
  },
  ex_incident: {
    short: "고속도로",
    credit: "한국도로공사 「고속도로 실시간 문자정보」 · 고속도로 공공데이터 포털",
    license: "고속도로 공공데이터 포털 이용정책 (출처 표시)",
    url: "https://data.ex.co.kr",
  },
  hrfco_flood: {
    short: "홍수예보",
    credit: "환경부 홍수통제소 「홍수예보 발령정보」 · 한강홍수통제소 오픈 API",
    license: "한강홍수통제소 오픈 API 이용약관 (출처 표시 조건 자유이용)",
    url: "https://www.hrfco.go.kr",
  },
  airkorea_dust: {
    short: "미세먼지",
    credit: "한국환경공단 에어코리아 「미세먼지 경보 발령 현황」 · 공공데이터포털",
    license: "공공데이터포털 이용허락 (출처: 한국환경공단 에어코리아)",
    url: "https://www.airkorea.or.kr",
  },
  airkorea_air: {
    short: "대기질",
    credit: "한국환경공단 에어코리아 「대기오염정보」·「측정소정보」 · 공공데이터포털",
    license: "공공데이터포털 이용허락 (출처: 한국환경공단 에어코리아) — 실시간 자료는 확정 전 값",
    url: "https://www.airkorea.or.kr",
  },
  utic_incident: {
    short: "도시 교통",
    credit: "『경찰청 도시교통정보센터(UTIC)』 제공 교통정보",
    license: "UTIC 오픈데이터 이용약관 (출처 표시 의무)",
    url: "https://www.utic.go.kr",
  },
};

export const BOUNDARY_CREDIT = "지역 위치: 통계청 SGIS 행정동 경계(공공누리 제1유형) · vuski/admdongkor (CC BY 4.0)";
