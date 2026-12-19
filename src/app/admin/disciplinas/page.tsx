import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { ClearActionQuery } from "@/components/clear-action-query";

function adminRedirect(path: string): never {
  redirect(path, "replace");
}

type Subject = { id: string; name: string; description: string | null };
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function AdminDisciplinasPage({
  searchParams,
}: {
  searchParams: Promise<{ editar?: string; resultado?: string }>;
}) {
  return (
    <Suspense fallback={<main className="p-8">Carregando disciplinas...</main>}>
      <DisciplinasContent searchParams={searchParams} />
    </Suspense>
  );
}

async function DisciplinasContent({
  searchParams,
}: {
  searchParams: Promise<{ editar?: string; resultado?: string }>;
}) {
  await connection();
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  if (authError || !authData?.claims) adminRedirect("/login");
  if (authData.claims.app_metadata?.role !== "admin") adminRedirect("/");

  async function saveSubject(formData: FormData) {
    "use server";
    const client = await createClient();
    const { data, error } = await client.auth.getClaims();
    if (error || !data?.claims) adminRedirect("/login");
    if (data.claims.app_metadata?.role !== "admin") adminRedirect("/");

    const id = String(formData.get("id") ?? "").trim();
    const name = String(formData.get("name") ?? "").trim();
    const description = String(formData.get("description") ?? "").trim();
    if ((id && !uuidPattern.test(id)) || !name || name.length > 150 || description.length > 2000) {
      adminRedirect("/admin/disciplinas?resultado=dados-invalidos");
    }

    const values = { name, description: description || null };
    if (id) {
      const { data: updated, error: updateError } = await client
        .from("subjects").update(values).eq("id", id).select("id").maybeSingle();
      if (updateError) adminRedirect("/admin/disciplinas?resultado=erro");
      if (!updated) adminRedirect("/admin/disciplinas?resultado=nao-encontrada");
    } else {
      const { error: insertError } = await client.from("subjects").insert(values);
      if (insertError) adminRedirect("/admin/disciplinas?resultado=erro");
    }
    adminRedirect("/admin/disciplinas?resultado=salvo");
  }

  const params = await searchParams;
  const { data: subjects, error } = await supabase
    .from("subjects").select("id, name, description").order("name");
  const rows = (subjects ?? []) as Subject[];
  const selectedId = params.editar && uuidPattern.test(params.editar) ? params.editar : "";
  let selected: Subject | undefined;
  if (selectedId) {
    const { data: selectedSubject, error: selectedError } = await supabase
      .from("subjects")
      .select("id, name, description")
      .eq("id", selectedId)
      .maybeSingle();
    if (!selectedError && selectedSubject) selected = selectedSubject as Subject;
  }
  const messages: Record<string, string> = {
    salvo: "Disciplina salva com sucesso.",
    "dados-invalidos": "Informe um nome válido. A descrição pode ter até 2.000 caracteres.",
    "nao-encontrada": "A disciplina selecionada não foi encontrada.",
    erro: "Não foi possível salvar a disciplina. Verifique se já existe uma disciplina com esse nome.",
  };

  return (
    <main className="min-h-screen bg-slate-100">
      <ClearActionQuery />
      <header className="bg-blue-950 px-6 py-5 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div><p className="text-2xl font-extrabold">Aprova<span className="text-amber-400">+</span></p><p className="mt-1 text-sm text-blue-200">Gerenciamento de disciplinas</p></div>
          <Link href="/admin" className="text-sm underline">Voltar ao painel</Link>
        </div>
      </header>
      <section className="mx-auto max-w-6xl space-y-8 px-6 py-10">
        <div><p className="font-bold uppercase tracking-widest text-amber-600">Administração</p><h1 className="mt-2 text-3xl font-extrabold text-blue-950">Disciplinas</h1><p className="mt-2 text-slate-600">Cadastre as matérias que serão usadas nas questões, materiais e mapas de estudo.</p></div>
        {params.resultado && messages[params.resultado] && <p role="status" className="rounded-xl bg-blue-50 p-4 text-sm text-blue-950">{messages[params.resultado]}</p>}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar as disciplinas.</p>}
        <form action={saveSubject} className="space-y-4 rounded-2xl bg-white p-6 shadow-sm">
          <h2 className="text-xl font-bold text-blue-950">{selected ? "Editar disciplina" : "Cadastrar disciplina"}</h2>
          {selected && <input type="hidden" name="id" value={selected.id} />}
          <label className="block text-sm font-medium text-slate-700">Nome da disciplina *
            <input name="name" required maxLength={150} defaultValue={selected?.name ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Ex.: Direito Constitucional" />
          </label>
          <label className="block text-sm font-medium text-slate-700">Descrição
            <textarea name="description" maxLength={2000} rows={3} defaultValue={selected?.description ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Descrição opcional da disciplina" />
          </label>
          <div className="flex flex-wrap gap-3"><button className="rounded-lg bg-blue-950 px-5 py-3 font-semibold text-white">{selected ? "Salvar alterações" : "Cadastrar disciplina"}</button>{selected && <Link href="/admin/disciplinas" className="rounded-lg border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700">Cancelar edição</Link>}</div>
        </form>
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-blue-950">Disciplinas cadastradas ({rows.length})</h2>
          {error ? <p className="rounded-xl bg-white p-5 text-slate-600">A lista não pôde ser carregada.</p> : rows.length ? <div className="space-y-3">{rows.map((subject) => <article key={subject.id} className="flex flex-wrap items-start justify-between gap-4 rounded-xl bg-white p-5 shadow-sm"><div><h3 className="font-bold text-blue-950">{subject.name}</h3>{subject.description && <p className="mt-1 text-sm text-slate-600">{subject.description}</p>}</div><a href={`/admin/disciplinas?editar=${subject.id}`} className="rounded-lg border border-blue-900 px-4 py-2 text-sm font-semibold text-blue-950">Editar</a></article>)}</div> : <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">Nenhuma disciplina cadastrada. Use o formulário acima para começar.</p>}
        </section>
      </section>
    </main>
  );
}
