import { Maximize2, RotateCcw, Sparkles } from "lucide-react";
import type { JSX } from "react";
import { AlertaCompletado } from "@/componentes/ui/alerta-completado";
import { ResolvedMediaImage } from "@/features/media/resolved-media-image";
import {
  calcularFondoPieza,
  type PiezaRompecabezas,
} from "./rompecabezas.utils";
import { ImagenAmpliadaModal } from "./ImagenAmpliadaModal";
import { VistaReferencia } from "./VistaReferencia";
import { PiezaRompecabezasBtn } from "./PiezaRompecabezasBtn";
import { useRompecabezas } from "./hooks/use-rompecabezas";

export type RompecabezasProps = {
  imagen: string;
  filas?: number;
  columnas?: number;
  retroalimentacion?: string;
  mostrarVistaReferencia?: boolean;
  onComplete?: () => void;
};

function ordenarPorPosicionActual(piezas: PiezaRompecabezas[]): PiezaRompecabezas[] {
  return [...piezas].sort((a, b) => a.posicionActual - b.posicionActual);
}

export function Rompecabezas({
  imagen,
  filas = 3,
  columnas = 3,
  retroalimentacion,
  mostrarVistaReferencia = true,
  onComplete,
}: RompecabezasProps): JSX.Element {
  const {
    dimensiones,
    piezas,
    piezaSeleccionadaId,
    imagenAmpliada,
    setImagenAmpliada,
    estaCompletado,
    totalPiezas,
    seleccionarPieza,
    iniciarArrastre,
    soltarSobrePieza,
    mezclarOtraVez,
  } = useRompecabezas({ imagen, filas, columnas, onComplete });

  return (
    <div className="w-full max-w-4xl mx-auto py-2 animate-in fade-in zoom-in-95">
      <ImagenAmpliadaModal
        imagen={imagen}
        estaAbierta={imagenAmpliada}
        onCerrar={() => setImagenAmpliada(false)}
      />

      {!estaCompletado ? (
        <div className="flex flex-col md:flex-row gap-6 md:gap-8 items-stretch justify-center w-full">
          <div className="w-full md:w-1/3 flex flex-col justify-center gap-6">
            {mostrarVistaReferencia && (
              <VistaReferencia
                imagen={imagen}
                onAmpliar={() => setImagenAmpliada(true)}
              />
            )}

            <div className="w-full text-center">
              <p id="rompecabezas-ayuda" className="text-sm font-medium text-slate-600 bg-white inline-block px-4 py-2 rounded-xl shadow-sm border border-slate-100 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200">
                Toca o arrastra dos piezas para intercambiarlas.
              </p>
            </div>
          </div>

          <div className="w-full md:w-2/3 max-w-md mx-auto">
            <div
              role="group"
              className="grid aspect-square w-full overflow-hidden rounded-[1.75rem] border-4 border-slate-200 bg-slate-100 shadow-inner dark:border-slate-700 dark:bg-slate-900"
              style={{ gridTemplateColumns: `repeat(${dimensiones.columnas}, 1fr)`, gridTemplateRows: `repeat(${dimensiones.filas}, 1fr)` }}
              aria-label={`Rompecabezas de ${dimensiones.filas} por ${dimensiones.columnas}`}
              aria-describedby="rompecabezas-ayuda"
            >
              {ordenarPorPosicionActual(piezas).map((pieza) => {
                const fondo = calcularFondoPieza(pieza.posicionCorrecta, dimensiones.filas, dimensiones.columnas);
                const seleccionada = piezaSeleccionadaId === pieza.id;

                return (
                  <PiezaRompecabezasBtn
                    key={pieza.id}
                    pieza={pieza}
                    imagen={imagen}
                    totalPiezas={totalPiezas}
                    seleccionada={seleccionada}
                    fondo={fondo}
                    onSeleccionar={seleccionarPieza}
                    onIniciarArrastre={iniciarArrastre}
                    onSoltar={soltarSobrePieza}
                    onArrastreFinalizado={() => {}}
                  />
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-2xl flex-col items-center">
          <div
            data-testid="rompecabezas-imagen-completada"
            className="w-full rounded-3xl border-2 border-emerald-200 bg-white p-4 shadow-sm sm:p-5 dark:border-emerald-700/80 dark:bg-slate-900/80"
          >
            <div className="mb-3 flex items-center justify-center">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wide text-emerald-800 dark:bg-emerald-950/90 dark:text-emerald-200">
                <Sparkles size={14} aria-hidden="true" />
                ¡Imagen armada!
              </span>
            </div>

            <button
              type="button"
              onClick={() => setImagenAmpliada(true)}
              aria-label="Ver imagen armada en grande"
              className="group relative block w-full cursor-zoom-in overflow-hidden rounded-2xl border border-emerald-100 bg-emerald-50/40 p-2 transition hover:border-emerald-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-400/50 dark:border-emerald-800/70 dark:bg-slate-950/60"
            >
              <ResolvedMediaImage
                rawUrl={imagen}
                fallbackHint="rompecabezas"
                useIlustracionFallback
                alt="Imagen armada del rompecabezas"
                className="mx-auto max-h-[22rem] w-full rounded-xl object-contain transition-transform duration-300 group-hover:scale-[1.01]"
              />
            </button>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setImagenAmpliada(true)}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200 dark:hover:bg-emerald-900/70"
              >
                <Maximize2 size={16} aria-hidden="true" />
                Ver en grande
              </button>
              <button
                type="button"
                onClick={mezclarOtraVez}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <RotateCcw size={16} aria-hidden="true" />
                Armar de nuevo
              </button>
            </div>
          </div>

          <AlertaCompletado
            clase="mt-4"
            mensaje={retroalimentacion || "Armaste la imagen correctamente."}
          />
        </div>
      )}
    </div>
  );
}
