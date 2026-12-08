import { describe, expect, it } from "bun:test";
import { normalizarConfiguracionActividad } from "./normalizar-configuracion";

describe("normalizarConfiguracionActividad", () => {
  it("devuelve el mismo objeto cuando ya es un objeto plano", () => {
    const cfg = { filas: 8, columnas: 8, palabras: ["AMOR", "GOZO"] };
    expect(normalizarConfiguracionActividad(cfg)).toEqual(cfg);
  });

  it("parsea una cadena JSON simple heredada", () => {
    const raw = '{"filas":8,"columnas":8,"palabras":["AMOR","GOZO","PAZ","FE"]}';
    expect(normalizarConfiguracionActividad(raw)).toEqual({
      filas: 8,
      columnas: 8,
      palabras: ["AMOR", "GOZO", "PAZ", "FE"],
    });
  });

  it("parsea una cadena doblemente serializada", () => {
    const inner = JSON.stringify({ filas: 8, palabras: ["FE"] });
    const doubly = JSON.stringify(inner);
    expect(normalizarConfiguracionActividad(doubly)).toEqual({
      filas: 8,
      palabras: ["FE"],
    });
  });

  it("devuelve {} ante null, undefined, JSON inválido o arreglos", () => {
    expect(normalizarConfiguracionActividad(null)).toEqual({});
    expect(normalizarConfiguracionActividad(undefined)).toEqual({});
    expect(normalizarConfiguracionActividad("")).toEqual({});
    expect(normalizarConfiguracionActividad("{invalido")).toEqual({});
    expect(normalizarConfiguracionActividad("[1,2,3]")).toEqual({});
    expect(normalizarConfiguracionActividad([1, 2])).toEqual({});
  });
});
