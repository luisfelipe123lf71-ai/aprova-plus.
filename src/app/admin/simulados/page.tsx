import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { ClearActionQuery } from "@/components/clear-action-query";
import ConfirmDeleteButton from "@/components/admin/confirm-delete-button";
import MockExamBuilder, { type MockQuestionOption } from "./mock-exam-builder";
import { deleteMockExam, saveMockExam } from "./actions";

type Row = { id: string; [key: string]: unknown };
type ExamOption = { id: string; title: string };
type BoardOption = { id: string; name: string };

function value(row: Row | null | undefined, key: string): string {
  const item = row?.[key];
  return typeof item === "string" ? item : "";
}

function statusLabel(status: string): string {
  if (status === "published") return "Publicado";
  if (status === "archived") return "Arquivado";
  return "Rascunho";
}

export default function AdminSimuladosPage({
  searchParams,
}: {
  searchParams: Promise<{ resultado?: string; editar?: string }>;
}) {
  return (
    <Suspense fallback={<main className="p-8">Carregando simulados...</main>}>
      <AdminSimuladosContent searchParams={searchParams} />
    </Suspense>
  );
}

async function AdminSimuladosContent({
  searchParams,
}: {
  searchParams: Promise<{ resultado?: string; editar?: string }>;
}) {
  await connection();
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();

  if (authError || !authData?.claims) redirect("/login", "replace");
  if (authData.claims.app_metadata?.role !== "admin") redirect("/", "replace");

  const params = await searchParams;
  const [
    { data: mocks, error: mocksError },
    { data: exams, error: examsError },
    { data: boards, error: boardsError },
    { data: links, error: linksError },
    { data: questions, error: questionsError },
    { data: subjects, error: subjectsError },
  ] = await Promise.all([
    supabase.from("mock_exams").select("id,title,description,exam_id,board_id,status,duration_minutes,created_at,updated_at").order("created_at", { ascending: false }),
    supabase.from("exams").select("id,title,board_id").order("title"),
    supabase.from("boards").select("id,name").order("name"),
    supabase.from("mock_questions").select("mock_exam_id,question_id,sort_order").order("sort_order"),
    supabase.from("questions").select("id,exam_id,subject_id,statement,difficulty").eq("is_published", true).order("created_at", { ascending: false }).limit(2000),
    supabase.from("subjects").select("id,name").order("name"),
  ]);

  const loadError = mocksError || examsError || boardsError || linksError || questionsError || subjectsError;
  const examOptions = (exams ?? []) as ExamOption[];
  const boardNames = new Map(((boards ?? []) as BoardOption[]).map((board) => [board.id, board.name]));
  const examNames = new Map(examOptions.map((exam) => [exam.id, exam.title]));
  const subjectNames = new Map(((subjects ?? []) as { id: string; name: string }[]).map((subject) => [subject.id, subject.name]));
  const questionOptions: MockQuestionOption[] = (questions ?? []).map((question) => ({
    id: question.id,
    examId: question.exam_id ?? "",
    statement: question.statement,
    subjectName: question.subject_id ? subjectNames.get(question.subject_id) ?? "Disciplina não informada" : "Disciplina não informada",
    difficulty: question.difficulty ?? null,
  }));
  const linksByMock = new Map<string, { questionId: string; sortOrder: number }[]>();
  for (const link of links ?? []) {
    const current = linksByMock.get(link.mock_exam_id) ?? [];
    current.push({ questionId: link.question_id, sortOrder: link.sort_order });
    linksByMock.set(link.mock_exam_id, current);
  }
  for (const current of linksByMock.values()) current.sort((a, b) => a.sortOrder - b.sortOrder);

  const messages: Record<string, string> = {
    salvo: "Simulado salvo com sucesso.",
    excluido: "Simulado excluído com sucesso.",
    "dados-invalidos": "Confira o título, concurso, duração e questões selecionadas.",
    "questoes-invalidas": "Uma ou mais questões não pertencem ao concurso selecionado ou não estão publicadas.",
    "publicacao-sem-questoes": "Para publicar, selecione ao menos uma questão publicada do concurso.",
    erro: "Não foi possível salvar o simulado. Revise os dados e tente novamente.",
    "erro-excluir": "Não foi possível excluir. Este simulado pode possuir tentativas de alunos vinculadas.",
    "nao-encontrado": "O simulado solicitado não foi encontrado.",
  };
  const message = params.resultado ? messages[params.resultado] : undefined;

  function mockForm(mock?: Row) {
    const id = mock ? value(mock, "id") : "";
    const selectedIds = (linksByMock.get(id) ?? []).map((item) => item.questionId);
    const currentExamId = mock ? value(mock, "exam_id") : "";
    return (
      <form action={saveMockExam} className="space-y-5">
        {id && <input type="hidden" name="id" value={id} />}
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block text-sm font-semibold text-slate-700 md:col-span-2">
            Título do simulado *
            <input name="title" required maxLength={180} defaultValue={mock ? value(mock, "title") : ""} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-3" placeholder="Ex.: Simulado — Polícia Civil 2027" />
          </label>
          <label className="block text-sm font-semibold text-slate-700 md:col-span-2">
            Descrição
            <textarea name="description" maxLength={4000} rows={3} defaultValue={mock ? value(mock, "description") : ""} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-3" placeholder="Orientações e informações para o aluno." />
          </label>
          <label className="block text-sm font-semibold text-slate-700">
            Banca (opcional)
            <select name="board_id" defaultValue={mock ? value(mock, "board_id") : ""} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-3">
              <option value="">Não informada</option>
              {((boards ?? []) as BoardOption[]).map((board) => <option key={board.id} value={board.id}>{board.name}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold text-slate-700">
            Duração (minutos)
            <input name="duration_minutes" type="number" min="1" max="1440" step="1" defaultValue={mock && mock.duration_minutes ? String(mock.duration_minutes) : ""} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-3" placeholder="Ex.: 180" />
          </label>
          <label className="block text-sm font-semibold text-slate-700 md:col-span-2">
            Status
            <select name="status" defaultValue={mock ? value(mock, "status") : "draft"} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-3">
              <option value="draft">Rascunho — não aparece para alunos</option>
              <option value="published">Publicado — disponível para alunos</option>
              <option value="archived">Arquivado — indisponível para novas tentativas</option>
            </select>
          </label>
        </div>
        <MockExamBuilder
          exams={examOptions}
          questions={questionOptions}
          initialExamId={currentExamId}
          initialQuestionIds={selectedIds}
        />
        <button className="w-full rounded-lg bg-blue-950 px-5 py-3 font-bold text-white hover:bg-blue-900 sm:w-auto">
          {id ? "Salvar alterações" : "Cadastrar simulado"}
        </button>
      </form>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100">
      <ClearActionQuery />
      <header className="bg-blue-950 px-4 py-5 text-white sm:px-6">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div>
            <p className="text-2xl font-extrabold">Aprova<span className="text-amber-400">+</span></p>
            <p className="mt-1 text-sm text-blue-200">Gerenciamento de simulados</p>
          </div>
          <Link href="/admin" className="text-sm font-semibold underline">Voltar ao painel</Link>
        </div>
      </header>

      <section className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
        <div>
          <p className="font-bold uppercase tracking-widest text-amber-600">Administração</p>
          <h1 className="mt-2 text-3xl font-extrabold text-blue-950">Simulados</h1>
          <p className="mt-2 max-w-3xl text-slate-600">Crie simulados por concurso, selecione questões já publicadas, organize a ordem e controle a disponibilidade para os alunos.</p>
        </div>

        {message && <p role="status" className="rounded-xl bg-blue-50 p-4 text-sm text-blue-950">{message}</p>}
        {loadError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar todos os dados dos simulados. Atualize a página e tente novamente.</p>}
        {!examsError && examOptions.length === 0 && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Cadastre um concurso antes de criar um simulado.</p>}

        <section className="rounded-2xl bg-white p-4 shadow-sm sm:p-6">
          <h2 className="mb-5 text-xl font-bold text-blue-950">Cadastrar simulado</h2>
          {examsError || questionsError || subjectsError ? (
            <p className="text-sm text-slate-600">Não foi possível carregar concursos ou questões para o formulário.</p>
          ) : mockForm()}
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-bold text-blue-950">Simulados cadastrados ({mocks?.length ?? 0})</h2>
          {mocksError ? (
            <p className="rounded-xl bg-white p-5 text-slate-600">A lista de simulados não pôde ser carregada.</p>
          ) : mocks?.length ? (
            (mocks as Row[]).map((mock) => {
              const id = value(mock, "id");
              const count = linksByMock.get(id)?.length ?? 0;
              const status = value(mock, "status");
              return (
                <article key={id} className="overflow-hidden rounded-2xl bg-white shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
                    <div className="min-w-0 flex-1">
                      <h3 className="break-words font-bold text-blue-950">{value(mock, "title")}</h3>
                      <p className="mt-1 text-sm text-slate-600">{examNames.get(value(mock, "exam_id")) ?? "Concurso não vinculado"} · {count} {count === 1 ? "questão" : "questões"}</p>
                      <Link href={`/admin/questoes?exam_id=${value(mock, "exam_id")}&mock_exam_id=${id}`} className="mt-3 inline-flex min-h-10 items-center rounded-lg border border-blue-900 px-4 py-2 text-sm font-semibold text-blue-950 hover:bg-blue-50">Cadastrar questão neste simulado</Link>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                        <span className={"rounded-full px-3 py-1 font-semibold " + (status === "published" ? "bg-emerald-100 text-emerald-800" : status === "archived" ? "bg-slate-200 text-slate-700" : "bg-amber-100 text-amber-900")}>{statusLabel(status)}</span>
                        {value(mock, "board_id") && <span className="text-slate-500">{boardNames.get(value(mock, "board_id")) ?? "Banca"}</span>}
                        {mock.duration_minutes ? <span className="text-slate-500">{String(mock.duration_minutes)} min</span> : null}
                      </div>
                    </div>
                    <form action={deleteMockExam} className="shrink-0">
                      <input type="hidden" name="id" value={id} />
                      <ConfirmDeleteButton label="Excluir" />
                    </form>
                  </div>
                  <details open={params.editar === id} className="border-t border-slate-100">
                    <summary className="cursor-pointer px-4 py-3 text-sm font-bold text-blue-800 hover:bg-slate-50 sm:px-5">Editar simulado e questões</summary>
                    <div className="border-t border-slate-100 bg-slate-50 p-4 sm:p-5">
                      {mockForm(mock)}
                    </div>
                  </details>
                </article>
              );
            })
          ) : (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">Nenhum simulado cadastrado ainda.</p>
          )}
        </section>
      </section>
    </main>
  );
}
