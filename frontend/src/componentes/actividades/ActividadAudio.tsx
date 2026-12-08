import { useState, useCallback, useMemo } from "react";
import type { Actividad } from "../../shared/api/api";
import { playSound } from "../../lib/audio";
import { Check, X } from "lucide-react";
import { CompletadoCard } from "./CompletadoCard";
import { ReproductorAudio } from "./ReproductorAudio";
import { LetraSincronizada } from "./LetraSincronizada";
import { useResolvedMediaUrl } from "@/features/media/use-resolved-media-url";

interface ActividadAudioProps {
  actividad: Actividad;
  onComplete: (actividadId: string, xp?: number) => void;
}

export function ActividadAudio({ actividad, onComplete }: ActividadAudioProps) {
  const [completed, setCompleted] = useState(false);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);

  const configuracion = (actividad.configuracion ?? {}) as Record<string, unknown>;
  const opciones = useMemo(() => {
    if (Array.isArray(configuracion.opciones) && configuracion.opciones.length > 0) {
      return configuracion.opciones
        .map((item, idx) => {
          if (typeof item === "string") {
            return { id: `op-audio-${idx}`, texto: item, correcta: false };
          }
          if (item && typeof item === "object") {
            const obj = item as {
              id?: string;
              texto?: string;
              correcta?: boolean;
              esCorrecta?: boolean;
            };
            return {
              id: obj.id,
              texto: String(obj.texto ?? ""),
              correcta: obj.correcta,
              esCorrecta: obj.esCorrecta,
            };
          }
          return null;
        })
        .filter((o): o is NonNullable<typeof o> => Boolean(o && o.texto.trim()));
    }
    if (Array.isArray(actividad.opciones) && actividad.opciones.length > 0) {
      return actividad.opciones.map((o) => ({
        id: o.id,
        texto: o.texto,
        correcta: Boolean(o.correcta),
      }));
    }
    return [];
  }, [configuracion.opciones, actividad.opciones]);

  const pregunta =
    typeof configuracion.pregunta === "string" && configuracion.pregunta.trim()
      ? configuracion.pregunta
      : actividad.consigna || "Selecciona la respuesta correcta";

  const respuestaCorrecta = useMemo(() => {
    const idxExplicita = opciones.findIndex((o) => Boolean(o.correcta ?? o.esCorrecta));
    if (idxExplicita >= 0) return idxExplicita;
    if (typeof configuracion.respuesta_correcta === "number") {
      return configuracion.respuesta_correcta;
    }
    return 0;
  }, [configuracion.respuesta_correcta, opciones]);

  const transcripcionConfigurada =
    typeof configuracion.transcripcion === "string" && configuracion.transcripcion.trim()
      ? configuracion.transcripcion.trim()
      : "";
  const letraConfigurada =
    typeof configuracion.letra === "string" && configuracion.letra.trim()
      ? configuracion.letra.trim()
      : "";

  const audioRecursoId =
    (typeof configuracion.audio_recurso_id === "string" && configuracion.audio_recurso_id) ||
    (typeof configuracion.recurso_audio_id === "string" && configuracion.recurso_audio_id) ||
    null;

  const rawAudioUrl =
    typeof configuracion.audio_url === "string" && configuracion.audio_url.trim().length > 0
      ? configuracion.audio_url.trim()
      : null;

  const resolvedAudio = useResolvedMediaUrl({
    resourceId: audioRecursoId,
    rawUrl: rawAudioUrl,
    useFallbackOnError: false,
  });

  const audioUrl = resolvedAudio.src || rawAudioUrl || "";
  const textoAcompanamiento = letraConfigurada || transcripcionConfigurada;
  const tituloAcompanamiento = transcripcionConfigurada && !letraConfigurada
    ? "Transcripción del audio"
    : "Letra de la canción";

  const completarActividad = useCallback(async () => {
    if (completed) return;
    setCompleted(true);
    await playSound("insignia");
    onComplete(actividad.id, actividad.xp_recompensa ?? 0);
  }, [completed, onComplete, actividad.id, actividad.xp_recompensa]);

  const handleSelectOption = useCallback(
    (index: number) => {
      if (completed || selectedOption !== null) return;
      setSelectedOption(index);
      const opcion = opciones[index];
      const correct =
        index === respuestaCorrecta || Boolean(opcion?.correcta ?? opcion?.esCorrecta);
      if (correct) {
        void playSound("acertado");
        setTimeout(() => {
          void completarActividad();
        }, 900);
      } else {
        void playSound("error");
      }
    },
    [completed, selectedOption, opciones, respuestaCorrecta, completarActividad],
  );

  const reintentar = useCallback(() => {
    setSelectedOption(null);
  }, []);

  const handleAudioEnded = useCallback(() => {
    if (opciones.length === 0 && !completed) {
      void completarActividad();
    }
  }, [opciones.length, completed, completarActividad]);

  if (!audioUrl && opciones.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-base font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
        Esta actividad aún no tiene un audio configurado.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8 w-full mx-auto py-4 animate-in fade-in zoom-in-95">
      {audioUrl && (
        <div className="w-full max-w-5xl flex flex-col md:flex-row md:items-stretch justify-center gap-6 mx-auto">
          <ReproductorAudio
            src={audioUrl}
            onEnded={handleAudioEnded}
            onTimeUpdate={setCurrentTime}
          />
          {textoAcompanamiento ? (
            <LetraSincronizada
              letra={textoAcompanamiento}
              currentTime={currentTime}
              titulo={tituloAcompanamiento}
            />
          ) : null}
        </div>
      )}

      {opciones.length > 0 && !completed && (
        <div className="w-full max-w-5xl mx-auto bg-white dark:bg-slate-800 p-5 md:p-8 rounded-[2rem] shadow-sm border border-slate-100 dark:border-slate-700 mt-2">
          <h3 className="text-xl md:text-2xl font-bold text-slate-700 dark:text-slate-100 text-center mb-6 tracking-tight">
            {pregunta}
          </h3>

          <div className="flex flex-col w-full gap-4">
            {opciones.map((opcion, index) => {
              const esSeleccionada = selectedOption === index;
              const esCorrecta = index === respuestaCorrecta;
              const respondida = selectedOption !== null;

              let clases =
                "border-slate-200 bg-slate-50 hover:border-amber-300 hover:bg-amber-50 dark:border-slate-700 dark:bg-slate-900/60 dark:hover:border-amber-400 dark:hover:bg-slate-700/60";
              let translateYClass = "hover:-translate-y-1 active:translate-y-0";

              if (respondida) {
                translateYClass = "translate-y-0";
                if (esCorrecta && esSeleccionada) {
                  clases = "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/75 dark:text-emerald-200";
                } else if (esSeleccionada && !esCorrecta) {
                  clases = "border-red-400 bg-red-50 text-red-700 dark:bg-rose-950/75 dark:text-rose-200";
                } else if (esCorrecta) {
                  clases = "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 opacity-60";
                } else {
                  clases = "border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60 opacity-50";
                }
              }

              if (!audioUrl && opciones.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-base font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
        Esta actividad aún no tiene un audio configurado.
      </div>
    );
  }

  return (
                <button
                  key={opcion.id ?? index}
                  type="button"
                  disabled={respondida || completed}
                  onClick={() => handleSelectOption(index)}
                  className={`flex w-full items-center gap-4 rounded-2xl border-2 p-4 text-left transition-all ${clases} ${translateYClass} ${
                    !respondida
                      ? "cursor-pointer shadow-sm hover:shadow-md"
                      : "cursor-default"
                  }`}
                >
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-bold text-lg ${
                      esSeleccionada
                        ? esCorrecta
                          ? "bg-emerald-500 text-white"
                          : "bg-red-500 text-white"
                        : "bg-white text-slate-500 border border-slate-200 dark:bg-slate-700 dark:text-slate-200 dark:border-slate-600"
                    }`}
                  >
                    {String.fromCharCode(65 + index)}
                  </span>
                  <span className="flex-1 font-medium text-base md:text-lg text-slate-700 dark:text-slate-100">
                    {opcion.texto}
                  </span>
                  {respondida && esSeleccionada && esCorrecta && (
                    <Check className="text-emerald-600" size={28} strokeWidth={3} />
                  )}
                  {respondida && esSeleccionada && !esCorrecta && (
                    <X className="text-red-500" size={28} strokeWidth={3} />
                  )}
                </button>
              );
            })}
          </div>

          {selectedOption !== null &&
            !(
              selectedOption === respuestaCorrecta ||
              Boolean(opciones[selectedOption]?.correcta ?? opciones[selectedOption]?.esCorrecta)
            ) && (
              <div className="w-full mt-8 flex justify-center animate-in slide-in-from-bottom-4">
                <button
                  type="button"
                  onClick={reintentar}
                  className="min-h-[48px] px-8 py-3 bg-slate-800 hover:bg-slate-900 text-white rounded-full font-bold text-base shadow-md active:scale-95 transition-all"
                >
                  Intentar otra vez
                </button>
              </div>
            )}
        </div>
      )}

      {opciones.length === 0 && !completed && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => void completarActividad()}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-emerald-700 px-8 py-3.5 text-base font-black text-white shadow-md hover:bg-emerald-800"
          >
            <Check size={20} />
            ¡Terminé de escuchar el audio!
          </button>
        </div>
      )}

      {completed && (
        <div className="w-full mt-4">
          <CompletadoCard
            retroalimentacion={actividad.retroalimentacion ?? undefined}
          />
        </div>
      )}
    </div>
  );
}
