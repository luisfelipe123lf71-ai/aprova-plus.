import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import LogoutButton from "@/components/logout-button";
import { createClient } from "@/lib/supabase/server";

type JoinedRecord = Record<string, unknown>;
type CompletedSessionPage = {
  data: Array<{ id: string; duration_minutes: number | null }> | null;
  error: { message: string } | null;
};

function getJoinedRecord(value: unknown): JoinedRecord | null {
  const record = Array.isArray(value) ? value[0] : value;
  return typeof record === "object" && record !== null ? (record as JoinedRecord) : null;
}
function getStringField(record: JoinedRecord | null, field: string): string | null {
  const value = record?.[field];
  return typeof value === "string" && value.length > 0 ? value : null;
}
function formatDate(value: unknown, withTime = false): string {
  if (typeof value !== "string") return "Data não disponível";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(value);
  if (Number.isNaN(date.getTime())) return "Data não disponível";
  return date.toLocaleString("pt-BR", {
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" as const } : {}),
    timeZone: "America/Manaus",
  });
}
function getManausDateKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Manaus", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
function shiftDateKey(value: string, days: number): string {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}
function getWeekStartKey(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  return shiftDateKey(value, -daysSinceMonday);
}
function manausStartOfDay(value: string): string {
  return new Date(`${value}T00:00:00-04:00`).toISOString();
}
function formatMinutes(value: number): string {
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  if (hours && minutes) return `${hours}h ${minutes}min`;
  if (hours) return `${hours}h`;
  return `${minutes}min`;
}
async function getCompletedMinutes(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
): Promise<{ totalMinutes: number | null; error: boolean }> {
  const pageSize = 500;
  let lastId: string | null = null;
  let totalMinutes = 0;
  while (true) {
    const pageQuery = supabase.from("study_sessions").select("id, duration_minutes")
      .eq("user_id", userId).not("completed_at", "is", null);
    const result: CompletedSessionPage = lastId
      ? await pageQuery.gt("id", lastId).order("id", { ascending: true }).limit(pageSize)
      : await pageQuery.order("id", { ascending: true }).limit(pageSize);
    const { data, error } = result;
    if (error) return { totalMinutes: null, error: true };
    if (!data?.length) break;
    for (const session of data) {
      if (typeof session.duration_minutes === "number" && Number.isFinite(session.duration_minutes) && session.duration_minutes >= 0) {
        totalMinutes += session.duration_minutes;
      }
    }
    lastId = data[data.length - 1].id;
    if (data.length < pageSize) break;
  }
  return { totalMinutes, error: false };
}

export default function AlunoPage() {
  return <Suspense fallback={<p className="p-8">Carregando painel...</p>}><AlunoContent /></Suspense>;
}

async function AlunoContent() {
  await connection();
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  if (authError || !authData?.claims?.sub) redirect("/login");
  if (authData.claims.app_metadata?.role === "admin") redirect("/admin");

  const userId = authData.claims.sub;
  const nowDate = new Date();
  const now = nowDate.toISOString();
  const todayKey = getManausDateKey(nowDate);
  const tomorrowKey = shiftDateKey(todayKey, 1);
  const weekStartKey = getWeekStartKey(todayKey);
  const nextWeekKey = shiftDateKey(weekStartKey, 7);
  const todayStart = manausStartOfDay(todayKey);
  const tomorrowStart = manausStartOfDay(tomorrowKey);
  const weekStart = manausStartOfDay(weekStartKey);
  const nextWeekStart = manausStartOfDay(nextWeekKey);
  const activityFields = "id, planned_for, subject_id, study_plan_id, activity_type, status, completed_at, subject:subjects(name), plan:study_plans(title)";
  const [plansResult, completedResult, activitiesResult, weeklySessionsResult, todayActivitiesResult, overdueActivitiesResult] = await Promise.all([
    supabase.from("study_plans").select("*, exam:exams(id, title, status, registration_ends_at, exam_date)").eq("user_id", userId),
    getCompletedMinutes(supabase, userId),
    supabase.from("study_sessions").select(activityFields)
      .eq("user_id", userId).is("completed_at", null).gt("planned_for", now)
      .or("status.is.null,status.neq.cancelled")
      .order("planned_for", { ascending: true }).limit(5),
    supabase.from("study_sessions").select("study_plan_id, duration_minutes")
      .eq("user_id", userId).not("completed_at", "is", null)
      .gte("completed_at", weekStart).lt("completed_at", nextWeekStart).limit(2000),
    supabase.from("study_sessions").select(activityFields)
      .eq("user_id", userId).gte("planned_for", todayStart).lt("planned_for", tomorrowStart)
      .or("status.is.null,status.neq.cancelled")
      .order("planned_for", { ascending: true }).limit(100),
    supabase.from("study_sessions").select(activityFields)
      .eq("user_id", userId).lt("planned_for", todayStart).is("completed_at", null)
      .or("status.is.null,status.eq.pending,status.eq.in_progress")
      .order("planned_for", { ascending: true }).limit(50),
  ]);

  const plans = plansResult.data ?? [];
  const activities = activitiesResult.data ?? [];
  const todayActivities = todayActivitiesResult.data ?? [];
  const overdueActivities = overdueActivitiesResult.data ?? [];
  const weeklyMinutesByPlan = new Map<string, number>();
  for (const session of weeklySessionsResult.data ?? []) {
    if (!session.study_plan_id || typeof session.duration_minutes !== "number" || !Number.isFinite(session.duration_minutes) || session.duration_minutes < 0) continue;
    weeklyMinutesByPlan.set(session.study_plan_id, (weeklyMinutesByPlan.get(session.study_plan_id) ?? 0) + session.duration_minutes);
  }
  const plansWithWeeklyGoals = plans.filter((plan) => plan.is_active && typeof plan.weekly_goal_minutes === "number" && plan.weekly_goal_minutes > 0);
  const todayGroups = [
    { key: "pending", label: "Pendentes", items: todayActivities.filter((activity) => !activity.completed_at && activity.status !== "completed" && activity.status !== "in_progress") },
    { key: "in_progress", label: "Em andamento", items: todayActivities.filter((activity) => !activity.completed_at && activity.status === "in_progress") },
    { key: "completed", label: "Concluídas", items: todayActivities.filter((activity) => Boolean(activity.completed_at) || activity.status === "completed") },
  ];
  const examsById = new Map<string, JoinedRecord>();
  for (const plan of plans) {
    const exam = getJoinedRecord(plan.exam);
    const examId = getStringField(exam, "id");
    if (exam && examId) examsById.set(examId, exam);
  }
  const hoursStudied = completedResult.totalMinutes === null ? null :
    (completedResult.totalMinutes / 60).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <Link href="/" className="text-2xl font-extrabold tracking-tight text-blue-950">Aprova<span className="text-amber-500">+</span></Link>
          <nav aria-label="Navegação principal" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-semibold text-slate-600">
            <a href="#inicio" className="hover:text-blue-900">Início</a>
            <a href="#planos" className="hover:text-blue-900">Meus planos</a>
            <Link href="/aluno/agenda" className="hover:text-blue-900">Agenda</Link>
            <Link href="/aluno/desempenho" className="hover:text-blue-900">Desempenho</Link>
            <Link href="/aluno/provas-anteriores" className="hover:text-blue-900">Provas anteriores</Link>
            <Link href="/concursos" className="hover:text-blue-900">Concursos</Link>
          </nav>
          <LogoutButton />
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-10 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <section id="inicio" className="overflow-hidden rounded-3xl bg-gradient-to-br from-blue-950 via-blue-900 to-slate-800 px-5 py-7 text-white shadow-sm sm:px-8 sm:py-9">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-300">Área do aluno</p>
              <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Seu painel de estudos</h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-blue-100 sm:text-base">Acompanhe sua preparação, consulte seus planos e mantenha o foco no próximo passo rumo à aprovação.</p>
            </div>
            <Link href="/concursos" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-amber-400 px-5 py-3 text-sm font-bold text-blue-950 shadow-sm transition hover:bg-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-200 focus:ring-offset-2 focus:ring-offset-blue-900">
              Explorar concursos <span aria-hidden="true" className="ml-2">→</span>
            </Link>
          </div>
        </section>

        <section aria-label="Resumo da preparação">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600">Visão geral</p>
              <h2 className="mt-1 text-xl font-extrabold text-blue-950 sm:text-2xl">Sua preparação</h2>
            </div>
            <Link href="/aluno/desempenho" className="text-sm font-bold text-blue-800 underline-offset-4 hover:underline">Ver desempenho completo</Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-slate-500">Horas estudadas</p>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-lg text-blue-900" aria-hidden="true">◷</span>
              </div>
              <p className="mt-3 text-3xl font-extrabold tracking-tight text-blue-950">{hoursStudied === null ? "—" : `${hoursStudied} h`}</p>
              <p className="mt-1 text-xs text-slate-500">Tempo registrado em atividades concluídas</p>
              {completedResult.error && <p role="alert" className="mt-2 text-sm text-red-700">Não foi possível carregar o total de horas.</p>}
            </article>
            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-slate-500">Concursos dos planos</p>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-lg text-amber-700" aria-hidden="true">◎</span>
              </div>
              <p className="mt-3 text-3xl font-extrabold tracking-tight text-blue-950">{plansResult.error ? "—" : examsById.size}</p>
              <p className="mt-1 text-xs text-slate-500">Concursos associados aos seus planos</p>
              {plansResult.error && <p role="alert" className="mt-2 text-sm text-red-700">Não foi possível carregar seus concursos.</p>}
            </article>
            <Link href="/aluno/desempenho" className="group rounded-2xl border border-blue-200 bg-blue-50 p-5 shadow-sm transition hover:border-blue-300 hover:bg-blue-100 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-blue-800">Acompanhe sua evolução</p>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-lg text-blue-900" aria-hidden="true">↗</span>
              </div>
              <p className="mt-3 text-xl font-extrabold text-blue-950">Meu desempenho</p>
              <p className="mt-1 text-sm text-blue-800">Confira seus resultados e identifique onde avançar.</p>
            </Link>
          </div>
        </section>

        <section id="rotina" className="space-y-6 scroll-mt-24">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600">Planejamento e consistência</p>
            <h2 className="mt-1 text-xl font-extrabold text-blue-950 sm:text-2xl">Metas da semana</h2>
            <p className="mt-1 text-sm text-slate-600">Acompanhe o tempo registrado nas atividades concluídas entre segunda-feira e domingo.</p>
          </div>
          {weeklySessionsResult.error ? (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Não foi possível calcular suas metas semanais.</p>
          ) : plansWithWeeklyGoals.length ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {plansWithWeeklyGoals.map((plan) => {
                const goal = plan.weekly_goal_minutes as number;
                const realized = weeklyMinutesByPlan.get(plan.id) ?? 0;
                const percentage = Math.min(100, Math.round((realized / goal) * 100));
                return (
                  <article key={plan.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <p className="break-words font-bold text-blue-950">{plan.title || "Plano de estudos"}</p>
                    <div className="mt-4 flex items-end justify-between gap-2">
                      <p className="text-2xl font-extrabold text-blue-950">{formatMinutes(realized)}</p>
                      <p className="text-sm font-semibold text-slate-600">de {formatMinutes(goal)}</p>
                    </div>
                    <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={`Progresso semanal de ${plan.title}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage}>
                      <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${percentage}%` }} />
                    </div>
                    <div className="mt-2 flex justify-between gap-2 text-xs text-slate-600">
                      <span>{percentage}% concluído</span>
                      <span>{formatMinutes(Math.max(0, goal - realized))} restantes</span>
                    </div>
                    <Link href={`/aluno/plano-de-estudos/${plan.id}/estudar`} className="mt-4 inline-flex min-h-10 items-center text-sm font-bold text-blue-800 underline">Acessar plano</Link>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-sm text-slate-600">Defina uma meta semanal em um plano ativo para acompanhar seu progresso aqui.</p>
          )}
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="rotina-hoje">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h3 id="rotina-hoje" className="text-lg font-extrabold text-blue-950">Rotina de hoje</h3>
                  <p className="text-xs text-slate-500">{formatDate(todayKey)}</p>
                </div>
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">{todayActivities.length} atividade(s)</span>
              </div>
              {todayActivitiesResult.error ? <p role="alert" className="text-sm text-red-700">Não foi possível carregar sua rotina de hoje.</p> : todayActivities.length ? (
                <div className="space-y-4">
                  {todayGroups.map((group) => group.items.length > 0 && (
                    <div key={group.key}>
                      <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{group.label} ({group.items.length})</h4>
                      <ul className="space-y-3">
                        {group.items.map((activity) => {
                          const subject = getJoinedRecord(activity.subject);
                          return (
                            <li key={activity.id} className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 last:border-0 last:pb-0">
                              <div className="min-w-0">
                                <p className="break-words text-sm font-bold text-blue-950">{getStringField(subject, "name") ?? "Estudo livre"}</p>
                                <p className="mt-1 text-xs text-slate-500">{formatDate(activity.planned_for, true)} · {getStringField(getJoinedRecord(activity.plan), "title") ?? "Sem plano associado"}</p>
                              </div>
                              {activity.study_plan_id ? <Link href={`/aluno/plano-de-estudos/${activity.study_plan_id}#sessao-${activity.id}`} className="shrink-0 text-sm font-bold text-blue-800 underline">Abrir</Link> : <span className="shrink-0 text-xs text-slate-400">Sem plano</span>}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              ) : <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Nenhuma atividade programada para hoje.</p>}
            </section>
            <section className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5 shadow-sm" aria-labelledby="rotina-atrasadas">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h3 id="rotina-atrasadas" className="text-lg font-extrabold text-blue-950">Atividades atrasadas</h3>
                  <p className="text-xs text-slate-500">Pendências anteriores a hoje</p>
                </div>
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">{overdueActivities.length}</span>
              </div>
              {overdueActivitiesResult.error ? <p role="alert" className="text-sm text-red-700">Não foi possível carregar as atividades atrasadas.</p> : overdueActivities.length ? (
                <ul className="space-y-3">
                  {overdueActivities.map((activity) => {
                    const subject = getJoinedRecord(activity.subject);
                    return (
                      <li key={activity.id} className="flex items-start justify-between gap-3 border-b border-amber-100 pb-3 last:border-0 last:pb-0">
                        <div className="min-w-0">
                          <p className="break-words text-sm font-bold text-blue-950">{getStringField(subject, "name") ?? "Estudo livre"}</p>
                          <p className="mt-1 text-xs text-slate-600">{formatDate(activity.planned_for, true)} · {getStringField(getJoinedRecord(activity.plan), "title") ?? "Sem plano associado"}</p>
                        </div>
                        {activity.study_plan_id ? <Link href={`/aluno/plano-de-estudos/${activity.study_plan_id}#sessao-${activity.id}`} className="shrink-0 text-sm font-bold text-blue-800 underline">Editar</Link> : <span className="shrink-0 text-xs text-slate-400">Sem plano</span>}
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="rounded-xl bg-white p-4 text-sm text-slate-600">Você não tem atividades atrasadas. Ótimo trabalho!</p>}
            </section>
          </div>
        </section>

        <section id="atividades" className="scroll-mt-24">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600">Organize seu tempo</p>
              <h2 className="mt-1 text-xl font-extrabold text-blue-950 sm:text-2xl">Próximas atividades</h2>
              <p className="mt-1 text-sm text-slate-600">Veja o que está programado nos seus estudos.</p>
            </div>
            <Link href="#planos" className="text-sm font-bold text-blue-800 underline-offset-4 hover:underline">Acessar meus planos</Link>
          </div>
          {activitiesResult.error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">Não foi possível carregar suas próximas atividades.</p> :
          activities.length > 0 ? (
            <div className="grid gap-3 lg:grid-cols-2">
              {activities.map((activity, index) => {
                const subject = getJoinedRecord(activity.subject);
                const subjectTitle = getStringField(subject, "name") ?? getStringField(subject, "title");
                const cardClassName = "flex min-w-0 flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-5";
                const cardContent = (
                  <>
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700" aria-hidden="true">▣</span>
                      <div className="min-w-0">
                        <p className="break-words font-bold text-blue-950">{subjectTitle ?? "Atividade de estudo"}</p>
                        <p className="mt-1 text-xs text-slate-500">{getStringField(getJoinedRecord(activity.plan), "title") ?? "Atividade sem plano associado"} · {({ general: "Estudo geral", reading: "Leitura", questions: "Questões", mock_exam: "Simulado", past_exam: "Prova anterior", mixed: "Atividade mista" } as Record<string, string>)[String(activity.activity_type ?? "general")] ?? "Estudo geral"}</p>
                      </div>
                    </div>
                    <p className="shrink-0 text-sm font-semibold text-slate-600 sm:text-right">{formatDate(activity.planned_for, true)}</p>
                  </>
                );
                const activityKey = String(activity.id ?? String(activity.planned_for) + "-" + String(activity.subject_id ?? index));
                return activity.study_plan_id ? (
                  <Link key={activityKey} href={"/aluno/plano-de-estudos/" + activity.study_plan_id + "#sessao-" + activity.id} className={cardClassName + " transition hover:border-blue-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500"} aria-label={`Abrir atividade ${subjectTitle ?? "de estudo"}`}>
                    {cardContent}
                  </Link>
                ) : (
                  <article key={activityKey} className={cardClassName} aria-label="Atividade sem plano associado">
                    {cardContent}
                  </article>
                );
              })}
            </div>
          ) : <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">Você não tem atividades futuras agendadas.</p>}
        </section>

        <section id="planos" className="scroll-mt-24">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600">Sua organização</p>
              <h2 className="mt-1 text-xl font-extrabold text-blue-950 sm:text-2xl">Meus planos de estudo</h2>
              <p className="mt-1 text-sm text-slate-600">Entre na área de estudo de cada concurso e acompanhe sua preparação.</p>
            </div>
          </div>
          {plansResult.error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">Não foi possível carregar seus planos de estudo.</p> :
          plans.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {plans.map((plan, index) => {
                const planRecord = getJoinedRecord(plan);
                const exam = getJoinedRecord(plan.exam);
                const title = getStringField(planRecord, "title");
                const examTitle = getStringField(exam, "title");
                const planId = getStringField(planRecord, "id");
                const examId = getStringField(planRecord, "exam_id");
                return (
                  <article key={planId ?? `${examId ?? "plano"}-${index}`} className="flex h-full min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-200 hover:shadow-md sm:p-6">
                    <div className="flex items-start justify-between gap-3">
                      <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">Plano de estudo</span>
                      {getStringField(exam, "status") && <span className="text-right text-xs font-semibold text-slate-500">{getStringField(exam, "status")}</span>}
                    </div>
                    <h3 className="mt-4 break-words text-lg font-extrabold text-blue-950">{title ?? `Plano de estudo ${index + 1}`}</h3>
                    <p className="mt-2 min-h-10 break-words text-sm text-slate-600">{examTitle ? `Concurso: ${examTitle}` : "Sem concurso associado"}</p>
                    <Link href={planId ? `/aluno/plano-de-estudos/${planId}/estudar` : "/aluno#planos"} className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-blue-950 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-blue-900 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-2">Acessar plano <span aria-hidden="true" className="ml-2">→</span></Link>
                  </article>
                );
              })}
            </div>
          ) : <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">Você ainda não tem planos de estudo.</p>}
        </section>

        <section id="concursos-acompanhados" className="scroll-mt-24">
          <div className="mb-4">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600">Seus objetivos</p>
            <h2 className="mt-1 text-xl font-extrabold text-blue-950 sm:text-2xl">Concursos dos seus planos</h2>
          </div>
          {plansResult.error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">Não foi possível carregar os concursos associados aos planos.</p> :
          examsById.size > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {[...examsById.entries()].map(([id, exam]) => (
                <article key={id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                  <h3 className="break-words text-lg font-bold text-blue-950">{getStringField(exam, "title") ?? "Concurso"}</h3>
                  {getStringField(exam, "status") && <p className="mt-2 inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">{getStringField(exam, "status")}</p>}
                  {getStringField(exam, "registration_ends_at") && <p className="mt-3 text-sm text-slate-600">Inscrições até: {formatDate(getStringField(exam, "registration_ends_at"))}</p>}
                  {getStringField(exam, "exam_date") && <p className="mt-1 text-sm text-slate-600">Prova: {formatDate(getStringField(exam, "exam_date"))}</p>}
                </article>
              ))}
            </div>
          ) : <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">Seus planos ainda não estão associados a concursos.</p>}
        </section>

        <section aria-label="Acesso rápido" className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="mb-4">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600">Continue sua preparação</p>
            <h2 className="mt-1 text-xl font-extrabold text-blue-950 sm:text-2xl">Acesso rápido</h2>
          </div>
          <nav aria-label="Atalhos do painel" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Link href="/aluno/questoes" className="flex min-h-12 items-center justify-between rounded-xl bg-blue-950 px-4 py-3 text-sm font-bold text-white transition hover:bg-blue-900">Resolver questões <span aria-hidden="true">→</span></Link>
            <Link href="/aluno/simulados" className="flex min-h-12 items-center justify-between rounded-xl bg-amber-400 px-4 py-3 text-sm font-bold text-blue-950 transition hover:bg-amber-300">Simulados <span aria-hidden="true">→</span></Link>
            <Link href="/aluno/desempenho" className="flex min-h-12 items-center justify-between rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold text-blue-950 transition hover:bg-slate-50">Meu desempenho <span aria-hidden="true">→</span></Link>
            <Link href="/aluno/materiais" className="flex min-h-12 items-center justify-between rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold text-blue-950 transition hover:bg-slate-50">Materiais de estudo <span aria-hidden="true">→</span></Link>
            <Link href="/aluno/provas-anteriores" className="flex min-h-12 items-center justify-between rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold text-blue-950 transition hover:bg-slate-50">Provas anteriores <span aria-hidden="true">→</span></Link>
            <Link href="/concursos" className="flex min-h-12 items-center justify-between rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold text-blue-950 transition hover:bg-slate-50">Catálogo de concursos <span aria-hidden="true">→</span></Link>
            <Link href="#planos" className="flex min-h-12 items-center justify-between rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold text-blue-950 transition hover:bg-slate-50">Meus planos de estudo <span aria-hidden="true">→</span></Link>
          </nav>
        </section>
      </div>
    </main>
  );
}
