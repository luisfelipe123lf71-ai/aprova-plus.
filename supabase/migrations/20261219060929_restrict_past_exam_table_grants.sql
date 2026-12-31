
revoke all privileges on table public.past_exams from anon, authenticated;
revoke all privileges on table public.past_exam_questions from anon, authenticated;

grant select on table public.past_exams to anon, authenticated;
grant insert, update, delete on table public.past_exams to authenticated;
grant select on table public.past_exam_questions to anon, authenticated;
grant insert, update, delete on table public.past_exam_questions to authenticated;

revoke truncate, references, trigger on table public.past_exams from anon, authenticated;
revoke truncate, references, trigger on table public.past_exam_questions from anon, authenticated;

drop trigger validate_past_exam_position_before_write on public.past_exams;
create trigger validate_past_exam_position_before_write
before insert or update
on public.past_exams
for each row execute function public.validate_past_exam_position();
