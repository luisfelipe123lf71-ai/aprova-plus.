import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { startStudySession } from "../actions";

function currentTimeMs() {
  return Date.now();
}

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
    supabase.from("study_sessions").select("id,planned_for,status,started_at,completed_at,duration_minutes,activity_type,subject:subjects(name),topic:topics(name)").eq("study_plan_id", id).eq("user_id", userId).order("planned_for", { ascending: true, nullsFirst: false }).limit(500),
  ]);
  if (planError || !plan) redirect("/aluno?plano=nao-encontrado#planos");
  const all = sessions ?? [];
  const activeSessions = all.filter((s) => s.status !== "cancelled");
  const completed = activeSessions.filter((s) => Boolean(s.completed_at) || s.status === "completed");
  const pending = activeSessions.filter((s) => !s.completed_at && s.status !== "completed");
  const nextSession = pending.find((s) => s.status === "in_progress") ?? pending[0] ?? null;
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
      {sessionsError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">Não foi possível carregar as atividades deste plano.</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Atividades concluídas</p><p className="mt-2 text-3xl font-extrabold text-blue-950">{completed.length}<span className="text-base font-semibold text-slate-500"> / {activeSessions.length}</span></p></article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Tempo registrado</p><p className="mt-2 text-3xl font-extrabold text-blue-950">{minutesLabel(completedMinutes)}</p></article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Meta semanal</p><p className="mt-2 text-3xl font-extrabold text-blue-950">{goal ? minutesLabel(goal) : "Não definida"}</p></article>
        <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Pendentes</p><p className="mt-2 text-3xl font-extrabold text-blue-950">{pending.length}</p></article>
      </div>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-extrabold text-blue-950">Próximas atividades</h2><p className="mt-1 text-sm text-slate-500">Acompanhe o que precisa estudar neste plano.</p></div><Link href={`/aluno/plano-de-estudos/${id}`} className="text-sm font-bold text-blue-800 underline">Gerenciar plano</Link></div>
        {upcomingSessions.length ? <ul className="mt-4 divide-y divide-slate-100">{upcomingSessions.map((s) => { const sub=subject(s.subject) as {name?:string}|null; const top=subject(s.topic) as {name?:string}|null; const isOverdue=Boolean(s.planned_for) && new Date(s.planned_for as string).getTime() < currentTimeMs(); const statusLabel=s.status==="in_progress" ? "Em andamento" : isOverdue ? "Atrasada" : "Pendente"; return <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-semibold text-blue-950">{sub?.name ?? "Estudo livre"}{top?.name ? ` · ${top.name}` : ""}</p><p className="mt-1 text-sm text-slate-500">{dateLabel(s.planned_for)} · {statusLabel}</p></div><Link href={`/aluno/plano-de-estudos/${id}#sessao-${s.id}`} className="text-sm font-bold text-blue-800 underline">Abrir atividade</Link></li>})}</ul> : <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Não há atividades pendentes ou em andamento. Adicione novas sessões pelo gerenciamento.</p>}
      </section>
    </section>
  </main>;
}
