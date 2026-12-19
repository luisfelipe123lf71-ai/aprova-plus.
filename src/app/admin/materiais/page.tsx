import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { ClearActionQuery } from "@/components/clear-action-query";
import MaterialForm from "./material-form";
import ConfirmDeleteButton from "@/components/admin/confirm-delete-button";

function adminRedirect(path: string): never {
  redirect(path, "replace");
}

type Row = { id: string; [key: string]: unknown };
type Material = {
  id: string;
  subject_id: string | null;
  topic_id: string | null;
  title: string;
  material_type: "article" | "pdf" | "video" | "external_link";
  description: string | null;
  url: string | null;
  storage_path: string | null;
  is_published: boolean;
};

const BUCKET = "aprova-materiais";
const bookPrefix = "Livro digital: ";
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validHttpsUrl(value: string): boolean {
  if (!value) return false;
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

function kindOf(material: Material): "pdf" | "book" | "article" | "video" | "external_link" {
  if (material.material_type === "pdf" && material.title.startsWith(bookPrefix)) return "book";
  return material.material_type;
}

function displayTitle(material: Material): string {
  return material.title.startsWith(bookPrefix) ? material.title.slice(bookPrefix.length) : material.title;
}

function typeLabel(material: Material): string {
  if (material.material_type === "pdf") return material.title.startsWith(bookPrefix) ? "Livro digital" : "PDF";
  if (material.material_type === "article") return "Artigo";
  if (material.material_type === "video") return "Vídeo";
  return "Link externo";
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
  if (authError || !authData?.claims) adminRedirect("/login");
  if (authData.claims.app_metadata?.role !== "admin") adminRedirect("/");

  const params = await searchParams;
  const [
    { data: materials, error: materialsError },
    { data: subjects, error: subjectsError },
    { data: topics, error: topicsError },
  ] = await Promise.all([
    supabase.from("materials")
      .select("id, subject_id, topic_id, title, material_type, description, url, storage_path, is_published")
      .order("created_at", { ascending: false }),
    supabase.from("subjects").select("id, name").order("name"),
    supabase.from("topics").select("id, subject_id, name").order("name"),
  ]);

  async function saveMaterial(formData: FormData) {
    "use server";
    const client = await createClient();
    const { data: claimsData, error: claimsError } = await client.auth.getClaims();
    if (claimsError || !claimsData?.claims) adminRedirect("/login");
    if (claimsData.claims.app_metadata?.role !== "admin") adminRedirect("/");

    const id = String(formData.get("id") ?? "").trim();
    const submittedTitle = String(formData.get("title") ?? "").trim();
    const kind = String(formData.get("material_kind") ?? "");
    const description = String(formData.get("description") ?? "").trim();
    const subjectId = String(formData.get("subject_id") ?? "").trim();
    const topicId = String(formData.get("topic_id") ?? "").trim();
    const isPublished = String(formData.get("is_published") ?? "false") === "true";
    const submittedMethod = String(formData.get("delivery_method") ?? "");
    const method = submittedMethod || (kind === "pdf" ? "file" : kind === "article" || kind === "external_link" ? "link" : "");
    const url = String(formData.get("url") ?? "").trim();
    const uploadedPath = String(formData.get("uploaded_path") ?? "").trim();

    const validKinds = ["article", "pdf", "book", "video", "external_link"];
    if (
      (id && !uuidPattern.test(id)) ||
      !submittedTitle ||
      submittedTitle.length > 200 ||
      !validKinds.includes(kind) ||
      description.length > 5000 ||
      (subjectId && !uuidPattern.test(subjectId)) ||
      (topicId && !uuidPattern.test(topicId)) ||
      (topicId && !subjectId) ||
      (uploadedPath && (!uploadedPath.startsWith("materials/") || uploadedPath.length > 300))
    ) adminRedirect("/admin/materiais?resultado=dados-invalidos");

    const linkOnly = kind === "article" || kind === "external_link";
    const fileOnly = kind === "pdf";
    if (
      (linkOnly && method !== "link") ||
      (fileOnly && method !== "file") ||
      (!linkOnly && !fileOnly && method !== "link" && method !== "file") ||
      (method === "link" && !validHttpsUrl(url)) ||
      (method === "file" && !!url)
    ) adminRedirect("/admin/materiais?resultado=dados-invalidos");

    if (topicId) {
      const { data: topic, error: topicError } = await client.from("topics")
        .select("id").eq("id", topicId).eq("subject_id", subjectId).maybeSingle();
      if (topicError || !topic) adminRedirect("/admin/materiais?resultado=topico-invalido");
    }

    const materialType = kind === "book" ? "pdf" : kind;
    let oldStoragePath: string | null = null;
    if (id) {
      const { data: existing, error: existingError } = await client.from("materials")
        .select("storage_path").eq("id", id).maybeSingle();
      if (existingError || !existing) adminRedirect("/admin/materiais?resultado=nao-encontrado");
      oldStoragePath = existing.storage_path;
    }

    if (method === "file" && !uploadedPath && !oldStoragePath) {
      adminRedirect("/admin/materiais?resultado=arquivo-obrigatorio");
    }
    if (method !== "file" && uploadedPath) {
      adminRedirect("/admin/materiais?resultado=dados-invalidos");
    }

    if (uploadedPath) {
      const { data: verifiedFile, error: verifyError } = await client.storage
        .from(BUCKET).createSignedUrl(uploadedPath, 60);
      if (verifyError || !verifiedFile?.signedUrl) {
        adminRedirect("/admin/materiais?resultado=erro-upload");
      }
    }

    const newStoragePath = method === "file" ? uploadedPath || oldStoragePath : null;

    const title = kind === "book"
      ? bookPrefix + submittedTitle.replace(/^Livro digital:\\s*/i, "")
      : submittedTitle.replace(/^Livro digital:\\s*/i, "");
    const values = {
      title,
      material_type: materialType,
      description: description || null,
      url: method === "link" ? url : null,
      storage_path: newStoragePath,
      subject_id: subjectId || null,
      topic_id: topicId || null,
      is_published: isPublished,
    };

    if (id) {
      const { data: updated, error: updateError } = await client.from("materials")
        .update(values).eq("id", id).select("id").maybeSingle();
      if (updateError || !updated) {
        if (uploadedPath) await client.storage.from(BUCKET).remove([uploadedPath]);
        adminRedirect("/admin/materiais?resultado=erro");
      }
    } else {
      const { error: insertError } = await client.from("materials").insert(values);
      if (insertError) {
        if (uploadedPath) await client.storage.from(BUCKET).remove([uploadedPath]);
        adminRedirect("/admin/materiais?resultado=erro");
      }
    }

    if (oldStoragePath && oldStoragePath !== newStoragePath) {
      await client.storage.from(BUCKET).remove([oldStoragePath]);
    }
    adminRedirect("/admin/materiais?resultado=salvo");
  }

  async function deleteMaterial(formData: FormData) {
    "use server";
    const client = await createClient();
    const { data: claimsData, error: claimsError } = await client.auth.getClaims();
    if (claimsError || !claimsData?.claims) adminRedirect("/login");
    if (claimsData.claims.app_metadata?.role !== "admin") adminRedirect("/");
    const id = String(formData.get("id") ?? "").trim();
    if (!uuidPattern.test(id)) adminRedirect("/admin/materiais?resultado=dados-invalidos");
    const { data: existing, error: readError } = await client.from("materials")
      .select("storage_path").eq("id", id).maybeSingle();
    if (readError || !existing) adminRedirect("/admin/materiais?resultado=nao-encontrado");
    const { error } = await client.from("materials").delete().eq("id", id);
    if (error) adminRedirect("/admin/materiais?resultado=erro-excluir");
    if (existing.storage_path) await client.storage.from(BUCKET).remove([existing.storage_path]);
    adminRedirect("/admin/materiais?resultado=excluido");
  }

  const materialRows = (materials ?? []) as Material[];
  const signedMaterials = await Promise.all(materialRows.map(async (material) => {
    if (!material.storage_path) return { material, fileUrl: null as string | null };
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(material.storage_path, 60 * 60);
    return { material, fileUrl: data?.signedUrl ?? null };
  }));

  const messages: Record<string, string> = {
    salvo: "Material salvo com sucesso.",
    excluido: "Material excluído.",
    "dados-invalidos": "Confira os campos. O link deve usar HTTPS e a forma de envio precisa corresponder ao tipo.",
    "topico-invalido": "O tópico selecionado não pertence à disciplina escolhida.",
    "nao-encontrado": "O material que você tentou editar não foi encontrado.",
    "arquivo-invalido": "Arquivo inválido. Envie PDF ou vídeo MP4, WebM ou MOV de até 50 MB.",
    "arquivo-obrigatorio": "Selecione um arquivo para cadastrar este material.",
    "erro-upload": "Não foi possível enviar o arquivo. Verifique o formato e o tamanho.",
    erro: "Não foi possível salvar o material.",
    "erro-excluir": "Não foi possível excluir o material.",
  };
  const message = params.resultado ? messages[params.resultado] : undefined;

  return (
    <main className="min-h-screen bg-slate-100">
      <ClearActionQuery />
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

        <details className="rounded-2xl bg-white p-6 shadow-sm">
          <summary className="cursor-pointer list-none text-xl font-bold text-blue-950">Cadastrar material <span className="float-right text-sm text-blue-700">+</span></summary>
          <div className="mt-4">
            <MaterialForm
              action={saveMaterial}
              subjects={(subjects ?? []) as { id: string; name: string }[]}
              topics={(topics ?? []) as { id: string; subject_id: string; name: string }[]}
              selected={null}
            />
          </div>
        </details>

        <section className="space-y-4">
          <h2 className="text-xl font-bold text-blue-950">Materiais cadastrados</h2>
          {materialsError ? (
            <p className="rounded-xl bg-white p-5 text-slate-600">A lista de materiais não pôde ser carregada.</p>
          ) : signedMaterials.length ? (
            <div className="space-y-3">
              {signedMaterials.map(({ material, fileUrl }) => (
                <article key={material.id} className="rounded-xl bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-blue-950">{displayTitle(material)}</p>
                      <p className="mt-2 text-xs text-slate-500">{typeLabel(material)} · {material.is_published ? "Publicado" : "Rascunho"}</p>
                      {material.url && <a href={material.url} target="_blank" rel="noreferrer" className="mt-2 inline-block break-all text-sm text-blue-800 underline">Abrir link</a>}
                      {fileUrl && <a href={fileUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block break-all text-sm text-blue-800 underline">Abrir arquivo enviado</a>}
                      {material.storage_path && !fileUrl && <p className="mt-2 text-xs text-red-700">Arquivo armazenado, mas não foi possível gerar o link temporário.</p>}
                    </div>
                    <div className="flex gap-2">
                      <details className="min-w-0 flex-1">
                        <summary className="cursor-pointer list-none rounded-lg border border-blue-900 px-4 py-2 text-center text-sm font-semibold text-blue-950">Editar</summary>
                        <div className="mt-4">
                          <MaterialForm
                            action={saveMaterial}
                    subjects={(subjects ?? []) as { id: string; name: string }[]}
                    topics={(topics ?? []) as { id: string; subject_id: string; name: string }[]}
                    selected={{
                      id: material.id,
                      title: displayTitle(material),
                      description: material.description,
                      material_kind: kindOf(material),
                      url: material.url,
                      storage_path: material.storage_path,
                      subject_id: material.subject_id,
                      topic_id: material.topic_id,
                      is_published: material.is_published,
                    }}
                          />
                        </div>
                      </details>
                      <form action={deleteMaterial}>
                        <input type="hidden" name="id" value={material.id} />
                        <ConfirmDeleteButton />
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
