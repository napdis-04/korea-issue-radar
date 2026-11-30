-- 0001 을 이미 실행한 DB 용 보정: last_seen_at 도 DB 시계로 기록한다.
-- (앱 서버 시계가 어긋나면 collected_at 과 last_seen_at 순서가 뒤집히는 문제 수정)
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  new.last_seen_at := now();
  return new;
end $$;

-- 이미 들어간 행 정리: 마지막 확인 시각이 최초 수집보다 이르면 맞춘다
update public.raw_events set last_seen_at = greatest(last_seen_at, collected_at);
