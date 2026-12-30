import { beforeEach, describe, expect, it, mock } from "bun:test";

const toastErrorMock = mock(() => undefined);
const toastSuccessMock = mock(() => undefined);

mock.module("sonner", () => ({
  toast: {
    error: toastErrorMock,
    success: toastSuccessMock,
  },
}));

const { resolverRedireccionAuthCallback } = await import("./auth.callback");

beforeEach(() => {
  toastErrorMock.mockClear();
  toastSuccessMock.mockClear();
});

describe("resolverRedireccionAuthCallback", () => {
  it("notifica el error y redirige al login cuando falla la sesión", async () => {
    const navegarMock = mock(() => undefined);
    const sincronizarSesionAutenticadaMock = mock(async () => {
      throw new Error("Sesión vencida");
    });
    const obtenerMiPerfilMock = mock(async () => ({
      perfil: null,
      usuario: null,
    })) as never;

    await resolverRedireccionAuthCallback({
      estaActivo: () => true,
      navegar: navegarMock,
      sincronizarSesionAutenticada: sincronizarSesionAutenticadaMock,
      obtenerMiPerfil: obtenerMiPerfilMock,
    });

    expect(toastErrorMock).toHaveBeenCalledTimes(1);
    expect(navegarMock).toHaveBeenCalledWith({
      to: "/login",
      search: { redirect: "/app" },
      replace: true,
    });
    expect(obtenerMiPerfilMock).not.toHaveBeenCalled();
  });

  it("redirige al login cuando no existe sesión autenticada tras el callback", async () => {
    const navegarMock = mock(() => undefined);
    const capturarSesionMock = mock(async () => ({
      session: null,
      tipoCallback: null,
    }));
    const obtenerMiPerfilMock = mock(async () => ({
      perfil: null,
      usuario: null,
    })) as never;

    await resolverRedireccionAuthCallback({
      estaActivo: () => true,
      navegar: navegarMock,
      capturarSesion: capturarSesionMock,
      obtenerMiPerfil: obtenerMiPerfilMock,
    });

    expect(navegarMock).toHaveBeenCalledWith({
      to: "/login",
      search: { redirect: "/app" },
      replace: true,
    });
    expect(obtenerMiPerfilMock).not.toHaveBeenCalled();
  });

  it("migra el progreso de invitado y redirige a /app tras autenticar por OAuth", async () => {
    const navegarMock = mock(() => undefined);
    const migrarMock = mock(async () => ({
      estado: "vinculada" as const,
      eventosMigrados: 2,
      progresosMigrados: 1,
      perfilActualizado: false,
    }));
    const capturarSesionMock = mock(async () => ({
      session: {
        access_token: "oauth-token",
        user: { id: "auth-1", app_metadata: { provider: "google" }, user_metadata: {} },
      } as never,
      tipoCallback: null,
    }));
    const obtenerMiPerfilMock = mock(async () => ({
      usuario: {
        id: "u-1",
        rol: "usuario",
        proveedor: "google",
        nombre_visible: "Leo",
        correo: "leo@ejemplo.com",
      },
      perfil: {
        id: "p-1",
        usuario_id: "u-1",
        apodo: "Leo",
        grupo_edad_id: "grupo-1",
        clave_avatar: "3",
        url_avatar: null,
      },
    })) as never;

    await resolverRedireccionAuthCallback({
      estaActivo: () => true,
      navegar: navegarMock,
      capturarSesion: capturarSesionMock,
      migrarInvitado: migrarMock,
      consumirDestino: () => null,
      obtenerMiPerfil: obtenerMiPerfilMock,
    });

    expect(migrarMock).toHaveBeenCalledTimes(1);
    expect(toastSuccessMock).toHaveBeenCalledTimes(1);
    expect(navegarMock).toHaveBeenCalledWith({
      to: "/app",
      replace: true,
    });
  });

  it("regresa a /app/perfil sin cerrar sesión si falla la vinculación adicional (Identity is already linked)", async () => {
    const navegarMock = mock(() => undefined);
    const capturarSesionMock = mock(async () => {
      throw new Error("Identity is already linked");
    });
    const obtenerMiPerfilMock = mock(async () => ({
      perfil: null,
      usuario: null,
    })) as never;

    await resolverRedireccionAuthCallback({
      estaActivo: () => true,
      navegar: navegarMock,
      capturarSesion: capturarSesionMock,
      consumirDestino: () => "/app/perfil",
      tieneSesionActiva: () => true,
      obtenerMiPerfil: obtenerMiPerfilMock,
    });

    expect(toastErrorMock).toHaveBeenCalledTimes(1);
    expect(navegarMock).toHaveBeenCalledWith({
      to: "/app/perfil",
      replace: true,
    });
  });

  it("limpia borradores previos, ignora caché ['me'] vieja y envía a /onboarding a una cuenta Google nueva sin franja", async () => {
    const { queryClient } = await import("../app/query-client");
    const storage = new Map<string, string>([
      ["onboarding_grupo_edad_id", "grupo-viejo"],
      ["onboarding_grupo_edad_codigo", "embajadores"],
      ["semillas_google_nombre_sugerido", "Usuario Anterior"],
    ]);
    Object.defineProperty(globalThis, "localStorage", {
      value: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => {
          storage.set(key, value);
        },
        removeItem: (key: string) => {
          storage.delete(key);
        },
        clear: () => storage.clear(),
      },
      configurable: true,
    });

    // Simular caché ['me'] previa de una cuenta ya completada
    queryClient.setQueryData(["me"], {
      usuario: {
        id: "u-previo",
        rol: "usuario",
        proveedor: "google",
        nombre_visible: "Previo",
        correo: "previo@gmail.com",
      },
      perfil: {
        id: "p-previo",
        usuario_id: "u-previo",
        apodo: "Previo",
        grupo_edad_id: "grupo-previo",
        clave_avatar: "2",
        url_avatar: null,
      },
    });

    const navegarMock = mock(() => undefined);
    const migrarMock = mock(async () => ({
      estado: "sin-pendiente" as const,
      eventosMigrados: 0,
      progresosMigrados: 0,
      perfilActualizado: false,
    }));
    const capturarSesionMock = mock(async () => ({
      session: {
        access_token: "oauth-token-nuevo",
        user: {
          id: "auth-nuevo",
          app_metadata: { provider: "google" },
          user_metadata: { full_name: "Evelin Nueva" },
          email: "nueva@gmail.com",
        },
      } as never,
      tipoCallback: null,
    }));
    const obtenerMiPerfilMock = mock(async () => ({
      usuario: {
        id: "u-nuevo",
        rol: "usuario",
        proveedor: "google",
        nombre_visible: "Evelin Nueva",
        correo: "nueva@gmail.com",
      },
      perfil: {
        id: "p-nuevo",
        usuario_id: "u-nuevo",
        apodo: "Evelin Nueva",
        grupo_edad_id: null,
        clave_avatar: null,
        url_avatar: null,
      },
    })) as never;

    await resolverRedireccionAuthCallback({
      estaActivo: () => true,
      navegar: navegarMock,
      capturarSesion: capturarSesionMock,
      migrarInvitado: migrarMock,
      consumirDestino: () => "/app",
      obtenerMiPerfil: obtenerMiPerfilMock,
    });

    expect(obtenerMiPerfilMock).toHaveBeenCalledTimes(1);
    expect(storage.has("onboarding_grupo_edad_id")).toBe(false);
    expect(storage.has("onboarding_grupo_edad_codigo")).toBe(false);
    expect(storage.get("semillas_google_nombre_sugerido")).toBe("Evelin Nueva");
    expect(navegarMock).toHaveBeenCalledWith({
      to: "/onboarding",
      replace: true,
    });
  });

  it("envía a /onboarding/customize cuando una cuenta existente tiene franja pero le falta avatar", async () => {
    const navegarMock = mock(() => undefined);
    const migrarMock = mock(async () => ({
      estado: "sin-pendiente" as const,
      eventosMigrados: 0,
      progresosMigrados: 0,
      perfilActualizado: false,
    }));
    const capturarSesionMock = mock(async () => ({
      session: {
        access_token: "oauth-token-inc",
        user: { id: "auth-inc", app_metadata: { provider: "facebook" }, user_metadata: {} },
      } as never,
      tipoCallback: null,
    }));
    const obtenerMiPerfilMock = mock(async () => ({
      usuario: {
        id: "u-inc",
        rol: "usuario",
        proveedor: "facebook",
        nombre_visible: "Mateo",
        correo: "mateo@ejemplo.com",
      },
      perfil: {
        id: "p-inc",
        usuario_id: "u-inc",
        apodo: "Mateo",
        grupo_edad_id: "grupo-1",
        clave_avatar: null,
        url_avatar: null,
      },
    })) as never;

    await resolverRedireccionAuthCallback({
      estaActivo: () => true,
      navegar: navegarMock,
      capturarSesion: capturarSesionMock,
      migrarInvitado: migrarMock,
      consumirDestino: () => "/app",
      obtenerMiPerfil: obtenerMiPerfilMock,
    });

    expect(navegarMock).toHaveBeenCalledWith({
      to: "/onboarding/customize",
      replace: true,
    });
  });
});
