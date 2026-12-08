import { useState, useEffect, useMemo } from "react";
import type { Actividad } from "../../shared/api/api";
import { playSound } from "../../lib/audio";
import { CompletadoCard } from "./CompletadoCard";
import { Check, RefreshCcw } from "lucide-react";

interface ParteVersiculo {
  tipo: "texto" | "hueco";
  valor?: string;
  respuesta?: string;
}

interface CompletarVersiculoProps {
  actividad: Actividad;
  onComplete: (actividadId: string, xp?: number) => void;
}

interface ConfiguracionCompletarVersiculo {
  frase?: string;
  versiculo_con_huecos?: string;
  texto_completo?: string;
  respuesta?: string;
  palabras_ocultas?: string[];
  opciones?: string[];
}

export function CompletarVersiculo({ actividad, onComplete }: CompletarVersiculoProps) {
  const [completed, setCompleted] = useState(false);

  const configuracion = (actividad.configuracion ?? {}) as Partial<ConfiguracionCompletarVersiculo>;

  const { partes, bancoPalabras } = useMemo(() => {
    let fraseBase =
      configuracion.versiculo_con_huecos?.trim() ||
      configuracion.frase?.trim() ||
      configuracion.texto_completo?.trim() ||
      "";
    if (!fraseBase) {
      return { partes: [] as ParteVersiculo[], bancoPalabras: [] as string[] };
    }

    const respuestaUnica =
      configuracion.respuesta?.trim() ||
      configuracion.palabras_ocultas?.[0]?.trim() ||
      actividad.opciones?.find((o) => o.correcta)?.texto?.trim() ||
      "";

    if (!/_{2,}/.test(fraseBase) && respuestaUnica && fraseBase.includes(respuestaUnica)) {
      fraseBase = fraseBase.replace(respuestaUnica, "____");
    }

    if (!/_{2,}/.test(fraseBase)) {
      return { partes: [] as ParteVersiculo[], bancoPalabras: [] as string[] };
    }

    const fragmentos = fraseBase.split(/_{2,}/);
    const partesCalculadas: ParteVersiculo[] = [];
    const respuestasEsperadas: string[] = [];

    fragmentos.forEach((fragmento, index) => {
      partesCalculadas.push({ tipo: "texto", valor: fragmento });
      if (index < fragmentos.length - 1) {
        const resp = configuracion.palabras_ocultas?.[index] || respuestaUnica;
        if (resp) respuestasEsperadas.push(resp);
        partesCalculadas.push({ tipo: "hueco", respuesta: resp });
      }
    });

    const desdeConfig = Array.isArray(configuracion.opciones)
      ? configuracion.opciones
      : Array.isArray(actividad.opciones) && actividad.opciones.length > 0
        ? actividad.opciones.map((o) => o.texto)
        : [];

    const conjunto = new Set<string>([...desdeConfig, ...respuestasEsperadas]);
    return {
      partes: partesCalculadas,
      bancoPalabras: Array.from(conjunto).filter(Boolean),
    };
  }, [configuracion, actividad.opciones]);

  const [opcionesDisponibles, setOpcionesDisponibles] = useState<string[]>([]);
  const [respuestasUsuario, setRespuestasUsuario] = useState<{ [index: number]: string }>({});
  const [errores, setErrores] = useState<number[]>([]);
  const [aciertos, setAciertos] = useState<number[]>([]);

  useEffect(() => {
    const mezcladas = [...bancoPalabras].sort(() => Math.random() - 0.5);
    setOpcionesDisponibles(mezcladas);
    setRespuestasUsuario({});
    setErrores([]);
    setAciertos([]);
    setCompleted(false);
  }, [bancoPalabras]);

  const handleSeleccionarOpcion = (palabra: string, opcionIndex: number) => {
    const primerHuecoVacioIndex = partes.findIndex(
      (parte, idx) => parte.tipo === "hueco" && !respuestasUsuario[idx],
    );

    if (primerHuecoVacioIndex !== -1) {
      void playSound("siguiente");
      setRespuestasUsuario((prev) => ({ ...prev, [primerHuecoVacioIndex]: palabra }));
      setOpcionesDisponibles((prev) => prev.filter((_, idx) => idx !== opcionIndex));
      setErrores((prev) => prev.filter((e) => e !== primerHuecoVacioIndex));
    }
  };

  const handleQuitarRespuesta = (index: number, palabra: string) => {
    void playSound("iniciar");
    setRespuestasUsuario((prev) => {
      const next = { ...prev };
      delete next[index];
      return next;
    });
    setOpcionesDisponibles((prev) => [...prev, palabra].sort(() => Math.random() - 0.5));
    setErrores((prev) => prev.filter((e) => e !== index));
    setAciertos((prev) => prev.filter((a) => a !== index));
  };

  const handleResetear = () => {
    void playSound("iniciar");
    setRespuestasUsuario({});
    setErrores([]);
    setAciertos([]);
    const mezcladas = [...bancoPalabras].sort(() => Math.random() - 0.5);
    setOpcionesDisponibles(mezcladas);
  };

  const handleComprobar = () => {
    const huecosTotales = partes.filter((p) => p.tipo === "hueco").length;
    if (huecosTotales === 0) return;

    let tieneError = false;
    const nuevosErrores: number[] = [];
    const nuevosAciertos: number[] = [];

    partes.forEach((parte, index) => {
      if (parte.tipo === "hueco") {
        if (
          respuestasUsuario[index]?.trim().toLowerCase() ===
          parte.respuesta?.trim().toLowerCase()
        ) {
          nuevosAciertos.push(index);
        } else {
          tieneError = true;
          nuevosErrores.push(index);
        }
      }
    });

    setErrores(nuevosErrores);
    setAciertos(nuevosAciertos);

    if (tieneError) {
      void playSound("error");
    } else {
      void playSound("acertado");
      setCompleted(true);
      setTimeout(() => {
        void playSound("insignia");
        onComplete(actividad.id, actividad.xp_recompensa || 0);
      }, 500);
    }
  };

  const cantidadHuecos = partes.filter((p) => p.tipo === "hueco").length;
  const todosLlenos =
    cantidadHuecos > 0 && Object.keys(respuestasUsuario).length === cantidadHuecos;

  if (cantidadHuecos === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center text-base font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
        Esta actividad aún no tiene un versículo configurado.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 items-center w-full max-w-4xl mx-auto py-4 animate-in fade-in zoom-in-95">
      {!completed ? (
        <div className="w-full bg-white rounded-[2rem] shadow-sm border border-slate-100 overflow-hidden flex flex-col relative dark:bg-slate-800 dark:border-slate-700">
          <div className="p-5 md:p-10 z-10 flex flex-col gap-8 md:gap-10">
            <div className="bg-slate-50 p-4 md:p-8 rounded-2xl md:rounded-3xl border-2 border-slate-200 leading-[2.5rem] md:leading-[3.5rem] text-lg md:text-2xl text-slate-700 font-medium text-center shadow-inner dark:bg-slate-900/60 dark:border-slate-700 dark:text-slate-100">
              {partes.map((parte, index) => {
                if (parte.tipo === "texto") {
                  return <span key={index}>{parte.valor}</span>;
                }

                const palabraSeleccionada = respuestasUsuario[index];
                const esError = errores.includes(index);
                const esAcierto = aciertos.includes(index);

                if (palabraSeleccionada) {
                  let colorStyles = {
                    backgroundColor: "#7c3aed",
                    color: "#ffffff",
                    borderColor: "#5b21b6",
                  };
                  if (esError) {
                    colorStyles = {
                      backgroundColor: "#ffe4e6",
                      color: "#be123c",
                      borderColor: "#fb7185",
                    };
                  } else if (esAcierto) {
                    colorStyles = {
                      backgroundColor: "#10b981",
                      color: "#ffffff",
                      borderColor: "#047857",
                    };
                  }

                  return (
                    <button
                      key={index}
                      type="button"
                      onClick={() => !esAcierto && handleQuitarRespuesta(index, palabraSeleccionada)}
                      style={colorStyles}
                      className={`inline-flex items-center justify-center mx-1.5 px-4 min-h-[44px] align-middle font-bold text-base sm:text-lg rounded-xl shadow-sm border-b-4 
                        ${esAcierto ? "pointer-events-none" : "hover:scale-[1.03] active:scale-95 cursor-pointer transition-transform"}
                        ${esError ? "animate-shake" : ""}`}
                    >
                      {palabraSeleccionada}
                    </button>
                  );
                }

                return (
                  <span
                    key={index}
                    className="inline-block mx-1 md:mx-2 w-24 md:w-32 h-10 md:h-12 align-middle bg-slate-200 border-b-4 border-slate-300 rounded-lg md:rounded-xl"
                  />
                );
              })}
            </div>

            <div className="flex flex-col gap-4 items-center">
              <h4 className="text-slate-600 dark:text-slate-300 font-bold uppercase tracking-widest text-sm">
                Palabras Disponibles
              </h4>
              <div className="flex flex-wrap justify-center gap-3.5">
                {opcionesDisponibles.map((opcion, index) => (
                  <button
                    key={`${opcion}-${index}`}
                    type="button"
                    onClick={() => handleSeleccionarOpcion(opcion, index)}
                    className="min-h-[44px] px-4 py-2.5 border-2 border-slate-300 bg-slate-50 text-slate-900 rounded-xl font-bold text-base shadow-sm hover:border-violet-500 hover:text-violet-700 hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 transition-all cursor-pointer dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 dark:hover:border-violet-400 dark:hover:text-violet-300"
                  >
                    {opcion}
                  </button>
                ))}
                {opcionesDisponibles.length === 0 && (
                  <span className="text-slate-600 dark:text-slate-300 text-sm italic">No quedan más palabras.</span>
                )}
              </div>
            </div>

            <div className="mt-2 md:mt-4 flex flex-col sm:flex-row justify-center w-full gap-4 md:gap-6">
              {Object.keys(respuestasUsuario).length > 0 && (
                <button
                  type="button"
                  onClick={handleResetear}
                  className="min-h-[48px] px-6 py-3 rounded-full font-bold text-base flex items-center justify-center gap-2.5 border-2 border-slate-300 text-slate-700 bg-white hover:bg-slate-50 hover:text-slate-900 transition-all active:scale-95 shadow-sm dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <RefreshCcw size={20} strokeWidth={2.5} />
                  Resetear
                </button>
              )}

              <button
                type="button"
                onClick={handleComprobar}
                disabled={!todosLlenos}
                style={
                  todosLlenos
                    ? { backgroundColor: "#6d28d9", color: "#ffffff", borderColor: "#5b21b6" }
                    : {}
                }
                className={`min-h-[48px] px-8 py-3 rounded-full font-black text-base flex items-center justify-center gap-2.5 border-4 transition-all w-full sm:w-auto
                  ${
                    todosLlenos
                      ? "shadow-xl hover:scale-[1.02] active:scale-95 cursor-pointer"
                      : "bg-slate-200 text-slate-600 border-slate-300 cursor-not-allowed"
                  }`}
              >
                <Check size={20} strokeWidth={3.5} />
                Comprobar
              </button>
            </div>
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
