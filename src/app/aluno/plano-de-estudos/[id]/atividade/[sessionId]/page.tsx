import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import QuestionPractice, { type PracticeQuestion } from "../../../../questoes/question-practice";
import ActivityTimer from "./activity-timer";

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
function currentTimeMs() {
  return Date.now();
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
      .select("id,study_plan_id,subject_id,topic_id,planned_for,started_at,paused_at,last_activity_at,duration_seconds,completed_at,duration_minutes,notes,activity_type,status,question_count,subject:subjects(name),topic:topics(name)")
      .eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId).maybeSingle(),
  ]);
  if (planError || !plan) redirect("/aluno#planos");
  if (sessionError || !session) redirect(`/aluno/plano-de-estudos/${planId}/estudar?erro=atividade`);

  let activeSession = session;
  if (activeSession.status === "in_progress" && activeSession.started_at && activeSession.last_activity_at) {
    const startedAtMs = Date.parse(activeSession.started_at);
    const lastActivityMs = Date.parse(activeSession.last_activity_at);
    const staleAfterMs = 15_000;
    if (Number.isFinite(startedAtMs) && Number.isFinite(lastActivityMs) && currentTimeMs() - lastActivityMs > staleAfterMs) {
      const heartbeatAt = activeSession.last_activity_at;
      const recoveredSeconds = Math.max(0, Math.floor((lastActivityMs - startedAtMs) / 1000));
      const { data: recovered } = await supabase.from("study_sessions").update({
        duration_seconds: Math.max(0, activeSession.duration_seconds ?? 0) + recoveredSeconds,
        started_at: null,
        paused_at: heartbeatAt,
        last_activity_at: heartbeatAt,
      }).eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId)
        .eq("status", "in_progress").eq("started_at", activeSession.started_at)
        .eq("last_activity_at", heartbeatAt).is("completed_at", null)
        .select("id").maybeSingle();

      if (recovered) {
        activeSession = {
          ...activeSession,
          started_at: null,
          paused_at: heartbeatAt,
          duration_seconds: Math.max(0, activeSession.duration_seconds ?? 0) + recoveredSeconds,
        };
      } else {
        const { data: latest } = await supabase.from("study_sessions")
          .select("started_at,paused_at,last_activity_at,duration_seconds,status")
          .eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId).maybeSingle();
        if (latest) activeSession = { ...activeSession, ...latest };
      }
    }
  }

  const [{ data: materialLinks, error: materialError }, { data: questionLinks, error: questionLinkError }] = await Promise.all([
    supabase.from("study_session_materials")
      .select("material_id,material:materials(title,material_type,url,storage_path)")
      .eq("study_session_id", sessionId),
    supabase.from("study_session_questions")
      .select("question_id")
      .eq("study_session_id", sessionId),
  ]);

  const questionIds = [...new Set((questionLinks ?? []).map((item) => item.question_id))];
  let questions: Array<{ id: string; statement: string; difficulty: "easy" | "medium" | "hard" | null; subject_id: string | null; source_label: string | null }> = [];
  let alternatives: Array<{ id: string; question_id: string; label: string; content: string; sort_order: number }> = [];
  let questionLoadError: { message: string } | null = null;
  if (questionIds.length || activeSession.topic_id) {
    let questionQuery = supabase.from("questions")
      .select("id,statement,difficulty,subject_id,source_label")
      .eq("is_published", true);
    if (questionIds.length && activeSession.topic_id) {
      questionQuery = questionQuery.or("id.in.(" + questionIds.join(",") + "),topic_id.eq." + activeSession.topic_id);
    } else if (questionIds.length) {
      questionQuery = questionQuery.in("id", questionIds);
    } else if (activeSession.topic_id) {
      questionQuery = questionQuery.eq("topic_id", activeSession.topic_id);
    }
    const [questionResult] = await Promise.all([questionQuery]);
    questions = questionResult.data ?? [];
    const resolvedIds = [...new Set(questions.map((question) => question.id))];
    if (resolvedIds.length) {
      const alternativeResult = await supabase.from("alternatives")
        .select("id,question_id,label,content,sort_order")
        .in("question_id", resolvedIds).order("sort_order");
      alternatives = alternativeResult.data ?? [];
      questionLoadError = questionResult.error || alternativeResult.error;
      if (alternativeResult.error) questionLoadError = alternativeResult.error;
    } else {
      questionLoadError = questionResult.error;
    }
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

  const loadError = materialError || questionLinkError || questionLoadError || subjectError;
  const subject = relation(activeSession.subject);
  const topic = relation(activeSession.topic);
  const isCompleted = Boolean(activeSession.completed_at) || activeSession.status === "completed";
  const isCancelled = activeSession.status === "cancelled";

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
          <span className="rounded-full bg-blue-50 px-3 py-1 font-semibold text-blue-900">{activityLabels[activeSession.activity_type ?? "general"] ?? "Estudo geral"}</span>
          <span className="rounded-full bg-slate-100 px-3 py-1">{isCompleted ? "Concluída" : isCancelled ? "Cancelada" : activeSession.status === "in_progress" ? "Em andamento" : "Pendente"}</span>
          <span className="px-1 py-1">{dateLabel(activeSession.planned_for)}</span>
        </div>
        {activeSession.notes && <div className="mt-5 rounded-xl bg-slate-50 p-4"><h3 className="font-bold text-slate-800">Orientações da atividade</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{activeSession.notes}</p></div>}
        {isCancelled && <p role="alert" className="mt-4 rounded-xl bg-slate-100 p-4 text-sm text-slate-700">Esta atividade foi cancelada e não pode ser executada.</p>}
        {isCompleted && <p className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">Esta atividade já foi concluída. Você pode consultar os conteúdos e revisar as questões.</p>}
      </div>

      {(activeSession.started_at || activeSession.paused_at || isCompleted || isCancelled) && (
        <ActivityTimer
          planId={planId}
          sessionId={sessionId}
          startedAt={activeSession.started_at}
          pausedAt={activeSession.paused_at}
          durationSeconds={activeSession.duration_seconds ?? 0}
          completedAt={activeSession.completed_at}
          durationMinutes={activeSession.duration_minutes}
          isCompleted={isCompleted}
          isCancelled={isCancelled}
        />
      )}
      {!activeSession.started_at && !activeSession.paused_at && !isCompleted && !isCancelled && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          O cronômetro ainda não foi iniciado. Volte ao plano e use o botão “Começar a estudar”.
        </p>
      )}

      {loadError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar todos os conteúdos desta atividade. Atualize a página ou tente novamente mais tarde.</p>}

      {["general", "reading", "mixed"].includes(activeSession.activity_type ?? "general") && (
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

      {["general", "questions", "past_exam", "mixed"].includes(activeSession.activity_type ?? "general") && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="text-xl font-extrabold text-blue-950">{topic?.name ? "Questões de fixação do assunto" : "Questões desta atividade"}</h2>
          <p className="mt-1 text-sm text-slate-600">{topic?.name ? "Teste seu entendimento sobre este tópico com questões publicadas vinculadas ao assunto, além das questões selecionadas para a atividade." : "Responda às questões abaixo. O sistema registra suas respostas nesta atividade."}</p>
          {practiceQuestions.length ? <div className="mt-4"><QuestionPractice questions={practiceQuestions} subjects={subjects ?? []} showFilters={false} studySessionId={sessionId} /></div>
            : <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">{topic?.name ? "Ainda não há questões publicadas cadastradas para este tópico. Assim que houver questões vinculadas, elas aparecerão automaticamente aqui." : "Nenhuma questão vinculada e disponível para resolução nesta atividade."}</p>}
        </section>
      )}

      {!isCompleted && !isCancelled && <p className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">Ao responder às questões, seu desempenho será associado a esta atividade. Use o botão de conclusão quando terminar para salvar o tempo estudado e atualizar o progresso do plano.</p>}
    </section>
  </main>;
}
