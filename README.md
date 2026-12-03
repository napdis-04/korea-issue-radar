# KOREA ISSUE RADAR

실시간 재난·안전 이슈 지도. 공식 기관 7곳의 데이터 9종을 AI 없이 자동으로 모아,
**이슈 지도**와 **재난 통계**로 중요한 것부터 한눈에 보여 줍니다.

- 사이트: https://korea-issue-radar.vercel.app
- 첫 화면 `/` · 지도와 통계 `/radar` · 데이터 수집 현황 `/status`

## 화면

- **이슈 지도:** 전국 레이더 지도, 분류별 핀, 지역을 누르면 그 지역 이슈만, 일반·위성·어두운 지도
- **실시간 타임라인:** 중요도순/시간순, 원문(재난문자 등)을 바꾸지 않고 그대로 표시
- **재난 통계:** 오늘·최근 7일·30일·전체 기간별 분류·기관·지역·유형 순위, 일별·시간대별 추이, 위험 점수 분포
- **휴대폰:** 지도를 화면 가득, 목록은 아래에서 끌어 올리는 서랍

중요도 점수는 규칙으로 매깁니다 (화면의 "점수 기준"에서 표 확인). 8.5점 이상은 HOT ISSUE.

## 실행

```bash
npm install
cp .env.example .env.local   # 키 채우기
npm run dev                  # http://localhost:3000
npm run collect              # 전체 수동 수집 (npm run collect -- disaster weather 처럼 일부만도 가능)
npm run typecheck && npm run lint && npm run selftest
```

## 구조

```
src/
  app/            첫 화면, /radar, /status, API (briefing · stats · collector-status)
  components/     RadarApp(전체 상태) · TopBar · Sidebar(타임라인) · map/ · stats/ · landing/
  lib/
    collectors/   출처별 수집기 (재난문자, 기상특보, 지진, 홍수, 미세먼지, 대기질, 고속도로, 국도, 도시 교통)
    official.ts   원문 → 이슈 묶기·분류·점수 규칙
    briefing.ts   날짜별 이슈 목록 (지도·타임라인)
    stats.ts      재난 통계 집계
    store.ts      Supabase 저장
scripts/          수집 실행, 행정구역 경계·좌표 만들기, 자체 테스트
supabase/         DB 테이블 (migrations)
```

## 수집 방식

- 재난문자·기상특보·지진: 사이트 방문 시 + 운영 PC 1시간마다 + GitHub Actions 예약 실행(GitHub 사정상 5분 예약이 하루 몇 번만 실행됨)
- 홍수·미세먼지·대기질·고속도로: 사이트 방문 시 새로 수집
- 국도 돌발(ITS)·도시 교통(UTIC): 국내 회선에서만 열려 운영 PC가 1시간마다 수집

## 데이터 출처

- 긴급재난문자: 행정안전부, 재난안전데이터공유플랫폼 (공공누리 제3유형, 변경금지 — 원문 그대로 표시)
- 기상특보·지진정보: 기상청, 공공데이터포털
- 홍수예보: 환경부 홍수통제소, 한강홍수통제소 오픈 API
- 미세먼지 경보·대기오염정보: 한국환경공단 에어코리아, 공공데이터포털
- 고속도로 돌발: 한국도로공사 고속도로 공공데이터 포털
- 국도 돌발상황: 국토교통부 국가교통정보센터
- 도시 교통: 『경찰청 도시교통정보센터(UTIC)』 제공 교통정보
- 지역 위치: 통계청 SGIS 행정동 경계 (공공누리 제1유형) · [vuski/admdongkor](https://github.com/vuski/admdongkor) (CC BY 4.0)
- 지도: © OpenStreetMap contributors, Esri 위성 사진
