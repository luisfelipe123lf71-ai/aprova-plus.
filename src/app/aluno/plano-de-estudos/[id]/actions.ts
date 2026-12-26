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
  const timezoneOffsetRaw = String(formData.get("timezone_offset") ?? "").trim();
  const timezoneOffset = Number(timezoneOffsetRaw);
  const hasValidTimezoneOffset = /^-?\\d+$/.test(timezoneOffsetRaw) && Number.isInteger(timezoneOffset) && Math.abs(timezoneOffset) <= 840;
  const offsetSign = timezoneOffset <= 0 ? "+" : "-";
  const absoluteOffset = Math.abs(timezoneOffset);
  const timezoneSuffix = hasValidTimezoneOffset
    ? `${offsetSign}${String(Math.floor(absoluteOffset / 60)).padStart(2, "0")}:${String(absoluteOffset % 60).padStart(2, "0")}`
    : "";
  const notes = String(formData.get("notes") ?? "").trim();
  const activityType = String(formData.get("activity_type") ?? "general");
  const status = String(formData.get("status") ?? "pending");
  const questionCountRaw = String(formData.get("question_count") ?? "").trim();

  if (!uuidPattern.test(planId) || (sessionId && !uuidPattern.test(sessionId)) ||
      (subjectId && !uuidPattern.test(subjectId)) || (topicId && !uuidPattern.test(topicId)) ||
      !dateTimePattern.test(plannedFor) || !hasValidTimezoneOffset || Number.isNaN(Date.parse(`${plannedFor}:00${timezoneSuffix}`)) ||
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
    planned_for: new Date(`${plannedFor}:00${timezoneSuffix}`).toISOString(),
    notes: notes || null,
  };

  if (sessionId) {
    const { data: existing, error: existingError } = await supabase.from("study_sessions")
      .select("id, started_at, paused_at, completed_at, duration_minutes, status")
      .eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId).maybeSingle();
    if (existingError || !existing) redirect(`/aluno/plano-de-estudos/${planId}?resultado=erro`);

    const now = new Date().toISOString();
    const previousStatus = existing.status ?? (existing.completed_at ? "completed" : existing.started_at ? "in_progress" : "pending");
    const startedAt = status === "completed"
      ? (existing.started_at ?? now)
      : status === "in_progress"
        ? (previousStatus === "in_progress" ? existing.started_at ?? (existing.paused_at ? null : now) : now)
        : null;
    const durationMinutes = status === "completed"
      ? (previousStatus === "completed" && typeof existing.duration_minutes === "number"
        ? existing.duration_minutes
        : Math.max(0, Math.round(((previousStatus === "completed" ? Date.parse(existing.completed_at ?? now) : Date.parse(now)) - Date.parse(startedAt ?? now)) / 60000)))
      : null;
    const timestamps = {
      started_at: startedAt,
      paused_at: status === "in_progress" && previousStatus === "in_progress" ? existing.paused_at : null,
      completed_at: status === "completed" ? (previousStatus === "completed" ? existing.completed_at ?? now : now) : null,
      duration_minutes: durationMinutes,
      last_activity_at: status === "in_progress" && startedAt ? now : null,
    };

    const { error } = await supabase.from("study_sessions").update({ ...values, ...timestamps })
      .eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId);
    if (error) redirect(`/aluno/plano-de-estudos/${planId}?resultado=erro`);
  } else {
    const now = new Date().toISOString();
    const timestamps = status === "completed"
      ? { started_at: now, completed_at: now, duration_minutes: 0, last_activity_at: null }
      : status === "in_progress"
        ? { started_at: now, completed_at: null, duration_minutes: null, last_activity_at: now }
        : { started_at: null, completed_at: null, duration_minutes: null, last_activity_at: null };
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


async function ownedSessionForContent(
  supabase: Awaited<ReturnType<typeof createClient>>,
  sessionId: string,
  userId: string,
) {
  return supabase.from("study_sessions")
    .select("id, study_plan_id, subject_id, topic_id, activity_type")
    .eq("id", sessionId).eq("user_id", userId).maybeSingle();
}

function contentRedirect(planId: string, result: "conteudo-salvo" | "conteudo-removido" | "erro"): never {
  redirect(`/aluno/plano-de-estudos/${planId}?resultado=${result}`);
}

export async function attachStudyMaterial(formData: FormData) {
  const { supabase, userId } = await getStudent();
  const planId = String(formData.get("plan_id") ?? "").trim();
  const sessionId = String(formData.get("session_id") ?? "").trim();
  const materialId = String(formData.get("material_id") ?? "").trim();
  if (!uuidPattern.test(planId) || !uuidPattern.test(sessionId) || !uuidPattern.test(materialId)) {
    contentRedirect(planId, "erro");
  }

  const [{ data: plan, error: planError }, { data: session, error: sessionError }] = await Promise.all([
    ownedPlan(supabase, planId, userId),
    ownedSessionForContent(supabase, sessionId, userId),
  ]);
  if (planError || !plan || sessionError || !session || session.study_plan_id !== planId) {
    contentRedirect(planId, "erro");
  }
  if (!["general", "reading", "mixed"].includes(session.activity_type ?? "general")) {
    contentRedirect(planId, "erro");
  }

  const { data: material, error: materialError } = await supabase.from("materials")
    .select("id, subject_id, topic_id").eq("id", materialId).eq("is_published", true).maybeSingle();
  if (materialError || !material ||
      (session.subject_id && material.subject_id !== session.subject_id && !(material.subject_id === null && material.topic_id === null)) ||
      (session.topic_id && material.topic_id && material.topic_id !== session.topic_id)) {
    contentRedirect(planId, "erro");
  }

  const { error } = await supabase.from("study_session_materials")
    .insert({ study_session_id: sessionId, material_id: materialId });
  if (error && error.code !== "23505") contentRedirect(planId, "erro");
  contentRedirect(planId, "conteudo-salvo");
}

export async function detachStudyMaterial(formData: FormData) {
  const { supabase, userId } = await getStudent();
  const planId = String(formData.get("plan_id") ?? "").trim();
  const sessionId = String(formData.get("session_id") ?? "").trim();
  const materialId = String(formData.get("material_id") ?? "").trim();
  if (!uuidPattern.test(planId) || !uuidPattern.test(sessionId) || !uuidPattern.test(materialId)) {
    contentRedirect(planId, "erro");
  }
  const { data: session, error: sessionError } = await ownedSessionForContent(supabase, sessionId, userId);
  if (sessionError || !session || session.study_plan_id !== planId) contentRedirect(planId, "erro");

  const { error } = await supabase.from("study_session_materials").delete()
    .eq("study_session_id", sessionId).eq("material_id", materialId);
  if (error) contentRedirect(planId, "erro");
  contentRedirect(planId, "conteudo-removido");
}

export async function attachStudyQuestion(formData: FormData) {
  const { supabase, userId } = await getStudent();
  const planId = String(formData.get("plan_id") ?? "").trim();
  const sessionId = String(formData.get("session_id") ?? "").trim();
  const questionId = String(formData.get("question_id") ?? "").trim();
  if (!uuidPattern.test(planId) || !uuidPattern.test(sessionId) || !uuidPattern.test(questionId)) {
    contentRedirect(planId, "erro");
  }

  const [{ data: plan, error: planError }, { data: session, error: sessionError }] = await Promise.all([
    ownedPlan(supabase, planId, userId),
    ownedSessionForContent(supabase, sessionId, userId),
  ]);
  if (planError || !plan || sessionError || !session || session.study_plan_id !== planId) {
    contentRedirect(planId, "erro");
  }
  if (!["general", "questions", "past_exam", "mixed"].includes(session.activity_type ?? "general")) {
    contentRedirect(planId, "erro");
  }

  const { data: question, error: questionError } = await supabase.from("questions")
    .select("id, subject_id, topic_id, exam_id")
    .eq("id", questionId).eq("is_published", true).maybeSingle();
  if (questionError || !question ||
      (session.subject_id && question.subject_id !== session.subject_id && !(question.subject_id === null && question.topic_id === null)) ||
      (session.topic_id && question.topic_id && question.topic_id !== session.topic_id) ||
      (plan.exam_id && question.exam_id && question.exam_id !== plan.exam_id)) {
    contentRedirect(planId, "erro");
  }

  if (session.activity_type === "past_exam") {
    if (!plan.exam_id) contentRedirect(planId, "erro");
    const { data: pastExamQuestion, error: pastExamError } = await supabase.from("past_exam_questions")
      .select("question_id, past_exam:past_exams!inner(exam_id, is_published)")
      .eq("question_id", questionId)
      .eq("past_exam.exam_id", plan.exam_id)
      .eq("past_exam.is_published", true)
      .limit(1)
      .maybeSingle();
    if (pastExamError || !pastExamQuestion) contentRedirect(planId, "erro");
  }

  const { error } = await supabase.from("study_session_questions")
    .insert({ study_session_id: sessionId, question_id: questionId });
  if (error && error.code !== "23505") contentRedirect(planId, "erro");
  contentRedirect(planId, "conteudo-salvo");
}

export async function detachStudyQuestion(formData: FormData) {
  const { supabase, userId } = await getStudent();
  const planId = String(formData.get("plan_id") ?? "").trim();
  const sessionId = String(formData.get("session_id") ?? "").trim();
  const questionId = String(formData.get("question_id") ?? "").trim();
  if (!uuidPattern.test(planId) || !uuidPattern.test(sessionId) || !uuidPattern.test(questionId)) {
    contentRedirect(planId, "erro");
  }
  const { data: session, error: sessionError } = await ownedSessionForContent(supabase, sessionId, userId);
  if (sessionError || !session || session.study_plan_id !== planId) contentRedirect(planId, "erro");

  const { error } = await supabase.from("study_session_questions").delete()
    .eq("study_session_id", sessionId).eq("question_id", questionId);
  if (error) contentRedirect(planId, "erro");
  contentRedirect(planId, "conteudo-removido");
}


export async function startStudySession(formData: FormData) {
  const { supabase, userId } = await getStudent();
  const planId = String(formData.get("plan_id") ?? "").trim();
  const sessionId = String(formData.get("session_id") ?? "").trim();
  if (!uuidPattern.test(planId) || !uuidPattern.test(sessionId)) redirect("/aluno#planos");

  const { data: session, error: sessionError } = await supabase.from("study_sessions")
    .select("id, status, started_at, completed_at, paused_at")
    .eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId).maybeSingle();
  if (sessionError || !session) redirect("/aluno#planos");
  if (session.status === "cancelled") redirect(`/aluno/plano-de-estudos/${planId}/estudar?erro=atividade-cancelada`);
  if (session.completed_at || session.status === "completed" || session.started_at || session.paused_at) {
    redirect(`/aluno/plano-de-estudos/${planId}/atividade/${sessionId}`);
  }

  const { error } = await supabase.from("study_sessions").update({
    status: "in_progress",
    started_at: new Date().toISOString(),
    paused_at: null,
    last_activity_at: new Date().toISOString(),
  }).eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId).is("started_at", null).is("paused_at", null);
  if (error) redirect(`/aluno/plano-de-estudos/${planId}/estudar?erro=iniciar`);
  redirect(`/aluno/plano-de-estudos/${planId}/atividade/${sessionId}`);
}

export async function pauseStudySession(formData: FormData) {
  const { supabase, userId } = await getStudent();
  const planId = String(formData.get("plan_id") ?? "").trim();
  const sessionId = String(formData.get("session_id") ?? "").trim();
  if (!uuidPattern.test(planId) || !uuidPattern.test(sessionId)) redirect("/aluno#planos");

  const { data: session, error: sessionError } = await supabase.from("study_sessions")
    .select("id, status, started_at, duration_seconds, completed_at")
    .eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId).maybeSingle();
  const activityUrl = `/aluno/plano-de-estudos/${planId}/atividade/${sessionId}`;
  if (sessionError || !session) redirect("/aluno#planos");
  if (session.status !== "in_progress" || !session.started_at || session.completed_at) redirect(activityUrl);

  const startedAt = Date.parse(session.started_at);
  if (!Number.isFinite(startedAt)) redirect(`/aluno/plano-de-estudos/${planId}/estudar?erro=tempo-invalido`);
  const now = new Date();
  const segmentSeconds = Math.max(0, Math.floor((now.getTime() - startedAt) / 1000));
  const { data: updated, error } = await supabase.from("study_sessions").update({
    duration_seconds: Math.max(0, session.duration_seconds ?? 0) + segmentSeconds,
    started_at: null,
    paused_at: now.toISOString(),
    last_activity_at: now.toISOString(),
  }).eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId)
    .eq("status", "in_progress").eq("started_at", session.started_at).is("completed_at", null)
    .select("id").maybeSingle();
  if (error || !updated) redirect(`${activityUrl}?erro=pausar`);
  redirect(activityUrl);
}

export async function resumeStudySession(formData: FormData) {
  const { supabase, userId } = await getStudent();
  const planId = String(formData.get("plan_id") ?? "").trim();
  const sessionId = String(formData.get("session_id") ?? "").trim();
  if (!uuidPattern.test(planId) || !uuidPattern.test(sessionId)) redirect("/aluno#planos");

  const { data: session, error: sessionError } = await supabase.from("study_sessions")
    .select("id, status, paused_at, completed_at")
    .eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId).maybeSingle();
  const activityUrl = `/aluno/plano-de-estudos/${planId}/atividade/${sessionId}`;
  if (sessionError || !session) redirect("/aluno#planos");
  if (session.status !== "in_progress" || !session.paused_at || session.completed_at) redirect(activityUrl);

  const { data: updated, error } = await supabase.from("study_sessions").update({
    started_at: new Date().toISOString(),
    paused_at: null,
    last_activity_at: new Date().toISOString(),
  }).eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId)
    .eq("status", "in_progress").eq("paused_at", session.paused_at).is("started_at", null)
    .select("id").maybeSingle();
  if (error || !updated) redirect(`${activityUrl}?erro=retomar`);
  redirect(activityUrl);
}

export async function completeStudySession(formData: FormData) {
  const { supabase, userId } = await getStudent();
  const planId = String(formData.get("plan_id") ?? "").trim();
  const sessionId = String(formData.get("session_id") ?? "").trim();
  if (!uuidPattern.test(planId) || !uuidPattern.test(sessionId)) redirect("/aluno#planos");

  const { data: session, error: sessionError } = await supabase.from("study_sessions")
    .select("id, status, started_at, paused_at, last_activity_at, completed_at, duration_seconds")
    .eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId).maybeSingle();
  if (sessionError || !session) redirect("/aluno#planos");
  const activityUrl = `/aluno/plano-de-estudos/${planId}/atividade/${sessionId}`;
  if (session.status === "cancelled" || session.completed_at || session.status === "completed") redirect(activityUrl);
  if (session.status !== "in_progress" || (!session.started_at && !session.paused_at)) {
    redirect(`/aluno/plano-de-estudos/${planId}/estudar?erro=atividade-nao-iniciada`);
  }

  let elapsedSeconds = Math.max(0, session.duration_seconds ?? 0);
  if (session.started_at) {
    const startedAt = Date.parse(session.started_at);
    if (!Number.isFinite(startedAt)) redirect(`/aluno/plano-de-estudos/${planId}/estudar?erro=tempo-invalido`);
    const lastActivityAt = session.last_activity_at ? Date.parse(session.last_activity_at) : Number.NaN;
    const heartbeatIsStale = Number.isFinite(lastActivityAt) && Date.now() - lastActivityAt > 15_000;
    const stoppedAt = heartbeatIsStale ? lastActivityAt : Date.now();
    elapsedSeconds += Math.max(0, Math.floor((stoppedAt - startedAt) / 1000));
  }
  const completedAt = new Date().toISOString();
  const durationMinutes = Math.round(elapsedSeconds / 60);
  let update = supabase.from("study_sessions").update({
    status: "completed", completed_at: completedAt,
    duration_seconds: elapsedSeconds, duration_minutes: durationMinutes,
    started_at: null, paused_at: null, last_activity_at: null,
  }).eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId)
    .eq("status", "in_progress").is("completed_at", null);
  update = session.started_at
    ? update.eq("started_at", session.started_at)
    : update.is("started_at", null).eq("paused_at", session.paused_at);
  const { data: updated, error: updateError } = await update.select("id").maybeSingle();

  if (updateError || !updated) {
    const { data: latest } = await supabase.from("study_sessions")
      .select("status, completed_at").eq("id", sessionId)
      .eq("study_plan_id", planId).eq("user_id", userId).maybeSingle();
    if (latest?.completed_at || latest?.status === "completed") redirect(activityUrl);
    redirect(`/aluno/plano-de-estudos/${planId}/estudar?erro=concluir`);
  }
  redirect(activityUrl);
}
