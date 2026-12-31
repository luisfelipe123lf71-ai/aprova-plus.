"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { AuthCaptcha } from "@/components/auth-captcha";

export default function LoginPage() {
  const router = useRouter();
  const supabase = createClient();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const handleCaptchaVerify = useCallback((token: string) => setCaptchaToken(token), []);

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setNotice("");

    if (!captchaToken) {
      setError("Confirme a verificação de segurança antes de entrar.");
      return;
    }

    setLoading(true);

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
      options: { captchaToken },
    });

    if (signInError) {
      setCaptchaToken("");
      setCaptchaReset((value) => value + 1);
      setError(
        signInError.message.toLowerCase().includes("captcha")
          ? "A verificação de segurança falhou. Confirme o CAPTCHA e tente novamente."
          : "E-mail ou senha incorretos. Verifique seus dados."
      );
      setLoading(false);
      return;
    }

    const { data, error: claimsError } = await supabase.auth.getClaims();

    if (claimsError || !data?.claims?.sub) {
      setError("Não foi possível validar sua sessão. Tente novamente.");
      setLoading(false);
      return;
    }

    const destination =
      data.claims.app_metadata?.role === "admin" ? "/admin" : "/aluno";
    router.push(destination);
    router.refresh();
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 py-10">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl">
        <Link href="/" className="text-3xl font-extrabold text-blue-950">
          Aprova<span className="text-amber-500">+</span>
        </Link>

        <h1 className="mt-8 text-2xl font-extrabold text-blue-950">
          Acesse sua conta
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Entre para continuar seus estudos.
        </p>

        <form onSubmit={handleLogin} className="mt-8 space-y-5">
          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">
              E-mail
            </label>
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

          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <label className="block text-sm font-semibold text-slate-700">
                Senha
              </label>
              <Link
                href="/recuperar-senha"
                className="text-sm font-semibold text-blue-800 hover:underline"
              >
                Esqueci minha senha
              </Link>
            </div>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Sua senha"
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 outline-none focus:border-blue-800"
            />
          </div>

          <AuthCaptcha key={captchaReset} onVerify={handleCaptchaVerify} />

          {error && (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}

          {notice && (
            <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">
              {notice}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || !captchaToken}
            className="w-full rounded-xl bg-blue-950 px-4 py-3 font-bold text-white transition hover:bg-blue-900 disabled:opacity-60"
          >
            {loading ? "Entrando..." : "Entrar"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          Não tem login?{" "}
          <Link
            href="/cadastro"
            className="font-bold text-blue-800 hover:underline"
          >
            Cadastre-se
          </Link>
        </p>

        <Link
          href="/"
          className="mt-5 block text-center text-sm font-semibold text-blue-800"
        >
          Voltar ao início
        </Link>
      </div>
    </main>
  );
}
