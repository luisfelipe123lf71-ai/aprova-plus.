import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import ConfirmDeleteButton from "@/components/admin/confirm-delete-button";
import { createClient } from "@/lib/supabase/server";
import SubjectTopicFields from "./subject-topic-fields";
import SessionContentManager from "./session-content-manager";
import QuestionPractice, { type PracticeQuestion } from "../../questoes/question-practice";
import OpenSessionFromHash from "./open-session-from-hash";
import {
  deleteStudySession,
  saveStudyPlan,
  saveStudySession,
} from "./actions";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function localDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Manaus",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(date).replace(" ", "T");
}

function dateValue(value: string | null) {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
}

export default function PlanoEstudosPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ resultado?: string; reforco?: string; subject_id?: string; activity_type?: string; question_count?: string; notes?: string }>;
}) {
  return (
    <Suspense fallback={<main className="p-8">Carregando plano de estudos...</main>}>
      <PlanoEstudosContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function PlanoEstudosContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ resultado?: string; reforco?: string; subject_id?: string; activity_type?: string; question_count?: string; notes?: string }>;
}) {
  await connection();
  const { id } = await params;
  const query = await searchParams;
  if (!uuidPattern.test(id)) redirect("/aluno#planos");
  const isReinforcement = query.reforco === "1";
  const suggestedActivityType = query.activity_type === "reading" ? "reading" : "questions";
  const suggestedQuestionCount = query.question_count === "15" ? "15" : "10";
  const suggestedNotes = isReinforcement ? (query.notes ?? "").slice(0, 2000) : "";

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  const userId = authData?.claims?.sub;
  if (authError || !userId) redirect("/login");
  if (authData.claims.app_metadata?.role === "admin") redirect("/admin");

  const [
    { data: plan, error: planError },
    { data: exams },
    { data: subjects },
    { data: topics },
    { data: sessions, error: sessionsError },
  ] = await Promise.all([
    supabase.from("study_plans")
      .select("id, title, exam_id, start_date, target_date, weekly_goal_minutes, is_active")
      .eq("id", id).eq("user_id", userId).maybeSingle(),
    supabase.from("exams").select("id, title").order("title"),
    supabase.from("subjects").select("id, name").order("name"),
    supabase.from("topics").select("id, subject_id, name").order("name"),
    supabase.from("study_sessions")
      .select("id, subject_id, topic_id, planned_for, started_at, completed_at, duration_minutes, notes, activity_type, status, question_count, subject:subjects(name), topic:topics(name)")
      .eq("study_plan_id", id).eq("user_id", userId)
      .order("planned_for", { ascending: true, nullsFirst: false }),
  ]);

  if (planError || !plan) redirect("/aluno?plano=nao-encontrado#planos");

  const sessionIds = (sessions ?? []).map((session) => session.id);
  const [
    { data: availableMaterials, error: materialsError },
    { data: availableQuestions, error: questionsError },
    { data: linkedMaterials, error: linkedMaterialsError },
    { data: linkedQuestions, error: linkedQuestionsError },
  ] = await Promise.all([
    supabase.from("materials").select("id, title, material_type, subject_id, topic_id").eq("is_published", true).order("title").limit(300),
    supabase.from("questions").select("id, statement, subject_id, topic_id, exam_id").eq("is_published", true).order("created_at", { ascending: false }).limit(500),
    supabase.from("study_session_materials").select("study_session_id, material_id, material:materials(title, material_type, url, storage_path)").in("study_session_id", sessionIds),
    supabase.from("study_session_questions").select("study_session_id, question_id, question:questions(statement)").in("study_session_id", sessionIds),
  ]);

  const linkedQuestionIds = [...new Set((linkedQuestions ?? []).map((item) => item.question_id))];
  let linkedPracticeQuestions: Array<{ id: string; statement: string; difficulty: "easy" | "medium" | "hard" | null; subject_id: string | null; source_label: string | null }> = [];
  let linkedPracticeAlternatives: Array<{ id: string; question_id: string; label: string; content: string; sort_order: number }> = [];
  let linkedPracticeLoadError: { message: string } | null = null;

  if (linkedQuestionIds.length) {
    const [questionResult, alternativeResult] = await Promise.all([
      supabase.from("questions").select("id, statement, difficulty, subject_id, source_label").in("id", linkedQuestionIds).eq("is_published", true),
      supabase.from("alternatives").select("id, question_id, label, content, sort_order").in("question_id", linkedQuestionIds).order("sort_order"),
    ]);
    linkedPracticeQuestions = (questionResult.data ?? []) as typeof linkedPracticeQuestions;
    linkedPracticeAlternatives = (alternativeResult.data ?? []) as typeof linkedPracticeAlternatives;
    linkedPracticeLoadError = questionResult.error || alternativeResult.error;
  }

  const alternativesByQuestion = new Map<string, typeof linkedPracticeAlternatives>();
  for (const alternative of linkedPracticeAlternatives) {
    const current = alternativesByQuestion.get(alternative.question_id) ?? [];
    current.push(alternative);
    alternativesByQuestion.set(alternative.question_id, current);
  }
  const subjectNames = new Map((subjects ?? []).map((subject) => [subject.id, subject.name]));
  const practiceQuestionsBySession = new Map<string, PracticeQuestion[]>();
  for (const link of linkedQuestions ?? []) {
    const question = linkedPracticeQuestions.find((item) => item.id === link.question_id);
    if (!question) continue;
    const alternatives = (alternativesByQuestion.get(question.id) ?? []).map((item) => ({ id: item.id, label: item.label, content: item.content }));
    if (alternatives.length < 2) continue;
    const current = practiceQuestionsBySession.get(link.study_session_id) ?? [];
    current.push({
      id: question.id,
      statement: question.statement,
      difficulty: question.difficulty,
      subjectId: question.subject_id,
      subjectName: question.subject_id ? subjectNames.get(question.subject_id) ?? null : null,
      sourceLabel: question.source_label,
      alternatives,
    });
    practiceQuestionsBySession.set(link.study_session_id, current);
  }

  const { data: pastExamQuestionRows, error: pastExamQuestionsError } = plan.exam_id
    ? await supabase.from("past_exam_questions").select("question_id, past_exam:past_exams!inner(exam_id, is_published)").eq("past_exam.exam_id", plan.exam_id).eq("past_exam.is_published", true)
    : { data: [], error: null };
  const pastExamQuestionIds = new Set((pastExamQuestionRows ?? []).map((item) => item.question_id));
  const contentLoadError = materialsError || questionsError || linkedMaterialsError || linkedQuestionsError || linkedPracticeLoadError || pastExamQuestionsError;

  const { data: sessionAttempts, error: sessionAttemptsError } = sessionIds.length
    ? await supabase.from("question_attempts")
        .select("study_session_id, is_correct")
        .eq("user_id", userId)
        .in("study_session_id", sessionIds)
    : { data: [], error: null };

  const performanceBySession = new Map<string, { answered: number; correct: number; incorrect: number }>();
  for (const attempt of sessionAttempts ?? []) {
    if (!attempt.study_session_id) continue;
    const current = performanceBySession.get(attempt.study_session_id) ?? { answered: 0, correct: 0, incorrect: 0 };
    current.answered += 1;
    if (attempt.is_correct === true) current.correct += 1;
    if (attempt.is_correct === false) current.incorrect += 1;
    performanceBySession.set(attempt.study_session_id, current);
  }

  const messages: Record<string, string> = {
    "plano-salvo": "Dados do plano atualizados.",
    "sessao-salva": "Sessão de estudo salva.",
    "sessao-excluida": "Sessão excluída.",
    "conteudo-salvo": "Conteúdo vinculado à atividade.",
    "conteudo-removido": "Vínculo removido. O conteúdo original foi preservado.",
    "dados-invalidos": "Confira os dados informados e tente novamente.",
    erro: "Não foi possível concluir a operação. Tente novamente.",
  };

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <OpenSessionFromHash />
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <Link href="/" className="text-2xl font-extrabold text-blue-950">Aprova<span className="text-amber-500">+</span></Link>
          <Link href="/aluno#planos" className="text-sm font-semibold text-blue-800 underline">Voltar ao painel</Link>
        </div>
      </header>
      <section className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
        <div>
          <p className="font-bold uppercase tracking-widest text-amber-600">Área do aluno</p>
          <h1 className="mt-2 text-3xl font-extrabold text-blue-950">Gerenciar plano de estudos</h1>
          <p className="mt-2 text-slate-600">Edite as informações do plano e organize suas sessões de estudo.</p>
        </div>
        {contentLoadError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar os materiais e questões. Atualize a página ou tente novamente mais tarde.</p>}
        {query.resultado && messages[query.resultado] && (
          <p role="status" className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">{messages[query.resultado]}</p>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <h2 className="text-xl font-bold text-blue-950">Dados do plano</h2>
          <form action={saveStudyPlan} className="mt-5 grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="plan_id" value={plan.id} />
            <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Nome do plano *
              <input name="title" required maxLength={150} defaultValue={plan.title} className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-normal" />
            </label>
            <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Concurso associado
              <select name="exam_id" defaultValue={plan.exam_id ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 font-normal">
                <option value="">Nenhum concurso</option>
                {(exams ?? []).map((exam) => <option key={exam.id} value={exam.id}>{exam.title}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold text-slate-700">Data de início
              <input type="date" name="start_date" defaultValue={dateValue(plan.start_date)} className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-normal" />
            </label>
            <label className="text-sm font-semibold text-slate-700">Data-alvo
              <input type="date" name="target_date" defaultValue={dateValue(plan.target_date)} className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-normal" />
            </label>
            <label className="text-sm font-semibold text-slate-700">Meta semanal (minutos)
              <input type="number" name="weekly_goal_minutes" min="1" max="10080" defaultValue={plan.weekly_goal_minutes ?? ""} placeholder="Ex.: 600" className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-normal" />
            </label>
            <label className="text-sm font-semibold text-slate-700">Situação
              <select name="is_active" defaultValue={plan.is_active ? "true" : "false"} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 font-normal">
                <option value="true">Ativo</option><option value="false">Inativo</option>
              </select>
            </label>
            <div className="sm:col-span-2">
              <button className="rounded-lg bg-blue-950 px-5 py-3 font-semibold text-white hover:bg-blue-900">Salvar dados do plano</button>
            </div>
          </form>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <h2 id="nova-sessao" className="text-xl font-bold text-blue-950">Adicionar sessão de estudo</h2>
          {isReinforcement && <p role="status" className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">Sugestão de reforço carregada. Confira os dados, escolha a data e o horário e adicione ao cronograma.</p>}
          <form action={saveStudySession} className="mt-5 grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="plan_id" value={plan.id} />
            <label className="text-sm font-semibold text-slate-700">Tipo de atividade
              <select name="activity_type" defaultValue={isReinforcement ? suggestedActivityType : "general"} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 font-normal">
                <option value="general">Estudo geral</option><option value="reading">Leitura de material</option><option value="questions">Resolver questões</option><option value="mock_exam">Simulado</option><option value="past_exam">Prova anterior</option><option value="mixed">Atividade mista</option>
              </select>
            </label>
            <label className="text-sm font-semibold text-slate-700">Quantidade de questões
              <input type="number" name="question_count" min="1" max="500" defaultValue={isReinforcement ? suggestedQuestionCount : ""} placeholder="Opcional" className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-normal" />
            </label>
            <SubjectTopicFields subjects={subjects ?? []} topics={topics ?? []} initialSubjectId={isReinforcement && (subjects ?? []).some((subject) => subject.id === query.subject_id) ? query.subject_id : ""} />
            <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Data e horário
              <input type="datetime-local" name="planned_for" required className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-normal" />
            </label>
            <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Observações
              <textarea name="notes" rows={2} maxLength={2000} defaultValue={suggestedNotes} className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-normal" placeholder="O que pretende estudar nesta sessão?" />
            </label>
            <div className="sm:col-span-2"><button className="rounded-lg bg-blue-950 px-5 py-3 font-semibold text-white hover:bg-blue-900">Adicionar ao cronograma</button></div>
          </form>
        </section>

        <section>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div><h2 className="text-xl font-bold text-blue-950">Cronograma</h2><p className="mt-1 text-sm text-slate-600">Edite ou remova sessões sem apagar seu histórico.</p></div>
            <span className="text-sm text-slate-500">{sessions?.length ?? 0} sessão(ões)</span>
          </div>
          {sessionsError ? (
            <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-red-800">Não foi possível carregar o cronograma.</p>
          ) : sessions?.length ? (
            <div className="mt-4 space-y-3">
              {sessions.map((session) => {
                const subject = Array.isArray(session.subject) ? session.subject[0] : session.subject;
                const topic = Array.isArray(session.topic) ? session.topic[0] : session.topic;
                const completed = Boolean(session.completed_at);
                return (
                  <details id={`sessao-${session.id}`} key={session.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3">
                      <span>
                        <span className="block font-bold text-blue-950">{subject?.name ?? "Estudo livre"}{topic?.name ? ` · ${topic.name}` : ""}</span>
                        <span className="mt-1 block text-sm text-slate-600">{session.planned_for ? new Date(session.planned_for).toLocaleString("pt-BR", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Manaus" }) : "Sem data definida"}</span>
                        <span className="mt-1 inline-block rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">{({ pending: "Pendente", in_progress: "Em andamento", completed: "Concluída", cancelled: "Cancelada" } as Record<string, string>)[session.status ?? (completed ? "completed" : session.started_at ? "in_progress" : "pending")]}</span>
                        {session.activity_type && <span className="ml-2 mt-1 inline-block rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-800">{({ general: "Estudo geral", reading: "Leitura", questions: "Questões", mock_exam: "Simulado", past_exam: "Prova anterior", mixed: "Mista" } as Record<string, string>)[session.activity_type] ?? "Estudo geral"}</span>}
                      </span>
                      <span className="rounded-lg border border-blue-900 px-4 py-2 text-sm font-semibold text-blue-950">Editar sessão</span>
                    </summary>
                    <form action={saveStudySession} className="mt-4 grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
                      <input type="hidden" name="plan_id" value={plan.id} />
                      <input type="hidden" name="session_id" value={session.id} />
                      <label className="text-sm font-semibold text-slate-700">Tipo de atividade
                        <select name="activity_type" defaultValue={session.activity_type ?? "general"} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 font-normal">
                          <option value="general">Estudo geral</option><option value="reading">Leitura de material</option><option value="questions">Resolver questões</option><option value="mock_exam">Simulado</option><option value="past_exam">Prova anterior</option><option value="mixed">Atividade mista</option>
                        </select>
                      </label>
                      <label className="text-sm font-semibold text-slate-700">Quantidade de questões
                        <input type="number" name="question_count" min="1" max="500" defaultValue={session.question_count ?? ""} placeholder="Opcional" className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-normal" />
                      </label>
                      <label className="text-sm font-semibold text-slate-700">Situação
                        <select name="status" defaultValue={session.status ?? (session.completed_at ? "completed" : session.started_at ? "in_progress" : "pending")} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 font-normal">
                          <option value="pending">Pendente</option><option value="in_progress">Em andamento</option><option value="completed">Concluída</option><option value="cancelled">Cancelada</option>
                        </select>
                      </label>
                      <SubjectTopicFields
                        subjects={subjects ?? []}
                        topics={topics ?? []}
                        initialSubjectId={session.subject_id}
                        initialTopicId={session.topic_id}
                      />
                      <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Data e horário
                        <input type="datetime-local" name="planned_for" required defaultValue={localDateTime(session.planned_for)} className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-normal" />
                      </label>
                      <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Observações
                        <textarea name="notes" rows={2} maxLength={2000} defaultValue={session.notes ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-normal" />
                      </label>
                      <div className="sm:col-span-2">
                        <button className="rounded-lg bg-blue-950 px-5 py-3 font-semibold text-white">Salvar sessão</button>
                      </div>
                    </form>
                    {!contentLoadError && (
                      <SessionContentManager
                        planId={plan.id}
                        sessionId={session.id}
                        activityType={session.activity_type ?? "general"}
                        materials={(availableMaterials ?? []).filter((item) =>
                          (!session.subject_id || item.subject_id === session.subject_id || (!item.subject_id && !item.topic_id)) &&
                          (!session.topic_id || !item.topic_id || item.topic_id === session.topic_id),
                        ).map((item) => ({ id: item.id, title: item.title, material_type: item.material_type }))}
                        questions={(availableQuestions ?? []).filter((item) =>
                          (!session.subject_id || !item.subject_id || item.subject_id === session.subject_id) &&
                          (!session.topic_id || !item.topic_id || item.topic_id === session.topic_id) &&
                          (session.activity_type === "past_exam" ? pastExamQuestionIds.has(item.id) : !plan.exam_id || !item.exam_id || item.exam_id === plan.exam_id),
                        ).map((item) => ({ id: item.id, statement: item.statement }))}
                        linkedMaterials={(linkedMaterials ?? []).filter((item) => item.study_session_id === session.id)}
                        linkedQuestions={(linkedQuestions ?? []).filter((item) => item.study_session_id === session.id)}
                      />
                    )}
                    {performanceBySession.has(session.id) && (() => {
                      const performance = performanceBySession.get(session.id)!;
                      const percentage = performance.answered
                        ? Math.round((performance.correct / performance.answered) * 100)
                        : 0;
                      return (
                        <section className="mt-6 rounded-xl border border-blue-100 bg-white p-4">
                          <h3 className="font-bold text-blue-950">Desempenho nesta atividade</h3>
                          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                            <div className="rounded-lg bg-slate-50 p-3">
                              <strong className="block text-xl text-blue-950">{performance.answered}</strong>
                              <span className="text-xs text-slate-600" >Tentativas</span>
                            </div>
                            <div className="rounded-lg bg-emerald-50 p-3">
                              <strong className="block text-xl text-emerald-800">{performance.correct}</strong>
                              <span className="text-xs text-emerald-800">Acertos</span>
                            </div>
                            <div className="rounded-lg bg-red-50 p-3">
                              <strong className="block text-xl text-red-800">{performance.incorrect}</strong>
                              <span className="text-xs text-red-800">Erros</span>
                            </div>
                          </div>
                          <p className="mt-3 text-sm font-semibold text-blue-950">Aproveitamento: {percentage}%</p>
                        </section>
                      );
                    })()}
                    {sessionAttemptsError && <p role="alert" className="mt-3 text-sm text-red-700">Não foi possível carregar o desempenho desta atividade.</p>}
                    {["general", "questions", "past_exam", "mixed"].includes(session.activity_type ?? "general") && !contentLoadError && (
                      <section className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
                        <h3 className="font-bold text-blue-950">Resolver questões desta atividade</h3>
                        <p className="mt-1 text-sm text-slate-600">Responda às questões vinculadas e veja a correção imediatamente.</p>
                        {(practiceQuestionsBySession.get(session.id) ?? []).length ? (
                          <QuestionPractice
                            questions={practiceQuestionsBySession.get(session.id) ?? []}
                            subjects={[]}
                            showFilters={false}
                            studySessionId={session.id}
                          />
                        ) : (
                          <p className="mt-3 rounded-lg bg-white p-4 text-sm text-slate-600">Vincule questões acima para começar a resolver esta atividade.</p>
                        )}
                      </section>
                    )}
                    <form action={deleteStudySession} className="mt-3 flex justify-end">
                      <input type="hidden" name="plan_id" value={plan.id} />
                      <input type="hidden" name="session_id" value={session.id} />
                      <ConfirmDeleteButton label="Excluir sessão" />
                    </form>
                  </details>
                );
              })}
            </div>
          ) : <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">Ainda não há sessões neste plano. Use o formulário acima para montar seu cronograma.</p>}
        </section>
      </section>
    </main>
  );
}
