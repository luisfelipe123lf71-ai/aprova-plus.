"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const statuses = ["draft", "published", "archived"] as const;

function result(code: string): never {
  redirect("/admin/simulados?resultado=" + code, "replace");
}

async function adminClient() {
  const client = await createClient();
  const { data, error } = await client.auth.getClaims();
  if (error || !data?.claims) redirect("/login", "replace");
  if (data.claims.app_metadata?.role !== "admin") redirect("/", "replace");
  return client;
}

export async function saveMockExam(formData: FormData) {
  const client = await adminClient();
  const id = String(formData.get("id") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const examId = String(formData.get("exam_id") ?? "").trim();
  const boardId = String(formData.get("board_id") ?? "").trim();
  const durationRaw = String(formData.get("duration_minutes") ?? "").trim();
  const status = String(formData.get("status") ?? "draft");
  const questionIds = [...new Set(formData.getAll("question_ids").map((item) => String(item).trim()))];

  const duration = durationRaw ? Number(durationRaw) : null;
  if (
    (id && !uuidPattern.test(id)) ||
    !title || title.length > 180 ||
    description.length > 4000 ||
    !uuidPattern.test(examId) ||
    (boardId && !uuidPattern.test(boardId)) ||
    (duration !== null && (!Number.isInteger(duration) || duration < 1 || duration > 1440)) ||
    !statuses.includes(status as (typeof statuses)[number]) ||
    questionIds.length > 300 ||
    questionIds.some((questionId) => !uuidPattern.test(questionId))
  ) result("dados-invalidos");

  const { data: exam, error: examError } = await client
    .from("exams").select("id,board_id").eq("id", examId).maybeSingle();
  if (examError || !exam) result("dados-invalidos");

  // A banca do simulado precisa ser a mesma vinculada ao concurso escolhido.
  if (boardId && boardId !== exam.board_id) result("dados-invalidos");
  if (status === "published" && questionIds.length === 0) result("publicacao-sem-questoes");

  // A função executa cabeçalho e composição em uma única transação no Postgres.
  // Se qualquer validação ou gravação falhar, nenhuma parte do simulado é persistida.
  const { error: saveError } = await client.rpc("admin_save_mock_exam" as never, {
    p_mock_exam_id: id || null,
    p_title: title,
    p_description: description || null,
    p_exam_id: examId,
    p_board_id: boardId || exam.board_id || null,
    p_duration_minutes: duration,
    p_status: status,
    p_question_ids: questionIds,
  } as never);

  if (saveError) result("erro");

  revalidatePath("/admin");
  revalidatePath("/admin/simulados");
  revalidatePath("/aluno");
  redirect("/admin/simulados?resultado=salvo", "replace");
}

export async function deleteMockExam(formData: FormData) {
  const client = await adminClient();
  const id = String(formData.get("id") ?? "").trim();
  if (!uuidPattern.test(id)) result("dados-invalidos");

  const { data: deleted, error } = await client.from("mock_exams").delete().eq("id", id).select("id").maybeSingle();
  if (error) result("erro-excluir");
  if (!deleted) result("nao-encontrado");

  revalidatePath("/admin/simulados");
  redirect("/admin/simulados?resultado=excluido", "replace");
}
