"use client";

import { useState } from "react";

type Subject = { id: string; name: string };
type Topic = { id: string; subject_id: string; name: string };

type SelectedMaterial = {
  id: string;
  title: string;
  description: string | null;
  material_kind: "pdf" | "book" | "article" | "video" | "external_link";
  url: string | null;
  storage_path: string | null;
  subject_id: string | null;
  topic_id: string | null;
  is_published: boolean;
};

type Props = {
  action: (formData: FormData) => void | Promise<void>;
  subjects: Subject[];
  topics: Topic[];
  selected: SelectedMaterial | null;
};

export default function MaterialForm({ action, subjects, topics, selected }: Props) {
  const [kind, setKind] = useState<SelectedMaterial["material_kind"]>(selected?.material_kind ?? "pdf");
  const [method, setMethod] = useState<"link" | "file">(
    selected?.storage_path ? "file" : kind === "pdf" ? "file" : "link",
  );
  const [subjectId, setSubjectId] = useState(selected?.subject_id ?? "");

  const fileAllowed = kind === "pdf" || kind === "book" || kind === "video";
  const linkAllowed = kind === "book" || kind === "video" || kind === "article" || kind === "external_link";
  const effectiveMethod = kind === "pdf" ? "file" : kind === "article" || kind === "external_link" ? "link" : method;

  function changeKind(value: SelectedMaterial["material_kind"]) {
    setKind(value);
    if (value === "pdf") setMethod("file");
    else if (value === "article" || value === "external_link") setMethod("link");
  }

  return (
    <form action={action} encType="multipart/form-data" className="space-y-5 rounded-2xl bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-blue-950">{selected ? "Editar material" : "Cadastrar material"}</h2>
        {selected && <a href="/admin/materiais" className="text-sm font-semibold text-blue-800 underline">Cancelar edição</a>}
      </div>
      {selected && <input type="hidden" name="id" value={selected.id} />}

      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-sm font-semibold text-slate-700">Tipo de material *
          <select name="material_kind" required value={kind} onChange={(event) => changeKind(event.target.value as SelectedMaterial["material_kind"])} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
            <option value="pdf">PDF</option>
            <option value="book">Livro digital</option>
            <option value="article">Artigo</option>
            <option value="video">Vídeo</option>
            <option value="external_link">Link externo</option>
          </select>
        </label>
        <label className="block text-sm font-semibold text-slate-700">Título *
          <input name="title" required maxLength={200} defaultValue={selected?.title ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Ex.: Matemática básica — revisão" />
        </label>
      </div>

      <label className="block text-sm font-semibold text-slate-700">Descrição
        <textarea name="description" maxLength={5000} rows={3} defaultValue={selected?.description ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Explique brevemente o conteúdo e como ele ajuda nos estudos." />
      </label>

      {fileAllowed && linkAllowed && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-slate-700">Como deseja adicionar?</legend>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm"><input type="radio" name="delivery_method" value="link" checked={effectiveMethod === "link"} onChange={() => setMethod("link")} /> Link</label>
            <label className="flex items-center gap-2 text-sm"><input type="radio" name="delivery_method" value="file" checked={effectiveMethod === "file"} onChange={() => setMethod("file")} /> Upload de arquivo</label>
          </div>
        </fieldset>
      )}

      {effectiveMethod === "link" ? (
        <label className="block text-sm font-semibold text-slate-700">Link do material (HTTPS) *
          <input name="url" type="url" required={effectiveMethod === "link"} defaultValue={selected?.url ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="https://..." />
        </label>
      ) : (
        <div className="space-y-2">
          <label className="block text-sm font-semibold text-slate-700">Arquivo {selected?.storage_path ? "(opcional para manter o arquivo atual)" : "*"}
            <input name="file" type="file" accept={kind === "video" ? "video/mp4,video/webm,video/quicktime" : "application/pdf,.pdf"} required={!selected?.storage_path} className="mt-1 block w-full rounded-lg border border-slate-300 p-3 text-sm" />
          </label>
          <p className="text-xs text-slate-500">{kind === "video" ? "Formatos aceitos: MP4, WebM e MOV." : "Formato aceito: PDF."} Tamanho máximo: 50 MB.</p>
          {selected?.storage_path && <p className="text-xs text-slate-600">Já existe um arquivo associado. Se não selecionar outro, ele será mantido.</p>}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-sm font-semibold text-slate-700">Disciplina
          <select name="subject_id" value={subjectId} onChange={(event) => setSubjectId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
            <option value="">Não informado</option>
            {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold text-slate-700">Tópico
          <select name="topic_id" defaultValue={selected?.topic_id ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
            <option value="">Não informado</option>
            {topics.filter((topic) => !subjectId || topic.subject_id === subjectId).map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}
          </select>
        </label>
      </div>
      <p className="text-xs text-slate-500">O tópico selecionado deve pertencer à disciplina escolhida. Envie somente arquivos de domínio público, licenciados ou cuja distribuição esteja autorizada.</p>

      <label className="block text-sm font-semibold text-slate-700">Disponibilidade
        <select name="is_published" defaultValue={selected?.is_published ? "true" : "false"} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
          <option value="false">Salvar como rascunho</option>
          <option value="true">Publicar para os alunos</option>
        </select>
      </label>

      <button className="rounded-lg bg-blue-950 px-6 py-3 font-bold text-white hover:bg-blue-900">
        {selected ? "Salvar alterações" : "Cadastrar material"}
      </button>
    </form>
  );
}
