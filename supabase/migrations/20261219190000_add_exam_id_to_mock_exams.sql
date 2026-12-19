-- Vincula cada simulado a um concurso específico.
-- A coluna permanece nullable para preservar simulados existentes.
alter table public.mock_exams
  add column exam_id uuid;

alter table public.mock_exams
  add constraint mock_exams_exam_id_fkey
  foreign key (exam_id)
  references public.exams(id)
  on delete restrict;

create index mock_exams_exam_id_idx
  on public.mock_exams (exam_id);
