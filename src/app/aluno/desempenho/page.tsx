import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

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

const PAGE_SIZE = 500;

function MetricCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: string | number;
  detail?: string;
}) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <p className="text-sm font-semibold text-slate-500">{label}</p>
      <p className="mt-2 text-3xl font-extrabold text-blue-950">{value}</p>
      {detail && <p className="mt-2 text-xs text-slate-500">{detail}</p>}
    </article>
  );
}

function formatHours(minutes: number): string {
  return (minutes / 60).toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return remainingSeconds
    ? `${minutes}min ${remainingSeconds}s`
    : `${minutes}min`;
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
  let attempts = 0;
  let correct = 0;
  let incorrect = 0;
  let evaluated = 0;
  let totalAnswerSeconds = 0;
  let timedAttempts = 0;
  let attemptsError: string | null = null;

  // Paginate the complete personal history; do not apply the 100-row limit
  // used by the history screen.
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("question_attempts")
      .select("id, question_id, is_correct, duration_seconds, answered_at")
      .eq("user_id", userId)
      .order("answered_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      attemptsError = error.message;
      break;
    }

    const rows = (data ?? []) as AttemptRow[];
    attempts += rows.length;

    for (const attempt of rows) {
      questionIds.add(attempt.question_id);
      attemptResults.push({
        question_id: attempt.question_id,
        is_correct: attempt.is_correct,
      });
      if (attempt.is_correct === true) {
        correct += 1;
        evaluated += 1;
      } else if (attempt.is_correct === false) {
        incorrect += 1;
        evaluated += 1;
      }

      if (
        typeof attempt.duration_seconds === "number" &&
        Number.isFinite(attempt.duration_seconds) &&
        attempt.duration_seconds >= 0
      ) {
        totalAnswerSeconds += attempt.duration_seconds;
        timedAttempts += 1;
      }
    }

    if (rows.length < PAGE_SIZE) break;
  }

  // Resolve the discipline for each answered question in small batches.
  // Questions without a discipline are intentionally excluded from this breakdown.
  const questionSubjectById = new Map<string, string>();
  const subjectIds = new Set<string>();
  let subjectsError: string | null = null;
  const allQuestionIds = [...questionIds];

  for (let index = 0; index < allQuestionIds.length; index += 200) {
    const batch = allQuestionIds.slice(index, index + 200);
    const { data, error } = await supabase
      .from("questions")
      .select("id, subject_id")
      .in("id", batch);

    if (error) {
      subjectsError = error.message;
      break;
    }

    for (const question of data ?? []) {
      if (question.subject_id) {
        questionSubjectById.set(question.id, question.subject_id);
        subjectIds.add(question.subject_id);
      }
    }
  }

  const subjectNames = new Map<string, string>();
  if (!subjectsError && subjectIds.size) {
    const ids = [...subjectIds];
    for (let index = 0; index < ids.length; index += 200) {
      const { data, error } = await supabase
        .from("subjects")
        .select("id, name")
        .in("id", ids.slice(index, index + 200));

      if (error) {
        subjectsError = error.message;
        break;
      }

      for (const subject of data ?? []) {
        subjectNames.set(subject.id, subject.name);
      }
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
        item = {
          id: subjectId,
          name: subjectName,
          attempts: 0,
          correct: 0,
          incorrect: 0,
          evaluated: 0,
          uniqueQuestions: new Set<string>(),
        };
        performanceBySubject.set(subjectId, item);
      }

      item.attempts += 1;
      item.uniqueQuestions.add(attempt.question_id);
      if (attempt.is_correct === true) {
        item.correct += 1;
        item.evaluated += 1;
      } else if (attempt.is_correct === false) {
        item.incorrect += 1;
        item.evaluated += 1;
      }
    }
  }

  const subjectPerformance = [...performanceBySubject.values()].sort((a, b) => {
    const aRate = a.evaluated ? a.correct / a.evaluated : 1;
    const bRate = b.evaluated ? b.correct / b.evaluated : 1;
    return aRate - bRate || b.attempts - a.attempts || a.name.localeCompare(b.name, "pt-BR");
  });

  let studyMinutes = 0;
  let completedSessions = 0;
  let sessionsError: string | null = null;

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("study_sessions")
      .select("id, duration_minutes")
      .eq("user_id", userId)
      .not("completed_at", "is", null)
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      sessionsError = error.message;
      break;
    }

    const rows = (data ?? []) as SessionRow[];
    completedSessions += rows.length;

    for (const session of rows) {
      if (
        typeof session.duration_minutes === "number" &&
        Number.isFinite(session.duration_minutes) &&
        session.duration_minutes >= 0
      ) {
        studyMinutes += session.duration_minutes;
      }
    }

    if (rows.length < PAGE_SIZE) break;
  }

  const hasAttempts = !attemptsError;
  const hasSessions = !sessionsError;
  const percentage = evaluated > 0 ? Math.round((correct / evaluated) * 100) : 0;
  const averageAnswerSeconds =
    timedAttempts > 0 ? Math.round(totalAnswerSeconds / timedAttempts) : null;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <Link href="/" className="text-2xl font-extrabold text-blue-950">
            Aprova<span className="text-amber-500">+</span>
          </Link>
          <Link href="/aluno" className="text-sm font-semibold text-blue-800 hover:text-blue-600">
            Voltar ao painel
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <p className="font-bold uppercase tracking-widest text-amber-600">Área do aluno</p>
        <h1 className="mt-2 text-3xl font-extrabold text-blue-950">Meu desempenho</h1>
        <p className="mt-3 max-w-2xl text-slate-600">
          Acompanhe seus resultados e o tempo dedicado à preparação. Os indicadores consideram
          todo o histórico disponível da sua conta.
        </p>

        {(attemptsError || sessionsError || subjectsError) && (
          <div role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            Alguns indicadores não puderam ser carregados. Atualize a página ou tente novamente.
          </div>
        )}

        <section aria-label="Resumo das questões" className="mt-8">
          <h2 className="text-xl font-bold text-blue-950">Desempenho nas questões</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Tentativas"
              value={hasAttempts ? attempts.toLocaleString("pt-BR") : "—"}
              detail="Inclui novas tentativas da mesma questão"
            />
            <MetricCard
              label="Questões diferentes"
              value={hasAttempts ? questionIds.size.toLocaleString("pt-BR") : "—"}
              detail="Quantidade de enunciados praticados"
            />
            <MetricCard
              label="Acertos"
              value={hasAttempts ? correct.toLocaleString("pt-BR") : "—"}
            />
            <MetricCard
              label="Erros"
              value={hasAttempts ? incorrect.toLocaleString("pt-BR") : "—"}
            />
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <MetricCard
              label="Aproveitamento geral"
              value={hasAttempts ? `${percentage}%` : "—"}
              detail={evaluated ? `${evaluated.toLocaleString("pt-BR")} tentativas avaliadas` : "Ainda não há respostas avaliadas"}
            />
            <MetricCard
              label="Tempo médio por resposta"
              value={hasAttempts && averageAnswerSeconds !== null ? formatDuration(averageAnswerSeconds) : "—"}
              detail="Considera apenas tentativas com tempo registrado"
            />
          </div>
        </section>

        <section aria-label="Desempenho por disciplina" className="mt-10">
          <h2 className="text-xl font-bold text-blue-950">Desempenho por disciplina</h2>
          <p className="mt-2 text-sm text-slate-600">
            Veja onde você está acertando mais e quais matérias merecem reforço.
            Cada nova tentativa é contabilizada; questões sem disciplina cadastrada não entram nesta análise.
          </p>

          {subjectsError ? (
            <p role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
              Não foi possível carregar o desempenho por disciplina. Os indicadores gerais continuam disponíveis.
            </p>
          ) : subjectPerformance.length ? (
            <div className="mt-4 space-y-4">
              {subjectPerformance.map((subject) => {
                const percentage = subject.evaluated
                  ? Math.round((subject.correct / subject.evaluated) * 100)
                  : null;
                const needsAttention = subject.evaluated >= 5 && percentage !== null && percentage < 60;
                const strong = subject.evaluated >= 5 && percentage !== null && percentage >= 80;

                return (
                  <article key={subject.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-blue-950">{subject.name}</h3>
                        <p className="mt-1 text-xs text-slate-500">
                          {subject.attempts.toLocaleString("pt-BR")} tentativas · {subject.uniqueQuestions.size.toLocaleString("pt-BR")} questões diferentes
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-2xl font-extrabold text-blue-950">
                          {percentage === null ? "—" : `${percentage}%`}
                        </p>
                        {needsAttention ? (
                          <span className="text-xs font-semibold text-amber-700">Precisa de atenção</span>
                        ) : strong ? (
                          <span className="text-xs font-semibold text-emerald-700">Bom desempenho</span>
                        ) : (
                          <span className="text-xs text-slate-500">
                            {subject.evaluated < 5 ? "Continue praticando" : "Em desenvolvimento"}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                      <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-xs text-slate-500">Respondidas</p>
                        <p className="mt-1 font-bold text-blue-950">{subject.attempts}</p>
                      </div>
                      <div className="rounded-lg bg-emerald-50 p-3">
                        <p className="text-xs text-emerald-700">Acertos</p>
                        <p className="mt-1 font-bold text-emerald-800">{subject.correct}</p>
                      </div>
                      <div className="rounded-lg bg-red-50 p-3">
                        <p className="text-xs text-red-700">Erros</p>
                        <p className="mt-1 font-bold text-red-800">{subject.incorrect}</p>
                      </div>
                    </div>
                    <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100" aria-label={percentage === null ? "Sem respostas avaliadas" : `Aproveitamento de ${percentage}%`}>
                      <div
                        className="h-full rounded-full bg-blue-700"
                        style={{ width: `${percentage ?? 0}%` }}
                      />
                    </div>
                    {subject.evaluated < 5 && (
                      <p className="mt-2 text-xs text-slate-500">
                        Amostra pequena: são necessárias pelo menos 5 respostas avaliadas para sinalizar atenção ou bom desempenho.
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">
              Ainda não há questões respondidas vinculadas a disciplinas para montar este resumo.
            </p>
          )}
        </section>

        <section aria-label="Tempo de estudo" className="mt-10">
          <h2 className="text-xl font-bold text-blue-950">Tempo de estudo</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <MetricCard
              label="Horas estudadas"
              value={hasSessions ? `${formatHours(studyMinutes)} h` : "—"}
              detail="Soma das atividades concluídas com duração registrada"
            />
            <MetricCard
              label="Atividades concluídas"
              value={hasSessions ? completedSessions.toLocaleString("pt-BR") : "—"}
              detail="Atividades marcadas como concluídas"
            />
          </div>
        </section>

        {!attempts && hasAttempts && !sessionsError && (
          <p className="mt-8 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">
            Você ainda não respondeu a questões. Comece a praticar para acompanhar sua evolução aqui.
          </p>
        )}

        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/aluno/questoes" className="rounded-lg bg-blue-950 px-5 py-3 font-semibold text-white hover:bg-blue-900">
            Resolver questões
          </Link>
          <Link href="/aluno/historico" className="rounded-lg border border-blue-950 px-5 py-3 font-semibold text-blue-950 hover:bg-blue-50">
            Ver histórico
          </Link>
        </div>
      </section>
    </main>
  );
}
