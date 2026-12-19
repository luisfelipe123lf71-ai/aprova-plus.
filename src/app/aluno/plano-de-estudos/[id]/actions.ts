"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const dateTimePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

async function getStudent() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || !userId) redirect("/login");
  if (data.claims.app_metadata?.role === "admin") redirect("/admin");
  return { supabase, userId };
}

async function ownedPlan(supabase: Awaited<ReturnType<typeof createClient>>, planId: string, userId: string) {
  return supabase.from("study_plans").select("id, exam_id").eq("id", planId).eq("user_id", userId).maybeSingle();
}

export async function saveStudyPlan(formData: FormData) {
  const { supabase, userId } = await getStudent();
  const planId = String(formData.get("plan_id") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const examId = String(formData.get("exam_id") ?? "").trim();
  const startDate = String(formData.get("start_date") ?? "").trim();
  const targetDate = String(formData.get("target_date") ?? "").trim();
  const weeklyRaw = String(formData.get("weekly_goal_minutes") ?? "").trim();
  const activeRaw = String(formData.get("is_active") ?? "true");

  if (!uuidPattern.test(planId) || !title || title.length > 150 ||
      (examId && !uuidPattern.test(examId)) ||
      (startDate && (!datePattern.test(startDate) || Number.isNaN(Date.parse(startDate)))) ||
      (targetDate && (!datePattern.test(targetDate) || Number.isNaN(Date.parse(targetDate)))) ||
      (startDate && targetDate && targetDate < startDate) ||
      (weeklyRaw && (!/^\d+$/.test(weeklyRaw) || Number(weeklyRaw) < 1 || Number(weeklyRaw) > 10080)) ||
      !["true", "false"].includes(activeRaw)) redirect(`/aluno/plano-de-estudos/${planId}?resultado=dados-invalidos`);

  const { data: plan, error: planError } = await ownedPlan(supabase, planId, userId);
  if (planError || !plan) redirect("/aluno#planos");

  if (examId) {
    const { data: exam, error } = await supabase.from("exams").select("id").eq("id", examId).maybeSingle();
    if (error || !exam) redirect(`/aluno/plano-de-estudos/${planId}?resultado=dados-invalidos`);
  }

  const { error } = await supabase.from("study_plans").update({
    title,
    exam_id: examId || null,
    start_date: startDate || null,
    target_date: targetDate || null,
    weekly_goal_minutes: weeklyRaw ? Number(weeklyRaw) : null,
    is_active: activeRaw === "true",
    updated_at: new Date().toISOString(),
  }).eq("id", planId).eq("user_id", userId);

  if (error) redirect(`/aluno/plano-de-estudos/${planId}?resultado=erro`);
  redirect(`/aluno/plano-de-estudos/${planId}?resultado=plano-salvo`);
}

export async function saveStudySession(formData: FormData) {
  const { supabase, userId } = await getStudent();
  const planId = String(formData.get("plan_id") ?? "").trim();
  const sessionId = String(formData.get("session_id") ?? "").trim();
  const subjectId = String(formData.get("subject_id") ?? "").trim();
  const topicId = String(formData.get("topic_id") ?? "").trim();
  const plannedFor = String(formData.get("planned_for") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  const activityType = String(formData.get("activity_type") ?? "general");
  const status = String(formData.get("status") ?? "pending");
  const questionCountRaw = String(formData.get("question_count") ?? "").trim();

  if (!uuidPattern.test(planId) || (sessionId && !uuidPattern.test(sessionId)) ||
      (subjectId && !uuidPattern.test(subjectId)) || (topicId && !uuidPattern.test(topicId)) ||
      !dateTimePattern.test(plannedFor) || Number.isNaN(Date.parse(`${plannedFor}:00-04:00`)) ||
      notes.length > 2000 ||
      !["general", "reading", "questions", "mock_exam", "past_exam", "mixed"].includes(activityType) ||
      !["pending", "in_progress", "completed", "cancelled"].includes(status) ||
      (questionCountRaw && (!/^\d+$/.test(questionCountRaw) || Number(questionCountRaw) < 1 || Number(questionCountRaw) > 500))) redirect(`/aluno/plano-de-estudos/${planId}?resultado=dados-invalidos`);

  const { data: plan, error: planError } = await ownedPlan(supabase, planId, userId);
  if (planError || !plan) redirect("/aluno#planos");

  if (subjectId) {
    const { data: subject, error } = await supabase.from("subjects").select("id").eq("id", subjectId).maybeSingle();
    if (error || !subject) redirect(`/aluno/plano-de-estudos/${planId}?resultado=dados-invalidos`);
  }
  if (topicId) {
    if (!subjectId) redirect(`/aluno/plano-de-estudos/${planId}?resultado=dados-invalidos`);
    const { data: topic, error } = await supabase.from("topics").select("id").eq("id", topicId).eq("subject_id", subjectId).maybeSingle();
    if (error || !topic) redirect(`/aluno/plano-de-estudos/${planId}?resultado=dados-invalidos`);
  }

  const values = {
    study_plan_id: planId,
    activity_type: activityType,
    status,
    question_count: questionCountRaw ? Number(questionCountRaw) : null,
    subject_id: subjectId || null,
    topic_id: topicId || null,
    planned_for: new Date(`${plannedFor}:00-04:00`).toISOString(),
    notes: notes || null,
  };

  if (sessionId) {
    const { data: existing, error: existingError } = await supabase.from("study_sessions")
      .select("id, started_at").eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId).maybeSingle();
    if (existingError || !existing) redirect(`/aluno/plano-de-estudos/${planId}?resultado=erro`);

    const now = new Date().toISOString();
    const timestamps = status === "completed"
      ? { started_at: existing.started_at ?? now, completed_at: now }
      : status === "in_progress"
        ? { started_at: existing.started_at ?? now, completed_at: null }
        : { started_at: null, completed_at: null };

    const { error } = await supabase.from("study_sessions").update({ ...values, ...timestamps })
      .eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId);
    if (error) redirect(`/aluno/plano-de-estudos/${planId}?resultado=erro`);
  } else {
    const now = new Date().toISOString();
    const timestamps = status === "completed"
      ? { started_at: now, completed_at: now }
      : status === "in_progress"
        ? { started_at: now, completed_at: null }
        : { started_at: null, completed_at: null };
    const { error } = await supabase.from("study_sessions").insert({ ...values, ...timestamps, user_id: userId });
    if (error) redirect(`/aluno/plano-de-estudos/${planId}?resultado=erro`);
  }

  redirect(`/aluno/plano-de-estudos/${planId}?resultado=sessao-salva`);
}

export async function deleteStudySession(formData: FormData) {
  const { supabase, userId } = await getStudent();
  const planId = String(formData.get("plan_id") ?? "").trim();
  const sessionId = String(formData.get("session_id") ?? "").trim();
  if (!uuidPattern.test(planId) || !uuidPattern.test(sessionId)) redirect("/aluno#planos");

  const { data: deleted, error } = await supabase.from("study_sessions").delete()
    .eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId).select("id").maybeSingle();
  if (error || !deleted) redirect(`/aluno/plano-de-estudos/${planId}?resultado=erro`);
  redirect(`/aluno/plano-de-estudos/${planId}?resultado=sessao-excluida`);
}
