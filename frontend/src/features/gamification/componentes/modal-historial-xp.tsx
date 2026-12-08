import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Award, X } from "lucide-react";
import type { HistorialXpItem } from "@/features/perfil/profile.api";
import { SeccionHistorialXp } from "@/features/perfil/componentes/seccion-historial-xp";

interface ModalHistorialXpProps {
  open: boolean;
  onClose: () => void;
  historial: HistorialXpItem[];
  xpTotal: number;
  nivelTexto: string;
}

export function ModalHistorialXp({
  open,
  onClose,
  historial,
  xpTotal,
  nivelTexto,
}: ModalHistorialXpProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => closeRef.current?.focus());

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", handleKey);
      prevFocus?.focus();
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[1250] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs animate-in fade-in duration-150"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-historial-xp-title"
        className="flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-6 py-4 dark:border-slate-700">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300">
              <Award size={22} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <span className="block text-[11px] font-black uppercase tracking-wider text-violet-700 dark:text-violet-300">
                Tu progreso · {xpTotal} XP
              </span>
              <h2
                id="modal-historial-xp-title"
                className="truncate text-lg font-black text-slate-900 dark:text-slate-100"
              >
                Registro de puntos ganados ({nivelTexto})
              </h2>
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Cerrar registro de puntos XP"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <X size={18} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-5">
          <SeccionHistorialXp historial={historial} />
        </div>
      </section>
    </div>,
    document.body,
  );
}
