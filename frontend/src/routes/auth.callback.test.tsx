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
});
