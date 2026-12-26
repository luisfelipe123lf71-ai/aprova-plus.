"use client";

import { useState, useTransition } from "react";
import { saveActivityNote } from "../../actions";

export default function ActivityNotes({
  sessionId,
  initialContent,
  disabled = false,
  loadError = false,
}: {
  sessionId: string;
  initialContent: string;
  disabled?: boolean;
  loadError?: boolean;
}) {
  const [savedContent, setSavedContent] = useState(initialContent);
  const [content, setContent] = useState(initialContent);
  const [editing, setEditing] = useState(!initialContent.trim());
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function handleSave() {
    if (pending || disabled) return;
    startTransition(async () => {
      const result = await saveActivityNote(sessionId, content);
      setMessage(result.message);
      if (result.ok) {
        const nextContent = content.trim();
        setSavedContent(nextContent);
        setContent(nextContent);
        setEditing(false);
      }
    });
  }

  function handleCancel() {
    setContent(savedContent);
    setMessage("");
    setEditing(false);
  }

  function handleDelete() {
    if (pending || disabled || !savedContent) return;
    if (!window.confirm("Tem certeza de que deseja excluir esta anotação? Essa ação não pode ser desfeita.")) return;

    startTransition(async () => {
      const result = await saveActivityNote(sessionId, "");
      setMessage(result.message);
      if (result.ok) {
        setSavedContent("");
        setContent("");
        setEditing(true);
      }
    });
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-blue-950">Minhas anotações</h2>
          <p className="mt-1 text-sm text-slate-600">
            Registre lembretes, dúvidas e pontos importantes desta atividade.
          </p>
        </div>
        {editing && <span className="text-xs text-slate-500">{content.length}/10.000</span>}
      </div>

      {loadError ? (
        <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          Não foi possível carregar sua anotação. A edição está temporariamente bloqueada para evitar substituir um conteúdo que não foi recuperado. Atualize a página para tentar novamente.
        </p>
      ) : editing ? (
        <>
          <label htmlFor="activity-personal-notes" className="sr-only">
            Anotações pessoais da atividade
          </label>
          <textarea
            id="activity-personal-notes"
            value={content}
            onChange={(event) => {
              setContent(event.target.value);
              setMessage("");
            }}
            maxLength={10000}
            rows={6}
            disabled={disabled || pending}
            placeholder="Escreva aqui suas anotações..."
            className="mt-4 w-full rounded-xl border border-slate-300 bg-white p-4 text-sm leading-6 text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-700 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50"
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Suas anotações ficam salvas na sua conta e podem ser consultadas em outros dispositivos.
            </p>
            <div className="flex flex-wrap gap-2">
              {savedContent && (
                <button
                  type="button"
                  onClick={handleCancel}
                  disabled={pending}
                  className="min-h-11 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancelar
                </button>
              )}
              <button
                type="button"
                onClick={handleSave}
                disabled={disabled || pending}
                className="min-h-11 rounded-xl bg-blue-950 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-blue-900 focus:outline-none focus:ring-2 focus:ring-blue-700 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {pending ? "Salvando..." : savedContent ? "Salvar alterações" : "Salvar anotação"}
              </button>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="mt-4 whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-800">
            {savedContent}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Salva na sua conta e disponível em outros dispositivos.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setMessage("");
                  setEditing(true);
                }}
                disabled={disabled || pending}
                className="min-h-11 rounded-xl bg-blue-950 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-blue-900 disabled:opacity-50"
              >
                Editar
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={disabled || pending}
                className="min-h-11 rounded-xl border border-red-200 px-5 py-2.5 text-sm font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
              >
                {pending ? "Excluindo..." : "Excluir"}
              </button>
            </div>
          </div>
        </>
      )}

      {disabled && (
        <p className="mt-3 text-sm text-slate-500">
          Atividades canceladas não permitem alterações nas anotações.
        </p>
      )}
      {message && (
        <p className="mt-3 text-sm font-semibold text-blue-800" role="status" aria-live="polite">
          {message}
        </p>
      )}
    </section>
  );
}
