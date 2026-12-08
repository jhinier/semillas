import { useState, useEffect, useCallback } from "react";
import { playSound } from "../../lib/audio";
import { SopaLetrasInstrucciones } from "./SopaLetrasInstrucciones";
import { SopaLetrasListaPalabras } from "./SopaLetrasListaPalabras";
import { SopaLetrasGrid } from "./SopaLetrasGrid";
import { SopaLetrasCompletado } from "./SopaLetrasCompletado";
import {
  generarSopaDeLetras,
  construirPalabraDesdeCelda,
  normalizarPalabraSopa,
} from "./SopaLetrasLogica";

interface SopaLetrasConfig {
  filas?: number;
  columnas?: number;
  palabras?: string[];
}

interface Actividad {
  id: string;
  configuracion?: SopaLetrasConfig;
  xp_recompensa?: number;
  retroalimentacion?: string | null;
}

interface SopaLetrasProps {
  actividad: Actividad;
  onComplete: (actividadId: string, xpRecompensa: number) => void;
}

interface CellCoord {
  r: number;
  c: number;
}

export function SopaLetrasActividad({ actividad, onComplete }: SopaLetrasProps) {
  const [grid, setGrid] = useState<string[][]>([]);
  const [palabras, setPalabras] = useState<string[]>([]);
  const [foundWords, setFoundWords] = useState<string[]>([]);
  const [foundCells, setFoundCells] = useState<Set<string>>(new Set());
  const [selectionStart, setSelectionStart] = useState<CellCoord | null>(null);
  const [completed, setCompleted] = useState(false);
  const [errorFlash, setErrorFlash] = useState<Set<string>>(new Set());

  const palabrasNormalizadas = (actividad.configuracion?.palabras || [])
    .map(normalizarPalabraSopa)
    .filter((w: string) => w.length >= 2);
  const palabrasKey = palabrasNormalizadas.join("|");
  const maxPalabra = Math.max(0, ...palabrasNormalizadas.map((w) => w.length));
  const numFilas = Math.min(18, Math.max(actividad.configuracion?.filas || 10, maxPalabra, 6));
  const numColumnas = Math.min(18, Math.max(actividad.configuracion?.columnas || 10, maxPalabra, 6));

  const generarSopa = useCallback(() => {
    const { grid: newGrid, palabrasColocadas } = generarSopaDeLetras(
      palabrasNormalizadas,
      numFilas,
      numColumnas,
    );
    setPalabras(palabrasColocadas);
    setGrid(newGrid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actividad.id, palabrasKey, numFilas, numColumnas]);

  useEffect(() => {
    generarSopa();
    setFoundWords([]);
    setFoundCells(new Set());
    setSelectionStart(null);
    setCompleted(false);
  }, [generarSopa]);

  const handleCellClick = (r: number, c: number) => {
    if (completed) return;

    if (!selectionStart) {
      playSound('iniciar');
      setSelectionStart({ r, c });
      setErrorFlash(new Set());
    } else {
      const startR = selectionStart.r;
      const startC = selectionStart.c;
      
      const diffR = r - startR;
      const diffC = c - startC;
      
      const stepR = diffR === 0 ? 0 : diffR / Math.abs(diffR);
      const stepC = diffC === 0 ? 0 : diffC / Math.abs(diffC);
      
      if (Math.abs(diffR) === Math.abs(diffC) || diffR === 0 || diffC === 0) {
        const length = Math.max(Math.abs(diffR), Math.abs(diffC)) + 1;
        const { palabra: currentWord, celdas: selectedCells } = construirPalabraDesdeCelda(
          grid, startR, startC, stepR, stepC, length
        );
        
        const reverseWord = currentWord.split('').reverse().join('');
        const matchedWord = palabras.find(w => (w === currentWord || w === reverseWord) && !foundWords.includes(w));
        
        if (matchedWord) {
          playSound('acertado');
          setFoundWords(prev => [...prev, matchedWord]);
          setFoundCells(prev => new Set([...Array.from(prev), ...Array.from(selectedCells)]));
          
          if (foundWords.length + 1 === palabras.length) {
            setTimeout(() => {
              setCompleted(true);
              playSound('insignia');
              onComplete(actividad.id, actividad.xp_recompensa || 0);
            }, 800);
          }
        } else {
          playSound('error');
          setErrorFlash(selectedCells);
          setTimeout(() => setErrorFlash(new Set()), 1000);
        }
      } else {
        playSound('error');
      }
      
      setSelectionStart(null);
    }
  };

  if (palabrasNormalizadas.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-base font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
        Esta actividad aún no tiene palabras configuradas.
      </div>
    );
  }

  return (
    <div className="w-full max-w-4xl mx-auto py-2 animate-in fade-in zoom-in-95">
      {!completed ? (
        <div className="flex flex-col md:flex-row gap-6 md:gap-8 items-stretch justify-center">
          <div className="w-full md:w-1/2 lg:w-2/5 flex flex-col justify-center gap-6">
            <SopaLetrasInstrucciones 
              instruction="Toca la primera letra y luego la última para formar la palabra oculta."
            />
            <SopaLetrasListaPalabras palabras={palabras} foundWords={foundWords} />
          </div>
          <div className="w-full md:w-1/2 lg:w-3/5 flex justify-center items-center">
            <SopaLetrasGrid
              grid={grid}
              numColumnas={numColumnas}
              foundCells={foundCells}
              selectionStart={selectionStart}
              errorFlash={errorFlash}
              onCellClick={handleCellClick}
            />
          </div>
        </div>
      ) : (
        <SopaLetrasCompletado retroalimentacion={actividad.retroalimentacion} />
      )}
    </div>
  );
}
