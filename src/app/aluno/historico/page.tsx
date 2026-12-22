import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

type AttemptRow = {
  id: string;
  question_id: string;
  selected_alternative_id: string | null;
  is_correct: boolean | null;
  answered_at: string;
  duration_seconds: number | null;
};

type QuestionRow = {
  id: string;
  statement: string;
  explanation: string | null;
  subject_id: string | null;
};

type AlternativeRow = {
  id: string;
  label: string;
  content: string;
};

type SubjectRow = { id: string; name: string };

function cleanHistoryText(value: string): string {\n  return value\n    .replace(/\\s*[A-Za-z0-9+/]{4,}:[A-Za-z0-9+/]{16,}={0,2}\\s*/g, " ")\n    .replace(/\\bpcimarkpci\\b[\\s\\S]*$/i, "")\n    .replace(/\\b[A-Za-z0-9+/]{32,}={0,2}\\b/g, "")\n    .trim();\n}\n\nfunction formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Data não disponível";
  return date.toLocaleString("pt-BR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatDuration(value: number | null): string {
  if (value === null || !Number.isFinite(value) || value < 0) return "";
  if (value < 60) return `${value}s`;
  const minutes = Math.floor(value / 60);
  const seconds = value % 60;
  return seconds ? `${minutes}min ${seconds}s` : `${minutes}min`;
}

export default function AlunoHistoricoPage() {
  return (
    <Suspense fallback={<main className="p-8">Carregando histórico...</main>}>
      <AlunoHistoricoContent />
    </Suspense>
  );
}

async function AlunoHistoricoContent() {
  await connection();
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();

  if (authError || !authData?.claims?.sub) redirect("/login");
  if (authData.claims.app_metadata?.role === "admin") redirect("/admin");

  const userId = authData.claims.sub;
  const { data: attempts, error: attemptsError } = await supabase
    .from("question_attempts")
    .select("id, question_id, selected_alternative_id, is_correct, answered_at, duration_seconds")
    .eq("user_id", userId)
    .order("answered_at", { ascending: false })
    .limit(100);

  const attemptRows = (attempts ?? []) as AttemptRow[];
  const questionIds = [...new Set(attemptRows.map((item) => item.question_id))];
  const alternativeIds = [...new Set(
    attemptRows
      .map((item) => item.selected_alternative_id)
      .filter((id): id is string => Boolean(id)),
  )];

  const [questionsResult, alternativesResult] = await Promise.all([
    questionIds.length
      ? supabase
          .from("questions")
          .select("id, statement, explanation, subject_id")
          .in("id", questionIds)
      : Promise.resolve({ data: [], error: null }),
    alternativeIds.length
      ? supabase
          .from("alternatives")
          .select("id, label, content")
          .in("id", alternativeIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const questionRows = (questionsResult.data ?? []) as QuestionRow[];
  const alternativeRows = (alternativesResult.data ?? []) as AlternativeRow[];
  const subjectIds = [...new Set(
    questionRows
      .map((item) => item.subject_id)
      .filter((id): id is string => Boolean(id)),
  )];
  const { data: subjects } = subjectIds.length
    ? await supabase.from("subjects").select("id, name").in("id", subjectIds)
    : { data: [] as SubjectRow[] };

  const questionsById = new Map(questionRows.map((item) => [item.id, item]));
  const alternativesById = new Map(alternativeRows.map((item) => [item.id, item]));
  const subjectsById = new Map(((subjects ?? []) as SubjectRow[]).map((item) => [item.id, item.name]));

  const correctCount = attemptRows.filter((item) => item.is_correct === true).length;
  const incorrectCount = attemptRows.filter((item) => item.is_correct === false).length;
  const evaluatedCount = correctCount + incorrectCount;
  const percentage = evaluatedCount
    ? Math.round((correctCount / evaluatedCount) * 100)
    : 0;
  const relatedDataError = questionsResult.error || alternativesResult.error;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <Link href="/" className="text-2xl font-extrabold text-blue-950">
            Aprova<span className="text-amber-500">+</span>
          </Link>
          <Link href="/aluno" className="text-sm font-semibold text-blue-800 hover:text-blue-600">
            Voltar ao painel
          </Link>
        </div>
      </header>

      <section className="mx-auto w-full min-w-0 max-w-6xl overflow-x-hidden px-3 py-7 sm:px-6 sm:py-10">
        <p className="font-bold uppercase tracking-widest text-amber-600">Área do aluno</p>
        <h1 className="mt-2 text-3xl font-extrabold text-blue-950">Histórico de questões</h1>
        <p className="mt-3 text-slate-600">
          Confira suas respostas, resultados e explicações das questões praticadas.
        </p>

        {attemptsError ? (
          <p role="alert" className="mt-8 rounded-xl border border-red-200 bg-red-50 p-5 text-red-800">
            Não foi possível carregar seu histórico. Tente novamente mais tarde.
          </p>
        ) : (
          <>
            <p className="mt-6 text-xs text-slate-500">
              Resumo das últimas {attemptRows.length} tentativas (limite de 100 registros).
            </p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
                <p className="text-sm font-semibold text-slate-500">Respondidas</p>
                <p className="mt-2 text-3xl font-extrabold text-blue-950">{attemptRows.length}</p>
              </article>
              <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-semibold text-slate-500">Acertos</p>
                <p className="mt-2 text-3xl font-extrabold text-emerald-700">{correctCount}</p>
              </article>
              <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-semibold text-slate-500">Erros</p>
                <p className="mt-2 text-3xl font-extrabold text-red-700">{incorrectCount}</p>
              </article>
              <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-semibold text-slate-500">Aproveitamento</p>
                <p className="mt-2 text-3xl font-extrabold text-blue-950">{percentage}%</p>
              </article>
            </div>

            <section className="mt-10">
              <h2 className="text-2xl font-extrabold text-blue-950">Tentativas anteriores</h2>
              {relatedDataError && (
                <p role="status" className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
                  Algumas informações das questões não puderam ser carregadas. Os resultados registrados continuam disponíveis.
                </p>
              )}
              {attemptRows.length ? (
                <div className="mt-5 space-y-4">
                  {attemptRows.map((attempt) => {
                    const question = questionsById.get(attempt.question_id);
                    const alternative = attempt.selected_alternative_id
                      ? alternativesById.get(attempt.selected_alternative_id)
                      : null;
                    const subjectName = question?.subject_id
                      ? subjectsById.get(question.subject_id)
                      : null;

                    return (
                      <article key={attempt.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className={
                            "rounded-full px-3 py-1 text-xs font-bold " +
                            (attempt.is_correct === true
                              ? "bg-emerald-50 text-emerald-800"
                              : attempt.is_correct === false
                                ? "bg-red-50 text-red-800"
                                : "bg-slate-100 text-slate-700")
                          }>
                            {attempt.is_correct === true ? "Acertou" : attempt.is_correct === false ? "Errou" : "Não avaliada"}
                          </span>
                          <span className="text-xs text-slate-500">{formatDate(attempt.answered_at)}</span>
                        </div>
                        <p className="mt-4 min-w-0 whitespace-pre-wrap break-words text-sm font-semibold leading-7 text-blue-950 [overflow-wrap:anywhere] sm:text-base sm:leading-8">
                          {question ? cleanHistoryText(question.statement) : "O enunciado desta questão não está disponível."}
                        </p>
                        {subjectName && <p className="mt-2 text-xs font-semibold text-slate-500">{subjectName}</p>}
                        <p className="mt-3 break-words text-sm leading-7 text-slate-700 [overflow-wrap:anywhere] sm:text-base">
                          <strong>Sua resposta:</strong>{" "}
                          {alternative ? `${alternative.label}) ${cleanHistoryText(alternative.content)}` : "Alternativa não disponível"}
                        </p>
                        {question?.explanation && (
                          <div className="mt-4 min-w-0 rounded-xl bg-blue-50 p-3 sm:p-4">
                            <p className="text-sm font-bold text-blue-950">Explicação</p>
                            <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-blue-950 [overflow-wrap:anywhere]">{question.explanation}</p>
                          </div>
                        )}
                        {attempt.duration_seconds !== null && (
                          <p className="mt-3 text-xs text-slate-500">Tempo para responder: {formatDuration(attempt.duration_seconds)}</p>
                        )}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-5 rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">
                  Você ainda não respondeu a nenhuma questão. Comece a praticar para construir seu histórico!
                </p>
              )}
            </section>
          </>
        )}

        <div className="mt-10">
          <Link href="/aluno/questoes" className="rounded-lg bg-blue-950 px-5 py-3 font-semibold text-white hover:bg-blue-900">
            Resolver questões
          </Link>
        </div>
      </section>
    </main>
  );
}
