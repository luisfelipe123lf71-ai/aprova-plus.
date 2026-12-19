"use client";

import { useMemo, useState } from "react";

type MaterialType = "article" | "pdf" | "video" | "external_link";

export type StudentMaterial = {
  id: string;
  title: string;
  materialType: MaterialType;
  description: string | null;
  url: string | null;
  hasFile: boolean;
  subjectName: string | null;
  isBook: boolean;
};

type FilterType = "all" | "video" | "pdf" | "book" | "article" | "external_link";

const filters: { value: FilterType; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "video", label: "Vídeos" },
  { value: "pdf", label: "PDFs" },
  { value: "book", label: "Livros" },
  { value: "article", label: "Artigos" },
  { value: "external_link", label: "Links externos" },
];

function labelFor(material: StudentMaterial): string {
  if (material.isBook) return "Livro digital";
  if (material.materialType === "pdf") return "PDF";
  if (material.materialType === "video") return "Vídeo";
  if (material.materialType === "article") return "Artigo";
  return "Link externo";
}

function fileEndpoint(id: string): string {
  return `/api/aluno/materiais/${id}/arquivo`;
}

function VideoMaterial({ material }: { material: StudentMaterial }) {
  const [opened, setOpened] = useState(false);

  if (!material.hasFile) {
    return material.url ? (
      <a
        href={material.url}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-4 inline-block text-sm font-semibold text-blue-800 underline"
      >
        Assistir vídeo no site de origem
      </a>
    ) : (
      <p className="mt-4 text-sm text-amber-800">
        Este vídeo ainda não possui um arquivo enviado ou link disponível.
      </p>
    );
  }

  return (
    <div className="mt-4">
      {!opened ? (
        <button
          type="button"
          onClick={() => setOpened(true)}
          className="rounded-lg bg-blue-950 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900"
        >
          Assistir nesta página
        </button>
      ) : (
        <video
          className="aspect-video w-full rounded-xl bg-black"
          controls
          playsInline
          preload="none"
          src={fileEndpoint(material.id)}
        >
          Seu navegador não oferece suporte à reprodução deste vídeo.
        </video>
      )}
    </div>
  );
}

function DocumentMaterial({ material }: { material: StudentMaterial }) {
  const [opened, setOpened] = useState(false);

  if (!material.hasFile) {
    return material.url ? (
      <a
        href={material.url}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-4 inline-block text-sm font-semibold text-blue-800 underline"
      >
        Abrir livro digital
      </a>
    ) : (
      <p className="mt-4 text-sm text-amber-800">
        Este documento ainda não possui um arquivo enviado.
      </p>
    );
  }

  return (
    <div className="mt-4">
      {!opened ? (
        <button
          type="button"
          onClick={() => setOpened(true)}
          className="rounded-lg bg-blue-950 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900"
        >
          Abrir leitura
        </button>
      ) : (
        <div className="space-y-2">
          <iframe
            title={material.title}
            src={fileEndpoint(material.id)}
            loading="lazy"
            className="h-[70vh] min-h-96 w-full rounded-xl border border-slate-200 bg-white"
          />
          <a
            href={fileEndpoint(material.id)}
            target="_blank"
            rel="noreferrer"
            className="inline-block text-sm font-semibold text-blue-800 underline"
          >
            Abrir documento em outra aba
          </a>
        </div>
      )}
    </div>
  );
}

function MaterialCard({ material }: { material: StudentMaterial }) {
  const [articleExpanded, setArticleExpanded] = useState(false);

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="inline-flex rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-900">
            {labelFor(material)}
          </span>
          <h3 className="mt-3 text-lg font-bold text-blue-950">
            {material.title}
          </h3>
          {material.subjectName && (
            <p className="mt-1 text-sm text-slate-500">
              Disciplina: {material.subjectName}
            </p>
          )}
        </div>
      </div>

      {material.description && material.materialType !== "article" && (
        <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">
          {material.description}
        </p>
      )}

      {material.materialType === "video" && (
        <VideoMaterial material={material} />
      )}

      {material.materialType === "pdf" && (
        <DocumentMaterial material={material} />
      )}

      {material.materialType === "article" && (
        <div className="mt-4">
          {material.description && (
            <button
              type="button"
              onClick={() => setArticleExpanded((value) => !value)}
              className="rounded-lg border border-blue-900 px-4 py-2 text-sm font-semibold text-blue-950 hover:bg-blue-50"
            >
              {articleExpanded ? "Recolher descrição" : "Ler resumo"}
            </button>
          )}
          {articleExpanded && material.description && (
            <div className="mt-3 rounded-xl bg-slate-50 p-4 text-sm leading-7 text-slate-700">
              {material.description}
            </div>
          )}
          {material.url && (
            <a
              href={material.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-block text-sm font-semibold text-blue-800 underline"
            >
              Acessar artigo original
            </a>
          )}
        </div>
      )}

      {material.materialType === "external_link" && material.url && (
        <a
          href={material.url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-block rounded-lg bg-blue-950 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900"
        >
          Acessar link externo
        </a>
      )}
    </article>
  );
}

export default function MaterialLibrary({
  materials,
}: {
  materials: StudentMaterial[];
}) {
  const [filter, setFilter] = useState<FilterType>("all");
  const [subject, setSubject] = useState("all");
  const [search, setSearch] = useState("");

  const subjects = useMemo(
    () =>
      [...new Set(materials.map((item) => item.subjectName).filter(
        (value): value is string => Boolean(value),
      ))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [materials],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("pt-BR");
    return materials.filter((material) => {
      const typeMatches =
        filter === "all" ||
        (filter === "book"
          ? material.isBook
          : filter === "pdf"
            ? material.materialType === "pdf" && !material.isBook
            : material.materialType === filter);
      const subjectMatches =
        subject === "all" || material.subjectName === subject;
      const textMatches =
        !term ||
        material.title.toLocaleLowerCase("pt-BR").includes(term) ||
        (material.description ?? "").toLocaleLowerCase("pt-BR").includes(term) ||
        (material.subjectName ?? "").toLocaleLowerCase("pt-BR").includes(term);
      return typeMatches && subjectMatches && textMatches;
    });
  }, [materials, filter, subject, search]);

  return (
    <div className="mt-8">
      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <label className="text-sm font-semibold text-slate-700">
          Buscar material
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Digite o título ou assunto"
            className="mt-1 w-full rounded-lg border border-slate-300 p-3 font-normal"
          />
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Tipo
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value as FilterType)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3"
          >
            {filters.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Disciplina
          <select
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3"
          >
            <option value="all">Todas as disciplinas</option>
            {subjects.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
      </div>

      <p className="mt-5 text-sm text-slate-600" aria-live="polite">
        {filtered.length} {filtered.length === 1 ? "material encontrado" : "materiais encontrados"}
      </p>

      {filtered.length ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {filtered.map((material) => (
            <MaterialCard key={material.id} material={material} />
          ))}
        </div>
      ) : (
        <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">
          {materials.length
            ? "Nenhum material corresponde aos filtros selecionados."
            : "Ainda não há materiais publicados. Volte em breve!"}
        </p>
      )}
    </div>
  );
}
