"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { AuthCaptcha } from "@/components/auth-captcha";

export default function RecuperarSenhaPage() {
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const handleCaptchaVerify = useCallback((token: string) => setCaptchaToken(token), []);

  async function handleRecovery(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setMessage("");
    if (!captchaToken) {
      setError("Confirme a verificação de segurança antes de continuar.");
      return;
    }

    setLoading(true);

    const { error: recoveryError } = await supabase.auth.resetPasswordForEmail(
      email.trim(),
      {
        redirectTo: `${window.location.origin}/redefinir-senha`,
        captchaToken,
      }
    );

    if (recoveryError) {
      setCaptchaToken("");
      setCaptchaReset((value) => value + 1);
      setError(
        recoveryError.message.toLowerCase().includes("captcha")
          ? "A verificação de segurança falhou. Confirme o CAPTCHA e tente novamente."
          : "Não foi possível solicitar a recuperação agora. Confira o e-mail e tente novamente."
      );
      setLoading(false);
      return;
    }

    setMessage("Se houver uma conta vinculada a esse e-mail, você receberá uma mensagem com as instruções para criar uma nova senha.");
    setLoading(false);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 py-10">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl">
        <Link href="/" className="text-3xl font-extrabold text-blue-950">
          Aprova<span className="text-amber-500">+</span>
        </Link>
        <h1 className="mt-8 text-2xl font-extrabold text-blue-950">Recuperar senha</h1>
        <p className="mt-2 text-sm text-slate-500">
          Informe o e-mail da sua conta. Enviaremos um link para você cadastrar uma nova senha.
        </p>

        <form onSubmit={handleRecovery} className="mt-8 space-y-5">
          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">E-mail</label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seu@email.com"
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 outline-none focus:border-blue-800"
            />
          </div>

          <AuthCaptcha key={captchaReset} onVerify={handleCaptchaVerify} />

          {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          {message && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{message}</p>}

          <button
            type="submit"
            disabled={loading || !captchaToken}
            className="w-full rounded-xl bg-blue-950 px-4 py-3 font-bold text-white transition hover:bg-blue-900 disabled:opacity-60"
          >
            {loading ? "Enviando..." : "Enviar link de recuperação"}
          </button>
        </form>

        <Link href="/login" className="mt-6 block text-center text-sm font-semibold text-blue-800">
          Voltar para entrar
        </Link>
      </div>
    </main>
  );
}
