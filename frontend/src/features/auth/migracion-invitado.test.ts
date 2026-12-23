import { expect, test } from "bun:test";
import { ErrorApi } from "@/shared/api/error-api";
import {
  ejecutarMigracionCompletaInvitadoConDependencias,
  migrarInvitadoSiCorresponde,
} from "./migracion-invitado";

test("vincula antes de limpiar la sesión invitada", async () => {
  const eventos: string[] = [];
  await expect(migrarInvitadoSiCorresponde({
    guestUserId: "guest-1", accessToken: "token", vincularCuenta: async () => { eventos.push("vincular"); }, limpiarSesionInvitado: () => eventos.push("limpiar"),
  })).resolves.toBe("vinculada");
  expect(eventos).toEqual(["vincular", "limpiar"]);
});

test("conserva la sesión si la vinculación falla", async () => {
  let limpio = false;
  await expect(migrarInvitadoSiCorresponde({
    guestUserId: "guest-1", accessToken: "token", vincularCuenta: async () => { throw new Error("conflicto"); }, limpiarSesionInvitado: () => { limpio = true; },
  })).rejects.toThrow("conflicto");
  expect(limpio).toBe(false);
});

test("no hace nada cuando no hay guest pendiente", async () => {
  let vinculado = false;
  await expect(migrarInvitadoSiCorresponde({ guestUserId: null, accessToken: null, vincularCuenta: async () => { vinculado = true; }, limpiarSesionInvitado: () => undefined })).resolves.toBe("sin-pendiente");
  expect(vinculado).toBe(false);
});

test("migra cuenta, outbox Dexie y sincroniza al registrar cuenta nueva (SG-29)", async () => {
  const pasos: string[] = [];
  const resultado = await ejecutarMigracionCompletaInvitadoConDependencias({
    guestUserId: "guest-1",
    guestToken: "guest-secret",
    authUserId: "auth-user-1",
    accessToken: "jwt-1",
    vincularCuenta: async () => { pasos.push("vincular"); },
    tieneDatosLocales: async () => true,
    migrarDexie: async ({ guestUserId, authUserId }) => {
      pasos.push(`dexie:${guestUserId}->${authUserId}`);
      return {
        eventosMigrados: 3,
        progresosMigrados: 2,
        perfilInvitadoLocal: null,
      };
    },
    limpiarSesionInvitado: () => { pasos.push("limpiar-guest"); },
    sincronizar: async () => { pasos.push("syncFull"); },
    invalidarCaches: async () => { pasos.push("invalidar-caches"); },
    estaEnLinea: () => true,
  });

  expect(resultado).toEqual({
    estado: "vinculada",
    eventosMigrados: 3,
    progresosMigrados: 2,
    perfilActualizado: false,
  });
  expect(pasos).toEqual([
    "vincular",
    "dexie:guest-1->auth-user-1",
    "limpiar-guest",
    "syncFull",
    "invalidar-caches",
  ]);
});

test("rescata progreso local Dexie y completa perfil si la cuenta destino ya existe (409)", async () => {
  const pasos: string[] = [];
  const parchesAplicados: Record<string, unknown>[] = [];

  const resultado = await ejecutarMigracionCompletaInvitadoConDependencias({
    guestUserId: "guest-2",
    guestToken: "guest-secret",
    authUserId: "auth-existing",
    accessToken: "jwt-2",
    permitirFusionEnConflicto: true,
    vincularCuenta: async () => {
      pasos.push("vincular-409");
      throw new ErrorApi("Ya existe una cuenta", 409, "CONFLICTO");
    },
    tieneDatosLocales: async () => true,
    migrarDexie: async () => {
      pasos.push("dexie-migrado");
      return {
        eventosMigrados: 2,
        progresosMigrados: 1,
        perfilInvitadoLocal: {
          apodo: "Mateo",
          grupoEdadId: "grupo-exploradores",
          urlAvatar: null,
          claveAvatar: "3",
          prefiereAudio: true,
          tamanoTextoPreferido: "mediano",
        },
      };
    },
    limpiarSesionInvitado: () => { pasos.push("limpiar-guest"); },
    sincronizar: async () => { pasos.push("syncFull"); },
    obtenerPerfilRemoto: async () => ({
      usuario: {
        id: "user-remoto",
        rol: "usuario",
        proveedor: "correo",
        nombre_visible: "Semillero",
        correo: "mateo@ejemplo.com",
      },
      perfil: {
        id: "perfil-remoto",
        usuario_id: "user-remoto",
        apodo: "Semillero",
        grupo_edad_id: null,
        url_avatar: null,
        clave_avatar: null,
        prefiere_audio: true,
        tamano_texto_preferido: "mediano",
        creado_en: "2026-07-01T00:00:00.000Z",
        actualizado_en: "2026-07-01T00:00:00.000Z",
      },
    }),
    actualizarPerfilRemoto: async (datos) => {
      parchesAplicados.push(datos);
      pasos.push("actualizar-perfil");
      return {} as never;
    },
    invalidarCaches: async () => { pasos.push("invalidar-caches"); },
    estaEnLinea: () => true,
  });

  expect(resultado).toEqual({
    estado: "fusionada-local",
    eventosMigrados: 2,
    progresosMigrados: 1,
    perfilActualizado: true,
  });
  expect(parchesAplicados[0]).toEqual({
    apodo: "Mateo",
    grupo_edad_id: "grupo-exploradores",
    clave_avatar: "3",
  });
  expect(pasos).toEqual([
    "vincular-409",
    "dexie-migrado",
    "limpiar-guest",
    "syncFull",
    "actualizar-perfil",
    "invalidar-caches",
  ]);
});

test("Escenario C (SG-29): no sobrescribe apodo, avatar ni franja si la cuenta Google ya tiene perfil completo", async () => {
  let perfilActualizadoLlamado = false;
  const pasos: string[] = [];

  const resultado = await ejecutarMigracionCompletaInvitadoConDependencias({
    guestUserId: "guest-3",
    guestToken: "guest-secret",
    authUserId: "auth-google-existente",
    accessToken: "jwt-google",
    vincularCuenta: async () => {
      pasos.push("vincular-fusion-servidor");
    },
    tieneDatosLocales: async () => true,
    migrarDexie: async () => {
      pasos.push("migrar-dexie");
      return {
        eventosMigrados: 1,
        progresosMigrados: 1,
        perfilInvitadoLocal: {
          apodo: "InvitadoTemporal",
          grupoEdadId: "grupo-semillas",
          urlAvatar: null,
          claveAvatar: "1",
          prefiereAudio: true,
          tamanoTextoPreferido: "mediano",
        },
      };
    },
    limpiarSesionInvitado: () => {
      pasos.push("limpiar-guest");
    },
    sincronizar: async () => {
      pasos.push("syncFull");
    },
    obtenerPerfilRemoto: async () => ({
      usuario: {
        id: "google-user-1",
        rol: "usuario",
        proveedor: "google",
        nombre_visible: "Anthony",
        correo: "anthony@ejemplo.com",
      },
      perfil: {
        id: "perfil-google",
        usuario_id: "google-user-1",
        apodo: "anth81",
        grupo_edad_id: "uuid-embajadores",
        url_avatar: null,
        clave_avatar: "4",
        prefiere_audio: true,
        tamano_texto_preferido: "mediano",
      },
    }),
    actualizarPerfilRemoto: async () => {
      perfilActualizadoLlamado = true;
      return {} as never;
    },
    invalidarCaches: async () => {
      pasos.push("invalidar-caches");
    },
    estaEnLinea: () => true,
  });

  expect(resultado).toEqual({
    estado: "vinculada",
    eventosMigrados: 1,
    progresosMigrados: 1,
    perfilActualizado: false,
  });
  expect(perfilActualizadoLlamado).toBe(false);
  expect(pasos).toEqual([
    "vincular-fusion-servidor",
    "migrar-dexie",
    "limpiar-guest",
    "syncFull",
    "invalidar-caches",
  ]);
});
