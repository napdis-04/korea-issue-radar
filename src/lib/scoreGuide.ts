// 화면의 "점수 기준" 설명 창에 보여줄 표. 클라이언트·서버 공용.
// ⚠️ 실제 점수 규칙은 src/lib/official.ts. 규칙을 바꾸면 이 표도 바꿀 것
//    (scripts/selftest-view.ts 의 "점수 기준표" 테스트가 둘이 어긋나면 실패한다).

import { DUST_MARK, FLOOD_MARK, QUAKE_MARK, WEATHER_MARK } from "./categories";
import { HOT_THRESHOLD } from "./types";

export interface GuideRow {
  label: string;
  /** null 이면 화면에 표시하지 않음 */
  score: number | null;
  note?: string;
}

export interface GuideSection {
  title: string;
  source: string;
  /** 표 머리 색 (출처 구분용) */
  color: string;
  /** 24x24 라인 아이콘 path */
  icon: string;
  rows: GuideRow[];
  notes?: string[];
}

export const SCORE_GUIDE: GuideSection[] = [
  {
    title: "긴급재난문자",
    source: "행정안전부",
    color: "#C2412D",
    icon: "M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 16.5H9l-4.5 3.5v-3.5A1.5 1.5 0 0 1 3.5 15V6A1.5 1.5 0 0 1 5 4.5Z M12 8v3.5 M12 13.6v.2",
    rows: [
      { label: "위급재난 문자", score: 9.5, note: "공습·전쟁 등 최고 단계" },
      { label: "긴급재난 문자", score: 9.0, note: "대피 명령, 큰 산불 등" },
      { label: "안전안내 · 화재·산불·붕괴·폭발·누출·싱크홀·환경오염·민방공", score: 6.5 },
      { label: "안전안내 · 정전·수도·교통사고·열차 장애·가축질병", score: 5.5 },
      { label: "안전안내 · 북한 관련(오물풍선·GPS 교란 등)", score: 5.5 },
      { label: "안전안내 · 실종자 수색·야생동물 출몰·집회", score: 5.0 },
      { label: "안전안내 · 기상 안내(한파·대설·강풍 등)", score: 4.5 },
      { label: "안전안내 · 인파 혼잡, 그 밖의 안내", score: 4.5 },
      { label: "안전안내 · 행사·교통통제", score: 4.0 },
      { label: "안전안내 · 군 훈련", score: 3.5 },
      { label: "해제·복구 완료 안내", score: 3.5 },
      { label: "시험 발송(TEST ALERT)", score: 3.0 },
      { label: "예방·홍보 문자", score: 2.0, note: "기본으로 숨김" },
    ],
    notes: [
      "같은 시·군·구에서 6시간 안에 이어진 같은 종류의 문자는 한 이슈로 묶고, 내용이 다른 문자가 더해질 때마다 +0.2점 (최대 +0.6점). 단, 긴급·위급재난 문자는 이미 최고 단계라 더하지 않고, 수습·해제·복구처럼 상황이 나아지는 문자도 더하지 않아요.",
      "안전안내 문자는 묶여도 8.4점을 넘지 않아요 (HOT ISSUE는 위급·긴급 문자와 경보 수준만).",
      "지진 문자는 아래 '지진' 표의 국내 규모 기준으로 매겨요 (기상청 지진 자료와 같은 점수). 규모가 적혀 있지 않은 뒤따르는 안내 문자는 '규모 3.0 미만'과 같게 봐요.",
    ],
  },
  {
    title: "기상특보",
    source: "기상청",
    color: WEATHER_MARK.color,
    icon: WEATHER_MARK.icon,
    rows: [
      { label: "태풍경보", score: 9.0 },
      { label: "경보 (대설·호우·한파·강풍 등)", score: 8.5 },
      { label: "풍랑경보 (바다)", score: 7.0 },
      { label: "태풍주의보", score: 6.5 },
      { label: "주의보", score: 5.5 },
      { label: "해제 예고·연장", score: 4.0 },
      { label: "해제", score: 3.0 },
    ],
    notes: ["한 통보문에 여러 특보가 있으면 가장 높은 단계로 매겨요."],
  },
  {
    title: "홍수예보",
    source: "환경부 홍수통제소",
    color: FLOOD_MARK.color,
    icon: FLOOD_MARK.icon,
    rows: [
      { label: "홍수경보 (발령·변경)", score: 8.5 },
      { label: "홍수주의보 (발령·변경)", score: 6.5 },
      { label: "해제", score: 3.0 },
    ],
    notes: ["강 수위 관측 지점에 발령돼요. 같은 지점의 하루 발표는 한 이슈로 묶고, 가장 최근 발표로 매겨요."],
  },
  {
    title: "미세먼지",
    source: "한국환경공단 에어코리아 (경보 발령 · 실시간 측정)",
    color: DUST_MARK.color,
    icon: DUST_MARK.icon,
    rows: [
      { label: "미세먼지·초미세먼지 경보 발령", score: 7.0, note: "재난·사고 분류" },
      { label: "미세먼지·초미세먼지 주의보 발령", score: 5.0, note: "재난·사고 분류" },
      { label: "실시간 매우나쁨 (PM10 151+ · PM2.5 76+ ㎍/㎥)", score: 4.5, note: "미세먼지 분류" },
      { label: "실시간 나쁨 (PM10 81~150 · PM2.5 36~75 ㎍/㎥)", score: 3.5, note: "미세먼지 분류" },
      { label: "해제된 발령 · 지금은 나아진 지역", score: 3.0 },
    ],
    notes: [
      "주의보·경보는 시·도의 권역 단위로 발령돼요. 권역 경계 자료가 없어 지도 핀은 권역 이름으로 짐작한 대략 위치예요.",
      "실시간은 측정소의 1시간 등급 기준이에요. 같은 시·군·구의 측정소는 한 이슈로 묶고 가장 나쁜 측정소로 매기며, 2시간 넘게 나쁨 측정이 없으면 나아진 것으로 봐요. 확정 전 값이라 나중에 바뀔 수 있어요.",
    ],
  },
  {
    title: "지진",
    source: "기상청",
    color: QUAKE_MARK.color,
    icon: QUAKE_MARK.icon,
    rows: [
      { label: "국내 규모 6.0 이상", score: 9.5 },
      { label: "국내 규모 5.0 이상", score: 9.0 },
      { label: "국내 규모 4.0 이상", score: 8.5 },
      { label: "국내 규모 3.0 이상", score: 6.5 },
      { label: "국내 규모 3.0 미만", score: 4.5 },
      { label: "국외 규모 7.0 이상", score: 6.0, note: "지도에는 표시 안 함" },
      { label: "국외 규모 7.0 미만", score: 3.0, note: "지도에는 표시 안 함" },
    ],
  },
  {
    title: "도로 돌발상황",
    source: "한국도로공사(고속도로) · 국가교통정보센터(국도·지방도) · 경찰청 UTIC(시내 도로)",
    color: "#1D78A8",
    icon: "M5 16.5v-4.3l1.7-4.6A2 2 0 0 1 8.6 6.3h6.8a2 2 0 0 1 1.9 1.3L19 12.2v4.3Z M5.2 12.2h13.6 M7.6 14.4h1.6 M14.8 14.4h1.6 M6.8 16.5v2.2 M17.2 16.5v2.2",
    rows: [
      // 6.5 두 줄 사이에 5.5가 끼어 있던 것 → 기준표에서만 한 줄로 합침 (2026-12-08 사용자 요청). 점수 계산은 그대로
      { label: "교통사고 (추돌·화재·전복 등) · 도로 재난 (땅꺼짐·침수·산사태 등)", score: 6.5 },
      { label: "교통사고", score: 5.5 },
      { label: "낙하물·역주행·포트홀(도로 파손)", score: 4.5 },
      { label: "도로 기상 (강풍·강설·안개 등)", score: 4.0 },
      { label: "차량 고장 등 그 밖의 돌발", score: 3.5 },
      { label: "종료된 고속도로 상황", score: 3.0 },
      { label: "공사·홍보 안내, 일상 정체", score: null, note: "표시하지 않음" },
    ],
  },
];

export const GUIDE_HOT_THRESHOLD = HOT_THRESHOLD;

/** 설명 창에서 점수를 구간별 색으로 보여주기 위한 구간 (높은 순) */
export const SCORE_TIERS = [
  { min: HOT_THRESHOLD, label: "HOT ISSUE", bg: "#D24A12", fg: "#ffffff", ring: "#D24A12" },
  { min: 6.5, label: "높음", bg: "#FBE4CF", fg: "#9A4A0C", ring: "#F0C49A" },
  { min: 4.5, label: "보통", bg: "#DCEBF6", fg: "#1E5A86", ring: "#B5D2EA" },
  { min: 0, label: "낮음", bg: "#ECEFF3", fg: "#5D6878", ring: "#D5DBE3" },
] as const;

export function tierOf(score: number) {
  return SCORE_TIERS.find((t) => score >= t.min) ?? SCORE_TIERS[SCORE_TIERS.length - 1];
}
