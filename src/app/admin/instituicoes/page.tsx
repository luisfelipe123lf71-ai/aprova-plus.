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

type Institution = {
  id: string;
  name: string;
  acronym: string | null;
  website_url: string | null;
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validHttpsUrl(value: string): boolean {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

export default function AdminInstituicoesPage({
  searchParams,
}: {
  searchParams: Promise<{ resultado?: string }>;
}) {
  return (
    <Suspense fallback={<main className="p-8">Carregando instituições...</main>}>
      <InstituicoesContent searchParams={searchParams} />
    </Suspense>
  );
}

async function InstituicoesContent({
  searchParams,
}: {
  searchParams: Promise<{ resultado?: string }>;
}) {
  await connection();
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  if (authError || !authData?.claims) adminRedirect("/login");
  if (authData.claims.app_metadata?.role !== "admin") adminRedirect("/");

  const params = await searchParams;
  const { data, error } = await supabase
    .from("institutions")
    .select("id, name, acronym, website_url")
    .order("name", { ascending: true });

  async function saveInstitution(formData: FormData) {
    "use server";
    const client = await createClient();
    const { data: claimsData, error: claimsError } = await client.auth.getClaims();
    if (claimsError || !claimsData?.claims) adminRedirect("/login");
    if (claimsData.claims.app_metadata?.role !== "admin") adminRedirect("/");

    const id = String(formData.get("id") ?? "").trim();
    const name = String(formData.get("name") ?? "").trim();
    const acronym = String(formData.get("acronym") ?? "").trim();
    const websiteUrl = String(formData.get("website_url") ?? "").trim();

    if (
      !name || name.length > 200 || acronym.length > 40 ||
      (id && !uuidPattern.test(id)) || !validHttpsUrl(websiteUrl)
    ) adminRedirect("/admin/instituicoes?resultado=dados-invalidos");

    const values = {
      name,
      acronym: acronym || null,
      website_url: websiteUrl || null,
    };

    if (id) {
      const { data: updated, error: updateError } = await client
        .from("institutions")
        .update(values)
        .eq("id", id)
        .select("id")
        .maybeSingle();
      if (updateError) adminRedirect("/admin/instituicoes?resultado=erro");
      if (!updated) adminRedirect("/admin/instituicoes?resultado=nao-encontrado");
    } else {
      const { error: insertError } = await client.from("institutions").insert(values);
      if (insertError) adminRedirect("/admin/instituicoes?resultado=erro");
    }

    adminRedirect("/admin/instituicoes?resultado=salvo");
  }

  async function deleteInstitution(formData: FormData) {
    "use server";
    const client = await createClient();
    const { data, error } = await client.auth.getClaims();
    if (error || !data?.claims) adminRedirect("/login");
    if (data.claims.app_metadata?.role !== "admin") adminRedirect("/");

    const id = String(formData.get("id") ?? "").trim();
    if (!uuidPattern.test(id)) adminRedirect("/admin/instituicoes?resultado=dados-invalidos");

    const { data: deleted, error: deleteError } = await client
      .from("institutions").delete().eq("id", id).select("id").maybeSingle();
    if (deleteError) adminRedirect("/admin/instituicoes?resultado=erro-excluir");
    if (!deleted) adminRedirect("/admin/instituicoes?resultado=nao-encontrada");
    adminRedirect("/admin/instituicoes?resultado=excluida");
  }

  const messages: Record<string, string> = {
    salvo: "Instituição salva com sucesso.",
    "dados-invalidos": "Confira os campos. Nome é obrigatório e o endereço deve usar HTTPS.",
    "nao-encontrado": "A instituição que você tentou editar não foi encontrada.",
    erro: "Não foi possível salvar. Verifique se já existe uma instituição com esse nome.",
    excluida: "Instituição excluída com sucesso.",
    "erro-excluir": "Não foi possível excluir a instituição porque ela pode estar vinculada a concursos.",
  };
  const message = params.resultado ? messages[params.resultado] : undefined;

  return (
    <main className="min-h-screen bg-slate-100">
      <ClearActionQuery />
      <header className="bg-blue-950 px-6 py-5 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div>
            <p className="text-2xl font-extrabold">Aprova<span className="text-amber-400">+</span></p>
            <p className="mt-1 text-sm text-blue-200">Gerenciamento de instituições</p>
          </div>
          <Link href="/admin" className="text-sm underline">Voltar ao painel</Link>
        </div>
      </header>
      <section className="mx-auto max-w-6xl space-y-8 px-6 py-10">
        <div>
          <h1 className="text-3xl font-extrabold text-blue-950">Instituições</h1>
          <p className="mt-2 text-slate-600">Cadastre e atualize órgãos e instituições dos concursos.</p>
        </div>
        {message && <p role="status" className="rounded-xl bg-blue-50 p-4 text-sm text-blue-950">{message}</p>}
        {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar as instituições.</p>}

        <form action={saveInstitution} className="space-y-4 rounded-2xl bg-white p-6 shadow-sm">
          <h2 className="text-xl font-bold text-blue-950">Cadastrar instituição</h2>
          <input type="hidden" name="id" value="" />
          <label className="block text-sm font-medium text-slate-700">Nome *
            <input name="name" required maxLength={200} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Ex.: Instituto Nacional do Seguro Social" />
          </label>
          <label className="block text-sm font-medium text-slate-700">Sigla
            <input name="acronym" maxLength={40} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Ex.: INSS" />
          </label>
          <label className="block text-sm font-medium text-slate-700">Site oficial (HTTPS)
            <input name="website_url" type="url" className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="https://www.gov.br" />
          </label>
          <button className="rounded-lg bg-blue-950 px-5 py-3 font-semibold text-white">Cadastrar instituição</button>
        </form>

        <div className="rounded-2xl bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-xl font-bold text-blue-950">Instituições cadastradas</h2>
          {!error && (!data || data.length === 0) && <p className="text-sm text-slate-600">Nenhuma instituição cadastrada.</p>}
          <div className="space-y-4">
            {((data ?? []) as Institution[]).map((institution) => (
              <details key={institution.id} className="border-t border-slate-200 pt-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg p-2 font-semibold text-blue-950 hover:bg-slate-50">
                  <span>${institution.name}</span><span className="text-sm text-blue-700">Editar ⌄</span>
                </summary>
                <form action={saveInstitution} className="mt-3 grid gap-3 rounded-xl bg-slate-50 p-4 md:grid-cols-4">
                <input type="hidden" name="id" value={institution.id} />
                <label className="text-sm text-slate-700">Nome
                  <input name="name" required maxLength={200} defaultValue={institution.name} className="mt-1 w-full rounded-lg border border-slate-300 p-2" />
                </label>
                <label className="text-sm text-slate-700">Sigla
                  <input name="acronym" maxLength={40} defaultValue={institution.acronym ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 p-2" />
                </label>
                <label className="text-sm text-slate-700">Site oficial
                  <input name="website_url" type="url" defaultValue={institution.website_url ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 p-2" />
                </label>
                <div className="flex items-end"><button className="w-full rounded-lg bg-blue-950 px-4 py-2 font-semibold text-white">Salvar edição</button></div>
                </form>
                <form action={deleteInstitution} className="mt-3 flex justify-end">
                  <input type="hidden" name="id" value={institution.id} />
                  <ConfirmDeleteButton />
                </form>
              </details>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
