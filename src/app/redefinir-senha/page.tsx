"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

export default function RedefinirSenhaPage() {
  const supabase = createClient();
  const [ready, setReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const passwordHasUppercase = /[A-Z]/.test(password);
  const passwordHasLowercase = /[a-z]/.test(password);
  const passwordHasNumber = /[0-9]/.test(password);
  const passwordHasSymbol = Array.from("!@#$%^&*()_+-=[]{};':\"\\|<>?,./\`~").some((symbol) => password.includes(symbol));
  const passwordIsStrong = Array.from(password).length >= 8 && passwordHasUppercase && passwordHasLowercase && passwordHasNumber && passwordHasSymbol;

  useEffect(() => {
    let active = true;

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY" || session) {
        setHasSession(true);
        setReady(true);
      }
    });

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setHasSession(Boolean(data.session));
      setReady(true);
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [supabase]);

  async function handleUpdatePassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    const hasRequiredPasswordCharacters =
      /[A-Z]/.test(password) &&
      /[a-z]/.test(password) &&
      /[0-9]/.test(password) &&
      Array.from("!@#$%^&*()_+-=[]{};':\"\\|<>?,./\`~").some((symbol) => password.includes(symbol));

    if (Array.from(password).length < 8 || !hasRequiredPasswordCharacters) {
      setError("Use pelo menos 8 caracteres, incluindo letra maiúscula, minúscula, número e símbolo.");
      return;
    }

    if (password !== confirmPassword) {
      setError("As senhas não coincidem.");
      return;
    }

    setLoading(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });

    if (updateError) {
      setError("Não foi possível atualizar a senha. Solicite um novo link de recuperação.");
      setLoading(false);
      return;
    }

    setSuccess(true);
    setLoading(false);
    await supabase.auth.signOut();
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 py-10">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl">
        <Link href="/" className="text-3xl font-extrabold text-blue-950">
          Aprova<span className="text-amber-500">+</span>
        </Link>

        <h1 className="mt-8 text-2xl font-extrabold text-blue-950">Criar nova senha</h1>

        {!ready ? (
          <p className="mt-4 text-sm text-slate-500">Verificando o link de recuperação...</p>
        ) : success ? (
          <div className="mt-5 space-y-4">
            <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">
              Senha atualizada com sucesso! Agora você já pode entrar com sua nova senha.
            </p>
            <Link href="/login" className="block w-full rounded-xl bg-blue-950 px-4 py-3 text-center font-bold text-white">
              Ir para o login
            </Link>
          </div>
        ) : !hasSession ? (
          <div className="mt-5 space-y-4">
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
              Este link é inválido ou expirou. Solicite uma nova recuperação de senha.
            </p>
            <Link href="/recuperar-senha" className="block text-center font-semibold text-blue-800">
              Solicitar novo link
            </Link>
          </div>
        ) : (
          <>
            <p className="mt-2 text-sm text-slate-500">Escolha uma senha nova para sua conta.</p>
            <form onSubmit={handleUpdatePassword} className="mt-8 space-y-5">
              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700">Nova senha</label>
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
                <p aria-live="polite" className={\`mt-2 text-xs \${password.length === 0 ? "text-slate-500" : passwordIsStrong ? "text-green-700" : "text-red-700"}\`}>
                  {password.length === 0
                    ? "A senha deve ter 8 caracteres, maiúscula, minúscula, número e símbolo."
                    : passwordIsStrong
                      ? "Senha forte: todos os requisitos foram atendidos."
                      : \`Senha fraca. Inclua: \${[
                          Array.from(password).length >= 8 ? "" : "8 caracteres",
                          passwordHasUppercase ? "" : "letra maiúscula",
                          passwordHasLowercase ? "" : "letra minúscula",
                          passwordHasNumber ? "" : "número",
                          passwordHasSymbol ? "" : "símbolo",
                        ].filter(Boolean).join(", ")}.\`}
                </p>
              </div>
              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700">Confirmar nova senha</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Digite novamente"
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 outline-none focus:border-blue-800"
                />
              </div>

              {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-blue-950 px-4 py-3 font-bold text-white transition hover:bg-blue-900 disabled:opacity-60"
              >
                {loading ? "Salvando..." : "Salvar nova senha"}
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
