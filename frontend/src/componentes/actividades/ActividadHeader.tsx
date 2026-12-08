import { Sparkles } from "lucide-react";

type ActividadHeaderProps = {
  titulo: string;
  descripcion: string;
  xp?: number;
};

export function ActividadHeader({ titulo, descripcion, xp }: ActividadHeaderProps) {
  return (
    <header className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="mb-1 inline-flex items-center gap-1 rounded-full bg-white/90 px-3 py-1 text-xs font-black uppercase tracking-[0.14em] text-[#1f7a46] dark:bg-slate-800 dark:text-emerald-300">
          <Sparkles className="size-3.5" aria-hidden="true" /> Actividad
        </p>
        <h2 className="text-xl sm:text-2xl font-black leading-tight text-[#123B2C] dark:text-slate-100">{titulo}</h2>
        <p className="mt-1 text-sm sm:text-base font-semibold leading-6 text-[#334155] dark:text-slate-300">{descripcion}</p>
      </div>

      {typeof xp === "number" && (
        <span className="shrink-0 rounded-2xl bg-[#F4B740] px-3.5 py-2 text-sm font-black text-[#123B2C] shadow-sm">
          +{xp} XP
        </span>
      )}
    </header>
  );
}
