import { Check } from "lucide-react";

interface CompletadoCardProps {
  retroalimentacion?: string;
  mensajePorDefecto?: string;
}

export function CompletadoCard({
  retroalimentacion,
  mensajePorDefecto = "¡Has completado esta actividad con éxito!",
}: CompletadoCardProps) {
  return (
    <div className="mt-8 w-full animate-in zoom-in-95 rounded-3xl border-2 border-green-200 bg-green-50 p-8 text-center shadow-sm dark:border-emerald-700 dark:bg-emerald-950/70">
      <div className="mb-6 flex justify-center text-green-500 dark:text-emerald-400">
        <div className="rounded-full bg-white p-4 shadow-md dark:bg-emerald-900">
          <Check size={64} strokeWidth={3} />
        </div>
      </div>
      <h4 className="mb-4 text-2xl font-bold text-green-800 sm:text-3xl dark:text-emerald-200">
        ¡Excelente Trabajo!
      </h4>
      <p className="mx-auto max-w-lg text-lg font-medium text-green-700 sm:text-xl dark:text-emerald-300">
        {retroalimentacion || mensajePorDefecto}
      </p>
    </div>
  );
}
