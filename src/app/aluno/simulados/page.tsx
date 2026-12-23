import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

type MockRow = {
  id: string;
  title: string;
  description: string | null;
  exam_id: string | null;
  duration_minutes: number | null;
  created_at: string;
};
type ExamRow = { id: string; title: string };

export default function AlunoSimuladosPage() {
  return (
    <Suspense fallback={<main className="p-8">Carregando simulados...</main>}>
      <AlunoSimuladosContent />
    </Suspense>
  );
}

async function AlunoSimuladosContent() {
  await connection();
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();

  if (authError || !authData?.claims?.sub) redirect("/login");
  if (authData.claims.app_metadata?.role === "admin") redirect("/admin");

  const { data: mocks, error: mocksError } = await supabase
    .from("mock_exams")
    .select("id,title,description,exam_id,duration_minutes,created_at")
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(100);

  const mockRows = (mocks ?? []) as MockRow[];
  const examIds = [...new Set(mockRows.map((mock) => mock.exam_id).filter((id): id is string => Boolean(id)))];

  const [examsResult, linksResult] = await Promise.all([
    examIds.length
      ? supabase.from("exams").select("id,title").in("id", examIds)
      : Promise.resolve({ data: [] as ExamRow[], error: null }),
    mockRows.length
      ? supabase.from("mock_questions").select("mock_exam_id,question_id").in("mock_exam_id", mockRows.map((mock) => mock.id))
      : Promise.resolve({ data: [] as { mock_exam_id: string; question_id: string }[], error: null }),
  ]);

  const examNames = new Map(((examsResult.data ?? []) as ExamRow[]).map((exam) => [exam.id, exam.title]));
  const questionCounts = new Map<string, number>();
  for (const link of linksResult.data ?? []) {
    questionCounts.set(link.mock_exam_id, (questionCounts.get(link.mock_exam_id) ?? 0) + 1);
  }

  const loadError = mocksError || examsResult.error || linksResult.error;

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
        <h1 className="mt-2 text-3xl font-extrabold text-blue-950">Simulados disponíveis</h1>
        <p className="mt-3 max-w-3xl text-slate-600">
          Escolha um simulado publicado para se preparar para a prova. Os simulados são organizados por concurso.
        </p>

        {loadError ? (
          <p role="alert" className="mt-8 rounded-xl border border-red-200 bg-red-50 p-5 text-red-800">
            Não foi possível carregar os simulados agora. Atualize a página e tente novamente.
          </p>
        ) : mockRows.length ? (
          <div className="mt-8 grid gap-5 md:grid-cols-2">
            {mockRows.map((mock) => {
              const count = questionCounts.get(mock.id) ?? 0;
              return (
                <article key={mock.id} className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                  <div className="flex items-start justify-between gap-3">
                    <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">Publicado</span>
                    <span className="text-xs font-medium text-slate-500">{count} {count === 1 ? "questão" : "questões"}</span>
                  </div>
                  <h2 className="mt-4 break-words text-xl font-extrabold text-blue-950">{mock.title}</h2>
                  <p className="mt-2 text-sm font-semibold text-slate-600">
                    Concurso: {mock.exam_id ? examNames.get(mock.exam_id) ?? "Concurso não identificado" : "Não informado"}
                  </p>
                  {mock.description && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">{mock.description}</p>}
                  <div className="mt-auto border-t border-slate-100 pt-4">
                    <p className="text-sm text-slate-600">
                      Duração: <strong className="text-slate-800">{mock.duration_minutes ? `${mock.duration_minutes} minutos` : "Sem limite informado"}</strong>
                    </p>
                    <p className="mt-3 text-xs text-slate-500">
                      A realização e o registro de resultados serão liberados na próxima etapa.
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <h2 className="text-lg font-bold text-blue-950">Nenhum simulado disponível no momento</h2>
            <p className="mt-2 text-sm text-slate-600">
              Quando a equipe publicar novos simulados, eles aparecerão aqui.
            </p>
            <Link href="/concursos" className="mt-5 inline-flex rounded-lg bg-blue-950 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-900">
              Ver concursos
            </Link>
          </div>
        )}
      </section>
    </main>
  );
}
