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

  const { error: saveError } = await client.rpc("admin_save_past_exam_questions", {
    p_past_exam_id: pastExamId,
    p_question_ids: selectedIds,
  });
  if (saveError) result(pastExamId, "erro");

  revalidatePath("/admin/provas-anteriores");
  revalidatePath(`/admin/provas-anteriores/${pastExamId}/questoes`);
  revalidatePath("/aluno/provas-anteriores");
  result(pastExamId, "salvo");
}
