import { Suspense } from "react";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { savePastExamQuestions } from "./actions";

type PastExam = { id: string; exam_id: string; title: string; year: number; is_published: boolean };
type Question = { id: string; statement: string; subject_id: string | null; is_published: boolean };
type LinkRow = { question_id: string; question_number: number; display_order: number };

export default function PastExamQuestionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ resultado?: string }>;
}) {
  return (
    <Suspense fallback={<main className="p-8">Carregando questões da prova...</main>}>
      <PastExamQuestionsContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function PastExamQuestionsContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ resultado?: string }>;
}) {
  await connection();
  const { id } = await params;
  const query = await searchParams;
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  if (authError || !auth?.claims) redirect("/login", "replace");
  if (auth.claims.app_metadata?.role !== "admin") redirect("/", "replace");

  const { data: pastExam, error: pastExamError } = await supabase
    .from("past_exams")
    .select("id,exam_id,title,year,is_published")
    .eq("id", id)
    .maybeSingle();
  if (pastExamError) {
    return <main className="min-h-screen bg-slate-100 p-6"><p role="alert" className="mx-auto max-w-4xl rounded-xl bg-red-50 p-5 text-red-800">Não foi possível carregar esta prova anterior.</p></main>;
  }
  if (!pastExam) notFound();

  const exam = pastExam as PastExam;
  const [{ data: questions, error: questionsError }, { data: links, error: linksError }, { data: examRow }] = await Promise.all([
    supabase.from("questions")
      .select("id,statement,subject_id,is_published")
      .eq("exam_id", exam.exam_id)
      .order("created_at", { ascending: false })
      .limit(300),
    supabase.from("past_exam_questions")
      .select("question_id,question_number,display_order")
      .eq("past_exam_id", id)
      .order("display_order", { ascending: true }),
    supabase.from("exams").select("title").eq("id", exam.exam_id).maybeSingle(),
  ]);

  const loadError = questionsError || linksError;
  const questionRows = (questions ?? []) as Question[];
  const linkRows = (links ?? []) as LinkRow[];
  const linked = new Map(linkRows.map((item) => [item.question_id, item]));
  const messages: Record<string, string> = {
    salvo: "Questões da prova atualizadas com sucesso.",
    "dados-invalidos": "Não foi possível validar os dados enviados.",
    "questoes-invalidas": "Selecione apenas questões publicadas que pertençam ao mesmo concurso desta prova.",
    erro: "Não foi possível atualizar os vínculos. Revise e tente novamente.",
  };

  return (
    <main className="min-h-screen bg-slate-100">
      <header className="bg-blue-950 px-4 py-5 text-white sm:px-6">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <div>
            <p className="text-2xl font-extrabold">Aprova<span className="text-amber-400">+</span></p>
            <p className="mt-1 text-sm text-blue-200">Questões da prova anterior</p>
          </div>
          <Link href="/admin/provas-anteriores" className="text-sm font-semibold underline">Voltar às provas</Link>
        </div>
      </header>

      <section className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        <div>
          <p className="font-bold uppercase tracking-widest text-amber-600">Administração</p>
          <h1 className="mt-2 text-2xl font-extrabold text-blue-950 sm:text-3xl">{exam.title}</h1>
          <p className="mt-2 text-sm text-slate-600">{examRow?.title ?? "Concurso"} · {exam.year} · {exam.is_published ? "Prova publicada" : "Rascunho"}</p>
          <p className="mt-3 max-w-3xl text-slate-600">Vincule até 300 questões já cadastradas no banco. Somente questões publicadas e do mesmo concurso poderão ser disponibilizadas ao aluno. As questões já vinculadas mantêm sua numeração; novas questões entram ao final da sequência.</p>
        </div>

        {query.resultado && messages[query.resultado] && (
          <p role={query.resultado === "salvo" ? "status" : "alert"} className={`rounded-xl p-4 text-sm ${query.resultado === "salvo" ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>
            {messages[query.resultado]}
          </p>
        )}
        {loadError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar as questões ou os vínculos desta prova. Atualize a página e tente novamente.</p>}

        <section className="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-blue-950">Questões do concurso</h2>
            <span className="text-sm text-slate-500">{linkRows.length} vinculadas</span>
          </div>
          {questionRows.length ? (
            <form action={savePastExamQuestions} className="mt-5 space-y-4">
              <input type="hidden" name="past_exam_id" value={id} />
              <div className="space-y-3">
                {questionRows.map((question) => {
                  const current = linked.get(question.id);
                  const selectable = question.is_published;
                  return (
                    <label key={question.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${selectable ? "border-slate-200 hover:border-blue-300" : "border-amber-200 bg-amber-50"}`}>
                      <input
                        type="checkbox"
                        name="question_ids"
                        value={question.id}
                        defaultChecked={Boolean(current && selectable)}
                        disabled={!selectable}
                        className="mt-1 h-5 w-5 shrink-0 accent-blue-950"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2 text-sm font-bold text-blue-950">
                          {current ? `Questão ${current.question_number}` : "Nova questão"}
                          {!selectable && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Não publicada — será desvinculada</span>}
                        </span>
                        <span className="mt-2 block whitespace-pre-line text-sm leading-6 text-slate-700">{question.statement.slice(0, 650)}{question.statement.length > 650 ? "…" : ""}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
              <p className="text-xs leading-5 text-slate-500">Limite: 300 questões por prova. Questões já vinculadas mantêm seus números; novas questões são acrescentadas ao final. Para alterar enunciado, alternativas ou gabarito, use o Banco de questões.</p>
              <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <Link href="/admin/questoes" className="text-sm font-semibold text-blue-800 underline">Abrir Banco de questões</Link>
                <button type="submit" disabled={Boolean(loadError)} className="min-h-11 rounded-xl bg-blue-950 px-5 py-3 text-sm font-bold text-white hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50">Salvar questões da prova</button>
              </div>
            </form>
          ) : (
            <div className="mt-5 rounded-xl border border-dashed border-slate-300 p-6 text-center">
              <p className="font-semibold text-slate-700">Nenhuma questão cadastrada para este concurso.</p>
              <p className="mt-2 text-sm text-slate-500">Cadastre primeiro as questões no Banco de questões, selecione o mesmo concurso e publique-as. Depois, volte aqui para vinculá-las.</p>
              <Link href="/admin/questoes" className="mt-4 inline-flex rounded-lg bg-blue-950 px-4 py-3 text-sm font-bold text-white">Cadastrar questão</Link>
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
