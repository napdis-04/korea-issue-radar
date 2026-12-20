// 지도 위 주요 이슈 이름표 (관제 HUD 콜아웃) — 고르기·짧은 글자·겹치지 않는 자리 계산. 화면 그리기는 map/CalloutLayer.tsx.

import { shortRegion as sidoShort } from "./regions";
import { HOT_THRESHOLD, type Issue } from "./types";

/** 이보다 낮은 점수(미세먼지 '나쁨' 3.5 등)는 이름표를 달지 않는다 — 6개를 채우려고 의미 없는 이름표를 띄우지 않게 */
export const CALLOUT_MIN_SCORE = 4.5;

/** 진행 중(종료·예방·시험 아님) + 위치 있음 + 점수순 상위 n개 */
export function pickCallouts(issues: Issue[], n: number): Issue[] {
  return issues
    .filter((i) => i.location && !i.resolved && !i.preventive && !i.test && i.score >= CALLOUT_MIN_SCORE)
    .sort((a, b) => b.score - a.score || b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, n);
}

/**
 * 바다 특보 구역 이름 줄이기 (2026-12-20 첫 방문 점검: "동해남부남쪽안쪽먼바다…"가 잘리고 겹침).
 * "동해남부북쪽바깥먼바다 외 1곳" → "동해남부 북쪽 바다". 안쪽/바깥과 "외 N곳"은 상세 창에서 본다.
 */
function shortSea(label: string): string {
  // 먼바다: "동해남부북쪽바깥먼바다" → "동해남부 북쪽 바다", "제주도남동쪽안쪽먼바다" → "제주도 남동쪽 바다", "남해동부중간먼바다" → "남해동부 바다"
  // "먼바다"는 추상적이라 지도에선 그냥 "바다" (2026-12-20 사용자 요청). 원래 이름은 상세 창에
  const far = label.match(/^([가-힣]+?)((?:남동|남서|북동|북서|북|남|동|서)쪽)?(?:안쪽|바깥|중간)?먼바다/);
  if (far) return [far[1], far[2], "바다"].filter(Boolean).join(" ");
  // 앞바다: "강원남부앞바다 외 1곳" → "강원남부 앞바다"
  const near = label.match(/^([가-힣]+?)앞바다/);
  return near ? `${near[1]} 앞바다` : label;
}

/** "고속도로 영동선 (인천방향)" → "고속도로 영동선", "시군도 경동로" → "경동로", 너무 길면 줄임 */
function shortRegion(label: string): string {
  const s = shortSea(label)
    .replace(/\s*\([^)]*\)\s*$/, "")
    .replace(/^(시군도|국도|지방도|국지도|고속국도|일반국도)\s+/, "")
    .trim();
  return s.length > 12 ? `${s.slice(0, 11)}…` : s;
}

/**
 * 기상특보가 시·도 하나로만 잡히면("경북") 세부 구역을 붙인다: "경상북도(포항, 울진평지, 경주동부)" → "경북 포항 등".
 * 같은 도의 다른 특보 두 개가 "경북 · 강풍 특보"로 똑같이 떠서 고장처럼 보이던 것 (2026-12-08).
 */
function warningPlace(i: Issue): string | null {
  if (i.provider !== "kma_warning" || !/^[^\s·]+$/.test(i.regionLabel) || /바다|해상/.test(i.regionLabel)) return null;
  // 앞의 "(1)" 같은 번호 말고 지역 이름이 든 괄호. 여러 도가 있으면 이 카드의 도 것
  // (2026-12-10: 강원(화천…)+경북(봉화) 특보를 나눈 경북 카드가 "경북 화천 등"으로 떴음)
  const all = [...(i.messages[0]?.region ?? "").matchAll(/([^\s,:()]+)\(([^()]*[가-힣][^()]*)\)/g)];
  const m = all.find((x) => sidoShort(x[1]) === i.regionLabel)?.slice(1) ?? (all.length === 1 ? all[0].slice(1) : null);
  if (!m) return null;
  const parts = m[1].split(/\s*[,.]\s*/).map((a) => a.replace(/(평지|산지|동부|서부|남부|북부|중부|내륙|해안)$/, "")).filter(Boolean);
  if (!parts.length) return null;
  return `${i.regionLabel} ${parts[0]}${parts.length > 1 ? " 등" : ""}`;
}

/** 이름표 한 줄: "인천 서해구 · 싱크홀" */
export function calloutText(i: Issue, short = false): string {
  const region = shortRegion((short ? null : warningPlace(i)) ?? (i.regionLabel || i.location?.name || ""));
  const kind = i.kind.length > 8 ? `${i.kind.slice(0, 7)}…` : i.kind;
  return region && !region.endsWith(kind) ? `${region} · ${kind}` : region || kind;
}

export interface Placed {
  issue: Issue;
  /** 점(이슈 위치)의 화면 좌표 */
  x: number;
  y: number;
  /** 이름표 상자 (점 기준 상대 좌표) */
  dx: number;
  dy: number;
  w: number;
  h: number;
  /** 이름표가 점의 오른쪽에 있나 */
  right: boolean;
  /** 실제로 쓴 글자 (자리가 없어 짧은 글자로 바꿨을 수 있음) */
  text: string;
  /** 휴대폰 대체 자리: 점 바로 위·아래 줄 → 지시선을 상자 위·아래 변으로 */
  vertical?: boolean;
}

export interface PlaceOptions {
  /** 화면(지도 영역) 크기 */
  width: number;
  height: number;
  /** 가장자리에서 비울 거리 (위·오른쪽·아래·왼쪽) — 관제 피드·범례 자리 */
  inset: { top: number; right: number; bottom: number; left: number };
  /** 이 화면 x(남한 가운데 경도의 x)보다 서쪽 점은 왼쪽(서해)으로, 동쪽 점은 오른쪽(동해)으로 먼저 */
  splitX: number;
  /** 글자 수 → 이름표 폭(px) */
  width0: (text: string) => number;
  h: number;
  /** 좁은 화면(휴대폰): 자리가 없으면 긴급이 아니어도 다른 점 위에 겹쳐서라도 놓는다 */
  loose?: boolean;
}

/**
 * 점에서 바깥쪽(좌/우)으로 지시선을 뽑아 이름표를 둔다. 먼저 고른 이슈(점수 높은 것)부터 자리를 잡고,
 * 다른 이름표·다른 점과 겹치거나 화면 밖이면 반대쪽 → 위아래로 한 칸씩 옮긴다. 둘 곳이 없으면 이름표 없이 점만.
 */
export function placeCallouts(items: { issue: Issue; x: number; y: number; text: string; alt?: string }[], o: PlaceOptions): Placed[] {
  const placed: Placed[] = [];
  const GAP = 6;
  const boxes = () => placed.map((p) => ({ x0: p.x + p.dx, y0: p.y + p.dy, x1: p.x + p.dx + p.w, y1: p.y + p.dy + p.h }));
  const NEAR = [0, -1, 1, -2, 2, -3, 3];
  const FAR = [...NEAR, -4, 4, -5, 5, -6, 6];
  for (const it of items) {
    const prefer = it.x >= o.splitX;
    const short = it.alt && it.alt !== it.text ? it.alt : null;
    // 1) 원래 글자 2) 자리가 없으면 짧은 글자 3) 긴급(8.5+)인데도 없으면 더 멀리 + 다른 점 위에 겹쳐도 놓음
    // (휴대폰에서 "강원 고성 등 · 풍랑·대설 특보" 8.5 이름표가 통째로 빠졌음, 2026-12-08)
    const tries: { text: string; steps: number[]; dots: boolean }[] = [{ text: it.text, steps: NEAR, dots: true }];
    if (short) tries.push({ text: short, steps: NEAR, dots: true });
    // 휴대폰은 이름표 넷이 서울 근처에 몰리면 서로의 점을 피하다 하나도 못 놓아 지도에 이름표가 0개였음 (2026-12-12)
    if (isHotIssue(it.issue) || o.loose) tries.push({ text: short ?? it.text, steps: FAR, dots: false });
    let best: Placed | null = null;
    outer: for (const t of tries) {
      const w = o.width0(t.text);
      for (const reach of [26, 52]) {
        for (const dyStep of t.steps) {
          for (const right of [prefer, !prefer]) {
            const dx = right ? reach : -reach - w;
            const dy = -o.h / 2 + dyStep * (o.h + GAP);
            const x0 = it.x + dx;
            const y0 = it.y + dy;
            const x1 = x0 + w;
            const y1 = y0 + o.h;
            if (x0 < o.inset.left || y0 < o.inset.top || x1 > o.width - o.inset.right || y1 > o.height - o.inset.bottom) continue;
            const hitsBox = boxes().some((b) => x0 < b.x1 + GAP && x1 + GAP > b.x0 && y0 < b.y1 + GAP && y1 + GAP > b.y0);
            const hitsDot = t.dots && items.some((d) => d.x > x0 - 8 && d.x < x1 + 8 && d.y > y0 - 8 && d.y < y1 + 8);
            if (hitsBox || hitsDot) continue;
            best = { issue: it.issue, x: it.x, y: it.y, dx, dy, w, h: o.h, right, text: t.text };
            break outer;
          }
        }
      }
    }
    // 휴대폰(loose): 이름표가 점 왼쪽·오른쪽 어디에도 안 들어가면(화면 390px 에 긴 이름) 점 위·아래 줄에 두고
    // 화면 안으로 옆으로 밀어 넣는다. 너무 길면 화면 폭만큼 줄이고 글자는 … 로 (2026-12-12: 이름표가 0개였음)
    if (!best && o.loose) {
      const text = short ?? it.text;
      const room = o.width - o.inset.left - o.inset.right;
      const w = Math.min(o.width0(text), room);
      for (const dyStep of FAR.filter((d) => d !== 0)) {
        const x0 = Math.min(Math.max(it.x - w / 2, o.inset.left), o.width - o.inset.right - w);
        const dy = -o.h / 2 + dyStep * (o.h + GAP);
        const y0 = it.y + dy;
        const y1 = y0 + o.h;
        const x1 = x0 + w;
        if (y0 < o.inset.top || y1 > o.height - o.inset.bottom) continue;
        if (boxes().some((b) => x0 < b.x1 + GAP && x1 + GAP > b.x0 && y0 < b.y1 + GAP && y1 + GAP > b.y0)) continue;
        best = { issue: it.issue, x: it.x, y: it.y, dx: x0 - it.x, dy, w, h: o.h, right: x0 + w / 2 >= it.x, text, vertical: true };
        break;
      }
    }
    if (best) placed.push(best);
  }
  return placed;
}

export const isHotIssue = (i: Issue) => i.score >= HOT_THRESHOLD;
