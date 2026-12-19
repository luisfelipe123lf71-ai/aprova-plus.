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
  return typeof record === "object" && record !== null
    ? (record as JoinedRecord)
    : null;
}

function getStringField(
  record: JoinedRecord | null,
  field: string,
): string | null {
  const value = record?.[field];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function formatDate(value: unknown, withTime = false): string {
  if (typeof value !== "string") return "Data não disponível";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Data não disponível";

  return date.toLocaleString("pt-BR", {
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" as const } : {}),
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
    const pageQuery = supabase
      .from("study_sessions")
      .select("id, duration_minutes")
      .eq("user_id", userId)
      .not("completed_at", "is", null);
    const result: CompletedSessionPage = lastId
      ? await pageQuery
          .gt("id", lastId)
          .order("id", { ascending: true })
          .limit(pageSize)
      : await pageQuery
          .order("id", { ascending: true })
          .limit(pageSize);
    const { data, error } = result;

    if (error) return { totalMinutes: null, error: true };
    if (!data?.length) break;

    for (const session of data) {
      if (
        typeof session.duration_minutes === "number" &&
        Number.isFinite(session.duration_minutes) &&
        session.duration_minutes >= 0
      ) {
        totalMinutes += session.duration_minutes;
      }
    }

    lastId = data[data.length - 1].id;
    if (data.length < pageSize) break;
  }

  return { totalMinutes, error: false };
}

export default function AlunoPage() {
  return (
    <Suspense fallback={<p className="p-8">Carregando painel...</p>}>
      <AlunoContent />
    </Suspense>
  );
}

async function AlunoContent() {
  await connection();

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();

  if (authError || !authData?.claims?.sub) {
    redirect("/login");
  }

  if (authData.claims.app_metadata?.role === "admin") {
    redirect("/admin");
  }

  const userId = authData.claims.sub;
  const now = new Date().toISOString();

  const [plansResult, completedResult, activitiesResult] = await Promise.all([
    supabase
      .from("study_plans")
      .select("*, exam:exams(id, title, status, registration_ends_at, exam_date)")
      .eq("user_id", userId),
    getCompletedMinutes(supabase, userId),
    supabase
      .from("study_sessions")
      .select("planned_for, subject_id, subject:subjects(*)")
      .eq("user_id", userId)
      .is("completed_at", null)
      .gt("planned_for", now)
      .order("planned_for", { ascending: true })
      .limit(5),
  ]);

  const plans = plansResult.data ?? [];
  const activities = activitiesResult.data ?? [];
  const examsById = new Map<string, JoinedRecord>();

  for (const plan of plans) {
    const exam = getJoinedRecord(plan.exam);
    const examId = getStringField(exam, "id");
    if (exam && examId) examsById.set(examId, exam);
  }

  const hoursStudied =
    completedResult.totalMinutes === null
      ? null
      : (completedResult.totalMinutes / 60).toLocaleString("pt-BR", {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        });

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <Link href="/" className="text-2xl font-extrabold text-blue-950">
            Aprova<span className="text-amber-500">+</span>
          </Link>
          <div className="flex items-center gap-4">
            <Link
              href="/concursos"
              className="text-sm font-semibold text-blue-800 hover:text-blue-600"
            >
              Concursos
            </Link>
            <LogoutButton />
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-6 py-10">
        <p className="font-bold uppercase tracking-widest text-amber-600">
          Área do aluno
        </p>
        <h1 className="mt-2 text-3xl font-extrabold text-blue-950">
          Seu painel de estudos
        </h1>
        <p className="mt-3 text-slate-600">
          Acompanhe seus estudos e organize os próximos passos rumo à aprovação.
        </p>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-sm font-semibold text-slate-500">Horas estudadas</p>
            <p className="mt-2 text-3xl font-extrabold text-blue-950">
              {hoursStudied === null ? "—" : `${hoursStudied} h`}
            </p>
            {completedResult.error && (
              <p className="mt-2 text-sm text-red-700">
                Não foi possível carregar o total de horas.
              </p>
            )}
          </article>

          <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-sm font-semibold text-slate-500">
              Concursos dos planos
            </p>
            <p className="mt-2 text-3xl font-extrabold text-blue-950">
              {plansResult.error ? "—" : examsById.size}
            </p>
            {plansResult.error && (
              <p className="mt-2 text-sm text-red-700">
                Não foi possível carregar seus concursos.
              </p>
            )}
          </article>

          <Link
            href="/concursos"
            className="rounded-2xl border border-blue-900 bg-blue-950 p-6 text-white shadow-sm transition hover:bg-blue-900"
          >
            <p className="text-sm font-semibold text-blue-200">
              Explore oportunidades
            </p>
            <p className="mt-2 text-xl font-extrabold">
              Ver concursos <span className="text-amber-400">→</span>
            </p>
          </Link>
        </div>

        <section id="planos" className="mt-12">
          <p className="font-bold uppercase tracking-widest text-amber-600">
            Organização
          </p>
          <h2 className="mt-2 text-2xl font-extrabold text-blue-950">
            Planos de estudo
          </h2>
          {plansResult.error ? (
            <p className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
              Não foi possível carregar seus planos de estudo.
            </p>
          ) : plans.length > 0 ? (
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {plans.map((plan, index) => {
                const planRecord = getJoinedRecord(plan);
                const exam = getJoinedRecord(plan.exam);
                const title = getStringField(planRecord, "title");
                const examTitle = getStringField(exam, "title");
                const planId = getStringField(planRecord, "id");
                const examId = getStringField(planRecord, "exam_id");

                return (
                  <article
                    key={planId ?? `${examId ?? "plano"}-${index}`}
                    className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
                  >
                    <h3 className="text-lg font-bold text-blue-950">
                      {title ?? `Plano de estudo ${index + 1}`}
                    </h3>
                    <p className="mt-2 text-sm text-slate-600">
                      {examTitle ? `Concurso: ${examTitle}` : "Sem concurso associado"}
                    </p>
                    <Link
                      href={planId ? `/aluno/plano-de-estudos/${planId}` : "/aluno#planos"}
                      className="mt-4 inline-flex rounded-lg bg-blue-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-900"
                    >
                      Gerenciar plano
                    </Link>
                    {getStringField(exam, "status") && (
                      <p className="mt-2 text-xs font-semibold text-blue-800">
                        {getStringField(exam, "status")}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="mt-5 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">
              Você ainda não tem planos de estudo.
            </p>
          )}
        </section>

        <section id="concursos-acompanhados" className="mt-12">
          <p className="font-bold uppercase tracking-widest text-amber-600">
            Oportunidades
          </p>
          <h2 className="mt-2 text-2xl font-extrabold text-blue-950">
            Concursos acompanhados
          </h2>
          {plansResult.error ? (
            <p className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
              Não foi possível carregar os concursos associados aos planos.
            </p>
          ) : examsById.size > 0 ? (
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[...examsById.entries()].map(([id, exam]) => (
                <article
                  key={id}
                  className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
                >
                  <h3 className="text-lg font-bold text-blue-950">
                    {getStringField(exam, "title") ?? "Concurso"}
                  </h3>
                  {getStringField(exam, "status") && (
                    <p className="mt-2 text-sm text-slate-600">
                      {getStringField(exam, "status")}
                    </p>
                  )}
                  {getStringField(exam, "registration_ends_at") && (
                    <p className="mt-2 text-sm text-slate-600">
                      Inscrições até: {formatDate(getStringField(exam, "registration_ends_at"))}
                    </p>
                  )}
                  {getStringField(exam, "exam_date") && (
                    <p className="mt-1 text-sm text-slate-600">
                      Prova: {formatDate(getStringField(exam, "exam_date"))}
                    </p>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <p className="mt-5 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">
              Seus planos ainda não estão associados a concursos.
            </p>
          )}
        </section>

        <section id="atividades" className="mt-12">
          <p className="font-bold uppercase tracking-widest text-amber-600">
            Agenda
          </p>
          <h2 className="mt-2 text-2xl font-extrabold text-blue-950">
            Próximas atividades
          </h2>
          {activitiesResult.error ? (
            <p className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
              Não foi possível carregar suas próximas atividades.
            </p>
          ) : activities.length > 0 ? (
            <div className="mt-5 space-y-3">
              {activities.map((activity, index) => {
                const subject = getJoinedRecord(activity.subject);
                const subjectTitle =
                  getStringField(subject, "name") ?? getStringField(subject, "title");

                return (
                  <article
                    key={`${String(activity.planned_for)}-${String(activity.subject_id ?? index)}`}
                    className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between"
                  >
                    <p className="font-bold text-blue-950">
                      {subjectTitle ?? "Atividade de estudo"}
                    </p>
                    <p className="text-sm text-slate-600">
                      {formatDate(activity.planned_for, true)}
                    </p>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="mt-5 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">
              Você não tem atividades futuras agendadas.
            </p>
          )}
        </section>

        <nav aria-label="Atalhos do painel" className="mt-12 flex flex-wrap gap-3">
          <Link
            href="/aluno/questoes"
            className="rounded-lg bg-blue-950 px-5 py-3 font-semibold text-white hover:bg-blue-900"
          >
            Resolver questões
          </Link>
          <Link
            href="/aluno/desempenho"
            className="rounded-lg border border-blue-950 px-5 py-3 font-semibold text-blue-950 hover:bg-blue-50"
          >
            Meu desempenho
          </Link>
          <Link
            href="/aluno/historico"
            className="rounded-lg border border-blue-950 px-5 py-3 font-semibold text-blue-950 hover:bg-blue-50"
          >
            Histórico de questões
          </Link>
          <Link
            href="/aluno/materiais"
            className="rounded-lg bg-amber-500 px-5 py-3 font-semibold text-blue-950 hover:bg-amber-400"
          >
            Materiais de estudo
          </Link>
          <Link
            href="/concursos"
            className="rounded-lg bg-blue-950 px-5 py-3 font-semibold text-white hover:bg-blue-900"
          >
            Catálogo de concursos
          </Link>
          <a
            href="#planos"
            className="rounded-lg border border-blue-950 px-5 py-3 font-semibold text-blue-950 hover:bg-blue-50"
          >
            Meus planos
          </a>
          <a
            href="#atividades"
            className="rounded-lg border border-blue-950 px-5 py-3 font-semibold text-blue-950 hover:bg-blue-50"
          >
            Minha agenda
          </a>
        </nav>
      </section>
    </main>
  );
}
