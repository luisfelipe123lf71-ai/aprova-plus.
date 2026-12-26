"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { AuthCaptcha } from "@/components/auth-captcha";

export default function CadastroPage() {
  const supabase = createClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const passwordHasUppercase = /[A-Z]/.test(password);
  const passwordHasLowercase = /[a-z]/.test(password);
  const passwordHasNumber = /[0-9]/.test(password);
  const passwordHasSymbol = Array.from("!@#$%^&*()_+-=[]{};':\"\\|<>?,./`~").some((symbol) => password.includes(symbol));
  const passwordIsStrong = Array.from(password).length >= 8 && passwordHasUppercase && passwordHasLowercase && passwordHasNumber && passwordHasSymbol;
  const handleCaptchaVerify = useCallback((token: string) => setCaptchaToken(token), []);

  async function handleSignup(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setMessage("");

    const hasRequiredPasswordCharacters =
      /[A-Z]/.test(password) &&
      /[a-z]/.test(password) &&
      /[0-9]/.test(password) &&
      Array.from("!@#$%^&*()_+-=[]{};':\"\\|<>?,./`~").some((symbol) => password.includes(symbol));

    if (Array.from(password).length < 8 || !hasRequiredPasswordCharacters) {
      setError("Use pelo menos 8 caracteres, incluindo letra maiúscula, minúscula, número e símbolo.");
      return;
    }

    if (password !== confirmPassword) {
      setError("As senhas não coincidem.");
      return;
    }

    if (!captchaToken) {
      setError("Confirme a verificação de segurança antes de criar sua conta.");
      return;
    }

    setLoading(true);

    const { data, error: signupError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: name.trim() },
        emailRedirectTo: `${window.location.origin}/login`,
        captchaToken,
      },
    });

    setCaptchaToken("");
    setCaptchaReset((value) => value + 1);

    if (signupError) {
      setError(
        signupError.message.toLowerCase().includes("captcha")
          ? "A verificação de segurança falhou. Confirme o CAPTCHA e tente novamente."
          : "Não foi possível concluir o cadastro. Confira os dados e tente novamente."
      );
      setLoading(false);
      return;
    }

    if (data.session) {
      window.location.assign("/aluno");
      return;
    }

    setMessage("Cadastro iniciado! Enviamos um e-mail para confirmar seu endereço. Confirme-o antes de entrar no Aprova+.");
    setLoading(false);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 py-10">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl">
        <Link href="/" className="text-3xl font-extrabold text-blue-950">
          Aprova<span className="text-amber-500">+</span>
        </Link>
        <h1 className="mt-8 text-2xl font-extrabold text-blue-950">
          Crie sua conta
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Cadastre-se para começar sua preparação.
        </p>

        <form onSubmit={handleSignup} className="mt-8 space-y-5">
          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">Nome completo</label>
            <input
              type="text"
              required
              autoComplete="name"
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Seu nome"
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 outline-none focus:border-blue-800"
            />
          </div>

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

          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">Senha</label>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setError(""); }}
              placeholder="8 caracteres, com maiúscula, número e símbolo"
              className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 outline-none focus:border-blue-800"
            />
            <p aria-live="polite" className={`mt-2 text-xs ${password.length === 0 ? "text-slate-500" : passwordIsStrong ? "text-green-700" : "text-red-700"}`}>
              {password.length === 0 ? "A senha deve ter 8 caracteres, maiúscula, minúscula, número e símbolo." : passwordIsStrong ? "Senha forte: todos os requisitos foram atendidos." : "Senha fraca. Inclua 8 caracteres, maiúscula, minúscula, número e símbolo."}
            </p>
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">Confirmar senha</label>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Digite a senha novamente"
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
            {loading ? "Criando conta..." : "Criar minha conta"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          Já tem uma conta?{" "}
          <Link href="/login" className="font-bold text-blue-800 hover:underline">Entrar</Link>
        </p>
      </div>
    </main>
  );
}
