"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { submitQuestionAttempt } from "./actions";

type PracticeAlternative = { id: string; label: string; content: string };
export type PracticeQuestion = {
  id: string;
  statement: string;
  difficulty: "easy" | "medium" | "hard" | null;
  subjectId: string | null;
  subjectName: string | null;
  sourceLabel: string | null;
  alternatives: PracticeAlternative[];
};
type Subject = { id: string; name: string };
type Result = {
  isCorrect: boolean;
  correctAlternativeId: string;
  explanation: string | null;
};

const difficultyLabels = { easy: "Fácil", medium: "Média", hard: "Difícil" };

function cleanQuestionText(value: string) {
  const cleaned = value
    .replace(/\s*[A-Za-z0-9+/]{4,}:[A-Za-z0-9+/]{16,}={0,2}\s*/g, " ")
    .replace(/\bpcimarkpci\b[\s\S]*$/i, "")
    .replace(/\b[A-Za-z0-9+/]{32,}={0,2}\b/g, "")
    .trimStart();
  return cleaned.startsWith("**)") ? cleaned.slice(3).trimStart() : cleaned;
}
function QuestionCard({ question, studySessionId }: { question: PracticeQuestion; studySessionId?: string }) {
  const [selectedId, setSelectedId] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [startedAt] = useState(() => Date.now());
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit() {
    if (!selectedId || result || pending) return;
    setError("");
    const duration = Math.min(86400, Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));

    startTransition(async () => {
      const response = await submitQuestionAttempt(question.id, selectedId, duration, studySessionId);
      if (!response.ok) {
        setError(response.message);
        return;
      }
      setResult({
        isCorrect: response.isCorrect,
        correctAlternativeId: response.correctAlternativeId,
        explanation: response.explanation,
      });
      if (studySessionId) router.refresh();
    });
  }

  return (
    <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5 lg:p-6">
      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
        {question.subjectName && (
          <span className="rounded-full bg-blue-50 px-3 py-1 text-blue-900">{question.subjectName}</span>
        )}
        {question.difficulty && (
          <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">
            {difficultyLabels[question.difficulty]}
          </span>
        )}
      </div>

      <div className="mt-4 w-full min-w-0 max-w-full whitespace-pre-wrap break-words text-sm font-bold leading-7 text-blue-950 [overflow-wrap:anywhere] sm:text-base sm:leading-8">
        {cleanQuestionText(question.statement)}
      </div>

      <fieldset disabled={Boolean(result) || pending} className="mt-5 space-y-3">
        <legend className="sr-only">Escolha uma alternativa</legend>
        {question.alternatives.map((alternative) => {
          const isCorrect = result?.correctAlternativeId === alternative.id;
          const isSelected = selectedId === alternative.id;
          const style = result
            ? isCorrect
              ? "border-emerald-500 bg-emerald-50 text-emerald-950"
              : isSelected
                ? "border-red-400 bg-red-50 text-red-950"
                : "border-slate-200 bg-white text-slate-600"
            : isSelected
              ? "border-blue-800 bg-blue-50 text-blue-950"
              : "border-slate-200 bg-white text-slate-800 hover:border-blue-300";

          return (
            <label key={alternative.id} className={"flex w-full min-w-0 max-w-full cursor-pointer gap-3 overflow-hidden rounded-xl border p-3 transition sm:p-4 " + style}>
              <input
                type="radio"
                name={"question-" + question.id}
                value={alternative.id}
                checked={isSelected}
                onChange={() => setSelectedId(alternative.id)}
                className="mt-1 h-4 w-4 shrink-0 accent-blue-950"
              />
              <span className="block min-w-0 flex-1 break-words text-sm leading-7 [overflow-wrap:anywhere] sm:text-base sm:leading-7">
                <strong className="mr-2">{alternative.label})</strong>
                {cleanQuestionText(alternative.content)}
                {result && isCorrect && <span className="ml-2 font-bold">✓ Correta</span>}
                {result && isSelected && !isCorrect && <span className="ml-2 font-bold">Sua resposta</span>}
              </span>
            </label>
          );
        })}
      </fieldset>

      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      {!result ? (
        <button
          type="button"
          disabled={!selectedId || pending}
          onClick={handleSubmit}
          className="mt-5 rounded-lg bg-blue-950 px-5 py-3 text-sm font-bold text-white hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? "Corrigindo..." : "Confirmar resposta"}
        </button>
      ) : (
        <div className={"mt-5 rounded-xl p-4 " + (result.isCorrect ? "bg-emerald-50 text-emerald-950" : "bg-amber-50 text-amber-950")}>
          <p className="font-extrabold">{result.isCorrect ? "Resposta correta!" : "Não foi dessa vez. Continue praticando!"}</p>
          {result.explanation ? (
            <div className="mt-2 whitespace-pre-wrap text-sm leading-6">{result.explanation}</div>
          ) : (
            <p className="mt-2 text-sm">
              Gabarito: alternativa {question.alternatives.find((item) => item.id === result.correctAlternativeId)?.label ?? "—"}.
            </p>
          )}
        </div>
      )}

      {question.sourceLabel && <p className="mt-4 text-xs text-slate-500">Fonte: {question.sourceLabel}</p>}
    </article>
  );
}

export default function QuestionPractice({
  questions,
  subjects,
  showFilters = true,
  studySessionId,
}: {
  questions: PracticeQuestion[];
  subjects: Subject[];
  showFilters?: boolean;
  studySessionId?: string;
}) {
  const [subjectId, setSubjectId] = useState("all");
  const [search, setSearch] = useState("");

  const filteredQuestions = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("pt-BR");
    return questions.filter((question) => {
      const matchesSubject = subjectId === "all" || question.subjectId === subjectId;
      const matchesSearch =
        !term ||
        cleanQuestionText(question.statement).toLocaleLowerCase("pt-BR").includes(term) ||
        (question.subjectName ?? "").toLocaleLowerCase("pt-BR").includes(term) ||
        (question.sourceLabel ?? "").toLocaleLowerCase("pt-BR").includes(term);
      return matchesSubject && matchesSearch;
    });
  }, [questions, subjectId, search]);

  return (
    <div className="mt-8 min-w-0 w-full max-w-full">
      {showFilters && <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
        <label className="text-sm font-semibold text-slate-700">
          Disciplina
          <select value={subjectId} onChange={(event) => setSubjectId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
            <option value="all">Todas as disciplinas</option>
            {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Buscar questão
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Digite uma palavra do enunciado" className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-normal" />
        </label>
      </div>}

      <p className="mt-5 text-sm text-slate-600" aria-live="polite">
        {filteredQuestions.length} {filteredQuestions.length === 1 ? "questão disponível" : "questões disponíveis"}
      </p>

      {filteredQuestions.length ? (
        <div className="mt-4 min-w-0 w-full space-y-4">
          {filteredQuestions.map((question) => <QuestionCard key={question.id} question={question} studySessionId={studySessionId} />)}
        </div>
      ) : (
        <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">
          {questions.length
            ? "Nenhuma questão corresponde à busca ou disciplina selecionada."
            : "Ainda não há questões publicadas. Volte em breve para praticar!"}
        </p>
      )}
    </div>
  );
}
