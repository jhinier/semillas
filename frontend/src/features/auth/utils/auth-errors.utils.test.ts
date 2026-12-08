import { describe, expect, it } from "bun:test";
import { obtenerMensajeError } from "./auth-errors.utils";

describe("obtenerMensajeError", () => {
  it("reemplaza mensajes vacíos o '{}' por un fallback legible", () => {
    expect(obtenerMensajeError("{}", "Error de recuperación")).toBe("Error de recuperación");
    expect(obtenerMensajeError({ message: "{}" }, "Error de recuperación")).toBe("Error de recuperación");
    expect(obtenerMensajeError("[object Object]", "Error de recuperación")).toBe("Error de recuperación");
  });

  it("traduce errores de límite de envío y enlaces expirados", () => {
    expect(obtenerMensajeError({ message: "{}", status: 429 })).toContain("Espera unos minutos");
    expect(obtenerMensajeError({ message: "Auth session missing!" })).toContain("expiró");
    expect(obtenerMensajeError("Unable to validate email address: invalid format")).toContain(
      "formato del correo",
    );
  });
});
