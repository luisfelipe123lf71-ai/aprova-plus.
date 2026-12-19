import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { ClearActionQuery } from "@/components/clear-action-query";
import ConfirmDeleteButton from "@/components/admin/confirm-delete-button";

function adminRedirect(path: string): never {
  redirect(path, "replace");
}

type Subject = { id: string; name: string };
type Topic = { id: string; subject_id: string; parent_topic_id: string | null; name: string; description: string | null };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function AdminTopicosPage({
  searchParams,
}: {
  searchParams: Promise<{ editar?: string; resultado?: string }>;
}) {
  return (
    <Suspense fallback={<main className="p-8">Carregando tópicos...</main>}>
      <TopicosContent searchParams={searchParams} />
    </Suspense>
  );
}

async function TopicosContent({
  searchParams,
}: {
  searchParams: Promise<{ editar?: string; resultado?: string }>;
}) {
  await connection();
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  if (authError || !authData?.claims) adminRedirect("/login");
  if (authData.claims.app_metadata?.role !== "admin") adminRedirect("/");

  async function saveTopic(formData: FormData) {
    "use server";
    const client = await createClient();
    const { data, error } = await client.auth.getClaims();
    if (error || !data?.claims) adminRedirect("/login");
    if (data.claims.app_metadata?.role !== "admin") adminRedirect("/");

    const id = String(formData.get("id") ?? "").trim();
    const subjectId = String(formData.get("subject_id") ?? "").trim();
    const parentId = String(formData.get("parent_topic_id") ?? "").trim();
    const name = String(formData.get("name") ?? "").trim();
    const description = String(formData.get("description") ?? "").trim();

    if (
      (id && !uuidPattern.test(id)) ||
      !uuidPattern.test(subjectId) ||
      (parentId && !uuidPattern.test(parentId)) ||
      !name || name.length > 150 || description.length > 2000 ||
      (id && parentId === id)
    ) adminRedirect("/admin/topicos?resultado=dados-invalidos");

    const { data: subject, error: subjectError } = await client
      .from("subjects").select("id").eq("id", subjectId).maybeSingle();
    if (subjectError || !subject) adminRedirect("/admin/topicos?resultado=disciplina-invalida");

    const { data: allTopics, error: topicsError } = await client
      .from("topics").select("id, subject_id, parent_topic_id");
    if (topicsError) adminRedirect("/admin/topicos?resultado=erro");

    const topicRows = (allTopics ?? []) as Pick<Topic, "id" | "subject_id" | "parent_topic_id">[];
    if (id && !topicRows.some((topic) => topic.id === id)) {
      adminRedirect("/admin/topicos?resultado=nao-encontrado");
    }

    if (parentId) {
      const parent = topicRows.find((topic) => topic.id === parentId);
      if (!parent || parent.subject_id !== subjectId) {
        adminRedirect("/admin/topicos?resultado=topico-pai-invalido");
      }

      // Walk up the selected parent's ancestry to prevent circular hierarchies.
      const visited = new Set<string>();
      let current: string | null = parentId;
      while (current) {
        if (current === id || visited.has(current)) {
          adminRedirect("/admin/topicos?resultado=ciclo");
        }
        visited.add(current);
        current = topicRows.find((topic) => topic.id === current)?.parent_topic_id ?? null;
      }
    }

    const values = {
      subject_id: subjectId,
      parent_topic_id: parentId || null,
      name,
      description: description || null,
    };

    if (id) {
      const { data: updated, error: updateError } = await client
        .from("topics").update(values).eq("id", id).select("id").maybeSingle();
      if (updateError) adminRedirect("/admin/topicos?resultado=erro");
      if (!updated) adminRedirect("/admin/topicos?resultado=nao-encontrado");
    } else {
      const { error: insertError } = await client.from("topics").insert(values);
      if (insertError) adminRedirect("/admin/topicos?resultado=erro");
    }
    adminRedirect("/admin/topicos?resultado=salvo");
  }

  async function deleteTopic(formData: FormData) {
    "use server";
    const client = await createClient();
    const { data, error } = await client.auth.getClaims();
    if (error || !data?.claims) adminRedirect("/login");
    if (data.claims.app_metadata?.role !== "admin") adminRedirect("/");

    const id = String(formData.get("id") ?? "").trim();
    if (!uuidPattern.test(id)) adminRedirect("/admin/topicos?resultado=dados-invalidos");

    const { data: deleted, error: deleteError } = await client
      .from("topics").delete().eq("id", id).select("id").maybeSingle();
    if (deleteError) adminRedirect("/admin/topicos?resultado=erro-excluir");
    if (!deleted) adminRedirect("/admin/topicos?resultado=nao-encontrado");
    adminRedirect("/admin/topicos?resultado=excluido");
  }

  const params = await searchParams;
  const [
    { data: subjects, error: subjectsError },
    { data: topics, error: topicsError },
  ] = await Promise.all([
    supabase.from("subjects").select("id, name").order("name"),
    supabase.from("topics").select("id, subject_id, parent_topic_id, name, description").order("name"),
  ]);

  const subjectRows = (subjects ?? []) as Subject[];
  const topicRows = (topics ?? []) as Topic[];
  const subjectNames = new Map(subjectRows.map((subject) => [subject.id, subject.name]));
  const topicNames = new Map(topicRows.map((topic) => [topic.id, topic.name]));
  const messages: Record<string, string> = {
    salvo: "Tópico salvo com sucesso.",
    "dados-invalidos": "Confira os campos e selecione uma disciplina válida.",
    "disciplina-invalida": "A disciplina selecionada não foi encontrada.",
    "topico-pai-invalido": "O tópico pai precisa pertencer à mesma disciplina.",
    ciclo: "Essa escolha criaria uma hierarquia circular. Selecione outro tópico pai.",
    "nao-encontrado": "O tópico selecionado não foi encontrado.",
    erro: "Não foi possível salvar o tópico.",
    excluido: "Tópico excluído com sucesso.",
    "erro-excluir": "Não foi possível excluir o tópico porque ele pode ter subtópicos ou estar vinculado a questões.",
  };
  const hasSubjects = subjectRows.length > 0;

  return (
    <main className="min-h-screen bg-slate-100">
      <ClearActionQuery />
      <header className="bg-blue-950 px-6 py-5 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div><p className="text-2xl font-extrabold">Aprova<span className="text-amber-400">+</span></p><p className="mt-1 text-sm text-blue-200">Gerenciamento de tópicos</p></div>
          <Link href="/admin" className="text-sm underline">Voltar ao painel</Link>
        </div>
      </header>
      <section className="mx-auto max-w-6xl space-y-8 px-6 py-10">
        <div><p className="font-bold uppercase tracking-widest text-amber-600">Administração</p><h1 className="mt-2 text-3xl font-extrabold text-blue-950">Tópicos e subtópicos</h1><p className="mt-2 text-slate-600">Organize o conteúdo de cada disciplina em tópicos e subtópicos.</p></div>
        {params.resultado && messages[params.resultado] && <p role="status" className="rounded-xl bg-blue-50 p-4 text-sm text-blue-950">{messages[params.resultado]}</p>}
        {subjectsError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar as disciplinas.</p>}
        {topicsError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar os tópicos.</p>}
        {!hasSubjects && !subjectsError && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">Cadastre pelo menos uma disciplina antes de criar tópicos. <Link href="/admin/disciplinas" className="font-bold underline">Ir para Disciplinas</Link></p>}
        <details className="rounded-2xl bg-white p-6 shadow-sm">
          <summary className="cursor-pointer list-none text-xl font-bold text-blue-950">Cadastrar tópico ou subtópico <span className="float-right text-sm text-blue-700">+</span></summary>
          <form action={saveTopic} className="mt-4 space-y-4">
            <label className="block text-sm font-medium text-slate-700">Disciplina *
              <select name="subject_id" required disabled={!hasSubjects} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
                <option value="" disabled selected>Selecione uma disciplina</option>
                {subjectRows.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">Tópico pai
              <select name="parent_topic_id" className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
                <option value="">Nenhum — criar tópico principal</option>
                {topicRows.map((topic) => <option key={topic.id} value={topic.id}>{subjectNames.get(topic.subject_id) ?? "Disciplina"} · {topic.name}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">Nome do tópico *
              <input name="name" required maxLength={150} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Ex.: Direitos e garantias fundamentais" />
            </label>
            <label className="block text-sm font-medium text-slate-700">Descrição
              <textarea name="description" maxLength={2000} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Descrição opcional" />
            </label>
            <button disabled={!hasSubjects} className="rounded-lg bg-blue-950 px-5 py-3 font-semibold text-white disabled:opacity-50">Cadastrar tópico</button>
          </form>
        </details>
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-blue-950">Tópicos cadastrados ({topicRows.length})</h2>
          {topicsError ? <p className="rounded-xl bg-white p-5 text-slate-600">A lista não pôde ser carregada.</p> : topicRows.length ? <div className="space-y-3">{topicRows.map((topic) => <details key={topic.id} className="rounded-xl bg-white p-5 shadow-sm">
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3">
                <span><span className="text-xs font-semibold uppercase tracking-wide text-amber-700">{subjectNames.get(topic.subject_id) ?? "Disciplina não identificada"}</span><span className="mt-1 block font-bold text-blue-950">{topic.parent_topic_id ? "↳ " : ""}{topic.name}</span>{topic.parent_topic_id && <span className="mt-1 block text-xs text-slate-500">Subtópico de: {topicNames.get(topic.parent_topic_id) ?? "Tópico não identificado"}</span>}{topic.description && <span className="mt-1 block text-sm text-slate-600">{topic.description}</span>}</span>
                <span className="rounded-lg border border-blue-900 px-4 py-2 text-sm font-semibold text-blue-950">Editar</span>
              </summary>
              <form action={saveTopic} className="mt-4 space-y-4 rounded-xl bg-slate-50 p-4">
                <input type="hidden" name="id" value={topic.id} />
                <label className="block text-sm font-medium text-slate-700">Disciplina *
                  <select name="subject_id" required defaultValue={topic.subject_id} disabled={!hasSubjects} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
                    {subjectRows.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
                  </select>
                </label>
                <label className="block text-sm font-medium text-slate-700">Tópico pai
                  <select name="parent_topic_id" defaultValue={topic.parent_topic_id ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
                    <option value="">Nenhum — criar tópico principal</option>
                    {topicRows.filter((candidate) => candidate.id !== topic.id).map((candidate) => <option key={candidate.id} value={candidate.id}>{subjectNames.get(candidate.subject_id) ?? "Disciplina"} · {candidate.name}</option>)}
                  </select>
                </label>
                <label className="block text-sm font-medium text-slate-700">Nome do tópico *
                  <input name="name" required maxLength={150} defaultValue={topic.name} className="mt-1 w-full rounded-lg border border-slate-300 p-3" />
                </label>
                <label className="block text-sm font-medium text-slate-700">Descrição
                  <textarea name="description" maxLength={2000} rows={3} defaultValue={topic.description ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 p-3" />
                </label>
                <button disabled={!hasSubjects} className="rounded-lg bg-blue-950 px-5 py-3 font-semibold text-white">Salvar alterações</button>
              </form>
              <form action={deleteTopic} className="mt-3 flex justify-end">
                <input type="hidden" name="id" value={topic.id} />
                <ConfirmDeleteButton />
              </form>
            </details>)}</div> : <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">Nenhum tópico cadastrado.</p>}
        </section>
      </section>
    </main>
  );
}
