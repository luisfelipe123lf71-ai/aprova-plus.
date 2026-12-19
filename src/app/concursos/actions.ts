"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getManausDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Manaus",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export async function selectExam(formData: FormData) {
  const examId = String(formData.get("exam_id") ?? "").trim();
  if (!uuidPattern.test(examId)) redirect("/concursos");

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  const userId = authData?.claims?.sub;
  const userRole = authData?.claims?.app_metadata?.role;

  if (authError || !userId) redirect("/login");
  if (userRole === "admin") redirect("/admin");

  const { data: exam, error: examError } = await supabase
    .from("exams")
    .select("id, title")
    .eq("id", examId)
    .maybeSingle();

  if (examError || !exam) redirect("/concursos");

  const { data: existingPlan, error: existingPlanError } = await supabase
    .from("study_plans")
    .select("id")
    .eq("user_id", userId)
    .eq("exam_id", examId)
    .maybeSingle();

  if (existingPlanError) redirect(`/concursos/${examId}?selecao=erro`);
  if (existingPlan) redirect("/aluno#planos");

  const { error: insertError } = await supabase.from("study_plans").insert({
    user_id: userId,
    exam_id: exam.id,
    title: exam.title,
    start_date: getManausDate(),
    is_active: true,
  });

  if (insertError) redirect(`/concursos/${examId}?selecao=erro`);

  redirect("/aluno#planos");
}
