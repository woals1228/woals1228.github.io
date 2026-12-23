-- ============================================================================
-- 통합 자격증 CBT · 수험생 기출 키워드 제보 (Supabase / PostgreSQL)
-- 사용법: Supabase 대시보드 > SQL Editor 에서 이 파일을 1회 실행한다.
-- 설계 원칙
--   * anon(브라우저) 권한은 INSERT 전용. 제보 내용을 누구나 읽을 수 없게 RLS로 막는다.
--   * 읽기/수정/삭제는 service_role(서버·대시보드)만 수행한다.
--   * 개인정보 최소 수집: 닉네임·이메일은 선택(nullable).
-- ============================================================================

create table if not exists public.keyword_reports (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  cert_id       text not null
                check (cert_id in ('info-engineer', 'electrical-engineer', 'industrial-safety-engineer',
                                   'disaster-prevention-engineer', 'forklift-operator',
                                   'construction-safety-engineer', 'fire-protection-electrical-engineer',
                                   'fire-protection-mechanical-engineer', 'architectural-engineer',
                                   'civil-engineer', 'hazardous-materials-industrial-engineer',
                                   'bigdata-analysis-engineer', 'air-environment-engineer',
                                   'excavator-operator', 'korean-cuisine-craftsman',
                                   'computer-literacy-1', 'computer-literacy-2', 'electrical-craftsman',
                                   'electrical-industrial-engineer', 'baking-craftsman')),
  exam_round    text check (exam_round is null or char_length(exam_round) <= 40),
  subject       text check (subject is null or char_length(subject) <= 80),
  keyword       text not null check (char_length(btrim(keyword)) between 2 and 80),
  detail        text check (detail is null or char_length(detail) <= 500),
  reporter      text check (reporter is null or char_length(reporter) <= 30),
  contact_email text check (contact_email is null or (char_length(contact_email) <= 100 and position('@' in contact_email) > 1)),
  source        text not null default 'cert-cbt-web' check (char_length(source) <= 40),
  status        text not null default 'new' check (status in ('new', 'reviewing', 'adopted', 'rejected')),
  admin_note    text
);

comment on table  public.keyword_reports is '수험생 기출 키워드 제보 — 익명 INSERT 전용, 읽기는 관리자(service_role)만';
comment on column public.keyword_reports.cert_id is 'data/certs.json 의 종목 id';
comment on column public.keyword_reports.subject is '과목·항목 (선택). 잘 모르면 null';
comment on column public.keyword_reports.keyword is '제보 키워드 (2~80자, 필수)';
comment on column public.keyword_reports.detail is '기억나는 문항·보기 설명 (0~500자, 선택)';
comment on column public.keyword_reports.status is 'new → reviewing → adopted(문항 반영) / rejected';

create index if not exists keyword_reports_cert_created_idx
  on public.keyword_reports (cert_id, created_at desc);
create index if not exists keyword_reports_status_idx
  on public.keyword_reports (status);

-- RLS 활성화 ----------------------------------------------------------------
alter table public.keyword_reports enable row level security;

drop policy if exists "keyword_reports anon insert" on public.keyword_reports;
create policy "keyword_reports anon insert"
  on public.keyword_reports
  for insert
  to anon, authenticated
  with check (
    status = 'new'
    and source = 'cert-cbt-web'
    and cert_id in ('info-engineer', 'electrical-engineer', 'industrial-safety-engineer',
                    'disaster-prevention-engineer', 'forklift-operator',
                    'construction-safety-engineer', 'fire-protection-electrical-engineer',
                    'fire-protection-mechanical-engineer', 'architectural-engineer',
                    'civil-engineer', 'hazardous-materials-industrial-engineer',
                    'bigdata-analysis-engineer', 'air-environment-engineer',
                    'excavator-operator', 'korean-cuisine-craftsman',
                    'computer-literacy-1', 'computer-literacy-2', 'electrical-craftsman',
                    'electrical-industrial-engineer', 'baking-craftsman')
    and char_length(btrim(keyword)) between 2 and 80
    and (detail is null or char_length(detail) <= 500)
    and (exam_round is null or char_length(exam_round) <= 40)
    and (subject is null or char_length(subject) <= 80)
    and (reporter is null or char_length(reporter) <= 30)
    and (contact_email is null or (char_length(contact_email) <= 100 and position('@' in contact_email) > 1))
  );

-- 권한: anon/authenticated 는 INSERT 만, SELECT/UPDATE/DELETE 는 service_role 만
revoke all on table public.keyword_reports from anon, authenticated;
grant insert on table public.keyword_reports to anon, authenticated;
grant all on table public.keyword_reports to service_role;

-- 제보 집계 뷰 (관리자·대시보드용. anon 권한 없음) ---------------------------
create or replace view public.keyword_report_stats as
select
  cert_id,
  coalesce(subject, '(미지정)') as subject,
  status,
  count(*)::int as reports,
  max(created_at) as last_reported_at
from public.keyword_reports
group by cert_id, subject, status;

revoke all on public.keyword_report_stats from anon, authenticated;
grant select on public.keyword_report_stats to service_role;

-- 운영 참고 쿼리 ------------------------------------------------------------
-- 1) 새 제보 확인
--    select created_at, cert_id, subject, keyword, detail, status
--    from public.keyword_reports where status = 'new' order by created_at desc limit 50;
-- 2) 종목·키워드 빈도
--    select cert_id, btrim(keyword) as keyword, count(*) as n
--    from public.keyword_reports group by 1, 2 order by n desc, cert_id limit 100;
-- 3) 상태 변경
--    update public.keyword_reports set status = 'adopted', admin_note = '문항 x 추가'
--    where id = '<uuid>';
