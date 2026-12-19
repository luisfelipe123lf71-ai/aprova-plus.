import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { EvolutionCharts } from "./evolution-charts";

type AttemptRow = {
  id: string;
  question_id: string;
  is_correct: boolean | null;
  duration_seconds: number | null;
  answered_at: string;
};
type SessionRow = {
  id: string;
  duration_minutes: number | null;
  completed_at: string;
};
type SubjectPerformance = {
  id: string;
  name: string;
  attempts: number;
  correct: number;
  incorrect: number;
  evaluated: number;
  uniqueQuestions: Set<string>;
};
type Point = { label: string; value: number };

const PAGE_SIZE = 500;
const TIME_ZONE = "America/Manaus";

function MetricCard({ label, value, detail }: { label: string; value: string | number; detail?: string }) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <p className="text-sm font-semibold text-slate-500">{label}</p>
      <p className="mt-2 text-3xl font-extrabold text-blue-950">{value}</p>
      {detail && <p className="mt-2 text-xs text-slate-500">{detail}</p>}
    </article>
  );
}

function formatHours(minutes: number): string {
  return (minutes / 60).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}
function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  return remaining ? `${minutes}min ${remaining}s` : `${minutes}min`;
}
function localDateKey(value: string | Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(value));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}
function dateFromKey(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}
function keyFromDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
function addDays(key: string, amount: number): string {
  const date = dateFromKey(key);
  date.setUTCDate(date.getUTCDate() + amount);
  return keyFromDate(date);
}
function weekStart(key: string): string {
  const day = dateFromKey(key).getUTCDay();
  return addDays(key, -(day === 0 ? 6 : day - 1));
}
function monthKey(key: string): string {
  return key.slice(0, 7);
}
function shiftMonth(key: string, amount: number): string {
  const [year, month] = key.split("-").map(Number);
  return keyFromDate(new Date(Date.UTC(year, month - 1 + amount, 1))).slice(0, 7);
}
function dateLabel(key: string): string {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(dateFromKey(key));
}
function monthLabel(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, 1))).replace(".", "");
}
function buildTrendPoints(
  keys: string[],
  values: Map<string, number>,
  label: (key: string) => string,
): Point[] {
  return keys.map((key) => ({ label: label(key), value: values.get(key) ?? 0 }));
}

export default function AlunoDesempenhoPage() {
  return (
    <Suspense fallback={<main className="p-8">Carregando desempenho...</main>}>
      <AlunoDesempenhoContent />
    </Suspense>
  );
}

async function AlunoDesempenhoContent() {
  await connection();
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  if (authError || !authData?.claims?.sub) redirect("/login");
  if (authData.claims.app_metadata?.role === "admin") redirect("/admin");

  const userId = authData.claims.sub;
  const questionIds = new Set<string>();
  const attemptResults: { question_id: string; is_correct: boolean | null }[] = [];
  const attemptDateKeys: string[] = [];
  let attempts = 0;
  let correct = 0;
  let incorrect = 0;
  let evaluated = 0;
  let totalAnswerSeconds = 0;
  let timedAttempts = 0;
  let attemptsError: string | null = null;

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase.from("question_attempts")
      .select("id, question_id, is_correct, duration_seconds, answered_at")
      .eq("user_id", userId).order("answered_at", { ascending: true })
      .order("id", { ascending: true }).range(offset, offset + PAGE_SIZE - 1);
    if (error) { attemptsError = error.message; break; }
    const rows = (data ?? []) as AttemptRow[];
    attempts += rows.length;
    for (const attempt of rows) {
      questionIds.add(attempt.question_id);
      attemptResults.push({ question_id: attempt.question_id, is_correct: attempt.is_correct });
      attemptDateKeys.push(localDateKey(attempt.answered_at));
      if (attempt.is_correct === true) { correct += 1; evaluated += 1; }
      else if (attempt.is_correct === false) { incorrect += 1; evaluated += 1; }
      if (typeof attempt.duration_seconds === "number" && Number.isFinite(attempt.duration_seconds) && attempt.duration_seconds >= 0) {
        totalAnswerSeconds += attempt.duration_seconds;
        timedAttempts += 1;
      }
    }
    if (rows.length < PAGE_SIZE) break;
  }

  const questionSubjectById = new Map<string, string>();
  const subjectIds = new Set<string>();
  let subjectsError: string | null = null;
  const allQuestionIds = [...questionIds];
  for (let index = 0; index < allQuestionIds.length; index += 200) {
    const { data, error } = await supabase.from("questions").select("id, subject_id").in("id", allQuestionIds.slice(index, index + 200));
    if (error) { subjectsError = error.message; break; }
    for (const question of data ?? []) {
      if (question.subject_id) { questionSubjectById.set(question.id, question.subject_id); subjectIds.add(question.subject_id); }
    }
  }

  const subjectNames = new Map<string, string>();
  if (!subjectsError && subjectIds.size) {
    const ids = [...subjectIds];
    for (let index = 0; index < ids.length; index += 200) {
      const { data, error } = await supabase.from("subjects").select("id, name").in("id", ids.slice(index, index + 200));
      if (error) { subjectsError = error.message; break; }
      for (const subject of data ?? []) subjectNames.set(subject.id, subject.name);
    }
  }

  const performanceBySubject = new Map<string, SubjectPerformance>();
  if (!subjectsError) {
    for (const attempt of attemptResults) {
      const subjectId = questionSubjectById.get(attempt.question_id);
      const subjectName = subjectId ? subjectNames.get(subjectId) : null;
      if (!subjectId || !subjectName) continue;
      let item = performanceBySubject.get(subjectId);
      if (!item) {
        item = { id: subjectId, name: subjectName, attempts: 0, correct: 0, incorrect: 0, evaluated: 0, uniqueQuestions: new Set<string>() };
        performanceBySubject.set(subjectId, item);
      }
      item.attempts += 1;
      item.uniqueQuestions.add(attempt.question_id);
      if (attempt.is_correct === true) { item.correct += 1; item.evaluated += 1; }
      else if (attempt.is_correct === false) { item.incorrect += 1; item.evaluated += 1; }
    }
  }
  const subjectPerformance = [...performanceBySubject.values()].sort((a, b) => {
    const aRate = a.evaluated ? a.correct / a.evaluated : 1;
    const bRate = b.evaluated ? b.correct / b.evaluated : 1;
    return aRate - bRate || b.attempts - a.attempts || a.name.localeCompare(b.name, "pt-BR");
  });

  const { data: activePlans, error: plansError } = await supabase.from("study_plans")
    .select("id, title").eq("user_id", userId).eq("is_active", true).order("created_at", { ascending: false });

  let studyMinutes = 0;
  let completedSessions = 0;
  let sessionsError: string | null = null;
  const sessionMinutesByDate = new Map<string, number>();
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase.from("study_sessions")
      .select("id, duration_minutes, completed_at").eq("user_id", userId)
      .not("completed_at", "is", null).order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) { sessionsError = error.message; break; }
    const rows = (data ?? []) as SessionRow[];
    completedSessions += rows.length;
    for (const session of rows) {
      const dateKey = localDateKey(session.completed_at);
      const minutes = typeof session.duration_minutes === "number" && Number.isFinite(session.duration_minutes) && session.duration_minutes >= 0
        ? session.duration_minutes : 0;
      studyMinutes += minutes;
      sessionMinutesByDate.set(dateKey, (sessionMinutesByDate.get(dateKey) ?? 0) + minutes);
    }
    if (rows.length < PAGE_SIZE) break;
  }

  const today = localDateKey(new Date());
  const currentWeek = weekStart(today);
  const weeklyKeys = Array.from({ length: 8 }, (_, index) => addDays(currentWeek, (index - 7) * 7));
  const currentMonth = monthKey(today);
  const monthlyKeys = Array.from({ length: 6 }, (_, index) => shiftMonth(currentMonth, index - 5));
  const weeklyQuestionCounts = new Map<string, number>();
  const monthlyQuestionCounts = new Map<string, number>();
  for (const key of attemptDateKeys) {
    const week = weekStart(key);
    weeklyQuestionCounts.set(week, (weeklyQuestionCounts.get(week) ?? 0) + 1);
    const month = monthKey(key);
    monthlyQuestionCounts.set(month, (monthlyQuestionCounts.get(month) ?? 0) + 1);
  }
  const weeklyStudyHours = new Map<string, number>();
  const monthlyStudyHours = new Map<string, number>();
  for (const [key, minutes] of sessionMinutesByDate) {
    const week = weekStart(key);
    weeklyStudyHours.set(week, (weeklyStudyHours.get(week) ?? 0) + minutes / 60);
    const month = monthKey(key);
    monthlyStudyHours.set(month, (monthlyStudyHours.get(month) ?? 0) + minutes / 60);
  }
  const weeklyQuestions = buildTrendPoints(weeklyKeys, weeklyQuestionCounts, (key) => dateLabel(key));
  const weeklyHours = buildTrendPoints(weeklyKeys, weeklyStudyHours, (key) => dateLabel(key));
  const monthlyQuestions = buildTrendPoints(monthlyKeys, monthlyQuestionCounts, monthLabel);
  const monthlyHours = buildTrendPoints(monthlyKeys, monthlyStudyHours, monthLabel);

  const hasAttempts = !attemptsError;
  const hasSessions = !sessionsError;
  const percentage = evaluated > 0 ? Math.round((correct / evaluated) * 100) : 0;
  const averageAnswerSeconds = timedAttempts > 0 ? Math.round(totalAnswerSeconds / timedAttempts) : null;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <Link href="/" className="text-2xl font-extrabold text-blue-950">Aprova<span className="text-amber-500">+</span></Link>
          <Link href="/aluno" className="text-sm font-semibold text-blue-800 hover:text-blue-600">Voltar ao painel</Link>
        </div>
      </header>
      <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <p className="font-bold uppercase tracking-widest text-amber-600">Área do aluno</p>
        <h1 className="mt-2 text-3xl font-extrabold text-blue-950">Meu desempenho</h1>
        <p className="mt-3 max-w-2xl text-slate-600">Acompanhe seus resultados e o tempo dedicado à preparação. Os indicadores consideram todo o histórico disponível da sua conta.</p>

        {(attemptsError || sessionsError || subjectsError) && (
          <div role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Alguns indicadores não puderam ser carregados. Atualize a página ou tente novamente.</div>
        )}

        <section aria-label="Resumo das questões" className="mt-8">
          <h2 className="text-xl font-bold text-blue-950">Desempenho nas questões</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="Tentativas" value={hasAttempts ? attempts.toLocaleString("pt-BR") : "—"} detail="Inclui novas tentativas da mesma questão" />
            <MetricCard label="Questões diferentes" value={hasAttempts ? questionIds.size.toLocaleString("pt-BR") : "—"} detail="Quantidade de enunciados praticados" />
            <MetricCard label="Acertos" value={hasAttempts ? correct.toLocaleString("pt-BR") : "—"} />
            <MetricCard label="Erros" value={hasAttempts ? incorrect.toLocaleString("pt-BR") : "—"} />
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <MetricCard label="Aproveitamento geral" value={hasAttempts ? `${percentage}%` : "—"} detail={evaluated ? `${evaluated.toLocaleString("pt-BR")} tentativas avaliadas` : "Ainda não há respostas avaliadas"} />
            <MetricCard label="Tempo médio por resposta" value={hasAttempts && averageAnswerSeconds !== null ? formatDuration(averageAnswerSeconds) : "—"} detail="Considera apenas tentativas com tempo registrado" />
          </div>
        </section>

        <section aria-label="Desempenho por disciplina" className="mt-10">
          <h2 className="text-xl font-bold text-blue-950">Desempenho por disciplina</h2>
          <p className="mt-2 text-sm text-slate-600">Veja onde você está acertando mais e quais matérias merecem reforço. Cada nova tentativa é contabilizada; questões sem disciplina cadastrada não entram nesta análise.</p>
          {subjectsError ? (
            <p role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Não foi possível carregar o desempenho por disciplina. Os indicadores gerais continuam disponíveis.</p>
          ) : subjectPerformance.length ? (
            <div className="mt-4 space-y-4">
              {subjectPerformance.map((subject) => {
                const rate = subject.evaluated ? Math.round((subject.correct / subject.evaluated) * 100) : null;
                const needsAttention = subject.evaluated >= 5 && rate !== null && rate < 60;
                const strong = subject.evaluated >= 5 && rate !== null && rate >= 80;
                return (
                  <article key={subject.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div><h3 className="font-bold text-blue-950">{subject.name}</h3><p className="mt-1 text-xs text-slate-500">{subject.attempts.toLocaleString("pt-BR")} tentativas · {subject.uniqueQuestions.size.toLocaleString("pt-BR")} questões diferentes</p></div>
                      <div className="text-right"><p className="text-2xl font-extrabold text-blue-950">{rate === null ? "—" : `${rate}%`}</p>
                        {needsAttention ? <span className="text-xs font-semibold text-amber-700">Precisa de atenção</span> : strong ? <span className="text-xs font-semibold text-emerald-700">Bom desempenho</span> : <span className="text-xs text-slate-500">{subject.evaluated < 5 ? "Continue praticando" : "Em desenvolvimento"}</span>}
                      </div>
                    </div>
                    <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                      <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Respondidas</p><p className="mt-1 font-bold text-blue-950">{subject.attempts}</p></div>
                      <div className="rounded-lg bg-emerald-50 p-3"><p className="text-xs text-emerald-700">Acertos</p><p className="mt-1 font-bold text-emerald-800">{subject.correct}</p></div>
                      <div className="rounded-lg bg-red-50 p-3"><p className="text-xs text-red-700">Erros</p><p className="mt-1 font-bold text-red-800">{subject.incorrect}</p></div>
                    </div>
                    <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100" aria-label={rate === null ? "Sem respostas avaliadas" : `Aproveitamento de ${rate}%`}><div className="h-full rounded-full bg-blue-700" style={{ width: `${rate ?? 0}%` }} /></div>
                    {subject.evaluated < 5 && <p className="mt-2 text-xs text-slate-500">Amostra pequena: são necessárias pelo menos 5 respostas avaliadas para sinalizar atenção ou bom desempenho.</p>}
                  </article>
                );
              })}
            </div>
          ) : <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">Ainda não há questões respondidas vinculadas a disciplinas para montar este resumo.</p>}
        </section>

        <section aria-label="Recomendações para o plano de estudos" className="mt-10">
          <h2 className="text-xl font-bold text-blue-950">Recomendações para seu plano de estudos</h2>
          <p className="mt-2 text-sm text-slate-600">Sugestões baseadas no seu aproveitamento por disciplina. Elas não alteram sua agenda: você decide se deseja incluir cada atividade.</p>
          {plansError ? (
            <p role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Não foi possível carregar seus planos ativos para vincular as recomendações.</p>
          ) : subjectPerformance.length ? (
            <div className="mt-4 space-y-3">
              {subjectPerformance.map((subject) => {
                const rate = subject.evaluated ? Math.round((subject.correct / subject.evaluated) * 100) : null;
                const priority = subject.evaluated >= 5 && rate !== null && rate < 60;
                const title = priority ? "Prioridade de revisão" : subject.evaluated < 5 ? "Continue praticando" : rate !== null && rate < 80 ? "Reforce o conteúdo" : "Mantenha o ritmo";
                const suggestion = priority
                  ? "Reserve uma sessão para revisar a teoria e resolver 10 a 15 questões desta disciplina. Depois, confira os erros."
                  : subject.evaluated < 5
                    ? "Resolva pelo menos mais 5 questões para formar uma amostra melhor antes de avaliar seu aproveitamento."
                    : rate !== null && rate < 80
                      ? "Inclua uma revisão dos assuntos com mais erros e pratique de 10 a 15 questões."
                      : "Continue praticando e faça uma revisão periódica para consolidar o conteúdo.";
                return (
                  <article key={subject.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-blue-950">{subject.name}</h3>
                        <p className="mt-1 text-sm font-semibold text-blue-800">{title}</p>
                      </div>
                      <span className="text-sm font-bold text-slate-600">{rate === null ? "Sem avaliação" : rate + "% de aproveitamento"}</span>
                    </div>
                    <p className="mt-3 text-sm leading-6 text-slate-600">{suggestion}</p>
                    {activePlans?.length ? (
                      <div className="mt-4 flex flex-wrap gap-2">
                        {activePlans.map((plan) => (
                          <Link key={plan.id} href={"/aluno/plano-de-estudos/" + plan.id + "?reforco=1&subject_id=" + encodeURIComponent(subject.id) + "&activity_type=questions&question_count=10&notes=" + encodeURIComponent(suggestion) + "#nova-sessao"} className="inline-flex rounded-lg border border-blue-950 px-4 py-2 text-sm font-semibold text-blue-950 hover:bg-blue-50">
                            Reforçar em: {plan.title}
                          </Link>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-slate-500">Você não tem planos ativos. <Link href="/aluno#planos" className="font-semibold text-blue-800 underline">Acesse seus planos</Link> para criar ou ativar um.</p>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">Assim que houver respostas vinculadas a disciplinas, mostraremos sugestões de estudo aqui.</p>
          )}
        </section>

        <section aria-label="Tempo de estudo" className="mt-10">
          <h2 className="text-xl font-bold text-blue-950">Tempo de estudo</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <MetricCard label="Horas estudadas" value={hasSessions ? `${formatHours(studyMinutes)} h` : "—"} detail="Soma das atividades concluídas com duração registrada" />
            <MetricCard label="Atividades concluídas" value={hasSessions ? completedSessions.toLocaleString("pt-BR") : "—"} detail="Atividades marcadas como concluídas" />
          </div>
        </section>

        <section aria-label="Evolução dos estudos" className="mt-10">
          <h2 className="text-xl font-bold text-blue-950">Evolução dos estudos</h2>
          <p className="mt-2 text-sm text-slate-600">Compare seu ritmo de resolução de questões e o tempo dedicado aos estudos. As datas seguem o horário de Manaus.</p>
          {attemptsError || sessionsError ? (
            <p role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Não foi possível montar os gráficos porque parte do histórico não foi carregada.</p>
          ) : (
            <EvolutionCharts weeklyQuestions={weeklyQuestions} weeklyHours={weeklyHours} monthlyQuestions={monthlyQuestions} monthlyHours={monthlyHours} />
          )}
        </section>

        {!attempts && hasAttempts && !sessionsError && <p className="mt-8 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">Você ainda não respondeu a questões. Comece a praticar para acompanhar sua evolução aqui.</p>}
        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/aluno/questoes" className="rounded-lg bg-blue-950 px-5 py-3 font-semibold text-white hover:bg-blue-900">Resolver questões</Link>
          <Link href="/aluno/historico" className="rounded-lg border border-blue-950 px-5 py-3 font-semibold text-blue-950 hover:bg-blue-50">Ver histórico</Link>
        </div>
      </section>
    </main>
  );
}
