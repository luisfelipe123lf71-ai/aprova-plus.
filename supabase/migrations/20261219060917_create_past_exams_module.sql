
create table public.past_exams (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete restrict,
  position_id uuid references public.positions(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  year integer not null check (year between 1900 and 2100),
  description text,
  pdf_storage_path text not null check (
    char_length(pdf_storage_path) between 1 and 500
    and pdf_storage_path like 'past-exams/%'
  ),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index past_exams_exam_id_idx on public.past_exams(exam_id);
create index past_exams_position_id_idx on public.past_exams(position_id);
create index past_exams_published_year_idx on public.past_exams(is_published, year desc);

create table public.past_exam_questions (
  id uuid primary key default gen_random_uuid(),
  past_exam_id uuid not null references public.past_exams(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  question_number integer not null check (question_number > 0),
  display_order integer not null default 0 check (display_order >= 0),
  created_at timestamptz not null default now(),
  constraint past_exam_questions_unique_question unique (past_exam_id, question_id),
  constraint past_exam_questions_unique_number unique (past_exam_id, question_number)
);

create index past_exam_questions_question_id_idx on public.past_exam_questions(question_id);
create index past_exam_questions_order_idx on public.past_exam_questions(past_exam_id, display_order, question_number);

alter table public.past_exams enable row level security;
alter table public.past_exam_questions enable row level security;

grant select on public.past_exams to anon, authenticated;
grant insert, update, delete on public.past_exams to authenticated;
grant select on public.past_exam_questions to anon, authenticated;
grant insert, update, delete on public.past_exam_questions to authenticated;

create policy "past_exams_published_read"
on public.past_exams for select
to anon, authenticated
using (is_published = true);

create policy "past_exams_admin_manage"
on public.past_exams for all
to authenticated
using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy "past_exam_questions_published_read"
on public.past_exam_questions for select
to anon, authenticated
using (
  exists (
    select 1
    from public.past_exams pe
    where pe.id = past_exam_id
      and pe.is_published = true
  )
);

create policy "past_exam_questions_admin_manage"
on public.past_exam_questions for all
to authenticated
using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create function public.validate_past_exam_position()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
declare
  linked_exam_id uuid;
begin
  if new.position_id is not null then
    select p.exam_id into linked_exam_id
    from public.positions p
    where p.id = new.position_id;

    if not found or linked_exam_id is distinct from new.exam_id then
      raise exception 'O cargo selecionado não pertence ao concurso informado.';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger validate_past_exam_position_before_write
before insert or update of exam_id, position_id
on public.past_exams
for each row execute function public.validate_past_exam_position();

create function public.validate_past_exam_question()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
declare
  parent_exam_id uuid;
  linked_exam_id uuid;
begin
  select pe.exam_id into parent_exam_id
  from public.past_exams pe
  where pe.id = new.past_exam_id;

  if not found then
    raise exception 'Prova anterior não encontrada.';
  end if;

  select q.exam_id into linked_exam_id
  from public.questions q
  where q.id = new.question_id;

  if not found or linked_exam_id is distinct from parent_exam_id then
    raise exception 'A questão selecionada não pertence ao concurso da prova.';
  end if;

  return new;
end;
$$;

create trigger validate_past_exam_question_before_write
before insert or update of past_exam_id, question_id
on public.past_exam_questions
for each row execute function public.validate_past_exam_question();

revoke all on function public.validate_past_exam_position() from public, anon, authenticated;
revoke all on function public.validate_past_exam_question() from public, anon, authenticated;

create policy "past_exams_published_pdf_read"
on storage.objects for select
to authenticated
using (
  bucket_id = 'aprova-materiais'
  and exists (
    select 1
    from public.past_exams pe
    where pe.pdf_storage_path = storage.objects.name
      and pe.is_published = true
  )
);
