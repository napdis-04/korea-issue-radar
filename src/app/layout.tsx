import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KOREA ISSUE RADAR",
  description: "한국 실시간 이슈 지도 & AI 마인드맵",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="h-full overflow-hidden">{children}</body>
    </html>
  );
}
