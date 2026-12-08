import { Check, RotateCcw } from "lucide-react";
import dorsoCarta from "../../assets/images/Ilustraciones/flascards.webp";
import { AlertaCompletado } from "@/componentes/ui/alerta-completado";
import { useFlashcards } from "./hooks/use-flashcards";
import type { Actividad } from "@/shared/api/schemas/temas.schema";

interface FlashcardsProps {
  actividad: Actividad;
  onComplete: (actividadId: string, xpRecompensa: number) => void;
}

export function obtenerDistribucionFlashcards(cards: Array<{ texto: string }>): {
  gridClass: string;
  heightClass: string;
} {
  const total = cards.length;
  const maxLongitud = cards.reduce((max, c) => Math.max(max, c.texto.trim().length), 0);

  let gridClass = "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4";
  if (total <= 4) {
    gridClass = "grid-cols-2 max-w-2xl mx-auto";
  } else if (total === 6 || total === 9) {
    gridClass = "grid-cols-2 sm:grid-cols-3";
  } else if (total === 10) {
    gridClass = "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5";
  }

  let heightClass = "h-36 sm:h-44";
  if (maxLongitud > 95) {
    heightClass = "h-44 sm:h-52";
  } else if (maxLongitud > 50) {
    heightClass = "h-40 sm:h-48";
  }

  return { gridClass, heightClass };
}

export function obtenerClaseTextoFlashcard(texto: string): string {
  const longitud = texto.trim().length;
  if (longitud <= 28) {
    return "text-sm sm:text-base font-extrabold leading-snug";
  }
  if (longitud <= 60) {
    return "text-xs sm:text-[13.5px] font-bold leading-snug";
  }
  if (longitud <= 110) {
    return "text-[11.5px] sm:text-xs font-semibold leading-[1.35]";
  }
  return "text-[11px] sm:text-[11.5px] font-semibold leading-[1.3]";
}

export function Flashcards({ actividad, onComplete }: FlashcardsProps) {
  const {
    cards,
    completed,
    totalPares,
    paresEncontrados,
    handleCardClick,
    reiniciar,
  } = useFlashcards({ actividad, onComplete });

  const { gridClass, heightClass } = obtenerDistribucionFlashcards(cards);
  const hayAvance = cards.some((c) => c.isFlipped || c.isMatched);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 py-2 animate-in fade-in zoom-in-95">
      {cards.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-base font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
          Esta actividad aún no tiene tarjetas configuradas.
        </div>
      ) : !completed ? (
        <div className="w-full space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/80 px-4 py-3 text-sm font-bold text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/35 dark:text-amber-200">
            <span>
              Pares descubiertos: <strong>{paresEncontrados}</strong> de <strong>{totalPares}</strong>
            </span>
            {hayAvance ? (
              <button
                type="button"
                onClick={reiniciar}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-400 bg-white px-4 py-2 text-sm font-extrabold text-amber-900 transition hover:bg-amber-100 dark:border-amber-500/40 dark:bg-slate-800 dark:text-amber-200 dark:hover:bg-slate-700"
              >
                <RotateCcw size={16} /> Mezclar de nuevo
              </button>
            ) : (
              <span className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                Toca dos tarjetas para encontrar cada pareja
              </span>
            )}
          </div>

          <div className={`grid w-full gap-3.5 sm:gap-4 ${gridClass}`}>
            {cards.map((card, index) => {
              const matchedStyle = card.isMatched ? "opacity-85" : "";
              const claseTexto = obtenerClaseTextoFlashcard(card.texto);

              return (
                <button
                  key={card.uid}
                  type="button"
                  disabled={card.isMatched}
                  aria-pressed={card.isFlipped}
                  aria-label={
                    card.isFlipped || card.isMatched
                      ? `Tarjeta ${index + 1}: ${card.texto}`
                      : `Voltear tarjeta ${index + 1}`
                  }
                  className={`group relative w-full ${heightClass} cursor-pointer bg-transparent p-0 text-center transition-all duration-300 [perspective:1000px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 disabled:cursor-default ${matchedStyle}`}
                  onClick={() => handleCardClick(index)}
                >
                  <div
                    className={`relative h-full w-full rounded-2xl shadow-md transition-transform duration-500 [transform-style:preserve-3d] ${
                      card.isFlipped ? "[transform:rotateY(180deg)]" : ""
                    }`}
                  >
                    <div className="absolute inset-0 flex h-full w-full items-center justify-center overflow-hidden rounded-2xl border-[3px] border-white bg-amber-50 [backface-visibility:hidden] dark:border-slate-700 dark:bg-slate-800">
                      <img
                        src={dorsoCarta}
                        alt=""
                        aria-hidden="true"
                        className="h-full w-full object-cover opacity-95 transition-transform duration-500 group-hover:scale-105"
                      />
                    </div>

                    <div
                      className={`absolute inset-0 flex h-full w-full flex-col overflow-hidden rounded-2xl border-[3px] [backface-visibility:hidden] [transform:rotateY(180deg)] ${
                        card.isMatched
                          ? "border-emerald-500 bg-gradient-to-b from-emerald-50 to-green-100/80 dark:border-emerald-500 dark:from-emerald-950/90 dark:to-slate-900"
                          : "border-amber-400 bg-gradient-to-b from-amber-50 to-orange-50/80 dark:border-amber-500 dark:from-amber-950/85 dark:to-slate-900"
                      }`}
                    >
                      {card.isMatched ? (
                        <span
                          aria-hidden="true"
                          className="absolute right-2 top-2 z-10 inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white shadow-xs"
                        >
                          <Check size={12} strokeWidth={3} />
                        </span>
                      ) : null}

                      <div className="flex h-full w-full overflow-y-auto px-2.5 py-2.5 sm:px-3.5 sm:py-3">
                        <span
                          className={`my-auto block w-full break-words hyphens-auto ${claseTexto} ${
                            card.isMatched
                              ? "text-emerald-950 dark:text-emerald-100"
                              : "text-amber-950 dark:text-amber-100"
                          }`}
                        >
                          {card.texto}
                        </span>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <AlertaCompletado
          clase="mt-4"
          mensaje={actividad.retroalimentacion || "Has encontrado todos los pares con éxito."}
        />
      )}
    </div>
  );
}
