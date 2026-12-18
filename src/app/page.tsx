import Link from "next/link";

const areas = [
  { icon: "📚", title: "Concursos", desc: "Explore oportunidades e editais." },
  { icon: "📝", title: "Questões", desc: "Pratique com questões de concursos." },
  { icon: "🎯", title: "Simulados", desc: "Teste seus conhecimentos." },
  { icon: "📊", title: "Desempenho", desc: "Acompanhe sua evolução." },
];

export default function Home() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <Link href="/" className="text-2xl font-extrabold tracking-tight text-blue-900">
            Aprova<span className="text-amber-500">+</span>
          </Link>
          <nav className="flex items-center gap-5 text-sm font-semibold">
            <a href="#areas" className="hidden sm:block hover:text-blue-700">Áreas de estudo</a>
            <Link href="/concursos" className="hidden sm:block hover:text-blue-700">Concursos</Link>
            <Link href="/login" className="rounded-lg bg-blue-900 px-5 py-2.5 text-white hover:bg-blue-800">
              Entrar
            </Link>
          </nav>
        </div>
      </header>

      <section className="bg-gradient-to-br from-blue-950 via-blue-900 to-slate-800 text-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-20 md:grid-cols-2 md:items-center">
          <div>
            <span className="rounded-full border border-blue-300/40 bg-blue-400/10 px-4 py-2 text-sm text-blue-200">
              Sua jornada começa aqui
            </span>
            <h1 className="mt-7 text-4xl font-extrabold leading-tight md:text-5xl">
              Seu futuro começa com uma boa preparação.
            </h1>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-blue-100">
              Organize seus estudos, pratique questões e acompanhe sua evolução rumo à aprovação.
            </p>
            <a href="#areas" className="mt-8 inline-block rounded-xl bg-amber-400 px-7 py-4 font-bold text-blue-950 shadow-lg transition hover:bg-amber-300">
              Começar a estudar →
            </a>
          </div>
          <div className="rounded-3xl border border-white/15 bg-white/10 p-8 shadow-2xl backdrop-blur">
            <div className="text-sm font-semibold uppercase tracking-widest text-blue-200">Aprova+ | Seu painel</div>
            <div className="mt-8 rounded-2xl bg-white p-6 text-slate-900">
              <div className="text-sm text-slate-500">Sua preparação</div>
              <div className="mt-2 text-3xl font-extrabold text-blue-950">Um passo de cada vez.</div>
              <div className="mt-6 h-3 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full w-2/3 rounded-full bg-amber-400" />
              </div>
              <p className="mt-3 text-sm text-slate-500">Planeje, pratique e evolua.</p>
            </div>
          </div>
        </div>
      </section>

      <section id="areas" className="mx-auto max-w-6xl px-6 py-16">
        <div className="mb-8">
          <p className="font-bold uppercase tracking-widest text-amber-600">Plataforma de estudos</p>
          <h2 className="mt-2 text-3xl font-extrabold text-blue-950">Tudo para sua aprovação</h2>
          <p className="mt-3 text-slate-600">Ferramentas para organizar sua preparação em um só lugar.</p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {areas.map((area) => (
            <div key={area.title} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
              <div className="text-3xl">{area.icon}</div>
              <h3 className="mt-4 text-xl font-bold text-blue-950">{area.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{area.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="concursos" className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-6 py-14 text-center">
          <h2 className="text-3xl font-extrabold text-blue-950">Prepare-se para conquistar sua vaga.</h2>
          <p className="mx-auto mt-4 max-w-2xl text-slate-600">
            Encontre concursos, conheça as matérias cobradas e construa um plano de estudos adequado aos seus objetivos.
          </p>
        </div>
      </section>

      <footer className="bg-blue-950 px-6 py-8 text-center text-sm text-blue-200">
        © 2026 Aprova+ — Sua preparação, seu futuro.
      </footer>
    </main>
  );
}
