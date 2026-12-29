"use client";

type Point = {
  label: string;
  value: number | null;
};

function EvolutionChart({
  title,
  description,
  points,
  unit,
}: {
  title: string;
  description: string;
  points: Point[];
  unit: string;
}) {
  const max = Math.max(1, ...points.map((point) => point.value ?? 0));

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="font-bold text-blue-950">{title}</h3>
      <p className="mt-1 text-xs text-slate-500">{description}</p>
      <div className="mt-5 flex h-44 items-end gap-2 sm:gap-3" role="img" aria-label={`${title}: ${points.map((point) => `${point.label}, ${point.value === null ? "sem dados" : `${point.value} ${unit}`}`).join("; ")}`}>
        {points.map((point) => {
          const height = point.value !== null && point.value > 0 ? Math.max(5, (point.value / max) * 100) : 0;
          return (
            <div key={point.label} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-2">
              <span className="text-[10px] font-semibold text-slate-600 sm:text-xs">
                {point.value === null ? "—" : point.value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}
              </span>
              <div className="flex h-28 w-full items-end overflow-hidden rounded-t-md bg-slate-100">
                <div
                  className="w-full rounded-t-md bg-blue-700 transition-all"
                  style={{ height: `${height}%` }}
                />
              </div>
              <span className="w-full truncate text-center text-[10px] text-slate-500 sm:text-xs">
                {point.label}
              </span>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-right text-[10px] text-slate-400">Unidade: {unit}</p>
    </article>
  );
}

export function EvolutionCharts({
  weeklyQuestions,
  weeklyHours,
  monthlyQuestions,
  monthlyHours,
  weeklyCorrect,
  weeklyIncorrect,
  weeklyAccuracy,
  monthlyCorrect,
  monthlyIncorrect,
  monthlyAccuracy,
}: {
  weeklyQuestions: Point[];
  weeklyHours: Point[];
  monthlyQuestions: Point[];
  monthlyHours: Point[];
  weeklyCorrect: Point[];
  weeklyIncorrect: Point[];
  weeklyAccuracy: Point[];
  monthlyCorrect: Point[];
  monthlyIncorrect: Point[];
  monthlyAccuracy: Point[];
}) {
  const hasData =
    [...weeklyQuestions, ...weeklyHours, ...monthlyQuestions, ...monthlyHours,
      ...weeklyCorrect, ...weeklyIncorrect, ...weeklyAccuracy,
      ...monthlyCorrect, ...monthlyIncorrect, ...monthlyAccuracy].some(
      (point) => point.value !== null && point.value > 0,
    );

  if (!hasData) {
    return (
      <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white p-6 text-slate-600">
        Ainda não há registros suficientes para exibir a evolução. Conforme você responder questões e concluir atividades, os gráficos serão preenchidos.
      </p>
    );
  }

  return (
    <div className="mt-4 space-y-8">
      <div>
        <h3 className="mb-3 text-lg font-bold text-blue-950">Últimas 8 semanas</h3>
        <div className="grid gap-4 lg:grid-cols-2">
          <EvolutionChart title="Questões respondidas" description="Volume de tentativas por semana." points={weeklyQuestions} unit="questões" />
          <EvolutionChart title="Acertos" description="Respostas corretas por semana." points={weeklyCorrect} unit="acertos" />
          <EvolutionChart title="Erros" description="Respostas incorretas por semana." points={weeklyIncorrect} unit="erros" />
          <EvolutionChart title="Aproveitamento" description="Percentual de acertos entre as respostas avaliadas." points={weeklyAccuracy} unit="%" />
          <EvolutionChart title="Tempo de estudo" description="Horas registradas em atividades concluídas." points={weeklyHours} unit="horas" />
        </div>
      </div>
      <div>
        <h3 className="mb-3 text-lg font-bold text-blue-950">Últimos 6 meses</h3>
        <div className="grid gap-4 lg:grid-cols-2">
          <EvolutionChart title="Questões respondidas" description="Volume de tentativas por mês." points={monthlyQuestions} unit="questões" />
          <EvolutionChart title="Acertos" description="Respostas corretas por mês." points={monthlyCorrect} unit="acertos" />
          <EvolutionChart title="Erros" description="Respostas incorretas por mês." points={monthlyIncorrect} unit="erros" />
          <EvolutionChart title="Aproveitamento" description="Percentual de acertos entre as respostas avaliadas." points={monthlyAccuracy} unit="%" />
          <EvolutionChart title="Tempo de estudo" description="Horas registradas em atividades concluídas." points={monthlyHours} unit="horas" />
        </div>
      </div>
    </div>
  );
}
