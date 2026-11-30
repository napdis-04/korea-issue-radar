-- KOREA ISSUE RADAR — 공식 데이터 원본 저장 테이블
-- Supabase 대시보드 > SQL Editor 에 붙여 넣고 Run 하면 된다. 여러 번 실행해도 안전하다.
-- 시간 컬럼은 모두 timestamptz (UTC 저장, 화면에서 KST 로 표시).

-- ── 원본 이벤트 ─────────────────────────────────────────────
create table if not exists public.raw_events (
  id              uuid primary key default gen_random_uuid(),
  provider        text not null check (provider in ('safetydata_sms', 'utic_incident', 'kma_warning')),
  external_id     text not null,
  title           text not null,
  content         text,
  source_url      text,
  occurred_at     timestamptz,
  published_at    timestamptz,
  collected_at    timestamptz not null default now(),   -- 최초 수집 시각 (갱신 시 바뀌지 않음)
  last_seen_at    timestamptz not null default now(),   -- 마지막으로 응답에서 확인된 시각
  location_name   text,
  latitude        double precision check (latitude  is null or latitude  between -90  and 90),
  longitude       double precision check (longitude is null or longitude between -180 and 180),
  raw_payload     jsonb not null,
  updated_at      timestamptz not null default now(),
  constraint raw_events_provider_external_id_key unique (provider, external_id),
  constraint raw_events_latlng_pair check ((latitude is null) = (longitude is null))
);

create index if not exists raw_events_published_at_idx on public.raw_events (published_at desc);
create index if not exists raw_events_provider_published_idx on public.raw_events (provider, published_at desc);

-- upsert 로 갱신될 때 updated_at·last_seen_at 을 DB 시계로 자동 기록
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  new.last_seen_at := now();
  return new;
end $$;

drop trigger if exists raw_events_set_updated_at on public.raw_events;
create trigger raw_events_set_updated_at
  before update on public.raw_events
  for each row execute function public.set_updated_at();

-- ── 수집 로그 ───────────────────────────────────────────────
create table if not exists public.collection_logs (
  id                bigint generated always as identity primary key,
  run_id            text not null,
  provider          text not null,
  trigger           text not null check (trigger in ('schedule', 'manual', 'api')),
  started_at        timestamptz not null,
  finished_at       timestamptz not null,
  duration_ms       integer not null,
  success           boolean not null,
  fetched_count     integer not null default 0,
  valid_count       integer not null default 0,
  skipped_count     integer not null default 0,
  inserted_count    integer not null default 0,
  updated_count     integer not null default 0,
  source_latest_at  timestamptz,     -- 응답 데이터 중 가장 최근 출처 시각 (API 갱신 지연 판단용)
  error_message     text,            -- API 키는 마스킹된 상태로만 기록
  created_at        timestamptz not null default now()
);

create index if not exists collection_logs_provider_started_idx on public.collection_logs (provider, started_at desc);

-- ── 보안: 브라우저(anon) 접근 차단. 서버의 service_role 키만 읽고 쓴다. ──
alter table public.raw_events enable row level security;
alter table public.collection_logs enable row level security;

-- 새 테이블 자동 API 노출이 꺼진 프로젝트를 위한 명시적 권한 (service_role 만).
-- 삭제(delete) 권한은 주지 않는다 — 수집기는 데이터를 지우지 않는다.
revoke all on public.raw_events, public.collection_logs from anon, authenticated;
grant select, insert, update on public.raw_events to service_role;
grant select, insert on public.collection_logs to service_role;
