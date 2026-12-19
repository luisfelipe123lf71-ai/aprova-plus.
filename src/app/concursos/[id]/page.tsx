import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SelectExamButton from "../select-exam-button";

export const instant = false;

const statusLabels: Record<string, string> = {
  planned: "Previsto",
  authorized: "Autorizado",
  notice_published: "Edital publicado",
  registration_open: "Inscrições abertas",
  in_progress: "Em andamento",
  finished: "Encerrado",
  suspended: "Suspenso",
};

function formatDate(value: string | null) {
  if (!value) return null;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Manaus",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(new Date(value));
}

function safeExternalUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function DetailRow({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="border-b border-slate-100 py-3 last:border-0">
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className="mt-1 font-semibold text-slate-800">{value}</dd>
    </div>
  );
}

export default async function ConcursoDetalhesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    notFound();
  }

  const supabase = await createClient();
  const { data: exam, error } = await supabase
    .from("exams")
    .select("id, title, status, institution_id, board_id, notice_url, registration_url, registration_starts_at, registration_ends_at, exam_date, published_at")
    .eq("id", id)
    .maybeSingle();

  if (error || !exam) notFound();

  const [institutionResult, boardResult, positionsResult] = await Promise.all([
    exam.institution_id
      ? supabase.from("institutions").select("name, acronym, website_url").eq("id", exam.institution_id).maybeSingle()
      : Promise.resolve({ data: null }),
    exam.board_id
      ? supabase.from("boards").select("name, website_url, description").eq("id", exam.board_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("positions")
      .select("id, title, vacancies, salary, education_level, description")
      .eq("exam_id", id)
      .order("created_at", { ascending: true }),
  ]);

  const institution = institutionResult.data;
  const board = boardResult.data;
  const positions = positionsResult.data ?? [];
  const noticeUrl = safeExternalUrl(exam.notice_url);
  const registrationUrl = safeExternalUrl(exam.registration_url);
  const institutionUrl = safeExternalUrl(institution?.website_url ?? null);
  const boardUrl = safeExternalUrl(board?.website_url ?? null);

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b bg-white px-6 py-5">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <Link href="/" className="text-2xl font-extrabold text-blue-950">
            Aprova<span className="text-amber-500">+</span>
          </Link>
          <Link href="/concursos" className="text-sm font-semibold text-blue-800">
            Voltar ao catálogo
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-5xl px-6 py-10">
        <Link href="/concursos" className="text-sm font-semibold text-blue-800 hover:underline">
          ← Todos os concursos
        </Link>

        <div className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
          <span className="inline-flex rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">
            {statusLabels[exam.status] ?? exam.status}
          </span>
          <h1 className="mt-4 text-3xl font-extrabold text-blue-950">{exam.title}</h1>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-600">
              Comece a organizar sua preparação para este concurso.
            </p>
            <SelectExamButton examId={exam.id} />
          </div>
          <div className="mt-7 grid gap-8 md:grid-cols-2">
            <div>
              <h2 className="text-lg font-bold text-blue-950">Informações gerais</h2>
              <dl className="mt-2">
                <DetailRow
                  label="Órgão / instituição"
                  value={institution ? [institution.name, institution.acronym].filter(Boolean).join(" (") + (institution.acronym ? ")" : "") : null}
                />
                <DetailRow label="Banca organizadora" value={board?.name ?? null} />
              </dl>
              {(institutionUrl || boardUrl) && (
                <div className="mt-5 flex flex-wrap gap-4 text-sm font-semibold text-blue-800">
                  {institutionUrl && <a href={institutionUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">Site do órgão ↗</a>}
                  {boardUrl && <a href={boardUrl} target="_blank" rel="noopener noreferrer" className="hover:underline">Site da banca ↗</a>}
                </div>
              )}
              {board?.description && (
                <p className="mt-4 text-sm leading-6 text-slate-600">{board.description}</p>
              )}
            </div>

            <div>
              <h2 className="text-lg font-bold text-blue-950">Links importantes</h2>
              <div className="mt-3 flex flex-col gap-3">
                {noticeUrl ? (
                  <a href={noticeUrl} target="_blank" rel="noopener noreferrer" className="rounded-xl bg-blue-900 px-5 py-3 text-center font-bold text-white hover:bg-blue-800">
                    Consultar edital ↗
                  </a>
                ) : (
                  <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Edital ainda não informado.</p>
                )}
                {registrationUrl ? (
                  <a href={registrationUrl} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-blue-200 px-5 py-3 text-center font-bold text-blue-900 hover:bg-blue-50">
                    Página de inscrição ↗
                  </a>
                ) : (
                  <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Link de inscrição ainda não informado.</p>
                )}
              </div>
            </div>
          </div>
        </div>

        <section className="mt-8">
          <h2 className="text-2xl font-extrabold text-blue-950">Datas importantes</h2>
          <p className="mt-2 text-slate-600">Acompanhe os principais prazos deste concurso.</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Edital publicado", exam.published_at],
              ["Início das inscrições", exam.registration_starts_at],
              ["Fim das inscrições", exam.registration_ends_at],
              ["Data da prova", exam.exam_date],
            ].map(([label, value]) => (
              <article key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-semibold text-slate-500">{label}</p>
                <p className="mt-2 text-lg font-extrabold text-blue-950">
                  {formatDate(value) ?? "Ainda não informada"}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section className="mt-8">
          <h2 className="text-2xl font-extrabold text-blue-950">Cargos disponíveis</h2>
          <p className="mt-2 text-slate-600">Confira vagas, remuneração e escolaridade informadas para este concurso.</p>
          {positions.length > 0 ? (
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {positions.map((position) => (
                <article key={position.id} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <h3 className="text-lg font-bold text-blue-950">{position.title}</h3>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl bg-blue-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Vagas</p>
                      <p className="mt-1 text-xl font-extrabold text-blue-950">
                        {position.vacancies === null ? "A definir" : position.vacancies}
                      </p>
                    </div>
                    <div className="rounded-xl bg-amber-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Remuneração</p>
                      <p className="mt-1 text-xl font-extrabold text-blue-950">
                        {position.salary === null ? "A definir" : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(position.salary))}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 rounded-xl bg-slate-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Escolaridade</p>
                    <p className="mt-1 font-semibold text-slate-800">{position.education_level || "Não informada"}</p>
                  </div>
                  {position.description && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">{position.description}</p>}
                </article>
              ))}
            </div>
          ) : (
            <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">
              Os cargos deste concurso ainda não foram cadastrados.
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
