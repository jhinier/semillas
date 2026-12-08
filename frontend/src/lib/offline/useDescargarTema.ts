import { useMutation, useQueryClient } from "@tanstack/react-query";
import { db, type TemaLocal } from "./db";
import { eliminarMedioDeCache } from "./media-cache";
import {
  descargarMediosTransaccional,
  eliminarMediosPromovidosNoUsados,
  prepararMediosParaGuardar,
} from "./download-transaction";
import { mapearPaqueteOfflineARegistros, type PaqueteOfflineRespuesta } from "./offline-package";
import { queueEventoProgreso } from "./outbox";
import { obtenerScopeOffline } from "./user-scope";
import { peticion } from "@/shared/api/api";
import { leerPreferenciaPerfil } from "@/shared/accessibility/preferences";

type DescargaTemaParams = {
  temaId: string;
  grupoEdadId?: string;
  perfilGrupoEdadId?: string;
  scopeId?: string;
  onProgress?: (progreso: number) => void;
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizarGrupoEdadUuid(grupoEdadId?: string | null): string | null {
  if (!grupoEdadId) return null;
  if (UUID_REGEX.test(grupoEdadId)) return grupoEdadId;
  const limpio = grupoEdadId.toLowerCase();
  if (limpio.includes("embajador")) return "10000000-0000-0000-0000-000000000003";
  if (limpio.includes("explorador")) return "10000000-0000-0000-0000-000000000002";
  if (limpio.includes("semilla")) return "10000000-0000-0000-0000-000000000001";
  return null;
}

async function resolverGrupoEdadDescarga(
  grupoSolicitado?: string,
  perfilGrupoEdadId?: string,
): Promise<string> {
  const candidatoLocal =
    typeof localStorage !== "undefined"
      ? localStorage.getItem("onboarding_grupo_edad_id")
      : null;
  const directo =
    normalizarGrupoEdadUuid(grupoSolicitado) ??
    normalizarGrupoEdadUuid(perfilGrupoEdadId) ??
    normalizarGrupoEdadUuid(candidatoLocal);

  if (directo) return directo;

  const scope = await obtenerScopeOffline().catch(() => null);
  if (scope) {
    const perfilLocal = await db.perfil.where("usuarioId").equals(scope).first().catch(() => undefined);
    const dePerfilLocal = normalizarGrupoEdadUuid(perfilLocal?.grupoEdadId);
    if (dePerfilLocal) return dePerfilLocal;
  }

  return "10000000-0000-0000-0000-000000000001";
}

async function preCachearRutasTemaOffline(temaId: string): Promise<void> {
  if (typeof window === "undefined" || !("caches" in window)) {
    return;
  }

  try {
    const [navCache, codeCache] = await Promise.all([
      caches.open("semillas-navigation-shell-v1"),
      caches.open("semillas-app-code-v1"),
    ]);

    const resIndex = await fetch("/index.html", { credentials: "same-origin" }).catch(() => null);
    if (resIndex && resIndex.ok) {
      const rutas = [
        "/",
        "/index.html",
        "/app",
        "/app/temas",
        "/app/descargas",
        `/app/temas/${temaId}`,
        `/app/C_conectar/${temaId}`,
        `/app/R_relatar/${temaId}`,
        `/app/E_ensenar/${temaId}`,
        `/app/C_comprobar/${temaId}`,
        `/app/E_experimentar/${temaId}`,
        `/app/R_recompensar/${temaId}`,
      ];
      await Promise.allSettled(rutas.map((ruta) => navCache.put(ruta, resIndex.clone())));
    }

    const recursos = performance
      .getEntriesByType("resource")
      .map((entry) => entry.name)
      .filter((url) => {
        try {
          const parsed = new URL(url, window.location.origin);
          if (parsed.origin !== window.location.origin) return false;
          return (
            parsed.pathname.startsWith("/src/") ||
            parsed.pathname.startsWith("/node_modules/") ||
            parsed.pathname.startsWith("/@") ||
            parsed.pathname.startsWith("/assets/") ||
            parsed.pathname.endsWith(".js") ||
            parsed.pathname.endsWith(".ts") ||
            parsed.pathname.endsWith(".tsx") ||
            parsed.pathname.endsWith(".css")
          );
        } catch {
          return false;
        }
      });

    await Promise.allSettled(
      recursos.map(async (url) => {
        const yaExiste = await codeCache.match(url);
        if (!yaExiste) {
          const res = await fetch(url, { credentials: "same-origin" }).catch(() => null);
          if (res && res.ok) {
            await codeCache.put(url, res.clone());
          }
        }
      }),
    );
  } catch {
    // ignorar si CacheStorage no está disponible
  }
}

async function verificarRestriccionWifi(scopeId?: string): Promise<void> {
  if (typeof window === "undefined") return;
  const scopeResuelto = scopeId ?? (await obtenerScopeOffline().catch(() => null));
  const soloWifi =
    leerPreferenciaPerfil("semillas-pref-wifi-only", scopeResuelto) === "true" ||
    leerPreferenciaPerfil("semillas-pref-wifi-only", null) === "true";
  if (!soloWifi) return;

  const nav = navigator as Navigator & {
    connection?: { type?: string; effectiveType?: string; saveData?: boolean };
  };
  const conn = nav.connection;
  if (conn && (conn.type === "cellular" || conn.saveData === true)) {
    throw new Error(
      "Tienes activada la opción «Descargas solo con Wi-Fi» en tus Preferencias. Conéctate a una red Wi-Fi o desactiva esta opción en Perfil → Preferencias.",
    );
  }
}

export function useDescargarTema() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: descargarTemaOffline,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["offline"] });
      void queryClient.invalidateQueries({ queryKey: ["sync"] });
      void queryClient.invalidateQueries({ queryKey: ["temas"] });
      void queryClient.invalidateQueries({ queryKey: ["theme"] });
    },
  });
}

export async function descargarTemaOffline({
  temaId,
  grupoEdadId: grupoSolicitado,
  perfilGrupoEdadId,
  scopeId,
  onProgress,
}: DescargaTemaParams) {
  await verificarRestriccionWifi(scopeId);

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    throw new Error("Necesitas conexión a internet para descargar este tema.");
  }

  const grupoEdadUuid = await resolverGrupoEdadDescarga(grupoSolicitado, perfilGrupoEdadId);
  onProgress?.(10);

  await db.descargaJobs
    .put({
      temaServerId: temaId,
      estado: "preparando",
      progreso: 10,
      error: null,
      updatedAt: new Date().toISOString(),
    })
    .catch(() => undefined);

  let paquete: PaqueteOfflineRespuesta;
  try {
    paquete = await peticion<PaqueteOfflineRespuesta>(`/temas/${temaId}/paquete-offline`, {
      metodo: "POST",
      cuerpo: { grupo_edad_id: grupoEdadUuid },
    });
    if (!paquete?.tema?.id) {
      throw new Error("El servidor devolvió un paquete de descarga incompleto.");
    }
  } catch (err) {
    const mensaje = err instanceof Error ? err.message : "No se pudo descargar el contenido del tema.";
    await db.descargaJobs
      .put({
        temaServerId: temaId,
        estado: "error",
        progreso: 0,
        error: mensaje,
        updatedAt: new Date().toISOString(),
      })
      .catch(() => undefined);
    throw err;
  }

  onProgress?.(35);

  const temaExistente = await db.temas.where("serverId").equals(paquete.tema.id).first();
  const idsExistentes = new Map<string, string>();
  if (temaExistente?.serverId) idsExistentes.set(temaExistente.serverId, temaExistente.localId);
  if (temaExistente) {
    const [pasosExistentes, actividadesExistentes] = await Promise.all([
      db.pasos.where("temaLocalId").equals(temaExistente.localId).toArray(),
      db.actividades.where("temaLocalId").equals(temaExistente.localId).toArray(),
    ]);
    for (const paso of pasosExistentes) {
      if (paso.serverId) idsExistentes.set(paso.serverId, paso.localId);
    }
    for (const actividad of actividadesExistentes) {
      if (actividad.serverId) idsExistentes.set(actividad.serverId, actividad.localId);
    }
  }

  const registros = mapearPaqueteOfflineARegistros(paquete, idsExistentes);
  const temaLocalId = registros.tema.localId;
  const ahora = new Date().toISOString();

  const tema: TemaLocal = {
    ...registros.tema,
    localId: temaLocalId,
    serverId: paquete.tema.id,
    grupoEdadId: paquete.grupo_edad_id || grupoEdadUuid,
    descargaEstado: "descargando",
    descargaProgreso: 40,
    descargadoEn: null,
    downloadedAt: registros.tema.downloadedAt,
    errorDescarga: null,
    syncStatus: "synced",
    createdAt: registros.tema.createdAt,
    updatedAt: ahora,
  };

  const pasos = registros.pasos.map((paso) => ({ ...paso, temaLocalId }));
  const actividades = registros.actividades.map((actividad) => ({
    ...actividad,
    temaLocalId,
  }));

  const mediosAnteriores = new Set(temaExistente?.mediaServerIds ?? []);
  let registrosMedios: Awaited<ReturnType<typeof descargarMediosTransaccional>> = [];
  try {
    registrosMedios = await descargarMediosTransaccional(
      paquete,
      temaLocalId,
      (progreso) => {
        const progresoNormalizado = Math.max(40, Math.min(95, progreso));
        onProgress?.(progresoNormalizado);
        void db.descargaJobs
          .put({
            temaServerId: paquete.tema.id,
            estado: "descargando",
            progreso: progresoNormalizado,
            error: null,
            updatedAt: new Date().toISOString(),
          })
          .catch(() => undefined);
      },
      { tolerarFallos: true },
    );

    const bytesJson = new TextEncoder().encode(
      JSON.stringify({ tema: paquete.tema, pasos: paquete.pasos, actividades: paquete.actividades }),
    ).byteLength;
    const bytesMediosReales = registrosMedios.reduce(
      (acum, m) => acum + (typeof m.tamanoBytes === "number" && m.tamanoBytes > 0 ? m.tamanoBytes : 0),
      0,
    );
    const tamanoRealBytes =
      bytesMediosReales > 0
        ? bytesJson + bytesMediosReales
        : Math.max(bytesJson, Number(paquete.tamano_bytes ?? 0));

    await db.transaction(
      "rw",
      [db.temas, db.pasos, db.actividades, db.mediaCache, db.mediaReferences, db.descargaJobs],
      async () => {
        await db.pasos.where("temaLocalId").equals(temaLocalId).delete();
        await db.actividades.where("temaLocalId").equals(temaLocalId).delete();
        await db.mediaReferences.where("temaLocalId").equals(temaLocalId).delete();
        await db.descargaJobs.delete(temaId);
        await db.descargaJobs.delete(paquete.tema.id);

        await db.temas.put({
          ...tema,
          paqueteTamanoBytes: tamanoRealBytes,
          packageSizeBytes: tamanoRealBytes,
        });
        if (pasos.length > 0) await db.pasos.bulkPut(pasos);
        if (actividades.length > 0) await db.actividades.bulkPut(actividades);
        const idsMedios = [...new Set(registrosMedios.map((registro) => registro.serverId))];
        const mediosExistentes =
          idsMedios.length > 0 ? await db.mediaCache.where("serverId").anyOf(idsMedios).toArray() : [];
        const mediosParaGuardar = prepararMediosParaGuardar(registrosMedios, mediosExistentes);
        if (mediosParaGuardar.length > 0) {
          await db.mediaCache.bulkPut(mediosParaGuardar);
          await db.mediaReferences.bulkPut(
            mediosParaGuardar.map((registro) => ({
              serverId: registro.serverId,
              temaLocalId,
              createdAt: Date.now(),
            })),
          );
        }
      },
    );

    await db.temas.update(temaLocalId, {
      descargaEstado: "descargado",
      descargaProgreso: 100,
      descargadoEn: ahora,
      errorDescarga: null,
      paqueteId: paquete.paquete_id,
      paqueteVersionContenido: paquete.tema.version_contenido,
      paqueteTamanoBytes: tamanoRealBytes,
      packageId: paquete.paquete_id,
      packageSizeBytes: tamanoRealBytes,
      mediaServerIds: registrosMedios.map((medio) => medio.serverId),
      downloadedAt: ahora,
      updatedAt: ahora,
    });
  } catch (error) {
    if (registrosMedios) {
      await eliminarMediosPromovidosNoUsados(
        registrosMedios.map((registro) => registro.serverId),
        mediosAnteriores,
      ).catch(() => undefined);
    }
    const mensaje = error instanceof Error ? error.message : "No se pudo guardar el tema descargado.";
    await db.descargaJobs
      .put({
        temaServerId: paquete.tema.id,
        estado: "error",
        progreso: 0,
        error: mensaje,
        updatedAt: new Date().toISOString(),
      })
      .catch(() => undefined);
    throw error;
  }

  await eliminarMediosPromovidosNoUsados(
    [...mediosAnteriores].filter((mediaId) => !registrosMedios.some((medio) => medio.serverId === mediaId)),
    new Set(registrosMedios.map((medio) => medio.serverId)),
  );

  await queueEventoProgreso("tema_descargado", {
    temaLocalId,
    datos: { tema_id: paquete.tema.id, version_contenido: paquete.tema.version_contenido },
  }).catch(() => undefined);

  await preCachearRutasTemaOffline(paquete.tema.id);

  if (onProgress) onProgress(100);

  return {
    temaLocalId,
    pasosCount: pasos.length,
    actividadesCount: actividades.length,
    mediosCount: registrosMedios.length,
    paqueteId: paquete.paquete_id,
  };
}

export async function eliminarTemaDescargado(temaServerId: string): Promise<void> {
  const scopeId = await obtenerScopeOffline();
  const tema =
    (await db.temas.where("serverId").equals(temaServerId).first()) ??
    (await db.temas.where("slug").equals(temaServerId).first());
  if (!tema) return;

  await db.transaction(
    "rw",
    [db.temas, db.pasos, db.actividades, db.progresoUsuario, db.eventosOutbox, db.descargaJobs, db.mediaReferences, db.mediaCache],
    async () => {
      if (scopeId) {
        await db.eventosOutbox
          .toCollection()
          .filter(
            (evento) =>
              evento.scopeId === scopeId &&
              evento.temaLocalId === tema.localId &&
              evento.tipoEvento === "tema_descargado",
          )
          .delete();
        await db.progresoUsuario
          .where("temaLocalId")
          .equals(tema.localId)
          .filter((item) => item.scopeId === scopeId)
          .delete();
      }
      await db.pasos.where("temaLocalId").equals(tema.localId).delete();
      await db.actividades.where("temaLocalId").equals(tema.localId).delete();
      await db.mediaReferences.where("temaLocalId").equals(tema.localId).delete();
      await db.temas.delete(tema.localId);
      await db.descargaJobs.delete(temaServerId);
      if (tema.serverId && tema.serverId !== temaServerId) {
        await db.descargaJobs.delete(tema.serverId);
      }
    },
  );
  for (const mediaId of tema.mediaServerIds ?? []) {
    const referencias = await db.mediaReferences.where("serverId").equals(mediaId).count();
    if (referencias === 0) await eliminarMedioDeCache(mediaId);
  }
}
