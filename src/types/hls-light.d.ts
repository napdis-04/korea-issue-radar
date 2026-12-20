// hls.js 는 가벼운 빌드(hls.js/light)의 타입 파일을 따로 주지 않아 전체 빌드 타입을 그대로 쓴다
declare module "hls.js/light" {
  export { default } from "hls.js";
}
