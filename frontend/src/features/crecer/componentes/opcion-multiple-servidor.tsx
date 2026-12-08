import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, RotateCcw, Trophy, X } from "lucide-react";
import { useState } from "react";
import type { Actividad } from "../../../shared/api/api";
import { randomUUID } from "../../../shared/utils/uuid";
import { responderActividad } from "../../activities/activities.api";
import { playSound } from "../../../lib/audio";
import { Boton } from "../../../componentes/ui/boton";
import type { ResultadoCompletarActividad } from "./actividad-wrapper";

type ResultadoRespuesta = Awaited<ReturnType<typeof responderActividad>>;

/** Normaliza la retroalimentación para evitar prefijos duplicados junto al título del resultado. */
export function obtenerTextoRetroalimentacion(
  retroalimentacion: string | null | undefined,
  correcta: boolean,
  xpOtorgada?: number,
): string {
  const limpio = (retroalimentacion ?? "")
    .replace(
      /^\s*(?:¡\s*)?(?:respuesta\s+(?:correcta|incorrecta)|correcto|incorrecto)(?:\s*[!.:,-]+)?\s*/i,
      "",
    )
    .trim();

  if (limpio) {
    return limpio;
  }

  return correcta
    ? `Ganaste ${xpOtorgada ?? 10} XP.`
    : "Revisa la respuesta correcta e inténtalo nuevamente.";
}

type Props = {
  actividad: Actividad;
  onComplete?: (
    actividadId: string,
    xp?: number,
  ) => void | ResultadoCompletarActividad | Promise<void | ResultadoCompletarActividad>;
};

export function OpcionMultipleServidor({ actividad, onComplete }: Props) {
  const queryClient = useQueryClient();
  const [seleccionada, setSeleccionada] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResultadoRespuesta | null>(null);

  const evaluarLocalmente = (opcionId: string): ResultadoRespuesta | null => {
    const tieneInfoCorrecta = actividad.opciones.some((o) => typeof o.correcta === "boolean");
    if (!tieneInfoCorrecta) return null;

    const opcionElegida = actividad.opciones.find((o) => o.id === opcionId);
    const opcionCorrecta = actividad.opciones.find((o) => o.correcta) ?? actividad.opciones[0];
    const esCorrecta = Boolean(opcionElegida?.correcta);
    const xp = esCorrecta ? (actividad.xp_recompensa ?? 10) : 0;

    return {
      Intento: {
        id: randomUUID(),
        actividad_id: actividad.id,
        usuario_id: "local",
        opcion_id: opcionId,
        es_correcta: esCorrecta,
        xp_otorgada: xp,
        respondido_en: new Date().toISOString(),
      },
      resultado: {
        correcta: esCorrecta,
        xp_otorgada: xp,
        opcion_correcta_id: opcionCorrecta?.id ?? opcionId,
        retroalimentacion:
          opcionElegida?.retroalimentacion ??
          actividad.retroalimentacion ??
          (esCorrecta
            ? "¡Excelente respuesta!"
            : "Esa no es la respuesta correcta. ¡Inténtalo de nuevo!"),
      },
    } as unknown as ResultadoRespuesta;
  };

  const respuestaMutation = useMutation({
    mutationFn: async (opcionId: string) => {
      try {
        return await responderActividad(actividad.id, {
          evento_id_cliente: randomUUID(),
          opcion_id_seleccionada: opcionId,
          ocurrido_en_cliente: new Date().toISOString(),
          dispositivo_id: "web",
        });
      } catch (err) {
        const fallbackLocal = evaluarLocalmente(opcionId);
        if (fallbackLocal) return fallbackLocal;
        throw err;
      }
    },
    onSuccess(data) {
      setResultado(data);
      playSound(data.resultado.correcta ? "acertado" : "error");

      if (data.resultado.correcta && onComplete) {
        onComplete(actividad.id, data.resultado.xp_otorgada);
      }

      void queryClient.invalidateQueries({ queryKey: ["gamification", "me"] });
      void queryClient.invalidateQueries({ queryKey: ["progress"] });
      void queryClient.invalidateQueries({ queryKey: ["temas"] });
    },
  });

  const responder = (opcionId: string) => {
    if (respuestaMutation.isPending || resultado) return;
    setSeleccionada(opcionId);
    respuestaMutation.mutate(opcionId);
  };

  const reintentar = () => {
    setSeleccionada(null);
    setResultado(null);
    respuestaMutation.reset();
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
      {actividad.opciones.map((opcion) => {
        const esSeleccionada = seleccionada === opcion.id;
        const esCorrecta =
          resultado?.resultado.opcion_correcta_id === opcion.id ||
          ( Boolean(resultado) && Boolean(opcion.correcta) );
        const respondida = Boolean(resultado);

        let clases = "border-slate-200 bg-white hover:border-violet-300 hover:bg-violet-50/40 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-violet-500 dark:hover:bg-slate-700/60";
        if (respondida && esCorrecta) clases = "border-green-500 bg-green-50 dark:border-green-500 dark:bg-green-950/70";
        else if (respondida && esSeleccionada) clases = "border-red-400 bg-red-50 dark:border-red-500 dark:bg-red-950/70";
        else if (respondida) clases = "border-slate-200 bg-slate-50 opacity-60 dark:border-slate-800 dark:bg-slate-900/60";

        return (
          <button
            key={opcion.id}
            type="button"
            disabled={respuestaMutation.isPending || respondida}
            onClick={() => responder(opcion.id)}
            className={`flex min-h-[48px] w-full items-center gap-3 rounded-xl border-2 p-4 text-left text-base transition-all disabled:cursor-default ${clases}`}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-sm font-black text-violet-700 shadow-sm dark:bg-slate-700 dark:text-violet-300">
              {opcion.etiqueta ?? opcion.orden}
            </span>
            <span className="flex-1 font-semibold text-slate-700 dark:text-slate-100">{opcion.texto}</span>
            {respuestaMutation.isPending && esSeleccionada ? <Loader2 className="animate-spin text-violet-600" size={20} /> : null}
            {respondida && esCorrecta ? <Check className="text-green-600" size={22} /> : null}
            {respondida && esSeleccionada && !esCorrecta ? <X className="text-red-500" size={22} /> : null}
          </button>
        );
      })}

      {respuestaMutation.isError ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
          <span>
            {respuestaMutation.error instanceof Error
              ? respuestaMutation.error.message
              : "No se pudo verificar la respuesta."}
          </span>
          <Boton variante="contorno" tamano="mediano" onClick={reintentar}>
            <RotateCcw size={15} /> Reintentar
          </Boton>
        </div>
      ) : null}

      {resultado ? (
        <div
          className={`mt-2 rounded-2xl border p-4 ${
            resultado.resultado.correcta
              ? "border-green-300 bg-green-50/90 text-green-900 dark:border-green-800 dark:bg-green-950/60 dark:text-green-100"
              : "border-red-300 bg-red-50/90 text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-100"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p
              className={`text-base font-black ${
                resultado.resultado.correcta
                  ? "text-green-900 dark:text-green-100"
                  : "text-red-900 dark:text-red-100"
              }`}
            >
              {resultado.resultado.correcta ? "¡Correcto!" : "Respuesta incorrecta"}
            </p>
            {resultado.resultado.correcta ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-900 dark:bg-amber-950/80 dark:text-amber-200">
                <Trophy size={14} aria-hidden="true" />
                {"offline" in resultado && resultado.offline
                  ? "Guardado sin conexión · XP pendiente de sincronizar"
                  : resultado.resultado.xp_otorgada > 0
                    ? `+${resultado.resultado.xp_otorgada} XP ganados`
                    : "Repaso completado · XP ya otorgado"}
              </span>
            ) : null}
          </div>
          <p className="mt-1.5 text-sm sm:text-base font-medium text-slate-700 dark:text-slate-200">
            {obtenerTextoRetroalimentacion(
              resultado.resultado.retroalimentacion,
              resultado.resultado.correcta,
              resultado.resultado.xp_otorgada,
            )}
          </p>
          {!resultado.resultado.correcta ? (
            <Boton variante="contorno" tamano="mediano" onClick={reintentar} className="mt-3">
              <RotateCcw size={15} />
              Intentar otra vez
            </Boton>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
