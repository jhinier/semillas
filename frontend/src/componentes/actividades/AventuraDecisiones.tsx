import { useState } from "react";
import type { Actividad } from "../../shared/api/api";
import { playSound } from "../../lib/audio";
import { ChevronRight, ShieldAlert, X } from "lucide-react";
import imagenDefault from "../../assets/images/Ilustraciones/Exploradores.webp";
import { CompletadoCard } from "./CompletadoCard";
import { obtenerIlustracionFallback, useResolvedMediaUrl } from "@/features/media/use-resolved-media-url";

interface AventuraDecisionesProps {
  actividad: Actividad;
  onComplete: (actividadId: string, xp?: number) => void;
}

interface OpcionDecision {
  texto: string;
  correcta: boolean;
}

interface EscenaDecision {
  texto: string;
  imagen_url?: string;
  imagen_recurso_id?: string | null;
  opciones?: OpcionDecision[];
}

interface ConfiguracionAventuraDecisiones {
  escenas?: EscenaDecision[];
}

export function AventuraDecisiones({ actividad, onComplete }: AventuraDecisionesProps) {
  const [completed, setCompleted] = useState(false);
  const [escenaActualIndex, setEscenaActualIndex] = useState(0);
  const [opcionErroneaIndex, setOpcionErroneaIndex] = useState<number | null>(null);
  const [transicionando, setTransicionando] = useState(false);
  const [imgFallbackMap, setImgFallbackMap] = useState<Record<number, string>>({});

  const configuracion = (actividad.configuracion ?? {}) as Partial<ConfiguracionAventuraDecisiones>;
  const escenas = Array.isArray(configuracion.escenas) ? configuracion.escenas : [];

  const safeIndex = Math.min(escenaActualIndex, Math.max(0, escenas.length - 1));
  const escenaActual = escenas[safeIndex];
  const rawNormalizedUrl = escenaActual?.imagen_url?.startsWith("/src/assets/")
    ? obtenerIlustracionFallback(escenaActual.imagen_url)
    : escenaActual?.imagen_url || null;
  const resolvedMedia = useResolvedMediaUrl({
    resourceId: escenaActual?.imagen_recurso_id ?? null,
    rawUrl: rawNormalizedUrl,
    fallbackHint: escenaActual?.texto || actividad.titulo,
    useFallbackOnError: Boolean(rawNormalizedUrl || escenaActual?.imagen_recurso_id),
  });
  const imgSrc = imgFallbackMap[safeIndex] || resolvedMedia.src || rawNormalizedUrl || imagenDefault;

  if (!escenaActual) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-base font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
        Esta actividad aún no tiene escenas configuradas.
      </div>
    );
  }

  const handleSeleccionarOpcion = (opcion: OpcionDecision, index: number) => {
    if (transicionando || completed) return;

    if (opcion.correcta) {
      void playSound("acertado");
      setOpcionErroneaIndex(null);
      setTransicionando(true);

      if (safeIndex + 1 < escenas.length) {
        setTimeout(() => {
          setEscenaActualIndex((prev) => Math.min(prev + 1, escenas.length - 1));
          setTransicionando(false);
        }, 750);
      } else {
        setTimeout(() => {
          setCompleted(true);
          setTransicionando(false);
          void playSound("insignia");
          onComplete(actividad.id, actividad.xp_recompensa || 0);
        }, 750);
      }
    } else {
      void playSound("error");
      setOpcionErroneaIndex(index);
    }
  };

  return (
    <div className="flex flex-col gap-6 items-center w-full max-w-4xl mx-auto py-4 animate-in fade-in zoom-in-95">
      {!completed ? (
        <div className="w-full bg-white rounded-[2rem] shadow-sm border border-slate-100 overflow-hidden flex flex-col dark:bg-slate-800 dark:border-slate-700">
          <div className="w-full bg-slate-50 border-b border-slate-100 p-4 flex justify-between items-center dark:bg-slate-900/60 dark:border-slate-700">
            <span className="text-slate-500 font-bold">
              Escena {escenaActualIndex + 1} de {escenas.length}
            </span>
            <div className="flex gap-1">
              {escenas.map((_, i) => (
                <div
                  key={i}
                  className={`h-2.5 w-8 rounded-full transition-all ${
                    i === escenaActualIndex
                      ? "bg-rose-500"
                      : i < escenaActualIndex
                        ? "bg-emerald-400"
                        : "bg-slate-200"
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="p-5 md:p-8 flex flex-col md:flex-row gap-6 md:gap-8 items-center">
            <div className="w-full max-w-[200px] md:max-w-none md:w-1/3 aspect-square bg-rose-50 rounded-2xl overflow-hidden shrink-0 border-4 border-white shadow-md relative mx-auto md:mx-0">
              <img
                src={imgSrc}
                alt="Escena"
                className="w-full h-full object-cover object-center"
                onError={() =>
                  setImgFallbackMap((prev) => ({
                    ...prev,
                    [escenaActualIndex]: imagenDefault,
                  }))
                }
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent" />
            </div>

            <div className="flex-1 flex flex-col gap-4 text-center md:text-left">
              <h3 className="text-xl md:text-2xl font-black text-slate-800 leading-snug dark:text-slate-100">
                {escenaActual.texto}
              </h3>
            </div>
          </div>

          <div className="bg-slate-50 p-5 md:p-8 border-t border-slate-100 dark:bg-slate-900/60 dark:border-slate-700">
            <h4 className="text-sm font-bold text-slate-600 dark:text-slate-300 uppercase tracking-widest mb-4 text-center">
              ¿Qué decides hacer?
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {escenaActual.opciones?.map((opcion: OpcionDecision, index: number) => {
                const esError = opcionErroneaIndex === index;

                return (
                  <button
                    key={index}
                    type="button"
                    disabled={transicionando}
                    onClick={() => handleSeleccionarOpcion(opcion, index)}
                    className={`relative flex min-h-[52px] items-center justify-between p-4 rounded-2xl border-2 text-left font-bold text-base transition-all ${
                      esError
                        ? "border-red-400 bg-red-50 text-red-800 animate-shake dark:border-rose-500 dark:bg-rose-950/75 dark:text-rose-200"
                        : "border-slate-300 bg-white text-slate-800 hover:border-rose-400 hover:bg-rose-50 hover:-translate-y-0.5 hover:shadow-md dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-rose-400 dark:hover:bg-rose-950/35"
                    }`}
                  >
                    <span className="flex-1 font-bold text-base text-slate-800 dark:text-slate-100 text-left">
                      {opcion.texto}
                    </span>
                    {esError ? (
                      <X className="w-6 h-6 text-red-600 shrink-0" />
                    ) : (
                      <ChevronRight className="w-6 h-6 text-slate-600 dark:text-slate-300 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            {opcionErroneaIndex !== null && (
              <div className="mt-6 flex items-center gap-3 text-red-600 bg-red-50 p-4 rounded-xl border border-red-100 animate-in slide-in-from-top-2 dark:bg-rose-950/75 dark:border-rose-800 dark:text-rose-200">
                <ShieldAlert className="w-6 h-6 shrink-0" />
                <p className="font-bold">
                  Esa no parece ser la mejor decisión... ¡Intenta la otra opción!
                </p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="w-full mt-4">
          <CompletadoCard retroalimentacion={actividad.retroalimentacion ?? undefined} />
        </div>
      )}
    </div>
  );
}
