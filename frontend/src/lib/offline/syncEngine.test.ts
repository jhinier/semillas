import { afterEach, describe, expect, it, mock, spyOn } from "bun:test";

import { sessionStorageApi } from "../../shared/api/session";
import { db } from "./db";
import { notificarFalloSincronizacion, pullCambios } from "./syncEngine";

afterEach(() => {
  mock.restore();
});

describe("notificarFalloSincronizacion", () => {
  it("emite un evento visible para la UI", () => {
    const ventana = new EventTarget();
    Object.defineProperty(globalThis, "window", {
      value: ventana,
      configurable: true,
    });

    const listener = mock((event: Event) => event);
    window.addEventListener("semillas:sync-error", listener as EventListener);

    notificarFalloSincronizacion("Sincronización fallida");

    expect(listener).toHaveBeenCalledTimes(1);
    const evento = listener.mock.calls[0]?.[0] as CustomEvent<{ mensaje: string }>;
    expect(evento.detail).toEqual({ mensaje: "Sincronización fallida" });

    window.removeEventListener("semillas:sync-error", listener as EventListener);
  });
});

describe("pullCambios (deduplicación y guardia de sesión)", () => {
  it("no dispara GET /sync/pull cuando no hay sesión activa", async () => {
    spyOn(sessionStorageApi, "getAccessToken").mockReturnValue(null);
    spyOn(sessionStorageApi, "getGuestUserId").mockReturnValue(null);
    spyOn(sessionStorageApi, "getGuestToken").mockReturnValue(null);

    const fetchMock = mock(async () => new Response(null, { status: 200 }));
    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      await pullCambios();
      expect(fetchMock).toHaveBeenCalledTimes(0);
    } finally {
      globalThis.fetch = fetchOriginal;
    }
  });

  it("deduplica llamadas concurrentes a GET /sync/pull en una sola solicitud en vuelo", async () => {
    spyOn(sessionStorageApi, "getAccessToken").mockReturnValue("token-demo");
    spyOn(sessionStorageApi, "getAuthUserId").mockReturnValue("user-123");
    spyOn(sessionStorageApi, "getGuestUserId").mockReturnValue(null);
    spyOn(sessionStorageApi, "getGuestToken").mockReturnValue(null);
    spyOn(db.syncState, "get").mockResolvedValue(undefined);
    spyOn(db.eventosOutbox, "where").mockReturnValue({
      below: () => ({
        filter: () => ({
          count: async () => 0,
        }),
      }),
    } as never);
    spyOn(db, "transaction").mockImplementation((async (_mode: unknown, _tables: unknown, cb: () => Promise<void>) => {
      await cb();
    }) as never);
    spyOn(db.syncState, "put").mockResolvedValue("usuario:user-123" as never);

    let resolverFetch!: (resp: Response) => void;
    const fetchMock = mock(
      () =>
        new Promise<Response>((resolve) => {
          resolverFetch = resolve;
        }),
    );
    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      const p1 = pullCambios();
      const p2 = pullCambios();

      await new Promise((r) => setTimeout(r, 10));
      expect(fetchMock).toHaveBeenCalledTimes(1);

      resolverFetch(
        new Response(
          JSON.stringify({
            exito: true,
            datos: {
              timestamp_servidor: "2026-12-18T17:00:00.000Z",
              progreso: { temas: [], actividades: [] },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

      await Promise.all([p1, p2]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.fetch = fetchOriginal;
    }
  });
});
