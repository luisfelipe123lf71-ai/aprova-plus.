This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
mkdir -p src/app/concursos

cat > src/app/concursos/page.tsx <<'EOF'
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

const statusLabels: Record<string, string> = {
  planned: "Previsto",
    authorized: "Autorizado",
      notice_published: "Edital publicado",
        registration_open: "Inscrições abertas",
          in_progress: "Em andamento",
            finished: "Encerrado",
              suspended: "Suspenso",
              };

              export default async function ConcursosPage() {
                const supabase = await createClient();

                  const { data: exams, error } = await supabase
                      .from("exams")
                          .select("id, title, status, registration_ends_at, exam_date")
                              .order("created_at", { ascending: false });

                                return (
                                    <main className="min-h-screen bg-slate-50">
                                          <header className="border-b bg-white px-6 py-5">
                                                  <div className="mx-auto flex max-w-5xl items-center justify-between">
                                                            <Link href="/" className="text-2xl font-extrabold text-blue-950">
                                                                        Aprova<span className="text-amber-500">+</span>
                                                                                  </Link>
                                                                                            <Link href="/" className="text-sm font-semibold text-blue-800">
                                                                                                        Voltar ao início
                                                                                                                  </Link>
                                                                                                                          </div>
                                                                                                                                </header>

                                                                                                                                      <section className="mx-auto max-w-5xl px-6 py-14">
                                                                                                                                              <p className="font-bold uppercase tracking-widest text-amber-600">
                                                                                                                                                        Oportunidades
                                                                                                                                                                </p>
                                                                                                                                                                        <h1 className="mt-2 text-3xl font-extrabold text-blue-950">
                                                                                                                                                                                  Catálogo de concursos
                                                                                                                                                                                          </h1>
                                                                                                                                                                                                  <p className="mt-3 text-slate-600">
                                                                                                                                                                                                            Consulte oportunidades e acompanhe as principais informações.
                                                                                                                                                                                                                    </p>

                                                                                                                                                                                                                            {error ? (
                                                                                                                                                                                                                                      <div className="mt-10 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800">
                                                                                                                                                                                                                                                  Não foi possível carregar os concursos. Tente novamente mais tarde.
                                                                                                                                                                                                                                                            </div>
                                                                                                                                                                                                                                                                    ) : exams && exams.length > 0 ? (
                                                                                                                                                                                                                                                                              <div className="mt-10 grid gap-5 sm:grid-cols-2">
                                                                                                                                                                                                                                                                                          {exams.map((exam) => (
                                                                                                                                                                                                                                                                                                        <article key={exam.id} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                                                                                                                                                                                                                                                                                                                        <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">
                                                                                                                                                                                                                                                                                                                                          {statusLabels[exam.status] ?? exam.status}
                                                                                                                                                                                                                                                                                                                                                          </span>
                                                                                                                                                                                                                                                                                                                                                                          <h2 className="mt-4 text-xl font-bold text-blue-950">
                                                                                                                                                                                                                                                                                                                                                                                            {exam.title}
                                                                                                                                                                                                                                                                                                                                                                                                            </h2>
                                                                                                                                                                                                                                                                                                                                                                                                                            {exam.registration_ends_at && (
                                                                                                                                                                                                                                                                                                                                                                                                                                              <p className="mt-3 text-sm text-slate-600">
                                                                                                                                                                                                                                                                                                                                                                                                                                                                  Inscrições até: {new Date(exam.registration_ends_at).toLocaleDateString("pt-BR")}
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    </p>
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    )}
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    {exam.exam_date && (
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      <p className="mt-1 text-sm text-slate-600">
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          Prova: {new Date(exam.exam_date).toLocaleDateString("pt-BR")}
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            </p>
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            )}
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          </article>
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      ))}
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                </div>
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        ) : (
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              <div className="text-4xl">📚</div>
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          <h2 className="mt-4 text-xl font-bold text-blue-950">
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        Estamos preparando nosso catálogo!
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    </h2>
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                <p className="mx-auto mt-2 max-w-md text-slate-600">
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              Em breve você encontrará aqui concursos, editais, bancas e oportunidades.
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          </p>
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    </div>
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            )}
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  </section>
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      </main>
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        );
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      

---

## Direitos autorais e licença

**© 2026 Luis Felipe Araujo Matos — Aprova+. Todos os direitos reservados.**

Este repositório é público para consulta do código-fonte, mas o projeto é
proprietário. A disponibilização pública não concede autorização para copiar,
modificar, redistribuir, sublicenciar ou explorar comercialmente o código ou
os materiais originais do Aprova+ sem autorização prévia e por escrito do
titular dos direitos.

Consulte o arquivo [LICENSE](./LICENSE) para conhecer os termos da política
de uso. Dependências e materiais de terceiros continuam sujeitos às
respectivas licenças.

A marca Aprova+, seus logotipos, identidade visual e demais sinais distintivos
não são licenciados por este repositório.
