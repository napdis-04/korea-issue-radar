# KOREA ISSUE RADAR — 작업 인수인계 문서

작성일: 2026-11-28 · 프로젝트 경로: `C:\Users\a0104\korea-issue-radar`

---

## 1. 서비스 개요

한국형 실시간 이슈 지도 + AI 마인드맵 웹.
뉴스 중 파급력이 큰 핫이슈만 골라 **지도(위치)** 와 **마인드맵(인과관계)** 으로 보여준다.

- 지도 뷰(기본): 카테고리별 아이콘 핀, 중요도 8.5점 이상은 파동(Pulse) 애니메이션, 지도 영역 ↔ 우측 피드 연동
- 마인드맵 뷰: 오늘의 브리핑 → 카테고리 → 이슈 계층, 이슈 간 인과관계 화살표 + 사유 라벨
- 우측 사이드바: 시간순/중요도순 피드, 클릭 시 AI 3줄 요약 + 기사 수 + 원문 링크
- 상단 바: 핫이슈만 보기(8.5+), 카테고리 필터, 날짜 아카이브
- 카테고리 5종: 긴급재난/사고(disaster), 집회/교통통제(rally), 안보/외교(security), 경제/산업(economy), 정치/정책(politics)

## 2. 기술 스택 (설치된 실제 버전)

| 영역 | 사용 기술 |
|---|---|
| 프레임워크 | Next.js 16.4 (App Router, TypeScript, `src/` 디렉터리) |
| 스타일 | Tailwind CSS 4.3 (`globals.css`의 `@theme` 토큰) |
| 지도 | react-kakao-maps-sdk 1.2 (카카오 키 있을 때) / Leaflet + react-leaflet 5 (키 없을 때 OSM 대체 지도) |
| 마인드맵 | @xyflow/react (React Flow) 13.0 |
| AI (예정) | Gemini 2.5 Flash, Structured Output JSON |
| DB (예정) | Supabase (PostGIS는 필요할 때 도입, 초기엔 위경도 범위 조회로 충분) |
| 배포/스케줄 (예정) | Vercel + GitHub Actions 크론 (Vercel 무료 크론은 하루 1회라 수집은 Actions로) |
| 런타임 | Node.js v26 LTS (winget으로 `C:\Program Files\nodejs`에 설치) |

## 3. 진행 단계

- [x] **1단계 — MVP 화면 (완료, 사용자 확인 완료 "바꿀 부분 없음")**
  - 가상 샘플 데이터(11/26~11/28)로 지도·마인드맵·피드·상세 패널·필터·날짜 아카이브 전부 동작
  - `GET /api/briefing?date=YYYY-MM-DD` API 라우트
  - `npx tsc --noEmit`, `npx eslint src` 통과, 브라우저에서 동작 확인
- [x] **2단계-1차 — 국내 공식 데이터 수집 (코드 완료, 실제 키 연결 테스트 대기)** → 아래 13장 참고
- [ ] ~~2단계 — 데이터 파이프라인~~ (아래 원안은 변경됨: 네이버 뉴스 검색 API는 사용하지 않음. 뉴스/RSS·BIG Kinds는 라이선스 확인 후 별도 단계)
  1. 네이버 뉴스 검색으로 수집
  2. 동일 사건 기사 군집화 → 기사 수 산출, 단신/가십 제외
  3. Gemini로 중요도(1~10) 채점, 3줄 요약, 장소명 추출(전국 이슈는 null), 이슈 간 relations 추출 → JSON
  4. 카카오 로컬 REST API로 장소명 → 위경도
  5. Supabase 저장, `src/lib/briefing.ts` 내부를 Supabase 조회로 교체
- [ ] **3단계** — 공공데이터(재난문자·기상특보·교통) 연동, GitHub Actions 스케줄(10~30분 주기), Vercel 배포

## 4. 폴더 구조

```
src/
  app/
    layout.tsx               Pretendard 폰트(CDN), lang="ko"
    page.tsx                 서버 컴포넌트: 최신 브리핑 로드 → RadarApp
    globals.css              색상 토큰, 지도 핀/파동 애니메이션 CSS
    api/briefing/route.ts    GET /api/briefing?date=YYYY-MM-DD
  lib/
    types.ts                 Issue / DailyBriefing / IssueRelation / MapBounds, HOT_THRESHOLD=8.5
    briefing.ts              데이터 접근 계층 (현재 mock → 2단계에서 Supabase로 교체)
    categories.ts            카테고리 라벨·색상·아이콘 path
    format.ts                시간/날짜 포맷, 지도 영역 판정, 핀 HTML 생성(카카오·Leaflet 공용)
  data/mock.ts               가상 샘플 데이터 (실제 사건 아님, 언론사·링크도 가짜)
  components/
    RadarApp.tsx             전체 상태: 뷰, 핫이슈 필터, 카테고리, 정렬, 선택, 지도 영역
    TopBar.tsx               로고, 뷰 전환, 카테고리 칩, 핫이슈 토글, 날짜 선택
    Sidebar.tsx              타임라인 피드 + 상세 패널(AI 요약, 연관 이슈, 원문)
    CategoryIcon.tsx         아이콘, 점수 배지
    map/MapView.tsx          카카오 키 유무로 지도 선택 + 범례
    map/KakaoMapView.tsx     카카오맵 (CustomOverlayMap 핀, onIdle로 영역 전달)
    map/LeafletMapView.tsx   OSM 대체 지도 (divIcon 핀, moveend로 영역 전달)
    mindmap/MindMapView.tsx  방사형 레이아웃 계산, 선택 시 연관 노드만 강조
    mindmap/nodes.tsx        브리핑/카테고리/이슈 커스텀 노드
    mindmap/FloatingEdge.tsx 노드 경계 기준 엣지, 인과관계는 곡선 점선 + 화살표 + 라벨
```

## 5. 핵심 데이터 타입 (`src/lib/types.ts`)

Gemini 출력 스키마와 Supabase 테이블은 이 구조를 그대로 따를 예정.

```ts
type Category = "disaster" | "rally" | "security" | "economy" | "politics";

interface Issue {
  id: string;                 // 예: "20261128-06"
  date: string;               // KST YYYY-MM-DD
  title: string;
  category: Category;
  score: number;              // 1~10, 소수 1자리
  summary: [string, string, string];
  articleCount: number;
  sources: { title: string; press: string; url: string }[];
  location: { name: string; lat: number; lng: number } | null;  // 전국 이슈는 null
  publishedAt: string;        // ISO 8601, +09:00
}

interface IssueRelation { from: string; to: string; label: string; }  // 인과관계/파급효과
interface DailyBriefing { date: string; headline: string; issues: Issue[]; relations: IssueRelation[]; }
```

## 6. 환경 변수 (`.env.local`, git 제외)

키 값은 채팅에 붙이지 않고 사용자가 `.env.local`에 직접 입력한다. 현재 모두 비어 있다.
템플릿은 `.env.example`.

| 변수 | 용도 | 발급처 |
|---|---|---|
| `NEXT_PUBLIC_KAKAO_MAP_KEY` | 카카오맵 JS 키 (비면 OSM 대체 지도) | developers.kakao.com, 앱 키 화면. Web 플랫폼에 `http://localhost:3000` 등록 필수 |
| `KAKAO_REST_API_KEY` | 카카오 로컬 Geocoding | 같은 카카오 앱의 REST API 키 |
| `NAVER_CLIENT_ID` | 네이버 검색 (API HUB Client ID / API 키 ID) | 네이버 클라우드 플랫폼 → NAVER API HUB |
| `NAVER_CLIENT_SECRET` | 네이버 검색 (API HUB Client Secret / API 키) | 위와 같음 |
| `GEMINI_API_KEY` | AI 채점·요약 | aistudio.google.com/apikey |
| `SUPABASE_URL` | DB | Supabase Project Settings → API (지역: Seoul 권장) |
| `SUPABASE_SERVICE_ROLE_KEY` | DB 서버용 관리자 키 (외부 노출 금지) | 위와 같음 |

## 7. ⚠️ 중요: 네이버 검색 API 변경 사항

- 검색 API는 **네이버 개발자센터 → NAVER API HUB(네이버 클라우드 플랫폼)** 로 이관됨.
  (블로그 정리 기준: 2026-07-31 개발자센터 신규 검색 앱 등록 차단, 2027-06-30 개발자센터 검색 API 종료 예정)
- 기존 개발자센터 Client ID/Secret은 API HUB에서 사용 불가.
- 신청 순서: NCP 가입 → 콘솔 Application Services → NAVER API HUB → 이용약관 동의 → 검색 API 구독 → Application 등록 → [인증 정보]에서 Client ID/Secret 확인
- **호출 방식 (코드 작성 시 이 방식으로):**
  - URL: `https://naverapihub.apigw.ntruss.com/search/v1/news`
  - 헤더: `X-NCP-APIGW-API-KEY-ID: <NAVER_CLIENT_ID>`, `X-NCP-APIGW-API-KEY: <NAVER_CLIENT_SECRET>`
  - (구 방식 `openapi.naver.com/v1/search/news.json` + `X-Naver-Client-Id` 헤더는 사용하지 않음)
- 요금: 블로그 기준 "현재 한시적 무료, 유료화 전 사전 공지". 공식 확인 필요.
- 참고 문서: https://api.ncloud-docs.com/docs/naver-api-hub-search-news , https://guide.ncloud-docs.com/docs/apihub-application
- 뉴스 검색 결과는 제목·짧은 설명·링크만 제공(본문 없음) → AI 요약은 여러 기사의 제목+스니펫을 묶어서 생성.

## 8. 개발 시 주의사항 (실제로 겪은 것)

- **Node PATH:** PowerShell 세션에 따라 `node`가 안 잡힐 수 있음 → `$env:Path = "C:\Program Files\nodejs;" + $env:Path` 먼저 실행.
- **Next.js 16은 학습 데이터와 API가 다를 수 있음:** 프로젝트의 `AGENTS.md` 지시대로 `node_modules/next/dist/docs/`를 먼저 확인할 것.
- **React Flow 13은 OS 다크모드를 따라 배경이 검게 나옴** → `<ReactFlow forceColorMode="light">` 사용 (`colorMode` prop은 v13에 없음). `globals.css`에도 `:root { color-scheme: light; }`.
- **CARTO 지도 타일은 이제 API 키가 필요** → 대체 지도는 `tile.openstreetmap.org` + CSS 필터로 톤 다운.
- `ssr: false` dynamic import는 Client Component 안에서만 가능 (RadarApp에서 지도/마인드맵 로드).
- React Flow 저작권 표시(attribution)는 숨기지 않음.

## 9. 디자인 원칙 (사용자 취향)

- 고급스럽고 전문적인 느낌, **미드톤 라이트 테마** (배경 `#E3E8EF`, 패널 `#F7F9FC`)
- 메인 강조색 하나(네이비 `#1F2A44`), 핫이슈만 주황 `#D24A12`
- 이모지·장난감 같은 아이콘 금지 → 얇은 라인 SVG 아이콘
- 사용자와는 한국어로, 쉬운 설명으로 소통

## 10. 알려진 개선 과제

- 전국이 보이는 축척에서 서울 핀들이 겹침 → 실제 데이터 연결 시 클러스터링 검토
- 마인드맵에서 가까운 노드 사이 엣지 라벨 겹침 → 레이아웃 개선 여지
- git: 저장소만 초기화된 상태, 아직 커밋 없음

## 11. 실행 방법

```bash
cd C:\Users\a0104\korea-issue-radar
npm install
npm run dev      # http://localhost:3000
```

## 12. 바로 다음 할 일

1. 사용자가 `.env.local`에 키 입력 (네이버 API HUB 신청 진행 중)
2. 키 입력 여부만 확인(값은 보지 않음) → 각 API 연결 테스트
3. 2단계 파이프라인 구현 시작 (네이버 키가 늦어지면 Gemini·카카오 부분 먼저)

---

## 13. 국내 공식 데이터 수집 시스템 (2026-11-28, 1차 구현)

사용자 지시서 기준. **화면(지도·마인드맵·피드)은 아직 샘플 데이터 그대로**이며, 수집 데이터를 화면에 연결하는 것은 다음 단계(승인 후).

### 출처와 확인된 사양
| provider | 출처 | 형식/인증 | 좌표 | 이용조건 |
|---|---|---|---|---|
| `safetydata_sms` | 재난안전데이터공유플랫폼 `https://www.safetydata.go.kr/V2/api/DSSP-IF-00247` | JSON, `serviceKey` | 없음(지역명만) | 공공누리 3유형(출처표시·**변경금지**) → 본문 원문 그대로, Gemini 전달 금지 |
| `utic_incident` | UTIC `http://www.utic.go.kr/guide/imsOpenData.do?key=` | XML, **키 + 신청 IP 인증** | `locationDataX/Y` (WGS84 추정, 국내 범위 밖은 null) | 『경찰청 도시교통정보센터(UTIC)』 출처 표기 의무, 목적 외 사용 금지 |
| `kma_warning` | 공공데이터포털 `https://apis.data.go.kr/1360000/WthrWrnInfoService/getWthrWrnMsg` (stnId=108) | JSON, `serviceKey` | 없음(특보구역명만) | 공공누리 1유형(출처표시) |

- 실제 서버 접속 확인 완료(가짜 키로 호출 → 세 곳 모두 "등록되지 않은 키" 응답을 정상 처리).
- ✅ 기상특보(kma_warning): 2026-11-29 실제 키로 수집 + Supabase 저장 확인 (t2·t3의 "(n) 특보명 : " 머리말 제거 처리).
- ✅ 재난문자(safetydata_sms): 2026-11-30 실제 키로 확인. `crtDt`=그 날짜 이후 전체(전날부터 조회 시 약 20건), 필드명 파서와 일치, `CRT_DT` KST→UTC 변환 정상. Supabase 저장 1차 신규 20 → 2차 갱신 20(중복 없음).
- ⚠️ UTIC 좌표계는 **실제 키로 응답을 받아 확정해야 함**.
- 결정 사항: UTIC 는 IP 인증 때문에 GitHub Actions 에서 수집하지 않음(이 PC에서 수동 테스트만). 고정 IP 서버 결정 시 추가.
- 결정 사항: GitHub 저장소는 **공개**(무료 실행시간 무제한) + 5분 스케줄. 키는 GitHub Secrets.

### 파일
- `src/lib/collectors/{types,http,disaster,traffic,weather,index}.ts` — 수집·검증(zod)·정규화, 키 마스킹, 타임아웃/재시도
- `src/lib/time.ts` — KST 문자열 → UTC ISO (해석 불가 시 null)
- `src/lib/store.ts` — Supabase upsert(`provider, external_id` 고유), 수집 로그, 상태 조회
- `supabase/migrations/0001_raw_events.sql` — `raw_events`, `collection_logs` (RLS 켜짐, service_role 전용)
- `scripts/collect.ts` — `npm run collect [-- disaster|traffic|weather] [--dry-run] [--trigger=schedule]`
- `scripts/selftest.ts` — `npm run selftest` (키 없이 11개 테스트: 정규화, 시간 변환, 마스킹, 중복 방지, 오류 시 데이터 보존)
- `src/app/api/admin/collector-status/route.ts` — `Authorization: Bearer <ADMIN_STATUS_TOKEN>` 필요
- `.github/workflows/collect.yml` — 5분 cron, disaster + weather

### 저장 원칙
- 검증 통과 데이터만 upsert, **삭제 코드 없음**. API 오류·형식 오류 시 DB 미변경 + 실패 로그만 기록.
- `collected_at` = 최초 수집 시각(갱신 시 유지), `last_seen_at` = 마지막 확인 시각, `source_latest_at`(로그) = 응답 내 최신 출처 시각 → API 지연과 Actions 지연 구분.
- 환경 변수: `SAFETYDATA_SERVICE_KEY`, `UTIC_API_KEY`, `DATA_GO_KR_SERVICE_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_STATUS_TOKEN`(자동 생성됨). Naver/Gemini/Kakao REST 변수는 제거함.

### 남은 작업
1. 사용자: 키 3종 + Supabase 발급, SQL 실행, GitHub 저장소 생성
2. 실제 키로 `npm run collect -- --dry-run` → 응답 필드 확정 후 필요 시 파서 보정
3. Supabase 저장·중복 방지·오류 보존을 실제 DB로 재확인
4. GitHub Secrets 등록 후 Actions 수동 실행으로 확인
5. (다음 단계, 승인 필요) raw_events → 화면 Issue 변환, 출처 표기 UI

### 진행 기록 (2026-11-29)
- Supabase 프로젝트 `korea-issue-radar` (Free, Seoul `ap-northeast-2`) 생성. 같은 조직의 기존 `napdis-04's Project`(Sydney)는 건드리지 않음 → 무료 활성 프로젝트 2/2.
- 프로젝트 생성 시 "Grant API access to new tables automatically" 꺼짐 → SQL 에 service_role 전용 grant 명시 (delete 권한 없음).
- `0001` + `0002_last_seen_db_clock.sql` 실행 완료. 0002: `last_seen_at` 도 DB 시계로 기록 (이 PC 시계가 DB보다 약 45초 느려 순서가 뒤집혔던 문제).
- 실제 DB 검증 완료 (기상특보): 1차 신규 26 → 2차 신규 0/갱신 26, 잘못된 키로 실패 시 기존 26건 유지 + 실패 로그, 키 없는 REST 접근 401, 상태 API 정상·키 미노출.
- 남은 키: UTIC(선택). 재난문자 키는 2026-11-30 입력·검증 완료.
- 2026-11-30: 공개 저장소 https://github.com/napdis-04/korea-issue-radar 생성·push, Secrets 4종 등록(`SAFETYDATA_SERVICE_KEY`, `DATA_GO_KR_SERVICE_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`). gh 로그인에 `workflow` 권한 추가함.

---

## 14. 화면을 실제 공식 데이터로 전환 (2026-11-30, 사용자 승인)

샘플 데이터(`src/data/mock.ts`)는 **삭제**. DB 연결이 안 되면 화면에 "데이터베이스에 연결할 수 없습니다"만 표시한다 (사용자 결정: 실제 데이터만).

### 흐름
`raw_events` (Supabase) → `src/lib/briefing.ts` (KST 하루 범위 조회) → `src/lib/official.ts` (분류·점수·묶기) → `Issue[]` → 화면
- `page.tsx`: `connection()` + `Suspense` 로 매 요청 DB 조회 (cacheComponents 사용 중이라 force-dynamic 대신 이 방식)
- `GET /api/briefing[?date=]` → `{ dates, briefing }`. 화면은 2분마다 자동 새로고침 (탭이 안 보일 땐 건너뜀). 오늘 화면이면 자정 넘어 새 날짜로 자동 전환.

### 규칙 (AI 없음, `src/lib/official.ts`)
- 재난문자 점수: 위급재난 9.5 / 긴급재난 9.0 / 안전안내는 종류별 4~7 (지진 7, 화재·산불·붕괴 등 6.5, 정전·수도 5.5 …), 해제·복구 3.5, 예방·홍보 2.0(기본 숨김), `(TEST ALERT)` 시험 발송 3.0. 안전안내는 묶여도 8.4 상한 (핫이슈 아님).
- 기상특보 점수: 경보 8.5 (태풍 9.0, 바다 풍랑경보 7.0) / 주의보 5.5 / 해제예고 4.0 / 해제 3.0.
- 분류: 민방공·군 훈련 → 안보, 집회·마라톤·축제·교통통제·열차 장애 → 집회/교통, 나머지 → 재난/사고.
- 묶기: 같은 시·군·구 + 같은 종류 + 6시간 이내 연속 → 한 이슈 (원문은 각각 그대로 보관, 최신순).
- 11월 실제 문자 498건으로 확인: 지역 좌표 실패 0건. 오판 사례(“복구 완료 시까지”, “정상화 즉시 재안내”, 수도 안내의 예방 오판)는 고치고 테스트에 넣음.

### 지역 좌표 (`src/lib/regions.ts`, `src/data/regions.json`)
- 외부 API 없음. vuski/admdongkor ver20261001 행정동 경계(CC BY 4.0, 원출처 통계청 SGIS 공공누리 1유형)에서 읍면동·시군구·시도 중심점 4,336개를 계산해 저장 (238KB, 서버 전용).
- 재생성: GeoJSON 내려받은 뒤 `node --import tsx scripts/build-regions.ts <HangJeongDong_verYYYYMMDD.geojson>` — 행정구역 개편 시 새 버전으로 다시 실행.
- 옛 이름(강원도, 전라남도, 광주광역시 등)은 별칭표로 현재 이름에 연결. 2026 개편명(전남광주통합특별시, 인천 서해구·제물포구·영종구·검단구)은 원자료에 이미 있음.
- 기상특보 구역: "강원도(동해평지, …)" → 시·군·구 매칭, 바다 구역은 지도에 안 찍음. 여러 지역이 반경 100km 넘게 흩어지면 핀 없이 피드에만.

### 출처 표기 (`src/lib/sources.ts`)
상세 패널에 출처·이용조건 표시. 재난문자는 공공누리 3유형(변경금지) → 본문은 자르거나 고치지 않고 표시 (카드의 2줄 말줄임은 CSS 표시만). 제목은 지역+종류로 우리가 만든 문구.

### 테스트
`npm run selftest` = 기존 수집 11개 + 화면 변환 4개 (`scripts/selftest-view.ts`).

### 남은 일 / 아이디어
- 마인드맵은 분류별 중요도 상위 8건만 그림 (많으면 겹침). 인과관계 화살표는 AI 단계에서.
- 과거 아카이브 채우기: 재난문자 API 는 `crtDt` 로 과거 조회 가능 (11월 1일~ 약 500건) → 한 번 가져오기(backfill) 하면 날짜 선택이 풍부해짐. 승인 후 진행.
- 배포(Vercel) 전 `next build` 확인 필요.

## 15. 인터넷 공개 준비 (2026-11-30, 사용자 부재 중 진행)

- 배포 절차는 `DEPLOY.md` (Vercel 가입·GitHub 연결·환경 변수 입력은 사용자 승인/직접 입력 필요라 남겨둠).
- 해둔 것: DB 조회 메모리 캐시(오늘 60초·지난 날 10분, `src/lib/briefing.ts`), `vercel.json` 서울 리전, 보안 헤더(`next.config.ts`), `src/app/error.tsx`(`retry` 사용 — Next 16 방식), 메타데이터·viewport, 모바일 레이아웃(지도 위/타임라인 아래, 카테고리 칩 가로 스크롤), 개발용 OSM 안내 문구는 development 에서만 표시.
- 확인: `next build` 통과, `next start` 로 운영 모드 확인 (헤더 적용, `/api/admin/collector-status` 토큰 없으면 401).
- Vercel 에는 `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` 만 필수. 수집 키는 GitHub Actions 쪽에만 있으면 됨.

## 16. Vercel 배포 완료 (2026-11-30)

- 운영 주소: **https://korea-issue-radar.vercel.app** (Vercel 팀 `dgx10`, 프로젝트 `korea-issue-radar`, 서울 `icn1`)
- 환경 변수(Production): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`. 테스트로 넣은 `TEST_PROBE_DO_NOT_USE`(값 "x") 는 Vercel 이 삭제에 사용자 승인을 요구해 남아 있음 → 대시보드에서 지우면 됨.
- 배포 방법(현재): 이 PC에서 `vercel deploy --prod` (CLI 68, `%APPDATA%\npm`). `.vercelignore` 로 `.env*` 업로드 차단.
- GitHub 자동 배포는 아직 미연결: Vercel GitHub App 에 저장소 접근 허용 후 `vercel git connect`.
- Claude Code 용 `vercel-plugin` 설치됨 (재시작 후 `/mcp` 에서 vercel 인증 시 MCP 사용 가능).

## 17. 과거 데이터 채우기 (2026-11-30)

- `npm run collect -- disaster weather --since=YYYYMMDD` 추가. 이미 있는 건 갱신만 (중복 없음).
- 실행 결과: 재난문자 11/1~ 504건 (신규 478), 기상특보 44건 신규.
- **기상특보 API 는 오늘 기준 6일 전까지만 조회 가능** (그 이전 요청은 오류 99) → 수집기가 자동으로 6일 전으로 자름. 그래서 11/24 이전 날짜는 재난문자만 있음.
- 재난문자 과거 채우기는 최대 5,000건(50페이지).
- 같은 날 GitHub ↔ Vercel 자동 배포 연결 완료 (`vercel git connect`). `master` push → 자동 배포.

## 18. 지진·도로 돌발상황 추가 (2026-11-30)

### 도로 돌발상황 (국가교통정보센터 ITS) — 운영 중
- 키: `ITS_API_KEY` (its.go.kr 오픈데이터, **월 1,000건 운영용**, 서비스 "돌발상황정보"). GitHub Secret 등록됨.
- `src/lib/collectors/its.ts` → `https://openapi.its.go.kr:9443/eventInfo` 전국 범위 1회 호출 = 전국 진행 중 돌발상황 전체(약 150건). 재시도 안 함(한도 보호).
- 별도 워크플로 `.github/workflows/collect-its.yml` 매시 23분 (월 744건). 5분 수집과 분리.
- 화면: 공사·영업중단 안내·일상 정체는 제외(실측 158건 중 약 85%). 교통사고 5.5(화재·전복 6.5), 땅꺼짐 등 재난 6.5, 강풍·기상 4.0, 고장 3.5(집회/교통), 낙하물 4.5.
- 장기 공사가 몇 달 전 날짜로 들어오므로 날짜 목록 계산에서는 ITS 제외 (`DATE_PROVIDERS`).
- DB: `0004_its_incident.sql` 실행 완료 (Supabase SQL Editor).

### 지진 (기상청 지진정보 조회서비스) — 코드 준비, API 동기화 대기
- 공공데이터포털 활용신청 승인 완료, 키는 `DATA_GO_KR_SERVICE_KEY` 와 동일 (`EARTHQUAKE_SERVICE_KEY` 비우면 자동 사용).
- 2026-11-30 기준 호출 시 아직 "등록되지 않은 서비스키"(동기화 대기). `0003_kma_earthquake.sql` 실행 완료.
- `src/lib/collectors/earthquake.ts` 는 공식 문서 필드 기준 → **실제 응답 받은 뒤 확인하고 collect.yml 에 `earthquake` 추가**할 것.
- 점수: 국내 규모 5.0+ 9.5, 4.0+ 8.5, 3.0+ 6.5, 그 미만 4.5 / 국외 3.0 (7.0+ 6.0, 지도 표시 안 함).

## 19. 방문 시 수집 (2026-11-30) — GitHub 예약 실행이 안 돌아서 추가

- GitHub Actions `schedule` 이 저장소 생성 후 수 시간째 한 번도 실행되지 않음(수동 실행은 성공). 원인 불명 → 보조 장치 추가.
- `src/lib/refresh.ts`: 페이지 요청·`/api/briefing`(화면이 2분마다 호출) 때 `after()` 로 응답 뒤 수집. `collection_logs` 마지막 시도 기준 재난문자·기상특보 5분, 도로 돌발 60분 지나면 실행(trigger `api`). 인스턴스당 1분에 한 번만 확인.
- Vercel Production 환경 변수에 `SAFETYDATA_SERVICE_KEY`, `DATA_GO_KR_SERVICE_KEY`, `ITS_API_KEY` 추가 (사용자 승인).
- 한계: 아무도 사이트를 안 보면 수집 안 됨 → GitHub 예약이 살아나면 그쪽이 채움.

## 20. 분류 정리 (2026-11-30, 사용자 결정)

- 사이트 목적 = "어디서" 일어났는지 지도에 보여주기 → **위치 없는 경제·산업, 정치·정책 분류 삭제**. 해외 여행경보도 넣지 않음.
- 분류 4개: 재난·사고(빨강 △) / 집회·행사(주황 깃발) / **교통(파랑 자동차, 새로 분리)** / **안보·군사(초록 방패+계급장, 구 "안보·외교")**.
- 교통: 교통사고, 차량 고장·낙하물, 도로 기상, 일반 도로 통제, 열차·지하철 장애. 집회·행사: 집회·행진, 마라톤·축제, 인파 혼잡.
- 안보·군사: 재난문자의 민방공, 군 훈련, 북한 관련(오물풍선·GPS 교란). 이들은 예방 문자로 숨기지 않음.
- 다음 후보(위치 있음): 지진(키 동기화 대기), 미세먼지·오존 경보(에어코리아), 홍수 예·경보.

## 21. 마지막 수집 시각 표시 / ITS 클라우드 차단 (2026-11-30)

- 상단 "업데이트 HH:MM"(화면 생성 시각) → **"마지막 수집 HH:MM"** (재난문자·기상특보 중 최근 성공 수집). 15분 넘게 지나면 주황색 + "n분 전". 마우스를 올리면 출처별 시각. `getLastCollected()` 30초 캐시.
- **ITS 돌발상황 API 는 클라우드에서 접속 불가**: Vercel(서울)·GitHub Actions 모두 `fetch failed`(10초). 이 PC 에서는 성공. → 방문 수집 목록에서 ITS 제외, `collect-its.yml` 워크플로 비활성화(disabled_manually).
- 도로 돌발 데이터를 계속 받으려면 국내 회선 PC/서버에서 `npm run collect -- its` 를 1시간마다 실행해야 함 (예: 이 PC 의 작업 스케줄러 — 사용자 승인 필요).

## 22. 이 PC 작업 스케줄러로 도로 돌발 수집 (2026-11-30, 사용자 승인)

- 작업: `KoreaIssueRadar\CollectRoadIncidents` — 매시 23분, `wscript.exe scripts\windows\collect-local.vbs`(창 숨김) → `collect-local.cmd` → `npm run collect -- its --trigger=schedule`.
- 기록: `logs\collect-local.log` (git 제외). PC 가 켜져 있고 로그인된 동안만 실행.
- 공개 사이트는 DB 를 읽기만 하므로 Vercel 이 ITS 에 직접 연결할 필요 없음.
- 지우기: `schtasks /Delete /TN "KoreaIssueRadar\CollectRoadIncidents" /F`
- UTIC 키가 오면 같은 cmd 에 `traffic` 수집기를 추가하면 됨.

## 23. 고속도로 돌발 (한국도로공사) — PC 꺼져도 수집 (2026-11-30)

- 국토교통부 돌발상황정보(data.go.kr 15040465)는 활용신청 없이 ITS 로 "바로가기"만 있는 LINK 형 → ITS 와 같음(클라우드 차단).
- **한국도로공사 `https://data.ex.co.kr/openapi/burstInfo/realTimeSms`** (키 `EX_API_KEY`, data.ex.co.kr 에서 이메일로 즉시 발급): GitHub 러너에서 연결 성공 확인 → 클라우드 수집 가능.
- 응답 `realTimeSMSList`, 한 페이지 최대 99건(전체 약 165건 → 2회 호출). 좌표 `latitude`/`altitude`(=경도). 좌표 없는 건 피드만.
- 화면: 이벤트/홍보·작업·정체 제외, 사고 5.5(추돌·화재 6.5), 강풍·강설 등 4.0, 종료 3.0(해제 표시). 모두 "교통" 분류.
- 중복 방지: 그날 한국도로공사 자료가 있으면 ITS 의 `type=고속도로` 는 화면에서 뺌 (ITS 는 국도·지방도·시군도 담당).
- 수집: 방문 시 10분 간격(`refresh.ts`), GitHub `collect.yml` 에 `expressway` 추가, Vercel·GitHub Secret 에 `EX_API_KEY` 등록. DB `0005_ex_incident.sql` 실행 완료.

## 24. 지진정보 연결 완료 (2026-11-30)

- 기상청 지진정보 조회서비스가 실제로 동작함 (키 = `DATA_GO_KR_SERVICE_KEY`, `EARTHQUAKE_SERVICE_KEY` 는 비워 둠).
- ⚠️ 그동안 "등록되지 않은 서비스키"로 보였던 건 **확인용 스크립트가 키를 이중 인코딩**했기 때문 (키에 이미 `%2B` 등이 들어 있음). 수집기는 `encodeKey()` 로 처리해서 문제없음. 직접 호출 시험할 때도 `encodeKey` 를 쓸 것.
- **최대 조회 기간 3일** (더 이르면 오류 99) → 수집기가 3일 전으로 자름. 11/27~30 국외 지진 3건 저장(멕시코 6.8, 캄차카 7.4·6.7 — 국내영향없음, 지도 표시 없음).
- 국외 지진 응답은 `inT`(진도) 빈 값. 국내 지진만 진앙 좌표로 지도 표시.
- 수집: 방문 수집 5분(`refresh.ts`), GitHub `collect.yml` 에 `earthquake` 추가, 상단 "마지막 수집" 툴팁에 지진정보 표시.

## 25. 마인드맵 연관 점선 (2026-11-30)

- `buildRelations()` (`src/lib/official.ts`): AI 없이 **다른 분류끼리**, 원인→영향 규칙 + 거리·시간 조건이 맞을 때만 연결.
  - 기상(특보 주의보·경보 또는 재난문자 기상 안내) → 같은 종류의 도로 상황(강풍→도로 강풍, 대설·한파→강설·결빙, 호우→강우·침수, 안개→안개), 100km·12시간
  - 화재·산불·폭발·누출·붕괴·싱크홀 문자 → 근처 교통(15km·6시간)
  - 행사·집회 → 근처 교통(10km·6시간)
  - 국내 지진 → 근처 교통(50km·6시간)
  - 영향 이슈 하나엔 원인 하나만, 원인당 최대 2개, 하루 최대 12개.
- 마인드맵: 연결된 이슈를 분류별 상위 8건에 먼저 넣고, 점선이 가운데 브리핑 상자를 지나면 바깥으로 크게 돌림. 라벨은 선 시작 쪽, 같은 출발·같은 이유면 한 번만.

## 26. UTIC 연결 + GitHub 예약 실패 정리 (2026-12-01)

- UTIC 키 수령(이 PC IP 에 묶임) → `.env.local` 의 `UTIC_API_KEY`. 이 PC 에서 수집 성공(응답 152건).
- 작업 스케줄러 `collect-local.cmd` 에 `traffic` 추가 → `its traffic` 을 1시간마다 수집.
- 화면: `uticIssues()` (`src/lib/official.ts`). 유형 1 사고(고장 3.5·장애물 4.5·사고 5.5/6.5), 유형 3 행사·집회 → "집회/행사", 유형 2 공사·5 공사통제는 제외(약 87%). `important=01` 이면 +1.
- 중복 제거: 도로공사 자료가 있으면 UTIC 고속도로 제외, ITS·도로공사 사고와 300m·1시간 이내면 제외.
- GitHub 예약 실행이 처음으로 돌았음(11/30 23:28 UTC). 재난문자·특보·지진은 성공, **고속도로만 fetch failed** 로 작업 전체가 실패 → 메일 발송. 고속도로는 Vercel 방문 수집(10분)이 맡으므로 `collect.yml` 에서 뺌.

## 27. 긴급·위급재난 묶음 가산 제거 (2026-12-01, 사용자 지적)

- 강릉 산불(긴급재난 9.0)이 문자 4통 묶음 가산 +0.6 으로 9.6 → 위급재난(9.5, 전쟁급)보다 높게 보임.
- 긴급·위급재난은 가산 없음 (`smsIssues` 의 `topTier`). 점수 기준 창 문구도 수정.

## 28. 날씨·지진 표시 모양 분리 (2026-12-01, 사용자 요청)

- 강풍·대설·호우·안개 등 날씨 이슈가 화재·실종과 같은 빨간 세모로 보이던 것 → **점수 기준표의 기상특보 모양(보라 구름)** 으로 표시.
- `markOf()` (`src/lib/categories.ts`): 분류(필터·개수)는 그대로, 핀·카드·마인드맵 아이콘과 색만 바꿈.
  - 기상특보 전부 + 재난문자 중 `WEATHER_KINDS`(강풍·대설·호우·안개·한파 등) → 보라 구름 "기상특보"
  - 지진(기상청 지진정보, 재난문자 지진) → 갈색 지진파 "지진"
  - 도로 기상(도로 강풍·강설·안개 등) → 교통 파란색 유지, 모양만 구름
- `WEATHER_KINDS` 는 이제 categories.ts 에 하나만 둠(official.ts 가 가져다 씀). 점수 기준 창 아이콘도 같은 값을 씀.
- 지도 범례에 "기상", "지진" 추가. selftest "표시 모양" 테스트 추가.

## 29. "기상" 분류 추가 (2026-12-01, 사용자 요청)

- 분류가 5개가 됨: 재난·사고 / **기상** / 집회·행사 / 교통 / 안보·군사 (`Category` 에 `weather`, 색 #5B57B0·구름 아이콘).
- 기상특보 전부와 재난문자 중 `WEATHER_KINDS`(강풍·대설·호우·안개·한파·폭염·태풍·풍랑 등) → `weather` 분류. 위쪽 버튼으로 따로 켜고 끔, 마인드맵에 "기상" 가지가 생김.
- 화재·실종 등은 재난·사고 그대로(사용자 요청). 지진은 재난·사고 분류에 두고 모양만 지진파. 도로 강풍·안개 같은 도로 기상은 교통 분류 그대로(모양만 구름).
- 지도 범례의 따로 붙였던 "기상" 항목은 분류 범례로 합침("지진"만 따로 남음).

## 30. 홍수예보 추가 (2026-12-01, 사용자 요청)

- 출처: 한강홍수통제소 오픈 API (hrfco.go.kr, 인증키 신청 시 사용URL = 사이트 주소). 키 `HRFCO_API_KEY` (.env.local). 키가 URL 경로에 들어감 → `maskSecrets` 목록에 추가.
- 수집기 `flood` (`src/lib/collectors/flood.ts`, provider `hrfco_flood`): `fldfct/list/{오늘·어제}.json` + 관측소 좌표 `waterlevel/info.json`(도-분-초 → `dmsToDeg`, 6시간 캐시). 발령 없으면 code 990 = 0건(정상). 하루 건수 제한 없음(2025-07-18 123건 확인).
- 화면: `floodIssues()` — 같은 관측소의 하루 발표를 한 이슈로, 최근 발표로 단계. 홍수경보 8.5(핫이슈)·주의보 6.5·해제 3.0. **기상** 분류, 물결 아이콘(`FLOOD_MARK`). 점수 기준 창에 "홍수예보" 표 추가. 마인드맵 연관: 홍수 → 도로 침수·강우(100km·12시간).
- 수집 경로: Vercel 방문 수집 10분(`refresh.ts`). GitHub `collect.yml` 에는 넣지 않음(시크릿 없으면 작업 실패 메일).
- DB: `0006_hrfco_flood.sql` 실행 완료 (2026-12-01, Supabase SQL Editor).
- 2026-12-01 Vercel 에 `HRFCO_API_KEY` 등록(Production·Preview) 후 배포 → 사이트 서버(방문 수집) 수집 성공 확인 (11:31 UTC). 키가 IP 에 묶이지 않음.

## 31. "홍수" 분류 분리 (2026-12-01, 사용자 요청)

- 분류 6개: 재난·사고 / 기상 / **홍수** / 집회·행사 / 교통 / 안보·군사. `Category` 에 `flood` ("홍수/하천", 청록 #0E8A8C, 물결 아이콘 그대로).
- 홍수예보(`hrfco_flood`)는 기상에서 빠져 홍수 분류로. 점수 기준 창의 홍수예보 표도 청록색. 마인드맵에 "홍수" 가지(발령이 있을 때만 보임).

## 32. 미세먼지 경보 추가 (2026-12-01, 사용자 요청)

- 출처: 공공데이터포털 「한국환경공단_에어코리아_미세먼지 경보 발령 현황」 `UlfptcaAlarmInqireSvc/getUlfptcaAlarmInfo?year=` (키 = `DATA_GO_KR_SERVICE_KEY`, 활용신청 2026-12-01). 측정소정보·대기오염정보도 신청해 둠(아직 안 씀 — 실시간 "나쁨 이상" 표시는 나중 후보).
- 수집기 `dust` (`src/lib/collectors/dust.ts`, provider `airkorea_dust`): 해당 연도 발령 목록 1회 호출, 최근 2일 발령만 저장(해제되면 같은 건 갱신). 원본에 미래 날짜 건이 있어(12-11) 1시간 넘게 미래면 제외. 해제 시각 "24:00" 처리.
- 위치: 좌표가 없어 `locateDustArea()` — 고정 표(광주·인천 일부) → 권역 이름의 시·군(김해·양산 → 김해시) → 방향만으로 된 이름(북부·동남부·영동북부)은 시도 중심에서 이동(대략 위치, 화면에 "권역 대략 위치" 표시).
- 분류 `dust` "미세먼지/대기" (회청색 #6A7586, 바람결+알갱이 아이콘). 점수: 경보 7.0, 주의보 5.0, 해제됨 3.0. 점수 기준 창에 표 추가.
- 수집: Vercel 방문 수집 10분 (Vercel 에 키 이미 있음, 새 등록 불필요).
- DB: `0007_airkorea_dust.sql` 실행 완료 (2026-12-01). 10/02 이후 발령 채워 넣음(--since=20261002).

## 33. 실시간 대기질 "나쁨 이상" 추가 (2026-12-01, 사용자 요청)

- 출처: 에어코리아 대기오염정보 `getCtprvnRltmMesureDnsty?sidoName=전국&ver=1.3` (전국 674곳, 1시간 등급 pm10Grade1h·pm25Grade1h) + 측정소정보 `getMsrstnList`(dmX=위도, dmY=경도, 6시간 캐시). 키 = `DATA_GO_KR_SERVICE_KEY`.
- 수집기 `air` (`src/lib/collectors/air.ts`, provider `airkorea_air`): 나쁨(3) 이상 측정소만, 측정소·날짜당 1줄(최근 나쁨 측정으로 덮어씀). 15분 간격 방문 수집.
- 화면 `airIssues()`: 측정소 주소로 시·군·구 단위 묶음(`stationArea`, 수원시 팔달구 → 수원시), 위치 = 측정소 평균. 가장 나쁜 측정소로 단계. 마지막 나쁨 측정이 2시간 넘으면 "나아짐"(resolved). 미세먼지 분류. 점수: 매우나쁨 4.5, 나쁨 3.5, 나아짐 3.0.
- 2026-12-01 20시: 나쁨 이상 110곳 → 55개 지역.
- DB: `0008_airkorea_air.sql` 실행 완료 (2026-12-01).

## 34. 미세먼지 경보 / 실시간 대기질 구분 (2026-12-01, 사용자 요청)

- 같은 미세먼지 분류·색 안에서 모양으로 구분: 경보·주의보 = 바람결(`DUST_MARK`, 카드 이름 "미세먼지 경보"), 실시간 나쁨 = 계기판(`AIR_MARK`, 카드 이름 "실시간 대기질"). 지도 범례에 둘 다 추가, 점수 기준 창 아이콘도 맞춤.

## 35. 미세먼지 경보는 재난·사고로, 점수 기준표 합침 (2026-12-01, 사용자 결정)

- 미세먼지 주의보·경보 발령(`airkorea_dust`) → **재난·사고** 분류(빨간 세모). "미세먼지" 분류에는 실시간 대기질 나쁨 이상만, 모양은 바람결+알갱이(계기판 아이콘 제거).
- 점수 기준 창: "미세먼지 경보"·"실시간 대기질" 표를 "미세먼지" 하나로 합침(행마다 어느 분류인지 표시).

## 36. 마인드맵 연결 규칙 추가 + 겹침 풀기 (2026-12-01, 사용자 지적)

- 12/1 연결 0개였음(기존 규칙에 맞는 짝이 없었음). 규칙 추가 (`RELATION_RULES`): 강풍·건조·태풍 → 산불(80km·24h, 진화 완료 산불 포함, 예방 홍보 제외) / 안개·대설·한파·호우 → 교통사고(30km·12h) / 미세먼지 주의보 → 실시간 대기질(40km·12h) / 산불·화재 문자 → 근처 대기질(20km·12h). 12/1 기준 5개 연결.
- 겹침: 원형 배치 후 `separate()` 로 겹친 상자를 밀어냄(브리핑 고정, 간격 18px). 분류가 많으면 분류당 표시 수 축소(5개 분류 6건, 6개 이상 5건). 브리핑 상자 높이 230 으로(요약 문장이 길어짐).

## 37. 마인드맵 점선이 카드를 가리지 않게 (2026-12-01, 사용자 요청)

- 관계선 `zIndex: 5` 제거 → 선이 카드 뒤로 지나감.
- 라벨: 곡선 위 여러 지점(0.2~0.8) 중 카드와 겹치지 않는 자리에 둠(`FloatingEdge` 가 `useNodesStore` 로 노드 사각형을 읽음, xyflow 13 은 `useStore` 없음).

## 38. 점선으로 이어질 이슈는 가깝게 (2026-12-01, 사용자 요청)

- `attract()` (MindMapView): 원형 배치 후 관계로 이어진 이슈 카드끼리 목표 거리 380px 까지 당김(6회, 25%씩). 분류 노드·브리핑은 고정. 그 뒤 `separate()` 로 겹침 풀기.

## 39. 지도 바탕 바꾸기 + 데이터 수집 현황 페이지 (2026-12-01, 사용자 요청)

- 지도 오른쪽 위 "일반/위성/어두운" (`BASEMAPS` in MapView, 브라우저에 기억). 위성 = Esri World Imagery + 지명 층(출처 표기), 어두운 = OSM 타일 색 뒤집기(`.kir-tiles-dark`) — CARTO 어두운 지도는 2026년 키 필요라 안 씀. 카카오 키가 있으면 바꾸기 버튼 안 보임.
- `/status` 공개 페이지 (`src/app/status/page.tsx`, 집계 `src/lib/status.ts`): 출처 9곳의 상태(정상/지연/실패), 마지막 성공, 지난 24시간 1시간 칸(성공/실패/없음), 24시간 신규·누적 건수, 요약 카드 4개. 오류 문구·키 설정 여부는 안 보여 줌. 상단 "마지막 수집" 글자를 누르면 이동. 이 페이지 방문도 방문 수집을 깨움.

## 40. 사이트 전체 다크 모드 (2026-12-01, 사용자 요청) · CCTV 는 사용자가 뺌

- 상단 "어둡게/밝게" 버튼(`ThemeToggle`, 수집 현황 페이지에도). `<html data-theme="dark">` + globals.css 의 색 변수만 바꿈. 저장 키 `kir:theme`, 깜빡임 방지 스크립트(`THEME_BOOT_SCRIPT`, layout head).
- 새 색 이름: `card`(원래 bg-white), `focus`(선택 테두리·링크·로고 글자, 원래 navy 글자), `warn-ink`, `ok-ink`, `map-bg`, `scroll`, `tree`·`rel`(마인드맵 선). bg-navy 는 그대로(다크에선 #34466d).
- 마인드맵: React Flow `forceColorMode={theme}`, 선·화살표·배경 점 색도 테마 따라.
- 지도: 테마 바꾸면 일반↔어두운 지도 함께 바뀜(위성 그대로). 지도 없는 페이지에서 바꿔도 저장값(`kir:basemap`)을 맞춤.
- 고친 기존 문제: 마인드맵에 안 그려진 이슈를 선택하면 모든 카드가 흐려지던 것 → 그려진 이슈를 선택했을 때만 강조.
- (2026-12-01) 수집 현황을 "PC 꺼도 수집 / PC 켜져야 수집" 두 묶음으로 나눴다가 사용자 요청으로 되돌림(올리지 않음). 커밋 5cf3abb 에 남아 있음.

## 41. 겹친 핀 묶기 (2026-12-01, 사용자 요청)

- `src/lib/cluster.ts` `clusterPoints()`: 현재 확대 수준의 화면 좌표로 34px 안의 핀을 점수 높은 이슈 기준으로 묶음(라이브러리 없이). 핫이슈(8.5+)·선택된 이슈는 묶지 않음.
- 숫자 원(`.kir-cluster`): 바깥 고리 = 분류 색 비율(conic-gradient), 가운데 = 개수. 누르면 그 범위로 확대, 더 확대해도 안 갈라지면 목록 팝업(눌러서 선택). 확대 수준 바뀔 때마다 다시 묶음. Leaflet 지도만(카카오 지도 경로는 미적용).

## 42. 지역을 눌러 그 지역 이슈만 보기 (2026-12-01, 사용자 요청) — 숫자 묶음 원은 없앰

- 경계: vuski/admdongkor `HangJeongDong_ver20261001.geojson`(34.6MB, 저장소에 안 넣음)을 `scripts/build-boundaries.mjs` 로 합치고 줄여 `public/geo/sido.json`(16개, 84KB)·`sgg.json`(256개, 445KB). 외부 도구 없이 안쪽 변 지우기 + 공유 경계선 한 번만 단순화(틈 없음) + 작은 섬 제외. 다시 만들 때: `node scripts/build-boundaries.mjs <geojson> public/geo`.
- 지도: 멀리서는 시·도, 확대 9 이상은 시·군·구 경계(옅은 선, 마우스 올리면 칠함, 이름 말풍선). 누르면 그 지역으로 확대 + 나머지 흐리게 + 파란 테두리.
- 고른 지역(`SelectedRegion`, `src/lib/regionSelect.ts`)은 RadarApp 필터 → 지도 핀·목록·마인드맵 모두 그 지역만. 위치 없는 이슈는 지역 이름이 적혀 있으면 포함. 목록 위 "📍 강원 지역 이슈만 보는 중 · ✕ 전국 보기".
- 숫자 원 묶음(`cluster.ts`)은 사용자가 부담스럽다고 해서 삭제, 핀은 다시 하나씩.
- (2026-12-01 사용자 요청) 지역을 골라도 **지도 핀은 전국 그대로**(`mapIssues`), 목록·마인드맵만 그 지역(`visibleIssues`).

## 43. 첫 화면(시작하기) (2026-12-02, 사용자 요청 — 학술제 대표 사진용)
- `/` = 첫 화면 `src/components/landing/Landing.tsx` (테마와 관계없이 어두운 레이더 화면). 지도 화면은 `/radar` 로 옮김 (`src/app/radar/page.tsx`).
- 레이더: `/geo/sido.json` 으로 한반도 윤곽, `/api/briefing` 의 오늘 이슈 위치를 점으로(핫이슈는 퍼지는 원), 점수 상위 3개에 이름표. 오늘 이슈·핫이슈·마지막 수집 숫자 표시.
- '시작하기' → `/radar?fresh=1` → 지도 화면이 `/api/briefing?fresh=1` 을 부름: 오래된 출처를 먼저 수집(refreshIfStale, 최대 25초 대기)한 뒤 최신 브리핑 반환. 화면 위에 "불러오는 중… → 최신 정보로 업데이트했어요 · 새 이슈 N건" 표시. 주소의 ?fresh=1 은 바로 지움(새로고침 때 다시 수집 안 함).
- 출처별 수집 간격은 그대로 지킴 → 버튼을 여러 번 눌러도 API 호출 한도를 넘지 않음.
- 상단 로고를 누르면 첫 화면으로. 수집 현황 페이지의 "지도로 돌아가기"는 `/radar`.

## 44. 휴대폰 화면 최적화 + QR 코드 (2026-12-02, 사용자 요청 — 학술제에서 휴대폰으로 바로 접속)
- 기준: 폭 768px 미만(Tailwind `md` 미만) = 휴대폰. `src/lib/useIsMobile.ts`.
- 지도 화면(`/radar`) 휴대폰 배치: 지도가 화면 가득, 목록은 아래 **서랍(바텀시트)**. 두 단계 — **내리면 접힘**(손잡이+"실시간 타임라인" 제목 줄만, `--sheet-peek` 68px → 지도가 꽉 참) / **올리면 전체**(타임라인·사건 목록 전부, 뒤는 어둡게 → 누르면 다시 내림). 끌거나 톡 누르면 바뀜. 절반(52dvh)은 핀을 눌러 상세를 볼 때만. 핀을 누르면 절반으로 올라오고 목록 대신 상세 내용이 보이며, 핀은 서랍에 가리지 않게 위쪽 지도 가운데로 이동(`bottomInset`).
- 위쪽 메뉴(휴대폰): 1줄 로고·날짜(짧게 "오늘 12/2 (수)") / 2줄 지도·마인드맵·핫이슈·테마·점수 / 3줄 카테고리(옆으로 밀기, 스크롤 막대 숨김). PC 배치는 그대로(`order`·`contents` 로 휴대폰에서만 재배치).
- 휴대폰 지도: 처음에 남한이 꽉 차게, +/- 버튼 숨김(두 손가락 확대), 핀 0.82배. 노치·홈바 영역(safe-area) 고려(`viewportFit: cover`).
- 첫 화면: PC 에서만 QR 카드("휴대폰으로 보기", `public/qr.svg`). 휴대폰에서는 '시작하기' 가로 꽉 차게 + "친구에게 공유" 버튼(공유 창, 안 되면 주소 복사).
- 포스터용 고해상도 QR: `학술제_KOREA_ISSUE_RADAR/QR_사이트접속.png` (1600px, 주소 https://korea-issue-radar.vercel.app). 학술제 폴더는 커밋하지 않음.
- 참고: 개발 서버가 python 으로 고친 globals.css 변경을 놓친 적 있음 → 안 바뀌면 파일을 한 번 더 저장.
- 핫이슈 버튼 이름: "핫이슈만" → **HOT ISSUE** (PC·휴대폰 공통, 2026-12-02 사용자 요청).

## 45. 오류 점검 + 휴대폰 공유 최적화 (2026-12-02, 사용자 요청 — "틀린 거 없는지 확인")
- **고속도로 반복 문자 묶기**: 도로공사가 같은 사고를 몇 분 사이 여러 번 보냄(터널내보행자 7건/3분). 같은 노선·방향·유형 + 30분·2km 이내 → 한 사건(`mergeExpressway`).
- **끝난 도로 사고 '종료' 처리**: 도로공사·ITS·UTIC 는 끝나면 목록에서 사라질 뿐 '종료'가 안 옴 → 13시 고장이 21시에도 '진행'으로 보였음. `last_seen_at` 이 출처의 마지막 수집 성공보다 10분 넘게 이전이면 종료(점수 3.0). `buildBriefing(…, feedAt)`, briefing.ts 가 `getLastCollected()` 로 넘김. 헤드라인 "도로 사고·돌발 N건"은 진행 중만.
- **재난문자 해제 인식**: "도로 통제가 18:00부로 전면해제"처럼 사이에 말이 끼어도 해제(단 "해제될 때까지/해제 시"는 아님). 해제 문자는 6시간이 지나도 같은 날 같은 지역·종류 사건에 붙음 → 인천 서해구 싱크홀 2건 → 1건(종료).
- 첫 화면 레이더 이름표: 진행 중 이슈 우선 + 서로 겹치지 않게 자리 잡기(`placeCallouts`).
- 문구: "공식 기관 9곳" → **기관 7곳·데이터 9종** (행안부, 기상청, 한강홍수통제소, 에어코리아, 도로공사, 국가교통정보센터, 경찰청 UTIC). 학술제 초안도 고침.
- 공유: 카카오톡 미리보기 그림 `src/app/opengraph-image.png`(1200×630), 홈 화면 아이콘 `src/app/apple-icon.png`, `metadataBase`, 설명 문구 갱신.
- 휴대폰 점검(가상 폰 390×844): 가로 넘침 없음, 콘솔 오류 없음, 첫 화면 0.7초·지도 0.5초 안에 그려짐.

## 46. 지도에서 대한민국 밖 가리기 (2026-12-02, 사용자 요청)
- `LeafletMapView` 의 `KoreaMask`: 세계 사각형 + `/geo/sido.json` 의 모든 고리를 구멍으로 한 다각형(evenodd)을 타일 위·경계 아래 전용 층(`kir-mask`, z 350)에 그림 → 북한·중국·일본 땅과 글자가 바다색으로 덮임. 울릉도·독도·섬은 보임.
- 색은 바탕별 `MASK_FILL` (일반 #c9dfe6 / 어두운 #1d2833 / 위성 #0b1a2b) — 각 바탕의 바다색과 맞춤. CSS 로 fill 을 주면 개발 서버가 안 잡는 일이 있어 JS 로 지정.
- `maxBounds` [[30.5,121.5],[40.5,134]] — 한반도 주변에서 멀리 끌려가지 않게.
- 처음 화면(2026-12-02 사용자 요청): 휴대폰·PC 모두 제주까지 남한 전체가 보이게 `bounds` + 아래 여백(`boundsOptions`, 휴대폰 52px·PC 72px — 범례/핫이슈 안내에 제주가 안 가리게), `zoomSnap` 0.25. 예전 PC 의 `center`+`zoom 7` 은 제주가 범례에 가렸음.

## 47. 바다 꾸밈(레이더 느낌) + 확대 중 다른 나라 비침 수정 (2026-12-02, 사용자 요청 "휑하다, 느낌 있게")
- 버그: 확대한 채 끌거나 두 손가락으로 줄이면 가장자리에 북한·중국이 잠깐 보였음 — Leaflet SVG 기본 여백(0.1)만큼만 가림을 그려 두기 때문. → 가림·꾸밈은 전용 렌더러 `L.svg({ padding: 1.5 })`.
- `public/geo/korea.json`: 시·도를 하나로 합친 대한민국 윤곽(polygon-clipping union, 68개 땅덩이). 가림(세계−윤곽)과 해안선에 씀 (시·도 고리를 쓰면 시·도 경계에도 선이 생김).
- `KoreaBackdrop` (LeafletMapView): 바다 = 해도 격자 무늬(SVG pattern 48px, 바탕별 색 `SEA`) / 해안선 = 넓은 빛 + 가는 선 / 대전 중심 100·200·300·400km 레이더 고리(점선)·거리 글자·중심 십자 / 서해·동해·남해·대한해협 이름. 고리·이름은 확대 9 미만에서만(동네 이름 안 가리게). 휴대폰은 바다 이름을 안쪽 자리(`phone`)로.
- 축소 한계(2026-12-02 사용자 요청): `AutoResize` 가 지도 크기에 맞춰 `setMinZoom(대한민국 처음 화면이 꽉 차는 확대 단계)` → 처음 화면보다 더 줄어들지 않음(PC 의 − 버튼은 흐려짐). `maxBounds` [[32.3,123.8],[39.2,132.3]] (독도 포함), `maxBoundsViscosity` 1. 처음 화면 범위는 `homeBounds`/`homePadding`.

## 48. 관제 화면 컨셉: 반전 가림·관제 피드·레이더 눈금/스캔 빔 (2026-12-02, 사용자 요청)
- `src/components/map/RadarBackdrop.tsx` (47의 KoreaBackdrop 를 대체): 주변 나라 타일은 남기고 대한민국 밖을 **rgba(10,15,25,0.82)** 반투명(+옅은 격자)으로 덮음 → 남한만 스포트라이트. 해안선 네온(하늘색 선 + drop-shadow + 흐린 빛). 바탕(일반/위성/어두운) 상관없이 같은 색.
- 레이더: 대전 중심 100~400km 고리, 400km 바깥 방위 눈금(5° 짧게, 30° 길게)·N/E/S/W·030 등 각도, 스캔 빔(`.kir-sweep-beam` conic-gradient 7초 회전, pointer-events none, 움직임 줄이기 설정이면 멈춤). 고리·눈금·이름은 확대 9 미만, 빔은 8.5 미만.
- `src/components/map/RadarHud.tsx`: PC 전용 지도 오른쪽 위 다크 글래스 패널. 진행 중 이슈 수(해제·예방·시험 제외), 긴급 8.5+ 수, TOP 5(점수순, 분류 뱃지·지역·제목·점수). 누르면 `flyRef` → PanToSelected 가 `flyTo(확대 11, 1.2초)` + 상세(오른쪽 목록) 열림. 접기 버튼. 지도로 클릭·휠이 새지 않게 `disableClickPropagation`.
- PC 처음 화면 오른쪽 여백 `HUD_SPACE` 320px(피드에 남한이 안 가리게), 그래서 PC `maxBounds` 동쪽 135.5 (132.3 이면 처음 화면이 가운데로 다시 밀림).
- 산불 예방 문자 오분류 수정(2026-12-02): `NOT_EVENT_RE` 에 "발생 증가/급증/추세/건수/사례" 추가 → "최근 산불 발생 증가 추세 … 예방 수칙 준수" 문자는 예방 안내(점수 2.0)로. 자체 테스트 추가.
- 휴대폰 관제 피드(2026-12-02 사용자 요청): `RadarHud compact` — 왼쪽 위 접힌 알약("LIVE 129 | 긴급 0 ⌄"), 누르면 바탕 버튼 아래로 펼침, 이슈를 고르면 다시 접히고 지도가 날아감. 휴대폰은 상세 서랍이 아래를 가리므로 날아갈 때 서랍 높이 절반만큼 중심을 내림(핀이 서랍 위에 보이게).
- 해제 인식 추가: "(긴급)조치/방제/처리/수습 완료", "외부활동 가능/재개" (증평 암모니아 누출 종료 문자가 진행 중으로 남던 것). "완료 시까지"는 아님.
- 주변 가림 밝기(2026-12-02 사용자 요청 "조금 더 잘 보이게"): `OVERLAY` 투명도 0.82 → **0.64** (RadarBackdrop.tsx). 더 밝게/어둡게는 이 숫자 하나만 바꾸면 됨.

## 49. 하이브리드 레이더 마커 (2026-12-02, 사용자 요청 — 41·42에서 뺐던 묶음을 레이더 스타일로 다시)
- 패키지: `leaflet.markercluster@1.5.3` + `@types/leaflet.markercluster@1.5.6` (2.0.0 은 2026-11 새로 나와 검증 안 됨 → 1.5.3 고정). 1.5 는 전역 L 에 붙으므로 `ClusterLayer.tsx` 가 `window.L = L` 후 동적 import.
- `src/components/map/ClusterLayer.tsx`: 8.5점 미만 핀 묶음(`maxClusterRadius` 46px, `disableClusteringAtZoom` 10 = `DETAIL_ZOOM`). 묶음 원 `.kir-cluster` = 다크 네이비 + 시안 네온 테두리 + 흰 숫자, 크기 34/44/54px(10 미만/10~49/50+). 누르면 그 범위로 확대되며 풀림. 확대 10 미만에서 묶이지 않은 핀은 9px 발광 점(`.kir-glow`, 누르는 영역 24px), 10 이상은 기존 분류 아이콘 핀.
- 긴급(8.5+)·선택된 이슈는 묶음에서 빼고 `IssueMarker` 로 따로(zIndexOffset 긴급 1000, 선택 1100). 긴급 핀은 붉은 고리 파동 두 겹(`.kir-pulse`, 2.2초) + 붉은 빛. 움직임 줄이기 설정이면 멈춤.
- 누르면 기존처럼 `onSelect` → 상세 열림. 선택하면 그 핀은 묶음에서 빠져 상세 핀으로 보임. 카카오 지도 경로는 미적용.

## 50. 대표 마커 압축(Spatial Deduplication)으로 전면 개편 (2026-12-02, 사용자 요청 — 49의 묶음 라이브러리 대체)
- `leaflet.markercluster` 제거(ClusterLayer 삭제). `src/lib/spots.ts` `buildSpots()`: 현재 확대 단계 화면 좌표로, 우선순위(긴급 8.5+ → 선택 → 진행 중 → 점수 → 최신) 순서대로 반경(PC 42px·휴대폰 36px) 안의 이슈를 가장 가까운 대표에 붙임 → 대표끼리 반경 밖 = 어느 확대 단계에서도 겹침 0. 자체 테스트 있음.
- `src/components/map/SpotLayer.tsx`: 확대가 끝날 때마다 다시 계산, 대표 1개만 그림. 2건 이상이면 대표 핀 오른쪽 위 `+N`(`.kir-count`, 다크 네이비 + 시안). 1건이면 누르면 바로 상세, +N 이면 `GroupPanel`(지도 왼쪽 위 고정 다크 패널, 휴대폰은 바탕 버튼 아래 가로 가득; 핀 위 팝업은 지도 끝에서 잘려서) → 점수순 목록 → 고르면 기존 상세. 확대·필터 변경·지도 빈 곳 누르기·Esc 로 닫힘.
- 핀 디자인(`pinHtml`, 카카오와 공용): 흰 두꺼운 테두리 → 26px 다크 반투명 원 + 분류색 네온 고리 + 분류색 아이콘. 긴급은 붉은 원 + 붉은 고리 파동, 점수 글자는 핀 위 가운데. 선택은 흰 고리.

## 51. 네온 지역 색칠(코로플레스) + 대표 마커 합치기 (2026-12-02, 사용자 요청)
- 경계 데이터는 기존 `public/geo/sido.json`·`sgg.json` 그대로(새 데이터 없음). `src/lib/regionStats.ts`: 지역별 이슈 수·진행 중 수·최고/평균 점수(진행 중만) → 단계 hot 8.5+ / warn 7.0~8.4 / calm / none (`issueInRegion`: 위치 있으면 경계 안, 없으면 지역 이름). 자체 테스트.
- `src/components/map/ChoroplethLayer.tsx` (예전 LeafletMapView 의 RegionLayer 대체): 멀리서는 시·도, 확대 9+ 시·군·구. 색은 CSS `.kir-choro-*` (빨강 #ff2d55 발광+맥동 / 주황 #f59e0b 발광 / 시안 #22d3ee / 없음 어둡게), 진하기는 단계 + 같은 화면 다른 지역 대비 진행 중 이슈 수(제곱근). 마우스 올리면 밝아짐 + 다크 글래스 툴팁 [지역명 / 총 N건(진행 n) / 최고 점수]. 누르면 지역 고르기 + 확대(PC 는 관제 피드 폭, 휴대폰은 절반 서랍 높이만큼 비움).
- RadarApp `chooseRegion`: 지역을 고르면 목록 중요도순 + 선택 해제 + 휴대폰 서랍 절반. 목록은 기존대로 그 지역 이슈만.
- 대표 마커(50)와 합침: `SpotLayer` 는 확대 10(`PIN_ZOOM`) 미만이면 긴급·선택된 이슈 + 고른 지역 안 이슈만 핀, 10 이상은 모든 대표 마커. 첫 화면은 지역 색이 주인공.
- 어두운 바탕 더 어둡게(brightness 0.68), 저장된 바탕이 없으면 처음부터 어두운 바탕. 범례 맨 위에 "지역 색" 단계(휴대폰은 짧게).
- 휴대폰 `maxBounds` 남쪽 30.0 (32.3 이면 서랍 위로 지역을 올릴 때 다시 밀려 올라감).

## 52. 주요 이슈 이름표(관제 콜아웃) (2026-12-02, 사용자 요청 — "켜자마자 무슨 일인지 1초 만에")
- `src/lib/callouts.ts`: `pickCallouts` 진행 중(종료·예방·시험 제외)·위치 있음·4.5점 이상 상위 n개(PC 6, 휴대폰 4 — 미세먼지 '나쁨' 3.5 로 채우지 않음). `calloutText` "지역 · 종류"(괄호 방향·"시군도/국도" 등 도로 종류 말 뗌). `placeCallouts` 화면 좌표로 점수 높은 것부터: 서쪽 점은 왼쪽, 동쪽 점은 오른쪽으로 지시선(26/52px) → 겹치거나 화면·관제 피드·범례 자리에 걸리면 반대쪽 → 위아래 한 칸씩. 둘 곳 없으면 생략. 자체 테스트.
- `src/components/map/CalloutLayer.tsx`: 점 + 꺾인 지시선 + 다크 글래스 이름표 [점수] 지역 · 종류. 긴급은 붉은 이름표 + 점에서 붉은 파동. 누르면 기존 상세. 이동·확대·크기 변경이 끝날 때 다시 배치. 확대 10 이상이거나 지역을 고르면 숨김(그때는 SpotLayer 대표 마커).
- SpotLayer: 확대 10 미만 전국 화면은 선택된 핀만(주요·긴급은 이름표가 맡음), 지역을 고르면 그 지역 이슈 + 긴급.
- 지역 색 진하기 약 30% 낮춤(이름표 글자 읽기 좋게).
- PC 처음 화면 가로 위치(2026-12-02 사용자 요청 "왼쪽으로 치우쳐 보여"): `CenterHome` 이 본토(126.1~129.6°E) 가운데를 지도 가운데로 옮기되 오른쪽 관제 피드에 닿지 않는 만큼만. 넓은 화면은 정가운데, 좁은 화면은 피드 바로 왼쪽. PC `maxBounds` 서쪽 120.5(123.8 이면 옮길 때 다시 밀림).

## 53. 정리·최적화 (2026-12-02, 사용자 요청 "불필요한 건 없애고 고칠 건 고쳐서 최적화")
- 목록(Sidebar) 나눠 그리기: 처음 40건, 끝 표시("이슈 N건 더 불러오는 중…")가 보이면 40건씩 더(`useIncremental`, IntersectionObserver). 고른 이슈가 뒤쪽이면 거기까지 그림. 목록(필터·날짜)이 바뀌면 다시 40건. 이슈 240건을 한꺼번에 그려 휴대폰이 무겁던 것.
- 카카오맵 경로 삭제: `KakaoMapView.tsx`, `react-kakao-maps-sdk` 패키지, 개발 화면 "카카오 키를 넣으면…" 안내. 지역 색칠·레이더·이름표가 Leaflet 전용이라 카카오 경로는 옛 화면이었음. (`.env.example`·환경변수 표의 KAKAO 항목은 남김 — 키 자체는 무해)
- 안 쓰는 Next 기본 그림 삭제: public/file·globe·next·vercel·window.svg. mindmap/nodes.tsx 안 쓰는 import 정리(린트 경고 0).
- 첫 화면 숫자: "오늘 이슈"(종료 포함 240) → **진행 중 이슈**(종료·예방·시험 제외) — 지도 관제 피드의 진행 중 수와 같게. 레이더 점도 진행 중만.

## 54. 지역 네온 색칠 끄기 (2026-12-03, 사용자 요청 "서울·대전처럼 네온 색이 안 들어가 있는 게 더 좋다")
- 모든 시·도/시·군·구를 '이슈 없음' 모양(어두운 바탕·옅은 경계)으로. 스위치 `NEON_FILL`(lib/regionStats.ts, 지금 false) — true면 51번의 네온 색칠로 돌아감.
- 마우스 툴팁(지역명·건수·최고 점수, 단계 색 점)·누르면 그 지역 고르기·고른 지역 외 어둡게는 그대로. 범례의 '지역 색' 줄(PC)·단계 알약(휴대폰)은 숨김.

## 55. 위성 지도 한글 지명 · 어두운 지도 글자 개선 · 최적화 (2026-12-03, 사용자 요청)
- 한글 지역 이름표 `map/RegionLabelLayer.tsx`: 자리는 public/geo/labels.json (`node scripts/build-labels.mjs` 로 sido/sgg 경계에서 polylabel 계산). 확대 9 미만 시·도, 9 이상 시·군·구. 화면 안의 것만, 겹치면 뺌. 흰 글자+짙은 테두리, 누를 수 없음(kir-labels 칸, zIndex 450).
- 위성: Esri 영어 지명 층(Reference/World_Boundaries_and_Places) 삭제 → 한글 이름표.
- 어두운 지도(BASEMAPS.dark, 타일 단계별): ~8 Esri World_Hillshade_Dark(글자 없는 지형, kir-tiles-shade) / 9~11 Esri Canvas/World_Dark_Gray_Base(kir-tiles-darkbase; 8 이하엔 "SOUTH KOREA·Yellow Sea" 영어가 있어 9부터) / 12+ OSM 뒤집기(kir-tiles-dark, 대비 올림 brightness 0.86·contrast 1.3). 한글 이름표는 확대 11.5 미만에서만 (그 위는 OSM 자체 한글).
- 최적화: 글꼴·타일 서버 preconnect(layout), TileLayer updateWhenZooming=false, 앱 manifest(`app/manifest.ts`, 홈 화면에 추가 시 /radar 로 전체 화면, public/icon-192.png). JS 묶음은 이미 지도·마인드맵 지연 로드라 그대로.
- 개발 팁: globals.css 를 고쳐도 옛 CSS가 나오면 dev 서버를 끄고 `.next/dev/cache` 삭제 후 다시 켬. 개발 화면에선 `window.__kirMap` 으로 지도 조종(캡처용).

## 56. 지명은 일반 지도 글자 그대로 (2026-12-03, 사용자 요청 — 55번의 한글 이름표·Esri 어두운 바탕은 되돌림)
- RegionLabelLayer·labels.json·build-labels.mjs 삭제, 어두운 지도의 Esri 지형/짙은 회색 바탕 삭제.
- "글자만" 층 `.kir-tiles-labels`: 같은 OSM 타일을 grayscale·invert·brightness(1.12)·contrast(3.2) → 땅·바다는 검정, 글자는 흰색, mix-blend-mode: screen 으로 검정은 사라짐. 같은 주소라 다운로드 추가 없음.
  - 위성: Esri 사진(kir-tiles-sat, 살짝 어둡게) + 글자만 층 → 일반 지도와 같은 한글 지명.
  - 어두운: 원래 반전 OSM(kir-tiles-dark, 2026-12-02 값) + 글자만 층(opacity 0.85) → 지역 글자만 밝게. brightness 1.3 은 도로까지 하얘져 복잡했음.
- 55번의 preconnect·updateWhenZooming·manifest 는 그대로.
- (같은 날 추가) 글자가 "색은 보이는데 뭐라고 써 있는지 안 보임" → 글자 뒤 어두운 테두리 층 `.kir-tiles-halo` (원본 OSM 을 grayscale·brightness(.75)·contrast(5)·blur(1.2px), multiply) 를 바탕과 글자만 층 사이에. 글자만 층 brightness 1.25. 위성·어두운 둘 다 3층(바탕·테두리·글자). 구·도 이름처럼 OSM 원래 회색 글자는 조금 덜 밝음.
- (같은 날 추가) 번짐의 큰 원인: 확대 단계가 7.25·8.5 처럼 소수라 타일이 1.19배·0.71배로 늘거나 줄어 글자가 흐렸음 → 처음 화면 맞춤(0.25 단위) 뒤 `map.options.zoomSnap = 1` (AutoResize). 이후 확대·축소·지역 날아가기는 정수 단계라 타일이 원래 크기로 또렷. 테두리 blur 0.8px.

## 57. 'AI 티' 나는 모양 정리 (2026-12-03, 사용자 요청 "둥근 알약 모양은 AI 버릇")
- 분류 필터: 알약(rounded-full) 버튼 → 하나로 이어진 각진 필터 줄(4px, 칸 사이 가는 선), 켜짐 = 분류색 채운 작은 사각형, 꺼짐 = 빈 사각형 + 흐린 글자(취소선 없앰).
- 타임라인: 둥근 카드 + 왼쪽 색 띠 → 가는 줄로 나뉜 기록표 행(시각이 맨 앞, 분류는 색 글자). 고른 행은 옅은 바탕 + 제목 강조. 점수는 상자 없는 고정 폭 숫자(긴급만 붉은 글자+불꽃). 단계 표시는 2px 모서리 테두리 글자.
- 그림자·큰 모서리 줄임: 위쪽 버튼들(지도/마인드맵, HOT ISSUE, 날짜, 테마, 점수 기준) shadow 제거·4px, 목록 틀 6px, 지도 바탕 버튼·범례 4px, 관제 피드(.kir-hud) 흐린 유리·14px → 불투명 각진 패널 4px, 이름표·묶음 패널 점수 2px.
- 아직 그대로: 첫 화면(Landing), 마인드맵 노드, 점수 기준 창.

## 58. 독도 추가 (2026-12-03, 사용자 요청)
- 원인: build-boundaries.mjs 의 "아주 작은 섬은 버린다"(면적) 규칙으로 독도가 빠짐 → 지도에서 바깥 나라처럼 어둡게 가려지고 해안선도 없었음.
- `scripts/data/dokdo.json`: OpenStreetMap 해안선(way 456788679 서도·456788681 동도, ODbL)을 5자리로 줄이고 약 3m 단순화(각 135·137점).
- `scripts/add-dokdo.mjs`: korea.json·sido.json(경북 47)·sgg.json(울릉군 47940)에 넣음. 여러 번 돌려도 같음. **build-boundaries 를 다시 돌리면 꼭 이것도 실행.**
- 처음엔 전국 화면용 위치 점 + "독도" 이름도 붙였으나 사용자 요청("땅만 있으면 돼")으로 뺌 → 땅(섬 모양·해안선)만.
- 처음 화면에서는 PC 관제 피드 패널 뒤(펼쳐 있을 때)·휴대폰 화면 밖이라, 지도를 동쪽으로 옮기거나 피드를 접으면 보임.

## 59. 마인드맵도 각지게 (2026-12-03, 사용자 요청)
- 브리핑 노드 둥근 16px·큰 그림자 → 4px, 그림자 없음. 분류 노드 알약(rounded-full, 2px 테두리) → 3px 모서리 + 분류색 1px 테두리, 아이콘 바탕도 네모(2px). 이슈 카드 8px·그림자 → 3px, 고른 카드 테두리 링 2px→1px.
- 관계선 이름표 2px·그림자 없음, 안내 상자 4px, 확대 버튼(.react-flow__controls) 그림자 → 가는 테두리 4px.

## 60. 타임라인 기본 중요도순 · 위성/어두운 지도 핀 진하게 (2026-12-03, 사용자 요청)
- `RadarApp` 정렬 기본값 "time" → "score" (처음 들어오면 중요도순, 시간순은 버튼으로).
- `MapView` 바깥 div 에 `data-basemap={basemap}`. 위성·어두운일 때만 `.kir-dot` 을 분류색으로 꽉 채우고 흰 아이콘·흰 2px 테두리·검은 외곽 그림자, 28px로 살짝 키움. 긴급은 진한 빨강, 고른 핀은 흰 고리. 점수표·+N 표시도 밝게. 일반 지도는 그대로.

## 61. 마인드맵 삭제 → 재난 통계 분석 (2026-12-03, 사용자 요청: 참고 사진 = 어두운 BI 대시보드)
- 지움: `src/components/mindmap/*`, `@xyflow/react`(npm uninstall), React Flow CSS, `--color-tree/--color-rel`. 연관 관계 계산(`buildRelations`, official.ts)은 그대로 — 지금 화면에는 안 보임(지도 점선으로 옮기는 안은 아직 미정).
- 뷰: `ViewMode = "map" | "stats"`, 위쪽 버튼 "재난 통계"(휴대폰 "통계"). 통계 화면에서는 타임라인(Sidebar)·날짜 고르기를 숨김. 분류 필터·HOT ISSUE 는 통계에도 적용.
- `GET /api/stats?days=7` (0=전체, 1~60). `lib/stats.ts` 가 날짜별 `getBriefing`(캐시) 을 모아 짧은 행으로 보냄: 날짜·처음 생긴 시각(메시지 중 가장 이른 시각 — publishedAt 은 마지막 갱신이라 대기질이 23시로 몰렸음)·분류·출처·종류·시도·시군구·점수. 예방·홍보·시험 문자 제외.
- `firstSeen`: 날마다 들어오는 출처(재난문자·특보·ITS·도로공사·UTIC·대기질)의 첫 자료일 → 일별 그래프에 ▼ + "막대가 커진 건 자료가 늘어서" 설명 (12/1 UTIC·대기질 추가로 12월이 크게 보임).
- `components/stats/StatsView.tsx`: 기간(오늘/7일 기본/30일/전체), 큰 숫자 4개, 분류별 막대, 기관별 도넛(기관 7곳), 지역별(시·군·구)·유형별 순위 15, 일별(분류색 쌓기)·시간대별·점수 분포. 라이브러리 없이 div/SVG. 색 `--color-chart`, `--color-chart-2`.
- 학술제 문서(커밋 안 함): 마인드맵 → 재난 통계로 고침, 사진 `3_재난통계.jpg` 새로(옛 마인드맵 사진은 이전_사진/).
- (61 추가, 2026-12-03 사용자 요청) 유형별 순위에서 에어코리아 '대기질 나쁨'은 뺌 — 날씨 앱 수준의 가벼운 일이라 '매우나쁨'만 셈, 패널 아래 "나쁨 N건은 순위에서 뺐어요". 이슈 지도·다른 통계 그래프는 그대로.
- (61 추가, 2026-12-03 사용자 요청 "상관없는 그래프가 같은 색이라 헷갈림") 색 규칙: 분류 색은 분류를 뜻할 때만(분류별 막대·일별 쌓기). 기관 도넛은 남색 단계 `--agency-1~7`(건수 많은 순), 순위·시간대·점수 분포는 무채색 `--color-chart`, 강조(가장 많은 시간대, 높은 점수 단계)는 `--color-chart-strong`. 이 변수들은 `:root`/다크 블록에 둠 — `@theme` 안에 두면 Tailwind 4 가 안 쓰는 이름으로 보고 빼 버려 밝은 화면에서 색이 사라졌음.
- (61 추가) 무채색은 "다 회색"이라 싫다고 해서 다시 칠함: 그래프마다 다른 색, 분류 색과도 안 겹치게 — 기관 도넛 자주 단계 `--agency-1~7`, 지역 순위 남색 `--chart-region`, 유형 순위 올리브 `--chart-kind`, 시간대 하늘 `--chart-hour`(가장 많은 때 `--chart-hour-peak`), 점수 분포 노랑→진홍 `--score-1~5`. 모두 globals.css `:root` + 다크 블록.
- (61 추가) 기관 도넛은 사용자 요청으로 처음처럼 분류 색에 맞춤 (행안부=재난, 기상청=기상, 에어코리아=미세먼지, 도로공사=교통, 국가교통정보센터=밝은 교통색, UTIC=집회·행사, 홍수통제소=홍수). `--agency-*` 변수는 지움. 나머지 그래프 색은 그대로.
- (61 추가) 유형별·시간대별 색이 너무 밝다고 해서 진하게: 밝은 화면 `--chart-kind #5a6e14`, `--chart-hour #2a7ba3`(최다 `#0d4a6b`), 어두운 화면 `#7d9530`, `#2f7699`(최다 `#6fb9de`).
- (61 추가) 유형별 순위 올리브가 마음에 안 든다고 해서 진한 자주(베리)로: 밝은 화면 `--chart-kind #8e2d6b`, 어두운 화면 `#b84d8c`. 시간대별은 그대로 OK.
- (61 추가) 유형별 순위 색은 사용자가 고른 진한 갈색으로 확정: 밝은 화면 `--chart-kind #7a4a2a`, 어두운 화면 `#b07a52` (올리브·베리는 별로였음).
- (61 추가) 지역별·유형별 순위 상위 1~3위 하이라이트 (Ranking): 그래프 색 네모 순위 번호, 굵은 글씨·숫자, 그래프 색 9% 바탕, 굵은 막대. 4위부터 막대 55% 흐리게. 동점이어도 순서대로 3개만 강조.
- (61 추가) 사용자 요청으로 위쪽 요약 칸(큰 숫자·분류별·기관별)도 대기질 '나쁨'을 빼고 셈 (`isLightAir`, 유형별 순위와 같은 기준), 칸 아래에 뺀 건수 안내. 일별·시간대·점수 분포·지도는 그대로 (7일 기준 전체 548 → 277건, 미세먼지 278 → 7).
- (61 추가) 일별 이슈도 대기질 '나쁨'을 뺌 (제목 옆 "대기질은 '매우나쁨'만"). 시간대별·점수 분포·지도는 아직 그대로.

## 62. 전체 점검·정리·최적화 (2026-12-03 사용자 요청 "웹·핸드폰 확인, 누락 추가, 필요없는 것 삭제, 최적화")
- 확인: 첫 화면·지도·재난 통계·수집 현황을 PC(1600)·휴대폰(390) 화면으로 찍어 봄. 빌드·타입·린트·자체 테스트 통과.
- 누락 고침: 첫 화면 소개 글에 남아 있던 "지도와 마인드맵으로" → "지도와 재난 통계로". README 를 지금 사이트에 맞게 새로 씀(옛 카카오맵·Gemini·마인드맵 설명 삭제). `.env.example` 에서 안 쓰는 카카오 키 삭제.
- 재난 통계: 시간대별·위험 점수 분포·지역 순위도 대기질 '나쁨'을 빼서 모든 숫자가 같은 기준(`counted`). 안내 문구는 요약 칸 아래 한 줄로 합침.
- 수집 빈틈: GitHub 5분 예약이 실제로는 하루 1번 정도만 돌아(gh run list 확인) 방문이 없는 시간에 재난문자·기상특보가 비었음 → 운영 PC 1시간 작업(`scripts/windows/collect-local.cmd`)에 disaster weather earthquake 추가. 수집 현황 페이지의 "GitHub 예약 5분" 표시도 사실대로 고침.
- 삭제: 안 쓰는 코드(KOREA_CENTER, PROVIDER_LABEL, REGION_SOURCE, iconSvg, 옛 `.kir-region` CSS), 남은 마인드맵 주석.
- 'AI 티' 남은 곳 정리: 지도 테두리·새로고침 알림(둥근 알약+흐림)·점수 기준 창(둥근 모서리+색 줄무늬)·수집 현황 카드(둥근+그림자)를 각진 모양으로.
- 최적화: `/geo/*` 경계 파일(시·군·구 120KB 등)에 하루 캐시 헤더 → 다시 방문할 때 안 받음.
- (62 추가) 첫 화면도 각지게: LIVE 알약 → 3px 사각, 시작하기·수집 현황·공유 버튼과 숫자 칸·QR 칸 → 4px, 시작하기의 주황 빛 그림자·떠오르는 효과 삭제, 분류 점 → 작은 사각, 레이더 이름표 모서리 8 → 3. 레이더 원·LIVE 점은 둥근 그대로.

## 63. 지도 위 "긴급 속보" 띠 (2026-12-03 사용자 요청: 뉴스 속보처럼 헤드라인, 단 8.5점 이상 핫 이슈만)
- `components/map/HotTicker.tsx`, RadarApp 의 지도 칸 맨 위(지도를 가리지 않게 위에 붙임). 지도 화면에서만.
- 대상: 지도와 같은 필터(분류·예방 문자) + 8.5점 이상 + 해제/시험 제외, 최신순. 항목 = 점수 · 분류 · 제목 · 지역 · 시각. 누르면 지도에서 그 이슈 선택.
- 글이 띠보다 길면 오른쪽→왼쪽으로 흐름(같은 글 두 벌 이어 붙여 끊김 없음, 마우스 올리면 멈춤, 움직임 줄이기 설정이면 옆으로 밀기). 짧으면 멈춰 있음.
- 0건이면 띠 자체를 숨김 (사용자 요청). HotTicker 안의 0건 문구는 지금은 안 쓰임.

## 64. 속보 띠 늘 흐르기 + 지도 글자 크기 설정 (2026-12-03 사용자 요청)
- 긴급 속보 띠: 글 길이와 상관없이 늘 **왼쪽 → 오른쪽**으로 흐름. 짧으면 띠를 채울 만큼 되풀이해 붙이고(reps) 그 두 배를 이어 반만큼 흘림 (`@keyframes kir-ticker` -50% → 0). 속도는 px 당 22ms 로 일정.
- 지도 글자 크기: 지도 오른쪽 위 [가− 보통 가+] (작게 0.85 / 보통 1 / 크게 1.15 / 아주 크게 1.3), 이 브라우저에 기억(`kir:mapfs`). MapView 가 `--mfs` CSS 변수를 깔고:
  - LIVE FEED(RadarHud): 글자·폭이 `calc(…*var(--mfs))` 로 같이 커짐. 오른쪽 비움(hudSpace = 20 + 300×배율)도 같이 → 이름표·지역 색칠이 피드에 안 가림.
  - 지도 이름표(CalloutLayer): 글자 + 상자 크기(H, labelWidth)를 같이 키워 겹침 계산이 맞음.
  - 휴대폰은 글자 크기·바탕 버튼이 두 줄 → 펼친 피드(top 5.6rem)·이름표 위 여백(92px)을 그만큼 내림.
- (64 수정, 사용자 요청 "계속 나오지 말고 한 번 나오고 없어질 때쯤 다시") 속보 띠는 글 한 벌만: 왼쪽 밖(-글 폭)에서 들어와 오른쪽 밖(띠 폭)까지 다 빠져나가면 다시 왼쪽에서 (`--tw`/`--bw` CSS 변수, 시간 = (글 폭 + 띠 폭) × 10ms — 22ms 는 느리다고 해서 올림). 되풀이해 붙이던 reps 방식은 삭제.
- (64 수정) 핫 이슈만은 허전하다고 해서 속보 띠를 **그날 5.5점 이상**으로 넓힘 (RadarApp `TICKER_MIN_SCORE = 5.5`, 최신순 최대 `TICKER_MAX = 20`건). 이름 "긴급 속보 8.5+" → "속보 5.5+". 점수 칸은 8.5+ 붉은색, 나머지는 분류 색. 왼쪽 칸은 8.5+ 가 하나라도 있으면 붉은색, 없으면 남색. 실을 이슈가 없으면 띠 숨김은 그대로. 12/3 기준 10건이 차례로 지나감.

## 65. 속보 속도·글자 세로 깨짐·이름표 폭 (2026-12-03 사용자 요청)
- 속보 띠 속도: 10 → 13ms/px (조금 느리게).
- LIVE FEED 3번의 "교통" 칸이 지역 글이 길어 눌려 세로로 깨졌음 → 작은 칸(분류 칩·점수·단계 뱃지)은 모두 `shrink-0 whitespace-nowrap`, 긴 글 쪽만 줄임(…): RadarHud, Sidebar 목록·상세 칩, LevelBadge·ScoreBadge, 점수 기준 창 뱃지. 지도 묶음 목록(kir-group-*)은 이미 nowrap 이라 그대로.
- 지도 이름표 폭을 글자에 딱 맞게: 대략 계산 대신 실제 글꼴로 canvas 측정 + 여백(테두리 1+1, 왼 4, 점수 30×배율, 사이 7, 오른 10). 웹 글꼴 다 받은 뒤(document.fonts.ready) 한 번 더 자리 계산.

## 66. 최적화 (2026-12-03 사용자 요청 "웹·핸드폰 최적화")
- 측정: Edge 헤드리스 + 느린 4G·CPU 4배 흉내 (이 PC의 AdGuard 스크립트는 막고 잼). 지도 화면 첫 큰 그림은 OSM 지도 타일이라 바깥 서버 몫이 큼.
- /radar: 경계 파일 korea.json·sido.json 을 HTML 과 함께 미리 받기(react-dom preload) → 예전엔 지도 코드가 다 온 뒤(약 4.7초)에야 받기 시작했음.
- RadarApp: 지도 코드(MapView/Leaflet)를 화면 준비를 기다리지 않고 바로 받기 시작.
- 첫 화면(/): 한가할 때 지도 코드·korea.json 을 미리 받아 둠 → '시작하기' 누르면 지도가 바로 뜸.
- 오른쪽 목록 처음 40 → 20개 (스크롤하면 20개씩 더) → HTML·글꼴 조각 덜 받음.
- 흐림 효과(backdrop-filter) 전부 뺌: 지도 이름표·지역 말풍선은 바탕을 조금 더 진하게, 점수 기준 창·휴대폰 목록 뒤 가림막은 흐림 없이. 지도 움직일 때 휴대폰 버벅임 줄임.
- 붉은 지역 깜빡임: 번짐 크기 애니메이션 빼고 채움 밝기만 깜빡임.
- 결과(느린 휴대폰 흉내): 첫 화면 큰 글 1.6초 → 1.2초, 지도 화면 6.2초 → 5.9초(나머지는 타일 서버 시간).
- (67, 2026-12-03) 속보 띠 빈칸 없애기: 한 번 지나가고 빈 띠가 오래 남는다고 해서, 같은 목록을 띠를 채울 만큼(ceil(띠폭/한벌폭)+1) 붙여 두고 한 벌 폭만큼만 오른쪽으로 옮기며 무한 반복(이음매 없음). 시간 = 한 벌 폭 × 13ms/px. 복사본은 inert (키보드·화면낭독기 중복 방지).

## 67. 전문가 점검 2~8번 반영 (2026-12-04 사용자 요청 "2번~8번 검토하고 지금 바로 고칠 수 있는건 고쳐줘")
- 3 위치: 재난문자·기상특보·미세먼지 경보·실시간 대기질은 원문에 지역 이름만 있어 지역 중심에 핀을 찍는다 → 상세 창 위치 줄에 "핀은 지역 중심 (정확한 발생 지점 아님)" (Sidebar.tsx `AREA_LEVEL_PROVIDERS`). 지진·홍수 관측소·도로 돌발은 실제 좌표라 표시 안 함.
- 4 점수: 점수 기준 창 머리에 "자체 기준" 설명 (기관 단계 순서는 지키고, 같은 단계 안에서는 인명 피해 가능성 큰 종류를 높게).
- 5 첫 화면 무게: 실제 전송은 압축돼 /radar 약 43KB, /api/briefing 약 32KB, sgg.json 은 확대 때만 받음 → 고칠 것 없음.
- 6 2분 새로고침: /api/briefing 에 ETag(내용 해시, generatedAt 제외) + `private, no-cache`, 화면은 `cache: "no-cache"` → 바뀐 게 없으면 304(0바이트). 탭이 안 보일 때는 원래도 건너뜀.
- 7 접근성: 버튼 이름·눌림 상태·목록 이름·토스트 role=status 는 이미 있었음. 지도 영역에 role=region + 설명 이름표 추가.
- 8 움직임 줄이기: 대부분 이미 처리됨. 남은 live-dot 깜빡임·animate-ping 정지, 멈춘 속보 띠에서 중복 목록(data-copy) 숨김.
- 2 수집 공백: scripts/windows/collect-quick.cmd/.vbs (재난문자·특보·지진·고속도로·홍수·미세먼지·대기질, 10분마다) 를 만들고 수동 실행 성공. 작업 스케줄러 `KoreaIssueRadar\CollectQuick` 등록 완료 (10분, StartWhenAvailable·배터리 허용). 1시간 작업(collect-local.cmd)은 `its traffic` 만.
- 개발 서버(3123)가 /radar 를 계속 다시 불러오는 현상이 있어 지도 확인은 `next build` + `next start -p 3124` 로 함.

## 68. 휴대폰 앱·웹 최적화 (2026-12-04 사용자 요청 "핸드폰 앱이랑 웹사이트 최적화 해줘")
- 측정 주의: 이 PC의 AdGuard 가 브라우저 통신을 가로채 압축을 풀어 버림 (/radar 44KB br → 336KB 무압축) → 이 PC 브라우저 측정의 HTML 도착 시간(약 5초)은 실제 휴대폰과 다름. curl 은 영향 없음(0.1~0.4초). Lighthouse(npx)는 권한에서 막힘, PageSpeed API 는 하루 한도 초과.
- 글꼴: Pretendard CSS(jsdelivr)를 화면 그리기를 막지 않게 스크립트로 붙임 (+preload, noscript). 느린 휴대폰 흉내에서 첫 화면 첫 글자 약 2.0초 → 1.2초 (이 PC 측정이라 참고값).
- 앱(홈 화면 추가): manifest 에 id, 512px 아이콘(any + maskable, public/icon-512.png — 192 아이콘과 같은 그림을 SVG 로 다시 그려 Edge 로 찍음).
- 안 한 것: 서비스 워커(오프라인) — 재난 정보가 오래된 채 보일 위험 + 학술제 직전 위험이라 보류. 첫 화면 데이터(목록 원문 전체, 압축 약 30KB) 줄이기도 보류.

## 69. 넓게 흩어진 기상특보 핀 (2026-12-05 사용자 제보 "강풍경보 8.5 핫이슈가 지도에 표시가 안 돼")
- 원인: 흑산도·홍도 강풍경보 + 제주 강풍주의보가 한 특보에 묶여 지점이 100km(MAX_SPREAD_KM) 넘게 흩어짐 → location null → 타임라인에만 보이고 지도엔 없음.
- 수정(official.ts warningIssues): 한 점으로 못 찍으면 "경보 발표·변경·연장" 줄(풍랑·해제 제외)의 지역만으로 다시 찾아 핀을 찍음 (`warningLinesOf`). 주의보만 넓게 흩어진 특보는 그대로 핀 없음.
- 수정(regions.ts ISLAND_ZONES): 섬 특보구역이 시·도 중심으로 찍히던 것 → 흑산도.홍도=신안군 흑산면, 거문도.초도=여수시 삼산면, 추자도=제주시 추자면.
- 같은 날 도로 돌발·UTIC "지연"은 PC가 03:38~12:35 꺼져 있었기 때문 (켜진 뒤 12:40 자동 수집으로 회복).

## 70. 핀이 나오는 확대 단계 10 → 9 (2026-12-05 사용자 요청 "3번 줌 하면 나오는 표시를 2번 정도 줌 했을 때 나왔으면")
- 처음 화면은 그대로(긴급·주요 이슈 이름표만). PC 처음 확대 7.x → 8 → 9 → 10 이라 기존엔 세 번 확대해야 모든 대표 마커가 나왔음.
- `SpotLayer.PIN_ZOOM` 10 → 9. CalloutLayer(이름표 숨김)도 같은 값을 쓰므로 두 번 확대하면 이름표 대신 모든 대표 마커. 시군구 경계(`SGG_ZOOM` 9)와도 같은 단계.

## 71. 핀은 한 번만 확대해도 보이게 (2026-12-08)
- 사용자 요청: 처음 화면에서 두 번 확대해야 표시(대표 마커)가 보이던 것을 한 번만 확대해도 보이게.
- `PIN_ZOOM = 9` 고정값 → `pinZoom(map) = min(9, 축소한계 + 0.5)` (SpotLayer.tsx, CalloutLayer.tsx 도 같이). 처음 화면 크기가 PC 7·휴대폰 6.75 처럼 달라서 축소 한계(=처음 화면) 기준으로 잼.
- 확인: PC 1600×900 처음 7 → 한 번 확대 8 에서 전체 마커, 휴대폰 390×844 처음 6.75 → 8 에서 전체 마커.

## 72. 해제·종료된 상황은 자동으로 숨김 (2026-12-08 사용자 요청 "특보나 비상 상황이 해지가 되면 자동으로 없어지게")
- 특보: 같은 날 나중 통보문에서 같은 특보·같은 지역이 모두 해제되면 앞선 발표·연장도 '해제'로 바꿈 (`markLiftedWarnings`, official.ts). 예: 00시 풍랑주의보 연장 → 04시 같은 바다 해제인데 00시 것이 '진행'으로 남아 있었음. 지역은 "제주도(제주도산지, 추자도)" → 하위 지역 단위로 비교하고, 그 뒤에 다시 발표되면 살아 있는 것으로 봄.
- 화면: **오늘** 날짜에서는 resolved(해제 특보·끝난 도로 사고·복구 완료 문자·홍수 해제·대기질 해소)를 지도·목록·속보에서 뺌. 목록 위 "끝난 상황 보기 (N)" 체크로 다시 보임. 지난 날짜는 기록이라 그대로 다 보임.
- 요약문 "기상특보 N건"은 지금 발효 중인 것만 셈.
- (72 추가) 최적화 점검 (사용자 요청 "웹 사이트랑 핸드폰 앱 최적화"): 실제 사이트 /radar 첫 화면 압축 약 20KB, 느린 휴대폰 흉내(1.6Mbps·CPU 4배)에서 첫 글자 0.84초·지도 끌기 평균 7ms 프레임으로 이미 가벼움. 지도 화면이 뜨자마자 로고 링크가 첫 화면(/)을 2번 미리 받던 것 → `prefetch={false}` (TopBar). 휴대폰 목록 서랍에서 새 "끝난 상황 보기" 줄 배치 확인.

## 73. 확대 안 했는데 표시가 다 보이던 문제 (2026-12-08 사용자 제보 "바로 들어가거나 재난 통계·데이터 수집 기관 보고 지도로 돌아오면 줌을 안 했는데도 표시들이 보여")
- 원인: 71의 `pinZoom(map)`이 축소 한계(minZoom)를 기준으로 하는데, 지도가 새로 그려질 때는 한계가 아직 기본값 5 → 기준 5.5 → 처음 화면 7에서 이미 다 보임. 한계는 AutoResize 가 나중에 정하지만 SpotLayer 는 다시 계산하지 않았음 (71 확인 때는 개발 화면이 이미 떠 있어 안 드러남).
- 수정: SpotLayer 가 `zoomlevelschange`(setMinZoom 때 나옴)로 minZoom 을 state 로 받아 다시 계산, CalloutLayer 도 같은 이벤트로 다시 잼. 기준 = `floor(minZoom)+1` (최대 9) — 한계가 6.75(0.25 단계)든 6(정수 단계)이든 처음 화면에선 안 보이고 한 번 확대하면 보임.
- 확인 (PC 1600×900 / 휴대폰 390×844): 바로 들어옴 핀 6/4개 → 통계 갔다 지도로 6/4개 → 한 번 확대 33/35개.

## 74. 통계의 교통은 실제 사고만 (2026-12-08 사용자 요청 "재난 통계에 교통이 너무 극단적으로 많아")
- 7일 통계 교통 624건 중 고속도로 노면 날씨 안내(도로 강우·안개·노면습기·강풍, 기상과 겹침) 191건, 차 고장·장애물 186건 → 통계에서만 뺌 (`isMinorTraffic`, StatsView.tsx). "교통사고(고장차)"처럼 '사고'가 들어간 건 셈. 지도는 그대로.
- 결과: 교통 624 → 247건 (7일). 개요 패널에 "교통은 실제 교통사고만 셈 … N건은 뺐어요" 안내 줄.
- (73 추가) 실제 사이트에서는 그래도 처음부터 다 보였음: AutoResize 가 SpotLayer 보다 앞 형제라 그 효과가 먼저 돌아, 처음 setMinZoom 의 zoomlevelschange 를 SpotLayer 가 구독 전에 놓침 (개발 화면은 StrictMode 가 효과를 두 번 돌려 우연히 맞음). SpotLayer 효과에서 `map.whenReady` + 다음 프레임에 minZoom 을 다시 읽음. **지도 표시 변경은 `next build && next start -p 3124` 로 배포용 확인할 것** (dev 서버와 동시에 빌드 가능). 확인: PC 6→36, 휴대폰 4→37 (더블탭 한 번).

## 75. 점수 기준표: 도로 6.5 두 줄 합침 (2026-12-08 사용자 요청)
- 출처 줄에 경찰청 UTIC(시내 도로) 추가, 국가교통정보센터는 국도·지방도로 고침.
- "도로 돌발상황"에서 6.5(교통사고 추돌·화재·전복) – 5.5(교통사고) – 6.5(도로 재난) 순서로 5.5가 끼어 있던 것 → 기준표에서만 "교통사고 (추돌·화재·전복 등) · 도로 재난 (땅꺼짐·침수·산사태 등)" 6.5 한 줄로 합침 (scoreGuide.ts). 점수 계산은 그대로.

## 76. 나아지는 재난문자는 묶음 가산 안 함 (2026-12-08 사용자 요청)
- 묶음 +0.2점(내용 다른 문자마다, 최대 +0.6)에서 수습·해제·복구·재개·하강·"피해 없을 것" 같은 문자는 뺌 (`IMPROVING_RE`, official.ts). 예: 창원 정병터널 사고 5.7 → 5.5 ("수습으로 2개 차로 운행중"), 대구 가천잠수교 4.7 → 4.5 ("통제 해제"), 제주 지진 문자 7.2 → 7.0 ("피해는 없을 것").
- 기준표 재난문자 안내에 "수습·해제·복구처럼 상황이 나아지는 문자도 더하지 않아요" 추가. selftest-view 에 점검 추가, 기준표 점검은 75의 합친 줄 이름으로.
- 다른 분야의 가산: 기상특보·홍수·미세먼지·대기질·기상청 지진·도로공사·ITS 는 없음(가장 센 단계/최근 발표/가장 나쁜 측정소). UTIC 는 경찰청 `important=01` 이면 +1 (최대 7).
- 미결: 제주 지진이 재난문자 '안전안내·지진' 고정 7.0 과 기상청 지진(규모 2.2 → 4.5) 두 개로 따로 뜸. 사용자에게 설명함.

## 77. 지진 재난문자도 규모 기준 (2026-12-08 사용자 요청)
- 문자에 "규모 2.2"·"규모2.2"·"M3.1" 이 있으면 `classifyEarthquake(규모, 국내)` 점수 (`quakeMagnitude`, classifySms). 규모 없으면 예전처럼 안전안내·지진 7.0. 긴급·위급 단계는 그대로 9.0/9.5.
- 묶음: 같은 묶음에 규모 적힌 문자가 있으면 그 규모로 매김 (뒤따르는 "피해 없을 것" 안내 문자가 7.0 으로 끌어올리던 것 방지). 제주 먼바다 규모 2.2: 문자 7.2 → 4.5, 기상청 자료 4.5 와 같아짐.
- 기준표: "안전안내 · 지진 (문자에 규모가 없을 때)" 7.0 + 안내 한 줄. selftest 에 점검 추가.
- 주의: python heredoc 으로 정규식에 `\b` 를 넣었다가 백스페이스 문자(0x08)가 들어갔었음 → 고침. 정규식 편집은 Edit 도구로.

## 78. 지진 점수를 기상청 재난문자 단계에 맞춤 + 범례 지진 네모 (2026-12-08 사용자 요청)
- `classifyEarthquake` 국내: 6.0+ 9.5(위급 수준) / 5.0+ 9.0(긴급 수준, 전에는 9.5) / 4.0+ 8.5 / 3.0+ 6.5 / 미만 4.5. 기준표에 "국내 규모 6.0 이상" 줄 추가, selftest 도.
- 근거 설명(사용자에게): 예전 5.0+ 9.5 는 경주(5.8)·포항(5.4)처럼 실제 피해가 난 규모를 최고 단계로 둔 자체 판단이었음. 기상청 지진 문자는 대략 6.0+ 위급, 내륙 3.5+(해역 4.0+) 긴급 → 이에 맞춤.
- 지도 왼쪽 아래 범례: 지진만 동그란 아이콘이던 것 → 다른 분류와 같은 2px 네모 (MapView.tsx).

## 79. 다시 누르면 취소 + 줄일 때 지도 그림 미리 받기 (2026-12-08 사용자 요청)
- 핀·이름표: 고른 표시를 한 번 더 누르면 선택 취소 (`toggleSelect`, LeafletMapView). "+N" 묶음 표시도 같은 묶음을 다시 누르면 목록 닫힘.
- 지역: 고른 지역을 다시 누르면 취소. 도(시·도)를 고르면 확대되며 시·군 경계로 바뀌므로, 고른 도 안의 시·군을 눌러도 취소로 봄 (ChoroplethLayer). → 도를 고른 상태에서 그 안의 시·군으로 바로 내려가기는 안 됨(취소 후 다시 누르기).
- 줄일 때 늦게 뜨던 바깥 지도: `TilePrefetch`(LeafletMapView) 가 지도가 멈출 때마다(0.4초 뒤) 화면+주변 절반을 덮는 한·두 단계 위 타일을 `new Image()` 로 미리 받음 (한 번에 최대 48장, 받은 주소는 기억). TileLayer `keepBuffer` 2→4.
- 측정 (배포용 빌드, 1.6Mbps·150ms 흉내, 왼쪽 위 구석을 4번 두 번 탭해 확대 후 줄이기): 전 0.85~1.3초·빈칸 12~24장 → 후 0.36초(줄이는 애니메이션만)·빈칸 0장. 가운데서만 확대하면 원래도 빈칸 거의 없음.
- 테스트용 `next start -p 3124` 는 TaskStop 으로 안 꺼지고 node 가 남음 → 끌 때 그 node 프로세스를 직접 종료.

## 80. 기준표에서 '안전안내 · 지진 7.0' 줄 삭제 (2026-12-08 사용자 요청)
- 저장된 지진 문자 8통 중 규모 없는 3통은 모두 "먼 바다에서 발생하여 피해 없을 것" 같은 뒤따르는 안내 → 7.0 은 과함. 규모 없는 지진 문자 = 국내 규모 3.0 미만(4.5) (`classifyEarthquake(규모 ?? 0)`), KIND_SCORE 의 지진 7.0 삭제. 기준표 안내 문장도 고침, selftest 수정.

## 81. 처음 보는 사람 기준 손질 (2026-12-08 사용자 요청 "불편하거나 이해하기 힘든 것 고쳐줘")
- 포트홀: 국가교통정보센터가 국민참여단 포트홀 신고를 `교통사고/사고` 로 보내 "○○ 교통사고"(5.5) 제목에 내용은 포트홀이었음 → `POTHOLE_RE`(포트홀·포장 파손·도로 파손)면 종류 "포트홀(도로 파손)" 4.5점(낙하물과 같은 차로 위 위험), 딱지 "도로 파손". 고속도로(장애물(포트홀))·UTIC 도 같은 이름. 기준표 줄 "낙하물·역주행·포트홀(도로 파손)", 통계의 가벼운 교통에도 포함.
- 시각 미상: 국가교통정보센터 자료 약 15%는 startDate 가 그날 `000000` (시각 모름) → 속보 띠·목록·상세에 00:00 대신 "시각 미상" (`issueTime`, 이 기관만 — 특보는 정말 0시 발표가 있음). 통계 시간대 그래프에서도 뺌(h = -1).
- 이름표: 같은 도의 다른 기상특보 둘이 "경북 · 강풍 특보"로 똑같이 뜸 → 시·도 하나로만 잡힌 특보는 원문 구역 괄호에서 첫 지역을 붙임("경북 포항 등", "경북 영덕"). `calloutText` 의 `warningPlace`.
- 범례에 "숫자는 중요도 점수 (10점 만점…)" 한 줄(PC). 속보 띠 "속보 5.5+ 13" → "속보 13건"(기준은 마우스 올리면).
- 휴대폰: ⓘ 버튼에 "점수" 글자(자리 만들려고 지도/통계 탭 그림은 휴대폰에서 뺌), 분류 줄은 끝까지 밀기 전 오른쪽 흐림 + › 표시, 글자 크기·지도 바탕 버튼은 "지도 설정" 하나로 접음.
- 손 안 댄 것: 건수가 자리마다 다름(LIVE=진행 중 전체, 타임라인=목록 옵션 반영, 지도 영역 안=보이는 범위) — 설명서 예상 질문으로 대신. 기상특보 제목("○○ 변경")은 기상청 원문 그대로.
- (같은 날 이어서) 세부 지역을 붙여 이름표가 길어지자 휴대폰에서 8.5 "강원 고성 등 · 풍랑·대설 특보" 이름표가 자리를 못 찾아 통째로 빠짐 → `placeCallouts` 가 ① 원래 글자 ② 짧은 글자(`calloutText(i, true)`, 세부 지역 없음) ③ 긴급(8.5+)이면 더 멀리(±6칸) + 다른 점 위 겹침 허용 순으로 시도. 긴급 이름표 zIndexOffset 6000(다른 이름표 점이 글자를 가리지 않게).

## 82. 분류 "전체 끄기 / 전체 켜기" 버튼 (2026-12-08 사용자 요청)
- 분류 줄 맨 앞. 다 켜져 있으면 다 끄고, 하나라도 꺼져 있으면 다 켬 (`toggleAllCats`). 다 끈 다음 기상만 켜는 식. 다 꺼진 상태가 생겨 "마지막 하나는 못 끔" 제한도 없앰. 지도·목록·통계 모두 0건으로 잘 나옴(통계 NaN 없음).

## 83. 끝난 재난문자 묶기·3.0 + "끝난 상황만 보기" (2026-12-10 사용자 요청)
- 계기: 5호선 광나루역 선로 연기. 발생 문자는 DST_SE_NM '기타'(→본문으로 "교통 장애"), 조치 완료 문자는 '교통사고'로 와서 묶음 키(종류)가 달라 따로 떴고, 원래 사건은 5.5 "진행 중"으로 남음.
- `findResolvedTarget`(official.ts): 해제·조치 완료 문자(RESOLVED_RE)는 같은 묶음 키가 없으면, 같은 시군구·같은 분류·아직 안 끝난 앞선 묶음 중 장소 이름(`PLACE_RE`: ○호선·○역·○고속도로·○터널·○대교·○교차로·○나들목·IC·JC·톨게이트, 3글자 이상, '전지역' 같은 말 제외)이 겹치는 가장 최근 것에 붙임.
- 묶음의 마지막 문자가 해제·완료면 점수 3.0 이하 (특보 해제·도로 종료와 같은 기준). selftest 에 광나루역 사례 + 장소 다른 해제 문자는 안 붙는 경우.
- 화면(RadarApp): 오늘 날짜에서 "끝난 상황 보기" → "끝난 상황만 보기". 켜면 지도 핀·타임라인 모두 끝난 것만, 끄면 진행 중만 (전에는 켜면 둘 다). 속보 띠와 LIVE FEED(`hudIssues`)는 체크와 상관없이 진행 중을 셈. 지난 날짜는 그대로 모두.
- 확인: next build + next start -p 3124, Edge 헤드리스 CDP 로 체크 전 21건(진행 중) → 체크 후 끝난 것만, 광나루역 "안전안내·해제 3.0".
- (83 이어서) 최적화 점검: 실제 사이트 /radar, 느린 휴대폰 흉내(1.6Mbps·150ms·CPU 4배): 첫 글자 0.72초, 목록 1.27초, 문서 압축 약 20KB, 스크립트 218KB, 글꼴 284KB(pretendard 부분 글꼴) → 바꿀 것 없음. 주의: 이 PC 의 AdGuard 가 페이지마다 스크립트 2.4MB를 끼워 넣고 압축을 풀어 보내서, 측정 때는 `Network.setBlockedURLs(*adguard*)` 로 빼고 볼 것(안 빼면 문서 142KB·첫 글자 15초로 잘못 나옴).
- 실시간 대기질(에어코리아 측정값, 314KB) 시간초과: 평소 2~3초인데 가끔 15초 넘게 멈춰 10분 수집 최근 60번 중 7번 실패 → 이 요청만 20초 × 최대 3번 (`getItems(path, opts)`). 측정소 목록은 0.1초라 그대로.

## 84. 기상특보 통보문을 "특보명 동작"별로 나눔 (2026-12-10 사용자 요청 "전남광주 풍랑주의보 해제된 거 아니야?")
- 09:00 통보문: (1) 강풍주의보 해제 전남광주(거문도.초도) (2) 풍랑주의보 발표 서해중부북쪽바깥먼바다 (3) 풍랑주의보 해제 남해동부앞바다 → 한 카드 "전남광주 · 5.5 진행"으로 보였음(이름표는 육지 지역, 점수는 발표 줄).
- `splitWarning(t1,t2,t3)`(official.ts): t2 줄 머리말("풍랑주의보 해제")이 2가지 이상이면 머리말별로 나눠 각각 이슈(id `kma-<번호>-1..n`), 같은 머리말 줄은 한 카드. 머리말 없는 줄이 있으면 원래대로 하나. t4(내용)는 모두 같이 씀.
- 결과: 전남광주 강풍주의보 해제 3.0 끝남 / 해상 풍랑주의보 발표 5.5 진행 / 해상 풍랑주의보 해제 3.0 끝남. selftest 추가.
- 남은 것(그대로): 바다만 있는 특보는 원래도 핀 없음(목록에만). 멀리 떨어진 두 지역(강원·경북) 대설주의보도 핀 없음.

## 85. 바다 특보·멀리 떨어진 지역 특보에도 핀 (2026-12-10 사용자 요청)
- 바다: `SEA_POINTS`(regions.ts) — 기상청 해상 특보구역(앞바다 세부구역·먼바다 안쪽/바깥/북쪽/남쪽·전해상)의 대략 바다 위 위치. `locateSea`: 괄호 세부구역이 있으면 평균, 없으면 큰 구역. `locateWarningAreas` 는 육지 지역이 하나도 없을 때만 바다 점을 씀(`sea: true`), "해상"도 바다로 봄. 이름표: 바다 한 곳이면 그 이름, 여러 곳이면 "제주도앞바다 외 1곳".
- 멀리 떨어진 지역: 한 점으로 못 찍고(100km 넘게 흩어짐) 경보 줄 대안도 없으면 `clusterTagged` 로 가까운 지점끼리 묶어 카드를 나눔(id `…-a`, `-b`). 예: 강원(화천·인제)+경북(봉화) 대설주의보 → 강원 카드 + 경북 카드.
- 이름표(callouts `warningPlace`): 여러 도가 든 통보문이면 그 카드의 도 괄호를 씀("경북 화천 등" → "경북 봉화"), 세부 지역은 쉼표·점 모두로 나눔("거문도.초도" → "거문도 등"), 바다 이름표엔 안 붙임.
- 저장된 특보 190통 전체: 카드 357장, 핀 없음 0장(전엔 바다·흩어진 지역 다수), 바다 핀 177장. selftest 갱신(바다 1곳·세부구역 평균·모르는 바다·나눈 카드 핀).

## 86. 보안 헤더·Dependabot·Vercel 예약 수집 (2026-12-12 사용자 요청 "사이트 보안하자", "컴퓨터를 꺼도 서버가 잘 유지되게")
- 보안 헤더(`next.config.ts`): HSTS(2년), CSP 막는 모드 — 바깥은 글꼴(jsdelivr), 지도 타일(OSM·ArcGIS)만 허용. 새 바깥 출처(타일·글꼴·스크립트)를 넣으면 CSP 에도 추가할 것. 주의: 이 PC 의 AdGuard 가 모든 응답(localhost 포함)에서 CSP 헤더를 지움 → 시험은 headless Edge + CDP `Fetch.fulfillRequest` 로 헤더를 다시 붙여서 함. 막는 모드로 랜딩·지도(일반·위성)·상태 페이지 위반 0건.
- GitHub: secret scanning·push protection 은 원래 켜져 있었음. Dependabot 알림·자동 수정 PR 켬. PR #1(cross-spawn)·#2(minimatch) 합침 → 알림 0건.
- Vercel 예약 수집: `src/app/api/cron/collect/route.ts`(`@vercel/schedules` `handleSchedule` → `refreshIfStale()`), `vercel.json` 의 `schedule/v1beta` 트리거 + `schedules.collect-official`(`*/15 * * * *`, Hobby 라 지터 15분 → 실제 15~30분 간격). 공개 주소 없음(바깥 POST 404). 확인: `vercel schedules inspect collect-official`, `vercel schedules executions list collect-official --since 1d`, 한 번 돌리기 `vercel schedules invoke collect-official`(PowerShell 에서 실행; Git Bash 는 vercel 경로가 깨짐). collection_logs 의 trigger 는 방문 수집과 같은 `api`.
- PC 를 꺼도: 재난문자·특보·지진·고속도로·홍수·미세먼지·대기질 계속 수집. 도로 돌발(ITS)·도시 교통(UTIC)만 PC 작업이 필요(클라우드에서 막힘). 오라클 무료 서버는 2026-12-12 가입 화면에 한국 지역이 없어서(일본·인도·싱가포르·호주만) 중단.

## 87. 디자인 스킬로 화면 손질 (2026-12-12 사용자 요청 "설치한 스킬들로 사이트 확인해서 보기 좋게")
- 상단 바(TopBar): PC 1840px 미만에서 오른쪽 버튼들만 둘째 줄로 떨어져 어수선했음 → 분류 필터를 둘째 줄에 따로 두고, 첫 줄은 로고·화면 전환 / 테마·점수·HOT ISSUE·날짜·마지막 수집. 1840px 이상은 한 줄 (globals.css --breakpoint-3xl; min-[...] 로 쓰면 md: 보다 앞에 놓여 안 먹어서 1920 화면이 세 줄이 됐던 것을 같은 날 고침). 휴대폰은 그대로.
- 첫 화면: 핫이슈 0건이면 숫자를 주황 대신 흰색. 레이더 이름표 폭을 글자 종류별로 어림해 오른쪽 빈칸 없앰 (Landing.tsx textWidth).
- 공통(globals.css @layer base): 버튼 누를 때 scale 0.97 (목록 한 줄 버튼 .w-full·.kir-group-item 제외, 움직임 줄이기 설정이면 끔), 키보드 이동 때만 보이는 포커스 테두리(:focus-visible, accent 색). 날짜 select 의 outline-none 제거.
- 지역 툴팁 모서리 10px → 4px (계기판 스타일), 핀 hover 확대는 마우스일 때만.
- (같은 날 추가) 수집 현황 페이지·상단 "마지막 수집" 설명 문구를 Vercel 예약 수집 기준으로 고침 (src/lib/status.ts, status/page.tsx, TopBar.tsx). 재난문자·특보·지진의 '지연' 기준 30 → 45분 (예약이 실제 15~30분 간격).

## 88. 재난 통계 그래프 등장 애니메이션 (2026-12-12 사용자 요청 "막대 바나 원형 비율이 자연스럽게 올라가게")
- 막대(분류별·지역/유형 순위·일별·시간대·점수 분포)는 0에서 자라고(transform scaleX/scaleY, 1초, 강한 ease-out), 막대마다 45~60ms 시간차(많으면 전체 0.65초 안), 숫자는 막대 뒤에 살짝 늦게 나타남. 도넛은 mask 고리를 12시부터 시계 방향으로 걷어 내며 채움(1.3초). 같은 날 "살짝만 느리게" 요청으로 0.7→1초, 0.9→1.3초로 늘림.
- 통계 화면에 들어올 때·기간 버튼으로 새 자료를 받을 때 재생(StatsView loadId 로 그래프 묶음 다시 그림). 분류 필터로 길이만 바뀔 땐 width/height 전환으로 부드럽게. 움직임 줄이기 설정이면 안 움직임. CSS 는 globals.css .kir-grow-x/.kir-grow-y/.kir-donut-sweep/.kir-fade-in.

## 89. 실시간 타임라인 구분 (2026-12-12 사용자 요청 "다 같은 색이라 구분이 잘 안 가")
- 각 줄 왼쪽에 분류색 아이콘 칸(30px 각진 네모, 분류색 14% 바탕 + 30% 테두리, 글자 크기 --fs 따라감). 위 줄의 분류 글자 앞 작은 아이콘은 빼고 글자만 분류색.
- 점수는 상자(ScoreBox, CategoryIcon.tsx): 통계의 위험 점수 분포와 같은 구간·색(--score-1..5, 노랑→진홍). 낮은 점수는 옅게(28·40·62%), 7점 이상은 꽉 채우고 흰 글자. 상세 패널의 점수 표시(ScoreBadge)는 그대로.
- 왼쪽 색 띠·알약 모양은 여전히 안 씀.

## 90. 휴대폰·태블릿·좁은 PC 화면 최적화 (2026-12-12 사용자 요청 "휴대폰 화면도 확인하고 웹이랑 핸드폰 화면 최적화")
- 휴대폰 지도 이름표가 0개였음: 화면 390px 에 긴 이름("고속도로 서울양양선 · 교통사고")이 점 왼쪽·오른쪽 어디에도 안 들어가 전부 빠짐. lib/callouts.ts placeCallouts 에 `loose`(휴대폰만): ①긴급이 아니어도 다른 점 위에 겹쳐 놓기 ②그래도 없으면 점 위·아래 줄에 화면 안으로 밀어 넣고(너무 길면 화면 폭만큼, 글자 …) 지시선은 상자 위·아래 변으로 곧게(Placed.vertical).
- 태블릿·좁은 PC(창 1280px 미만): 관제 피드(LIVE FEED)가 지도 절반을 가렸음 → 오른쪽 위 접힌 알약으로 시작(RadarHud side="right"), 남한을 피드 옆으로 밀지 않음(CenterHome·homePadding narrow), 이름표·지역 오른쪽 비움 0.
- 목록 칸 폭: 화면의 42% 까지만(clampWidth), 저장값이 없어도 처음에 적용 → 768px 에서 목록이 지도보다 넓던 것 고침. 목록 글자 배율은 최소 0.9(--fsd). 필터 상자 설명은 한 줄로 줄이고(…) 체크 칸은 줄바꿈 안 함.
- 지도 범례의 "숫자는 중요도 점수" 설명 줄은 xl(1280px+)에서만.
- 수집 현황 페이지: 휴대폰에서 테마 버튼이 홀로 한 줄 → "지도로 돌아가기"와 같은 줄 오른쪽.
- 확인: 390·768·1024·1280·1440·1920 폭 캡처 (next build + start). dev 화면의 "1 Issue" 표시는 CSP 가 개발 모드 eval 을 막는다는 안내라 실제 사이트와 무관.

## 91. 추가 아이디어 1·2·3·5번 (2026-12-12 사용자 요청 "추가 아이디어") — 작업 중 PC 블루스크린(0xD1 드라이버 오류)으로 꺼졌다가 이어서 마무리
- ① 평소 대비: lib/anomaly.ts(computeAnomaly) + /api/anomaly. 오늘 시·도×분류 이슈 수를 지난 30일 "같은 시각까지" 평균과 비교. 매일 자료가 생기는 출처(재난문자·도로 돌발)는 자료 있는 날만 평균(PC 꺼진 날 0건 처리 방지), 자료 7일 미만이면 숨김. 관제 피드에 "평소보다↑" 한 줄, 재난 통계 맨 위에 "오늘, 평소와 비교하면" 칸. 세는 기준은 통계와 같음(lib/statsFilters.ts 로 StatsView 에서 옮김: 대기질 나쁨·가벼운 도로 안내 제외).
- ② 재난 연쇄선: components/map/RelationLayer.tsx. briefing.relations(official.ts RELATION_RULES)를 원인→영향 휜 점선 화살표로. 이슈를 고르면 그 연결만 밝게, 지도 오른쪽 위 "연쇄 N" 버튼으로 전부 흐리게 보기(kir:chains 에 기억).
- ③ 하루 재생: lib/replay.ts + ReplayBar/ReplayLayer. 1배 = 1초에 30분, 1·2·4배, 끌어서 이동. 재생 중엔 그 시각에 진행 중이던 이슈만 지도·목록·관제 피드에. PC 는 날짜 칸 옆 ▶, 휴대폰은 "지도 설정" 메뉴 안.
- ⑤ 리포트 카드: /api/report (next/og PNG 1200×630, Pretendard 를 jsdelivr 에서). ReportDialog 로 보기·저장·공유(휴대폰은 공유 창으로 그림 파일). /radar 의 Open Graph 그림도 이 카드 → 카톡에 주소 보내면 미리보기로 뜸. 카드 숫자(오늘 N건·분류 막대)는 평소 대비와 같은 통계 기준으로 셈(처음엔 111건 vs -59%(28건 기준)로 어긋났음), 지도 점은 전부.
- 확인: tsc·eslint 통과, next build + start 로 PC 1600·휴대폰 390 캡처, 콘솔 오류 없음.
- 91-1 (같은 날 사용자 요청 "연쇄 화살표가 잘 안 보여서 찾기 힘들어 … 연쇄를 누르면 타임라인에 연쇄가 되는 것들만"): 연쇄 켜기 상태를 MapView → RadarApp(chainsOnly)으로 옮김(브라우저 기억은 뺌, 날짜 바꾸면 꺼짐). 켜면 ①지도가 모든 연쇄가 보이게 맞춰 날아가고 ②선은 굵게(4px)·어두운 테두리·흐르는 점선·큰 화살표·끝점 고리, 연결 8개 이하면 이름표 전부 ③목록은 연쇄 이슈만(지도 영역과 상관없이), 원인 → 영향 순서로 붙이고 카드마다 "원인/영향 · 화재 연기 → 근처 대기질" 줄, 위에 "재난 연쇄 N개 ✕ 전체 보기" 띠. 연결이 0개면 연쇄 버튼은 눌리지 않음.
- 91-2 (같은 날 사용자 요청 "평소와 비슷하면 가장 아래에, 늘어난 지역이 있을 때만 맨 위로"): StatsView Anomaly 칸 — 급증(위쪽 분류 필터 적용 후)이 없으면 `order-last`로 통계 맨 아래, 있으면 맨 위에 노란 테두리 + [주의] "오늘 평소보다 늘어난 곳이 있어요". 확인은 /api/anomaly 응답에 가짜 급증을 끼운 캡처로.
- 91-3 (같은 날 사용자 요청 "리포트 카드 숫자가 올라가다 멈추는 애니메이션 · 색이 다 남색이라 다양하게 · 주요 이슈도 카테고리 색"): 카드 그림을 lib/reportCard.tsx(renderCard(data, p))로 옮겨 서버 PNG(next/og)와 화면이 같이 씀. /api/report?format=json 이 카드 숫자(CardData)를 줌. ReportDialog 는 그 숫자로 카드를 직접 그려 1.6초 동안 숫자 0→실제 건수, 막대 차오름, 지도 점 차례로 켜짐, 주요 이슈 차례로 들어옴(움직임 줄이기면 바로 끝 모습). 저장·공유는 PNG 그대로. 색: 어두운 바탕용 밝은 분류색 BRIGHT(사이트 분류색은 남색 위에서 칙칙함) — 맨 위 분류 비율 띠, 지도 점·윤곽(청록), 큰 숫자 하늘색·긴급 빨강·평소 대비 감소 초록/증가 노랑, 주요 이슈 점수 상자와 분류 이름을 분류색으로, 범례 글자도 분류색.
- 91-4 (같은 날 사용자 요청 "(AI 없음) 지워 주고 왼쪽 대한민국 지도를 좀 더 디테일하게"): 리포트 창 설명과 카드 아래 글에서 "AI 없음"을 뺌(/radar 공유 설명 문구에는 아직 남아 있음). 카드 지도는 해안선 점을 빼지 않고 작은 섬까지 전부 + 시·도 경계(public/geo/sido.json, 가는 청록 선)로. 카드 JSON 은 약 100KB. 서버를 켠 뒤 첫 PNG 는 글꼴을 받느라 약 9초, 그다음부터는 0.2초.
- 91-5 최적화 (같은 날 사용자 요청 "올려주고 최적화"): 라이브 측정 — 첫 화면 JS 약 210KB(br), 데워진 뒤 응답 0.04~0.13초, 식은 서버 첫 요청 1~2초(/api/anomaly 2.3초: 전체 기간 브리핑을 읽음). ①/api/anomaly·/api/stats 를 CDN 1분 저장(public, s-maxage=60, stale-while-revalidate=300) — 방문자마다 서버 함수를 깨우지 않음 ②리포트 카드 창(ReportDialog + reportCard)은 누를 때만 받음(next/dynamic). 참고: 7581059 푸시 때 Vercel 자동 배포가 안 걸려서 빈 커밋으로 다시 걸었음 — 푸시 뒤 `gh api repos/napdis-04/korea-issue-radar/commits/<sha>/status` 로 Vercel 상태가 붙는지 확인.

## 92. 경로 확인 (2026-12-17 사용자 요청 "출발지와 목적지 검색하면 가는 길 그 사이에 무슨 일이 있는지") — 추가 아이디어 4번
- 카카오로 하기로 함(사용자 선택). 키: Kakao Developers 앱의 **REST API 키** → 환경 변수 `KAKAO_REST_KEY` (서버 전용, maskSecrets 대상). 같은 앱 [제품 설정 > 카카오맵] 사용 설정 ON 필요. 자동차 길찾기(카카오모빌리티)는 앱에 따라 데브톡 사용 권한 신청이 필요할 수 있음 → 401/403 이면 "키가 맞지 않거나 기능이 꺼져 있음" 안내.
- 서버: lib/kakao.ts (searchPlaces = dapi.kakao.com 키워드 검색 8곳, findRoute = apis-navi.kakaomobility.com/v1/directions 추천 경로, 경로 점은 30m 간격으로 솎음 + 도로 이름). /api/places?q= (CDN 하루), /api/route?o=lat,lng&d=lat,lng (한국 범위만, CDN 5분).
- 화면: 지도 오른쪽 위 "경로" 단추(휴대폰도 지도 설정 밖) → RoutePanel(PC 왼쪽 위 352px, 휴대폰 위 전체폭 → 찾으면 한 줄 요약으로 접힘). 출발·도착 자동완성(0.25초 쉬고 검색, ↑↓ Enter Esc, 출발은 "내 위치" — Permissions-Policy geolocation=(self) 로 바꿈). 둘 다 고르면 바로 경로 찾음. 요약: 거리·예상 시간·가는 길 이슈 수, 분류별 건수, 지나는 도로.
- 판정: lib/routeMatch.ts (화면에서 그날 이슈로 계산). 경로 선에서 출처별 거리 안: 도로 사고 0.6km, 홍수 2km, 재난문자 3km(읍면동 가운데 점), 대기질 5km, 기상특보 15km(구역 가운데 점이라 근사), 지진 30km. 해제·예방·시험 제외. 경로 중엔 지도·목록이 그 이슈만, 목록은 출발지에서 가까운 순 + 카드에 "경로 · 출발 20km 지점 · 길에서 300m", 목록 위 하늘색 띠 "A → B 가는 길 이슈 N건 ✕ 전체 보기". 하루 재생·연쇄·지역 고르기와는 서로 끔.
- 지도: RouteLayer (어두운 테두리 + 하늘색 선, 출=하늘색·도=노란 네모 + 이름표). 찾으면 PC 는 패널(왼쪽 392px)·관제 피드를 비우고 경로 전체로 날아감.
- 확인: tsc·eslint 통과, next build + start 에서 /api/places·/api/route 를 CDP 가짜 응답으로 바꿔 PC 1600·휴대폰 390 캡처(서울역 → 동대구역, 오늘 고속도로 이슈 4건), 콘솔 오류 없음. 실제 카카오 호출은 키를 받은 뒤 확인해야 함.
- 2026-12-18: 사용자 카카오 계정에 앱 "KOREA ISSUE RADAR"(ID 1700723)를 새로 만들고 카카오맵 사용 설정 ON. REST 키를 .env.local `KAKAO_REST_KEY` 에 넣음(Vercel 은 아직). 실제 호출 확인: 장소 검색·길찾기 정상(데브톡 권한 신청 필요 없었음). 길찾기는 출발·도착 점 바로 옆 도로에 유고가 있으면 카카오가 거절함(예: 동대구역 KTX) → lib/kakao.ts 가 그 끝점을 100m·250m 옮겨 최대 8번 다시 찾도록 함. 화면 확인: 서울역 GTX-A → 동대구역 292km·4시간 14분·가는 길 이슈 4건.
- 2026-12-18 휴대폰 손봄 (scratchpad phone.mjs: Edge 헤드리스 390x844·360x640 에서 경로 검색 전 과정 캡처): ① 경로를 찾으면 서랍을 반쯤 올리던 것을 **접힘(peek)** 으로 — 반쯤 올리면 지도가 100px 남짓만 남아 서울→부산 길 끝이 서랍에 가렸음. 목록은 서랍을 올려서 봄. ② 경로 맞춤은 실제 서랍 높이(접힘이면 0)만큼만 비움, 위쪽 84px(한 줄 요약 아래). ③ 휴대폰 입력칸 글자 16px (iOS 가 16px 미만 입력칸에 초점 오면 화면을 확대함). ④ 접힌 한 줄 요약에 거리·예상 시간 추가. ⑤ 자동완성 목록 높이 min(16rem, 100dvh-26.5rem) — 작은 화면에서 서랍 밑으로 안 내려감.

## 93. 내 위치 (2026-12-18 사용자 요청 "핸드폰에서는 자기 위치 허용하는 창이 뜨고 허용을 하면 내 위치가 표시")
- components/map/MyLocationLayer.tsx (LeafletMapView 안). 휴대폰(폭 768 미만)은 지도를 열자마자 watchPosition → 브라우저 위치 허용 창. 허용하면 흰 테두리 파란 점 + 퍼지는 고리(움직임 줄이기 설정이면 멈춤) + 정확도 원(3km 미만일 때), 움직이면 따라감. 지도는 저절로 움직이지 않음(전국 화면 유지).
- 오른쪽 아래 40px 단추(조준 모양): 위치가 있으면 그곳으로 날아감(줌 13 이상, 서랍이 올라와 있으면 그만큼 위로). 거부됐으면 "위치 권한이 꺼져 있어요. 브라우저 설정에서…" 5초 안내. PC 는 처음에 묻지 않고 단추를 눌렀을 때만 물음.
- 확인: scratchpad me.mjs (Edge 헤드리스 390x844). 헤드리스 Edge 는 권한을 줘도 위치를 거부하므로 navigator.geolocation 을 가짜로 바꿔 확인(서울시청). 거부 경우는 Browser.setPermission denied. 실제 휴대폰 허용 창은 https(실제 사이트)에서만 뜸.


## 94. 사이트 전체 점검 (2026-12-18, web-design-guidelines 기준 + 실제 사이트 측정)
- 실제 사이트: /, /radar, /status 콘솔 오류 없음. /radar LCP 0.76초, CLS 0.062, DOM 1,203개. JS+CSS 압축 219KB, /radar HTML br 49KB. /api/stats CDN HIT 0.07초.
- 고침: 머리줄 "KOREA ISSUE RADAR" 를 h1 로(/radar 에 제목이 없었음, translate="no"), 단추·링크·입력에 touch-action: manipulation(휴대폰 두 번 눌러 확대 막기), 하루 재생 고리에 움직임 줄이기 설정 반영.
- 그대로 둠: 목록 가상화(최대 수백 건이라 불필요), 본문 건너뛰기 링크, 날짜 형식 Intl 전환(한국어 전용 사이트).
- UTIC 은 2026-12-15 무렵부터 실패: 이 PC 공인 IP 가 승인 대역 밖으로 바뀜(resultCode 03). 사용자가 새 IP 로 재신청해야 함 (IP 는 저장소에 적지 않음).

## 95. 디자인 다듬기 (2026-12-18, 사용자 "추천 순서대로 고쳐줘")
- 유형 이름 합치기: lib/statsFilters.ts `kindGroup` — "○○ 특보"→"○○", 교통사고(추돌·단독…)·단독사고→교통사고, 고장/고장차/고장 차량→고장 차량, 낙하물/장애물→낙하물·장애물, 도로 강설→도로 적설. 통계 유형별 순위와 평소 대비(anomaly)에만 적용, 원본·지도는 그대로. 글자가 깨진 "대기질 ?쁨" 1건도 '나쁨'으로 빼도록 isLightAir 를 넓힘(원인은 아직 모름).
- 중복 줄이기: 지도 LIVE FEED 의 TOP 5 를 처음엔 접어 둠(PC 포함, "펼치기"로 열림). 같은 이슈가 속보 띠·이름표·TOP 5·목록에 네 번 나왔음.
- 통계: 지역·유형 순위 15위 → 10위(RANK_MAX), 오른쪽 그래프 높이 키움(일별 170·시간대별 150·위험 점수 130) → 두 칸 높이가 거의 같아짐. 유형별 막대는 그 유형이 가장 많이 속한 분류 색(colorOf). 갈색 --chart-kind 는 2026-12-03 사용자가 고른 색이었음 — 되돌리려면 colorOf 만 빼면 됨.
- 첫 화면: 핫이슈 칸은 핫이슈가 있을 때만 보임(없으면 진행 중·마지막 수집 두 칸, 가운데 모아 구분선으로 나눔). "없음" 표시는 사용자가 어색하다고 해서 뺌.
- 첫 화면 글씨 키움 (2026-12-18 사용자 "양옆 공백이 있으니 작은 글씨 더 잘 보이게"): 전체 폭 1240→1340px, 왼쪽 칸 560→600, 레이더 560→620(80vh), 사이 간격 넓힘. LIVE 배지·설명·숫자 칸·분류 범례·QR 안내 글씨를 1~2px 키우고 더 밝게(PC 는 lg: 로 더 크게). 레이더 이름표 13→15px(LABEL_FS, 높이 32).
- 첫 화면 레이더 꾸미기 (2026-12-18 사용자 "오른쪽 지도를 디자인적으로 예쁘게"): 스코프 반지름 262 + 바깥 테(292) 사이에 방위 눈금(5°/30°)과 방위 글자(N·E·S·W, 030…330), 거리 고리를 실제 100·200·300km(KM100)로 + 거리 글자, 네온 해안선(흐린 빛 한 겹 feGaussianBlur + 또렷한 선, 위→아래 옅어지는 땅 색), 빛줄기 앞머리에 밝은 선, 빛줄기가 지나갈 때 점마다 고리가 한 번 퍼짐(.landing-ping, 박자는 phaseDelay 로 문서 시계에 맞춤 — SWEEP_S 와 css 5.5s 같아야 함). 휴대폰은 작은 눈금 숫자·거리 글자 숨김(max-sm:hidden). 눈금 글자 좌표는 소수 첫째 자리로 반올림(서버·브라우저 sin 끝자리 차이로 hydration 경고 났음). 움직임 줄이기면 빛줄기·고리 멈춤.

## 96. 휴대폰 QR (2026-12-18 사용자 "이슈 지도나 재난통계에도 핸드폰에 설치할 수 있는 QR")
- components/PhoneQR.tsx: 머리줄(TopBar) 오른쪽 "어둡게" 앞 휴대폰 모양 단추(PC 전용, md 이상) → 단추 아래 작은 창: /qr.svg + 주소 + "앱처럼 설치하기"(안드로이드 Chrome ⋮ → 홈 화면에 추가 / 아이폰 Safari 공유 → 홈 화면에 추가). 바깥 누르기·Esc 로 닫힘. 머리줄이 지도·통계 공통이라 두 화면 모두에 있음.
- 머리줄이 1920px 에서 두 줄로 넘어가서: 휴대폰 단추와 어둡게 단추 글자는 2000px 이상에서만(하루 재생·리포트와 같은 규칙), 그 아래는 그림 + 마우스 올리면 설명. 1440·1600·1920·2100 에서 단추 넣기 전과 머리줄 높이가 같음을 확인.

## 97. 처음 쓰는 사람 점검 1~4 (2026-12-18 사용자 "1~4까지만 순서대로")
1. 지역 찾기: map/RegionSearch.tsx — 지도 오른쪽 위 "지역" 단추(경로 옆) → 시·도/시·군·구 이름 검색(geo/sido·sgg.json, ChoroplethLayer 의 loadGeo 캐시 공유, "경기도"·"서울특별시"처럼 긴 이름도). 고르면 SelectedRegion 에 fly:true → ChoroplethLayer 가 그 경계로 날아가고 목록은 그 지역만. 내 주변: MyLocationLayer 가 내 위치로 갈 때 9초 동안 "내 주변 10km 진행 중 이슈 N건 + 가장 높은 점수 이슈(누르면 선택)" + 점선 10km 원.
2. 점수 말: CategoryIcon BAND_WORD(낮음·보통·관심·높음·위험, scoreBand 와 같은 구간)를 목록 점수 상자에 붙임. "주의"는 주의보와 헷갈려 "관심". 점수 기준 창 색 구분·통계 점수 분포도 같은 5단계로 맞춤(예전 4단계 SCORE_TIERS 는 화면에서 안 씀). 필터 문구: 위치 없는 이슈도 보기 / 홍보 문자도 보기 / 이미 끝난 것 보기.
3. Welcome.tsx: 처음 한 번 3단계 안내(localStorage kir-welcome-v1), 휴대폰은 아래에서 올라옴. 점수 기준 창 "처음 사용법 다시 보기"로 다시 엶(OPEN_WELCOME 이벤트).
4. "시각 미상" → "시각 정보 없음"(format.issueTime), 속보 띠는 시각 모르면 시각 칸을 아예 뺌. 속보 띠에서 교통 이슈가 같은 종류(kindGroup) 3건 이상이면 "교통사고 N건 · 고속도로 외" 한 줄로 묶음(누르면 점수 높은 것 선택). 위 "속보 N건" 숫자는 묶기 전 건수 그대로.

## 98. 처음 쓰는 사람 점검 2차 (2026-12-20 사용자 "하나씩 작업량이 적은 것부터", 8번은 영어로 통일, 2번 UTIC 는 Oracle 한국 리전 기다리는 중이라 제외)
- 8 이름 통일: 화면 글자 "핫이슈" → "HOT ISSUE" (ScoreGuide 설명, 첫 화면 숫자 칸, scoreGuide.ts). 코드 주석은 그대로.
- 13 지도 이름표: callouts.shortSea — "동해남부북쪽바깥먼바다 외 1곳" → "동해남부 북쪽 먼바다" (안쪽/바깥·"외 N곳"은 상세 창에서).
- 4 점수 말: 속보 띠(HotTicker)와 첫 화면 레이더 이름표에도 "높음 7.0"처럼 scoreWord 를 붙임.
- 6 평소 대비: anomaly.isSmallSpike(오늘 5건 미만) → 배수 대신 "3건 (평소 1건)", 통계는 "▲ +N건"과 회색 "참고"(노란 "주의" 강조는 5건 이상일 때만).
- 7 분류 버튼: 지금 목록 조건에서 0건인 분류는 글자를 흐리게, 마우스를 올리면 "N건". 숫자를 버튼에 붙였더니 머리줄이 두 줄로 넘쳐서 뺌 (RadarApp catCounts → TopBar). 통계·재생·경로 중에는 안 씀.
- 3 지역 선택 시 LIVE FEED: LeafletMapView 가 고른 지역 이슈만 RadarHud 에 넘기고 이름("경북"/"전국")을 표시, 평소 대비 줄도 그 시·도만.
- 11 주소: 통계 화면 = /radar?view=stats (pushState + popstate → 새로고침·공유·뒤로 가기).
- 12 로딩: 지도 코드 받는 동안 어두운 레이더 원 + 회전 띠(MapLoading), 통계는 회색 칸(StatsSkeleton, StatsView 계산 중도).
- 1 숫자 기준: "마지막 수집"은 첫 화면·위쪽 막대가 같은 규칙(format.mainCollectedAt: 재난문자·기상특보 최근)을 씀, 첫 화면엔 "N분 전"(위쪽 막대는 15분 넘게 오래됐을 때만). 통계 "오늘 전체" → "오늘 새로 생긴 이슈" + 지도 "진행 중"과 다른 이유 설명(마우스).
- 5 버튼: 그림만 있는 버튼(휴대폰·테마·리포트)과 HOT ISSUE 에 빨리 뜨는 설명(globals.css .kir-tip + data-tip). "연쇄 0"은 이어진 이슈가 없으면 숨김. 글자 크기 가운데 칸 "글자 보통".
- 10 상세 창: PC 도 상세를 열면 목록 자리를 다 씀 + 위에 "‹ 목록으로". 닫으면 방금 본 카드로 목록을 맞춤.
- 9 정확한 위치: 새 재난문자 본문에 주소(지번 "남산면 서천리 28-5"/도로명 "중앙로 123")가 있으면 store.locateSms 가 카카오 주소 검색(lib/kakao geocodeAddress, analyze_type=exact, 받은 시·군·구를 앞에 붙임, 결과 딱 1개일 때만)으로 좌표를 붙여 raw_events.latitude/longitude 에 저장. 한 번 수집에 최대 30건. 이미 저장된 문자는 예전 좌표를 이어 씀(수집기가 늘 null 을 줘서 덮어쓰지 않게). official.exactSmsLocation → location.exact=true, 상세 창 "핀은 문자 속 주소 위치". 시·도 전체 문자는 안 찾음. 이미 저장돼 있던 문자(예: 12-20 춘천 화재)는 소급하지 않음.
- 위쪽 막대 높이 통일 (사용자 "카테고리랑 QR·다크모드·점수기준 버튼이 같은 줄에 있지 않아"): 단추 높이가 28~36px 로 제각각이라 위아래 선이 어긋났음 → globals.css .kir-ctl (PC 36px)을 지도/통계 전환·분류 줄·휴대폰·테마·점수 기준·HOT ISSUE·날짜·리포트에 붙임. 모두 위 13px·아래 49px 로 맞음을 확인.

## 99. 평소 대비 칸 채우기 (2026-12-20 사용자 "평소보다 많은 곳 나오는 칸이 좀 비어 보여")
- 오른쪽을 두 칸으로: (왼) 평소보다 많은 곳 + 그 아래 "오늘 한눈에"(전체 증감 %, 가장 많은 분류, 가장 많은 시·도) / (오) "시·도별 오늘 · 평소" 막대 — 막대 = 오늘, 검은 세로 눈금 = 같은 시각까지 평소, 오늘 많은 순 8곳, 평소보다 크게 많으면(isSpike) 막대가 갈색. 위쪽 분류 필터를 따름.
- 데이터: computeAnomaly 결과에 bySido(시·도 × 분류 전부) 추가. StatsView TodaySummary·SidoBars.
- 색 추가 (사용자 "색이 너무 없어"): 시·도 막대를 분류 색으로 쌓음(범례는 막대에 나온 분류만), 크게 늘어난 시·도 이름은 갈색 ▲. "오늘 한눈에"는 줄마다 작은 색 사각형 + 색 꼬리표(전체=증감 초록/갈색, 분류=그 분류 색, 시·도=그곳 주 분류 색). 왼쪽 색 띠 칸은 사용자가 싫어하는 모양이라 쓰지 않음.
- 평소 소수점 없앰 (사용자 "몇건 미만 아니면 아예 평소는 지우는게"): anomaly.usualText — 1 미만은 "1건 미만", 그 외 "약 N건"(반올림). 통계 왼쪽 "평소 약 48건", 늘어난 곳 "평소 1건 미만", 시·도 막대 "3 / 2"·"2 / 1 미만", 지도 LIVE FEED 한 줄도 같은 말. 막대 눈금도 화면 숫자와 같은 값(1 이상은 반올림, 1 미만은 실제 값)에 그림 — 사용자: "충북 1 / 1"인데 눈금이 막대 끝과 달라 오류처럼 보임.
- 지도 이름표 "먼바다" → "바다" (2026-12-20 사용자 "먼바다는 추상적"): callouts.shortSea 를 모든 기상청 바다 구역에 맞게 다시 씀 — 안쪽/바깥/중간은 빼고 방향(북쪽·남동쪽…)은 남김. "동해남부 북쪽 바다", "제주도 남동쪽 바다", "남해동부 바다", 앞바다는 "강원남부 앞바다". 오른쪽 목록·상세 창은 기상청 원래 이름 그대로.
- 지난 재난문자 소급 (2026-12-20 사용자 "화재 누르면 아직 정확한 발생 지점 아님"): 위치 찾기는 새 문자에만 붙어서, 그 전에 저장된 춘천 화재 등은 지역 중심이었음. 스크래치 스크립트(backfill.mjs, store.locateSms 와 같은 규칙)로 최근 30일 좌표 없는 재난문자 562건 중 주소 있는 97건을 카카오로 찾아 85건의 latitude/longitude 만 채움(나머지 12건은 정확히 한 곳으로 안 나옴, 예: "개최로 11"). 실제 사이트에서 춘천 화재가 "핀은 문자 속 주소 위치"로 남산면에 찍힘을 확인.
- 가까이 확대하면 지역 경계 꺼짐 (2026-12-20 사용자 "어느정도 가까이 확대했을 때는 눌리지도 않고 지역 색이 변하지 않게, 핀은 누를 수 있어야"): ChoroplethLayer NO_PICK_ZOOM=12 — 12 이상이면 L.geoJSON interactive:false(클릭·툴팁·:hover 색 없음). 지역을 고르면 11까지 날아가므로 그 위부터. 확인: 확대 10 경계 256개 모두 눌림, 확대 12 눌리는 경계 0개 · 핀 60개 눌림, 빈 곳 눌러도 지역 안 골라짐.

## 100. 속도 점검·최적화 (2026-12-20 사용자 "최적화 해줘")
- 잰 값(실제 사이트): /radar HTML 0.1초·brotli 24KB, /api/briefing 0.44초, /api/anomaly 0.05초, /api/stats 처음 1.3초(그다음 0.05초, s-maxage 60). 지도 화면 JS 약 195KB. 서버 쪽은 이미 빠름.
- 첫 화면(/): 오늘 숫자(/api/briefing)와 레이더 지도(/geo/sido.json)를 사이트 코드를 다 받은 뒤(0.6초 지점)에야 요청했음 → app/page.tsx 에서 react-dom preload 로 HTML 과 동시에 받기 시작(0.06초 지점, 숫자·점이 약 0.5초 빨리 뜸). 재사용되려면 Landing 의 fetch 가 cache 기본값이어야 해서 no-store 를 뺌(서버가 private,no-cache+ETag 라 오래된 값 안 나옴).
- /radar 서버 대기 화면: 빈 화면 "불러오는 중…" → 위쪽 막대·어두운 지도·목록 칸 모양(RadarSkeleton).
- 못 한 것: sgg.json(461KB, 전송 120KB) 경계 단순화는 도구 설치가 필요해 보류.

## 101. 주변 도로 CCTV (2026-12-20 사용자 "도로 cctv를 가져올 수 없어?" → "만들어줘")
- ITS 인증키(같은 키)에 "CCTV 화상자료" 서비스 추가 신청 (사용자 요청으로 브라우저에서 대신 신청: 비상업용 민간, 국민 대상 웹/앱 서비스 + 실시간 교통상황 모니터링). 바로 승인됨, 월 1,000건 별도.
- 목록: scripts/sync-cctv.ts (`npm run cctv`, `--force`) → cctvInfo type=ex·its, cctvType=4(HTTPS HLS), 전국 범위 → Supabase Storage 비공개 버킷 `cctv/list.json` (약 1만 대: 고속도로 3,860 + 국도 6,508). ITS 는 클라우드에서 막혀 PC 1시간 작업(collect-local.cmd) 끝에 `npm run cctv` 추가, 스크립트가 110분 안 지났으면 건너뜀 → 2시간마다 2건 = 월 약 720건.
- 영상 주소는 받을 때마다 바뀌지만 1시간 넘은 주소도 재생됨(확인). PC 가 오래 꺼져 있으면 주소가 만료될 수 있음 → 재생 실패 시 "지금은 이 CCTV 영상을 불러올 수 없어요" 표시.
- 서버: /api/cctv?lat&lng → src/lib/cctv.ts nearestCctv (3km 안 최대 3대, 인스턴스마다 5분 기억, s-maxage 300).
- 화면: src/components/CctvBox.tsx — 상세 패널 원문 위 "주변 도로 CCTV". 도로 돌발(ITS·고속도로·UTIC) 이슈와 문자 속 주소로 정확한 지점을 찾은 이슈만. 줄을 눌러야 재생(데이터 아낌), hls.js/light 를 그때만 불러옴. 크롬이 HLS 를 'maybe' 라 답하지만 이 주소는 "URL safety check" 로 거부 → hls.js 우선, 아이폰 사파리만 기본 재생.
- CSP(next.config.ts): connect-src·media-src 에 https://cctvsec.ktict.co.kr:* (영상이 :8082 로 넘어감).
- 확인: 경부선 교통사고(경산) → 경산 0.1km·국도4 남하교 1.4km·남하2교 1.6km, 고속도로·국도 둘 다 720x480 실시간 재생.
- CCTV 하이라이트 (2026-12-20 사용자 "3개나 나와 여기서 어떤건지 하이라이트 표시"): 목록 줄에 번호(1·2·3) + 첫 줄 "가장 가까움". 지도에 같은 번호의 남색 사각 카메라 표시(map/CctvLayer.tsx, .kir-cctv). 줄에 마우스를 올리거나 재생 중이면 그 카메라가 주황으로 커지고 사고 핀과 주황 점선으로 이어짐. 영상을 열면 사고 지점+그 카메라가 함께 보이게 확대(flyToBounds, 최대 16). 지도 카메라를 누르면 상세에서 그 영상이 열림. 상세 패널↔지도는 window 이벤트 kir-cctv / kir-cctv-pick (lib/cctv.ts CctvSignal).
- /api/cctv 응답에 lat·lng 추가. 예전 캐시(좌표 없음) 응답 때문에 Leaflet 이 "Invalid LatLng"로 화면이 멈춘 적 있음 → 요청에 &v=2, 지도는 좌표 없는 항목을 거름.
- 확인: 서해안선 교통사고 → ② 동군산 재생 시 지도가 사고 핀·②가 함께 보이게 확대, ② 주황·점선, ①·③ 남색.

## 102. 다시 오게 만드는 기능 4가지 (2026-12-20 사용자: 아이디어 중 "2번 실행, 3번(로그인 없이·컴퓨터도), 4번은 경로에 CCTV만 보기 칸으로, 7번도 좋아 — 작업량 적은 것부터". 1번 재난문자 붙여넣기는 "귀찮아서 안 씀"으로 제외)
- 7 앱으로 설치: components/InstallButton.tsx. 휴대폰 머리 막대에 "설치"(안드로이드 크롬은 브라우저 신호가 있으면 바로 설치 창, 없거나 아이폰이면 방법 안내). 컴퓨터는 머리 막대가 가득 차서(단추를 더하면 두 줄) 📱 창 안의 "이 컴퓨터에 설치하기"(DesktopInstall). 크롬은 사이트를 한동안 써야 설치 신호(beforeinstallprompt)를 주므로 신호 전엔 메뉴 안내. manifest 의 orientation:portrait 제거(컴퓨터·태블릿 설치 앱이 세로로 묶이지 않게).
- 3 내 길·내 동네: lib/saved.ts (localStorage kir.saved, 최대 5개, 서버로 안 보냄·로그인 없음, 휴대폰·컴퓨터 따로). 경로 띠·지역 띠의 "☆ 저장". 목록 위 "내 길 · 내 동네"에 지금 이슈 수(경로=matchRoute, 지역=issueInRegion), 누르면 그 경로(다시 찾지 않고 저장한 경로 그대로)·지역 화면. 경로 하나 약 20KB.
- 2 사건 공유 링크: /radar?issue=<id>&date=YYYY-MM-DD. 상세 패널 "공유"(휴대폰=기기 공유 창, 컴퓨터=링크 복사). 사건을 열면 주소도 그 링크로 바뀜(replaceState). 링크로 열면 그날 자료 + 그 사건 펼침 + 지도가 그곳으로 날아감(처음 '한국 맞추기' 뒤 0.7초). 카톡 미리보기: radar/page.tsx generateMetadata → /api/share (사건 카드 PNG, 원문은 안 넣음 — 재난문자 변경금지 조건). 제목은 lib/format.ts shareTitle (도로 이름 겹침 제거). 글꼴은 lib/ogFonts.ts 로 분리(리포트 카드와 같이 씀).
- 4 경로 CCTV만 보기: 경로 패널 체크박스. 켜면 지도에서 이슈를 감추고 길 300m 안의 고속도로·국도 CCTV(POST /api/cctv/route, lib/cctv.ts cctvAlong, 최대 150대)를 출발지에서 가까운 순으로 목록·지도 같은 번호. 멀리서는 작은 점(.kir-cctv-dot), 확대 11 이상이면 번호. 줄을 누르면 그 자리 실시간 영상 + 지도가 그 카메라로. 확인: 서울역→대전역 149대, ⑤ 달래내1 재생·확대.
- 경로 CCTV 커서 따라가기 (2026-12-20 사용자 "커서를 올려놓은 CCTV로 지도도 같이 옮겨줬으면"): CctvLayer — 경로 CCTV 모드(사고 지점 없음)에서 목록 줄에 커서를 0.15초 올려 두면 지도가 그 카메라로 panTo (확대 단계는 그대로, 줄을 훑고 지나갈 땐 안 흔들림). 확인: ⑳40 부산동·48 안성휴게소 위에 커서 → 지도 가운데로.
- 연쇄만 보기 정리 (2026-12-20 사용자 "연쇄를 눌렀을 때 갑자기 확 확대되면서 UI가 이상해졌어"): 원인 = 목록만 연쇄 이슈로 줄고 지도에는 200개 넘는 핀이 그대로 남아, 확대되는 순간 화면이 회색 핀으로 덮임. RadarApp chainIssues — 연쇄만 보기 중엔 지도에도 연쇄 이슈만. RelationLayer — 연쇄가 이미 화면에 다 보이면 움직이지 않고, 아니면 광역 단위(maxZoom 9)까지만 맞춤; 끄면 켜기 전 화면으로 돌아감. 확인: 12/18(연쇄 7) 전국 화면→그대로, 확대 화면→연쇄 범위로 물러남, 끄면 원래 확대 화면.
- CCTV "가장 가까움" 뺌 (2026-12-20 사용자 "가장 가까움이어도 각도상 사고가 안 보여. 보이면 표시, 안 보이면 표시하지 마"): ITS 자료에 카메라 방향이 없어 사고가 화면에 잡히는지 알 수 없으므로 보인다는 듯한 표시("가장 가까움", 0.1km 미만 "바로 앞")를 없애고 거리만. 아래에 "카메라가 보는 방향은 알 수 없어 가까워도 사고 장면이 안 잡힐 수 있어요". 보이는지 실제로 가리려면 영상 한 장면을 AI로 판별해야 함(비용·정확도 문제로 보류).

## 103. 휴대폰·사이트 최적화 (2026-12-20 사용자 "핸드폰에서도 CCTV 보이는지 확인하고 사이트랑 핸드폰 최적화 해줘")
- 측정: Lighthouse 12 (이 PC의 AdGuard 가 페이지마다 2.4MB 스크립트를 끼워 넣어 결과를 망침 → --blocked-url-patterns="*local.adguard.org*" 로 빼고 잼). PageSpeed API 는 공용 한도 초과로 못 씀.
  고치기 전 실제 사이트: 컴퓨터 첫 화면 98 · 지도 93, 휴대폰 첫 화면 80 · 지도 54 (CLS 0.13, LCP 7.1s).
- 들썩임(CLS) 0.13 → 0 의 원인 둘:
  1) 글꼴이 오기 전 맑은 고딕이 Pretendard 보다 한글 폭이 16% 넓어 머리 막대가 두 줄 → 한 줄로 줄었음. globals.css "Pretendard Fallback" (local Malgun Gothic, size-adjust 87%) 을 -apple-system 뒤에 둠.
  2) 안드로이드에선 화면이 뜬 뒤 "설치" 단추가 나타나 머리 막대 둘째 줄이 넘쳐 한 줄 늘며 지도가 43px 밀렸음. InstallButton 을 처음부터 그리고(md 이상·설치된 앱은 CSS 로 숨김) 그림만, 360~419px 에선 "HOT ISSUE"→"HOT", 380px 미만은 로고 글자 13px.
     → 360·384·412px 모두 머리 막대 146px(세 줄) 고정 (전엔 360px 에서 다섯 줄까지). 뼈대 화면(RadarSkeleton) 머리 높이도 휴대폰 146px 로 맞춤.
- 휴대폰 CCTV: 412px 화면에서 경부선 사고 → 안성휴게소2 영상 재생 확인 (720x480, 화면 폭 346px). 아이폰 사파리는 직접 확인 못 함.
- 남은 것: 휴대폰 지도 화면 LCP(가장 큰 그림 = 지도 타일)가 느린 4G 흉내에서 7~8초. 지도 프로그램(Leaflet)이 JS 를 다 받은 뒤에야 타일을 부르기 때문. 크게 줄이려면 지도 첫 그림을 미리 그려 두는 큰 공사가 필요해 보류.
- 마지막 수집 → 지도 LIVE 패널로 (2026-12-20 사용자 "마지막 수집 시간을 좀 더 잘 보이게"): components/map/CollectedStamp.tsx. 펼친 패널에 "● 마지막 수집 18:56 · 2분 전"(초록=15분 안, 주황=15분 넘게 새 수집 없음, 빨강=새로고침 실패, 누르면 /status), 접힌 알약(휴대폰·좁은 PC)에도 "● 18:56". 오늘 화면만(지난 날짜·하루 재생 중엔 숨김). 머리 막대의 작은 글자는 통계 화면에서만 → 1280×720 노트북 머리 막대가 세 줄(150px)→두 줄(106px).
- 모니터 크기 점검(2026-12-20): 1024×768(3줄)·1280×720·1366×768·1440×900·1536×864(2줄)·1920×1080·2560×1440(1줄), 가로 넘침·잘림 없음, 지도·관제 피드 정상. 문서 scrollWidth 가 커 보이는 건 속보 띠(흐르는 글자)라 body overflow-hidden 으로 잘림 — 문제 아님.
- 오류 대응 계획: docs/OPERATIONS.md (상황별 보이는 것·대비·할 일·보강, 우선순위). DB 원본 약 700건/일 → 500MB 까지 대략 1년.
- 오류 알림 메일 (2026-12-20 사용자 "오류 발생 알람은 이메일로"): lib/alert.ts, api/cron/collect 끝에서 checkAndAlert. Vercel Marketplace 의 Resend 는 도메인이 꼭 있어야 해서(vercel.app 불가) 사용자가 resend.com 에 받는 주소 계정으로 직접 가입해 키를 Vercel 에 넣는 방식. Vercel Production 에 ALERT_EMAIL·ALERT_MUTE(utic_incident) 넣음, RESEND_API_KEY 는 사용자가 넣음. 메일 없이 내용만 찍는 시험(연결 확인 → 변화 없음 → 오류 발생 → 복구) 통과. 자세한 건 docs/OPERATIONS.md.
- 사이트 다운 감시 (2026-12-20): Vercel Marketplace Checkly(Hobby 무료, 1월 3일까지 Team 체험 후 자동으로 Hobby). 감시 2개 "사이트 첫 화면"(10분)·"이슈 자료"(/api/briefing, 15분), 서울·도쿄, 2번 연속 실패 시 메일. 첫 실행 둘 다 통과(서울 0.58초·2.56초). 자세한 건 docs/OPERATIONS.md.
- 2026-12-26 GitHub Actions collect-official-data 비활성화 (사용자 "응 꺼줘"): 미국 러너에서 한국 API fetch failed 로 실패 메일이 자꾸 옴(75회 중 7회). Vercel 예약 수집이 주력, 알림은 lib/alert.ts.
