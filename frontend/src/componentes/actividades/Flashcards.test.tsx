import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import {
  Flashcards,
  obtenerClaseTextoFlashcard,
  obtenerDistribucionFlashcards,
} from "./Flashcards";
import { construirMazoFlashcards } from "./hooks/use-flashcards";
import { generarSopaDeLetras, normalizarPalabraSopa } from "./SopaLetrasLogica";
import { ActividadWrapper } from "@/features/crecer/componentes/actividad-wrapper";

function crearActividadBase(overrides: Record<string, unknown>) {
  return {
    id: "act-test-1",
    tema_id: "tema-1",
    paso_id: "paso-1",
    grupo_edad_id: "grupo-1",
    tipo_actividad_id: "tipo-1",
    titulo: "Conceptos clave de la Gracia",
    consigna: "Gira la tarjeta para descubrir la enseñanza.",
    orden: 1,
    xp_recompensa: 15,
    dificultad: "normal",
    limite_tiempo_seg: null,
    obligatorio: true,
    retroalimentacion: "¡Muy bien!",
    configuracion: {},
    tipo_actividad: {
      id: "tipo-1",
      codigo: "tarjetas_memoria",
      nombre: "Flashcards",
      descripcion: "Memoria",
      es_juego: true,
      activo: true,
      creado_en: "2026-01-01T00:00:00.000Z",
    },
    opciones: [],
    ...overrides,
  } as any;
}

describe("Flashcards y validación integral de las 13 actividades", () => {
  it("distribuye 6 tarjetas en cuadrícula equilibrada 3×2 (sin fila huérfana 4+2) y aumenta altura para textos largos", () => {
    const seisTarjetasLargas = Array.from({ length: 6 }, () => ({
      texto:
        "Otorgar el perdón al hijo menor tras pedir su herencia rompía las normas culturales de la época.",
    }));
    const dist = obtenerDistribucionFlashcards(seisTarjetasLargas);
    expect(dist.gridClass).toBe("grid-cols-2 sm:grid-cols-3");
    expect(dist.heightClass).toBe("h-44 sm:h-52");

    const cuatroCortas = Array.from({ length: 4 }, () => ({ texto: "Juan 3:16" }));
    const dist4 = obtenerDistribucionFlashcards(cuatroCortas);
    expect(dist4.gridClass).toBe("grid-cols-2 max-w-2xl mx-auto");
    expect(dist4.heightClass).toBe("h-36 sm:h-44");
  });

  it("escala progresivamente el tamaño de fuente según la longitud del texto de cada tarjeta", () => {
    expect(obtenerClaseTextoFlashcard("Dios es Amor")).toContain("text-sm");
    expect(
      obtenerClaseTextoFlashcard("El amor de Dios transforma nuestras relaciones diarias"),
    ).toContain("text-xs");
    expect(
      obtenerClaseTextoFlashcard(
        "Otorgar el perdón al hijo menor tras pedir su herencia rompía las normas culturales de su tiempo.",
      ),
    ).toContain("text-[11.5px]");
  });

  it("empareja tarjetas que comparten el mismo id string sin cuadruplicarlas y duplica tarjetas individuales", () => {
    const mazoPareado = construirMazoFlashcards(
      crearActividadBase({
        configuracion: {
          pares: [
            { id: "par-gracia", texto: "Gracia" },
            { id: "par-gracia", texto: "Favor inmerecido de Dios" },
            { id: "par-fe", texto: "Fe" },
            { id: "par-fe", texto: "Certeza de lo que se espera" },
          ],
        },
      }),
    );
    expect(mazoPareado).toHaveLength(4);
    expect(new Set(mazoPareado.map((c) => c.parId)).size).toBe(2);

    const mazoUnico = construirMazoFlashcards(
      crearActividadBase({
        configuracion: {
          pares: [
            { id: "tarjeta-1", texto: "Perdón" },
            { id: "tarjeta-2", texto: "Misericordia" },
            { id: "tarjeta-3", texto: "Compasión" },
          ],
        },
      }),
    );
    expect(mazoUnico).toHaveLength(6);
    expect(new Set(mazoUnico.map((c) => c.parId)).size).toBe(3);
  });

  it("normaliza tildes en Sopa de Letras conservando la Ñ y coloca palabras acentuadas correctamente", () => {
    expect(normalizarPalabraSopa("Jesús")).toBe("JESUS");
    expect(normalizarPalabraSopa("Oración")).toBe("ORACION");
    expect(normalizarPalabraSopa("Niño")).toBe("NIÑO");

    const { palabrasColocadas } = generarSopaDeLetras(["Jesús", "Oración", "Gracia"], 10, 10);
    expect(palabrasColocadas).toEqual(expect.arrayContaining(["ORACION", "GRACIA", "JESUS"]));
  });

  it("renderiza sin errores los 13 tipos canónicos de actividad en ActividadWrapper", () => {
    const casos: Array<{ codigo: string; configuracion: Record<string, unknown>; opciones?: any[] }> = [
      {
        codigo: "cuestionario",
        configuracion: { opciones: [{ id: "1", texto: "Respuesta A", correcta: true }, { id: "2", texto: "Respuesta B", correcta: false }] },
        opciones: [{ id: "op1", etiqueta: "A", texto: "Respuesta A", correcta: true, orden: 1 }, { id: "op2", etiqueta: "B", texto: "Respuesta B", correcta: false, orden: 2 }],
      },
      {
        codigo: "verdadero_falso",
        configuracion: { afirmaciones: [{ texto: "Dios es fiel", es_verdadero: true }, { texto: "Dios olvida", es_verdadero: false }] },
      },
      {
        codigo: "completar_versiculo",
        configuracion: { frase: "Dios es __", respuesta: "amor", opciones: ["amor", "temor"] },
      },
      {
        codigo: "relacionar_pares",
        configuracion: { pares: [{ izquierda: "Padre", derecha: "Creador" }, { izquierda: "Hijo", derecha: "Salvador" }] },
      },
      {
        codigo: "tarjetas_memoria",
        configuracion: { pares: [{ id: "t1", texto: "Gracia" }, { id: "t2", texto: "Paz" }] },
      },
      {
        codigo: "sopa_letras",
        configuracion: { palabras: ["Jesús", "Amor"], filas: 8, columnas: 8 },
      },
      {
        codigo: "arrastrar_soltar",
        configuracion: { items: ["Orar", "Agradecer"] },
      },
      {
        codigo: "rompecabezas",
        configuracion: { imagen: "https://example.com/img.png", filas: 2, columnas: 2 },
      },
      {
        codigo: "aventura_decisiones",
        configuracion: { escenas: [{ texto: "Escena 1", opciones: [{ texto: "Ayudar", correcta: true }, { texto: "Ignorar", correcta: false }] }] },
      },
      {
        codigo: "manualidad",
        configuracion: { materiales: ["Papel"], pasos: ["Doblar el papel"] },
      },
      {
        codigo: "actividad_audio",
        configuracion: { audio_url: "https://example.com/audio.mp3", pregunta: "¿Qué escuchaste?", opciones: [{ texto: "Amor", correcta: true }, { texto: "Ruido", correcta: false }] },
      },
      {
        codigo: "actividad_video",
        configuracion: { video_url: "https://youtube.com/shorts/abc12345", pregunta: "¿Qué viste?", opciones: ["Fe", "Duda"], respuesta_correcta: 0 },
      },
      {
        codigo: "cancion",
        configuracion: { audio_url: "https://example.com/song.mp3", letra: ["Alabaré a Dios"], acciones: ["Aplaudir"] },
      },
    ];

    for (const caso of casos) {
      const html = renderToStaticMarkup(
        <ActividadWrapper
          actividad={crearActividadBase({
            id: `act-${caso.codigo}`,
            configuracion: caso.configuracion,
            opciones: caso.opciones ?? [],
            tipo_actividad: {
              id: `tipo-${caso.codigo}`,
              codigo: caso.codigo,
              nombre: caso.codigo,
              descripcion: null,
              es_juego: true,
              activo: true,
              creado_en: "2026-01-01T00:00:00.000Z",
            },
          })}
          onComplete={() => undefined}
          mode="preview"
        />,
      );
      expect(html.length).toBeGreaterThan(50);
    }

    const flashHtml = renderToStaticMarkup(
      <Flashcards
        actividad={crearActividadBase({
          configuracion: {
            pares: [
              { id: "1", texto: "Concepto 1" },
              { id: "2", texto: "Concepto 2" },
              { id: "3", texto: "Concepto 3" },
            ],
          },
        })}
        onComplete={() => undefined}
      />,
    );
    expect(flashHtml).toContain("Pares descubiertos:");
  });
});
