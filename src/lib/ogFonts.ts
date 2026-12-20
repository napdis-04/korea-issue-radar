// 미리보기 그림(ImageResponse)용 한글 글꼴. /api/report(리포트 카드)·/api/share(사건 공유 카드)
const FONT = "https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/public/static";

// 글꼴(한글)은 서버 인스턴스마다 한 번만 받는다
let fonts: Promise<{ name: string; data: ArrayBuffer; weight: 500 | 700 | 800 }[]> | null = null;
export function loadFonts() {
  fonts ??= Promise.all(
    (
      [
        ["Medium", 500],
        ["Bold", 700],
        ["ExtraBold", 800],
      ] as const
    ).map(async ([n, weight]) => {
      const r = await fetch(`${FONT}/Pretendard-${n}.otf`);
      if (!r.ok) throw new Error(`font ${n} ${r.status}`);
      return { name: "Pretendard", data: await r.arrayBuffer(), weight };
    }),
  ).catch((e) => {
    fonts = null;
    throw e;
  });
  return fonts;
}
