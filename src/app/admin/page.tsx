import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import LogoutButton from "@/components/logout-button";
import { createClient } from "@/lib/supabase/server";

export default function AdminPage() {
  return (
    <Suspense fallback={<p className="p-8">Carregando painel...</p>}>
      <AdminContent />
    </Suspense>
  );
}

async function AdminContent() {
  await connection();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();

  if (error || !data?.claims) redirect("/login");
  if (data.claims.app_metadata?.role !== "admin") redirect("/");

  const cards = [
    {
      href: "/admin/concursos",
      title: "Gerenciar Concursos",
      description: "Cadastrar e atualizar concursos e editais.",
    },
    {
      href: "/admin/instituicoes",
      title: "Instituições",
      description: "Cadastrar e atualizar órgãos e instituições.",
    },
    {
      href: "/admin/bancas",
      title: "Bancas",
      description: "Cadastrar e atualizar bancas organizadoras.",
    },
    {
      href: "/admin/cargos",
      title: "Gerenciar Cargos",
      description: "Cadastrar cargos e vinculá-los aos concursos.",
    },
    {
      href: "/admin/disciplinas",
      title: "Disciplinas",
      description: "Cadastrar e organizar as matérias de estudo.",
    },
    {
      href: "/admin/topicos",
      title: "Tópicos e subtópicos",
      description: "Estruturar os conteúdos dentro de cada disciplina.",
    },
  ];

  return (
    <main className="min-h-screen bg-slate-100">
      <header className="bg-blue-950 px-6 py-5 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div>
            <p className="text-2xl font-extrabold">
              Aprova<span className="text-amber-400">+</span>
            </p>
            <p className="mt-1 text-sm text-blue-200">Painel administrativo</p>
          </div>
          <LogoutButton variant="dark" />
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-6 py-10">
        <p className="font-bold uppercase tracking-widest text-amber-600">
          Administração
        </p>
        <h1 className="mt-2 text-3xl font-extrabold text-blue-950">
          Bem-vindo ao painel!
        </h1>
        <p className="mt-3 text-slate-600">
          Aqui você poderá gerenciar os conteúdos e as oportunidades do Aprova+.
        </p>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => (
            <Link
              key={card.href}
              href={card.href}
              className="block rounded-2xl bg-white p-6 shadow-sm transition hover:shadow-md"
            >
              <h2 className="text-lg font-bold text-blue-950">{card.title}</h2>
              <p className="mt-2 text-sm text-slate-600">{card.description}</p>
            </Link>
          ))}

          <Link
            href="/admin/questoes"
            className="block rounded-2xl bg-white p-6 shadow-sm transition hover:shadow-md"
          >
            <h2 className="text-lg font-bold text-blue-950">Questões</h2>
            <p className="mt-2 text-sm text-slate-600">
              Gerenciar banco de questões.
            </p>
          </Link>

          <Link
            href="/admin/materiais"
            className="block rounded-2xl bg-white p-6 shadow-sm transition hover:shadow-md"
          >
            <h2 className="text-lg font-bold text-blue-950">Materiais</h2>
            <p className="mt-2 text-sm text-slate-600">
              Organizar materiais de estudo.
            </p>
          </Link>

          <Link
            href="/admin/provas-anteriores"
            className="block rounded-2xl bg-white p-6 shadow-sm transition hover:shadow-md"
          >
            <h2 className="text-lg font-bold text-blue-950">Provas anteriores</h2>
            <p className="mt-2 text-sm text-slate-600">
              Cadastrar provas anteriores em PDF para os alunos.
            </p>
          </Link>
        </div>
      </section>
    </main>
  );
}
