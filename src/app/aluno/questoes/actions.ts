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
