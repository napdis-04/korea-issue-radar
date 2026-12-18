import { CollectorError } from "./types";

/** 오류 메시지·로그에 키가 새지 않도록 비밀값과 키 형태 쿼리 파라미터를 가린다. */
const SECRET_ENV = [
  "SAFETYDATA_SERVICE_KEY",
  "UTIC_API_KEY",
  "DATA_GO_KR_SERVICE_KEY",
  "EARTHQUAKE_SERVICE_KEY",
  "ITS_API_KEY",
  "EX_API_KEY",
  "HRFCO_API_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "ADMIN_STATUS_TOKEN",
  "KAKAO_REST_KEY",
];

export function maskSecrets(text: string): string {
  let out = text;
  for (const name of SECRET_ENV) {
    const v = process.env[name];
    if (v && v.length >= 6) {
      out = out.split(v).join("***");
      const enc = encodeURIComponent(v);
      if (enc !== v) out = out.split(enc).join("***");
    }
  }
  return out.replace(/((?:service_?key|authkey|key|token)=)[^&\s"']+/gi, "$1***");
}

export function requireEnv(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new CollectorError(`환경 변수 ${name} 이(가) 설정되지 않았습니다.`);
  return v;
}

/** 공공데이터 키는 인코딩된 형태(%포함)로 붙여 넣는 경우가 많아 이중 인코딩을 피한다. */
export function encodeKey(key: string): string {
  return /%[0-9A-Fa-f]{2}/.test(key) ? key : encodeURIComponent(key);
}

interface FetchOptions {
  timeoutMs?: number;
  retries?: number;
}

/** 타임아웃·재시도가 있는 GET. 실패 시 키가 가려진 CollectorError 를 던진다. */
export async function fetchText(url: string, { timeoutMs = 15_000, retries = 1 }: FetchOptions = {}): Promise<string> {
  let lastError = "";
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(timeoutMs),
        headers: { Accept: "application/json, application/xml;q=0.9, */*;q=0.8" },
        cache: "no-store",
      });
      const text = await res.text();
      if (!res.ok) {
        lastError = `HTTP ${res.status}: ${text.replace(/\s+/g, " ").trim().slice(0, 200)}`;
        if (res.status < 500) break; // 4xx 는 재시도해도 같은 결과
      } else {
        return text;
      }
    } catch (e) {
      lastError = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    }
    if (attempt < retries) await new Promise((r) => setTimeout(r, 1500));
  }
  throw new CollectorError(maskSecrets(`요청 실패 — ${lastError}`));
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new CollectorError(maskSecrets(`JSON 이 아닌 응답: ${text.trim().slice(0, 200)}`));
  }
}

/** 빈 문자열·"null" 문자열을 null 로 정리 */
export function clean(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s === "" || s.toLowerCase() === "null" ? null : s;
}
