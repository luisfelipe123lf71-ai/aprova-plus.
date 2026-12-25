"use client";

import { useMemo, useState } from "react";
import Link from "next/link";

export type StudentPastExam = {
  id: string;
  title: string;
  year: number;
  description: string | null;
  examName: string;
  positionName: string;
  pdfUrl: string | null;
};

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
}

export default function PastExamLibrary({ exams }: { exams: StudentPastExam[] }) {
  const [search, setSearch] = useState("");
  const [selectedExam, setSelectedExam] = useState("all");

  const examOptions = useMemo(
    () => [...new Set(exams.map((exam) => exam.examName))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [exams],
  );

  const filtered = useMemo(() => {
    const query = normalize(search);
    return exams.filter((exam) => {
      if (selectedExam !== "all" && exam.examName !== selectedExam) return false;
      if (!query) return true;
      return normalize([
        exam.title,
        exam.examName,
        exam.positionName,
        String(exam.year),
        exam.description ?? "",
      ].join(" ")).includes(query);
    });
  }, [exams, search, selectedExam]);

  return (
    <div className="mt-8 space-y-5">
      <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-[minmax(0,1fr)_minmax(220px,0.65fr)] sm:p-5">
        <label className="block">
          <span className="mb-2 block text-sm font-semibold text-slate-700">Buscar prova ou concurso</span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Digite o nome do concurso, cargo, prova ou ano"
            className="min-h-12 w-full rounded-xl border border-slate-300 px-4 text-sm outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-100"
          />
        </label>
        <label className="block">
          <span className="mb-2 block text-sm font-semibold text-slate-700">Filtrar por concurso</span>
          <select
            value={selectedExam}
            onChange={(event) => setSelectedExam(event.target.value)}
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm outline-none transition focus:border-blue-700 focus:ring-2 focus:ring-blue-100"
          >
            <option value="all">Todos os concursos</option>
            {examOptions.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <p className="text-sm text-slate-500 sm:col-span-2" aria-live="polite">
          {filtered.length} {filtered.length === 1 ? "prova encontrada" : "provas encontradas"}
        </p>
      </section>

      {filtered.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((exam) => (
            <article key={exam.id} className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">Prova publicada</span>
                <span className="shrink-0 text-sm font-bold text-slate-500">{exam.year}</span>
              </div>
              <h2 className="mt-4 break-words text-xl font-extrabold text-blue-950">{exam.title}</h2>
              <p className="mt-2 break-words text-sm font-semibold text-slate-700">{exam.examName}</p>
              <p className="mt-1 text-sm text-slate-500">{exam.positionName}</p>
              {exam.description && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">{exam.description}</p>}
              <div className="mt-auto space-y-2 border-t border-slate-100 pt-4">
                <Link
                  href={`/aluno/provas-anteriores/${exam.id}`}
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-blue-950 px-4 py-3 text-sm font-bold text-white transition hover:bg-blue-900 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-2"
                >
                  Fazer prova
                </Link>
                {exam.pdfUrl ? (
                  <a
                    href={exam.pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-blue-950 px-4 py-3 text-sm font-bold text-blue-950 transition hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-2"
                  >
                    Abrir prova em PDF <span aria-hidden="true" className="ml-2">↗</span>
                  </a>
                ) : (
                  <p className="text-center text-xs text-slate-500">Esta prova não possui PDF associado.</p>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : exams.length ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <h2 className="text-lg font-bold text-blue-950">Nenhuma prova encontrada</h2>
          <p className="mt-2 text-sm text-slate-600">Tente alterar a busca ou selecionar outro concurso.</p>
          <button
            type="button"
            onClick={() => { setSearch(""); setSelectedExam("all"); }}
            className="mt-5 rounded-lg border border-blue-900 px-4 py-2 text-sm font-semibold text-blue-950 hover:bg-blue-50"
          >
            Limpar filtros
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <h2 className="text-lg font-bold text-blue-950">Nenhuma prova publicada ainda</h2>
          <p className="mt-2 text-sm text-slate-600">Assim que novas provas forem publicadas, elas aparecerão nesta área.</p>
        </div>
      )}
    </div>
  );
}
