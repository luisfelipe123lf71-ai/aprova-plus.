import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import QuestionPractice, { type PracticeQuestion } from "./question-practice";

type SubjectRow = { id: string; name: string };
type QuestionRow = {
  id: string;
  statement: string;
  difficulty: "easy" | "medium" | "hard" | null;
  subject_id: string | null;
  source_label: string | null;
};
type AlternativeRow = {
  id: string;
  question_id: string;
  label: string;
  content: string;
  sort_order: number;
};

export default function AlunoQuestoesPage() {
  return (
    <Suspense fallback={<main className="p-8">Carregando questões...</main>}>
      <AlunoQuestoesContent />
    </Suspense>
  );
}

async function AlunoQuestoesContent() {
  await connection();
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();

  if (authError || !authData?.claims?.sub) redirect("/login");
  if (authData.claims.app_metadata?.role === "admin") redirect("/admin");

  const [
    { data: questions, error: questionsError },
    { data: subjects, error: subjectsError },
  ] = await Promise.all([
    supabase
      .from("questions")
      .select("id, statement, difficulty, subject_id, source_label")
      .eq("is_published", true)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("subjects").select("id, name").order("name"),
  ]);

  let alternatives: AlternativeRow[] = [];
  let alternativesError: { message: string } | null = null;

  if (questions?.length) {
    const result = await supabase
      .from("alternatives")
      .select("id, question_id, label, content, sort_order")
      .in("question_id", questions.map((question) => question.id))
      .order("sort_order");
    alternatives = (result.data ?? []) as AlternativeRow[];
    alternativesError = result.error;
  }

  const subjectRows = (subjects ?? []) as SubjectRow[];
  const subjectNames = new Map(subjectRows.map((subject) => [subject.id, subject.name]));
  const alternativesByQuestion = new Map<string, AlternativeRow[]>();

  for (const alternative of alternatives) {
    const current = alternativesByQuestion.get(alternative.question_id) ?? [];
    current.push(alternative);
    alternativesByQuestion.set(alternative.question_id, current);
  }

  const practiceQuestions: PracticeQuestion[] = ((questions ?? []) as QuestionRow[])
    .map((question) => ({
      id: question.id,
      statement: question.statement,
      difficulty: question.difficulty,
      subjectId: question.subject_id,
      subjectName: question.subject_id ? subjectNames.get(question.subject_id) ?? null : null,
      sourceLabel: question.source_label,
      alternatives: (alternativesByQuestion.get(question.id) ?? []).map((alternative) => ({
        id: alternative.id,
        label: alternative.label,
        content: alternative.content,
      })),
    }))
    .filter((question) => question.alternatives.length >= 2);

  const loadError = questionsError || subjectsError || alternativesError;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <Link href="/" className="text-2xl font-extrabold text-blue-950">
            Aprova<span className="text-amber-500">+</span>
          </Link>
          <Link href="/aluno" className="text-sm font-semibold text-blue-800 hover:text-blue-600">
            Voltar ao painel
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-6 py-10">
        <p className="font-bold uppercase tracking-widest text-amber-600">Área do aluno</p>
        <h1 className="mt-2 text-3xl font-extrabold text-blue-950">Resolver questões</h1>
        <p className="mt-3 text-slate-600">
          Pratique com questões publicadas e acompanhe seu resultado após cada resposta.
        </p>

        {loadError ? (
          <p role="alert" className="mt-8 rounded-xl border border-red-200 bg-red-50 p-5 text-red-800">
            Não foi possível carregar as questões agora. Tente novamente mais tarde.
          </p>
        ) : (
          <QuestionPractice questions={practiceQuestions} subjects={subjectRows} />
        )}
      </section>
    </main>
  );
}
