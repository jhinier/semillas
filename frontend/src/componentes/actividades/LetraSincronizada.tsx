import { useMemo } from "react";
import { FileText } from "lucide-react";
import { parseLrc, type LineaLRC } from "../../lib/lrc-parser";

interface LetraSincronizadaProps {
  letra: string;
  currentTime: number;
  titulo?: string;
}

export function LetraSincronizada({
  letra,
  currentTime,
  titulo = "Letra de la canción",
}: LetraSincronizadaProps) {
  const lineas = useMemo(() => parseLrc(letra), [letra]);

  const obtenerLineaActiva = (tiempoActual: number, lineasLrc: LineaLRC[]): number => {
    let activa = -1;
    for (let i = 0; i < lineasLrc.length; i++) {
      if (lineasLrc[i]!.tiempo <= tiempoActual) {
        activa = i;
      } else {
        break;
      }
    }
    return activa;
  };

  const indiceActivo = obtenerLineaActiva(currentTime, lineas);
  const tieneTiempos = lineas.some((l) => l.tiempo > 0);

  return (
    <div className="flex-1 bg-white dark:bg-slate-800 rounded-3xl p-5 md:p-8 shadow-sm border border-slate-100 dark:border-slate-700 flex flex-col md:max-h-[420px]">
      <h3 className="text-lg md:text-xl font-bold text-slate-700 dark:text-slate-100 mb-4 flex items-center gap-3">
        <FileText className="w-6 h-6 text-amber-500" /> {titulo}
      </h3>
      <div className="overflow-y-auto pr-4 flex-1 scrollbar-thin scrollbar-thumb-amber-200 scrollbar-track-transparent space-y-3">
        {tieneTiempos ? (
          lineas.map((linea, index) => {
            const esActivo = index === indiceActivo;
            return (
              <p
                key={index}
                className={`text-lg md:text-xl font-medium transition-colors duration-300 ${
                  esActivo
                    ? "text-amber-600 dark:text-amber-400 font-bold scale-105 origin-left"
                    : index < indiceActivo
                    ? "text-slate-700 dark:text-slate-200"
                    : "text-slate-300 dark:text-slate-500"
                }`}
              >
                {linea.texto || " "}
              </p>
            );
          })
        ) : (
          <div className="text-slate-600 dark:text-slate-200 text-base md:text-lg leading-relaxed whitespace-pre-wrap font-medium">
            {letra}
          </div>
        )}
      </div>
    </div>
  );
}
