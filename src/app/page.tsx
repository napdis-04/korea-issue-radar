import { preload } from "react-dom";
import Landing from "@/components/landing/Landing";

// 첫 화면. 지도 화면은 /radar
export default function Home() {
  // 첫 화면이 꼭 받는 오늘 숫자·레이더 지도를 HTML 과 함께 미리 받기 시작 (2026-12-20 최적화:
  // 사이트 코드를 다 받은 뒤 0.6초 지점에야 요청이 나가 숫자·점이 늦게 떴음). Landing 의 fetch 와 주소·방식이 같아야 재사용됨
  preload("/api/briefing", { as: "fetch", crossOrigin: "anonymous" });
  preload("/geo/sido.json", { as: "fetch", crossOrigin: "anonymous" });
  return <Landing />;
}
