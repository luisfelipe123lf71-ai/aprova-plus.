"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { submitQuestionAttempt } from "../../questoes/actions";

type Alternative = { id: string; label: string; content: string };
type Question = { id: string; statement: string; alternatives: Alternative[] };
type Result = { correct: number; total: number; details: { questionId: string; selectedId: string; correctId: string; isCorrect: boolean }[] };

export default function PastExamAttempt({ title, questions }: { title: string; questions: Question[] }) {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const current = questions[index];
  const answered = Object.keys(answers).length;
  const progress = Math.round((answered / questions.length) * 100);

  function finish() {
    if (pending || result || !questions.length) return;
    setError("");
    startTransition(async () => {
      const details: Result["details"] = [];
      for (const question of questions) {
        const selectedId = answers[question.id];
        if (!selectedId) continue;
        const response = await submitQuestionAttempt(question.id, selectedId, 0);
        if (!response.ok) {
          setError(response.message);
          return;
        }
        details.push({ questionId: question.id, selectedId, correctId: response.correctAlternativeId, isCorrect: response.isCorrect });
      }
      setResult({ correct: details.filter((item) => item.isCorrect).length, total: questions.length, details });
      router.refresh();
    });
  }

  if (result) {
    return <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <p className="text-sm font-bold uppercase tracking-wider text-emerald-700">Prova concluída</p>
      <h2 className="mt-2 text-2xl font-extrabold text-blue-950">Você acertou {result.correct} de {result.total} questões</h2>
      <p className="mt-1 text-slate-600">Aproveitamento: {Math.round(result.correct / result.total * 100)}%</p>
      <div className="mt-6 space-y-4">
        {questions.map((question, i) => {
          const detail = result.details.find((item) => item.questionId === question.id);
          const correct = question.alternatives.find((item) => item.id === detail?.correctId);
          const chosen = question.alternatives.find((item) => item.id === detail?.selectedId);
          return <article key={question.id} className="rounded-xl border border-slate-200 p-4">
            <p className="font-bold text-blue-950">Questão {i + 1} — {detail?.isCorrect ? "Correta" : "Incorreta"}</p>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{question.statement}</p>
            <p className="mt-2 text-sm text-slate-600">Sua resposta: {chosen?.label ?? "Não respondida"}</p>
            <p className="text-sm font-semibold text-emerald-800">Gabarito: {correct?.label ?? "—"}</p>
          </article>;
        })}
      </div>
      <button onClick={() => router.push("/aluno/provas-anteriores")} className="mt-6 rounded-xl bg-blue-950 px-5 py-3 font-bold text-white">Voltar às provas</button>
    </section>;
  }

  if (!current) return <p className="mt-8 rounded-xl bg-white p-6">Esta prova não possui questões disponíveis.</p>;

  return <section className="mt-8">
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-bold text-blue-950">Questão {index + 1} de {questions.length}</span>
        <span className="text-slate-600">{answered} respondidas</span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-800 transition-all" style={{ width: progress + "%" }} /></div>
      <h2 className="mt-6 whitespace-pre-wrap text-base font-bold leading-7 text-blue-950">{current.statement}</h2>
      <fieldset className="mt-5 space-y-3">
        <legend className="sr-only">Selecione uma alternativa</legend>
        {current.alternatives.map((alternative) => <label key={alternative.id} className={"flex cursor-pointer gap-3 rounded-xl border p-4 " + (answers[current.id] === alternative.id ? "border-blue-800 bg-blue-50" : "border-slate-200")}>
          <input type="radio" name={"q-" + current.id} checked={answers[current.id] === alternative.id} onChange={() => setAnswers((old) => ({ ...old, [current.id]: alternative.id }))} className="mt-1 h-4 w-4 accent-blue-950" />
          <span className="text-sm leading-6"><strong>{alternative.label})</strong> {alternative.content}</span>
        </label>)}
      </fieldset>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <button disabled={index === 0} onClick={() => setIndex((old) => old - 1)} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-bold disabled:opacity-40">Anterior</button>
        {index < questions.length - 1 ? <button onClick={() => setIndex((old) => old + 1)} className="rounded-xl bg-blue-950 px-5 py-3 text-sm font-bold text-white">Próxima questão</button> : <button onClick={finish} disabled={pending} className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{pending ? "Corrigindo prova..." : "Finalizar e corrigir"}</button>}
      </div>
      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {index === questions.length - 1 && answered < questions.length && <p className="mt-3 text-xs text-amber-800">Atenção: você deixou {questions.length - answered} questão(ões) sem resposta. Elas serão consideradas em branco.</p>}
    </div>
    <div className="mt-4 flex flex-wrap gap-2">{questions.map((question, i) => <button key={question.id} onClick={() => setIndex(i)} aria-label={"Ir para questão " + (i + 1)} className={"h-10 w-10 rounded-lg text-sm font-bold " + (index === i ? "bg-blue-950 text-white" : answers[question.id] ? "bg-blue-100 text-blue-950" : "border border-slate-300 bg-white text-slate-600")}>{i + 1}</button>)}</div>
  </section>;
}
