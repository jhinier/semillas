import { Check, CheckCircle2, Circle, Scissors, Paintbrush, ArrowRight } from "lucide-react";
import iconoCandado from "../../assets/images/icons/candado.webp";
import { useManualidad } from "./hooks/use-manualidad";

interface ManualidadActividadProps {
  actividad: {
    id: string;
    xp_recompensa?: number;
    retroalimentacion?: string;
    configuracion?: {
      materiales?: string[];
      pasos?: string[];
    };
  };
  onComplete: (actividadId: string, xpRecompensa: number) => void;
}

export function ManualidadActividad({ actividad, onComplete }: ManualidadActividadProps) {
  const {
    materialesCheck,
    currentStep,
    completed,
    todosMaterialesListos,
    toggleMaterial,
    nextStep,
  } = useManualidad({ actividad, onComplete });

  const materiales = actividad.configuracion?.materiales || [];
  const pasos = actividad.configuracion?.pasos || [];

  return (
    <div className="flex flex-col w-full max-w-2xl mx-auto py-2 animate-in fade-in zoom-in-95">

      {!completed ? (
        <div className="w-full flex flex-col gap-8">

          <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-200 shadow-sm relative overflow-hidden dark:bg-slate-800 dark:border-slate-700">
            <div className="absolute top-0 right-0 p-4 text-pink-100 opacity-50 dark:text-pink-900/30">
              <Scissors size={100} />
            </div>
            <h3 className="text-xl font-bold text-slate-700 dark:text-slate-100 flex items-center gap-2 mb-2 relative z-10">
              <Paintbrush className="text-pink-500" /> Materiales Necesarios
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-300 mb-5 relative z-10 font-medium">
              Toca cada material para marcarlo cuando ya lo tengas listo en tu mesa.
            </p>

            {materiales.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 relative z-10">
                {materiales.map((material: string, index: number) => {
                  const isChecked = materialesCheck.includes(index);

                  return (
                    <button
                      key={index}
                      type="button"
                      onClick={() => toggleMaterial(index)}
                      className={`flex min-h-[48px] items-center gap-3 p-4 rounded-2xl border-2 transition-all text-left text-base font-semibold ${
                        isChecked
                          ? "bg-green-100 border-green-600 text-green-950 shadow-sm dark:bg-emerald-950/70 dark:border-emerald-500 dark:text-emerald-100"
                          : "bg-slate-100 border-slate-300 text-slate-800 hover:bg-pink-50 hover:border-pink-400 dark:bg-slate-700/80 dark:border-slate-600 dark:text-slate-100 dark:hover:border-pink-400"
                      }`}
                    >
                      {isChecked ? (
                        <CheckCircle2 className="text-green-500 dark:text-emerald-400 shrink-0" size={24} />
                      ) : (
                        <Circle className="text-slate-300 dark:text-slate-500 shrink-0" size={24} />
                      )}
                      <span className={`font-medium ${isChecked ? "line-through opacity-80" : ""}`}>
                        {material}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-slate-500 dark:text-slate-300 relative z-10">No necesitas materiales especiales para esta actividad.</p>
            )}
          </div>

          <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-200 shadow-sm relative dark:bg-slate-800 dark:border-slate-700">

            {!todosMaterialesListos && (
              <div className="absolute inset-0 bg-white/85 dark:bg-slate-900/85 backdrop-blur-sm z-20 flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-slate-300 dark:border-slate-600">
                <img src={iconoCandado} alt="Bloqueado" className="w-16 h-16 mb-4 opacity-80 drop-shadow-sm" />
                <p className="text-slate-700 dark:text-slate-200 font-bold text-center px-6 text-lg">Prepara todos tus materiales primero para desbloquear las instrucciones.</p>
              </div>
            )}
            <div className="flex flex-col sm:flex-row justify-between items-center sm:items-start gap-4 mb-6">
              <h3 className="text-xl font-bold text-slate-700 dark:text-slate-100">Instrucciones</h3>
              <span className="bg-pink-100 text-pink-700 dark:bg-pink-950/60 dark:text-pink-200 px-3 py-1 rounded-full text-sm font-bold shadow-sm whitespace-nowrap">
                Paso {Math.min(currentStep + 1, Math.max(1, pasos.length))} de {Math.max(1, pasos.length)}
              </span>
            </div>

            {pasos.length > 0 ? (
              <div className="flex flex-col items-center gap-6">
                <div className="w-full bg-pink-50 border-2 border-pink-100 dark:bg-pink-950/35 dark:border-pink-800/60 p-8 rounded-2xl text-center min-h-[120px] flex items-center justify-center transition-all animate-in slide-in-from-right-4">
                  <p className="text-xl sm:text-2xl font-medium text-slate-800 dark:text-slate-100">
                    {pasos[Math.min(currentStep, pasos.length - 1)]}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={nextStep}
                  className="w-full sm:w-auto min-h-[48px] bg-pink-100 hover:bg-pink-200 text-pink-900 border-2 border-pink-400 dark:bg-pink-900/60 dark:hover:bg-pink-800/70 dark:text-pink-100 dark:border-pink-600 text-base font-bold px-8 py-3.5 rounded-2xl transition-transform hover:scale-[1.02] active:scale-95 flex items-center justify-center gap-2 shadow-sm"
                >
                  {currentStep >= pasos.length - 1 ? "¡Terminé mi manualidad!" : "Siguiente paso"}
                  {currentStep >= pasos.length - 1 ? <Check size={20} strokeWidth={3} /> : <ArrowRight size={20} strokeWidth={3} />}
                </button>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-4">
                <p className="text-slate-600 dark:text-slate-300 text-base">Sigue las instrucciones de tu profesor.</p>
                <button
                  type="button"
                  onClick={nextStep}
                  className="min-h-[48px] bg-pink-100 hover:bg-pink-200 text-pink-900 border-2 border-pink-400 text-base font-bold px-6 py-3 rounded-2xl flex items-center gap-2"
                >
                  ¡Terminé mi manualidad! <Check size={20} strokeWidth={3} />
                </button>
              </div>
            )}
          </div>

        </div>
      ) : (
        <div className="mt-4 flex w-full animate-in zoom-in-95 flex-col items-center gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-5 py-4 text-center shadow-xs sm:flex-row sm:text-left dark:border-emerald-700/80 dark:bg-emerald-950/60">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-emerald-600 shadow-xs dark:bg-emerald-900 dark:text-emerald-300">
            <Check size={22} strokeWidth={2.75} aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h4 className="text-lg font-extrabold text-emerald-950 dark:text-emerald-100">
              ¡Excelente Trabajo!
            </h4>
            <p className="mt-0.5 text-sm font-medium text-emerald-800 sm:text-base dark:text-emerald-200">
              {actividad.retroalimentacion || "Has completado tu manualidad con éxito."}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
