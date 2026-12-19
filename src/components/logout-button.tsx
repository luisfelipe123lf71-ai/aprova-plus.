"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type LogoutButtonProps = {
  variant?: "light" | "dark";
};

export default function LogoutButton({ variant = "light" }: LogoutButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogout() {
    setLoading(true);
    setError("");

    const supabase = createClient();
    const { error: signOutError } = await supabase.auth.signOut();

    if (signOutError) {
      setError("Não foi possível sair. Tente novamente.");
      setLoading(false);
      return;
    }

    router.replace("/login");
    router.refresh();
  }

  const buttonClass =
    variant === "dark"
      ? "rounded-lg border border-white/40 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10 disabled:opacity-60"
      : "rounded-lg border border-blue-950 px-4 py-2 text-sm font-semibold text-blue-950 transition hover:bg-blue-50 disabled:opacity-60";

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleLogout}
        disabled={loading}
        className={buttonClass}
      >
        {loading ? "Saindo..." : "Sair"}
      </button>
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
