import type { Metadata, Viewport } from "next";
import "./globals.css";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";

const DESCRIPTION = "긴급재난문자·기상특보를 지도와 마인드맵으로 한눈에 보는 실시간 재난·안전 이슈 지도";

export const metadata: Metadata = {
  title: "KOREA ISSUE RADAR — 실시간 재난·안전 이슈 지도",
  description: DESCRIPTION,
  openGraph: { title: "KOREA ISSUE RADAR", description: DESCRIPTION, type: "website", locale: "ko_KR" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#1f2a44" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased" suppressHydrationWarning>
      <head>
        {/* 저장된 테마를 그리기 전에 적용 (깜빡임 방지) */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="h-full overflow-hidden">{children}</body>
    </html>
  );
}
