"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { completeStudySession, pauseStudySession, resumeStudySession } from "../../actions";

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
  const [pausePending, setPausePending] = useState(false);
  const pauseSent = useRef(false);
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
    pauseSent.current = false;
    setPausePending(false);
  }, [startedAt, pausedAt]);

  useEffect(() => {
    if (isCompleted || isCancelled || isPaused || !startedAt) return;

    const sendAutomaticPause = () => {
      if (pauseSent.current) return;
      pauseSent.current = true;
      const payload = new Blob([JSON.stringify({ planId, sessionId })], { type: "application/json" });
      const sent = navigator.sendBeacon("/api/study-sessions/pause-on-exit", payload);
      if (!sent) {
        void fetch("/api/study-sessions/pause-on-exit", {
          method: "POST",
          body: JSON.stringify({ planId, sessionId }),
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          keepalive: true,
        }).catch(() => { pauseSent.current = false; });
      }
    };

    const handlePageHide = () => sendAutomaticPause();
    const handlePopState = () => sendAutomaticPause();
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") sendAutomaticPause();
      else if (document.visibilityState === "visible" && pauseSent.current) router.refresh();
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
    window.addEventListener("beforeunload", handlePageHide);
    window.addEventListener("popstate", handlePopState);
    document.addEventListener("visibilitychange", handleVisibility);
    document.addEventListener("click", handleLinkNavigation, true);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handlePageHide);
      window.removeEventListener("popstate", handlePopState);
      document.removeEventListener("visibilitychange", handleVisibility);
      document.removeEventListener("click", handleLinkNavigation, true);
    };
  }, [planId, sessionId, startedAt, isCompleted, isCancelled, isPaused, router]);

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
              <form action={pauseStudySession} onSubmit={() => { setPausePending(true); pauseSent.current = true; }}>
                <input type="hidden" name="plan_id" value={planId} />
                <input type="hidden" name="session_id" value={sessionId} />
                <button type="submit" disabled={pausePending} className="min-h-12 rounded-xl border border-blue-300 bg-white px-5 py-3 text-sm font-bold text-blue-900 hover:bg-blue-100 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2 disabled:opacity-70">{pausePending ? "Pausando..." : "Pausar"}</button>
              </form>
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
