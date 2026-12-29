import { Suspense } from "react";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import PastExamAttempt from "./past-exam-attempt";

type LinkRow = { question_id: string; question_number: number };
type QuestionRow = { id: string; statement: string };
type AlternativeRow = { id: string; question_id: string; label: string; content: string; sort_order: number };

export default function PastExamAttemptPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<main className="p-8">Carregando prova...</main>}><PastExamAttemptContent params={params} /></Suspense>;
}

async function PastExamAttemptContent({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  if (authError || !authData?.claims?.sub) redirect("/login");
  if (authData.claims.app_metadata?.role === "admin") redirect("/admin");

  const { data: exam, error: examError } = await supabase.from("past_exams")
    .select("id,title,year,description,is_published").eq("id", id).eq("is_published", true).maybeSingle();
  if (examError) throw new Error("Não foi possível carregar esta prova.");
  if (!exam) notFound();

  const { data: links, error: linksError } = await supabase.from("past_exam_questions")
    .select("question_id,question_number").eq("past_exam_id", id).order("display_order", { ascending: true });
  if (linksError) throw new Error("Não foi possível carregar as questões.");
  const orderedLinks = (links ?? []) as LinkRow[];
  const questionIds = orderedLinks.map((item) => item.question_id);
  const [questionsResult, alternativesResult] = await Promise.all([
    questionIds.length ? supabase.from("questions").select("id,statement").in("id", questionIds).eq("is_published", true) : Promise.resolve({ data: [] as QuestionRow[], error: null }),
    questionIds.length ? supabase.from("alternatives").select("id,question_id,label,content,sort_order").in("question_id", questionIds).order("sort_order", { ascending: true }) : Promise.resolve({ data: [] as AlternativeRow[], error: null }),
  ]);
  if (questionsResult.error || alternativesResult.error) throw new Error("Não foi possível carregar o conteúdo da prova.");

  const questionMap = new Map(((questionsResult.data ?? []) as QuestionRow[]).map((q) => [q.id, q]));
  const alternatives = (alternativesResult.data ?? []) as AlternativeRow[];
  const questions = orderedLinks.flatMap((link) => {
    const question = questionMap.get(link.question_id);
    if (!question) return [];
    return [{ id: question.id, statement: question.statement, alternatives: alternatives.filter((a) => a.question_id === question.id).map(({ id: altId, label, content }) => ({ id: altId, label, content })) }];
  });

  return <main className="min-h-screen bg-slate-50 text-slate-900">
    <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-5">
      <Link href="/" className="text-2xl font-extrabold text-blue-950">Aprova<span className="text-amber-500">+</span></Link>
      <Link href="/aluno/provas-anteriores" className="text-sm font-semibold text-blue-800">Sair da prova</Link>
    </div></header>
    <section className="mx-auto max-w-4xl px-4 py-8 sm:py-10">
      <p className="font-bold uppercase tracking-widest text-amber-600">Área do aluno · Prova anterior</p>
      <h1 className="mt-2 text-2xl font-extrabold text-blue-950 sm:text-3xl">{exam.title}</h1>
      <p className="mt-2 text-sm text-slate-600">{exam.year} · {questions.length} questões</p>
      {exam.description?.includes("TESTE") && <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Esta é uma prova de teste. As questões foram preparadas para validar a experiência de resolução.</p>}
      {questions.length ? <PastExamAttempt pastExamId={id} title={exam.title} questions={questions} /> : <p className="mt-8 rounded-xl bg-white p-6">Esta prova ainda não possui questões disponíveis.</p>}
    </section>
  </main>;
}
