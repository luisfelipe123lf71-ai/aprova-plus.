"use client";

import { useRef, useState } from "react";

type ConfirmDeleteButtonProps = {
  label?: string;
  className?: string;
};

export default function ConfirmDeleteButton({
  label = "Excluir",
  className = "rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700",
}: ConfirmDeleteButtonProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  function confirmDelete() {
    setOpen(false);
    triggerRef.current?.form?.requestSubmit();
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        className={className}
        aria-haspopup="dialog"
      >
        {label}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-delete-title"
            aria-describedby="confirm-delete-description"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <h2 id="confirm-delete-title" className="text-lg font-bold text-blue-950">
              Confirmar exclusão
            </h2>
            <p id="confirm-delete-description" className="mt-3 text-sm text-slate-600">
              Tem certeza de que deseja excluir este registro? Essa ação não poderá ser desfeita.
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Não, cancelar
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
              >
                Sim, excluir
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
