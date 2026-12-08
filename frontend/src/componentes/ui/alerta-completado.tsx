// frontend/src/componentes/ui/alerta-completado.tsx
import { Check } from "lucide-react";
import { unirClases } from "@/lib/utilidades";

export interface PropiedadesAlertaCompletado {
  titulo?: string;
  mensaje: string;
  clase?: string;
}

export function AlertaCompletado({
  titulo = "¡Excelente Trabajo!",
  mensaje,
  clase,
}: PropiedadesAlertaCompletado) {
  return (
    <div
      className={unirClases(
        "mt-4 flex w-full animate-in zoom-in-95 flex-col items-center gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-5 py-4 text-center shadow-xs sm:flex-row sm:text-left dark:border-emerald-700/80 dark:bg-emerald-950/60",
        clase,
      )}
    >
      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-emerald-600 shadow-xs dark:bg-emerald-900 dark:text-emerald-300">
        <Check size={22} strokeWidth={2.75} aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <h4 className="text-lg font-extrabold text-emerald-950 dark:text-emerald-100">{titulo}</h4>
        <p className="mt-0.5 text-sm font-medium text-emerald-800 sm:text-base dark:text-emerald-200">
          {mensaje}
        </p>
      </div>
    </div>
  );
}
