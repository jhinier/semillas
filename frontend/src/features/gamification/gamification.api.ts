import { peticion } from "../../shared/api/api";
import { claveCacheScope } from "@/lib/offline/scoped-cache";
import { obtenerScopeOffline } from "@/lib/offline/user-scope";
import {
  REGLAS_NIVEL_DEFAULT,
  crearGamificacionOffline,
} from "./gamification.utils";
export { crearGamificacionOffline } from "./gamification.utils";

export type LogroGamificacion = {
  id: string;
  codigo: string;
  nombre: string;
  descripcion: string | null;
  url_icono: string | null;
  bono_xp: number;
  codigo_criterio: string;
  valor_criterio: number | null;
  activo: boolean;
  creado_en: string;
};

export type LogroUsuarioGamificacion = {
  usuario_id: string;
  logro_id: string;
  ganado_en: string;
  /** null = desbloqueado pero pendiente de reclamar; string = ya reclamado */
  reclamado_en: string | null;
  logro: LogroGamificacion | null;
};

export type ReglaNivelGamificacion = {
  numero_nivel: number;
  nombre: string;
  xp_minima: number;
};

import type { HistorialXpItem } from "../perfil/profile.api";
export type { HistorialXpItem } from "../perfil/profile.api";

export type GamificacionPropia = {
  nivel: {
    usuario_id: string | null;
    xp_total: number;
    numero_nivel: number;
    nombre_nivel: string;
  } | null;
  logros: LogroUsuarioGamificacion[];
  catalogo_logros?: LogroGamificacion[];
  reglas_nivel?: ReglaNivelGamificacion[];
  racha?: { actual: number; mejor: number };
  /** Cantidad de logros desbloqueados que el usuario aún no ha reclamado */
  pendientes_reclamar?: number;
  historial_xp?: HistorialXpItem[];
};

const CACHE_KEY = "semillas_gamification_cache_v2";

function normalizarGamificacion(data: GamificacionPropia): GamificacionPropia {
  const reglas = data.reglas_nivel?.length ? data.reglas_nivel : REGLAS_NIVEL_DEFAULT;
  const catalogo = Array.isArray(data.catalogo_logros) ? data.catalogo_logros : [];
  const xpTotal = data.nivel?.xp_total ?? 0;
  const reglaActual =
    reglas.filter((r) => r.xp_minima <= xpTotal).at(-1) ??
    reglas[0] ??
    REGLAS_NIVEL_DEFAULT[0]!;

  return {
    ...data,
    nivel: data.nivel ?? {
      usuario_id: "local",
      xp_total: xpTotal,
      numero_nivel: reglaActual.numero_nivel,
      nombre_nivel: reglaActual.nombre,
    },
    catalogo_logros: catalogo,
    reglas_nivel: reglas,
    racha: data.racha ?? { actual: 0, mejor: 0 },
    historial_xp: Array.isArray(data.historial_xp) ? data.historial_xp : [],
  };
}

export async function obtenerGamificacionPropia(): Promise<GamificacionPropia> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return (await leerCacheGamificacion()) ?? crearGamificacionOffline();
  }

  try {
    const rawData = await peticion<GamificacionPropia>("/gamificacion/mi");
    const data = normalizarGamificacion(rawData);
    try {
      const clave = claveCacheScope(CACHE_KEY, await obtenerScopeOffline());
      if (clave) {
        localStorage.setItem(
          clave,
          JSON.stringify({ data, savedAt: new Date().toISOString() }),
        );
      }
    } catch {
      // El contenido descargado sigue funcionando aunque el navegador bloquee localStorage.
    }
    return data;
  } catch (err) {
    const cached = await leerCacheGamificacion();
    if (cached) return normalizarGamificacion(cached);
    throw err;
  }
}

/** Reclama un logro desbloqueado. Devuelve el bono XP otorgado. */
export async function reclamarLogroApi(
  logroId: string,
): Promise<{ bono_xp: number; nombre: string }> {
  return peticion<{ bono_xp: number; nombre: string }>(
    `/gamificacion/logros/${logroId}/reclamar`,
    {
      metodo: "POST",
    },
  );
}

async function leerCacheGamificacion(): Promise<GamificacionPropia | null> {
  const clave = claveCacheScope(CACHE_KEY, await obtenerScopeOffline());
  if (!clave) return null;
  try {
    const raw = localStorage.getItem(clave);
    if (raw) {
      const parsed = JSON.parse(raw) as { data?: GamificacionPropia };
      if (parsed.data) return parsed.data;
    }
  } catch {
    // Se devuelve un resumen seguro si no hay cache legible.
  }

  return null;
}
