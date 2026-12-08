import { describe, expect, it } from "bun:test";
import { solicitarConfirmacion, solicitarTexto } from "./dialogo-confirmacion-global";

describe("solicitarConfirmacion", () => {
  it("resuelve de forma segura sin usar diálogos nativos cuando no hay DOM montado", async () => {
    const resultado = await solicitarConfirmacion({
      titulo: "Prueba",
      mensaje: "¿Continuar?",
    });
    expect(resultado).toBe(true);
  });
});

describe("solicitarTexto", () => {
  it("devuelve null de forma segura cuando no hay DOM montado", async () => {
    const resultado = await solicitarTexto({
      titulo: "Control parental",
      mensaje: "Ingresa el PIN",
      etiqueta: "PIN",
      tipo: "password",
    });
    expect(resultado).toBeNull();
  });
});
