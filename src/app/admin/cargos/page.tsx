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

type Exam = { id: string; title: string };
type Position = {
  id: string;
  exam_id: string;
  title: string;
  vacancies: number | null;
  salary: number | null;
  education_level: string | null;
  description: string | null;
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validOptionalNumber(value: string, allowDecimal: boolean): boolean {
  if (!value) return true;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 && (allowDecimal || Number.isInteger(number));
}

export default function AdminCargosPage({
  searchParams,
}: {
  searchParams: Promise<{ resultado?: string; cargo?: string }>;
}) {
  return (
    <Suspense fallback={<main className="min-h-screen bg-slate-100 p-8">Carregando cargos...</main>}>
      <CargosContent searchParams={searchParams} />
    </Suspense>
  );
}

async function CargosContent({
  searchParams,
}: {
  searchParams: Promise<{ resultado?: string; cargo?: string }>;
}) {
  await connection();
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  if (authError || !authData?.claims) adminRedirect("/login");
  if (authData.claims.app_metadata?.role !== "admin") adminRedirect("/");

  const params = await searchParams;
  const [{ data: exams, error: examsError }, { data: positions, error: positionsError }] =
    await Promise.all([
      supabase.from("exams").select("id, title").order("title", { ascending: true }),
      supabase
        .from("positions")
        .select("id, exam_id, title, vacancies, salary, education_level, description")
        .order("title", { ascending: true }),
    ]);

  async function savePosition(formData: FormData) {
    "use server";
    const client = await createClient();
    const { data, error } = await client.auth.getClaims();
    if (error || !data?.claims) adminRedirect("/login");
    if (data.claims.app_metadata?.role !== "admin") adminRedirect("/");

    const id = String(formData.get("id") ?? "").trim();
    const examId = String(formData.get("exam_id") ?? "").trim();
    const title = String(formData.get("title") ?? "").trim();
    const vacancies = String(formData.get("vacancies") ?? "").trim();
    const salary = String(formData.get("salary") ?? "").trim();
    const educationLevel = String(formData.get("education_level") ?? "").trim();
    const description = String(formData.get("description") ?? "").trim();

    const cargoQuery = id ? `&cargo=${encodeURIComponent(id)}` : "";
    if (
      !title || title.length > 200 ||
      !uuidPattern.test(examId) ||
      (id && !uuidPattern.test(id)) ||
      !validOptionalNumber(vacancies, false) ||
      !validOptionalNumber(salary, true) ||
      educationLevel.length > 120 ||
      description.length > 3000
    ) adminRedirect(`/admin/cargos?resultado=dados-invalidos${cargoQuery}`);

    const values = {
      exam_id: examId,
      title,
      vacancies: vacancies ? Number(vacancies) : null,
      salary: salary ? Number(salary) : null,
      education_level: educationLevel || null,
      description: description || null,
    };

    if (id) {
      const { data: updated, error: updateError } = await client
        .from("positions")
        .update(values)
        .eq("id", id)
        .select("id")
        .maybeSingle();
      if (updateError) adminRedirect(`/admin/cargos?resultado=erro&cargo=${encodeURIComponent(id)}`);
      if (!updated) adminRedirect(`/admin/cargos?resultado=nao-encontrado&cargo=${encodeURIComponent(id)}`);
    } else {
      const { error: insertError } = await client.from("positions").insert(values);
      if (insertError) adminRedirect("/admin/cargos?resultado=erro");
    }

    adminRedirect(id ? `/admin/cargos?resultado=salvo&cargo=${encodeURIComponent(id)}` : "/admin/cargos?resultado=salvo");
  }

  async function deletePosition(formData: FormData) {
    "use server";
    const client = await createClient();
    const { data, error } = await client.auth.getClaims();
    if (error || !data?.claims) adminRedirect("/login");
    if (data.claims.app_metadata?.role !== "admin") adminRedirect("/");
    const id = String(formData.get("id") ?? "").trim();
    if (!uuidPattern.test(id)) adminRedirect("/admin/cargos?resultado=dados-invalidos");

    const { data: deleted, error: deleteError } = await client
      .from("positions")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (deleteError) adminRedirect(`/admin/cargos?resultado=em-uso&cargo=${encodeURIComponent(id)}`);
    if (!deleted) adminRedirect(`/admin/cargos?resultado=nao-encontrado&cargo=${encodeURIComponent(id)}`);
    adminRedirect(`/admin/cargos?resultado=excluido&cargo=${encodeURIComponent(id)}`);
  }

  const messages: Record<string, string> = {
    salvo: "Cargo salvo com sucesso.",
    excluido: "Cargo excluído com sucesso.",
    "dados-invalidos": "Confira os campos. Selecione um concurso e informe dados válidos.",
    "nao-encontrado": "O cargo não foi encontrado.",
    "em-uso": "Este cargo está vinculado a outras informações e não pode ser excluído. Remova os vínculos primeiro.",
    erro: "Não foi possível salvar o cargo. Verifique os dados e tente novamente.",
  };

  return (
    <main className="min-h-screen bg-slate-100">
      <ClearActionQuery />
      <header className="bg-blue-950 px-6 py-5 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div>
            <p className="text-2xl font-extrabold">Aprova<span className="text-amber-400">+</span></p>
            <p className="mt-1 text-sm text-blue-200">Gerenciamento de cargos</p>
          </div>
          <Link href="/admin" className="text-sm underline">Voltar ao painel</Link>
        </div>
      </header>

      <section className="mx-auto max-w-6xl space-y-8 px-6 py-10">
        <div>
          <h1 className="text-3xl font-extrabold text-blue-950">Cargos</h1>
          <p className="mt-2 text-slate-600">Cadastre cargos e vincule cada um ao seu concurso.</p>
        </div>

                {examsError && (
          <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
            Não foi possível carregar os concursos.
          </p>
        )}
        {positionsError && (
          <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
            Não foi possível carregar os cargos.
          </p>
        )}

        <form action={savePosition} className="space-y-4 rounded-2xl bg-white p-6 shadow-sm">
          <h2 className="text-xl font-bold text-blue-950">Cadastrar cargo</h2>
          {!params.cargo && params.resultado && messages[params.resultado] && (
            <p role={params.resultado === "salvo" ? "status" : "alert"} className={`rounded-xl p-3 text-sm ${params.resultado === "salvo" ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>
              {messages[params.resultado]}
            </p>
          )}
          <input type="hidden" name="id" value="" />
          <label className="block text-sm font-medium text-slate-700">Concurso *
            <select name="exam_id" required defaultValue="" className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
              <option value="" disabled>Selecione um concurso</option>
              {(exams ?? []).map((exam: Exam) => (
                <option key={exam.id} value={exam.id}>{exam.title}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-700">Nome do cargo *
            <input name="title" required maxLength={200} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Ex.: Técnico do Seguro Social" />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">Número de vagas
              <input name="vacancies" type="number" min="0" step="1" className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Ex.: 150" />
            </label>
            <label className="block text-sm font-medium text-slate-700">Salário (R$)
              <input name="salary" type="number" min="0" step="0.01" className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Ex.: 5500.00" />
            </label>
          </div>
          <label className="block text-sm font-medium text-slate-700">Escolaridade
            <input name="education_level" maxLength={120} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Ex.: Ensino médio completo" />
          </label>
          <label className="block text-sm font-medium text-slate-700">Descrição
            <textarea name="description" maxLength={3000} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Detalhes e atribuições do cargo" />
          </label>
          <button disabled={!exams?.length} className="rounded-lg bg-blue-950 px-5 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
            Cadastrar cargo
          </button>
          {!exams?.length && !examsError && (
            <p className="text-sm text-amber-700">Cadastre um concurso antes de adicionar cargos.</p>
          )}
        </form>

        <div className="rounded-2xl bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-xl font-bold text-blue-950">Cargos cadastrados</h2>
          {params.resultado === "excluido" && (
            <p role="status" className="mb-4 rounded-xl bg-green-50 p-3 text-sm text-green-800">
              Cargo excluído com sucesso.
            </p>
          )}
          {!positionsError && (!positions || positions.length === 0) && (
            <p className="text-sm text-slate-600">Nenhum cargo cadastrado.</p>
          )}
          <div className="space-y-5">
            {((positions ?? []) as Position[]).map((position) => (
              <>
              <details key={position.id} open={params.cargo === position.id && params.resultado !== "salvo" && params.resultado !== "excluido"} className="border-t border-slate-200 pt-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg p-2 font-semibold text-blue-950 hover:bg-slate-50">
                  <span>{position.title}</span>
                  <span className="text-sm text-blue-700">Editar <span aria-hidden="true">⌄</span></span>
                </summary>
                <form action={savePosition} className="mt-3 grid gap-3 rounded-xl bg-slate-50 p-4 md:grid-cols-2">
                  <input type="hidden" name="id" value={position.id} />
                  <label className="text-sm text-slate-700">Concurso
                    <select name="exam_id" required defaultValue={position.exam_id} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2">
                      {(exams ?? []).map((exam: Exam) => (
                        <option key={exam.id} value={exam.id}>{exam.title}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm text-slate-700">Cargo
                    <input name="title" required maxLength={200} defaultValue={position.title} className="mt-1 w-full rounded-lg border border-slate-300 p-2" />
                  </label>
                  <label className="text-sm text-slate-700">Vagas
                    <input name="vacancies" type="number" min="0" step="1" defaultValue={position.vacancies ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 p-2" />
                  </label>
                  <label className="text-sm text-slate-700">Salário (R$)
                    <input name="salary" type="number" min="0" step="0.01" defaultValue={position.salary ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 p-2" />
                  </label>
                  <label className="text-sm text-slate-700">Escolaridade
                    <input name="education_level" maxLength={120} defaultValue={position.education_level ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 p-2" />
                  </label>
                  <label className="text-sm text-slate-700">Descrição
                    <textarea name="description" maxLength={3000} rows={2} defaultValue={position.description ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 p-2" />
                  </label>
                  <div className="md:col-span-2">
                    <button className="rounded-lg bg-blue-950 px-4 py-2 font-semibold text-white">Salvar</button>
                  </div>
                </form>
                <form action={deletePosition} className="mt-2">
                  <input type="hidden" name="id" value={position.id} />
                  <ConfirmDeleteButton
                    label="Excluir cargo"
                    className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700"
                  />
                </form>
              </details>
              {params.cargo === position.id && params.resultado && messages[params.resultado] && (
                <p role={params.resultado === "salvo" ? "status" : "alert"} className={`mt-3 rounded-xl p-3 text-sm ${params.resultado === "salvo" ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>
                  {messages[params.resultado]}
                </p>
              )}
              </>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
