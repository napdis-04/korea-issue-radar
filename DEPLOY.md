# 인터넷 공개 (Vercel 배포) 안내

코드는 배포 준비가 끝난 상태입니다 (2026-11-30 확인: `next build` 통과, 운영 모드 실행·보안 헤더·관리자 API 차단 확인).
아래 순서는 **계정 생성·권한 승인·키 입력**이 필요해서 사용자가 직접 합니다. 10분 정도 걸립니다.

## 1. Vercel 가입 / 로그인
1. https://vercel.com 접속 → **Continue with GitHub** → GitHub 계정(napdis-04)으로 로그인
2. 요금제는 **Hobby (무료)** 선택

## 2. 저장소 가져오기
1. 대시보드에서 **Add New… → Project**
2. `napdis-04/korea-issue-radar` 옆 **Import** (목록에 없으면 "Adjust GitHub App Permissions"로 이 저장소 접근 허용)
3. Framework Preset 은 자동으로 **Next.js** — 다른 설정은 건드리지 않습니다

## 3. 환경 변수 입력 (Environment Variables)
`.env.local` 에 있는 값을 그대로 복사해 넣습니다. **채팅에는 붙이지 마세요.**

| 이름 | 필요 여부 | 설명 |
|---|---|---|
| `SUPABASE_URL` | **필수** | 화면이 DB를 읽는 주소 |
| `SUPABASE_SERVICE_ROLE_KEY` | **필수** | 서버에서만 쓰이고 브라우저로 나가지 않음 |
| `ADMIN_STATUS_TOKEN` | 선택 | `/api/admin/collector-status` 수집 상태 확인용 |
| `NEXT_PUBLIC_KAKAO_MAP_KEY` | 선택 | 넣으면 카카오맵 사용 (아래 5번 참고) |

재난문자·기상특보 키(`SAFETYDATA_SERVICE_KEY`, `DATA_GO_KR_SERVICE_KEY`)는 **넣지 않아도 됩니다.** 수집은 GitHub Actions 가 5분마다 하고, 사이트는 DB만 읽습니다.

## 4. Deploy
**Deploy** 를 누르면 1~2분 뒤 `https://korea-issue-radar-xxxx.vercel.app` 같은 주소가 나옵니다.
- 서버 위치는 `vercel.json` 에서 서울(`icn1`)로 지정돼 있어 Supabase(서울)와 가깝습니다.
- 이후 GitHub `master` 에 push 할 때마다 자동으로 다시 배포됩니다.

## 5. (선택) 카카오맵으로 바꾸기
지금은 키가 없어서 OpenStreetMap 지도를 씁니다. OSM 공개 타일은 방문자가 많은 서비스에는 권장되지 않으므로, 방문자가 늘면 카카오맵으로 바꾸는 것이 좋습니다.
1. https://developers.kakao.com → 내 애플리케이션 → 앱 만들기
2. 앱 설정 → 플랫폼 → **Web** 에 배포 주소(`https://….vercel.app`)와 `http://localhost:3000` 등록
3. **JavaScript 키**를 Vercel 환경 변수 `NEXT_PUBLIC_KAKAO_MAP_KEY` 에 넣고 Redeploy

## 확인할 것
- 사이트 첫 화면에 오늘 날짜 재난문자·기상특보가 보이는지
- 휴대폰으로 열었을 때 지도 위, 타임라인 아래로 보이는지
- 오른쪽 위(PC) "업데이트 HH:MM" 이 2분마다 바뀌는지

## 이미 해둔 공개용 준비
- DB 조회 1분 캐시 (방문자가 몰려도 Supabase 무료 한도 보호), 지난 날짜는 10분
- 보안 헤더 (`nosniff`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`), `X-Powered-By` 제거
- 오류 화면 + "다시 시도" 버튼, 사이트 설명(검색·공유용 메타데이터)
- 모바일 레이아웃
- 개발용 안내 문구("카카오 키를 넣으면…")는 운영 사이트에서 숨김
