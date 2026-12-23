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
});
