import { describe, expect, it } from "bun:test";
import type { Actividad } from "@/shared/api/api";
import { esActividadCompletable, normalizarConfiguracionActividadRaw } from "./actividad-config";

function crearActividadBase(codigo: string, configuracion: unknown, opciones: Actividad["opciones"] = []): Actividad {
  return {
    id: "act-1",
    tema_id: "tema-1",
    paso_id: "paso-1",
    grupo_edad_id: "grupo-1",
    tipo_actividad_id: "tipo-1",
    titulo: "Actividad de prueba",
    consigna: "Realiza la actividad",
    orden: 1,
    xp_recompensa: 20,
    dificultad: "facil",
    limite_tiempo_seg: null,
    obligatorio: true,
    retroalimentacion: null,
    configuracion: configuracion as Record<string, unknown>,
    tipo_actividad: {
      id: "tipo-1",
      codigo,
      nombre: codigo,
      descripcion: null,
      es_juego: true,
      activo: true,
    },
    opciones,
  };
}

describe("normalizarConfiguracionActividadRaw", () => {
  it("parsea cadenas JSON heredadas y devuelve objeto plano", () => {
    const raw = '{"filas":8,"columnas":8,"palabras":["AMOR","GOZO","PAZ","FE"]}';
    expect(normalizarConfiguracionActividadRaw(raw)).toEqual({
      filas: 8,
      columnas: 8,
      palabras: ["AMOR", "GOZO", "PAZ", "FE"],
    });
  });

  it("devuelve objeto vacío cuando la configuración es inválida o nula", () => {
    expect(normalizarConfiguracionActividadRaw("{roto")).toEqual({});
    expect(normalizarConfiguracionActividadRaw(null)).toEqual({});
    expect(normalizarConfiguracionActividadRaw([1, 2])).toEqual({});
  });
});

describe("esActividadCompletable", () => {
  it("reconoce sopa_letras válida incluso con configuracion como string JSON", () => {
    const act = crearActividadBase("sopa_letras", '{"filas":8,"columnas":8,"palabras":["AMOR","FE"]}');
    expect(esActividadCompletable(act)).toBe(true);
  });

  it("marca sopa_letras sin palabras o aventura_decisiones sin escenas como no completable", () => {
    expect(esActividadCompletable(crearActividadBase("sopa_letras", {}))).toBe(false);
    expect(esActividadCompletable(crearActividadBase("aventura_decisiones", { escenas: [] }))).toBe(false);
    expect(esActividadCompletable(crearActividadBase("completar_versiculo", {}))).toBe(false);
  });

  it("acepta completar_versiculo con frase + hueco ____", () => {
    const act = crearActividadBase("completar_versiculo", {
      frase: "Ama a tu ____ como a ti mismo",
      opciones: ["prójimo", "camino"],
      respuesta: "prójimo",
    });
    expect(esActividadCompletable(act)).toBe(true);
  });
});
