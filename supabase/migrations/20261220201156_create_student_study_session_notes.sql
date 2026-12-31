create table if not exists public.study_session_notes (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    study_session_id uuid not null references public.study_sessions(id) on delete cascade,
    content text not null default '',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint study_session_notes_session_unique unique (study_session_id),
    constraint study_session_notes_content_length check (char_length(content) <= 10000)
  );

  create index if not exists study_session_notes_user_id_idx
    on public.study_session_notes(user_id);

  alter table public.study_session_notes enable row level security;

  revoke all on public.study_session_notes from anon, public;
  grant select, insert, update, delete on public.study_session_notes to authenticated;

  create policy "Students can read their own activity notes"
    on public.study_session_notes for select to authenticated
    using (
      user_id = (select auth.uid())
      and exists (
        select 1 from public.study_sessions s
        where s.id = study_session_id and s.user_id = (select auth.uid())
      )
    );

  create policy "Students can create their own activity notes"
    on public.study_session_notes for insert to authenticated
    with check (
      user_id = (select auth.uid())
      and exists (
        select 1 from public.study_sessions s
        where s.id = study_session_id and s.user_id = (select auth.uid())
      )
    );

  create policy "Students can update their own activity notes"
    on public.study_session_notes for update to authenticated
    using (
      user_id = (select auth.uid())
      and exists (
        select 1 from public.study_sessions s
        where s.id = study_session_id and s.user_id = (select auth.uid())
      )
    )
    with check (
      user_id = (select auth.uid())
      and exists (
        select 1 from public.study_sessions s
        where s.id = study_session_id and s.user_id = (select auth.uid())
      )
    );

  create policy "Students can delete their own activity notes"
    on public.study_session_notes for delete to authenticated
    using (
      user_id = (select auth.uid())
      and exists (
        select 1 from public.study_sessions s
        where s.id = study_session_id and s.user_id = (select auth.uid())
      )
    );