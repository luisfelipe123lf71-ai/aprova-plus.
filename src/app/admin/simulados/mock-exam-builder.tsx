"use client";

import { useMemo, useState } from "react";

export type MockQuestionOption = {
  id: string;
  examId: string;
  statement: string;
  subjectName: string;
  difficulty: string | null;
};
type ExamOption = { id: string; title: string };

const difficultyNames: Record<string, string> = {
  easy: "Fácil",
  medium: "Média",
  hard: "Difícil",
};

export default function MockExamBuilder({
  exams,
  questions,
  initialExamId,
  initialQuestionIds,
}: {
  exams: ExamOption[];
  questions: MockQuestionOption[];
  initialExamId: string;
  initialQuestionIds: string[];
}) {
  const [examId, setExamId] = useState(initialExamId);
  const [selectedIds, setSelectedIds] = useState(initialQuestionIds);
  const [search, setSearch] = useState("");

  const available = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("pt-BR");
    return questions.filter((question) =>
      question.examId === examId &&
      (!term ||
        question.statement.toLocaleLowerCase("pt-BR").includes(term) ||
        question.subjectName.toLocaleLowerCase("pt-BR").includes(term))
    );
  }, [questions, examId, search]);

  const selected = selectedIds.map((id) =>
    questions.find((question) => question.id === id) ?? {
      id,
      examId,
      statement: "Questão indisponível (não publicada ou fora da lista). Remova-a antes de salvar.",
      subjectName: "Questão indisponível",
      difficulty: null,
    }
  );

  function toggle(id: string, checked: boolean) {
    setSelectedIds((current) => checked
      ? current.includes(id) ? current : [...current, id]
      : current.filter((item) => item !== id));
  }

  function move(index: number, direction: -1 | 1) {
    setSelectedIds((current) => {
      const next = [...current];
      const target = index + direction;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div>
        <h3 className="font-bold text-blue-950">Concurso e composição da prova</h3>
        <p className="mt-1 text-sm text-slate-600">Escolha o concurso para listar somente questões publicadas vinculadas a ele.</p>
      </div>
      <label className="block text-sm font-semibold text-slate-700">
        Concurso *
        <select
          name="exam_id"
          required
          value={examId}
          onChange={(event) => {
            setExamId(event.target.value);
            setSelectedIds([]);
          }}
          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-3"
        >
          <option value="">Selecione o concurso</option>
          {exams.map((exam) => <option key={exam.id} value={exam.id}>{exam.title}</option>)}
        </select>
      </label>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <label className="block text-sm font-semibold text-slate-700">
            Buscar questão
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              disabled={!examId}
              placeholder="Enunciado ou disciplina"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-3 font-normal"
            />
          </label>
          <div className="mt-3 max-h-96 space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-2">
            {!examId ? (
              <p className="p-3 text-sm text-slate-500">Selecione um concurso para ver as questões.</p>
            ) : available.length ? available.map((question) => {
              const checked = selectedIds.includes(question.id);
              return (
                <label key={question.id} className={"flex cursor-pointer gap-3 rounded-lg border p-3 " + (checked ? "border-blue-300 bg-blue-50" : "border-slate-200 hover:bg-slate-50")}>
                  <input type="checkbox" checked={checked} onChange={(event) => toggle(question.id, event.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-blue-950" />
                  <span className="min-w-0 text-sm">
                    <span className="block font-semibold text-slate-800">{question.statement.slice(0, 180)}{question.statement.length > 180 ? "…" : ""}</span>
                    <span className="mt-1 block text-xs text-slate-500">{question.subjectName}{question.difficulty ? " · " + (difficultyNames[question.difficulty] ?? question.difficulty) : ""}</span>
                  </span>
                </label>
              );
            }) : <p className="p-3 text-sm text-slate-500">Não há questões publicadas para este concurso com esse filtro.</p>}
          </div>
          <p className="mt-2 text-xs text-slate-500">{available.length} questão(ões) disponíveis neste concurso.</p>
        </div>

        <div className="min-w-0">
          <h4 className="text-sm font-bold text-slate-800">Questões selecionadas ({selectedIds.length})</h4>
          <p className="mt-1 text-xs text-slate-500">Use as setas para definir a ordem em que aparecerão no simulado.</p>
          <ol className="mt-3 max-h-96 space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-2">
            {selected.map((question, index) => (
              <li key={question.id} className="flex items-start gap-2 rounded-lg bg-slate-50 p-3">
                <span className="w-7 shrink-0 pt-0.5 text-sm font-bold text-blue-950">{index + 1}.</span>
                <span className="min-w-0 flex-1 text-sm text-slate-700">{question.statement.slice(0, 130)}{question.statement.length > 130 ? "…" : ""}</span>
                <span className="flex shrink-0 flex-col gap-1">
                  <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Mover questão para cima" className="rounded border border-slate-300 px-2 py-1 text-xs disabled:opacity-30">↑</button>
                  <button type="button" onClick={() => move(index, 1)} disabled={index === selected.length - 1} aria-label="Mover questão para baixo" className="rounded border border-slate-300 px-2 py-1 text-xs disabled:opacity-30">↓</button>
                  <button type="button" onClick={() => setSelectedIds((current) => current.filter((item) => item !== question.id))} aria-label="Remover questão do simulado" className="rounded border border-red-200 px-2 py-1 text-xs text-red-700">×</button>
                </span>
              </li>
            ))}
            {selected.length === 0 && <li className="p-3 text-sm text-slate-500">Nenhuma questão selecionada.</li>}
          </ol>
        </div>
      </div>
      {selectedIds.map((id) => <input key={id} type="hidden" name="question_ids" value={id} />)}
    </section>
  );
}
