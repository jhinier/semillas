import { Check, RotateCcw, Sparkles, Trophy, X } from "lucide-react";
import { useEffect, useState } from "react";

import type { Actividad } from "@/shared/api/api";
import { QuizActividad } from "@/componentes/actividades/QuizActividad";
import { VerdaderoFalsoActividad } from "@/componentes/actividades/VerdaderoFalsoActividad";
import { RelacionarParesActividad } from "@/componentes/actividades/RelacionarParesActividad";
import { ManualidadActividad } from "@/componentes/actividades/ManualidadActividad";
import { Flashcards } from "@/componentes/actividades/Flashcards";
import { SopaLetrasActividad } from "@/componentes/actividades/SopaLetrasActividad";
import { Rompecabezas } from "@/componentes/actividades/Rompecabezas";
import { ActividadAudio } from "@/componentes/actividades/ActividadAudio";
import { AventuraDecisiones } from "@/componentes/actividades/AventuraDecisiones";
import { ArrastrarSoltar } from "@/componentes/actividades/ArrastrarSoltar";
import { CompletarVersiculo } from "@/componentes/actividades/CompletarVersiculo";
import { ActividadVideo } from "@/componentes/actividades/ActividadVideo";
import { ActividadCancion } from "@/componentes/actividades/ActividadCancion";
import { useResolvedMediaUrl, tema1Img } from "@/features/media/use-resolved-media-url";
import { normalizarConfiguracionActividadRaw } from "../utils/actividad-config";
import { OpcionMultipleServidor } from "./opcion-multiple-servidor";

export type ResultadoCompletarActividad = {
  xp_otorgada?: number;
  ya_completada?: boolean;
  duplicado?: boolean;
  offline?: boolean;
};

interface ActividadWrapperProps {
  actividad: Actividad;
  onComplete: (
    actividadId: string,
    xp?: number,
  ) => void | ResultadoCompletarActividad | Promise<void | ResultadoCompletarActividad>;
  mode?: "live" | "preview";
}

export function ActividadWrapper({ actividad, onComplete, mode = "live" }: ActividadWrapperProps) {
  const [estadoCompletado, setEstadoCompletado] = useState<{
    xpOtorgada: number;
    yaCompletada: boolean;
    offline: boolean;
  } | null>(null);

  useEffect(() => {
    setEstadoCompletado(null);
  }, [actividad.id]);

  const config = normalizarConfiguracionActividadRaw(actividad.configuracion);
  const actividadNormalizada: Actividad = { ...actividad, configuracion: config };
  const imagenRecursoId =
    (typeof config.imagen_recurso_id === "string" && config.imagen_recurso_id) ||
    (typeof config.recurso_id === "string" && config.recurso_id) ||
    null;
  const imagenRawUrl =
    (typeof config.imagen_url === "string" && config.imagen_url) ||
    (typeof config.imagen === "string" && config.imagen) ||
    null;
  const codigo = (actividad.tipo_actividad?.codigo ?? "").toLowerCase();
  const usaCuestionarioServidor =
    codigo === "cuestionario" && Boolean(actividad.opciones?.length) && mode !== "preview";

  const mostrarImagenCabecera =
    codigo !== "rompecabezas" && Boolean(imagenRecursoId || imagenRawUrl);

  const mediaCabecera = useResolvedMediaUrl({
    resourceId: mostrarImagenCabecera ? imagenRecursoId : null,
    rawUrl: mostrarImagenCabecera ? imagenRawUrl : null,
    fallbackHint: actividad.titulo,
    useFallbackOnError: true,
  });

  const handleCompleteWrapper = async (actividadId: string, xp?: number) => {
    const res = await onComplete(actividadId, xp);
    if (usaCuestionarioServidor) return res;
    if (res && typeof res === "object") {
      setEstadoCompletado({
        xpOtorgada: res.xp_otorgada ?? 0,
        yaCompletada: Boolean(res.ya_completada || res.duplicado),
        offline: Boolean(res.offline),
      });
    } else {
      const xpFallback = xp ?? actividad.xp_recompensa ?? 0;
      setEstadoCompletado({
        xpOtorgada: xpFallback,
        yaCompletada: false,
        offline: false,
      });
    }
    return res;
  };

  return (
    <article className={`crecer-activity-card ${mode === "preview" ? "crecer-activity-card--preview" : ""}`}>
      <header className="crecer-activity-card__header">
        <div className="crecer-activity-card__meta-row">
          <span className="crecer-activity-card__badge">
            {actividad.tipo_actividad?.nombre ?? "Actividad"}
          </span>
          {actividad.xp_recompensa > 0 ? (
            <span className="crecer-activity-card__xp-badge">
              <Trophy size={14} aria-hidden="true" />+{actividad.xp_recompensa} XP
            </span>
          ) : null}
        </div>
        <h2>{actividad.titulo}</h2>
        {actividad.consigna ? <p>{actividad.consigna}</p> : null}
        {mostrarImagenCabecera && mediaCabecera.src ? (
          <div className="mt-4 flex max-h-64 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900">
            <img
              src={mediaCabecera.src}
              alt={actividad.titulo}
              className="max-h-64 w-full object-cover"
              onError={() => void mediaCabecera.handleImageError()}
            />
          </div>
        ) : null}
      </header>

      <ContenidoActividad
        key={actividad.id}
        actividad={actividadNormalizada}
        onComplete={handleCompleteWrapper}
        mode={mode}
      />

      {estadoCompletado && !usaCuestionarioServidor ? (
        <div
          role="status"
          className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-sm font-bold ${
            estadoCompletado.offline
              ? "border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-700 dark:bg-violet-950/60 dark:text-violet-200"
              : estadoCompletado.xpOtorgada > 0
                ? "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
                : "border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <Trophy size={16} aria-hidden="true" />
            {estadoCompletado.offline
              ? "Actividad completada sin conexión · Los puntos se sumarán al sincronizar."
              : estadoCompletado.xpOtorgada > 0
                ? `¡Actividad completada! Ganaste +${estadoCompletado.xpOtorgada} XP`
                : "Repaso completado · Ya habías recibido los puntos de esta actividad."}
          </span>
        </div>
      ) : null}
    </article>
  );
}

function RompecabezasConMedia({
  actividad,
  onComplete,
}: {
  actividad: Actividad;
  onComplete: (actividadId: string, xp?: number) => void;
}) {
  const config = normalizarConfiguracionActividadRaw(actividad.configuracion);
  const resourceId =
    (typeof config.imagen_recurso_id === "string" && config.imagen_recurso_id) ||
    (typeof config.recurso_id === "string" && config.recurso_id) ||
    null;
  const rawUrl =
    (typeof config.imagen === "string" && config.imagen) ||
    (typeof config.imagen_url === "string" && config.imagen_url) ||
    null;

  const { src, isLoading, handleImageError } = useResolvedMediaUrl({
    resourceId,
    rawUrl,
    fallbackHint: actividad.titulo || "tema1",
    useFallbackOnError: true,
  });

  const ladoPorPiezas =
    typeof config.piezas === "number" && Number.isFinite(config.piezas) && config.piezas >= 4
      ? Math.max(2, Math.min(6, Math.round(Math.sqrt(config.piezas))))
      : 3;
  const filas =
    typeof config.filas === "number" && Number.isFinite(config.filas) && config.filas >= 2
      ? config.filas
      : ladoPorPiezas;
  const columnas =
    typeof config.columnas === "number" && Number.isFinite(config.columnas) && config.columnas >= 2
      ? config.columnas
      : ladoPorPiezas;
  const mostrarVistaReferencia = config.mostrar_vista_referencia !== false;

  if (isLoading && !src) {
    return (
      <div
        role="status"
        className="mx-auto flex aspect-square w-full max-w-md items-center justify-center rounded-[1.75rem] border-4 border-slate-200 bg-slate-100 text-sm font-semibold text-slate-500 animate-pulse dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
      >
        Cargando imagen del rompecabezas…
      </div>
    );
  }

  return (
    <>
      {src ? (
        <img
          src={src}
          alt=""
          aria-hidden="true"
          className="sr-only"
          onError={() => void handleImageError()}
        />
      ) : null}
      <Rompecabezas
        imagen={src || tema1Img}
        filas={filas}
        columnas={columnas}
        mostrarVistaReferencia={mostrarVistaReferencia}
        retroalimentacion={actividad.retroalimentacion ?? undefined}
        onComplete={() => onComplete(actividad.id, actividad.xp_recompensa || 0)}
      />
    </>
  );
}

function ContenidoActividad({ actividad, onComplete, mode = "live" }: ActividadWrapperProps) {
  const codigo = (actividad.tipo_actividad?.codigo ?? "").toLowerCase();
  const complete = (actividadId: string, xp?: number) => {
    void onComplete(actividadId, xp);
  };

  if (codigo === "cuestionario" && actividad.opciones && actividad.opciones.length > 0) {
    return mode === "preview"
      ? <OpcionMultiplePreview actividad={actividad} onComplete={() => complete(actividad.id, actividad.xp_recompensa || 0)} />
      : <OpcionMultipleServidor actividad={actividad} onComplete={onComplete} />;
  }

  switch (codigo) {
    case "actividad_audio":
    case "audio":
      return <ActividadAudio actividad={actividad} onComplete={complete} />;
    case "aventura_decisiones":
      return <AventuraDecisiones actividad={actividad as any} onComplete={complete} />;
    case "arrastrar_soltar":
    case "ordenar_secuencia":
      return <ArrastrarSoltar actividad={actividad as any} onComplete={complete} />;
    case "completar_versiculo":
      return <CompletarVersiculo actividad={actividad as any} onComplete={complete} />;
    case "video":
    case "actividad_video":
      return <ActividadVideo actividad={actividad as any} onComplete={complete} />;
    case "cancion":
    case "actividad_cancion":
      return <ActividadCancion actividad={actividad as any} onComplete={complete} />;
    case "cuestionario":
      return <QuizActividad actividad={actividad as any} onComplete={complete} />;
    case "verdadero_falso":
      return <VerdaderoFalsoActividad actividad={actividad as any} onComplete={complete} />;
    case "relacionar_pares":
    case "relacionar_conceptos":
      return <RelacionarParesActividad actividad={actividad as any} onComplete={complete} />;
    case "manualidad":
      return <ManualidadActividad actividad={actividad as any} onComplete={complete} />;
    case "tarjetas_memoria":
    case "flashcards":
    case "memoria":
      return <Flashcards actividad={actividad as any} onComplete={complete} />;
    case "sopa_letras":
      return <SopaLetrasActividad actividad={actividad as any} onComplete={complete} />;
    case "rompecabezas":
      return <RompecabezasConMedia actividad={actividad} onComplete={complete} />;
    default:
      return <ActividadGenericaInteractiva actividad={actividad} onComplete={complete} />;
  }
}

function ActividadGenericaInteractiva({
  actividad,
  onComplete,
}: {
  actividad: Actividad;
  onComplete: (actividadId: string, xp?: number) => void;
}) {
  const [completada, setCompletada] = useState(false);
  const [reflexion, setReflexion] = useState("");

  if (actividad.opciones && actividad.opciones.length > 0) {
    return <OpcionMultipleServidor actividad={actividad} onComplete={onComplete} />;
  }

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-800/90">
      <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
        {actividad.consigna || "Realiza esta actividad y confirma cuando la hayas completado."}
      </p>
      {!completada ? (
        <>
          <textarea
            value={reflexion}
            onChange={(e) => setReflexion(e.target.value)}
            rows={3}
            placeholder="Escribe aquí tu respuesta o reflexión sobre esta actividad (opcional)..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 focus:border-violet-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-violet-500 dark:focus:bg-slate-900"
          />
          <button
            type="button"
            onClick={() => {
              setCompletada(true);
              onComplete(actividad.id, actividad.xp_recompensa || 10);
            }}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 self-start rounded-xl bg-[#6D28D9] px-5 py-3 text-sm sm:text-base font-bold text-white shadow-sm hover:bg-[#5B21B6]"
          >
            <Sparkles size={16} />
            Marcar actividad como completada
          </button>
        </>
      ) : (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-4 text-sm font-bold text-emerald-700 dark:border dark:border-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-200">
          <Check size={18} />
          {actividad.retroalimentacion || "¡Actividad completada con éxito!"}
        </div>
      )}
    </div>
  );
}

function OpcionMultiplePreview({
  actividad,
  onComplete,
}: {
  actividad: Actividad;
  onComplete?: () => void;
}) {
  const [seleccionada, setSeleccionada] = useState<string | null>(null);
  const correcta = actividad.opciones.find((opcion) => opcion.correcta)?.id ?? null;

  return (
    <div className="activity-preview-options">
      <div className="activity-preview-options__list">
        {actividad.opciones.map((opcion) => {
          const respondida = seleccionada !== null;
          const isSelected = seleccionada === opcion.id;
          const isCorrect = opcion.id === correcta;
          return (
            <button
              key={opcion.id}
              type="button"
              disabled={respondida}
              onClick={() => {
                setSeleccionada(opcion.id);
                if (opcion.id === correcta || !correcta) {
                  onComplete?.();
                }
              }}
              className={`activity-preview-option ${respondida && isCorrect ? "activity-preview-option--correct" : ""} ${respondida && isSelected && !isCorrect ? "activity-preview-option--wrong" : ""}`}
            >
              <span>{opcion.etiqueta || "•"}</span>
              <strong>{opcion.texto}</strong>
              {respondida && isCorrect ? <Check size={19} /> : null}
              {respondida && isSelected && !isCorrect ? <X size={19} /> : null}
            </button>
          );
        })}
      </div>
      {seleccionada ? (
        <button type="button" className="activity-preview-options__retry" onClick={() => setSeleccionada(null)}>
          <RotateCcw size={15} /> Reiniciar simulación
        </button>
      ) : null}
    </div>
  );
}
