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

  if (boardId) {
    const { data: board, error: boardError } = await client.from("boards").select("id").eq("id", boardId).maybeSingle();
    if (boardError || !board) result("dados-invalidos");
  }

  if (status === "published" && questionIds.length === 0) result("publicacao-sem-questoes");

  if (questionIds.length) {
    const { data: validQuestions, error: questionError } = await client
      .from("questions")
      .select("id")
      .in("id", questionIds)
      .eq("exam_id", examId)
      .eq("is_published", true);
    if (questionError || (validQuestions?.length ?? 0) !== questionIds.length) result("questoes-invalidas");
  }

  const values = {
    title,
    description: description || null,
    exam_id: examId,
    board_id: boardId || exam.board_id || null,
    duration_minutes: duration,
    updated_at: new Date().toISOString(),
  };

  let mockId = id;
  if (id) {
    const { data: updated, error } = await client.from("mock_exams").update({ ...values, status: "draft" }).eq("id", id).select("id").maybeSingle();
    if (error) result("erro");
    if (!updated) result("nao-encontrado");
  } else {
    const { data: created, error } = await client.from("mock_exams").insert({ ...values, status: "draft" }).select("id").single();
    if (error || !created) result("erro");
    mockId = created.id;
  }

  if (questionIds.length) {
    const rows = questionIds.map((questionId, index) => ({
      mock_exam_id: mockId,
      question_id: questionId,
      sort_order: index + 1,
    }));
    const { error } = await client.from("mock_questions").upsert(rows, { onConflict: "mock_exam_id,question_id" });
    if (error) result("erro");
  }

  const { data: existing, error: existingError } = await client
    .from("mock_questions").select("question_id").eq("mock_exam_id", mockId);
  if (existingError) result("erro");
  const obsolete = (existing ?? []).map((item) => item.question_id).filter((questionId) => !questionIds.includes(questionId));
  if (obsolete.length) {
    const { error } = await client.from("mock_questions").delete().eq("mock_exam_id", mockId).in("question_id", obsolete);
    if (error) result("erro");
  }

  const { error: statusError } = await client.from("mock_exams")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", mockId);
  if (statusError) result("erro");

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
