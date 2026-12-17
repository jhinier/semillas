import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { peticion, RUTAS_API } from "./api";
import { sessionStorageApi } from "./session";

function crearAlmacenMemoria(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe("peticion - headers de autenticación para vincular cuenta", () => {
  const originalFetch = globalThis.fetch;
  const originalLocalStorage = globalThis.localStorage;
  let capturedHeaders: Record<string, string> | null = null;

  beforeEach(() => {
    capturedHeaders = null;
    Object.defineProperty(globalThis, "localStorage", {
      value: crearAlmacenMemoria(),
      configurable: true,
      writable: true,
    });
    sessionStorageApi.clearAllSession();
    sessionStorageApi.clearLoggedOutFlag();
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response(JSON.stringify({ exito: true, datos: { ok: true } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.defineProperty(globalThis, "localStorage", {
      value: originalLocalStorage,
      configurable: true,
      writable: true,
    });
  });

  it("envía Authorization y headers de invitado juntos en POST /perfil/vincular-cuenta", async () => {
    sessionStorageApi.setAccessToken("jwt-correo-123");
    sessionStorageApi.setGuestUserId("guest-uuid-1");
    sessionStorageApi.setGuestToken("guest-secret-1");

    await peticion(RUTAS_API.PERFIL.VINCULAR_CUENTA, { metodo: "POST" });

    expect(capturedHeaders?.["Authorization"]).toBe("Bearer jwt-correo-123");
    expect(capturedHeaders?.["X-Guest-User-Id"]).toBe("guest-uuid-1");
    expect(capturedHeaders?.["X-Guest-Token"]).toBe("guest-secret-1");
  });

  it("no adjunta headers de invitado incompletos en /perfil/vincular-cuenta si falta el token", async () => {
    sessionStorageApi.setAccessToken("jwt-correo-123");
    sessionStorageApi.setGuestUserId("guest-huerfano");

    await peticion(RUTAS_API.PERFIL.VINCULAR_CUENTA, { metodo: "POST" });

    expect(capturedHeaders?.["Authorization"]).toBe("Bearer jwt-correo-123");
    expect(capturedHeaders?.["X-Guest-User-Id"]).toBeUndefined();
    expect(capturedHeaders?.["X-Guest-Token"]).toBeUndefined();
  });

  it("envía solo Authorization en rutas normales cuando existe token", async () => {
    sessionStorageApi.setAccessToken("jwt-correo-123");
    sessionStorageApi.setGuestUserId("guest-uuid-1");
    sessionStorageApi.setGuestToken("guest-secret-1");

    await peticion("/perfil");

    expect(capturedHeaders?.["Authorization"]).toBe("Bearer jwt-correo-123");
    expect(capturedHeaders?.["X-Guest-User-Id"]).toBeUndefined();
    expect(capturedHeaders?.["X-Guest-Token"]).toBeUndefined();
  });
});
