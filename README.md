# KOREA ISSUE RADAR

한국 실시간 이슈 지도 + AI 브리핑 마인드맵.

## 실행

```bash
npm install
npm run dev     # http://localhost:3000
```

카카오맵을 쓰려면 `.env.example`을 `.env.local`로 복사하고 `NEXT_PUBLIC_KAKAO_MAP_KEY`를 채우세요.
키가 없으면 OpenStreetMap 임시 지도로 표시됩니다.

## 진행 단계

- [x] **1단계 (MVP 화면)** — 샘플 데이터로 지도/마인드맵/피드/상세 패널/필터/날짜 아카이브
- [ ] **2단계 (파이프라인)** — 네이버 뉴스 수집 → 군집화 → Gemini 채점·요약·관계 추출 → 카카오 지오코딩 → Supabase
- [ ] **3단계** — 공공데이터(재난문자·기상특보) 연동, GitHub Actions 스케줄, Vercel 배포

## 구조

```
src/
  app/
    page.tsx                 서버에서 최신 브리핑 로드
    api/briefing/route.ts    GET /api/briefing?date=YYYY-MM-DD
  lib/
    types.ts                 Issue / DailyBriefing 타입 (Gemini 스키마의 기준)
    briefing.ts              데이터 접근 계층 — 2단계에서 Supabase로 교체
    categories.ts            카테고리 라벨·색상·아이콘
  data/regions.json          행정구역 중심 좌표 (scripts/build-regions.ts 로 생성)
  components/
    RadarApp.tsx             전체 상태(뷰·필터·선택·지도 영역)
    TopBar.tsx / Sidebar.tsx
    map/                     카카오맵 + Leaflet 대체 지도, 공용 핀
    mindmap/                 React Flow 방사형 마인드맵, 인과관계 엣지
```

## 데이터 출처

- 긴급재난문자: 행정안전부, 재난안전데이터공유플랫폼 (공공누리 제3유형, 변경금지 — 원문 그대로 표시)
- 기상특보: 기상청 기상특보 조회서비스, 공공데이터포털 (공공누리 제1유형)
- 지역 위치: 통계청 SGIS 행정동 경계 (공공누리 제1유형) · [vuski/admdongkor](https://github.com/vuski/admdongkor) (CC BY 4.0)
