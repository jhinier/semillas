import { ErrorApi } from "@/shared/api/error-api";
import { sessionStorageApi } from "@/shared/api/session";
import { queryClient } from "@/app/query-client";
import {
  actualizarPerfil,
  obtenerMiPerfil,
  reclamarCuentaInvitada,
  type ActualizarPerfilDatos,
} from "@/features/perfil/profile.api";
import {
  migrarDatosLocalesInvitado,
  syncFull,
  tieneDatosLocalesInvitado,
  type SnapshotPerfilInvitado,
} from "@/lib/offline";

export type MigracionInvitadoDependencias = {
  guestUserId: string | null;
  accessToken: string | null;
  vincularCuenta: () => Promise<unknown>;
  limpiarSesionInvitado: () => void;
};

export async function migrarInvitadoSiCorresponde({
  guestUserId,
  accessToken,
  vincularCuenta,
  limpiarSesionInvitado,
}: MigracionInvitadoDependencias): Promise<"sin-pendiente" | "vinculada"> {
  if (!guestUserId || !accessToken) return "sin-pendiente";
  await vincularCuenta();
  limpiarSesionInvitado();
  return "vinculada";
}

export type ResultadoMigracionCompletaInvitado = {
  estado: "sin-pendiente" | "vinculada" | "fusionada-local";
  eventosMigrados: number;
  progresosMigrados: number;
  perfilActualizado: boolean;
};

export type MigracionCompletaDependencias = {
  guestUserId: string | null;
  guestToken: string | null;
  authUserId: string | null;
  accessToken: string | null;
  permitirFusionEnConflicto?: boolean;
  vincularCuenta?: () => Promise<unknown>;
  limpiarSesionInvitado?: () => void;
  tieneDatosLocales?: (guestUserId: string | null) => Promise<boolean>;
  migrarDexie?: (params: { guestUserId: string | null; authUserId: string }) => Promise<{
    eventosMigrados: number;
    progresosMigrados: number;
    perfilInvitadoLocal: SnapshotPerfilInvitado | null;
  }>;
  sincronizar?: () => Promise<unknown>;
  obtenerPerfilRemoto?: typeof obtenerMiPerfil;
  actualizarPerfilRemoto?: typeof actualizarPerfil;
  invalidarCaches?: () => Promise<void>;
  estaEnLinea?: () => boolean;
};

const APODOS_POR_DEFECTO = new Set(["", "semillero", "invitado"]);

function construirActualizacionPerfilDesdeInvitado(
  perfilRemoto: { apodo?: string | null; grupo_edad_id?: string | null; clave_avatar?: string | null } | null,
  perfilLocal: SnapshotPerfilInvitado | null,
): ActualizarPerfilDatos | null {
  if (!perfilLocal) return null;

  const cambios: ActualizarPerfilDatos = {};
  const apodoRemoto = (perfilRemoto?.apodo ?? "").trim().toLowerCase();
  const apodoLocal = perfilLocal.apodo.trim();

  if (APODOS_POR_DEFECTO.has(apodoRemoto) && apodoLocal && !APODOS_POR_DEFECTO.has(apodoLocal.toLowerCase())) {
    cambios.apodo = apodoLocal;
  }

  if (!perfilRemoto?.grupo_edad_id && perfilLocal.grupoEdadId) {
    cambios.grupo_edad_id = perfilLocal.grupoEdadId;
  }

  if (!perfilRemoto?.clave_avatar && perfilLocal.claveAvatar) {
    cambios.clave_avatar = perfilLocal.claveAvatar;
  }

  return Object.keys(cambios).length > 0 ? cambios : null;
}

export async function ejecutarMigracionCompletaInvitadoConDependencias({
  guestUserId,
  guestToken,
  authUserId,
  accessToken,
  permitirFusionEnConflicto = true,
  vincularCuenta = reclamarCuentaInvitada,
  limpiarSesionInvitado = () => sessionStorageApi.clearGuestSession(),
  tieneDatosLocales = tieneDatosLocalesInvitado,
  migrarDexie = migrarDatosLocalesInvitado,
  sincronizar = syncFull,
  obtenerPerfilRemoto = obtenerMiPerfil,
  actualizarPerfilRemoto = actualizarPerfil,
  invalidarCaches = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["me"] }),
      queryClient.invalidateQueries({ queryKey: ["progress"] }),
      queryClient.invalidateQueries({ queryKey: ["gamification"] }),
      queryClient.invalidateQueries({ queryKey: ["sync"] }),
      queryClient.invalidateQueries({ queryKey: ["offline"] }),
    ]);
  },
  estaEnLinea = () => (typeof navigator === "undefined" ? true : navigator.onLine),
}: MigracionCompletaDependencias): Promise<ResultadoMigracionCompletaInvitado> {
  if (!accessToken || !authUserId) {
    return {
      estado: "sin-pendiente",
      eventosMigrados: 0,
      progresosMigrados: 0,
      perfilActualizado: false,
    };
  }

  const haySesionInvitado = Boolean(guestUserId && guestToken);
  const hayDatosLocales = await tieneDatosLocales(guestUserId);

  if (!haySesionInvitado && !hayDatosLocales) {
    return {
      estado: "sin-pendiente",
      eventosMigrados: 0,
      progresosMigrados: 0,
      perfilActualizado: false,
    };
  }

  let estado: "vinculada" | "fusionada-local" = "fusionada-local";

  if (haySesionInvitado) {
    try {
      await vincularCuenta();
      estado = "vinculada";
    } catch (error) {
      const esConflicto = error instanceof ErrorApi && error.estado === 409;
      const esCredencialInvalida = error instanceof ErrorApi && error.estado === 401;

      if (esConflicto && !permitirFusionEnConflicto) {
        throw error;
      }

      if (!esConflicto && !esCredencialInvalida) {
        throw error;
      }

      estado = "fusionada-local";
    }
  }

  const resultadoDexie = await migrarDexie({ guestUserId, authUserId });
  limpiarSesionInvitado();

  if (estaEnLinea() && (resultadoDexie.eventosMigrados > 0 || estado === "vinculada")) {
    try {
      await sincronizar();
    } catch (error) {
      if (import.meta.env.DEV) {
        console.warn("Sincronización tras migración de invitado quedó pendiente:", error);
      }
    }
  }

  let perfilActualizado = false;
  if (estaEnLinea() && resultadoDexie.perfilInvitadoLocal) {
    try {
      const remoto = await obtenerPerfilRemoto();
      const parche = construirActualizacionPerfilDesdeInvitado(
        remoto.perfil,
        resultadoDexie.perfilInvitadoLocal,
      );
      if (parche) {
        await actualizarPerfilRemoto(parche);
        perfilActualizado = true;
      }
    } catch (error) {
      if (import.meta.env.DEV) {
        console.warn("No se pudo completar la actualización del perfil tras migrar invitado:", error);
      }
    }
  }

  await invalidarCaches();

  return {
    estado,
    eventosMigrados: resultadoDexie.eventosMigrados,
    progresosMigrados: resultadoDexie.progresosMigrados,
    perfilActualizado,
  };
}

let migracionEnCurso: Promise<ResultadoMigracionCompletaInvitado> | null = null;

/**
 * Serializa cualquier intento simultáneo de migración (bootstrap, callback OAuth y login email)
 * evitando llamadas duplicadas a /perfil/vincular-cuenta y falsos conflictos 409.
 */
export function ejecutarMigracionCompletaInvitado(opciones?: {
  permitirFusionEnConflicto?: boolean;
}): Promise<ResultadoMigracionCompletaInvitado> {
  if (migracionEnCurso) {
    return migracionEnCurso;
  }

  migracionEnCurso = ejecutarMigracionCompletaInvitadoConDependencias({
    guestUserId: sessionStorageApi.getGuestUserId(),
    guestToken: sessionStorageApi.getGuestToken(),
    authUserId: sessionStorageApi.getAuthUserId(),
    accessToken: sessionStorageApi.getAccessToken(),
    permitirFusionEnConflicto: opciones?.permitirFusionEnConflicto ?? true,
  }).finally(() => {
    migracionEnCurso = null;
  });

  return migracionEnCurso;
}
