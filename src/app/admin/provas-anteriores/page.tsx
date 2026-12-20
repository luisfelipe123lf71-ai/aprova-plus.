import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import PastExamForm from "./past-exam-form";
import { ClearActionQuery } from "@/components/clear-action-query";
import ConfirmDeleteButton from "@/components/admin/confirm-delete-button";

function adminRedirect(path: string): never {
  redirect(path, "replace");
}

type Exam = { id: string; title: string; board_id: string | null };
type Position = { id: string; exam_id: string; title: string };
type PastExam = {
  id: string;
  exam_id: string;
  position_id: string | null;
  title: string;
  year: number;
  description: string | null;
  pdf_storage_path: string;
  is_published: boolean;
};

const BUCKET = "aprova-materiais";
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function AdminPastExamsPage({
  searchParams,
}: {
  searchParams: Promise<{ editar?: string; resultado?: string }>;
}) {
  return (
    <Suspense fallback={<main className="min-h-screen bg-slate-100 p-8">Carregando provas anteriores...</main>}>
      <PastExamsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function PastExamsContent({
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
    { data: exams, error: examsError },
    { data: positions, error: positionsError },
    { data: pastExams, error: pastExamsError },
  ] = await Promise.all([
    supabase.from("exams").select("id, title, board_id").order("title"),
    supabase.from("positions").select("id, exam_id, title").order("title"),
    supabase.from("past_exams")
      .select("id, exam_id, position_id, title, year, description, pdf_storage_path, is_published")
      .order("year", { ascending: false }).order("created_at", { ascending: false }),
  ]);

  async function savePastExam(formData: FormData) {
    "use server";
    const client = await createClient();
    const { data, error } = await client.auth.getClaims();
    if (error || !data?.claims) adminRedirect("/login");
    if (data.claims.app_metadata?.role !== "admin") adminRedirect("/");

    const id = String(formData.get("id") ?? "").trim();
    const examId = String(formData.get("exam_id") ?? "").trim();
    const positionId = String(formData.get("position_id") ?? "").trim();
    const title = String(formData.get("title") ?? "").trim();
    const yearText = String(formData.get("year") ?? "").trim();
    const description = String(formData.get("description") ?? "").trim();
    const uploadedPath = String(formData.get("uploaded_path") ?? "").trim();
    const isPublished = String(formData.get("is_published") ?? "false") === "true";
    const editQuery = id ? `&editar=${encodeURIComponent(id)}` : "";

    const cleanupUploadedFile = async () => {
      const safeUploadedPath = /^past-exams\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[A-Za-z0-9._-]{1,120}$/i;
      if (!safeUploadedPath.test(uploadedPath)) return;
      const { data: linked, error: linkedError } = await client.from("past_exams")
        .select("id").eq("pdf_storage_path", uploadedPath).maybeSingle();
      if (!linkedError && !linked) {
        await client.storage.from(BUCKET).remove([uploadedPath]);
      }
    };

    if (
      (id && !uuidPattern.test(id)) ||
      !uuidPattern.test(examId) ||
      (positionId && !uuidPattern.test(positionId)) ||
      !title || title.length > 200 ||
      !/^\d{4}$/.test(yearText) || Number(yearText) < 1900 || Number(yearText) > 2100 ||
      description.length > 5000 ||
      (uploadedPath && (!uploadedPath.startsWith("past-exams/") || uploadedPath.length > 500))
    ) {
      await cleanupUploadedFile();
      adminRedirect(`/admin/provas-anteriores?resultado=dados-invalidos${editQuery}`);
    }

    const { data: exam, error: examError } = await client.from("exams")
      .select("id").eq("id", examId).maybeSingle();
    if (examError || !exam) {
      await cleanupUploadedFile();
      adminRedirect(`/admin/provas-anteriores?resultado=concurso-invalido${editQuery}`);
    }

    if (positionId) {
      const { data: position, error: positionError } = await client.from("positions")
        .select("id").eq("id", positionId).eq("exam_id", examId).maybeSingle();
      if (positionError || !position) {
        await cleanupUploadedFile();
        adminRedirect(`/admin/provas-anteriores?resultado=cargo-invalido${editQuery}`);
      }
    }

    let oldStoragePath: string | null = null;
    if (id) {
      const { data: existing, error: existingError } = await client.from("past_exams")
        .select("pdf_storage_path").eq("id", id).maybeSingle();
      if (existingError || !existing) {
        await cleanupUploadedFile();
        adminRedirect("/admin/provas-anteriores?resultado=nao-encontrado");
      }
      oldStoragePath = existing.pdf_storage_path;
    }
    if (!uploadedPath && !oldStoragePath) {
      adminRedirect(`/admin/provas-anteriores?resultado=arquivo-obrigatorio${editQuery}`);
    }
    if (uploadedPath) {
      const { data: uploadedFile, error: verifyError } = await client.storage
        .from(BUCKET).download(uploadedPath);
      const header = uploadedFile ? await uploadedFile.slice(0, 1024).text() : "";
      if (verifyError || !uploadedFile || !header.includes("%PDF-")) {
        await cleanupUploadedFile();
        adminRedirect(`/admin/provas-anteriores?resultado=erro-upload${editQuery}`);
      }
    }

    const pdfStoragePath = uploadedPath || oldStoragePath;
    const values = {
      exam_id: examId,
      position_id: positionId || null,
      title,
      year: Number(yearText),
      description: description || null,
      pdf_storage_path: pdfStoragePath,
      is_published: isPublished,
    };

    if (id) {
      const { data: updated, error: updateError } = await client.from("past_exams")
        .update(values).eq("id", id).select("id").maybeSingle();
      if (updateError || !updated) {
        await cleanupUploadedFile();
        adminRedirect(`/admin/provas-anteriores?resultado=erro${editQuery}`);
      }
    } else {
      const { error: insertError } = await client.from("past_exams").insert(values);
      if (insertError) {
        await cleanupUploadedFile();
        adminRedirect("/admin/provas-anteriores?resultado=erro");
      }
    }

    if (uploadedPath && oldStoragePath && oldStoragePath !== uploadedPath) {
      await client.storage.from(BUCKET).remove([oldStoragePath]);
    }
    adminRedirect("/admin/provas-anteriores?resultado=salvo");
  }

  async function deletePastExam(formData: FormData) {
    "use server";
    const client = await createClient();
    const { data, error } = await client.auth.getClaims();
    if (error || !data?.claims) adminRedirect("/login");
    if (data.claims.app_metadata?.role !== "admin") adminRedirect("/");
    const id = String(formData.get("id") ?? "").trim();
    if (!uuidPattern.test(id)) adminRedirect("/admin/provas-anteriores?resultado=dados-invalidos");
    const { data: existing, error: readError } = await client.from("past_exams")
      .select("pdf_storage_path").eq("id", id).maybeSingle();
    if (readError || !existing) adminRedirect("/admin/provas-anteriores?resultado=nao-encontrado");
    const { data: deleted, error: deleteError } = await client.from("past_exams")
      .delete().eq("id", id).select("id").maybeSingle();
    if (deleteError || !deleted) adminRedirect("/admin/provas-anteriores?resultado=erro-excluir");
    if (existing.pdf_storage_path) {
      await client.storage.from(BUCKET).remove([existing.pdf_storage_path]);
    }
    adminRedirect("/admin/provas-anteriores?resultado=excluido");
  }

  const examRows = (exams ?? []) as Exam[];
  const positionRows = (positions ?? []) as Position[];
  const pastExamRows = (pastExams ?? []) as PastExam[];
  const signedRows = await Promise.all(pastExamRows.map(async (item) => {
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(item.pdf_storage_path, 60 * 60);
    return { item, pdfUrl: data?.signedUrl ?? null };
  }));
  const examNames = new Map(examRows.map((item) => [item.id, item.title]));
  const positionNames = new Map(positionRows.map((item) => [item.id, item.title]));

  const messages: Record<string, string> = {
    salvo: "Prova anterior salva com sucesso.",
    excluido: "Prova anterior excluída.",
    "dados-invalidos": "Confira os campos e informe dados válidos.",
    "concurso-invalido": "O concurso selecionado não foi encontrado.",
    "cargo-invalido": "O cargo selecionado não pertence ao concurso escolhido.",
    "arquivo-obrigatorio": "Selecione um arquivo PDF para cadastrar esta prova.",
    "erro-upload": "Não foi possível validar o PDF enviado.",
    "nao-encontrado": "A prova anterior não foi encontrada.",
    erro: "Não foi possível salvar a prova anterior.",
    "erro-excluir": "Não foi possível excluir a prova anterior.",
  };
  const message = params.resultado ? messages[params.resultado] : undefined;

  return (
    <main className="min-h-screen bg-slate-100">
      <ClearActionQuery />
      <header className="bg-blue-950 px-6 py-5 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div>
            <p className="text-2xl font-extrabold">Aprova<span className="text-amber-400">+</span></p>
            <p className="mt-1 text-sm text-blue-200">Gerenciamento de provas anteriores</p>
          </div>
          <Link href="/admin" className="text-sm font-semibold underline">Voltar ao painel</Link>
        </div>
      </header>

      <section className="mx-auto max-w-6xl space-y-8 px-6 py-10">
        <div>
          <p className="font-bold uppercase tracking-widest text-amber-600">Administração</p>
          <h1 className="mt-2 text-3xl font-extrabold text-blue-950">Provas anteriores</h1>
          <p className="mt-2 text-slate-600">Cadastre provas em PDF e vincule-as ao concurso e ao cargo correspondente.</p>
        </div>

        {message && <p role={params.resultado === "salvo" || params.resultado === "excluido" ? "status" : "alert"} className={`rounded-xl p-4 text-sm ${params.resultado === "salvo" || params.resultado === "excluido" ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>{message}</p>}
        {examsError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar os concursos.</p>}
        {positionsError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar os cargos.</p>}
        {pastExamsError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar as provas anteriores.</p>}

        <details className="rounded-2xl bg-white p-6 shadow-sm">
          <summary className="cursor-pointer list-none text-xl font-bold text-blue-950">Cadastrar prova anterior <span className="float-right text-sm text-blue-700">+</span></summary>
          <div className="mt-4">
            <PastExamForm
              action={savePastExam}
              exams={examRows}
              positions={positionRows}
              selected={null}
            />
          </div>
        </details>

        <section className="space-y-4">
          <h2 className="text-xl font-bold text-blue-950">Provas cadastradas</h2>
          {!pastExamsError && signedRows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">Nenhuma prova anterior cadastrada.</p>
          ) : (
            <div className="space-y-3">
              {signedRows.map(({ item, pdfUrl }) => (
                <article key={item.id} className="rounded-xl bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-blue-950">{item.title}</p>
                      <p className="mt-1 text-sm text-slate-600">
                        {examNames.get(item.exam_id) ?? "Concurso não identificado"} · {positionNames.get(item.position_id ?? "") ?? "Cargo não informado"} · {item.year}
                      </p>
                      <p className="mt-2 text-xs text-slate-500">{item.is_published ? "Publicado" : "Rascunho"}</p>
                      {item.description && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{item.description}</p>}
                      {pdfUrl ? <a href={pdfUrl} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-semibold text-blue-800 underline">Abrir PDF</a> : <p className="mt-2 text-xs text-red-700">Não foi possível gerar o link temporário do PDF.</p>}
                      <div className="mt-3 flex flex-wrap gap-2"><Link href={`/admin/questoes?exam_id=${item.exam_id}&past_exam_id=${item.id}`} className="inline-flex min-h-10 items-center rounded-lg border border-blue-900 px-4 py-2 text-sm font-semibold text-blue-950 hover:bg-blue-50">Cadastrar questões</Link><Link href={`/admin/provas-anteriores/${item.id}/questoes`} className="inline-flex min-h-10 items-center rounded-lg bg-blue-950 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900">Vincular existentes</Link></div>
                    </div>
                    <div className="flex gap-2">
                      <details className="min-w-0 flex-1">
                        <summary className="cursor-pointer list-none rounded-lg border border-blue-900 px-4 py-2 text-center text-sm font-semibold text-blue-950">Editar</summary>
                        <div className="mt-4">
                          <PastExamForm
                            action={savePastExam}
                    exams={examRows}
                    positions={positionRows}
                    selected={{
                      id: item.id,
                      exam_id: item.exam_id,
                      position_id: item.position_id,
                      title: item.title,
                      year: item.year,
                      description: item.description,
                      pdf_storage_path: item.pdf_storage_path,
                      is_published: item.is_published,
                    }}
                          />
                        </div>
                      </details>
                      <form action={deletePastExam}>
                        <input type="hidden" name="id" value={item.id} />
                        <ConfirmDeleteButton />
                      </form>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
