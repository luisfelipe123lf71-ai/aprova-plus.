import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

type Search = { date?: string; view?: string; plan?: string; status?: string };
function shiftDate(value: string, amount: number) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + amount)).toISOString().slice(0, 10);
}
function dateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
function monday(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return shiftDate(value, -((weekday + 6) % 7));
}
function startManaus(value: string) { return new Date(`${value}T00:00:00-04:00`).toISOString(); }
function labelDate(value: string, options: Intl.DateTimeFormatOptions = { weekday: "long", day: "2-digit", month: "long" }) {
  return new Date(`${value}T12:00:00-04:00`).toLocaleDateString("pt-BR", { ...options, timeZone: "America/Manaus" });
}
function relation<T>(value: T | T[] | null): T | null { return Array.isArray(value) ? value[0] ?? null : value; }

export default function StudyAgendaPage({ searchParams }: { searchParams: Promise<Search> }) {
  return <Suspense fallback={<main className="p-8">Carregando agenda...</main>}><StudyAgendaContent searchParams={searchParams} /></Suspense>;
}

async function StudyAgendaContent({ searchParams }: { searchParams: Promise<Search> }) {
  await connection();
  const query = await searchParams;
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (authError || !userId) redirect("/login");
  if (auth.claims.app_metadata?.role === "admin") redirect("/admin");

  const selectedDate = query.date && /^\d{4}-\d{2}-\d{2}$/.test(query.date) ? query.date : dateKey();
  const view = query.view === "day" ? "day" : "week";
  const selectedPlan = query.plan ?? "";
  const selectedStatus = ["pending", "in_progress", "completed", "cancelled"].includes(query.status ?? "") ? query.status! : "all";
  const weekStart = monday(selectedDate);
  const rangeStart = view === "day" ? selectedDate : weekStart;
  const rangeEnd = shiftDate(rangeStart, view === "day" ? 1 : 7);
  const [{ data: plans, error: plansError }, { data: sessions, error: sessionsError }] = await Promise.all([
    supabase.from("study_plans").select("id, title").eq("user_id", userId).order("title"),
    (selectedPlan
      ? supabase.from("study_sessions").select("id, study_plan_id, planned_for, started_at, completed_at, status, activity_type, subject:subjects(name), topic:topics(name), plan:study_plans(title)").eq("user_id", userId).eq("study_plan_id", selectedPlan)
      : supabase.from("study_sessions").select("id, study_plan_id, planned_for, started_at, completed_at, status, activity_type, subject:subjects(name), topic:topics(name), plan:study_plans(title)").eq("user_id", userId))
      .gte("planned_for", startManaus(rangeStart)).lt("planned_for", startManaus(rangeEnd))
      .order("planned_for", { ascending: true }).limit(500),
  ]);

  const activities = (sessions ?? []).filter((item) => {
    const status = item.status ?? (item.completed_at ? "completed" : item.started_at ? "in_progress" : "pending");
    return selectedStatus === "all" || status === selectedStatus;
  });
  const byDay = new Map<string, typeof activities>();
  for (let offset = 0; offset < (view === "day" ? 1 : 7); offset++) byDay.set(shiftDate(rangeStart, offset), []);
  for (const item of activities) {
    if (!item.planned_for) continue;
    const key = dateKey(new Date(item.planned_for));
    const bucket = byDay.get(key);
    if (bucket) bucket.push(item);
  }
  const previousDate = shiftDate(selectedDate, view === "day" ? -1 : -7);
  const nextDate = shiftDate(selectedDate, view === "day" ? 1 : 7);
  const activityLabel: Record<string, string> = { general: "Estudo geral", reading: "Leitura", questions: "Questões", mock_exam: "Simulado", past_exam: "Prova anterior", mixed: "Atividade mista" };
  const statusLabel: Record<string, string> = { pending: "Pendente", in_progress: "Em andamento", completed: "Concluída", cancelled: "Cancelada" };
  const href = (date: string, nextView = view) => `/aluno/agenda?date=${date}&view=${nextView}${selectedPlan ? `&plan=${selectedPlan}` : ""}${selectedStatus !== "all" ? `&status=${selectedStatus}` : ""}`;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6"><Link href="/aluno" className="text-2xl font-extrabold text-blue-950">Aprova<span className="text-amber-500">+</span></Link><Link href="/aluno" className="text-sm font-semibold text-blue-800 underline">Voltar ao painel</Link></div></header>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-7 sm:px-6 sm:py-9">
        <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600">Organize sua preparação</p><h1 className="mt-1 text-3xl font-extrabold text-blue-950">Agenda de estudos</h1><p className="mt-2 text-sm text-slate-600">Consulte e abra suas atividades por dia ou semana. Horários no fuso de Manaus.</p></div><Link href="/aluno#planos" className="inline-flex min-h-11 items-center justify-center rounded-xl bg-blue-950 px-4 py-2 text-sm font-bold text-white">Meus planos</Link></section>

        <form method="get" className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-semibold text-slate-700">Data de referência<input type="date" name="date" value={selectedDate} onChange={undefined} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 font-normal" /></label>
          <label className="text-sm font-semibold text-slate-700">Visualização<select name="view" defaultValue={view} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 font-normal"><option value="week">Semana</option><option value="day">Dia</option></select></label>
          <label className="text-sm font-semibold text-slate-700">Plano<select name="plan" defaultValue={selectedPlan} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 font-normal"><option value="">Todos os planos</option>{(plans ?? []).map((plan) => <option key={plan.id} value={plan.id}>{plan.title}</option>)}</select></label>
          <label className="text-sm font-semibold text-slate-700">Situação<select name="status" defaultValue={selectedStatus} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 font-normal"><option value="all">Todas</option><option value="pending">Pendentes</option><option value="in_progress">Em andamento</option><option value="completed">Concluídas</option><option value="cancelled">Canceladas</option></select></label>
          <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4"><button className="min-h-11 rounded-lg bg-blue-950 px-5 py-2 text-sm font-bold text-white">Aplicar filtros</button><Link href="/aluno/agenda" className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Limpar filtros</Link></div>
        </form>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-semibold text-slate-500">{view === "day" ? "Visão diária" : "Visão semanal"}</p><h2 className="text-xl font-extrabold capitalize text-blue-950">{view === "day" ? labelDate(selectedDate) : `${labelDate(weekStart, { day: "2-digit", month: "short" })} — ${labelDate(shiftDate(weekStart, 6), { day: "2-digit", month: "short", year: "numeric" })}`}</h2></div><div className="flex gap-2"><Link href={href(previousDate)} className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 px-3 text-sm font-semibold">← Anterior</Link><Link href={href(nextDate)} className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 px-3 text-sm font-semibold">Próxima →</Link></div></div>
          {plansError && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">Não foi possível carregar a lista de planos para os filtros.</p>}
          {sessionsError ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar as atividades da agenda.</p> : (
            <div className="space-y-5">
              {[...byDay.entries()].map(([day, items]) => <section key={day} className="rounded-xl border border-slate-200 p-4"><div className="mb-3 flex items-center justify-between gap-2"><h3 className="font-extrabold capitalize text-blue-950">{labelDate(day)}</h3><span className="text-xs font-semibold text-slate-500">{items.length} atividade(s)</span></div>{items.length ? <ul className="space-y-3">{items.map((item) => { const subject = relation(item.subject); const topic = relation(item.topic); const plan = relation(item.plan); const status = item.status ?? (item.completed_at ? "completed" : item.started_at ? "in_progress" : "pending"); return <li key={item.id} className="flex flex-col gap-3 rounded-xl bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="font-bold text-blue-950">{subject?.name ?? "Estudo livre"}{topic?.name ? ` · ${topic.name}` : ""}</p><p className="mt-1 text-sm text-slate-600">{new Date(item.planned_for).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Manaus" })} · {plan?.title ?? "Sem plano"}</p><div className="mt-2 flex flex-wrap gap-2"><span className="rounded-full bg-blue-100 px-2.5 py-1 text-xs font-semibold text-blue-900">{activityLabel[item.activity_type ?? "general"] ?? "Estudo geral"}</span><span className="rounded-full bg-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700">{statusLabel[status] ?? status}</span></div></div><div className="flex shrink-0 gap-3">{item.study_plan_id ? <Link href={`/aluno/plano-de-estudos/${item.study_plan_id}#sessao-${item.id}`} className="inline-flex min-h-10 items-center text-sm font-bold text-blue-800 underline">{status === "completed" ? "Ver atividade" : "Abrir atividade"}</Link> : <span className="text-xs text-slate-500">Atividade sem plano associado</span>}</div></li>; })}</ul> : <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">Nenhuma atividade neste dia com os filtros selecionados.</p>}</section>)}
            </div>
          )}
          <p className="mt-4 text-xs text-slate-500">A agenda apresenta atividades com data e horário programados no período selecionado. Para alterar uma atividade, abra-a e edite seus dados.</p>
        </section>
      </div>
    </main>
  );
}
