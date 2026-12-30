import { describe, expect, it, mock } from "bun:test";
import { ejecutarCierreSesionSeguro } from "./use-app-layout";

describe("ejecutarCierreSesionSeguro (logout sin 401 ni redirección OAuth)", () => {
  it("cancela queries, limpia sesión/redirect y navega a /login antes de cerrar sesión remota", async () => {
    const orden: string[] = [];
    const destinosNavegados: string[] = [];

    const cancelarQueries = mock(async () => {
      orden.push("cancelarQueries");
    });
    const limpiarDestinoPostAuth = mock(() => {
      orden.push("limpiarDestinoPostAuth");
    });
    const limpiarSesionLocal = mock(() => {
      orden.push("limpiarSesionLocal");
    });
    const navegarLogin = mock(async () => {
      orden.push("navegarLogin");
      destinosNavegados.push("/login");
    });
    const cerrarSesionRemota = mock(async () => {
      orden.push("cerrarSesionRemota");
    });

    await ejecutarCierreSesionSeguro({
      cancelarQueries,
      limpiarDestinoPostAuth,
      limpiarSesionLocal,
      navegarLogin,
      cerrarSesionRemota,
    });

    expect(orden).toEqual([
      "cancelarQueries",
      "limpiarDestinoPostAuth",
      "limpiarSesionLocal",
      "navegarLogin",
      "cerrarSesionRemota",
    ]);
    expect(destinosNavegados).toEqual(["/login"]);
    expect(destinosNavegados.some((url) => url.includes("facebook") || url.includes("google"))).toBe(
      false,
    );
  });

  it("limpia todas las claves de borrador de onboarding para evitar contaminación entre cuentas", async () => {
    const { sessionStorageApi } = await import("@/shared/api/session");
    const storage = new Map<string, string>([
      ["onboarding_grupo_edad_id", "grupo-1"],
      ["onboarding_grupo_edad_codigo", "exploradores"],
      ["semillas_google_nombre_sugerido", "Nombre Anterior"],
      ["otra_clave_no_relacionada", "conservar"],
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

    sessionStorageApi.clearOnboardingDraft();

    expect(storage.has("onboarding_grupo_edad_id")).toBe(false);
    expect(storage.has("onboarding_grupo_edad_codigo")).toBe(false);
    expect(storage.has("semillas_google_nombre_sugerido")).toBe(false);
    expect(storage.get("otra_clave_no_relacionada")).toBe("conservar");
  });
});
