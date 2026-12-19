import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import MaterialLibrary, { type StudentMaterial } from "./material-library";

const bookPrefix = "Livro digital: ";

function getSubjectName(value: unknown): string | null {
  const subject = Array.isArray(value) ? value[0] : value;
  if (typeof subject !== "object" || subject === null) return null;
  const name = (subject as { name?: unknown }).name;
  return typeof name === "string" ? name : null;
}

export default function AlunoMateriaisPage() {
  return (
    <Suspense fallback={<main className="p-8">Carregando materiais...</main>}>
      <AlunoMateriaisContent />
    </Suspense>
  );
}

async function AlunoMateriaisContent() {
  await connection();
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getClaims();

  if (authError || !authData?.claims?.sub) redirect("/login");
  if (authData.claims.app_metadata?.role === "admin") redirect("/admin");

  const { data, error } = await supabase
    .from("materials")
    .select("id, title, material_type, description, url, storage_path, subject:subjects(name)")
    .eq("is_published", true)
    .order("created_at", { ascending: false });

  const materials: StudentMaterial[] = (data ?? []).map((item) => ({
    id: item.id,
    title: item.title.startsWith(bookPrefix)
      ? item.title.slice(bookPrefix.length)
      : item.title,
    materialType: item.material_type,
    description: item.description,
    url: item.url,
    hasFile: Boolean(item.storage_path),
    subjectName: getSubjectName(item.subject),
    isBook: item.material_type === "pdf" && item.title.startsWith(bookPrefix),
  }));

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <Link href="/" className="text-2xl font-extrabold text-blue-950">
            Aprova<span className="text-amber-500">+</span>
          </Link>
          <Link
            href="/aluno"
            className="text-sm font-semibold text-blue-800 hover:text-blue-600"
          >
            Voltar ao painel
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-6 py-10">
        <p className="font-bold uppercase tracking-widest text-amber-600">
          Área do aluno
        </p>
        <h1 className="mt-2 text-3xl font-extrabold text-blue-950">
          Materiais de estudo
        </h1>
        <p className="mt-3 text-slate-600">
          Acesse aulas, PDFs, livros e materiais complementares publicados.
        </p>

        {error ? (
          <p role="alert" className="mt-8 rounded-xl border border-red-200 bg-red-50 p-5 text-red-800">
            Não foi possível carregar os materiais. Tente novamente mais tarde.
          </p>
        ) : (
          <MaterialLibrary materials={materials} />
        )}
      </section>
    </main>
  );
}
