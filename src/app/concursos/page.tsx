export const instant = false;

import Link from "next/link";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import SelectExamButton from "./select-exam-button";

const statusLabels: Record<string, string> = {
  planned: "Previsto",
  authorized: "Autorizado",
  notice_published: "Edital publicado",
  registration_open: "Inscrições abertas",
  in_progress: "Em andamento",
  finished: "Encerrado",
  suspended: "Suspenso",
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Manaus",
  }).format(new Date(value));
}

export default async function ConcursosPage() {
  await connection();
  const supabase = await createClient();

  const { data: exams, error } = await supabase
    .from("exams")
    .select("id, title, status, registration_ends_at, exam_date")
    .order("created_at", { ascending: false });

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b bg-white px-6 py-5">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <Link href="/" className="text-2xl font-extrabold text-blue-950">
            Aprova<span className="text-amber-500">+</span>
          </Link>
          <Link href="/" className="text-sm font-semibold text-blue-800">
            Voltar ao início
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-5xl px-6 py-14">
        <p className="font-bold uppercase tracking-widest text-amber-600">
          Oportunidades
        </p>
        <h1 className="mt-2 text-3xl font-extrabold text-blue-950">
          Catálogo de concursos
        </h1>
        <p className="mt-3 text-slate-600">
          Consulte oportunidades e acompanhe as principais informações.
        </p>

        {error ? (
          <div className="mt-10 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800">
            Não foi possível carregar os concursos. Tente novamente mais tarde.
          </div>
        ) : exams && exams.length > 0 ? (
          <div className="mt-10 grid gap-5 sm:grid-cols-2">
            {exams.map((exam) => (
              <article key={exam.id} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">
                  {statusLabels[exam.status] ?? exam.status}
                </span>
                <h2 className="mt-4 text-xl font-bold text-blue-950">
                  {exam.title}
                </h2>
                {exam.registration_ends_at && (
                  <p className="mt-3 text-sm text-slate-600">
                    Inscrições até: {formatDate(exam.registration_ends_at)}
                  </p>
                )}
                {exam.exam_date && (
                  <p className="mt-1 text-sm text-slate-600">
                    Prova: {formatDate(exam.exam_date)}
                  </p>
                )}
                <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                  <Link
                    href={`/concursos/${exam.id}`}
                    className="inline-flex min-h-11 items-center justify-center rounded-lg border border-blue-200 px-4 py-3 text-sm font-bold text-blue-900 transition hover:bg-blue-50"
                  >
                    Ver detalhes
                  </Link>
                  <SelectExamButton examId={exam.id} />
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <div className="text-4xl">📚</div>
            <h2 className="mt-4 text-xl font-bold text-blue-950">
              Estamos preparando nosso catálogo!
            </h2>
            <p className="mx-auto mt-2 max-w-md text-slate-600">
              Em breve você encontrará aqui concursos, editais, bancas e oportunidades.
            </p>
          </div>
        )}
      </section>
    </main>
  );
}
