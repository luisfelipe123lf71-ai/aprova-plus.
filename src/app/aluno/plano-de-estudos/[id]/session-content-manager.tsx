import {
  attachStudyMaterial,
  attachStudyQuestion,
  detachStudyMaterial,
  detachStudyQuestion,
} from "./actions";

export type SessionMaterialOption = {
  id: string;
  title: string;
  material_type: string;
};

export type SessionQuestionOption = {
  id: string;
  statement: string;
};

export type LinkedMaterial = {
  material_id: string;
  material: { title: string; material_type: string; url: string | null; storage_path: string | null } | { title: string; material_type: string; url: string | null; storage_path: string | null }[] | null;
};

export type LinkedQuestion = {
  question_id: string;
  question: { statement: string } | { statement: string }[] | null;
};

function relation<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}

const buttonClass =
  "rounded-lg bg-blue-950 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900 disabled:opacity-50";

export default function SessionContentManager({
  planId,
  sessionId,
  activityType,
  materials,
  questions,
  linkedMaterials,
  linkedQuestions,
}: {
  planId: string;
  sessionId: string;
  activityType: string;
  materials: SessionMaterialOption[];
  questions: SessionQuestionOption[];
  linkedMaterials: LinkedMaterial[];
  linkedQuestions: LinkedQuestion[];
}) {
  const canAttachMaterials = ["general", "reading", "mixed"].includes(activityType);
  const canAttachQuestions = ["general", "questions", "past_exam", "mixed"].includes(activityType);

  return (
    <section className="mt-5 space-y-5 rounded-xl border border-slate-200 bg-white p-4">
      <div>
        <h3 className="font-bold text-blue-950">Conteúdos desta atividade</h3>
        <p className="mt-1 text-sm text-slate-600">
          Vincule conteúdos publicados. Remover um vínculo não exclui o material ou a questão do Aprova+.
        </p>
      </div>

      {canAttachMaterials && (
        <div className="space-y-3">
          <h4 className="font-semibold text-slate-800">Materiais de estudo</h4>
          {materials.length ? (
            <form action={attachStudyMaterial} className="flex flex-col gap-2 sm:flex-row">
              <input type="hidden" name="plan_id" value={planId} />
              <input type="hidden" name="session_id" value={sessionId} />
              <select name="material_id" required defaultValue="" className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white p-3 text-sm">
                <option value="" disabled>Selecione um material publicado</option>
                {materials.map((item) => (
                  <option key={item.id} value={item.id}>{item.title} · {item.material_type}</option>
                ))}
              </select>
              <button className={buttonClass}>Vincular material</button>
            </form>
          ) : (
            <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
              Não há materiais publicados compatíveis com a disciplina e o tópico desta atividade.
            </p>
          )}
          {linkedMaterials.length ? (
            <ul className="space-y-2">
              {linkedMaterials.map((link) => {
                const material = relation(link.material);
                return (
                  <li key={link.material_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3">
                    <a href={material?.storage_path ? "/api/aluno/materiais/" + link.material_id + "/arquivo" : material?.url ?? "#"} target="_blank" rel="noopener noreferrer" className="min-w-0 text-sm font-semibold text-blue-800 underline">{material?.title ?? "Material indisponível"}</a>
                    <form action={detachStudyMaterial}>
                      <input type="hidden" name="plan_id" value={planId} />
                      <input type="hidden" name="session_id" value={sessionId} />
                      <input type="hidden" name="material_id" value={link.material_id} />
                      <button className="text-sm font-semibold text-red-700 underline">Remover vínculo</button>
                    </form>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">Nenhum material vinculado.</p>
          )}
        </div>
      )}

      {canAttachQuestions && (
        <div className="space-y-3">
          <h4 className="font-semibold text-slate-800">Questões</h4>
          {questions.length ? (
            <form action={attachStudyQuestion} className="flex flex-col gap-2 sm:flex-row">
              <input type="hidden" name="plan_id" value={planId} />
              <input type="hidden" name="session_id" value={sessionId} />
              <select name="question_id" required defaultValue="" className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white p-3 text-sm">
                <option value="" disabled>Selecione uma questão publicada</option>
                {questions.map((item) => (
                  <option key={item.id} value={item.id}>{item.statement.replace(/\s+/g, " ").slice(0, 180)}{item.statement.length > 180 ? "…" : ""}</option>
                ))}
              </select>
              <button className={buttonClass}>Vincular questão</button>
            </form>
          ) : (
            <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
              Não há questões publicadas compatíveis com esta atividade.
            </p>
          )}
          {linkedQuestions.length ? (
            <ul className="space-y-2">
              {linkedQuestions.map((link) => {
                const question = relation(link.question);
                return (
                  <li key={link.question_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3">
                    <span className="min-w-0 text-sm text-slate-800">{question?.statement.replace(/\s+/g, " ").slice(0, 180) ?? "Questão indisponível"}{(question?.statement.length ?? 0) > 180 ? "…" : ""}</span>
                    <form action={detachStudyQuestion}>
                      <input type="hidden" name="plan_id" value={planId} />
                      <input type="hidden" name="session_id" value={sessionId} />
                      <input type="hidden" name="question_id" value={link.question_id} />
                      <button className="text-sm font-semibold text-red-700 underline">Remover vínculo</button>
                    </form>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">Nenhuma questão vinculada.</p>
          )}
        </div>
      )}

      {!canAttachMaterials && !canAttachQuestions && (
        <p className="text-sm text-slate-600">
          Esta atividade usa um simulado. O vínculo direto de simulados será tratado na etapa de simulados.
        </p>
      )}
    </section>
  );
}
