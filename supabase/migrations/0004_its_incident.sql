-- 국가교통정보센터 돌발상황(its_incident) 을 raw_events 에 저장할 수 있게 출처 목록에 추가한다.
-- Supabase 대시보드 > SQL Editor 에 붙여 넣고 Run. 여러 번 실행해도 안전하다.
alter table public.raw_events drop constraint if exists raw_events_provider_check;
alter table public.raw_events
  add constraint raw_events_provider_check
  check (provider in ('safetydata_sms', 'utic_incident', 'kma_warning', 'kma_earthquake', 'its_incident'));
