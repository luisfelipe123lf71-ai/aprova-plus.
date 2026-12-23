import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import PastExamLibrary, { type StudentPastExam } from "./past-exam-library";

type PastExamRow = {
  id: string;
  exam_id: string;
  position_id: string | null;
  title: string;
  year: number;
  description: string | null;
  pdf_storage_path: string | null;
};

type NameRow = { id: string; title?: string; name?: string };

const BUCKET = "aprova-materiais";

export default function AlunoProvasAnterioresPage() {
  return (
    <Suspense fallback={<main className="p-8">Carregando provas anteriores...</main>}>
      <AlunoProvasAnterioresContent />
    </Suspense>
  );
}

async function AlunoProvasAnterioresContent() {
  await connection();
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();

  if (authError || !authData?.claims?.sub) redirect("/login");
  if (authData.claims.app_metadata?.role === "admin") redirect("/admin");

  const { data, error } = await supabase
    .from("past_exams")
    .select("id, exam_id, position_id, title, year, description, pdf_storage_path")
    .eq("is_published", true)
    .order("year", { ascending: false })
    .order("title", { ascending: true })
    .limit(200);

  const rows = (data ?? []) as PastExamRow[];
  const examIds = [...new Set(rows.map((row) => row.exam_id))];
  const positionIds = [...new Set(rows.map((row) => row.position_id).filter((id): id is string => Boolean(id)))];

  const [examsResult, positionsResult] = await Promise.all([
    examIds.length
      ? supabase.from("exams").select("id, title").in("id", examIds)
      : Promise.resolve({ data: [] as NameRow[], error: null }),
    positionIds.length
      ? supabase.from("positions").select("id, title").in("id", positionIds)
      : Promise.resolve({ data: [] as NameRow[], error: null }),
  ]);

  const examNames = new Map(((examsResult.data ?? []) as NameRow[]).map((exam) => [exam.id, exam.title ?? "Concurso não identificado"]));
  const positionNames = new Map(((positionsResult.data ?? []) as NameRow[]).map((position) => [position.id, position.title ?? "Cargo não informado"]));

  const signedRows = await Promise.all(rows.map(async (row) => {
    if (!row.pdf_storage_path) {
      return {
        id: row.id,
        title: row.title,
        year: row.year,
        description: row.description,
        examName: examNames.get(row.exam_id) ?? "Concurso não identificado",
        positionName: row.position_id ? positionNames.get(row.position_id) ?? "Cargo não informado" : "Todos os cargos",
        pdfUrl: null,
      } satisfies StudentPastExam;
    }

    const { data: signed, error: signedError } = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(row.pdf_storage_path, 60 * 60);
    return {
      id: row.id,
      title: row.title,
      year: row.year,
      description: row.description,
      examName: examNames.get(row.exam_id) ?? "Concurso não identificado",
      positionName: row.position_id ? positionNames.get(row.position_id) ?? "Cargo não informado" : "Todos os cargos",
      pdfUrl: signedError ? null : signed?.signedUrl ?? null,
    } satisfies StudentPastExam;
  }));

  const loadError = error || examsResult.error || positionsResult.error;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
          <Link href="/" className="text-2xl font-extrabold text-blue-950">
            Aprova<span className="text-amber-500">+</span>
          </Link>
          <Link href="/aluno" className="text-sm font-semibold text-blue-800 hover:text-blue-600">
            Voltar ao painel
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <p className="font-bold uppercase tracking-widest text-amber-600">Área do aluno</p>
        <h1 className="mt-2 text-3xl font-extrabold text-blue-950">Provas anteriores</h1>
        <p className="mt-3 max-w-3xl text-slate-600">
          Consulte provas já aplicadas, encontre materiais pelo concurso, resolva questões e abra arquivos em PDF.
        </p>

        {loadError ? (
          <p role="alert" className="mt-8 rounded-xl border border-red-200 bg-red-50 p-5 text-red-800">
            Não foi possível carregar as provas anteriores agora. Atualize a página e tente novamente.
          </p>
        ) : (
          <PastExamLibrary exams={signedRows} />
        )}
      </section>
    </main>
  );
}
