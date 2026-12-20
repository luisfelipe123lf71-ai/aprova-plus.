import { Suspense } from "react";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function dateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Manaus", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
function minutes(value: number) {
  const hours = Math.floor(value / 60);
  const rest = value % 60;
  return hours && rest ? `${hours}h ${rest}min` : hours ? `${hours}h` : `${rest}min`;
}
function shiftDate(value: string, amount: number) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + amount)).toISOString().slice(0, 10);
}
function weekStart(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return shiftDate(value, -((weekday + 6) % 7));
}
function formatDate(value: string | null) {
  if (!value) return "Sem data definida";
  return new Date(value).toLocaleString("pt-BR", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Manaus" });
}

export default function StudentPlanPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<main className="p-8">Carregando seu plano...</main>}><StudentPlanContent params={params} /></Suspense>;
}

async function StudentPlanContent({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  if (!uuidPattern.test(id)) notFound();
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (authError || !userId) redirect("/login");
  if (auth.claims.app_metadata?.role === "admin") redirect("/admin");

  const [{ data: plan, error: planError }, { data: sessions, error: sessionsError }] = await Promise.all([
    supabase.from("study_plans").select("id, title, exam_id, start_date, target_date, weekly_goal_minutes, is_active, exam:exams(title)").eq("id", id).eq("user_id", userId).maybeSingle(),
    supabase.from("study_sessions").select("id, planned_for, started_at, completed_at, duration_minutes, status, activity_type, subject:subjects(name), topic:topics(name)").eq("study_plan_id", id).eq("user_id", userId).order("planned_for", { ascending: true }).limit(500),
  ]);
  if (planError || !plan) notFound();
  const rows = sessions ?? [];
  const completed = rows.filter((item) => item.completed_at || item.status === "completed");
  const pending = rows.filter((item) => !item.completed_at && item.status !== "completed" && item.status !== "cancelled");
  const studiedMinutes = completed.reduce((sum, item) => sum + (typeof item.duration_minutes === "number" && Number.isFinite(item.duration_minutes) ? item.duration_minutes : 0), 0);
  const today = dateKey();
  const currentWeekStart = new Date(`${weekStart(today)}T00:00:00-04:00`).getTime();
  const nextWeekStart = new Date(`${shiftDate(weekStart(today), 7)}T00:00:00-04:00`).getTime();
  const weeklyStudiedMinutes = completed.reduce((sum, item) => {
    const completedAt = item.completed_at ? new Date(item.completed_at).getTime() : 0;
    return completedAt >= currentWeekStart && completedAt < nextWeekStart && typeof item.duration_minutes === "number" && Number.isFinite(item.duration_minutes)
      ? sum + item.duration_minutes
      : sum;
  }, 0);
  const todayItems = rows.filter((item) => item.planned_for && dateKey(new Date(item.planned_for)) === today && item.status !== "cancelled");
  const next = pending.find((item) => item.planned_for && new Date(item.planned_for).getTime() >= Date.now()) ?? pending[0] ?? null;
  const exam = Array.isArray(plan.exam) ? plan.exam[0] : plan.exam;
  const goal = typeof plan.weekly_goal_minutes === "number" && plan.weekly_goal_minutes > 0 ? plan.weekly_goal_minutes : null;
  const percent = goal ? Math.min(100, Math.round((weeklyStudiedMinutes / goal) * 100)) : null;
  const activityLabel: Record<string, string> = { general: "Estudo geral", reading: "Leitura", questions: "Questões", mock_exam: "Simulado", past_exam: "Prova anterior", mixed: "Atividade mista" };

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <Link href="/aluno" className="text-2xl font-extrabold text-blue-950">Aprova<span className="text-amber-500">+</span></Link>
          <div className="flex flex-wrap gap-3 text-sm font-semibold"><Link href="/aluno/agenda" className="text-blue-800 underline">Agenda de estudos</Link><Link href="/aluno#planos" className="text-slate-600 underline">Meus planos</Link></div>
        </div>
      </header>
      <div className="mx-auto max-w-6xl space-y-7 px-4 py-7 sm:px-6 sm:py-9">
        <section className="rounded-3xl bg-gradient-to-br from-blue-950 via-blue-900 to-slate-800 p-6 text-white shadow-sm sm:p-9">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-300">Seu ambiente de estudo</p>
          <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl">{plan.title || "Meu plano de estudos"}</h1>
          <p className="mt-2 text-blue-100">{exam?.title ?? "Plano sem concurso associado"}</p>
          <p className="mt-1 text-sm text-blue-200">{plan.is_active ? "Plano ativo" : "Plano inativo"}{plan.target_date ? ` · Data-alvo: ${new Date(`${plan.target_date}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "America/Manaus" })}` : ""}</p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link href={next ? `/aluno/plano-de-estudos/${id}#sessao-${next.id}` : `/aluno/plano-de-estudos/${id}#nova-sessao`} className="inline-flex min-h-12 items-center justify-center rounded-xl bg-amber-400 px-5 py-3 font-bold text-blue-950 hover:bg-amber-300">{next ? "Começar a estudar" : "Organizar primeira atividade"} <span className="ml-2" aria-hidden="true">→</span></Link>
            <Link href={`/aluno/plano-de-estudos/${id}`} className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/40 px-5 py-3 font-semibold text-white hover:bg-white/10">Gerenciar plano</Link>
            <Link href={`/aluno/agenda?plan=${id}`} className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/40 px-5 py-3 font-semibold text-white hover:bg-white/10">Ver agenda deste plano</Link>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Resumo do plano">
          <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Atividades concluídas</p><p className="mt-2 text-3xl font-extrabold text-blue-950">{completed.length}</p></article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Atividades pendentes</p><p className="mt-2 text-3xl font-extrabold text-blue-950">{pending.length}</p></article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Tempo registrado</p><p className="mt-2 text-3xl font-extrabold text-blue-950">{minutes(studiedMinutes)}</p></article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Atividades de hoje</p><p className="mt-2 text-3xl font-extrabold text-blue-950">{todayItems.length}</p></article>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-xl font-extrabold text-blue-950">Meta semanal</h2><p className="mt-1 text-sm text-slate-500">Tempo registrado nas atividades concluídas nesta semana.</p></div>{goal ? <span className="text-sm font-bold text-blue-800">{percent}%</span> : null}</div>
          {goal ? <><div className="mt-4 flex items-end justify-between gap-3"><strong className="text-2xl text-blue-950">{minutes(weeklyStudiedMinutes)}</strong><span className="text-sm text-slate-500">Meta: {minutes(goal)}</span></div><div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? 0} aria-label="Progresso em relação à meta semanal"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${percent}%` }} /></div><p className="mt-2 text-sm text-slate-600">{minutes(Math.max(0, goal - weeklyStudiedMinutes))} para alcançar a meta desta semana.</p></> : <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Este plano ainda não tem uma meta semanal definida. Você pode configurá-la em Gerenciar plano.</p>}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-xl font-extrabold text-blue-950">Próximas atividades</h2><p className="mt-1 text-sm text-slate-500">Abra uma atividade para acessar materiais, questões e edição.</p></div><Link href={`/aluno/agenda?plan=${id}`} className="text-sm font-bold text-blue-800 underline">Abrir agenda completa</Link></div>
          {sessionsError ? <p role="alert" className="mt-4 text-sm text-red-700">Não foi possível carregar as atividades deste plano.</p> : pending.length ? <ul className="mt-4 divide-y divide-slate-100">{pending.slice(0, 8).map((item) => { const subject = Array.isArray(item.subject) ? item.subject[0] : item.subject; const topic = Array.isArray(item.topic) ? item.topic[0] : item.topic; return <li key={item.id} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-bold text-blue-950">{subject?.name ?? "Estudo livre"}{topic?.name ? ` · ${topic.name}` : ""}</p><p className="mt-1 text-sm text-slate-500">{formatDate(item.planned_for)} · {activityLabel[item.activity_type ?? "general"] ?? "Estudo geral"}</p></div><Link href={`/aluno/plano-de-estudos/${id}#sessao-${item.id}`} className="text-sm font-bold text-blue-800 underline">Abrir atividade</Link></li>; })}</ul> : <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Não há atividades pendentes neste plano. Use o gerenciamento para adicionar uma sessão.</p>}
        </section>
        {sessionsError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">Falha ao consultar as sessões do plano.</p>}
      </div>
    </main>
  );
}
