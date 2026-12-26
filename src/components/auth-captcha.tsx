"use client";

import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: {
        sitekey: string;
        theme?: "light" | "dark" | "auto";
        language?: string;
        callback?: (token: string) => void;
        "expired-callback"?: () => void;
        "error-callback"?: () => void;
      }) => string;
      remove: (widgetId: string) => void;
    };
  }
}

const SITE_KEY = "0x4AAAAAAG8r7f6HPEhE7CHm";

export function AuthCaptcha({ onVerify }: { onVerify: (token: string) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const render = () => {
      if (cancelled || !container.current || !window.turnstile || widgetId.current) return;
      widgetId.current = window.turnstile.render(container.current, {
        sitekey: SITE_KEY,
        theme: "light",
        language: "pt-br",
        callback: (token) => { setError(""); onVerify(token); },
        "expired-callback": () => {
          onVerify("");
          setError("A verificação expirou. Confirme novamente.");
        },
        "error-callback": () => {
          onVerify("");
          setError("Falha ao carregar o CAPTCHA. Atualize a página.");
        },
      });
    };

    const script = document.querySelector<HTMLScriptElement>(
      'script[src^="https://challenges.cloudflare.com/turnstile/"]'
    );

    if (window.turnstile) {
      render();
    } else if (script) {
      script.addEventListener("load", render);
    } else {
      const scriptElement = document.createElement("script");
      scriptElement.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      scriptElement.async = true;
      scriptElement.defer = true;
      scriptElement.onload = render;
      scriptElement.onerror = () => {
        if (!cancelled) setError("Não foi possível carregar o CAPTCHA. Verifique sua conexão.");
      };
      document.head.appendChild(scriptElement);
    }

    return () => {
      cancelled = true;
      if (script) script.removeEventListener("load", render);
      if (widgetId.current && window.turnstile) {
        window.turnstile.remove(widgetId.current);
        widgetId.current = null;
      }
    };
  }, [onVerify]);

  return (
    <div className="space-y-2">
      <div ref={container} className="min-h-[65px]" />
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
