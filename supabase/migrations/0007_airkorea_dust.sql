-- 에어코리아 미세먼지 경보 발령(airkorea_dust) 을 raw_events 에 저장할 수 있게 출처 목록에 추가한다.
alter table public.raw_events drop constraint if exists raw_events_provider_check;
alter table public.raw_events
  add constraint raw_events_provider_check
  check (provider in ('safetydata_sms', 'utic_incident', 'kma_warning', 'kma_earthquake', 'its_incident', 'ex_incident', 'hrfco_flood', 'airkorea_dust'));
