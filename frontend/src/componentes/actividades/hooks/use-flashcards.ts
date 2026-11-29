import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { playSound } from "../../../lib/audio";
import type { Actividad } from "../../../shared/api/schemas/temas.schema";

export interface ParData {
  id?: number | string;
  texto?: string;
  izquierda?: string;
  derecha?: string;
  frente?: string;
  reverso?: string;
}

interface FlashcardConfiguracion {
  pares?: ParData[];
}

export interface FlashcardItem {
  uid: string;
  parId: number;
  texto: string;
  isFlipped: boolean;
  isMatched: boolean;
}

interface UseFlashcardsProps {
  actividad: Actividad;
  onComplete: (actividadId: string, xpRecompensa: number) => void;
}

const PARES_DEFAULT: Array<{ a: string; b: string }> = [
  { a: "Dios es Amor", b: "1 Juan 4:8" },
  { a: "Jesús el Hijo", b: "Juan 3:16" },
  { a: "Espíritu Santo", b: "Consolador y Guía" },
  { a: "El Padre", b: "Creador Fiel" },
];

export function construirMazoFlashcards(actividad: Actividad): FlashcardItem[] {
  const configuracion = (actividad.configuracion ?? {}) as FlashcardConfiguracion;
  const paresData: ParData[] = Array.isArray(configuracion.pares)
    ? configuracion.pares.filter((p) => Boolean(p))
    : [];
  const deck: FlashcardItem[] = [];

  if (paresData.length > 0) {
    const tieneDobleCara = paresData.some(
      (p) => Boolean((p.izquierda && p.derecha) || (p.frente && p.reverso)),
    );

    if (tieneDobleCara) {
      paresData.forEach((par, index) => {
        const parId = index + 1;
        const textoA = (par.izquierda ?? par.frente ?? par.texto ?? `Carta ${parId}`).trim();
        const textoB = (par.derecha ?? par.reverso ?? par.texto ?? textoA).trim();
        deck.push({ uid: `${parId}_1`, parId, texto: textoA, isFlipped: false, isMatched: false });
        deck.push({ uid: `${parId}_2`, parId, texto: textoB, isFlipped: false, isMatched: false });
      });
    } else {
      const gruposPorId = new Map<string, ParData[]>();
      paresData.forEach((par, index) => {
        const claveId =
          par.id !== undefined && String(par.id).trim().length > 0
            ? String(par.id).trim()
            : `__unico_${index}`;
        const lista = gruposPorId.get(claveId) ?? [];
        lista.push(par);
        gruposPorId.set(claveId, lista);
      });

      let siguienteParId = 1;
      for (const itemsGrupo of gruposPorId.values()) {
        if (itemsGrupo.length >= 2) {
          for (let i = 0; i < itemsGrupo.length; i += 2) {
            const primero = itemsGrupo[i]!;
            const segundo = itemsGrupo[i + 1];
            const parId = siguienteParId++;
            const textoA = (primero.texto ?? `Carta ${parId}`).trim() || `Carta ${parId}`;
            const textoB = segundo
              ? (segundo.texto ?? textoA).trim() || textoA
              : textoA;
            deck.push({ uid: `${parId}_1`, parId, texto: textoA, isFlipped: false, isMatched: false });
            deck.push({ uid: `${parId}_2`, parId, texto: textoB, isFlipped: false, isMatched: false });
          }
        } else {
          const item = itemsGrupo[0]!;
          const parId = siguienteParId++;
          const texto = (item.texto ?? `Carta ${parId}`).trim() || `Carta ${parId}`;
          deck.push({ uid: `${parId}_1`, parId, texto, isFlipped: false, isMatched: false });
          deck.push({ uid: `${parId}_2`, parId, texto, isFlipped: false, isMatched: false });
        }
      }
    }
  } else if (Array.isArray(actividad.opciones) && actividad.opciones.length > 0) {
    actividad.opciones.forEach((op, index) => {
      const parId = index + 1;
      const textoA = (op.texto || `Concepto ${parId}`).trim();
      const textoB = op.retroalimentacion?.trim() ? op.retroalimentacion.trim() : textoA;
      deck.push({ uid: `${parId}_1`, parId, texto: textoA, isFlipped: false, isMatched: false });
      deck.push({ uid: `${parId}_2`, parId, texto: textoB, isFlipped: false, isMatched: false });
    });
  } else {
    PARES_DEFAULT.forEach((par, index) => {
      const parId = index + 1;
      deck.push({ uid: `${parId}_1`, parId, texto: par.a, isFlipped: false, isMatched: false });
      deck.push({ uid: `${parId}_2`, parId, texto: par.b, isFlipped: false, isMatched: false });
    });
  }

  return deck;
}

function barajarMazo(deck: FlashcardItem[]): FlashcardItem[] {
  const copia = [...deck];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j]!, copia[i]!];
  }
  return copia;
}

export function useFlashcards({ actividad, onComplete }: UseFlashcardsProps) {
  const [cards, setCards] = useState<FlashcardItem[]>(() =>
    barajarMazo(construirMazoFlashcards(actividad)),
  );
  const [flippedIndices, setFlippedIndices] = useState<number[]>([]);
  const [completed, setCompleted] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const completedRef = useRef(false);
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  const limpiarTimers = useCallback(() => {
    for (const timer of timersRef.current) {
      clearTimeout(timer);
    }
    timersRef.current = [];
  }, []);

  const firmaContenido = useMemo(() => {
    const configuracion = (actividad.configuracion ?? {}) as FlashcardConfiguracion;
    return JSON.stringify({
      id: actividad.id,
      pares: configuracion.pares ?? null,
      opciones: (actividad.opciones ?? []).map((o) => ({
        t: o.texto,
        r: o.retroalimentacion ?? null,
      })),
    });
  }, [actividad.configuracion, actividad.id, actividad.opciones]);

  const firmaInicialRef = useRef(firmaContenido);

  const inicializarMazo = useCallback(() => {
    limpiarTimers();
    completedRef.current = false;
    setCompleted(false);
    setFlippedIndices([]);
    setIsLocked(false);
    const baseDeck = construirMazoFlashcards(actividad);
    setCards(barajarMazo(baseDeck));
  }, [actividad, limpiarTimers]);

  useEffect(() => {
    if (firmaInicialRef.current === firmaContenido) {
      return limpiarTimers;
    }
    firmaInicialRef.current = firmaContenido;
    inicializarMazo();
    return limpiarTimers;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firmaContenido]);

  function handleCardClick(index: number) {
    if (isLocked || !cards[index] || cards[index]!.isFlipped || cards[index]!.isMatched) return;

    void playSound("iniciar");

    const newCards = cards.map((c, idx) => (idx === index ? { ...c, isFlipped: true } : c));
    setCards(newCards);

    const newFlippedIndices = [...flippedIndices, index];
    setFlippedIndices(newFlippedIndices);

    if (newFlippedIndices.length === 2) {
      setIsLocked(true);

      const [firstIndex, secondIndex] = newFlippedIndices as [number, number];
      const firstCard = newCards[firstIndex]!;
      const secondCard = newCards[secondIndex]!;

      if (firstCard.parId === secondCard.parId) {
        const matchTimer = setTimeout(() => {
          void playSound("acertado");
          const updated = newCards.map((c, idx) =>
            idx === firstIndex || idx === secondIndex
              ? { ...c, isFlipped: true, isMatched: true }
              : c,
          );
          setCards(updated);
          setFlippedIndices([]);
          setIsLocked(false);

          if (updated.length > 0 && updated.every((card) => card.isMatched) && !completedRef.current) {
            completedRef.current = true;
            const completeTimer = setTimeout(async () => {
              setCompleted(true);
              await playSound("insignia");
              onComplete(actividad.id, actividad.xp_recompensa || 0);
            }, 450);
            timersRef.current.push(completeTimer);
          }
        }, 420);
        timersRef.current.push(matchTimer);
      } else {
        const resetTimer = setTimeout(() => {
          void playSound("error");
          setCards((prev) =>
            prev.map((c, idx) =>
              idx === firstIndex || idx === secondIndex ? { ...c, isFlipped: false } : c,
            ),
          );
          setFlippedIndices([]);
          setIsLocked(false);
        }, 1050);
        timersRef.current.push(resetTimer);
      }
    }
  }

  const totalPares = Math.max(1, Math.floor(cards.length / 2));
  const paresEncontrados = Math.floor(cards.filter((c) => c.isMatched).length / 2);

  return {
    cards,
    completed,
    totalPares,
    paresEncontrados,
    handleCardClick,
    reiniciar: inicializarMazo,
  };
}
