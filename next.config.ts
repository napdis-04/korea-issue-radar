import type { NextConfig } from "next";

// 바깥에서 불러오는 곳: 글꼴(jsdelivr), 지도 타일(OpenStreetMap), 위성 타일(ArcGIS),
// 도로 CCTV 영상(ITS, cctvsec.ktict.co.kr — 주소가 :8082 로 넘어가서 포트 *, 2026-12-20)
// Next.js 가 페이지에 넣는 인라인 스크립트, Leaflet 의 인라인 스타일 때문에 'unsafe-inline' 이 필요하다.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
  "font-src 'self' data: https://cdn.jsdelivr.net",
  "img-src 'self' data: blob: https://tile.openstreetmap.org https://server.arcgisonline.com",
  "connect-src 'self' https://cctvsec.ktict.co.kr:*",
  "media-src 'self' blob: https://cctvsec.ktict.co.kr:*",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // 공개 배포용 기본 보안 헤더
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // 위치는 이 사이트만 (경로 확인의 "내 위치", 2026-12-17)
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
          // 항상 https 로만 접속 (2년). 하위 도메인은 Vercel 것이라 넣지 않는다
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
          // 허락한 곳만 불러오기 (2026-12-12). 막는 모드로 랜딩·지도(일반·위성)·상태 페이지 위반 0건 확인.
          // 주의: 이 PC 의 AdGuard 가 CSP 헤더를 지워서, 이 PC 의 브라우저·curl 로는 헤더가 안 보인다.
          { key: "Content-Security-Policy", value: CSP },
        ],
      },
      {
        // 지역 경계 파일(시·도/시·군·구/대한민국 윤곽)은 거의 안 바뀌므로 브라우저가 하루 동안 다시 받지 않게
        source: "/geo/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
