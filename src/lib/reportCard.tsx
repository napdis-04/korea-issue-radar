// 재난 리포트 카드 그림 (1200×630). 서버(/api/report → PNG, next/og)와 화면(ReportDialog → 숫자가 올라가는 애니메이션)이 같이 쓴다.
// next/og(Satori)도 그릴 수 있게: 자식이 여럿인 div 는 모두 display:flex, CSS 는 인라인 스타일만.
// 2026-12-12 사용자 요청 "색이 다 남색이라 보기 안 좋아 · 주요 이슈도 카테고리에 맞게 색 다르게" → 어두운 바탕에서도 잘 보이는 밝은 분류색.

import type { Category } from "./types";

export const CARD_W = 1200;
export const CARD_H = 630;
export const MAP_W = 430;
export const MAP_H = 520;

/** 어두운 카드 바탕용 밝은 분류색 (사이트 분류색은 밝은 바탕용이라 남색 위에서 칙칙했음) */
export const BRIGHT: Record<Category | "quake", string> = {
  disaster: "#ff6b57",
  weather: "#9d8cff",
  flood: "#2dd4bf",
  dust: "#b4bfcf",
  rally: "#f7b23b",
  traffic: "#3fb8f5",
  security: "#62c584",
  quake: "#e0a465",
};

export const CAT_SHORT: Record<Category, string> = {
  disaster: "재난·사고",
  weather: "기상",
  flood: "홍수",
  dust: "미세먼지",
  rally: "집회·행사",
  traffic: "교통",
  security: "안보·군사",
};

export interface CardData {
  date: string;
  /** "12/12 (토)" 의 요일 부분 등 — 서버가 만든 날짜 글자 */
  dateText: string;
  isToday: boolean;
  total: number;
  hot: number;
  /** 평소 대비 % (자료 부족이면 null) */
  diff: number | null;
  spike: { s: string | null; c: Category; today: number; avg: number } | null;
  top: { id: string; title: string; score: number; c: Category | "quake"; label: string; region: string }[];
  cats: { c: Category; n: number }[];
  dots: { x: number; y: number; r: number; c: Category | "quake"; hot: boolean; big: boolean }[];
  /** 해안선 (섬 포함) */
  path: string;
  /** 시·도 경계 */
  sido: string;
}

const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
/** 0~1 진행을 구간 [a, b] 안의 0~1 로 */
const seg = (p: number, a: number, b: number) => ease((p - a) / (b - a));

/**
 * p: 애니메이션 진행 0~1 (PNG 는 1). 숫자는 0 에서 실제 건수까지 올라가 멈추고, 막대는 왼쪽부터 차오르고, 지도 점은 차례로 켜진다.
 */
export function renderCard(d: CardData, p = 1) {
  const num = seg(p, 0, 0.75);
  const n = (v: number) => Math.round(v * num);
  const bar = seg(p, 0.35, 1);
  const catTotal = Math.max(1, d.cats.reduce((s, x) => s + x.n, 0));
  const dim = "rgba(255,255,255,0.6)";
  const diffColor = d.diff === null ? "#fff" : d.diff >= 20 ? "#fbbf24" : d.diff <= -20 ? "#4ade80" : "#e2e8f0";
  return (
    <div style={{ width: CARD_W, height: CARD_H, display: "flex", flexDirection: "column", background: "#0b1220", fontFamily: "\"Pretendard Variable\", Pretendard, sans-serif", color: "#fff" }}>
      {/* 맨 위 분류색 띠: 오늘 분류 비율 그대로 */}
      <div style={{ display: "flex", height: 8, width: CARD_W }}>
        {d.cats.map((x) => (
          <div key={x.c} style={{ display: "flex", width: `${(x.n / catTotal) * 100}%`, background: BRIGHT[x.c] }} />
        ))}
      </div>
      <div style={{ display: "flex", flex: 1 }}>
        {/* 왼쪽: 지도 */}
        <div style={{ width: 470, display: "flex", alignItems: "center", justifyContent: "center", background: "#0e1828", borderRight: "1px solid rgba(140,190,255,0.16)" }}>
          <svg width={MAP_W} height={MAP_H} viewBox={`0 0 ${MAP_W} ${MAP_H}`}>
            <path d={d.path} fill="#15243b" stroke="none" />
            {/* 시·도 경계: 가는 선 */}
            <path d={d.sido} fill="none" stroke="#5eead4" strokeWidth={0.9} strokeOpacity={0.42} strokeLinejoin="round" />
            {/* 해안선: 섬까지 */}
            <path d={d.path} fill="none" stroke="#2dd4bf" strokeWidth={1.2} strokeOpacity={0.85} strokeLinejoin="round" />
            {d.dots.map((x, k) => {
              const on = seg(p, (k / Math.max(1, d.dots.length)) * 0.6, (k / Math.max(1, d.dots.length)) * 0.6 + 0.25);
              const color = x.hot ? "#ff3b30" : BRIGHT[x.c];
              return (
                <circle
                  key={k}
                  cx={x.x}
                  cy={x.y}
                  r={x.r * (0.4 + 0.6 * on)}
                  fill={color}
                  fillOpacity={(x.big ? 1 : 0.8) * on}
                  stroke={x.big ? "#ffffff" : "none"}
                  strokeOpacity={on}
                  strokeWidth={x.big ? 1.4 : 0}
                />
              );
            })}
          </svg>
        </div>
        {/* 오른쪽 */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: "32px 48px 30px 44px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", fontSize: 20, fontWeight: 800, letterSpacing: 1, color: "#5eead4" }}>KOREA ISSUE RADAR</div>
            <div style={{ display: "flex", fontSize: 20, fontWeight: 700, color: "rgba(255,255,255,0.75)" }}>{d.dateText}</div>
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 40, marginTop: 24 }}>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 19, fontWeight: 500, color: dim }}>{d.isToday ? "오늘 이슈" : "이날 이슈"}</div>
              <div style={{ display: "flex", alignItems: "baseline" }}>
                <span style={{ fontSize: 80, fontWeight: 800, lineHeight: 1, color: "#7dd3fc" }}>{n(d.total)}</span>
                <span style={{ fontSize: 26, fontWeight: 700, marginLeft: 6, color: dim }}>건</span>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", paddingBottom: 6 }}>
              <div style={{ display: "flex", fontSize: 19, fontWeight: 500, color: dim }}>긴급 8.5+</div>
              <div style={{ display: "flex", fontSize: 42, fontWeight: 800, color: d.hot ? "#ff6b57" : "#e2e8f0" }}>{`${n(d.hot)}건`}</div>
            </div>
            {d.diff !== null && (
              <div style={{ display: "flex", flexDirection: "column", paddingBottom: 6 }}>
                <div style={{ display: "flex", fontSize: 19, fontWeight: 500, color: dim }}>{d.isToday ? "평소 같은 시각 대비" : "평소 대비"}</div>
                <div style={{ display: "flex", fontSize: 42, fontWeight: 800, color: diffColor }}>{`${d.diff > 0 ? "+" : ""}${n(d.diff)}%`}</div>
              </div>
            )}
          </div>
          {d.spike && (
            <div style={{ display: "flex", marginTop: 12, fontSize: 19, fontWeight: 700, color: "#fde68a" }}>
              {`평소보다 많음 · ${d.spike.s ?? "전국"} ${CAT_SHORT[d.spike.c]} ${d.spike.today}건 (평소 ${d.spike.avg.toFixed(1)}건)`}
            </div>
          )}
          <div style={{ display: "flex", marginTop: 22, fontSize: 18, fontWeight: 700, letterSpacing: 2, color: "rgba(255,255,255,0.5)" }}>주요 이슈</div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 6 }}>
            {d.top.map((i, k) => {
              const color = BRIGHT[i.c];
              const show = seg(p, 0.2 + k * 0.12, 0.5 + k * 0.12);
              return (
                <div
                  key={i.id}
                  style={{ display: "flex", alignItems: "center", gap: 14, padding: "9px 0", borderTop: "1px solid rgba(255,255,255,0.1)", opacity: show, transform: `translateX(${(1 - show) * 16}px)` }}
                >
                  {/* 점수 상자: 분류색 */}
                  <div style={{ display: "flex", justifyContent: "center", width: 58, padding: "4px 0", borderRadius: 4, fontSize: 21, fontWeight: 800, color: "#0b1220", background: color }}>
                    {i.score.toFixed(1)}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", flex: 1, overflow: "hidden" }}>
                    <div style={{ display: "flex", fontSize: 24, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{i.title}</div>
                    <div style={{ display: "flex", fontSize: 17, fontWeight: 500 }}>
                      <span style={{ color, fontWeight: 700 }}>{i.label}</span>
                      <span style={{ color: "rgba(255,255,255,0.55)", marginLeft: 8 }}>{i.region}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{ display: "flex", flex: 1 }} />
          {/* 분류 비율 막대 (왼쪽부터 차오름) */}
          <div style={{ display: "flex", height: 14, borderRadius: 3, overflow: "hidden", background: "rgba(255,255,255,0.06)" }}>
            {d.cats.map((x) => (
              <div key={x.c} style={{ display: "flex", width: `${(x.n / catTotal) * 100 * bar}%`, background: BRIGHT[x.c] }} />
            ))}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 18, marginTop: 10, fontSize: 16, fontWeight: 700 }}>
            {d.cats.map((x) => (
              <div key={x.c} style={{ display: "flex", alignItems: "center", gap: 6, color: BRIGHT[x.c] }}>
                <div style={{ display: "flex", width: 10, height: 10, borderRadius: 2, background: BRIGHT[x.c] }} />
                {`${CAT_SHORT[x.c]} ${n(x.n)}`}
              </div>
            ))}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14, fontSize: 15, fontWeight: 500, color: "rgba(255,255,255,0.45)" }}>
            <span>공식 기관 7곳 자료 · 대기질 나쁨·가벼운 도로 안내 제외</span>
            <span>korea-issue-radar.vercel.app</span>
          </div>
        </div>
      </div>
    </div>
  );
}
