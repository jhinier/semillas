import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";
import { db } from "@/lib/offline/db";
import * as userScope from "@/lib/offline/user-scope";
import { obtenerMiPerfil } from "./profile.api";

const perfilLocal = {
  localId: "perfil-local-1",
  serverId: "perfil-1",
  usuarioId: "usuario-1",
  usuarioRol: "usuario",
  usuarioProveedor: "correo",
  usuarioNombreVisible: "Semillero",
  usuarioCorreo: "semillero@example.com",
  apodo: "Semillero",
  grupoEdadId: "grupo-1",
  urlAvatar: null,
  claveAvatar: "1",
  prefiereAudio: false,
  tamanoTextoPreferido: "mediano",
  createdAt: "2026-07-13T00:00:00.000Z",
  updatedAt: "2026-07-13T00:00:00.000Z",
  syncStatus: "synced" as const,
  scopeId: "usuario:usuario-1",
};

const firstPerfil = mock(async () => perfilLocal);
const equalsScope = mock(() => ({ first: firstPerfil }));
let whereSpy: ReturnType<typeof spyOn> | null = null;
let scopeSpy: ReturnType<typeof spyOn> | null = null;

beforeEach(() => {
  firstPerfil.mockClear();
  equalsScope.mockClear();
  whereSpy = spyOn(db.perfil, "where").mockReturnValue({ equals: equalsScope } as never);
  scopeSpy = spyOn(userScope, "obtenerScopeOffline").mockResolvedValue("usuario:usuario-1");
  Object.defineProperty(globalThis.navigator, "onLine", {
    configurable: true,
    value: false,
  });
});

afterEach(() => {
  whereSpy?.mockRestore();
  scopeSpy?.mockRestore();
});

describe("obtenerMiPerfil", () => {
  it("restaura el perfil persistido sin realizar una petición cuando no hay conexión", async () => {
    const respuesta = await obtenerMiPerfil();

    expect(whereSpy).toHaveBeenCalledWith("scopeId");
    expect(equalsScope).toHaveBeenCalledWith("usuario:usuario-1");
    expect(respuesta.perfil.apodo).toBe("Semillero");
    expect(respuesta.usuario.id).toBe("usuario-1");
  });
});
