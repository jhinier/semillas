import { describe, expect, it } from "bun:test";
import { normalizarOpcionesAudio } from "./ActividadAudio";

describe("normalizarOpcionesAudio", () => {
  it("soporta arreglos de strings usando respuesta_correcta por índice", () => {
    const opciones = normalizarOpcionesAudio(
      ["Dios me cuida", "Dios está lejos", "Dios no escucha"],
      0,
    );

    expect(opciones).toEqual([
      { id: "0", texto: "Dios me cuida", correcta: true },
      { id: "1", texto: "Dios está lejos", correcta: false },
      { id: "2", texto: "Dios no escucha", correcta: false },
    ]);
  });

  it("respeta la bandera explícita correcta en objetos aunque el orden varíe (NADA vs pecados)", () => {
    const opciones = normalizarOpcionesAudio(
      [
        { id: "op-nada", texto: "NADA", correcta: false },
        { id: "op-pecados", texto: "pecados", correcta: true },
      ],
      0,
    );

    expect(opciones[0]).toEqual({ id: "op-nada", texto: "NADA", correcta: false });
    expect(opciones[1]).toEqual({ id: "op-pecados", texto: "pecados", correcta: true });
  });
});
