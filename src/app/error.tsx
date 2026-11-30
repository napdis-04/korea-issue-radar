"use client";

// 화면 렌더링 중 예상치 못한 오류가 나면 전체가 하얗게 되지 않도록 안내와 다시 시도 버튼을 보여준다.
export default function Error({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <p className="text-[15.5px] font-semibold text-ink-2">화면을 불러오는 중 문제가 생겼습니다.</p>
      <button onClick={() => retry()} className="rounded-lg bg-navy px-4 py-2 text-[14.5px] font-semibold text-white shadow-sm">
        다시 시도
      </button>
    </main>
  );
}
