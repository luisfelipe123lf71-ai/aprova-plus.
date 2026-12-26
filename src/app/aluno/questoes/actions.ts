"use server";

import { createClient } from "@/lib/supabase/server";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AnswerSubmissionResult =
  | { ok: true; isCorrect: boolean; correctAlternativeId: string; explanation: string | null }
  | { ok: false; message: string };

export async function submitQuestionAttempt(
  questionId: string,
  selectedAlternativeId: string,
  durationSeconds: number,
  studySessionId?: string,
): Promise<AnswerSubmissionResult> {
  if (!uuidPattern.test(questionId) || !uuidPattern.test(selectedAlternativeId) ||
      (studySessionId !== undefined && !uuidPattern.test(studySessionId)) ||
      !Number.isInteger(durationSeconds) || durationSeconds < 0 || durationSeconds > 86400) {
    return { ok: false, message: "Não foi possível enviar essa resposta. Atualize a página e tente novamente." };
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();

  if (authError || !authData?.claims?.sub) {
    return { ok: false, message: "Sua sessão expirou. Entre novamente para responder." };
  }
  if (authData.claims.app_metadata?.role === "admin") {
    return { ok: false, message: "A resolução de questões está disponível na Área do Aluno." };
  }

  const { data, error } = await supabase.rpc("submit_question_attempt", {
    p_question_id: questionId,
    p_selected_alternative_id: selectedAlternativeId,
    p_duration_seconds: durationSeconds,
    p_study_session_id: studySessionId ?? null,
  });

  if (error) {
    if (error.message.includes("gabarito")) {
      return { ok: false, message: "O gabarito desta questão ainda não foi configurado. Avise a equipe do Aprova+." };
    }
    if (error.message.includes("não encontrada") || error.message.includes("não publicada")) {
      return { ok: false, message: "Esta questão não está mais disponível. Atualize a página." };
    }
    return { ok: false, message: "Não foi possível registrar sua resposta. Tente novamente." };
  }

  const result = Array.isArray(data) ? data[0] : data;
  if (!result || typeof result.is_correct !== "boolean" ||
      typeof result.correct_alternative_id !== "string") {
    return { ok: false, message: "A correção não retornou um resultado válido. Tente novamente." };
  }

  return {
    ok: true,
    isCorrect: result.is_correct,
    correctAlternativeId: result.correct_alternative_id,
    explanation: typeof result.explanation === "string" ? result.explanation : null,
  };
}


export type PastExamAnswer = { questionId: string; selectedAlternativeId: string };
export type PastExamSubmissionResult =
  | { ok: true; details: { questionId: string; selectedId: string; correctAlternativeId: string; isCorrect: boolean }[] }
  | { ok: false; message: string };

export async function submitPastExamAttempt(
  pastExamId: string,
  attemptGroupId: string,
  answers: PastExamAnswer[],
): Promise<PastExamSubmissionResult> {
  if (!uuidPattern.test(pastExamId) || !uuidPattern.test(attemptGroupId) ||
      !Array.isArray(answers) || answers.length === 0 || answers.length > 300 ||
      answers.some((answer) => !uuidPattern.test(answer.questionId) || !uuidPattern.test(answer.selectedAlternativeId)) ||
      new Set(answers.map((answer) => answer.questionId)).size !== answers.length) {
    return { ok: false, message: "Responda pelo menos uma questão e envie no máximo 300 respostas." };
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();
  if (authError || !authData?.claims?.sub) {
    return { ok: false, message: "Sua sessão expirou. Entre novamente para responder." };
  }
  if (authData.claims.app_metadata?.role === "admin") {
    return { ok: false, message: "A resolução de provas está disponível na Área do Aluno." };
  }

  const { data, error } = await supabase.rpc("submit_past_exam_attempt", {
    p_past_exam_id: pastExamId,
    p_attempt_group_id: attemptGroupId,
    p_answers: answers.map((answer) => ({
      question_id: answer.questionId,
      selected_alternative_id: answer.selectedAlternativeId,
    })),
  });

  if (error) {
    if (error.message.includes("não encontrada") || error.message.includes("não publicada")) {
      return { ok: false, message: "Esta prova não está mais disponível. Atualize a página." };
    }
    if (error.message.includes("já foi usado")) {
      return { ok: false, message: "Esta tentativa já foi registrada com outras respostas. Atualize a página para iniciar uma nova tentativa." };
    }
    return { ok: false, message: "Não foi possível registrar suas respostas. Tente novamente; a tentativa será protegida contra duplicidade." };
  }

  const rows = Array.isArray(data) ? data : [];
  if (rows.length !== answers.length || rows.some((row) =>
    typeof row.question_id !== "string" ||
    typeof row.selected_alternative_id !== "string" ||
    typeof row.correct_alternative_id !== "string" ||
    typeof row.is_correct !== "boolean"
  )) {
    return { ok: false, message: "A correção não retornou um resultado válido. Tente novamente." };
  }

  return {
    ok: true,
    details: rows.map((row) => ({
      questionId: row.question_id,
      selectedId: row.selected_alternative_id,
      correctAlternativeId: row.correct_alternative_id,
      isCorrect: row.is_correct,
    })),
  };
}
