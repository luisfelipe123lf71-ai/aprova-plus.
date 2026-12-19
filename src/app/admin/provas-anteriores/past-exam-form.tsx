"use client";

import { useState, useTransition, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

type Exam = { id: string; title: string; board_id: string | null };
type Position = { id: string; exam_id: string; title: string };
type SelectedPastExam = {
  id: string;
  exam_id: string;
  position_id: string | null;
  title: string;
  year: number;
  description: string | null;
  pdf_storage_path: string;
  is_published: boolean;
};

type Props = {
  action: (formData: FormData) => void | Promise<void>;
  exams: Exam[];
  positions: Position[];
  selected: SelectedPastExam | null;
};

const BUCKET = "aprova-materiais";
const MAX_FILE_SIZE = 50 * 1024 * 1024;

export default function PastExamForm({ action, exams, positions, selected }: Props) {
  const [examId, setExamId] = useState(selected?.exam_id ?? "");
  const [status, setStatus] = useState("");
  const [isPending, startTransition] = useTransition();
  const availablePositions = positions.filter((position) => position.exam_id === examId);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) return;

    const form = event.currentTarget;
    const formData = new FormData(form);
    const fileEntry = formData.get("file");
    const file = fileEntry instanceof File && fileEntry.size > 0 ? fileEntry : null;
    const yearText = String(formData.get("year") ?? "").trim();
    const year = Number(yearText);

    if (!/^\\d{4}$/.test(yearText) || !Number.isInteger(year) || year < 1900 || year > 2100) {
      setStatus("Informe um ano válido entre 1900 e 2100.");
      return;
    }

    if (file) {
      const validPdfType = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
      const header = await file.slice(0, 1024).text();
      const hasPdfHeader = header.includes("%PDF-");
      if (!validPdfType || !hasPdfHeader || file.size > MAX_FILE_SIZE) {
        setStatus("Arquivo inválido. Envie um PDF válido de até 50 MB.");
        return;
      }

      const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "prova.pdf";
      const uploadedPath = `past-exams/${crypto.randomUUID()}/${safeName}`;
      setStatus("Enviando PDF...");

      const supabase = createClient();
      const { error } = await supabase.storage.from(BUCKET).upload(uploadedPath, file, {
        contentType: "application/pdf",
        upsert: false,
      });

      if (error) {
        setStatus("Não foi possível enviar o PDF. Confira o arquivo e tente novamente.");
        return;
      }
      formData.set("uploaded_path", uploadedPath);
    } else if (!selected?.pdf_storage_path) {
      setStatus("Selecione o PDF da prova.");
      return;
    }

    formData.delete("file");
    setStatus("Salvando prova anterior...");
    startTransition(async () => {
      await action(formData);
    });
  }

  return (
    <form onSubmit={handleSubmit} encType="multipart/form-data" className="space-y-5 rounded-2xl bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-blue-950">{selected ? "Editar prova anterior" : "Cadastrar prova anterior"}</h2>
        {selected && <a href="/admin/provas-anteriores" className="text-sm font-semibold text-blue-800 underline">Cancelar edição</a>}
      </div>
      {selected && <input type="hidden" name="id" value={selected.id} />}

      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-sm font-semibold text-slate-700">Concurso *
          <select name="exam_id" required value={examId} onChange={(event) => setExamId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
            <option value="">Selecione um concurso</option>
            {exams.map((exam) => <option key={exam.id} value={exam.id}>{exam.title}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold text-slate-700">Cargo
          <select key={examId} name="position_id" defaultValue={selected?.exam_id === examId ? selected.position_id ?? "" : ""} disabled={!examId} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 disabled:bg-slate-100">
            <option value="">Todos os cargos / não informado</option>
            {availablePositions.map((position) => <option key={position.id} value={position.id}>{position.title}</option>)}
          </select>
        </label>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-sm font-semibold text-slate-700">Título da prova *
          <input name="title" required maxLength={200} defaultValue={selected?.title ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Ex.: Prova objetiva — Técnico" />
        </label>
        <label className="block text-sm font-semibold text-slate-700">Ano *
          <input name="year" type="number" required min="1900" max="2100" step="1" defaultValue={selected?.year ?? new Date().getFullYear()} className="mt-1 w-full rounded-lg border border-slate-300 p-3" />
        </label>
      </div>

      <label className="block text-sm font-semibold text-slate-700">Descrição
        <textarea name="description" maxLength={5000} rows={3} defaultValue={selected?.description ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Informações adicionais sobre a prova (opcional)." />
      </label>

      <div className="space-y-2">
        <label className="block text-sm font-semibold text-slate-700">Arquivo PDF {selected?.pdf_storage_path ? "(opcional para manter o atual)" : "*"}
          <input name="file" type="file" accept="application/pdf,.pdf" required={!selected?.pdf_storage_path} className="mt-1 block w-full rounded-lg border border-slate-300 p-3 text-sm" />
        </label>
        <p className="text-xs text-slate-500">Formato aceito: PDF. Tamanho máximo: 50 MB.</p>
        {selected?.pdf_storage_path && <p className="text-xs text-slate-600">Já existe um PDF associado. Se não selecionar outro, o arquivo atual será mantido.</p>}
      </div>

      <label className="block text-sm font-semibold text-slate-700">Disponibilidade
        <select name="is_published" defaultValue={selected?.is_published ? "true" : "false"} className="mt-1 w-full rounded-lg border border-slate-300 p-3">
          <option value="false">Salvar como rascunho</option>
          <option value="true">Publicar para os alunos</option>
        </select>
      </label>

      {status && <p role="status" aria-live="polite" className="text-sm text-slate-700">{status}</p>}
      <button disabled={isPending || exams.length === 0} className="rounded-lg bg-blue-950 px-6 py-3 font-bold text-white hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-60">
        {isPending ? "Salvando..." : selected ? "Salvar alterações" : "Cadastrar prova"}
      </button>
      {exams.length === 0 && <p className="text-sm text-amber-700">Cadastre um concurso antes de adicionar provas anteriores.</p>}
    </form>
  );
}
