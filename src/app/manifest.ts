import type { MetadataRoute } from "next";

/**
 * 휴대폰 "홈 화면에 추가" 앱 정보 (2026-12-03). 추가하면 주소창 없이 앱처럼 전체 화면으로 열리고,
 * 바로 지도(/radar)에서 시작한다.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/radar",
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
      // 안드로이드 설치 화면·시작 화면용 큰 아이콘 + 둥근/물방울 모양으로 잘려도 레이더가 안 잘리는 maskable (2026-12-04)
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
