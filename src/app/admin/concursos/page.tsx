import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { ClearActionQuery } from "@/components/clear-action-query";
import ConfirmDeleteButton from "@/components/admin/confirm-delete-button";

function adminRedirect(path: string): never {
  redirect(path, "replace");
}

type Row = { id: string; [key: string]: unknown };

const statuses = [
  ["planned", "Previsto"],
  ["authorized", "Autorizado"],
  ["notice_published", "Edital publicado"],
  ["registration_open", "Inscrições abertas"],
  ["in_progress", "Em andamento"],
  ["finished", "Encerrado"],
  ["suspended", "Suspenso"],
] as const;

const manausFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Manaus",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function field(row: Row, name: string): string {
  const value = row[name];
  return typeof value === "string" ? value : "";
}

function optionLabel(row: Row): string {
  for (const name of ["name", "title", "acronym"]) {
    const value = field(row, name);
    if (value) return value;
  }
  return row.id;
}

function localParts(timestamp: number): Record<string, string> {
  return Object.fromEntries(
    manausFormatter
      .formatToParts(new Date(timestamp))
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
}

function utcToManausDate(value: string): string {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "";
  const parts = localParts(timestamp);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function utcToManausDateTime(value: string): string {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "";
  const parts = localParts(timestamp);
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

function manausDateTimeToUtc(value: string): string | null {
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!match) return null;

  const [, yearText, monthText, dayText, hourText, minuteText, secondText] =
    match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText ?? "0");
  const wallTime = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(wallTime);

  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute ||
    check.getUTCSeconds() !== second
  ) {
    return null;
  }

  let candidate = wallTime;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const parts = localParts(candidate);
    const representedWallTime = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    const correction = wallTime - representedWallTime;
    if (correction === 0) return new Date(candidate).toISOString();
    candidate += correction;
  }

  return null;
}

function manausDateToUtc(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return manausDateTimeToUtc(`${value}T00:00:00`);
}

function isValidHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname.length > 0 &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

export default function AdminConcursosPage({
  searchParams,
}: {
  searchParams: Promise<{ resultado?: string; codigo?: string; concurso?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-slate-100 p-6">
          <p className="mx-auto max-w-6xl text-blue-950">
            Carregando concursos...
          </p>
        </main>
      }
    >
      <AdminConcursosContent searchParams={searchParams} />
    </Suspense>
  );
}

async function AdminConcursosContent({
  searchParams,
}: {
  searchParams: Promise<{ resultado?: string; codigo?: string; concurso?: string }>;
}) {
  await connection();
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();

  if (authError || !authData?.claims) adminRedirect("/login");
  if (authData.claims.app_metadata?.role !== "admin") adminRedirect("/");

  async function saveExam(formData: FormData) {
    "use server";

    const client = await createClient();
    const { data, error } = await client.auth.getClaims();
    if (error || !data?.claims) adminRedirect("/login");
    if (data.claims.app_metadata?.role !== "admin") adminRedirect("/");

    const title = String(formData.get("title") ?? "").trim();
    const status = String(formData.get("status") ?? "");
    const id = String(formData.get("id") ?? "").trim();
    const feedbackQuery = id ? `&concurso=${encodeURIComponent(id)}#concurso-${id}` : "";

    if (
      !title ||
      !statuses.some(([value]) => value === status) ||
      (id && !uuidPattern.test(id))
    ) {
      adminRedirect(`/admin/concursos?resultado=dados-invalidos${feedbackQuery}`);
    }

    const nullable = (name: string) => {
      const value = String(formData.get(name) ?? "").trim();
      return value || null;
    };

    const institutionId = nullable("institution_id");
    const boardId = nullable("board_id");
    if (
      (institutionId && !uuidPattern.test(institutionId)) ||
      (boardId && !uuidPattern.test(boardId))
    ) {
      adminRedirect(`/admin/concursos?resultado=dados-invalidos${feedbackQuery}`);
    }

    const noticeUrl = nullable("notice_url");
    const registrationUrl = nullable("registration_url");
    if (
      (noticeUrl && !isValidHttpsUrl(noticeUrl)) ||
      (registrationUrl && !isValidHttpsUrl(registrationUrl))
    ) {
      adminRedirect(`/admin/concursos?resultado=dados-invalidos${feedbackQuery}`);
    }

    const registrationStartsValue = nullable("registration_starts_at");
    const registrationEndsValue = nullable("registration_ends_at");
    const examDateValue = nullable("exam_date");
    const publishedAtValue = nullable("published_at");
    const registrationStartsAt = registrationStartsValue
      ? manausDateToUtc(registrationStartsValue)
      : null;
    const registrationEndsAt = registrationEndsValue
      ? manausDateToUtc(registrationEndsValue)
      : null;
    const examDate = examDateValue ? manausDateToUtc(examDateValue) : null;
    const publishedAt = publishedAtValue
      ? manausDateTimeToUtc(publishedAtValue)
      : null;

    if (
      (registrationStartsValue && !registrationStartsAt) ||
      (registrationEndsValue && !registrationEndsAt) ||
      (examDateValue && !examDate) ||
      (publishedAtValue && !publishedAt) ||
      (registrationStartsAt &&
        registrationEndsAt &&
        registrationStartsAt > registrationEndsAt)
    ) {
      adminRedirect(`/admin/concursos?resultado=dados-invalidos${feedbackQuery}`);
    }

    const values = {
      title,
      institution_id: institutionId,
      board_id: boardId,
      status,
      notice_url: noticeUrl,
      registration_url: registrationUrl,
      registration_starts_at: registrationStartsAt,
      registration_ends_at: registrationEndsAt,
      exam_date: examDate,
      published_at: publishedAt,
    };

    const result = id
      ? await client
          .from("exams")
          .update(values)
          .eq("id", id)
          .select("id, board_id")
          .maybeSingle()
      : await client
          .from("exams")
          .insert(values)
          .select("id, board_id")
          .single();

    if (result.error) {
      adminRedirect(
        `/admin/concursos?resultado=erro&codigo=${encodeURIComponent(result.error.code || "desconhecido")}${id ? `&concurso=${encodeURIComponent(id)}#concurso-${id}` : ""}`,
      );
    }

    if (!result.data) {
      adminRedirect(`/admin/concursos?resultado=nao-encontrado${feedbackQuery}`);
    }

    if (result.data.board_id !== boardId) {
      adminRedirect(`/admin/concursos?resultado=nao-confirmado${feedbackQuery}`);
    }

    adminRedirect(`/admin/concursos?resultado=salvo&concurso=${encodeURIComponent(result.data.id)}#concurso-${result.data.id}`);
  }

  async function deleteExam(formData: FormData) {
    "use server";
    const client = await createClient();
    const { data, error } = await client.auth.getClaims();
    if (error || !data?.claims) adminRedirect("/login");
    if (data.claims.app_metadata?.role !== "admin") adminRedirect("/");

    const id = String(formData.get("id") ?? "").trim();
    if (!uuidPattern.test(id)) adminRedirect("/admin/concursos?resultado=dados-invalidos");

    const { data: deleted, error: deleteError } = await client
      .from("exams").delete().eq("id", id).select("id").maybeSingle();
    if (deleteError) adminRedirect(`/admin/concursos?resultado=erro-excluir&concurso=${encodeURIComponent(id)}`);
    if (!deleted) adminRedirect(`/admin/concursos?resultado=nao-encontrado&concurso=${encodeURIComponent(id)}`);
    adminRedirect(`/admin/concursos?resultado=excluido&concurso=${encodeURIComponent(id)}`);
  }

  const [
    { data: exams, error: examsError },
    { data: institutions, error: institutionsError },
    { data: boards, error: boardsError },
  ] = await Promise.all([
    supabase
      .from("exams")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase.from("institutions").select("*"),
    supabase.from("boards").select("*"),
  ]);
  const params = await searchParams;
  const result = params.resultado;
  const errorCode = params.codigo;
  const feedbackFor = (examId: string) =>
    result && (!examId ? !params.concurso : params.concurso === examId);
  const referenceDataError = institutionsError || boardsError;

  function referenceSelect(
    name: "institution_id" | "board_id",
    label: string,
    rows: Row[] | null,
    selected = "",
  ) {
    return (
      <label className="block text-sm font-semibold text-slate-700">
        {label}
        <select
          name={name}
          defaultValue={selected}
          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
        >
          <option value="">Não informado</option>
          {(rows ?? []).map((row) => (
            <option key={row.id} value={row.id}>
              {optionLabel(row)}
            </option>
          ))}
        </select>
      </label>
    );
  }

  function examFeedback() {
    if (result === "excluido") {
      return <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">Concurso excluído com sucesso.</p>;
    }
    if (result === "erro-excluir") {
      return <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">Não foi possível excluir o concurso porque ele pode estar vinculado a cargos, questões ou provas anteriores.</p>;
    }
    if (result === "salvo") {
      return <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">Concurso salvo com sucesso.</p>;
    }
    if (result === "erro") {
      return <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">Não foi possível salvar no banco de dados.{errorCode ? ` Código: ${errorCode}.` : ""}</p>;
    }
    if (result === "nao-encontrado") {
      return <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">O concurso não foi encontrado para atualização. Nenhuma alteração foi confirmada.</p>;
    }
    if (result === "nao-confirmado") {
      return <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">O banco recebeu a solicitação, mas não confirmou a banca selecionada. O concurso não será marcado como salvo.</p>;
    }
    if (result === "dados-invalidos") {
      return <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">Revise os campos, URLs HTTPS e datas informadas.</p>;
    }
    return null;
  }

  function examForm(exam?: Row, index = 0) {
    const id = exam ? field(exam, "id") : "";

    return (
      <form
        action={saveExam}
        key={id || `new-${index}`}
        className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:grid-cols-2"
      >
        {id && <input type="hidden" name="id" value={id} />}
        <label className="block text-sm font-semibold text-slate-700 md:col-span-2">
          Título
          <input
            name="title"
            required
            defaultValue={exam ? field(exam, "title") : ""}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </label>
        {referenceSelect(
          "institution_id",
          "Instituição",
          institutions as Row[] | null,
          exam ? field(exam, "institution_id") : "",
        )}
        {referenceSelect(
          "board_id",
          "Banca",
          boards as Row[] | null,
          exam ? field(exam, "board_id") : "",
        )}
        <label className="block text-sm font-semibold text-slate-700">
          Status
          <select
            name="status"
            required
            defaultValue={exam ? field(exam, "status") : "planned"}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
          >
            {statuses.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-semibold text-slate-700 md:col-span-2">
          Link do edital (HTTPS)
          <input
            name="notice_url"
            type="url"
            defaultValue={exam ? field(exam, "notice_url") : ""}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </label>
        <label className="block text-sm font-semibold text-slate-700 md:col-span-2">
          Link de inscrição (HTTPS)
          <input
            name="registration_url"
            type="url"
            defaultValue={exam ? field(exam, "registration_url") : ""}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </label>
        <label className="block text-sm font-semibold text-slate-700">
          Início das inscrições (Manaus)
          <input
            name="registration_starts_at"
            type="date"
            defaultValue={
              exam
                ? utcToManausDate(field(exam, "registration_starts_at"))
                : ""
            }
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </label>
        <label className="block text-sm font-semibold text-slate-700">
          Fim das inscrições (Manaus)
          <input
            name="registration_ends_at"
            type="date"
            defaultValue={
              exam
                ? utcToManausDate(field(exam, "registration_ends_at"))
                : ""
            }
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </label>
        <label className="block text-sm font-semibold text-slate-700">
          Data da prova (Manaus)
          <input
            name="exam_date"
            type="date"
            defaultValue={exam ? utcToManausDate(field(exam, "exam_date")) : ""}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </label>
        <label className="block text-sm font-semibold text-slate-700">
          Publicação (horário de Manaus)
          <input
            name="published_at"
            type="datetime-local"
            step="1"
            defaultValue={
              exam ? utcToManausDateTime(field(exam, "published_at")) : ""
            }
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </label>
        <button className="rounded-lg bg-blue-950 px-5 py-3 font-bold text-white hover:bg-blue-900 md:col-span-2">
          {id ? "Salvar alterações" : "Cadastrar concurso"}
        </button>
      </form>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100">
      <ClearActionQuery />
      <header className="bg-blue-950 px-6 py-5 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div>
            <p className="text-2xl font-extrabold">
              Aprova<span className="text-amber-400">+</span>
            </p>
            <p className="mt-1 text-sm text-blue-200">
              Painel administrativo
            </p>
          </div>
          <Link
            href="/admin"
            className="text-sm font-semibold text-blue-100 hover:text-white"
          >
            Voltar ao painel
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-6xl space-y-8 px-6 py-10">
        <div>
          <p className="font-bold uppercase tracking-widest text-amber-600">
            Administração
          </p>
          <h1 className="mt-2 text-3xl font-extrabold text-blue-950">
            Gerenciar concursos
          </h1>
        </div>
        {referenceDataError && (
          <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">
            Não foi possível carregar instituições ou bancas.
          </p>
        )}
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-blue-950">
            Cadastrar concurso
          </h2>
          {examForm()}
          {feedbackFor("") && examFeedback()}
        </section>
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-blue-950">
            Concursos cadastrados
          </h2>
          {examsError ? (
            <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">
              Não foi possível carregar concursos.
            </p>
          ) : exams?.length ? (
            exams.map((exam, index) => {
              const row = exam as Row;
              const id = field(row, "id");
              const status = statuses.find(([value]) => value === field(row, "status"))?.[1] ?? "Status não informado";
              return (
                <div id={`concurso-${id}`} key={id} className="space-y-3 scroll-mt-6">
                  <details
                    open={params.concurso === id && result !== "salvo"}
                    className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 hover:bg-slate-50">
                      <span className="min-w-0">
                        <span className="block font-bold text-blue-950">{field(row, "title")}</span>
                        <span className="mt-1 block text-sm text-slate-500">{status}</span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold text-blue-700">Editar <span aria-hidden="true">⌄</span></span>
                    </summary>
                    <div className="border-t border-slate-100 p-4">
                      {examForm(row, index)}
                    </div>
                  </details>
                  <form action={deleteExam} className="flex justify-end">
                    <input type="hidden" name="id" value={id} />
                    <ConfirmDeleteButton />
                  </form>
                  {feedbackFor(id) && examFeedback()}
                </div>
              );
            })
          ) : (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">
              Nenhum concurso cadastrado.
            </p>
          )}
        </section>
      </section>
    </main>
  );
}
