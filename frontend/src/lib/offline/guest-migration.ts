import { db, type PerfilLocal, type ProgresoUsuarioLocal } from "./db";
import { claveSyncState } from "./user-scope";
import { claveCacheScope } from "./scoped-cache";

const CACHE_KEY_PROGRESO = "semillas_progreso_cache_v1";

export type SnapshotPerfilInvitado = {
  apodo: string;
  grupoEdadId: string | null;
  urlAvatar: string | null;
  claveAvatar: string | null;
  prefiereAudio: boolean;
  tamanoTextoPreferido: string;
};

export type ResultadoMigracionDexieInvitado = {
  eventosMigrados: number;
  progresosMigrados: number;
  perfilInvitadoLocal: SnapshotPerfilInvitado | null;
};

function extraerSnapshotPerfil(perfil: PerfilLocal | undefined): SnapshotPerfilInvitado | null {
  if (!perfil) return null;
  return {
    apodo: perfil.apodo,
    grupoEdadId: perfil.grupoEdadId,
    urlAvatar: perfil.urlAvatar,
    claveAvatar: perfil.claveAvatar,
    prefiereAudio: perfil.prefiereAudio,
    tamanoTextoPreferido: perfil.tamanoTextoPreferido,
  };
}

function esScopeInvitado(scopeId: string | undefined, guestUserId: string | null): boolean {
  if (!scopeId) return false;
  if (guestUserId) return scopeId === `invitado:${guestUserId}`;
  return scopeId.startsWith("invitado:");
}

function claveProgreso(item: Pick<ProgresoUsuarioLocal, "temaLocalId" | "actividadLocalId">): string {
  return `${item.temaLocalId}::${item.actividadLocalId ?? "tema"}`;
}

export async function tieneDatosLocalesInvitado(guestUserId: string | null): Promise<boolean> {
  const eventos = await db.eventosOutbox
    .filter((evento) => esScopeInvitado(evento.scopeId, guestUserId))
    .count();
  if (eventos > 0) return true;

  const progresos = await db.progresoUsuario
    .filter((item) => esScopeInvitado(item.scopeId, guestUserId))
    .count();
  if (progresos > 0) return true;

  if (guestUserId) {
    const perfil = await db.perfil.where("scopeId").equals(`invitado:${guestUserId}`).first();
    if (perfil) return true;
  }

  return false;
}

export async function obtenerResumenProgresoLocalInvitado(guestUserId: string | null): Promise<{
  eventosPendientes: number;
  progresosLocales: number;
}> {
  if (!guestUserId) return { eventosPendientes: 0, progresosLocales: 0 };
  const scope = `invitado:${guestUserId}`;
  const [eventosPendientes, progresosLocales] = await Promise.all([
    db.eventosOutbox.filter((evento) => evento.scopeId === scope).count(),
    db.progresoUsuario.filter((item) => item.scopeId === scope).count(),
  ]);
  return { eventosPendientes, progresosLocales };
}

/**
 * Transfiere de forma transaccional e idempotente los eventos del outbox,
 * el progreso local y el snapshot de perfil del invitado al scope del usuario autenticado.
 */
export async function migrarDatosLocalesInvitado(params: {
  guestUserId: string | null;
  authUserId: string;
}): Promise<ResultadoMigracionDexieInvitado> {
  const { guestUserId, authUserId } = params;
  const scopeDestino = `usuario:${authUserId}`;

  let eventosMigrados = 0;
  let progresosMigrados = 0;
  let perfilInvitadoLocal: SnapshotPerfilInvitado | null = null;

  await db.transaction(
    "rw",
    [db.eventosOutbox, db.progresoUsuario, db.perfil, db.syncState],
    async () => {
      const perfilesInvitado = await db.perfil
        .filter((item) => esScopeInvitado(item.scopeId, guestUserId))
        .toArray();

      if (perfilesInvitado.length > 0) {
        const perfilPreferido =
          (guestUserId
            ? perfilesInvitado.find((item) => item.scopeId === `invitado:${guestUserId}`)
            : undefined) ?? perfilesInvitado[0];
        perfilInvitadoLocal = extraerSnapshotPerfil(perfilPreferido);

        for (const perfil of perfilesInvitado) {
          await db.perfil.delete(perfil.localId);
        }
      }

      const eventosInvitado = await db.eventosOutbox
        .filter((evento) => esScopeInvitado(evento.scopeId, guestUserId))
        .toArray();

      for (const evento of eventosInvitado) {
        if (evento.id !== undefined) {
          await db.eventosOutbox.update(evento.id, {
            scopeId: scopeDestino,
            retries: 0,
            lastError: undefined,
          });
          eventosMigrados++;
        }
      }

      const progresosInvitado = await db.progresoUsuario
        .filter((item) => esScopeInvitado(item.scopeId, guestUserId))
        .toArray();

      const progresosDestino = await db.progresoUsuario
        .filter((item) => item.scopeId === scopeDestino)
        .toArray();
      const existentesPorClave = new Map<string, ProgresoUsuarioLocal>(
        progresosDestino.map((item) => [claveProgreso(item), item]),
      );

      for (const progreso of progresosInvitado) {
        const clave = claveProgreso(progreso);
        const destinoExistente = existentesPorClave.get(clave);

        if (!destinoExistente) {
          await db.progresoUsuario.update(progreso.localId, {
            scopeId: scopeDestino,
            serverId: undefined,
            syncStatus: "pending",
            updatedAt: new Date().toISOString(),
          });
          progresosMigrados++;
          continue;
        }

        const estadoMejorado =
          destinoExistente.estado === "completado" || progreso.estado === "completado"
            ? "completado"
            : "en_progreso";
        const porcentajeMejorado = Math.max(destinoExistente.porcentaje, progreso.porcentaje);
        const puntajeMejorado = Math.max(
          destinoExistente.mejorPuntaje ?? 0,
          progreso.mejorPuntaje ?? 0,
        );
        const intentosMejorados = Math.max(destinoExistente.intentos, progreso.intentos);

        await db.progresoUsuario.update(destinoExistente.localId, {
          estado: estadoMejorado,
          porcentaje: porcentajeMejorado,
          mejorPuntaje: puntajeMejorado > 0 ? puntajeMejorado : destinoExistente.mejorPuntaje,
          intentos: intentosMejorados,
          completadoEn: destinoExistente.completadoEn ?? progreso.completadoEn,
          updatedAt: new Date().toISOString(),
        });
        await db.progresoUsuario.delete(progreso.localId);
        progresosMigrados++;
      }

      const syncStatesInvitado = await db.syncState
        .filter((state) => esScopeInvitado(state.scopeId, guestUserId))
        .toArray();
      for (const state of syncStatesInvitado) {
        await db.syncState.delete(state.id);
      }

      if (eventosMigrados > 0) {
        const destinoSyncId = claveSyncState(scopeDestino);
        const pendingDestino = await db.eventosOutbox
          .filter((evento) => evento.scopeId === scopeDestino && evento.retries < 3)
          .count();
        const existingSyncState = await db.syncState.get(destinoSyncId);

        await db.syncState.put({
          id: destinoSyncId,
          lastSyncTimestamp: existingSyncState?.lastSyncTimestamp ?? null,
          lastSyncExito: false,
          pendingCount: pendingDestino,
          updatedAt: new Date().toISOString(),
          scopeId: scopeDestino,
        });
      }
    },
  );

  if (guestUserId && typeof localStorage !== "undefined") {
    const cacheKey = claveCacheScope(CACHE_KEY_PROGRESO, `invitado:${guestUserId}`);
    if (cacheKey) {
      try {
        localStorage.removeItem(cacheKey);
      } catch {
        // Ignorar si localStorage no está disponible
      }
    }
  }

  return {
    eventosMigrados,
    progresosMigrados,
    perfilInvitadoLocal,
  };
}
