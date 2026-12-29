"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { submitPastExamAttempt } from "../../questoes/actions";

type Alternative = { id: string; label: string; content: string };
type Question = { id: string; statement: string; alternatives: Alternative[] };
type Result = { correct: number; total: number; details: { questionId: string; selectedId: string; correctId: string; isCorrect: boolean }[] };

function cleanExamText(value: string) {
  return value
    .replace(/\s*[A-Za-z0-9+/]{4,}:[A-Za-z0-9+/]{16,}={0,2}\s*/g, " ")
    .replace(/\bpcimarkpci\b[\s\S]*$/i, "")
    .replace(/\b[A-Za-z0-9+/]{32,}={0,2}\b/g, "")
    .trim();
}

function QuestionContent({ statement, compact = false }: { statement: string; compact?: boolean }) {
  const withoutMetadata = statement
    .replace(/\s*[A-Za-z0-9+/]{4,}:[A-Za-z0-9+/]{16,}={0,2}\s*/g, " ")
    .trimStart();
  statement = withoutMetadata.startsWith("**)")
    ? withoutMetadata.slice(3).trimStart()
    : withoutMetadata;
  const baseMarker = "[TEXTO-BASE — questões 1 a 10]";
  const questionMarker = "[QUESTÃO]";
  const baseStart = statement.indexOf(baseMarker);
  const questionStart = statement.indexOf(questionMarker);
  const hasBase = baseStart >= 0 && questionStart > baseStart;
  const passage = hasBase ? statement.slice(baseStart + baseMarker.length, questionStart).trim() : "";
  const prompt = hasBase ? statement.slice(questionStart + questionMarker.length).trim() : statement;

  return (
    <div className="min-w-0 space-y-4 break-words [overflow-wrap:anywhere]">
      {hasBase && (
        <section className="rounded-xl border border-sky-200 bg-sky-50 p-3 sm:p-5">
          <p className="mb-3 text-xs font-extrabold uppercase tracking-wide text-sky-900 sm:text-sm">
            Texto-base para as questões
          </p>
          <h3 className="mb-3 text-sm font-bold leading-6 text-slate-900 sm:text-base">
            CLIMA EXTREMO AFETA O BOLSO DO CONSUMIDOR NO MUNDO
          </h3>
          <div className="whitespace-pre-wrap text-sm leading-7 text-slate-800 sm:text-base sm:leading-8">
            {passage}
          </div>
        </section>
      )}
      <section className={compact ? "text-sm leading-7 text-slate-800 sm:text-base" : "text-base font-semibold leading-7 text-blue-950 sm:text-lg sm:leading-8"}>
        {prompt}
      </section>
    </div>
  );
}

export default function PastExamAttempt({ pastExamId, title, questions }: { pastExamId: string; title: string; questions: Question[] }) {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [attemptGroupId] = useState(() => crypto.randomUUID());
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const current = questions[index];
  const answered = Object.keys(answers).length;
  const progress = Math.round((answered / questions.length) * 100);

  function finish() {
    if (pending || result || !questions.length) return;
    setError("");
    startTransition(async () => {
      const submittedAnswers = questions.flatMap((question) => {
        const selectedAlternativeId = answers[question.id];
        return selectedAlternativeId ? [{ questionId: question.id, selectedAlternativeId }] : [];
      });
      const response = await submitPastExamAttempt(pastExamId, attemptGroupId, submittedAnswers);
      if (!response.ok) {
        setError(response.message);
        return;
      }
      const details: Result["details"] = response.details.map((item) => ({
        questionId: item.questionId,
        selectedId: item.selectedId,
        correctId: item.correctAlternativeId,
        isCorrect: item.isCorrect,
      }));
      setResult({ correct: details.filter((item) => item.isCorrect).length, total: questions.length, details });
      router.refresh();
    });
  }

  if (result) {
    return <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:mt-8 sm:p-6">
      <p className="text-sm font-bold uppercase tracking-wider text-emerald-700">Prova concluída</p>
      <h2 className="mt-2 text-2xl font-extrabold text-blue-950">Você acertou {result.correct} de {result.total} questões</h2>
      <p className="mt-1 text-slate-600">Aproveitamento: {Math.round(result.correct / result.total * 100)}% · {result.total - result.details.length} em branco</p>
      <div className="mt-6 space-y-4">
        {questions.map((question, i) => {
          const detail = result.details.find((item) => item.questionId === question.id);
          const correct = question.alternatives.find((item) => item.id === detail?.correctId);
          const chosen = question.alternatives.find((item) => item.id === detail?.selectedId);
          return <article key={question.id} className="rounded-xl border border-slate-200 p-4">
            <p className="font-bold text-blue-950">Questão {i + 1} — {!detail ? "Em branco" : detail.isCorrect ? "Correta" : "Incorreta"}</p>
            <div className="mt-3"><QuestionContent statement={question.statement} compact /></div>
            <p className="mt-2 text-sm text-slate-600">Sua resposta: {chosen?.label ?? "Não respondida (contabilizada como erro)"}</p>
            <p className="text-sm font-semibold text-emerald-800">Gabarito: {detail ? (correct?.label ?? "Indisponível") : "Não exibido para questão em branco"}</p>
          </article>;
        })}
      </div>
      <button onClick={() => router.push("/aluno/provas-anteriores")} className="mt-6 rounded-xl bg-blue-950 px-5 py-3 font-bold text-white">Voltar às provas</button>
    </section>;
  }

  if (!current) return <p className="mt-8 rounded-xl bg-white p-6">Esta prova não possui questões disponíveis.</p>;

  return <section className="mt-8 min-w-0 w-full max-w-full overflow-hidden">
    <div className="min-w-0 w-full max-w-full overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-bold text-blue-950">Questão {index + 1} de {questions.length}</span>
        <span className="text-slate-600">{answered} respondidas</span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-800 transition-all" style={{ width: progress + "%" }} /></div>
      <div className="mt-5 sm:mt-7"><QuestionContent statement={current.statement} /></div>
      <fieldset className="mt-5 space-y-3">
        <legend className="sr-only">Selecione uma alternativa</legend>
        {current.alternatives.map((alternative) => <label key={alternative.id} className={"flex w-full min-w-0 max-w-full cursor-pointer gap-3 overflow-hidden rounded-xl border p-3 sm:p-4 " + (answers[current.id] === alternative.id ? "border-blue-800 bg-blue-50" : "border-slate-200")}>
          <input type="radio" name={"q-" + current.id} checked={answers[current.id] === alternative.id} onChange={() => setAnswers((old) => ({ ...old, [current.id]: alternative.id }))} className="mt-1 h-4 w-4 shrink-0 accent-blue-950" />
          <span className="block min-w-0 flex-1 break-words text-sm leading-7 [overflow-wrap:anywhere] sm:text-base"><strong>{alternative.label})</strong> {cleanExamText(alternative.content)}</span>
        </label>)}
      </fieldset>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <button disabled={index === 0} onClick={() => setIndex((old) => old - 1)} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold disabled:opacity-40">Anterior</button>
        {index < questions.length - 1 ? <button onClick={() => setIndex((old) => old + 1)} className="rounded-xl bg-blue-950 px-5 py-3 text-sm font-bold text-white">Próxima questão</button> : <button onClick={finish} disabled={pending} className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{pending ? "Corrigindo prova..." : "Finalizar e corrigir"}</button>}
      </div>
      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {index === questions.length - 1 && answered < questions.length && <p className="mt-3 text-xs text-amber-800">Atenção: você deixou {questions.length - answered} questão(ões) sem resposta. Elas serão consideradas em branco.</p>}
    </div>
    <nav aria-label="Navegação das questões" className="mt-4 grid w-full min-w-0 grid-cols-5 gap-2 sm:grid-cols-8 md:grid-cols-10">{questions.map((question, i) => <button key={question.id} onClick={() => setIndex(i)} aria-label={"Ir para questão " + (i + 1)} className={"min-h-11 w-full rounded-lg text-sm font-bold " + (index === i ? "bg-blue-950 text-white" : answers[question.id] ? "bg-blue-100 text-blue-950" : "border border-slate-300 bg-white text-slate-600")}>{i + 1}</button>)}</nav>
  </section>;
}
