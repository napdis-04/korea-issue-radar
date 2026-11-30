// 화면의 "점수 기준" 설명 창에 보여줄 표. 클라이언트·서버 공용.
// ⚠️ 실제 점수 규칙은 src/lib/official.ts. 규칙을 바꾸면 이 표도 바꿀 것
//    (scripts/selftest-view.ts 의 "점수 기준표" 테스트가 둘이 어긋나면 실패한다).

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
  rows: GuideRow[];
  notes?: string[];
}

export const SCORE_GUIDE: GuideSection[] = [
  {
    title: "긴급재난문자",
    source: "행정안전부",
    rows: [
      { label: "위급재난 문자", score: 9.5, note: "공습·전쟁 등 최고 단계" },
      { label: "긴급재난 문자", score: 9.0, note: "대피 명령, 큰 산불 등" },
      { label: "안전안내 · 지진", score: 7.0 },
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
      "같은 시·군·구에서 6시간 안에 이어진 같은 종류의 문자는 한 이슈로 묶고, 내용이 다른 문자가 더해질 때마다 +0.2점 (최대 +0.6점).",
      "안전안내 문자는 묶여도 8.4점을 넘지 않아요 (핫이슈는 위급·긴급 문자와 경보 수준만).",
    ],
  },
  {
    title: "기상특보",
    source: "기상청",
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
    title: "지진",
    source: "기상청",
    rows: [
      { label: "국내 규모 5.0 이상", score: 9.5 },
      { label: "국내 규모 4.0 이상", score: 8.5 },
      { label: "국내 규모 3.0 이상", score: 6.5 },
      { label: "국내 규모 3.0 미만", score: 4.5 },
      { label: "국외 규모 7.0 이상", score: 6.0, note: "지도에는 표시 안 함" },
      { label: "국외 규모 7.0 미만", score: 3.0, note: "지도에는 표시 안 함" },
    ],
  },
  {
    title: "도로 돌발상황",
    source: "한국도로공사(고속도로) · 국가교통정보센터(국도·시내 도로)",
    rows: [
      { label: "교통사고 (추돌·화재·전복 등)", score: 6.5 },
      { label: "교통사고", score: 5.5 },
      { label: "도로 재난 (땅꺼짐·침수·산사태 등)", score: 6.5 },
      { label: "낙하물·역주행", score: 4.5 },
      { label: "도로 기상 (강풍·강설·안개 등)", score: 4.0 },
      { label: "차량 고장 등 그 밖의 돌발", score: 3.5 },
      { label: "종료된 고속도로 상황", score: 3.0 },
      { label: "공사·홍보 안내, 일상 정체", score: null, note: "표시하지 않음" },
    ],
  },
];

export const GUIDE_HOT_THRESHOLD = HOT_THRESHOLD;
