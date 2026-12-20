import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { startStudySession } from "../actions";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function dateLabel(value: string | null) {
  if (!value) return "Sem data definida";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Sem data definida" : date.toLocaleString("pt-BR", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Manaus" });
}
function minutesLabel(value: number) {
  const hours = Math.floor(value / 60), minutes = value % 60;
  return hours ? (minutes ? `${hours}h ${minutes}min` : `${hours}h`) : `${minutes}min`;
}
type PlanSessionRow = {
  id: string;
  subject_id: string | null;
  topic_id: string | null;
  planned_for: string | null;
  status: string | null;
  started_at: string | null;
  completed_at: string | null;
  duration_minutes: number | null;
  activity_type: string | null;
  subject: { name: string } | { name: string }[] | null;
  topic: { name: string } | { name: string }[] | null;
};

type PlanAttemptRow = { question_id: string; is_correct: boolean | null; created_at: string | null };

async function loadPlanSessions(supabase: Awaited<ReturnType<typeof createClient>>, planId: string, userId: string) {
  const rows: PlanSessionRow[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from("study_sessions")
      .select("id,subject_id,topic_id,planned_for,status,started_at,completed_at,duration_minutes,activity_type,subject:subjects(name),topic:topics(name)")
      .eq("study_plan_id", planId).eq("user_id", userId)
      .order("planned_for", { ascending: true, nullsFirst: false })
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) return { data: rows, error };
    const page = (data ?? []) as unknown as PlanSessionRow[];
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return { data: rows, error: null };
}

async function loadPlanQuestionIds(
  supabase: Awaited<ReturnType<typeof createClient>>,
  sessionIds: string[],
) {
  const ids = new Set<string>();
  const batchSize = 200;
  for (let index = 0; index < sessionIds.length; index += batchSize) {
    const { data, error } = await supabase.from("study_session_questions")
      .select("question_id")
      .in("study_session_id", sessionIds.slice(index, index + batchSize));
    if (error) return { data: [...ids], error };
    for (const row of data ?? []) ids.add(row.question_id);
  }
  return { data: [...ids], error: null };
}

async function loadPlanAttempts(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  questionIds: string[],
) {
  const rows: PlanAttemptRow[] = [];
  const idBatchSize = 200;
  const pageSize = 1000;
  for (let index = 0; index < questionIds.length; index += idBatchSize) {
    const batch = questionIds.slice(index, index + idBatchSize);
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase.from("question_attempts")
        .select("question_id,is_correct,created_at")
        .eq("user_id", userId)
        .in("question_id", batch)
        .order("id", { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) return { data: rows, error };
      const page = (data ?? []) as unknown as PlanAttemptRow[];
      rows.push(...page);
      if (page.length < pageSize) break;
    }
  }
  return { data: rows, error: null };
}


export default function PlanoVisaoPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<main className="p-6">Carregando seu plano...</main>}><PlanoVisaoContent params={params} /></Suspense>;
}
async function PlanoVisaoContent({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  if (!uuidPattern.test(id)) redirect("/aluno#planos");
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (authError || !userId) redirect("/login");
  if (auth.claims.app_metadata?.role === "admin") redirect("/admin");
  const [{ data: plan, error: planError }, { data: sessions, error: sessionsError }] = await Promise.all([
    supabase.from("study_plans").select("id,title,exam_id,start_date,target_date,weekly_goal_minutes,is_active,exam:exams(title)").eq("id", id).eq("user_id", userId).maybeSingle(),
    loadPlanSessions(supabase, id, userId),
  ]);
  if (planError || !plan) redirect("/aluno?plano=nao-encontrado#planos");
  const all = sessions ?? [];
  const activeSessions = all.filter((s) => s.status !== "cancelled");
  const completed = activeSessions.filter((s) => Boolean(s.completed_at) || s.status === "completed");
  const pending = activeSessions.filter((s) => !s.completed_at && s.status !== "completed");
  const sessionIds = activeSessions.map((session) => session.id);
  const { data: planQuestionIds, error: planQuestionsError } = sessionIds.length
    ? await loadPlanQuestionIds(supabase, sessionIds)
    : { data: [] as string[], error: null };
  const { data: attempts, error: attemptsError } = planQuestionIds.length
    ? await loadPlanAttempts(supabase, userId, planQuestionIds)
    : { data: [] as PlanAttemptRow[], error: null };
  const now = Date.now();
  const orderedPending = [...pending].sort((a, b) => {
    const aTime = a.planned_for ? Date.parse(a.planned_for) : Number.POSITIVE_INFINITY;
    const bTime = b.planned_for ? Date.parse(b.planned_for) : Number.POSITIVE_INFINITY;
    return aTime - bTime;
  });
  const overdue = orderedPending.filter((session) =>
    session.status !== "in_progress" && Boolean(session.planned_for) &&
    Number.isFinite(Date.parse(session.planned_for as string)) &&
    Date.parse(session.planned_for as string) < now,
  );
  const inProgress = orderedPending.find((session) => session.status === "in_progress") ?? null;
  const subjectPerformance = new Map<string, { answered: number; correct: number }>();
  const topicPerformance = new Map<string, { answered: number; correct: number; subjectId: string | null }>();
  const questionTopicById = new Map<string, { topicId: string | null; subjectId: string | null }>();
  let questionLookupError = false;
  for (let index = 0; index < planQuestionIds.length; index += 200) {
    const { data, error } = await supabase.from("questions")
      .select("id,subject_id,topic_id")
      .in("id", planQuestionIds.slice(index, index + 200));
    if (error) { questionLookupError = true; break; }
    for (const question of data ?? []) {
      questionTopicById.set(question.id, { topicId: question.topic_id, subjectId: question.subject_id });
    }
  }
  for (const attempt of attempts ?? []) {
    if (attempt.is_correct === null) continue;
    const question = questionTopicById.get(attempt.question_id);
    if (!question) continue;
    const subjectId = question.subjectId;
    if (subjectId) {
      const current = subjectPerformance.get(subjectId) ?? { answered: 0, correct: 0 };
      current.answered += 1;
      if (attempt.is_correct) current.correct += 1;
      subjectPerformance.set(subjectId, current);
    }
    if (question.topicId) {
      const current = topicPerformance.get(question.topicId) ?? { answered: 0, correct: 0, subjectId };
      current.answered += 1;
      if (attempt.is_correct) current.correct += 1;
      topicPerformance.set(question.topicId, current);
    }
  }
  const weakestTopic = [...topicPerformance.entries()]
    .filter(([, result]) => result.answered >= 5)
    .map(([topicId, result]) => ({ topicId, subjectId: result.subjectId, accuracy: result.correct / result.answered, answered: result.answered }))
    .filter((result) => result.accuracy < 0.7)
    .sort((a, b) => a.accuracy - b.accuracy || b.answered - a.answered)[0] ?? null;
  const weakestSubject = [...subjectPerformance.entries()]
    .filter(([, result]) => result.answered >= 5)
    .map(([subjectId, result]) => ({ subjectId, accuracy: result.correct / result.answered, answered: result.answered }))
    .filter((result) => result.accuracy < 0.7)
    .sort((a, b) => a.accuracy - b.accuracy || b.answered - a.answered)[0] ?? null;
  const topicNames = new Map<string, string>();
  for (const session of activeSessions) {
    if (!session.topic_id) continue;
    const topicValue = Array.isArray(session.topic) ? session.topic[0] : session.topic;
    if (topicValue?.name) topicNames.set(session.topic_id, topicValue.name);
  }
  const topicReviewMap = new Map<string, { answered: number; correct: number; lastAt: number; lastWasCorrect: boolean }>();
  for (const attempt of attempts ?? []) {
    if (attempt.is_correct === null || !attempt.created_at) continue;
    const question = questionTopicById.get(attempt.question_id);
    if (!question?.topicId) continue;
    const timestamp = Date.parse(attempt.created_at);
    if (!Number.isFinite(timestamp)) continue;
    const current = topicReviewMap.get(question.topicId) ?? { answered: 0, correct: 0, lastAt: 0, lastWasCorrect: false };
    current.answered += 1;
    if (attempt.is_correct) current.correct += 1;
    if (timestamp >= current.lastAt) {
      current.lastAt = timestamp;
      current.lastWasCorrect = attempt.is_correct;
    }
    topicReviewMap.set(question.topicId, current);
  }
  const reviewCandidates = [...topicReviewMap.entries()]
    .filter(([topicId, result]) => topicNames.has(topicId) && result.answered >= 1)
    .map(([topicId, result]) => {
      const daysSince = Math.floor((now - result.lastAt) / 86400000);
      const accuracy = result.correct / result.answered;
      const intervalDays = result.lastWasCorrect ? 7 : 1;
      return { topicId, name: topicNames.get(topicId) ?? "Assunto", answered: result.answered, accuracy, daysSince, intervalDays, due: daysSince >= intervalDays };
    })
    .filter((item) => item.due)
    .sort((a, b) => Number(a.accuracy >= 0.7) - Number(b.accuracy >= 0.7) || b.daysSince - a.daysSince)
    .slice(0, 3);
  const topicReinforcementSession = weakestTopic
    ? orderedPending.find((session) => session.topic_id === weakestTopic.topicId) ?? null
    : null;
  const subjectReinforcementSession = weakestSubject
    ? orderedPending.find((session) => session.subject_id === weakestSubject.subjectId) ?? null
    : null;
  const reinforcementSession = topicReinforcementSession ?? subjectReinforcementSession;
  const deadlineDays = plan.target_date
    ? Math.ceil((new Date(`${plan.target_date}T23:59:59-04:00`).getTime() - now) / 86400000)
    : null;
  const deadlineIsNear = deadlineDays !== null && deadlineDays >= 0 && deadlineDays <= 30;
  const nextSession = overdue[0] ?? inProgress ?? (deadlineIsNear ? orderedPending[0] : reinforcementSession ?? orderedPending[0]) ?? null;
  const nextReason = !nextSession
    ? "Seu cronograma não tem atividades pendentes. Você pode adicionar novas sessões ou revisar seu desempenho."
    : overdue.includes(nextSession)
      ? "Esta atividade está atrasada. Retomá-la ajuda a recuperar o cronograma."
      : nextSession.status === "in_progress"
        ? "Você já começou esta atividade. O melhor próximo passo é retomá-la e concluí-la."
        : deadlineIsNear && orderedPending[0]?.id === nextSession.id
          ? `O prazo final do seu plano está próximo (${deadlineDays} dia(s)). Priorize a próxima atividade programada para manter o ritmo.`
          : topicReinforcementSession?.id === nextSession.id && weakestTopic
            ? `O assunto desta atividade tem ${Math.round(weakestTopic.accuracy * 100)}% de acertos em ${weakestTopic.answered} respostas avaliadas. Reforce este conteúdo e pratique novamente.`
            : subjectReinforcementSession?.id === nextSession.id && weakestSubject
              ? `Esta disciplina tem ${Math.round(weakestSubject.accuracy * 100)}% de acertos em ${weakestSubject.answered} respostas avaliadas. Reforçá-la pode melhorar seu resultado.`
              : "Esta é a próxima atividade prevista no seu cronograma.";
  const nextReasonLabel = overdue.includes(nextSession as (typeof pending)[number])
    ? "Prioridade: atividade atrasada"
    : nextSession?.status === "in_progress"
      ? "Prioridade: retomar atividade"
      : topicReinforcementSession?.id === nextSession?.id
        ? "Prioridade: reforço do assunto"
        : subjectReinforcementSession?.id === nextSession?.id
          ? "Prioridade: reforço da disciplina"
          : "Seguindo seu cronograma";
  const upcomingSessions = pending.slice(0, 8);
  const completedMinutes = completed.reduce((sum, s) => sum + (typeof s.duration_minutes === "number" && s.duration_minutes > 0 ? s.duration_minutes : 0), 0);
  const goal = typeof plan.weekly_goal_minutes === "number" ? plan.weekly_goal_minutes : 0;
  const exam = Array.isArray(plan.exam) ? plan.exam[0] : plan.exam;
  const subject = (value: unknown) => Array.isArray(value) ? value[0] : value;
  return <main className="min-h-screen bg-slate-50 text-slate-900">
    <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6"><Link href="/aluno" className="text-2xl font-extrabold text-blue-950">Aprova<span className="text-amber-500">+</span></Link><Link href="/aluno#planos" className="text-sm font-semibold text-blue-800 underline">Meus planos</Link></div></header>
    <section className="mx-auto max-w-6xl space-y-6 px-4 py-7 sm:px-6 sm:py-9">
      <div className="rounded-3xl bg-gradient-to-br from-blue-950 to-blue-800 p-6 text-white sm:p-8">
        <p className="text-xs font-bold uppercase tracking-widest text-amber-300">Seu ambiente de estudos</p>
        <h1 className="mt-2 break-words text-3xl font-extrabold">{plan.title}</h1>
        <p className="mt-2 text-blue-100">{exam?.title ?? "Plano sem concurso associado"}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          {nextSession ? <form action={startStudySession}><input type="hidden" name="plan_id" value={plan.id}/><input type="hidden" name="session_id" value={nextSession.id}/><button className="min-h-12 rounded-xl bg-amber-400 px-5 py-3 font-bold text-blue-950 hover:bg-amber-300">Começar a estudar</button></form> : <Link href={`/aluno/plano-de-estudos/${id}#nova-sessao`} className="inline-flex min-h-12 items-center rounded-xl bg-amber-400 px-5 py-3 font-bold text-blue-950">Adicionar primeira atividade</Link>}
          <Link href={`/aluno/agenda?plan=${id}`} className="inline-flex min-h-12 items-center rounded-xl border border-white/40 px-5 py-3 font-bold text-white hover:bg-white/10">Ver agenda</Link>
        </div>
      </div>
      <section className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-amber-700">Orientação de estudo</p>
            <h2 className="mt-1 text-xl font-extrabold text-blue-950">Seu próximo passo</h2>
          </div>
          <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">{nextReasonLabel}</span>
        </div>
        {nextSession ? (() => {
          const recommendedSubject = Array.isArray(nextSession.subject) ? nextSession.subject[0] : nextSession.subject;
          const recommendedTopic = Array.isArray(nextSession.topic) ? nextSession.topic[0] : nextSession.topic;
          const activityLabel = ({ general: "Estudo geral", reading: "Leitura", questions: "Questões", mock_exam: "Simulado", past_exam: "Prova anterior", mixed: "Atividade mista" } as Record<string, string>)[nextSession.activity_type ?? "general"] ?? "Estudo geral";
          return (
            <div className="mt-4 rounded-xl bg-slate-50 p-4">
              <p className="font-bold text-blue-950">{recommendedSubject?.name ?? "Estudo livre"}{recommendedTopic?.name ? ` · ${recommendedTopic.name}` : ""}</p>
              <p className="mt-1 text-sm text-slate-600">{activityLabel} · {dateLabel(nextSession.planned_for)}</p>
              <p className="mt-3 text-sm leading-6 text-slate-700">{nextReason}</p>
              <form action={startStudySession} className="mt-4">
                <input type="hidden" name="plan_id" value={plan.id}/>
                <input type="hidden" name="session_id" value={nextSession.id}/>
                <button className="min-h-11 rounded-xl bg-blue-950 px-5 py-3 font-bold text-white hover:bg-blue-900">{nextSession.status === "in_progress" ? "Retomar atividade" : "Começar a estudar"}</button>
              </form>
            </div>
          );
        })() : (
          <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">{nextReason}<br/><Link href={`/aluno/plano-de-estudos/${id}`} className="mt-2 inline-block font-bold text-blue-800 underline">Gerenciar cronograma</Link></p>
        )}
        {(planQuestionsError || attemptsError || questionLookupError) && <p className="mt-3 text-xs text-amber-800">Não foi possível considerar todo o desempenho nas respostas; a recomendação segue a ordem do cronograma.</p>}
      </section>
      <section className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm sm:p-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-indigo-700">Revisão espaçada</p>
          <h2 className="mt-1 text-xl font-extrabold text-blue-950">Assuntos que merecem uma revisão</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">A lista considera suas respostas e o tempo desde o último contato com cada assunto. Respostas erradas voltam para revisão após um dia; assuntos respondidos corretamente entram novamente após sete dias.</p>
        </div>
        {reviewCandidates.length ? (
          <ul className="mt-4 divide-y divide-slate-100">
            {reviewCandidates.map((item) => {
              const matchingSession = orderedPending.find((session) => session.topic_id === item.topicId) ?? null;
              return <li key={item.topicId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold text-blue-950">{item.name}</p>
                  <p className="mt-1 text-sm text-slate-600">{Math.round(item.accuracy * 100)}% de acertos · {item.answered} resposta(s) · última atividade há {item.daysSince} dia(s)</p>
                  <p className="mt-1 text-xs font-semibold text-indigo-700">{item.accuracy < 0.7 ? "Prioridade: reforçar conteúdo com mais erros" : "Revisão de manutenção"}</p>
                </div>
                {matchingSession ? <form action={startStudySession}>
                  <input type="hidden" name="plan_id" value={plan.id}/>
                  <input type="hidden" name="session_id" value={matchingSession.id}/>
                  <button className="min-h-10 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-800">Revisar assunto</button>
                </form> : <Link href={`/aluno/plano-de-estudos/${id}`} className="text-sm font-bold text-indigo-700 underline">Ver plano</Link>}
              </li>;
            })}
          </ul>
        ) : (
          <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">Nenhum assunto do plano está no período de revisão. Continue estudando e respondendo questões; novas revisões aparecerão conforme seu histórico evoluir.</p>
        )}
        {(attemptsError || planQuestionsError || questionLookupError) && <p className="mt-3 text-xs text-amber-800">O histórico não pôde ser carregado por completo. A lista de revisão pode estar incompleta.</p>}
      </section>
      {sessionsError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">Não foi possível carregar as atividades deste plano.</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Atividades concluídas</p><p className="mt-2 text-3xl font-extrabold text-blue-950">{completed.length}<span className="text-base font-semibold text-slate-500"> / {activeSessions.length}</span></p></article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Tempo registrado</p><p className="mt-2 text-3xl font-extrabold text-blue-950">{minutesLabel(completedMinutes)}</p></article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Meta semanal</p><p className="mt-2 text-3xl font-extrabold text-blue-950">{goal ? minutesLabel(goal) : "Não definida"}</p></article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Pendentes</p><p className="mt-2 text-3xl font-extrabold text-blue-950">{pending.length}</p></article>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-extrabold text-blue-950">Próximas atividades</h2><p className="mt-1 text-sm text-slate-500">Acompanhe o que precisa estudar neste plano.</p></div><Link href={`/aluno/plano-de-estudos/${id}`} className="text-sm font-bold text-blue-800 underline">Gerenciar plano</Link></div>
        {upcomingSessions.length ? <ul className="mt-4 divide-y divide-slate-100">{upcomingSessions.map((s) => { const sub=subject(s.subject) as {name?:string}|null; const top=subject(s.topic) as {name?:string}|null; const isOverdue=Boolean(s.planned_for) && new Date(s.planned_for as string).getTime() < Date.now(); const statusLabel=s.status==="in_progress" ? "Em andamento" : isOverdue ? "Atrasada" : "Pendente"; return <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-semibold text-blue-950">{sub?.name ?? "Estudo livre"}{top?.name ? ` · ${top.name}` : ""}</p><p className="mt-1 text-sm text-slate-500">{dateLabel(s.planned_for)} · {statusLabel}</p></div><Link href={`/aluno/plano-de-estudos/${id}#sessao-${s.id}`} className="text-sm font-bold text-blue-800 underline">Abrir atividade</Link></li>})}</ul> : <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Não há atividades pendentes ou em andamento. Adicione novas sessões pelo gerenciamento.</p>}
      </section>
    </section>
  </main>;
}
