import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { ClearActionQuery } from "@/components/clear-action-query";
import ConfirmDeleteButton from "@/components/admin/confirm-delete-button";

function adminRedirect(path: string): never {
  redirect(path, "replace");
}

type Row = { id: string; [key: string]: unknown };
type Alternative = {
  id: string;
  question_id: string;
  label: string;
  content: string;
  sort_order: number;
};

const labels = ["A", "B", "C", "D", "E"] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function field(row: Row | null | undefined, name: string): string {
  const value = row?.[name];
  return typeof value === "string" ? value : "";
}

function booleanField(row: Row | null | undefined, name: string): boolean {
  return row?.[name] === true;
}

function validHttpsUrl(value: string): boolean {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

function optionLabel(row: Row): string {
  return field(row, "name") || field(row, "title") || row.id;
}

export default function AdminQuestoesPage({
  searchParams,
}: {
  searchParams: Promise<{ editar?: string; resultado?: string; codigo?: string; exam_id?: string; mock_exam_id?: string; past_exam_id?: string }>;
}) {
  return (
    <Suspense fallback={<main className="p-8">Carregando questões...</main>}>
      <AdminQuestoesContent searchParams={searchParams} />
    </Suspense>
  );
}

async function AdminQuestoesContent({
  searchParams,
}: {
  searchParams: Promise<{ editar?: string; resultado?: string; codigo?: string; exam_id?: string; mock_exam_id?: string; past_exam_id?: string }>;
}) {
  await connection();
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();

  if (authError || !authData?.claims) adminRedirect("/login");
  if (authData.claims.app_metadata?.role !== "admin") adminRedirect("/");

  async function saveQuestion(formData: FormData) {
    "use server";

    const client = await createClient();
    const { data: claimsData, error: claimsError } = await client.auth.getClaims();
    if (claimsError || !claimsData?.claims) adminRedirect("/login");
    if (claimsData.claims.app_metadata?.role !== "admin") adminRedirect("/");

    const id = String(formData.get("id") ?? "").trim();
    const statement = String(formData.get("statement") ?? "").trim();
    const explanation = String(formData.get("explanation") ?? "").trim();
    const difficulty = String(formData.get("difficulty") ?? "");
    const examId = String(formData.get("exam_id") ?? "").trim();
    const mockExamId = String(formData.get("mock_exam_id") ?? "").trim();
    const pastExamId = String(formData.get("past_exam_id") ?? "").trim();
    const boardId = String(formData.get("board_id") ?? "").trim();
    const subjectId = String(formData.get("subject_id") ?? "").trim();
    const topicId = String(formData.get("topic_id") ?? "").trim();
    const sourceLabel = String(formData.get("source_label") ?? "").trim();
    const sourceUrl = String(formData.get("source_url") ?? "").trim();
    const isPublished = String(formData.get("is_published") ?? "false") === "true";
    const correctLabel = String(formData.get("correct_label") ?? "").trim();

    const answers = labels.slice(0, 4).map((label) => ({
      label,
      content: String(formData.get(`alternative_${label}`) ?? "").trim(),
    }));
    const fifth = String(formData.get("alternative_E") ?? "").trim();
    if (fifth) answers.push({ label: "E", content: fifth });

    if (
      (id && !uuidPattern.test(id)) ||
      !statement ||
      statement.length > 20000 ||
      explanation.length > 20000 ||
      sourceLabel.length > 300 ||
      !validHttpsUrl(sourceUrl) ||
      !["", "easy", "medium", "hard"].includes(difficulty) ||
      !answers.every((answer) => answer.content && answer.content.length <= 5000) ||
      !answers.some((answer) => answer.label === correctLabel) ||
      (examId && !uuidPattern.test(examId)) ||
      (mockExamId && !uuidPattern.test(mockExamId)) ||
      (pastExamId && !uuidPattern.test(pastExamId)) ||
      (mockExamId && pastExamId) ||
      (boardId && !uuidPattern.test(boardId)) ||
      (subjectId && !uuidPattern.test(subjectId)) ||
      (topicId && !uuidPattern.test(topicId)) ||
      (topicId && !subjectId)
    ) {
      adminRedirect("/admin/questoes?resultado=dados-invalidos");
    }

    if (topicId) {
      const { data: topic, error: topicError } = await client
        .from("topics")
        .select("id")
        .eq("id", topicId)
        .eq("subject_id", subjectId)
        .maybeSingle();
      if (topicError || !topic) adminRedirect("/admin/questoes?resultado=topico-invalido");
    }

    const values = {
      statement,
      explanation: explanation || null,
      difficulty: difficulty || null,
      exam_id: examId || null,
      board_id: boardId || null,
      subject_id: subjectId || null,
      topic_id: topicId || null,
      source_label: sourceLabel || null,
      source_url: sourceUrl || null,
      is_published: isPublished,
    };

    let questionId = id;
    if (id) {
      const { data: updated, error: updateError } = await client
        .from("questions")
        .update(values)
        .eq("id", id)
        .select("id")
        .maybeSingle();
      if (updateError) adminRedirect("/admin/questoes?resultado=erro");
      if (!updated) adminRedirect("/admin/questoes?resultado=nao-encontrada");
    } else {
      const { data: created, error: insertError } = await client
        .from("questions")
        .insert(values)
        .select("id")
        .single();
      if (insertError || !created) adminRedirect("/admin/questoes?resultado=erro");
      questionId = created.id;
    }

    const { data: oldAlternatives, error: alternativesReadError } = await client
      .from("alternatives")
      .select("id, label, content, sort_order")
      .eq("question_id", questionId);
    if (alternativesReadError) adminRedirect("/admin/questoes?resultado=alternativas-erro");

    const existing = (oldAlternatives ?? []) as Alternative[];
    const savedIds: Record<string, string> = {};

    for (const answer of answers) {
      const old = existing.find((item) => item.label === answer.label);
      if (old) {
        const { data: updated, error: updateError } = await client
          .from("alternatives")
          .update({ content: answer.content, sort_order: labels.indexOf(answer.label as (typeof labels)[number]) + 1 })
          .eq("id", old.id)
          .eq("question_id", questionId)
          .select("id")
          .maybeSingle();
        if (updateError || !updated) adminRedirect("/admin/questoes?resultado=alternativas-erro");
        savedIds[answer.label] = updated.id;
      } else {
        const { data: inserted, error: insertError } = await client
          .from("alternatives")
          .insert({
            question_id: questionId,
            label: answer.label,
            content: answer.content,
            sort_order: labels.indexOf(answer.label as (typeof labels)[number]) + 1,
          })
          .select("id")
          .single();
        if (insertError || !inserted) adminRedirect("/admin/questoes?resultado=alternativas-erro");
        savedIds[answer.label] = inserted.id;
      }
    }

    const correctAlternativeId = savedIds[correctLabel];
    const { error: answerKeyError } = await client.rpc("admin_set_question_answer_key", {
      p_question_id: questionId,
      p_correct_alternative_id: correctAlternativeId,
    });
    if (answerKeyError) adminRedirect("/admin/questoes?resultado=gabarito-erro");

    const obsoleteIds = existing
      .filter((item) => !answers.some((answer) => answer.label === item.label))
      .map((item) => item.id);
    if (obsoleteIds.length) {
      const { error: deleteError } = await client
        .from("alternatives")
        .delete()
        .in("id", obsoleteIds)
        .eq("question_id", questionId);
      if (deleteError) adminRedirect("/admin/questoes?resultado=alternativas-erro");
    }

    if (mockExamId && isPublished) {
      const { data: mock, error: mockError } = await client.from("mock_exams")
        .select("id,exam_id").eq("id", mockExamId).maybeSingle();
      if (mockError || !mock || mock.exam_id !== examId) adminRedirect("/admin/questoes?resultado=contexto-invalido");
      const { data: existingLink, error: linkReadError } = await client.from("mock_questions")
        .select("question_id").eq("mock_exam_id", mockExamId).eq("question_id", questionId).maybeSingle();
      if (linkReadError) adminRedirect("/admin/questoes?resultado=vinculo-erro");
      if (!existingLink) {
        const { data: lastLink, error: lastError } = await client.from("mock_questions")
          .select("sort_order").eq("mock_exam_id", mockExamId).order("sort_order", { ascending: false }).limit(1).maybeSingle();
        if (lastError) adminRedirect("/admin/questoes?resultado=vinculo-erro");
        const { error: linkError } = await client.from("mock_questions").insert({
          mock_exam_id: mockExamId, question_id: questionId, sort_order: (lastLink?.sort_order ?? 0) + 1,
        });
        if (linkError) adminRedirect("/admin/questoes?resultado=vinculo-erro");
      }
    }

    if (pastExamId && isPublished) {
      const { data: pastExam, error: pastExamError } = await client.from("past_exams")
        .select("id,exam_id").eq("id", pastExamId).maybeSingle();
      if (pastExamError || !pastExam || pastExam.exam_id !== examId) adminRedirect("/admin/questoes?resultado=contexto-invalido");
      const { data: existingLink, error: linkReadError } = await client.from("past_exam_questions")
        .select("question_id").eq("past_exam_id", pastExamId).eq("question_id", questionId).maybeSingle();
      if (linkReadError) adminRedirect("/admin/questoes?resultado=vinculo-erro");
      if (!existingLink) {
        const { data: lastLink, error: lastError } = await client.from("past_exam_questions")
          .select("question_number,display_order").eq("past_exam_id", pastExamId)
          .order("display_order", { ascending: false }).limit(1).maybeSingle();
        if (lastError) adminRedirect("/admin/questoes?resultado=vinculo-erro");
        const { error: linkError } = await client.from("past_exam_questions").insert({
          past_exam_id: pastExamId, question_id: questionId,
          question_number: (lastLink?.question_number ?? 0) + 1,
          display_order: (lastLink?.display_order ?? 0) + 1,
        });
        if (linkError) adminRedirect("/admin/questoes?resultado=vinculo-erro");
      }
    }

    const contextQuery = mockExamId ? "&exam_id=" + examId + "&mock_exam_id=" + mockExamId :
      pastExamId ? "&exam_id=" + examId + "&past_exam_id=" + pastExamId : "";
    adminRedirect("/admin/questoes?resultado=" + ((mockExamId || pastExamId) && !isPublished ? "rascunho" : "salvo") + contextQuery);
  }

  async function deleteQuestion(formData: FormData) {
    "use server";
    const client = await createClient();
    const { data, error } = await client.auth.getClaims();
    if (error || !data?.claims) adminRedirect("/login");
    if (data.claims.app_metadata?.role !== "admin") adminRedirect("/");

    const id = String(formData.get("id") ?? "").trim();
    if (!uuidPattern.test(id)) adminRedirect("/admin/questoes?resultado=dados-invalidos");

    const { data: deleted, error: deleteError } = await client
      .from("questions").delete().eq("id", id).select("id").maybeSingle();
    if (deleteError) adminRedirect("/admin/questoes?resultado=erro-excluir");
    if (!deleted) adminRedirect("/admin/questoes?resultado=nao-encontrada");
    adminRedirect("/admin/questoes?resultado=excluida");
  }

  const params = await searchParams;
  const contextualExamId = params.exam_id && uuidPattern.test(params.exam_id) ? params.exam_id : "";
  const contextualMockId = params.mock_exam_id && uuidPattern.test(params.mock_exam_id) ? params.mock_exam_id : "";
  const contextualPastExamId = params.past_exam_id && uuidPattern.test(params.past_exam_id) ? params.past_exam_id : "";
  const [
    { data: questions, error: questionsError },
    { data: exams, error: examsError },
    { data: boards, error: boardsError },
    { data: subjects, error: subjectsError },
    { data: topics, error: topicsError },
    { data: allAlternatives, error: allAlternativesError },
  ] = await Promise.all([
    supabase.from("questions").select("id, statement, explanation, difficulty, exam_id, board_id, subject_id, topic_id, source_label, source_url, is_published, created_at").order("created_at", { ascending: false }),
    supabase.from("exams").select("id, title").order("title"),
    supabase.from("boards").select("id, name").order("name"),
    supabase.from("subjects").select("id, name").order("name"),
    supabase.from("topics").select("id, subject_id, name").order("name"),
    supabase.from("alternatives").select("id, question_id, label, content, sort_order").order("sort_order"),
  ]);

  const alternativesByQuestion = new Map<string, Map<string, string>>();
  for (const alternative of (allAlternatives ?? []) as Alternative[]) {
    const current = alternativesByQuestion.get(alternative.question_id) ?? new Map<string, string>();
    current.set(alternative.label, alternative.content);
    alternativesByQuestion.set(alternative.question_id, current);
  }

  const messages: Record<string, string> = {
    salvo: "Questão salva. O gabarito foi atualizado e o vínculo foi incluído quando aplicável.",
    rascunho: "Questão salva como rascunho. Publique-a para disponibilizá-la aos alunos e incluí-la no simulado ou prova anterior.",
    excluida: "Questão excluída com sucesso.",
    "erro-excluir": "Não foi possível excluir a questão. Ela pode estar vinculada a tentativas ou provas anteriores.",
    "dados-invalidos": "Preencha o enunciado, as alternativas A–D e escolha um gabarito válido. A alternativa E é opcional.",
    "topico-invalido": "O tópico selecionado não pertence à disciplina escolhida.",
    erro: "Não foi possível salvar a questão.",
    "nao-encontrada": "A questão que você tentou editar não foi encontrada.",
    "alternativas-erro": "A questão foi salva, mas houve uma falha ao atualizar as alternativas. Revise e salve novamente.",
    "gabarito-erro": "Não foi possível gravar o gabarito. Confira as alternativas e tente novamente.",
    "contexto-invalido": "O simulado ou prova anterior não pertence ao concurso selecionado.",
    "vinculo-erro": "A questão foi salva, mas não foi possível vinculá-la ao simulado ou prova anterior. Revise os vínculos e tente novamente.",
  };

  const loadError = questionsError || examsError || boardsError || subjectsError || topicsError || allAlternativesError;
  const message = params.resultado ? messages[params.resultado] : undefined;
  const referenceData = [
    { label: "concurso", error: examsError },
    { label: "banca", error: boardsError },
    { label: "disciplina", error: subjectsError },
    { label: "tópico", error: topicsError },
  ].find((item) => item.error);

  function referenceSelect(
    name: "exam_id" | "board_id" | "subject_id" | "topic_id",
    label: string,
    rows: Row[],
    selected: string,
  ) {
    return (
      <label className="block text-sm font-semibold text-slate-700">
        {label}
        <select name={name} defaultValue={selected} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
          <option value="">Não informado</option>
          {rows.map((row) => (
            <option key={row.id} value={row.id}>
              {optionLabel(row)}
            </option>
          ))}
        </select>
      </label>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100">
      <ClearActionQuery />
      <header className="bg-blue-950 px-6 py-5 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div>
            <p className="text-2xl font-extrabold">Aprova<span className="text-amber-400">+</span></p>
            <p className="mt-1 text-sm text-blue-200">Gerenciamento de questões</p>
          </div>
          <Link href="/admin" className="text-sm font-semibold underline">Voltar ao painel</Link>
        </div>
      </header>

      <section className="mx-auto max-w-6xl space-y-8 px-6 py-10">
        <div>
          <p className="font-bold uppercase tracking-widest text-amber-600">Administração</p>
          <h1 className="mt-2 text-3xl font-extrabold text-blue-950">Banco de questões</h1>
          <p className="mt-2 text-slate-600">Cadastre questões, alternativas, gabaritos e explicações.</p>
          {contextualMockId && <p className="mt-3 rounded-xl bg-blue-50 p-4 text-sm text-blue-950">A questão será adicionada automaticamente ao simulado selecionado.</p>}
          {contextualPastExamId && <p className="mt-3 rounded-xl bg-blue-50 p-4 text-sm text-blue-950">A questão será adicionada automaticamente à prova anterior selecionada.</p>}
        </div>

        {message && <p role="status" className="rounded-xl bg-blue-50 p-4 text-sm text-blue-950">{message}</p>}
        {loadError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar todos os dados. Verifique as tabelas e tente atualizar a página.</p>}
        {allAlternativesError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">Não foi possível carregar as alternativas das questões.</p>}
        {referenceData && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Não foi possível carregar {referenceData.label}s. O cadastro pode ficar incompleto.</p>}

        <details className="rounded-2xl bg-white p-6 shadow-sm">
          <summary className="cursor-pointer list-none text-xl font-bold text-blue-950">Cadastrar questão <span className="float-right text-sm text-blue-700">+</span></summary>
        <form action={saveQuestion} className="mt-4 space-y-5 rounded-2xl bg-slate-50 p-6 shadow-sm">
          {contextualMockId && <input type="hidden" name="mock_exam_id" value={contextualMockId} />}
          {contextualPastExamId && <input type="hidden" name="past_exam_id" value={contextualPastExamId} />}
          <h3 className="text-lg font-bold text-blue-950">Cadastrar questão</h3>

          <label className="block text-sm font-semibold text-slate-700">Enunciado *
            <textarea name="statement" required maxLength={20000} rows={6} defaultValue="" className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Digite o enunciado completo da questão." />
          </label>

          <div className="grid gap-4 md:grid-cols-2">
            {referenceSelect("exam_id", "Concurso", (exams ?? []) as Row[], contextualExamId )}
            {referenceSelect("board_id", "Banca", (boards ?? []) as Row[], "" )}
            {referenceSelect("subject_id", "Disciplina", (subjects ?? []) as Row[], "" )}
            {referenceSelect("topic_id", "Tópico", (topics ?? []) as Row[], "" )}
          </div>
          <p className="text-xs text-slate-500">O tópico deve pertencer à disciplina selecionada. Se necessário, deixe o tópico como “Não informado”.</p>

          <fieldset className="space-y-3">
            <legend className="text-sm font-bold text-blue-950">Alternativas</legend>
            {labels.map((label) => (
              <label key={label} className="block text-sm font-semibold text-slate-700">
                Alternativa {label}{label !== "E" ? " *" : " (opcional)"}
                <textarea
                  name={`alternative_${label}`}
                  required={label !== "E"}
                  maxLength={5000}
                  rows={2}
                  defaultValue=""
                  className="mt-1 w-full rounded-lg border border-slate-300 p-3"
                  placeholder={label === "E" ? "Preencha somente se a questão tiver cinco alternativas." : `Texto da alternativa ${label}`}
                />
              </label>
            ))}
          </fieldset>

          <label className="block text-sm font-semibold text-slate-700">Gabarito *
            <select name="correct_label" required defaultValue="" className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
              <option value="" disabled>Selecione a alternativa correta</option>
              {labels.map((label) => <option key={label} value={label}>{label}</option>)}
            </select>
          </label>
          

          <label className="block text-sm font-semibold text-slate-700">Explicação / comentário
            <textarea name="explanation" maxLength={20000} rows={4} defaultValue="" className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Explique por que a alternativa escolhida está correta." />
          </label>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-sm font-semibold text-slate-700">Fonte / identificação
              <input name="source_label" maxLength={300} defaultValue="" className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="Ex.: PC-RO 2022 — Cebraspe" />
            </label>
            <label className="block text-sm font-semibold text-slate-700">Link da fonte (HTTPS)
              <input name="source_url" type="url" defaultValue="" className="mt-1 w-full rounded-lg border border-slate-300 p-3" placeholder="https://..." />
            </label>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-sm font-semibold text-slate-700">Dificuldade
              <select name="difficulty" defaultValue="" className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
                <option value="">Não informada</option>
                <option value="easy">Fácil</option>
                <option value="medium">Média</option>
                <option value="hard">Difícil</option>
              </select>
            </label>
            <label className="block text-sm font-semibold text-slate-700">Disponibilidade
              <select name="is_published" defaultValue={"false"} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
                <option value="false">Salvar como rascunho</option>
                <option value="true">Publicar para os alunos</option>
              </select>
            </label>
          </div>

          <button className="rounded-lg bg-blue-950 px-6 py-3 font-bold text-white hover:bg-blue-900">
            Cadastrar questão
          </button>
        </form>

        </details>

        <section className="space-y-4">
          <h2 className="text-xl font-bold text-blue-950">Questões cadastradas</h2>
          {questionsError ? (
            <p className="rounded-xl bg-white p-5 text-slate-600">A lista de questões não pôde ser carregada.</p>
          ) : questions?.length ? (
            <div className="space-y-3">
              {(questions as Row[]).map((question) => (
                <article key={question.id} className="rounded-xl bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-blue-950">{field(question, "statement").slice(0, 220)}{field(question, "statement").length > 220 ? "…" : ""}</p>
                      <p className="mt-2 text-xs text-slate-500">
                        {booleanField(question, "is_published") ? "Publicada" : "Rascunho"}
                        {" · "}
                        {field(question, "difficulty") || "Dificuldade não informada"}
                      </p>
                    </div>
                    <details className="shrink-0">
                      <summary className="cursor-pointer list-none rounded-lg border border-blue-900 px-4 py-2 text-sm font-semibold text-blue-950">Editar</summary>
                      <div className="mt-4 w-full">
                        <form action={saveQuestion} className="space-y-5 rounded-2xl bg-slate-50 p-6 shadow-sm">
                          <input type="hidden" name="id" value={question.id} />
                          <label className="block text-sm font-semibold text-slate-700">Enunciado *
                            <textarea name="statement" required maxLength={20000} rows={6} defaultValue={field(question, "statement")} className="mt-1 w-full rounded-lg border border-slate-300 p-3" />
                          </label>
                          <div className="grid gap-4 md:grid-cols-2">
                            {referenceSelect("exam_id", "Concurso", (exams ?? []) as Row[], field(question, "exam_id"))}
                            {referenceSelect("board_id", "Banca", (boards ?? []) as Row[], field(question, "board_id"))}
                            {referenceSelect("subject_id", "Disciplina", (subjects ?? []) as Row[], field(question, "subject_id"))}
                            {referenceSelect("topic_id", "Tópico", (topics ?? []) as Row[], field(question, "topic_id"))}
                          </div>
                          <fieldset className="space-y-3">
                            <legend className="text-sm font-bold text-blue-950">Alternativas</legend>
                            {labels.map((label) => (
                              <label key={label} className="block text-sm font-semibold text-slate-700">
                                Alternativa {label}{label !== "E" ? " *" : " (opcional)"}
                                <textarea name={`alternative_${label}`} required={label !== "E"} maxLength={5000} rows={2} defaultValue={alternativesByQuestion.get(question.id)?.get(label) ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 p-3" />
                              </label>
                            ))}
                          </fieldset>
                          <label className="block text-sm font-semibold text-slate-700">Gabarito *
                            <select name="correct_label" required defaultValue="" className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
                              <option value="" disabled>Selecione a alternativa correta</option>
                              {labels.map((label) => <option key={label} value={label}>{label}</option>)}
                            </select>
                          </label>
                          <label className="block text-sm font-semibold text-slate-700">Explicação / comentário
                            <textarea name="explanation" maxLength={20000} rows={4} defaultValue={field(question, "explanation")} className="mt-1 w-full rounded-lg border border-slate-300 p-3" />
                          </label>
                          <div className="grid gap-4 md:grid-cols-2">
                            <label className="block text-sm font-semibold text-slate-700">Fonte / identificação
                              <input name="source_label" maxLength={300} defaultValue={field(question, "source_label")} className="mt-1 w-full rounded-lg border border-slate-300 p-3" />
                            </label>
                            <label className="block text-sm font-semibold text-slate-700">Link da fonte (HTTPS)
                              <input name="source_url" type="url" defaultValue={field(question, "source_url")} className="mt-1 w-full rounded-lg border border-slate-300 p-3" />
                            </label>
                          </div>
                          <div className="grid gap-4 md:grid-cols-2">
                            <label className="block text-sm font-semibold text-slate-700">Dificuldade
                              <select name="difficulty" defaultValue={field(question, "difficulty")} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
                                <option value="">Não informada</option><option value="easy">Fácil</option><option value="medium">Média</option><option value="hard">Difícil</option>
                              </select>
                            </label>
                            <label className="block text-sm font-semibold text-slate-700">Disponibilidade
                              <select name="is_published" defaultValue={booleanField(question, "is_published") ? "true" : "false"} className="mt-1 w-full rounded-lg border border-slate-300 p-3">
                                <option value="false">Salvar como rascunho</option><option value="true">Publicar para os alunos</option>
                              </select>
                            </label>
                          </div>
                          <button className="rounded-lg bg-blue-950 px-6 py-3 font-bold text-white">Salvar alterações</button>
                        </form>
                      </div>
                    </details>
                    <form action={deleteQuestion} className="shrink-0">
                      <input type="hidden" name="id" value={question.id} />
                      <ConfirmDeleteButton />
                    </form>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">Nenhuma questão cadastrada.</p>
          )}
        </section>
      </section>
    </main>
  );
}
