"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { completeStudySession, resumeStudySession } from "../../actions";

function formatElapsed(totalSeconds: number) {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, "0")).join(":");
}

export default function ActivityTimer({
  planId, sessionId, startedAt, pausedAt, durationSeconds, durationMinutes, completedAt, isCompleted, isCancelled,
}: {
  planId: string; sessionId: string; startedAt: string | null; pausedAt: string | null;
  durationSeconds: number; durationMinutes: number | null; completedAt: string | null;
  isCompleted: boolean; isCancelled: boolean;
}) {
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  const [pauseState, setPauseState] = useState({ startedAt, pausedAt, pending: false, error: false });
  const pauseStateMatchesProps = pauseState.startedAt === startedAt && pauseState.pausedAt === pausedAt;
  const pausePending = pauseStateMatchesProps && pauseState.pending;
  const pauseError = pauseStateMatchesProps && pauseState.error;
  const pauseSent = useRef(false);
  const heartbeatInFlight = useRef(false);
  const isPaused = (Boolean(pausedAt) && !startedAt && !isCompleted) || pausePending;
  const activeStart = startedAt ? Date.parse(startedAt) : Number.NaN;
  const elapsedSeconds = Math.max(0, durationSeconds + (
    Number.isFinite(activeStart) && !isCompleted && !isCancelled && !pausePending
      ? Math.floor((now - activeStart) / 1000)
      : 0
  ));

  useEffect(() => {
    if (isCompleted || isCancelled || isPaused || !startedAt) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [isCompleted, isCancelled, isPaused, startedAt]);

  useEffect(() => {
    pauseSent.current = Boolean(pausedAt && !startedAt);
  }, [startedAt, pausedAt]);

  const sendAutomaticPause = useCallback(() => {
    if (pauseSent.current || isCompleted || isCancelled || !startedAt) return;
    // Fecha a porta para novos heartbeats antes de pedir a pausa ao servidor.
    pauseSent.current = true;
    void fetch("/api/study-sessions/pause-on-exit", {
      method: "POST",
      body: JSON.stringify({ planId, sessionId, mode: "pause", manual: false }),
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      keepalive: true,
      cache: "no-store",
    }).then(async (response) => {
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) {
        pauseSent.current = false;
        return;
      }
      router.refresh();
    }).catch(() => {
      // Se a página estiver encerrando, o heartbeat interrompido permite
      // que a recuperação do servidor finalize a sessão no último sinal.
      pauseSent.current = false;
    });
  }, [planId, sessionId, startedAt, isCompleted, isCancelled, router]);

  // Heartbeat: o servidor só considera tempo ativo enquanto recebe sinais
  // regulares desta página. Se o navegador suspender ou encerrar a aba, os
  // sinais param e a próxima abertura recupera a sessão no último heartbeat.
  useEffect(() => {
    if (isCompleted || isCancelled || isPaused || !startedAt) return;
    const heartbeat = async () => {
      if (document.visibilityState !== "visible" || pauseSent.current || heartbeatInFlight.current) return;
      // Um único heartbeat por vez; pausa automática/manual tem prioridade.
      heartbeatInFlight.current = true;
      try {
        await fetch("/api/study-sessions/pause-on-exit", {
          method: "POST",
          body: JSON.stringify({ planId, sessionId, mode: "heartbeat" }),
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          cache: "no-store",
        });
      } catch {
        // A recuperação pelo último heartbeat confirmado cobre falhas transitórias.
      } finally {
        heartbeatInFlight.current = false;
      }
    };
    heartbeat();
    const interval = window.setInterval(heartbeat, 5_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [planId, sessionId, startedAt, isCompleted, isCancelled, isPaused, router]);

  useEffect(() => {
    if (isCompleted || isCancelled || isPaused || !startedAt) return;
    const handlePageHide = () => sendAutomaticPause();
    const handlePopState = () => sendAutomaticPause();
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") sendAutomaticPause();
    };
    const handleLinkNavigation = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const destination = new URL(anchor.href, window.location.href);
      if (destination.origin === window.location.origin && destination.href !== window.location.href) sendAutomaticPause();
    };
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("popstate", handlePopState);
    document.addEventListener("visibilitychange", handleVisibility);
    document.addEventListener("click", handleLinkNavigation, true);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("popstate", handlePopState);
      document.removeEventListener("visibilitychange", handleVisibility);
      document.removeEventListener("click", handleLinkNavigation, true);
    };
  }, [startedAt, isCompleted, isCancelled, isPaused, sendAutomaticPause]);

  async function pauseImmediately() {
    if (pausePending || pauseSent.current || !startedAt) return;
    pauseSent.current = true;
    setPauseState({ startedAt, pausedAt, pending: true, error: false });
    try {
      const response = await fetch("/api/study-sessions/pause-on-exit", {
        method: "POST",
        body: JSON.stringify({ planId, sessionId, mode: "pause", manual: true }),
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok || result.alreadyPaused === false && !result.pausedAt) throw new Error("Não foi possível confirmar a pausa no servidor.");
      router.refresh();
    } catch {
      pauseSent.current = false;
      setPauseState({ startedAt, pausedAt, pending: false, error: true });
      setNow(Date.now());
    }
  }

  function confirmCompletion(event: FormEvent<HTMLFormElement>) {
    if (!window.confirm("Deseja realmente concluir esta atividade? O tempo efetivamente estudado será registrado.")) event.preventDefault();
  }

  return (
    <section className="rounded-2xl border border-blue-200 bg-blue-50 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-bold text-blue-900">Tempo de estudo</p>
          <p className="mt-1 font-mono text-3xl font-extrabold tracking-wider text-blue-950 sm:text-4xl" aria-live="off">{formatElapsed(elapsedSeconds)}</p>
          <p className="mt-2 text-xs text-blue-800">
            {isCompleted ? `Tempo registrado: ${durationMinutes ?? Math.round(elapsedSeconds / 60)} minuto(s).`
              : isCancelled ? "Atividade cancelada."
              : isPaused ? "Cronômetro pausado. O tempo não avança enquanto você estiver fora."
              : "Cronômetro em andamento. Pause quando interromper seus estudos."}
          </p>
          {pauseError && <p role="alert" className="mt-2 text-xs font-semibold text-red-700">Não foi possível salvar a pausa. Tente novamente.</p>}
        </div>
        {!isCompleted && !isCancelled && (
          <div className="flex flex-wrap gap-2">
            {isPaused ? (
              pausePending ? (
                <button type="button" disabled className="min-h-12 rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white opacity-80">Pausando...</button>
              ) : (
                <form action={resumeStudySession}>
                  <input type="hidden" name="plan_id" value={planId} />
                  <input type="hidden" name="session_id" value={sessionId} />
                  <button type="submit" className="min-h-12 rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2">Retomar</button>
                </form>
              )
            ) : (
              <button type="button" onClick={pauseImmediately} disabled={pausePending} className="min-h-12 rounded-xl border border-blue-300 bg-white px-5 py-3 text-sm font-bold text-blue-900 hover:bg-blue-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 disabled:opacity-70">{pausePending ? "Pausando..." : "Pausar"}</button>
            )}
            <form action={completeStudySession} onSubmit={confirmCompletion}>
              <input type="hidden" name="plan_id" value={planId} />
              <input type="hidden" name="session_id" value={sessionId} />
              <button type="submit" className="min-h-12 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:ring-offset-2">Concluir atividade</button>
            </form>
          </div>
        )}
      </div>
      {isCompleted && <p className="mt-4 rounded-xl bg-white/80 p-3 text-sm font-semibold text-emerald-800" role="status">Atividade concluída. O tempo efetivamente estudado foi salvo no seu plano.</p>}
    </section>
  );
}
