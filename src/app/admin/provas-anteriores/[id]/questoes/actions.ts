"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function result(id: string, code: string): never {
  redirect(`/admin/provas-anteriores/${id}/questoes?resultado=${code}`, "replace");
}

export async function savePastExamQuestions(formData: FormData) {
  const client = await createClient();
  const { data: auth, error: authError } = await client.auth.getClaims();
  if (authError || !auth?.claims) redirect("/login", "replace");
  if (auth.claims.app_metadata?.role !== "admin") redirect("/", "replace");

  const pastExamId = String(formData.get("past_exam_id") ?? "").trim();
  const selectedIds = [...new Set(formData.getAll("question_ids").map((value) => String(value).trim()))];

  if (!uuidPattern.test(pastExamId) || selectedIds.length > 300 || selectedIds.some((id) => !uuidPattern.test(id))) {
    if (uuidPattern.test(pastExamId)) result(pastExamId, "dados-invalidos");
    redirect("/admin/provas-anteriores?resultado=dados-invalidos", "replace");
  }

  const { data: pastExam, error: pastExamError } = await client
    .from("past_exams")
    .select("id, exam_id")
    .eq("id", pastExamId)
    .maybeSingle();
  if (pastExamError || !pastExam) redirect("/admin/provas-anteriores?resultado=nao-encontrado", "replace");

  const { data: existing, error: existingError } = await client
    .from("past_exam_questions")
    .select("question_id, question_number, display_order")
    .eq("past_exam_id", pastExamId)
    .order("display_order", { ascending: true });
  if (existingError) result(pastExamId, "erro");

  const { data: validQuestions, error: questionsError } = selectedIds.length
    ? await client.from("questions")
        .select("id")
        .in("id", selectedIds)
        .eq("exam_id", pastExam.exam_id)
        .eq("is_published", true)
    : { data: [], error: null };
  if (questionsError || (validQuestions?.length ?? 0) !== selectedIds.length) {
    result(pastExamId, "questoes-invalidas");
  }

  const current = existing ?? [];
  const currentIds = new Set(current.map((item) => item.question_id));
  const selectedSet = new Set(selectedIds);
  const newIds = selectedIds.filter((id) => !currentIds.has(id));
  const removedIds = current.filter((item) => !selectedSet.has(item.question_id)).map((item) => item.question_id);

  let nextNumber = Math.max(0, ...current.map((item) => item.question_number)) + 1;
  let nextOrder = Math.max(-1, ...current.map((item) => item.display_order)) + 1;

  for (const questionId of newIds) {
    const { error } = await client.from("past_exam_questions").insert({
      past_exam_id: pastExamId,
      question_id: questionId,
      question_number: nextNumber++,
      display_order: nextOrder++,
    });
    if (error) result(pastExamId, "erro");
  }

  if (removedIds.length) {
    const { error } = await client.from("past_exam_questions")
      .delete()
      .eq("past_exam_id", pastExamId)
      .in("question_id", removedIds);
    if (error) result(pastExamId, "erro");
  }

  revalidatePath("/admin/provas-anteriores");
  revalidatePath(`/admin/provas-anteriores/${pastExamId}/questoes`);
  revalidatePath("/aluno/provas-anteriores");
  result(pastExamId, "salvo");
}
