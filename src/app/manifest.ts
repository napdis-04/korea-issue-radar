import type { MetadataRoute } from "next";

/**
 * 휴대폰 "홈 화면에 추가" 앱 정보 (2026-12-03). 추가하면 주소창 없이 앱처럼 전체 화면으로 열리고,
 * 바로 지도(/radar)에서 시작한다.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "KOREA ISSUE RADAR — 실시간 재난·안전 이슈 지도",
    short_name: "ISSUE RADAR",
    description: "지금 대한민국 어디서 무슨 일이 일어나는지 한눈에 보는 실시간 재난·안전 이슈 지도",
    lang: "ko",
    start_url: "/radar",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#1b222c",
    theme_color: "#1f2a44",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
