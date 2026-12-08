import { peticion, RUTAS_API } from "../../shared/api/api";
import type { EventoProgreso } from "../../shared/api/api";
import { obtenerMiProgreso as obtenerMiProgresoConFallbackOffline } from "../perfil/profile.api";

export type ProgresoResumen = {
  progresos_tema: Array<{
    tema_id: string;
    estado: "en_progreso" | "completado";
    porcentaje: number;
    iniciado_en: string | null;
    completado_en: string | null;
    ultimo_paso_id: string | null;
  }>;
  progresos_actividad: Array<{
    actividad_id: string;
    intentos: number;
    mejor_puntaje: number;
    completado: boolean;
  }>;
};

/**
 * Registra y procesa eventos de progreso del usuario de manera segura e idempotente.
 *
 * HTTP Verb: POST
 * Endpoint: /progreso/eventos
 * Auth: Requerido
 */
export type LogroGanadoEvento = {
  id: string;
  nombre: string;
  codigo: string;
  descripcion: string | null;
  bono_xp: number;
  url_icono: string | null;
};

export type ResultadoEnvioProgreso = {
  procesados: number;
  error?: string;
  duplicado: boolean;
  ya_completada: boolean;
  xp_otorgada: number;
  logros_ganados: LogroGanadoEvento[];
};

export async function enviarEventosProgreso(
  eventos: EventoProgreso[],
): Promise<ResultadoEnvioProgreso> {
  let procesados = 0;
  let ultimoError: string | undefined;
  let yaCompletada = false;
  let xpOtorgada = 0;
  const logrosGanados: LogroGanadoEvento[] = [];

  for (const ev of eventos) {
    try {
      const resp = await registrarEventoProgreso({
        evento_id_cliente: ev.evento_id_cliente,
        tipo_evento: ev.tipo_evento,
        tema_id: ev.tema_id,
        paso_id: ev.paso_id,
        actividad_id: ev.actividad_id,
        correcta: ev.correcta,
        puntaje: ev.puntaje,
        xp_otorgada: ev.xp_otorgada,
        datos: ev.datos,
        ocurrido_en_cliente: ev.ocurrido_en_cliente,
        dispositivo_id: ev.dispositivo_id,
      });

      if (resp.ya_completada) {
        yaCompletada = true;
      }

      if (!resp.duplicado) {
        procesados++;
        const xpEvento =
          typeof resp.xp_otorgada === "number"
            ? resp.xp_otorgada
            : typeof (resp.evento as { xp_otorgada?: unknown } | undefined)?.xp_otorgada ===
                "number"
              ? ((resp.evento as { xp_otorgada: number }).xp_otorgada ?? 0)
              : 0;
        xpOtorgada += xpEvento;
        if (resp.logros_ganados && resp.logros_ganados.length > 0) {
          logrosGanados.push(...resp.logros_ganados);
        }
      }
    } catch (err: any) {
      ultimoError = err.message;
    }
  }

  return {
    procesados,
    error: ultimoError,
    duplicado: eventos.length > 0 && procesados === 0 && !ultimoError,
    ya_completada: yaCompletada,
    xp_otorgada: xpOtorgada,
    logros_ganados: logrosGanados,
  };
}

export type RegistrarEventoProgresoBody = {
  evento_id_cliente: string;
  tipo_evento: string;
  tema_id?: string;
  paso_id?: string;
  actividad_id?: string;
  correcta?: boolean;
  puntaje?: number;
  xp_otorgada?: number;
  datos?: Record<string, unknown>;
  ocurrido_en_cliente?: string;
  dispositivo_id?: string;
};

export type RegistrarEventoProgresoRespuesta =
  | {
      duplicado: false;
      ya_completada?: boolean;
      xp_otorgada?: number;
      evento: unknown;
      logros_ganados?: LogroGanadoEvento[];
    }
  | {
      duplicado: true;
      ya_completada?: boolean;
      xp_otorgada?: number;
      mensaje: string;
    };

export function registrarEventoProgreso(datos: RegistrarEventoProgresoBody) {
  return peticion<RegistrarEventoProgresoRespuesta>("/progreso/eventos", {
    metodo: "POST",
    cuerpo: datos,
  });
}

/**
 * Obtiene el historial y resumen de progreso acumulado del usuario autenticado.
 * 
 * HTTP Verb: GET
 * Endpoint: /progreso/mi
 * Auth: Requerido
 */
export async function obtenerMiProgreso(): Promise<ProgresoResumen> {
  const respuesta = await obtenerMiProgresoConFallbackOffline();

  return normalizarProgresoResumen(respuesta);
}

export function normalizarProgresoResumen(respuesta: Awaited<ReturnType<typeof obtenerMiProgresoConFallbackOffline>>): ProgresoResumen {
  return {
    progresos_tema: respuesta.progresos_tema.map((progreso) => ({
      tema_id: progreso.tema_id,
      estado: progreso.estado === "completado" ? "completado" : "en_progreso",
      porcentaje: progreso.porcentaje,
      iniciado_en: progreso.iniciado_en,
      completado_en: progreso.completado_en,
      ultimo_paso_id: progreso.ultimo_paso_id,
    })),
    progresos_actividad: respuesta.progresos_actividad.map((progreso) => ({
      actividad_id: progreso.actividad_id,
      intentos: progreso.intentos,
      mejor_puntaje: progreso.mejor_puntaje,
      completado: progreso.completado,
    })),
  };
}
