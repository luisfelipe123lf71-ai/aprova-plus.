-- Vincula cada simulado a um concurso específico.
-- A coluna permanece nullable para preservar simulados existentes.
-- IF NOT EXISTS torna a migration segura caso o schema já tenha recebido
-- esta alteração anteriormente sob outro identificador de migration.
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

-- Salva o simulado e sua lista ordenada de questões atomicamente.
-- SECURITY INVOKER mantém as políticas RLS do usuário autenticado em vigor.
create or replace function public.admin_save_mock_exam(
  p_mock_exam_id uuid,
  p_title text,
  p_description text,
  p_exam_id uuid,
  p_board_id uuid,
  p_duration_minutes integer,
  p_status public.mock_status,
  p_question_ids uuid[]
)
returns uuid
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
declare
  v_mock_exam_id uuid;
  v_exam_board_id uuid;
  v_valid_question_count integer;
  v_question_count integer;
begin
  if auth.uid() is null
     or coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'admin' then
    raise exception 'Acesso restrito a administradores.'
      using errcode = '42501';
  end if;

  if p_title is null or length(btrim(p_title)) = 0 or length(p_title) > 180
     or length(coalesce(p_description, '')) > 4000
     or p_exam_id is null
     or (p_duration_minutes is not null and (p_duration_minutes < 1 or p_duration_minutes > 1440))
     or p_status::text not in ('draft', 'published', 'archived') then
    raise exception 'Dados do simulado inválidos.'
      using errcode = '22023';
  end if;

  select e.board_id
    into v_exam_board_id
  from public.exams e
  where e.id = p_exam_id;

  if not found then
    raise exception 'Concurso não encontrado.'
      using errcode = '23503';
  end if;

  if p_board_id is not null and p_board_id is distinct from v_exam_board_id then
    raise exception 'A banca informada não corresponde ao concurso selecionado.'
      using errcode = '23514';
  end if;

  v_question_count := cardinality(coalesce(p_question_ids, array[]::uuid[]));
  if v_question_count > 300 then
    raise exception 'O simulado aceita no máximo 300 questões.'
      using errcode = '22023';
  end if;

  if p_status = 'published' and v_question_count = 0 then
    raise exception 'Não é possível publicar um simulado sem questões.'
      using errcode = '22023';
  end if;

  select count(distinct q.id)::integer
    into v_valid_question_count
  from public.questions q
  where q.id = any(coalesce(p_question_ids, array[]::uuid[]))
    and q.exam_id = p_exam_id
    and q.is_published = true;

  if v_valid_question_count <> v_question_count then
    raise exception 'Uma ou mais questões não pertencem ao concurso ou não estão publicadas.'
      using errcode = '23514';
  end if;

  if p_mock_exam_id is null then
    insert into public.mock_exams (
      title, description, exam_id, board_id, duration_minutes, status, updated_at
    )
    values (
      btrim(p_title), nullif(btrim(coalesce(p_description, '')), ''),
      p_exam_id, coalesce(p_board_id, v_exam_board_id),
      p_duration_minutes, p_status, now()
    )
    returning id into v_mock_exam_id;
  else
    update public.mock_exams
       set title = btrim(p_title),
           description = nullif(btrim(coalesce(p_description, '')), ''),
           exam_id = p_exam_id,
           board_id = coalesce(p_board_id, v_exam_board_id),
           duration_minutes = p_duration_minutes,
           status = p_status,
           updated_at = now()
     where id = p_mock_exam_id
     returning id into v_mock_exam_id;

    if v_mock_exam_id is null then
      raise exception 'Simulado não encontrado.'
        using errcode = 'P0002';
    end if;
  end if;

  insert into public.mock_questions (mock_exam_id, question_id, sort_order)
  select
    v_mock_exam_id,
    selected.question_id,
    selected.ordinality::integer
  from unnest(coalesce(p_question_ids, array[]::uuid[]))
       with ordinality as selected(question_id, ordinality)
  on conflict (mock_exam_id, question_id)
  do update set sort_order = excluded.sort_order;

  delete from public.mock_questions mq
  where mq.mock_exam_id = v_mock_exam_id
    and not exists (
      select 1
      from unnest(coalesce(p_question_ids, array[]::uuid[])) as selected(question_id)
      where selected.question_id = mq.question_id
    );

  return v_mock_exam_id;
end;
$function$;

revoke all on function public.admin_save_mock_exam(uuid, text, text, uuid, uuid, integer, public.mock_status, uuid[]) from public, anon;
grant execute on function public.admin_save_mock_exam(uuid, text, text, uuid, uuid, integer, public.mock_status, uuid[]) to authenticated;
