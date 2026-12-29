-- Reproduz a alteração de vínculo entre simulados e concursos.
-- Em produção, esta alteração já está registrada na migration remota
-- 20261219175415. IF NOT EXISTS mantém o arquivo seguro em ambientes
-- onde os objetos já foram criados manualmente ou por outra migration.

alter table public.mock_exams
  add column if not exists exam_id uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'mock_exams_exam_id_fkey'
      and conrelid = 'public.mock_exams'::regclass
  ) then
    alter table public.mock_exams
      add constraint mock_exams_exam_id_fkey
      foreign key (exam_id)
      references public.exams(id)
      on delete restrict;
  end if;
end;
$$;

create index if not exists mock_exams_exam_id_idx
  on public.mock_exams (exam_id);
