import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

export type VarianteConfirmacion = "peligro" | "advertencia" | "primario";

export interface OpcionesConfirmacion {
  titulo?: string;
  mensaje: string;
  textoConfirmar?: string;
  textoCancelar?: string;
  variante?: VarianteConfirmacion;
}

export interface OpcionesTexto {
  titulo?: string;
  mensaje: string;
  etiqueta: string;
  tipo?: "text" | "password";
  textoConfirmar?: string;
  textoCancelar?: string;
  variante?: VarianteConfirmacion;
}

type SolicitudActiva =
  | ({ modo: "confirmacion"; resolver: (resultado: boolean) => void } & OpcionesConfirmacion)
  | ({ modo: "texto"; resolver: (resultado: string | null) => void } & OpcionesTexto);

type ListenerConfirmacion = (solicitud: SolicitudActiva | null) => void;

const listeners = new Set<ListenerConfirmacion>();
let solicitudActual: SolicitudActiva | null = null;

function notificar(solicitud: SolicitudActiva | null) {
  solicitudActual = solicitud;
  for (const listener of listeners) {
    listener(solicitud);
  }
}

function cancelarSolicitudActual() {
  if (!solicitudActual) return;
  const actual = solicitudActual;
  if (actual.modo === "confirmacion") {
    actual.resolver(false);
  } else {
    actual.resolver(null);
  }
}

/**
 * Abre un diálogo de confirmación integrado en la interfaz de Semillas
 * (reemplaza al diálogo nativo del navegador).
 */
export function solicitarConfirmacion(
  opciones: OpcionesConfirmacion | string,
): Promise<boolean> {
  const normalizadas: OpcionesConfirmacion =
    typeof opciones === "string" ? { mensaje: opciones } : opciones;

  if (typeof window === "undefined" || typeof document === "undefined" || listeners.size === 0) {
    return Promise.resolve(true);
  }

  return new Promise<boolean>((resolve) => {
    cancelarSolicitudActual();
    notificar({
      modo: "confirmacion",
      ...normalizadas,
      resolver: (respuesta) => {
        notificar(null);
        resolve(respuesta);
      },
    });
  });
}

/**
 * Abre un diálogo con entrada de texto integrado en la interfaz de Semillas
 * (reemplaza al diálogo de entrada nativo del navegador).
 */
export function solicitarTexto(opciones: OpcionesTexto): Promise<string | null> {
  if (typeof window === "undefined" || typeof document === "undefined" || listeners.size === 0) {
    return Promise.resolve(null);
  }

  return new Promise<string | null>((resolve) => {
    cancelarSolicitudActual();
    notificar({
      modo: "texto",
      ...opciones,
      resolver: (respuesta) => {
        notificar(null);
        resolve(respuesta);
      },
    });
  });
}

export function ProveedorConfirmacionGlobal() {
  const [solicitud, setSolicitud] = useState<SolicitudActiva | null>(solicitudActual);
  const [valorTexto, setValorTexto] = useState("");
  const cancelRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listeners.add(setSolicitud);
    return () => {
      listeners.delete(setSolicitud);
    };
  }, []);

  useEffect(() => {
    if (!solicitud) {
      setValorTexto("");
      return;
    }
    setValorTexto("");
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => {
      if (solicitud.modo === "texto") {
        inputRef.current?.focus();
      } else {
        cancelRef.current?.focus();
      }
    });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (solicitud.modo === "confirmacion") {
          solicitud.resolver(false);
        } else {
          solicitud.resolver(null);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
      prevFocus?.focus();
    };
  }, [solicitud]);

  if (!solicitud || typeof document === "undefined") {
    return null;
  }

  const cancelar = () => {
    if (solicitud.modo === "confirmacion") {
      solicitud.resolver(false);
    } else {
      solicitud.resolver(null);
    }
  };

  const confirmar = () => {
    if (solicitud.modo === "confirmacion") {
      solicitud.resolver(true);
    } else {
      solicitud.resolver(valorTexto);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    confirmar();
  };

  const variante: VarianteConfirmacion =
    solicitud.variante ?? (solicitud.modo === "texto" ? "primario" : "advertencia");
  const icono =
    variante === "peligro" ? (
      <AlertTriangle size={22} className="text-rose-600 dark:text-rose-300" aria-hidden="true" />
    ) : variante === "primario" ? (
      <CheckCircle2 size={22} className="text-violet-600 dark:text-violet-300" aria-hidden="true" />
    ) : (
      <Info size={22} className="text-amber-600 dark:text-amber-300" aria-hidden="true" />
    );

  const fondoIcono =
    variante === "peligro"
      ? "bg-rose-100 dark:bg-rose-950/70"
      : variante === "primario"
        ? "bg-violet-100 dark:bg-violet-950/70"
        : "bg-amber-100 dark:bg-amber-950/70";

  const claseConfirmar =
    variante === "peligro"
      ? "bg-rose-600 hover:bg-rose-700 text-white"
      : variante === "primario"
        ? "bg-violet-600 hover:bg-violet-700 text-white"
        : "bg-slate-900 hover:bg-slate-800 text-white dark:bg-violet-600 dark:hover:bg-violet-500";

  return createPortal(
    <div
      className="fixed inset-0 z-[1400] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs animate-in fade-in duration-150"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          cancelar();
        }
      }}
    >
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="global-confirm-title"
        aria-describedby="global-confirm-desc"
        className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        <form onSubmit={handleSubmit}>
          <div className="flex items-start gap-3.5 p-5">
            <span
              className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${fondoIcono}`}
            >
              {icono}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <h2
                  id="global-confirm-title"
                  className="text-base font-extrabold text-slate-900 dark:text-slate-100"
                >
                  {solicitud.titulo ?? "Confirmar acción"}
                </h2>
                <button
                  type="button"
                  onClick={cancelar}
                  aria-label="Cerrar confirmación"
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X size={16} />
                </button>
              </div>
              <p
                id="global-confirm-desc"
                className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300"
              >
                {solicitud.mensaje}
              </p>

              {solicitud.modo === "texto" ? (
                <label className="mt-3 block">
                  <span className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-200">
                    {solicitud.etiqueta}
                  </span>
                  <input
                    ref={inputRef}
                    type={solicitud.tipo ?? "text"}
                    value={valorTexto}
                    onChange={(event) => setValorTexto(event.target.value)}
                    autoFocus
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none transition focus:border-violet-500 focus:ring-4 focus:ring-violet-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-violet-950"
                  />
                </label>
              ) : null}
            </div>
          </div>

          <footer className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-700/80 dark:bg-slate-950/60">
            <button
              ref={cancelRef}
              type="button"
              onClick={cancelar}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {solicitud.textoCancelar ?? "Cancelar"}
            </button>
            <button
              type="submit"
              className={`inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-extrabold shadow-xs transition ${claseConfirmar}`}
            >
              {solicitud.textoConfirmar ?? "Confirmar"}
            </button>
          </footer>
        </form>
      </section>
    </div>,
    document.body,
  );
}
