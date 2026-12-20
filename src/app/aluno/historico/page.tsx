import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

type Params = { page?: string; subject?: string; result?: string; q?: string };
type Attempt = { id: string; question_id: string; selected_alternative_id: string | null; is_correct: boolean | null; answered_at: string; duration_seconds: number | null };
type Question = { id: string; statement: string; explanation: string | null; subject_id: string | null };
type Alternative = { id: string; label: string; content: string };
type Subject = { id: string; name: string };
const PAGE_SIZE = 20;

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Data não disponível" : date.toLocaleString("pt-BR", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Manaus" });
}
function formatDuration(value: number | null) {
  if (value === null || !Number.isFinite(value) || value < 0) return "";
  if (value < 60) return value + "s";
  const minutes = Math.floor(value / 60), seconds = value % 60;
  return seconds ? minutes + "min " + seconds + "s" : minutes + "min";
}
function pageHref(page: number, filters: { subject: string; result: string; q: string }) {
  const params = new URLSearchParams();
  if (page > 1) params.set("page", String(page));
  if (filters.subject) params.set("subject", filters.subject);
  if (filters.result) params.set("result", filters.result);
  if (filters.q) params.set("q", filters.q);
  return "/aluno/historico" + (params.size ? "?" + params.toString() : "");
}

export default function AlunoHistoricoPage({ searchParams }: { searchParams: Promise<Params> }) {
  return <Suspense fallback={<main className="p-8">Carregando histórico...</main>}><AlunoHistoricoContent searchParams={searchParams} /></Suspense>;
}

async function AlunoHistoricoContent({ searchParams }: { searchParams: Promise<Params> }) {
  await connection();
  const params = await searchParams;
  const requestedPage = Number.parseInt(params.page ?? "1", 10);
  const page = Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const subjectFilter = params.subject ?? "";
  const resultFilter = ["correct", "incorrect", "ungraded"].includes(params.result ?? "") ? params.result! : "";
  const searchTerm = (params.q ?? "").trim().slice(0, 100);

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  if (authError || !authData?.claims?.sub) redirect("/login");
  if (authData.claims.app_metadata?.role === "admin") redirect("/admin");
  const userId = authData.claims.sub;

  const [{ data: subjects, error: subjectsError }, matchingQuestions] = await Promise.all([
    supabase.from("subjects").select("id, name").order("name"),
    subjectFilter || searchTerm
      ? (() => {
          let query = supabase.from("questions").select("id");
          if (subjectFilter) query = query.eq("subject_id", subjectFilter);
          if (searchTerm) query = query.ilike("statement", "%" + searchTerm.replace(/[%_]/g, "\\$&") + "%");
          return query.limit(10000);
        })()
      : Promise.resolve({ data: null, error: null }),
  ]);
  const matchingIds = matchingQuestions.data?.map((item) => item.id) ?? null;
  const noMatches = Boolean((subjectFilter || searchTerm) && (matchingQuestions.error || !matchingIds?.length));

  let query = supabase.from("question_attempts")
    .select("id, question_id, selected_alternative_id, is_correct, answered_at, duration_seconds", { count: "exact" })
    .eq("user_id", userId).order("answered_at", { ascending: false }).order("id", { ascending: false });
  if (noMatches) query = query.eq("question_id", "00000000-0000-0000-0000-000000000000");
  else if (matchingIds) query = query.in("question_id", matchingIds);
  if (resultFilter === "correct") query = query.eq("is_correct", true);
  if (resultFilter === "incorrect") query = query.eq("is_correct", false);
  if (resultFilter === "ungraded") query = query.is("is_correct", null);
  const attemptsResult = await query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const rows = (attemptsResult.data ?? []) as Attempt[];
  const total = attemptsResult.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (page > totalPages) redirect(pageHref(totalPages, { subject: subjectFilter, result: resultFilter, q: searchTerm }));
  const safePage = Math.min(page, totalPages);
  const questionIds = [...new Set(rows.map((item) => item.question_id))];
  const alternativeIds = [...new Set(rows.map((item) => item.selected_alternative_id).filter((id): id is string => Boolean(id)))];

  const [questionsResult, alternativesResult] = await Promise.all([
    questionIds.length ? supabase.from("questions").select("id, statement, explanation, subject_id").in("id", questionIds) : Promise.resolve({ data: [], error: null }),
    alternativeIds.length ? supabase.from("alternatives").select("id, label, content").in("id", alternativeIds) : Promise.resolve({ data: [], error: null }),
  ]);
  const questionMap = new Map(((questionsResult.data ?? []) as Question[]).map((item) => [item.id, item]));
  const alternativeMap = new Map(((alternativesResult.data ?? []) as Alternative[]).map((item) => [item.id, item]));
  const subjectIds = [...new Set([...questionMap.values()].map((item) => item.subject_id).filter((id): id is string => Boolean(id)))];
  const { data: relatedSubjects } = subjectIds.length ? await supabase.from("subjects").select("id, name").in("id", subjectIds) : { data: [] as Subject[] };
  const subjectMap = new Map(((relatedSubjects ?? []) as Subject[]).map((item) => [item.id, item.name]));
  // As estatísticas consideram todos os registros que correspondem aos filtros,
  // e não apenas os 20 itens da página atual.
  let correctStatsQuery = supabase.from("question_attempts")
    .select("id", { count: "exact", head: true }).eq("user_id", userId).eq("is_correct", true);
  let incorrectStatsQuery = supabase.from("question_attempts")
    .select("id", { count: "exact", head: true }).eq("user_id", userId).eq("is_correct", false);
  for (const statsQuery of [correctStatsQuery, incorrectStatsQuery]) {
    if (noMatches) statsQuery.eq("question_id", "00000000-0000-0000-0000-000000000000");
    else if (matchingIds) statsQuery.in("question_id", matchingIds);
  }
  // Os cartões de estatísticas acompanham também o filtro de resultado.
  if (resultFilter === "incorrect" || resultFilter === "ungraded") {
    correctStatsQuery.eq("is_correct", resultFilter === "ungraded" ? null : false);
  }
  if (resultFilter === "correct" || resultFilter === "ungraded") {
    incorrectStatsQuery.eq("is_correct", resultFilter === "ungraded" ? null : true);
  }
  const [correctStats, incorrectStats] = await Promise.all([
    correctStatsQuery,
    incorrectStatsQuery,
  ]);
  const correct = correctStats.count ?? 0;
  const incorrect = incorrectStats.count ?? 0;
  const evaluated = correct + incorrect;
  const rate = evaluated ? Math.round(correct / evaluated * 100) : 0;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
        <Link href="/" className="text-2xl font-extrabold text-blue-950">Aprova<span className="text-amber-500">+</span></Link>
        <Link href="/aluno" className="text-sm font-semibold text-blue-800">Voltar ao painel</Link>
      </div></header>
      <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <p className="font-bold uppercase tracking-widest text-amber-600">Área do aluno</p>
        <h1 className="mt-2 text-3xl font-extrabold text-blue-950">Histórico de questões</h1>
        <p className="mt-3 text-slate-600">Consulte suas respostas, resultados e explicações. O histórico agora permite navegar por todos os registros em páginas.</p>
        {attemptsResult.error ? <p role="alert" className="mt-8 rounded-xl border border-red-200 bg-red-50 p-5 text-red-800">Não foi possível carregar seu histórico. Tente novamente mais tarde.</p> : <>
          <form method="get" className="mt-7 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm font-semibold text-slate-700">Buscar no enunciado<input name="q" type="search" maxLength={100} defaultValue={searchTerm} placeholder="Digite uma palavra..." className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 font-normal" /></label>
            <label className="text-sm font-semibold text-slate-700">Disciplina<select name="subject" defaultValue={subjectFilter} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal"><option value="">Todas as disciplinas</option>{((subjects ?? []) as Subject[]).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="text-sm font-semibold text-slate-700">Resultado<select name="result" defaultValue={resultFilter} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal"><option value="">Todos</option><option value="correct">Acertos</option><option value="incorrect">Erros</option><option value="ungraded">Não avaliadas</option></select></label>
            <div className="flex items-end gap-2"><button type="submit" className="min-h-11 flex-1 rounded-lg bg-blue-950 px-4 py-2 font-semibold text-white">Filtrar</button><Link href="/aluno/historico" className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">Limpar</Link></div>
          </form>
          {subjectsError && <p role="status" className="mt-3 text-sm text-amber-800">A lista de disciplinas não pôde ser carregada.</p>}
          {(questionsResult.error || alternativesResult.error || matchingQuestions.error) && <p role="status" className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Algumas informações complementares não puderam ser carregadas.</p>}
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm font-semibold text-slate-500">Registros encontrados</p><p className="mt-2 text-3xl font-extrabold text-blue-950">{total.toLocaleString("pt-BR")}</p></article>
            <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm font-semibold text-slate-500">Acertos encontrados</p><p className="mt-2 text-3xl font-extrabold text-emerald-700">{correct}</p></article>
            <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm font-semibold text-slate-500">Erros encontrados</p><p className="mt-2 text-3xl font-extrabold text-red-700">{incorrect}</p></article>
            <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm font-semibold text-slate-500">Aproveitamento dos resultados</p><p className="mt-2 text-3xl font-extrabold text-blue-950">{rate}%</p></article>
          </div>
          <section className="mt-10">
            <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-2xl font-extrabold text-blue-950">Tentativas anteriores</h2><p className="mt-1 text-sm text-slate-500">Página {safePage} de {totalPages} · {rows.length} registros exibidos</p></div></div>
            {rows.length ? <div className="mt-5 space-y-4">{rows.map((attempt) => {
              const question = questionMap.get(attempt.question_id);
              const alternative = attempt.selected_alternative_id ? alternativeMap.get(attempt.selected_alternative_id) : null;
              const subjectName = question?.subject_id ? subjectMap.get(question.subject_id) : null;
              return <article key={attempt.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2"><span className={"rounded-full px-3 py-1 text-xs font-bold " + (attempt.is_correct === true ? "bg-emerald-50 text-emerald-800" : attempt.is_correct === false ? "bg-red-50 text-red-800" : "bg-slate-100 text-slate-700")}>{attempt.is_correct === true ? "Acertou" : attempt.is_correct === false ? "Errou" : "Não avaliada"}</span><span className="text-xs text-slate-500">{formatDate(attempt.answered_at)}</span></div>
                <p className="mt-4 whitespace-pre-wrap font-semibold leading-7 text-blue-950">{question?.statement ?? "O enunciado desta questão não está disponível."}</p>
                {subjectName && <p className="mt-2 text-xs font-semibold text-slate-500">{subjectName}</p>}
                <p className="mt-3 text-sm text-slate-700"><strong>Sua resposta:</strong>{" "}{alternative ? alternative.label + ") " + alternative.content : "Alternativa não disponível"}</p>
                {question?.explanation ? <details className="mt-4 rounded-xl bg-blue-50 p-4"><summary className="cursor-pointer font-bold text-blue-950">Ver explicação da questão</summary><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-blue-950">{question.explanation}</p></details> : <p className="mt-3 text-xs text-slate-500">Esta questão não possui explicação cadastrada.</p>}
                {attempt.duration_seconds !== null && <p className="mt-3 text-xs text-slate-500">Tempo para responder: {formatDuration(attempt.duration_seconds)}</p>}
              </article>;
            })}</div> : <p className="mt-5 rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">Nenhuma tentativa encontrada com esses filtros. Ajuste os filtros ou comece a praticar!</p>}
            {totalPages > 1 && <nav aria-label="Paginação do histórico" className="mt-7 flex flex-wrap items-center justify-between gap-3">
              <Link aria-disabled={safePage <= 1} tabIndex={safePage <= 1 ? -1 : 0} href={pageHref(Math.max(1, safePage - 1), { subject: subjectFilter, result: resultFilter, q: searchTerm })} className={"rounded-lg border px-4 py-2.5 text-sm font-semibold " + (safePage <= 1 ? "pointer-events-none border-slate-200 text-slate-400" : "border-slate-300 text-blue-950 hover:bg-white")}>← Anterior</Link>
              <span className="text-sm text-slate-600">Página {safePage} de {totalPages}</span>
              <Link aria-disabled={safePage >= totalPages} tabIndex={safePage >= totalPages ? -1 : 0} href={pageHref(Math.min(totalPages, safePage + 1), { subject: subjectFilter, result: resultFilter, q: searchTerm })} className={"rounded-lg border px-4 py-2.5 text-sm font-semibold " + (safePage >= totalPages ? "pointer-events-none border-slate-200 text-slate-400" : "border-slate-300 text-blue-950 hover:bg-white")}>Próxima →</Link>
            </nav>}
          </section>
        </>}
        <div className="mt-10 flex flex-wrap gap-3"><Link href="/aluno/questoes" className="rounded-lg bg-blue-950 px-5 py-3 font-semibold text-white">Resolver questões</Link><Link href="/aluno/desempenho" className="rounded-lg border border-blue-950 px-5 py-3 font-semibold text-blue-950">Ver meu desempenho</Link></div>
      </section>
    </main>
  );
}
