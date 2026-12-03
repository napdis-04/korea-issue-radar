import type { Metadata, Viewport } from "next";
import "./globals.css";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";

const DESCRIPTION = "재난문자·기상특보·홍수·미세먼지·도로 사고까지, 지금 대한민국 어디서 무슨 일이 일어나는지 지도와 마인드맵으로 한눈에 보는 실시간 재난·안전 이슈 지도";

export const metadata: Metadata = {
  // 카카오톡 등 공유 미리보기 그림(opengraph-image.png)을 절대 주소로 내보내기 위한 기준 주소
  metadataBase: new URL("https://korea-issue-radar.vercel.app"),
  title: "KOREA ISSUE RADAR — 실시간 재난·안전 이슈 지도",
  description: DESCRIPTION,
  applicationName: "KOREA ISSUE RADAR",
  appleWebApp: { title: "ISSUE RADAR" },
  openGraph: { title: "KOREA ISSUE RADAR", description: DESCRIPTION, type: "website", locale: "ko_KR", url: "/", siteName: "KOREA ISSUE RADAR" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#1f2a44" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased" suppressHydrationWarning>
      <head>
        {/* 저장된 테마를 그리기 전에 적용 (깜빡임 방지) */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        {/* 글꼴·지도 타일 서버에 미리 연결 → 첫 화면 글자·지도가 조금 더 빨리 뜸 (휴대폰 데이터에서 효과 큼) */}
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="" />
        {/* 타일 그림은 CORS 없이 받으므로 crossOrigin 없이 연결해야 그 연결을 그대로 씀 */}
        <link rel="preconnect" href="https://server.arcgisonline.com" />
        <link rel="preconnect" href="https://tile.openstreetmap.org" />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="h-full overflow-hidden">{children}</body>
    </html>
  );
}
