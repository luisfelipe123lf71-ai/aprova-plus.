import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ ok: false }, { status: 403 });
  }

  let body: { planId?: unknown; sessionId?: unknown; mode?: unknown; manual?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const planId = typeof body.planId === "string" ? body.planId : "";
  const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
  const mode = body.mode === "heartbeat" ? "heartbeat" : "pause";
  const manual = body.manual === true;
  if (!uuidPattern.test(planId) || !uuidPattern.test(sessionId)) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (authError || !userId || auth.claims.app_metadata?.role === "admin") {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const { data: session, error: readError } = await supabase.from("study_sessions")
    .select("id, started_at, last_activity_at, duration_seconds, status, completed_at, paused_at")
    .eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId).maybeSingle();

  if (readError || !session) return NextResponse.json({ ok: false }, { status: 404 });
  if (session.status !== "in_progress" || !session.started_at || session.completed_at) {
    return NextResponse.json({ ok: true, alreadyPaused: true });
  }

  const now = new Date();
  if (mode === "heartbeat") {
    const { data: updated, error } = await supabase.from("study_sessions")
      .update({ last_activity_at: now.toISOString() })
      .eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId)
      .eq("status", "in_progress").eq("started_at", session.started_at).is("completed_at", null)
      .select("id").maybeSingle();
    if (error) return NextResponse.json({ ok: false }, { status: 500 });
    if (updated) return NextResponse.json({ ok: true, heartbeatAt: now.toISOString() });
    return NextResponse.json({ ok: true, alreadyPaused: true });
  }

  const startedAt = Date.parse(session.started_at);
  const lastActivityAt = session.last_activity_at ? Date.parse(session.last_activity_at) : now.getTime();
  if (!Number.isFinite(startedAt) || !Number.isFinite(lastActivityAt)) {
    return NextResponse.json({ ok: false }, { status: 409 });
  }

  // A pausa manual registra até o clique processado pelo servidor. Na saída
  // automática, usa o último heartbeat confirmado, nunca o tempo fora da página.
  const stoppedAt = manual ? now : new Date(Math.max(startedAt, lastActivityAt));
  const segmentSeconds = Math.max(0, Math.floor((stoppedAt.getTime() - startedAt) / 1000));
  const { data: updated, error: updateError } = await supabase.from("study_sessions").update({
    duration_seconds: Math.max(0, session.duration_seconds ?? 0) + segmentSeconds,
    started_at: null,
    paused_at: stoppedAt.toISOString(),
    last_activity_at: stoppedAt.toISOString(),
  }).eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId)
    .eq("status", "in_progress").eq("started_at", session.started_at).is("completed_at", null)
    .select("id").maybeSingle();

  if (updateError) return NextResponse.json({ ok: false }, { status: 500 });
  if (updated) return NextResponse.json({ ok: true, alreadyPaused: false, pausedAt: stoppedAt.toISOString() });

  const { data: latest, error: latestError } = await supabase.from("study_sessions")
    .select("status, started_at, paused_at, completed_at")
    .eq("id", sessionId).eq("study_plan_id", planId).eq("user_id", userId).maybeSingle();
  if (latestError) return NextResponse.json({ ok: false }, { status: 500 });
  const isPersistentlyPaused = latest?.status === "in_progress"
    && !latest.started_at && Boolean(latest.paused_at) && !latest.completed_at;
  return NextResponse.json(
    { ok: isPersistentlyPaused, alreadyPaused: isPersistentlyPaused },
    { status: isPersistentlyPaused ? 200 : 409 },
  );
}
