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
  const now = new Date().toISOString();
  const [plansResult, completedResult, activitiesResult] = await Promise.all([
    supabase.from("study_plans").select("*, exam:exams(id, title, status, registration_ends_at, exam_date)").eq("user_id", userId),
    getCompletedMinutes(supabase, userId),
    supabase.from("study_sessions").select("id, planned_for, subject_id, study_plan_id, activity_type, status, subject:subjects(name), plan:study_plans(title)")
      .eq("user_id", userId).is("completed_at", null).gt("planned_for", now)
      .or("status.is.null,status.neq.cancelled")
      .order("planned_for", { ascending: true }).limit(5),
  ]);

  const plans = plansResult.data ?? [];
  const activities = activitiesResult.data ?? [];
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
            <a href="#atividades" className="hover:text-blue-900">Agenda</a>
            <Link href="/aluno/desempenho" className="hover:text-blue-900">Desempenho</Link>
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
              <p className="mt-1 text-sm text-slate-600">Acesse e gerencie os cronogramas da sua preparação.</p>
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
                    <Link href={planId ? `/aluno/plano-de-estudos/${planId}` : "/aluno#planos"} className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-blue-950 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-blue-900 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-2">Gerenciar plano <span aria-hidden="true" className="ml-2">→</span></Link>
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
            <Link href="/concursos" className="flex min-h-12 items-center justify-between rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold text-blue-950 transition hover:bg-slate-50">Catálogo de concursos <span aria-hidden="true">→</span></Link>
            <Link href="#planos" className="flex min-h-12 items-center justify-between rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold text-blue-950 transition hover:bg-slate-50">Meus planos de estudo <span aria-hidden="true">→</span></Link>
          </nav>
        </section>
      </div>
    </main>
  );
}
