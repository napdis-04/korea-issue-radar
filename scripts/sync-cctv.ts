// 도로 CCTV 목록 받기 → Supabase Storage cctv/list.json (src/lib/cctv.ts 설명 참고)
//   npm run cctv            → 마지막으로 받은 지 110분이 안 됐으면 건너뜀 (1시간 작업에서 2시간마다 받게)
//   npm run cctv -- --force → 바로 받기
import { CCTV_BUCKET, CCTV_OBJECT, type CctvList, type CctvRow } from "@/lib/cctv";
import { fetchText, maskSecrets, requireEnv } from "@/lib/collectors/http";
import { getSupabase } from "@/lib/store";

const MIN_GAP_MIN = 110;

async function fetchKind(key: string, kind: "ex" | "its"): Promise<CctvRow[]> {
  // cctvType 4 = 실시간 HTTPS HLS. 범위는 전국 (독도·제주 포함)
  const url = `https://openapi.its.go.kr:9443/cctvInfo?apiKey=${encodeURIComponent(key)}&type=${kind}&cctvType=4&minX=124&maxX=132&minY=33&maxY=39&getType=json`;
  const body = JSON.parse(await fetchText(url, { timeoutMs: 60_000 })) as {
    response?: { data?: { coordx: number | string; coordy: number | string; cctvname: string; cctvurl: string }[] };
    header?: { resultCode: number; resultMsg: string };
  };
  const data = body.response?.data;
  if (!Array.isArray(data)) throw new Error(`CCTV ${kind} 응답 이상: ${JSON.stringify(body.header ?? body).slice(0, 200)}`);
  const rows: CctvRow[] = [];
  for (const d of data) {
    const x = Number(d.coordx);
    const y = Number(d.coordy);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !d.cctvurl?.startsWith("https://")) continue;
    rows.push([Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5, d.cctvname.trim(), d.cctvurl, kind]);
  }
  return rows;
}

async function main() {
  const force = process.argv.includes("--force");
  const db = getSupabase();
  if (!db) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 없습니다.");
  if (!force) {
    const { data } = await db.storage.from(CCTV_BUCKET).list("", { search: CCTV_OBJECT });
    const last = data?.find((f) => f.name === CCTV_OBJECT)?.updated_at;
    const ageMin = last ? (Date.now() - new Date(last).getTime()) / 60_000 : Infinity;
    if (ageMin < MIN_GAP_MIN) {
      console.log(`[cctv] 건너뜀: ${Math.round(ageMin)}분 전에 받음`);
      return;
    }
  }
  const key = requireEnv("ITS_API_KEY");
  const rows = [...(await fetchKind(key, "ex")), ...(await fetchKind(key, "its"))];
  if (rows.length < 1000) throw new Error(`CCTV 가 너무 적음 (${rows.length}대) — 올리지 않음`);
  const list: CctvList = { at: new Date().toISOString(), rows };
  const { error } = await db.storage
    .from(CCTV_BUCKET)
    .upload(CCTV_OBJECT, JSON.stringify(list), { contentType: "application/json", upsert: true });
  if (error) throw new Error(`업로드 실패: ${error.message}`);
  console.log(`[cctv] ${rows.length}대 저장 (고속도로 ${rows.filter((r) => r[4] === "ex").length}, 국도 ${rows.filter((r) => r[4] === "its").length})`);
}

main().catch((e) => {
  console.error(`[cctv] 실패: ${maskSecrets(e instanceof Error ? e.message : String(e))}`);
  process.exit(1);
});
