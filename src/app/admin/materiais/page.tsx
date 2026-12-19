import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

type Row = { id: string; [key: string]: unknown };
type Material = {
  id: string;
  subject_id: string | null;
  topic_id: string | null;
  title: string;
  material_type: "article" | "pdf" | "video" | "external_link";
  description: string | null;
  url: string | null;
  is_published: boolean;
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bookPrefix = "Livro digital: ";

function validHttpsUrl(value: string): boolean {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

function valueOf(row: Row | null | undefined, key: string): string {
  const value = row?.[key];
  return typeof value === "string" ? value : "";
}

export default function AdminMateriaisPage({
  searchParams,
}: {
  searchParams: Promise<{ editar?: string; resultado?: string }>;
}) {
  return (
    <Suspense fallback={<main className="p-8">Carregando materiais...</main>}>
      <MateriaisContent searchParams={searchParams} />
    </Suspense>
  );
}

async function MateriaisContent({
  searchParams,
}: {
  searchParams: Promise<{ editar?: string; resultado?: string }>;
}) {
  await connection();
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  if (authError || !authData?.claims) redirect("/login");
  if (authData.claims.app_metadata?.role !== "admin") redirect("/");

  const params = await searchParams;
  const [
    { data: materials, error: materialsError },
    { data: subjects, error: subjectsError },
    { data: topics, error: topicsError },
  ] = await Promise.all([
    supabase
      .from("materials")
      .select("id, subject_id, topic_id, title, material_type, description, url, is_published")
      .order("created_at", { ascending: false }),
    supabase.from("subjects").select("id, name").order("name"),
    supabase.from("topics").select("id, subject_id, name").order("name"),
  ]);

  async function saveMaterial(formData: FormData) {
    "use server";
    const client = await createClient();
    const { data: claimsData, error: claimsError } = await client.auth.getClaims();
    if (claimsError || !claimsData?.claims) redirect("/login");
    if (claimsData.claims.app_metadata?.role !== "admin") redirect("/");

    const id = String(formData.get("id") ?? "").trim();
    const submittedTitle = String(formData.get("title") ?? "").trim();
    const kind = String(formData.get("material_kind") ?? "");
    const description = String(formData.get("description") ?? "").trim();
    const url = String(formData.get("url") ?? "").trim();
    const subjectId = String(formData.get("subject_id") ?? "").trim();
    const topicId = String(formData.get("topic_id") ?? "").trim();
    const isPublished = String(formData.get("is_published") ?? "false") === "true";

    const validKinds = ["article", "pdf", "book", "video", "external_link"];
    if (
      (id && !uuidPattern.test(id)) ||
      !submittedTitle ||
      submittedTitle.length > 200 ||
      !validKinds.includes(kind) ||
      description.length > 5000 ||
      !validHttpsUrl(url) ||
      (subjectId && !uuidPattern.test(subjectId)) ||
      (topicId && !uuidPattern.test(topicId)) ||
      (topicId && !subjectId)
    ) redirect("/admin/materiais?resultado=dados-invalidos");

    if (topicId) {
      const { data: topic, error: topicError } = await client
        .from("topics")
        .select("id")
        .eq("id", topicId)
        .eq("subject_id", subjectId)
        .maybeSingle();
      if (topicError || !topic) redirect("/admin/materiais?resultado=topico-invalido");
    }

    const title = kind === "book"
      ? bookPrefix + submittedTitle.replace(/^Livro digital:\\s*/i, "")
      : submittedTitle.replace(/^Livro digital:\\s*/i, "");
    const materialType = kind === "book" ? "pdf" : kind;

    const values = {
      title,
      material_type: materialType,
      description: description || null,
      url: url || null,
      subject_id: subjectId || null,
      topic_id: topicId || null,
      is_published: isPublished,
    };

    if (id) {
      const { data: updated, error: updateError } = await client
        .from("materials")
        .update(values)
        .eq("id", id)
        .select("id")
        .maybeSingle();
      if (updateError) redirect("/admin/materiais?resultado=erro");
      if (!updated) redirect("/admin/materiais?resultado=nao-encontrado");
    } else {
      const { error: insertError } = await client.from("materials").insert(values);
      if (insertError) redirect("/admin/materiais?resultado=erro");
    }

    redirect("/admin/materiais?resultado=salvo");
  }

  async function deleteMaterial(formData: FormData) {
    "use server";
    const client = await createClient();
    const { data: claimsData, error: claimsError } = await client.auth.getClaims();
    if (claimsError || !claimsData?.claims) redirect("/login");
    if (claimsData.claims.app_metadata?.role !== "admin") redirect("/");
    const id = String(formData.get("id") ?? "").trim();
    if (!uuidPattern.test(id)) redirect("/admin/materiais?resultado=dados-invalidos");
    const { error } = await client.from("materials").delete().eq("id", id);
    if (error) redirect("/admin/materiais?resultado=erro-excluir");
    redirect("/admin/materiais?resultado=excluido");
  }

  const selectedId = params.editar && uuidPattern.test(params.editar) ? params.editar : "";
  const selected = ((materials ?? []) as Material[]).find((item) => item.id === selectedId);
  const selectedIsBook = selected?.material_type === "pdf" && selected.title.startsWith(bookPrefix);
  const selectedTitle = selectedIsBook ? selected!.title.slice(bookPrefix.length) : selected?.title ?? "";

  const messages: Record<string, string> = {
    salvo: "Material salvo com sucesso.",
    excluido: "Material excluído.",
    "dados-invalidos": "Confira os campos. O título é obrigatório e os links devem usar HTTPS.",
    "topico-invalido": "O tópico selecionado não pertence à disciplina escolhida.",
    "nao-encontrado": "O material que você tentou editar não foi encontrado.",
    erro: "Não foi possível salvar o material.",
    "erro-excluir": "Não foi possível excluir o material.",
  };
  const message = params.resultado ? messages[params.resultado] : undefined;

  function selectOptions(
    name: "subject_id" | "topic_id",
    label: string,
    rows: Row[],
    selectedValue: string,
  ) {
    return (
      <label className="block text-sm font-semibold text-slate-700">
        {label}
        <select name={name} defaultValue={selectedValue} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
          <option value="">Não informado</option>
          {rows.map((row) => (
            <option key={row.id} value={row.id}>
              {valueOf(row, "name")}
            </option>
          ))}
        </select>
      </label>
    );
  }

  function materialKind(material: Material): string {
    if (material.material_type === "pdf" && material.title.startsWith(bookPrefix)) return "book";
    return material.material_type;
  }

  function displayTitle(material: Material): string {
    return material.title.startsWith(bookPrefix) ? material.title.slice(bookPrefix.length) : material.title;
  }

  function typeLabel(material: Material): string {
    if (material.material_type === "pdf") return material.title.startsWith(bookPrefix) ? "Livro digital (PDF)" : "PDF";
    if (material.material_type === "article") return "Artigo";
    if (material.material_type === "video") return "Vídeo";
    return "Link externo";
  }

  return (
    <main className="min-h-screen bg-slate-100">
      <header className="bg-blue-950 px-6 py-5 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div>
            <p className="text-2xl font-extrabold">Aprova<span className="text-amber-400">+</span></p>
            <p className="mt-1 text-sm text-blue-200">Gerenciamento de materiais</p>
          </div>
          <Link href="/admin" className="text-sm font-semibold underline">Voltar ao painel</Link>
        </div>
      </header>

      <section className="mx-auto max-w-6xl space-y-8 px-6 py-10">
        <div>
          <p className="font-bold uppercase tracking-widest text-amber-600">Administração</p>
          <h1 className="mt-2 text-3xl font-extrabold text-blue-950">Materiais de estudo</h1>
          <p className="mt-2 text-slate-600">Cadastre PDFs, livros digitais, artigos, vídeos e links de apoio aos alunos.</p>
        </div>

        {message && <p role="status" className="rounded-xl bg-blue-50 p-4 text-sm text-blue-950">{message}</p>}
        {materialsError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar os materiais.</p>}
        {(subjectsError || topicsError) && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Não foi possível carregar todas as disciplinas e tópicos.</p>}

        <form action={saveMaterial} className="space-y-5 rounded-2xl bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-blue-950">{selected ? "Editar material" : "Cadastrar material"}</h2>
            {selected && <Link href="/admin/materiais" className="text-sm font-semibold text-blue-800 underline">Cancelar edição</Link>}
          </div>
          {selected && <input type="hidden" name="id" value={selected.id} />}

          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-sm font-semibold text-slate-700">Tipo de material *
              <select name="material_kind" required defaultValue={selected ? materialKind(selected) : "pdf"} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
                <option value="pdf">PDF</option>
                <option value="book">Livro digital (PDF)</option>
                <option value="article">Artigo</option>
                <option value="video">Vídeo</option>
                <option value="external_link">Link externo</option>
              </select>
            </label>
            <label className="block text-sm font-semibold text-slate-700">Título *
              <input name="title" required maxLength={200} defaultValue={selectedTitle} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Ex.: Matemática básica — revisão" />
            </label>
          </div>

          <label className="block text-sm font-semibold text-slate-700">Descrição
            <textarea name="description" maxLength={5000} rows={3} defaultValue={selected?.description ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Explique brevemente o conteúdo e como ele ajuda nos estudos." />
          </label>

          <label className="block text-sm font-semibold text-slate-700">Link do material (HTTPS)
            <input name="url" type="url" defaultValue={selected?.url ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="https://..." />
          </label>
          <p className="text-xs text-slate-500">Nesta etapa, os materiais são cadastrados por link. Para livros e PDFs, use somente arquivos de domínio público, licenciados ou cuja distribuição esteja autorizada. O tipo “Livro digital” é identificado no título, sem alteração no banco de dados.</p>

          <div className="grid gap-4 md:grid-cols-2">
            {selectOptions("subject_id", "Disciplina", (subjects ?? []) as Row[], selected?.subject_id ?? "")}
            {selectOptions("topic_id", "Tópico", (topics ?? []) as Row[], selected?.topic_id ?? "")}
          </div>
          <p className="text-xs text-slate-500">O tópico selecionado deve pertencer à disciplina escolhida.</p>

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

        <section className="space-y-4">
          <h2 className="text-xl font-bold text-blue-950">Materiais cadastrados</h2>
          {materialsError ? (
            <p className="rounded-xl bg-white p-5 text-slate-600">A lista de materiais não pôde ser carregada.</p>
          ) : materials?.length ? (
            <div className="space-y-3">
              {(materials as Material[]).map((material) => (
                <article key={material.id} className="rounded-xl bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-blue-950">{displayTitle(material)}</p>
                      <p className="mt-2 text-xs text-slate-500">
                        {typeLabel(material)} · {material.is_published ? "Publicado" : "Rascunho"}
                      </p>
                      {material.url && <a href={material.url} target="_blank" rel="noreferrer" className="mt-2 inline-block break-all text-sm text-blue-800 underline">Abrir material</a>}
                    </div>
                    <div className="flex gap-2">
                      <Link href={`/admin/materiais?editar=${material.id}`} className="rounded-lg border border-blue-900 px-4 py-2 text-sm font-semibold text-blue-950">Editar</Link>
                      <form action={deleteMaterial}>
                        <input type="hidden" name="id" value={material.id} />
                        <button className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700" formAction={deleteMaterial}>Excluir</button>
                      </form>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">Nenhum material cadastrado.</p>
          )}
        </section>
      </section>
    </main>
  );
}
