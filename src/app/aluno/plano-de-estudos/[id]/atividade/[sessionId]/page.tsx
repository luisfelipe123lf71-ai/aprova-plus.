import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import QuestionPractice, { type PracticeQuestion } from "../../../../questoes/question-practice";
import ActivityTimer from "./activity-timer";
import ActivityNotes from "./activity-notes";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Joined<T> = T | T[] | null;
function relation<T>(value: Joined<T>): T | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}
function dateLabel(value: string | null) {
  if (!value) return "Sem data definida";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Sem data definida" : date.toLocaleString("pt-BR", {
    dateStyle: "medium", timeStyle: "short", timeZone: "America/Manaus",
  });
}
const activityLabels: Record<string, string> = {
  general: "Estudo geral", reading: "Leitura", questions: "Resolução de questões",
  mock_exam: "Simulado", past_exam: "Prova anterior", mixed: "Atividade mista",
};

export default function ExecutarAtividadePage({
  params,
}: {
  params: Promise<{ id: string; sessionId: string }>;
}) {
  return <Suspense fallback={<main className="p-6">Carregando atividade...</main>}>
    <ExecutarAtividadeContent params={params} />
  </Suspense>;
}

async function ExecutarAtividadeContent({
  params,
}: {
  params: Promise<{ id: string; sessionId: string }>;
}) {
  await connection();
  const { id: planId, sessionId } = await params;
  if (!uuidPattern.test(planId) || !uuidPattern.test(sessionId)) redirect("/aluno#planos");

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (authError || !userId) redirect("/login");
  if (auth.claims.app_metadata?.role === "admin") redirect("/admin");

  const [{ data: plan, error: planError }, { data: session, error: sessionError }] = await Promise.all([
    supabase.from("study_plans").select("id,title,exam_id").eq("id", planId).eq("user_id", userId).maybeSingle(),
    supabase.from("study_sessions")
      .select("id,study_plan_id,subject_id,topic_id,planned_for,started_at,completed_at,duration_minutes,notes,activity_type,status,question_count,subject:subjects(name),topic:topics(name)")
      .eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId).maybeSingle(),
  ]);
  if (planError || !plan) redirect("/aluno#planos");
  if (sessionError || !session) redirect(`/aluno/plano-de-estudos/${planId}/estudar?erro=atividade`);

  const [{ data: materialLinks, error: materialError }, { data: questionLinks, error: questionLinkError }] = await Promise.all([
    supabase.from("study_session_materials")
      .select("material_id,material:materials(title,material_type,url,storage_path)")
      .eq("study_session_id", sessionId),
    supabase.from("study_session_questions")
      .select("question_id")
      .eq("study_session_id", sessionId),
  ]);

  const [{ data: savedNote, error: noteError }] = await Promise.all([
    supabase.from("study_session_notes").select("content").eq("study_session_id", sessionId).eq("user_id", userId).maybeSingle(),
  ]);

  // Load every attempt in pages so the dashboard is not silently truncated at the API row limit.
  const attempts: Array<{ question_id: string; is_correct: boolean | null; answered_at: string }> = [];
  let attemptsError: { message: string } | null = null;
  for (let offset = 0; ; offset += 1000) {
    const { data: batch, error } = await supabase.from("question_attempts")
      .select("question_id,is_correct,answered_at")
      .eq("study_session_id", sessionId)
      .eq("user_id", userId)
      .order("answered_at", { ascending: false })
      .range(offset, offset + 999);
    if (error) {
      attemptsError = error;
      break;
    }
    attempts.push(...(batch ?? []));
    if (!batch || batch.length < 1000) break;
  }

  // The first row per question is its latest answer; keep all attempts as a separate metric.
  const latestAttemptByQuestion = new Map<string, (typeof attempts)[number]>();
  for (const attempt of attempts) {
    if (!latestAttemptByQuestion.has(attempt.question_id)) {
      latestAttemptByQuestion.set(attempt.question_id, attempt);
    }
  }
  const latestAttempts = [...latestAttemptByQuestion.values()];
  const answeredCount = latestAttempts.length;
  const attemptCount = attempts.length;
  const correctCount = latestAttempts.filter((attempt) => attempt.is_correct === true).length;
  const incorrectCount = latestAttempts.filter((attempt) => attempt.is_correct === false).length;
  const performancePercent = answeredCount ? Math.round((correctCount / answeredCount) * 100) : 0;

  const questionIds = [...new Set((questionLinks ?? []).map((item) => item.question_id))];
  let questions: Array<{ id: string; statement: string; difficulty: "easy" | "medium" | "hard" | null; subject_id: string | null; source_label: string | null }> = [];
  let alternatives: Array<{ id: string; question_id: string; label: string; content: string; sort_order: number }> = [];
  let questionLoadError: { message: string } | null = null;
  if (questionIds.length) {
    const [questionResult, alternativeResult] = await Promise.all([
      supabase.from("questions").select("id,statement,difficulty,subject_id,source_label")
        .in("id", questionIds).eq("is_published", true),
      supabase.from("alternatives").select("id,question_id,label,content,sort_order")
        .in("question_id", questionIds).order("sort_order"),
    ]);
    questions = questionResult.data ?? [];
    alternatives = alternativeResult.data ?? [];
    questionLoadError = questionResult.error || alternativeResult.error;
  }

  const subjectIds = [...new Set(questions.map((question) => question.subject_id).filter((value): value is string => Boolean(value)))];
  const { data: subjects, error: subjectError } = subjectIds.length
    ? await supabase.from("subjects").select("id,name").in("id", subjectIds)
    : { data: [], error: null };
  const subjectNames = new Map((subjects ?? []).map((subject) => [subject.id, subject.name]));
  const alternativesByQuestion = new Map<string, typeof alternatives>();
  for (const alternative of alternatives) {
    const current = alternativesByQuestion.get(alternative.question_id) ?? [];
    current.push(alternative);
    alternativesByQuestion.set(alternative.question_id, current);
  }
  const practiceQuestions: PracticeQuestion[] = questions.map((question) => ({
    id: question.id,
    statement: question.statement,
    difficulty: question.difficulty,
    subjectId: question.subject_id,
    subjectName: question.subject_id ? subjectNames.get(question.subject_id) ?? null : null,
    sourceLabel: question.source_label,
    alternatives: (alternativesByQuestion.get(question.id) ?? []).map((item) => ({
      id: item.id, label: item.label, content: item.content,
    })),
  })).filter((question) => question.alternatives.length >= 2);

  const loadError = materialError || questionLinkError || questionLoadError || subjectError || noteError || attemptsError;
  const subject = relation(session.subject);
  const topic = relation(session.topic);
  const isCompleted = Boolean(session.completed_at) || session.status === "completed";
  const isCancelled = session.status === "cancelled";

  return <main className="min-h-screen bg-slate-50 text-slate-900">
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <Link href="/aluno" className="text-2xl font-extrabold text-blue-950">Aprova<span className="text-amber-500">+</span></Link>
        <Link href={`/aluno/plano-de-estudos/${planId}/estudar`} className="text-sm font-semibold text-blue-800 underline">Voltar ao plano</Link>
      </div>
    </header>
    <section className="mx-auto max-w-5xl space-y-6 px-4 py-7 sm:px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
        <p className="text-xs font-bold uppercase tracking-widest text-amber-600">Área de execução</p>
        <h1 className="mt-2 text-2xl font-extrabold text-blue-950">{plan.title}</h1>
        <h2 className="mt-4 text-xl font-bold text-slate-900">{subject?.name ?? "Estudo livre"}{topic?.name ? ` · ${topic.name}` : ""}</h2>
        <div className="mt-3 flex flex-wrap gap-2 text-sm text-slate-600">
          <span className="rounded-full bg-blue-50 px-3 py-1 font-semibold text-blue-900">{activityLabels[session.activity_type ?? "general"] ?? "Estudo geral"}</span>
          <span className="rounded-full bg-slate-100 px-3 py-1">{isCompleted ? "Concluída" : isCancelled ? "Cancelada" : session.status === "in_progress" ? "Em andamento" : "Pendente"}</span>
          <span className="px-1 py-1">{dateLabel(session.planned_for)}</span>
        </div>
        {session.notes && <div className="mt-5 rounded-xl bg-slate-50 p-4"><h3 className="font-bold text-slate-800">Orientações da atividade</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{session.notes}</p></div>}
        {isCancelled && <p role="alert" className="mt-4 rounded-xl bg-slate-100 p-4 text-sm text-slate-700">Esta atividade foi cancelada e não pode ser executada.</p>}
        {isCompleted && <p className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">Esta atividade já foi concluída. Você pode consultar os conteúdos e revisar as questões.</p>}
      </div>

      {session.started_at && (
        <ActivityTimer
          planId={planId}
          sessionId={sessionId}
          startedAt={session.started_at}
          completedAt={session.completed_at}
          durationMinutes={session.duration_minutes}
          isCompleted={isCompleted}
          isCancelled={isCancelled}
        />
      )}
      {!session.started_at && !isCompleted && !isCancelled && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          O cronômetro ainda não foi iniciado. Volte ao plano e use o botão “Começar a estudar”.
        </p>
      )}

      <ActivityNotes sessionId={sessionId} initialContent={savedNote?.content ?? ""} disabled={isCancelled} loadError={Boolean(noteError)} />

      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold text-blue-950">Desempenho nesta atividade</h2>
            <p className="mt-1 text-sm text-slate-600">Aproveitamento pela resposta mais recente de cada questão.</p>
          </div>
          <p className="text-3xl font-extrabold text-blue-950">{performancePercent}%</p>
        </div>
        <div className="mt-4 h-3 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Percentual de acertos" aria-valuemin={0} aria-valuemax={100} aria-valuenow={performancePercent}>
          <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${performancePercent}%` }} />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Questões respondidas</p><p className="mt-1 text-2xl font-extrabold text-slate-900">{answeredCount}</p></div>
          <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Tentativas</p><p className="mt-1 text-2xl font-extrabold text-slate-900">{attemptCount}</p></div>
          <div className="rounded-xl bg-emerald-50 p-3"><p className="text-xs text-emerald-700">Acertos</p><p className="mt-1 text-2xl font-extrabold text-emerald-900">{correctCount}</p></div>
          <div className="rounded-xl bg-red-50 p-3"><p className="text-xs text-red-700">Erros</p><p className="mt-1 text-2xl font-extrabold text-red-900">{incorrectCount}</p></div>
          <div className="rounded-xl bg-blue-50 p-3"><p className="text-xs text-blue-700">Aproveitamento</p><p className="mt-1 text-2xl font-extrabold text-blue-950">{performancePercent}%</p></div>
        </div>
        {!answeredCount && <p className="mt-3 text-sm text-slate-500">Você ainda não respondeu questões nesta atividade.</p>}
      </section>

      {loadError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar todos os conteúdos desta atividade. Atualize a página ou tente novamente mais tarde.</p>}

      {["general", "reading", "mixed"].includes(session.activity_type ?? "general") && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-xl font-extrabold text-blue-950">Materiais de estudo</h2>
          <p className="mt-1 text-sm text-slate-600">Abra os materiais que foram vinculados a esta atividade.</p>
          {materialLinks?.length ? <ul className="mt-4 space-y-3">
            {materialLinks.map((link) => {
              const material = relation(link.material);
              const href = material?.storage_path ? `/api/aluno/materiais/${link.material_id}/arquivo` : material?.url ?? "";
              return <li key={link.material_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4">
                <div><p className="font-semibold text-blue-950">{material?.title ?? "Material indisponível"}</p><p className="mt-1 text-xs text-slate-500">{material?.material_type ?? "Material"}</p></div>
                {href ? <a href={href} target="_blank" rel="noopener noreferrer" className="font-bold text-blue-800 underline">Abrir material</a> : <span className="text-sm text-slate-500">Link indisponível</span>}
              </li>;
            })}
          </ul> : <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Nenhum material foi vinculado a esta atividade ainda.</p>}
        </section>
      )}

      {["general", "questions", "past_exam", "mixed"].includes(session.activity_type ?? "general") && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-xl font-extrabold text-blue-950">Questões desta atividade</h2>
          <p className="mt-1 text-sm text-slate-600">Responda às questões abaixo. O sistema registra suas respostas nesta atividade.</p>
          {practiceQuestions.length ? <div className="mt-4"><QuestionPractice questions={practiceQuestions} subjects={subjects ?? []} showFilters={false} studySessionId={sessionId} /></div>
            : <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Nenhuma questão vinculada e disponível para resolução nesta atividade.</p>}
        </section>
      )}

      {!isCompleted && !isCancelled && <p className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">Ao responder às questões, seu desempenho será associado a esta atividade. Use o botão de conclusão quando terminar para salvar o tempo estudado e atualizar o progresso do plano.</p>}
    </section>
  </main>;
}
