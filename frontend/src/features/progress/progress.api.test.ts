import { describe, expect, it, mock } from "bun:test";
import { enviarEventosProgreso, normalizarProgresoResumen } from "./progress.api";

describe("normalizarProgresoResumen", () => {
  it("conserva el progreso descargado dentro del contrato de temas y convierte porcentajes numéricos de Postgres", () => {
    const progreso = normalizarProgresoResumen({
      progresos_tema: [
        {
          usuario_id: "usuario-1",
          tema_id: "tema-descargado",
          estado: "en_progreso",
          porcentaje: "83.00" as unknown as number,
          iniciado_en: "2026-07-13T00:00:00.000Z",
          completado_en: null,
          ultimo_paso_id: "paso-5",
          actualizado_en: "2026-07-13T00:00:00.000Z",
        },
        {
          usuario_id: "usuario-1",
          tema_id: "tema-completado",
          estado: "completado",
          porcentaje: "100.00" as unknown as number,
          iniciado_en: "2026-07-13T00:00:00.000Z",
          completado_en: "2026-07-13T00:10:00.000Z",
          ultimo_paso_id: "paso-6",
          actualizado_en: "2026-07-13T00:10:00.000Z",
        },
      ],
      progresos_actividad: [],
    });

    expect(progreso.progresos_tema[0]).toEqual({
      tema_id: "tema-descargado",
      estado: "en_progreso",
      porcentaje: 83,
      iniciado_en: "2026-07-13T00:00:00.000Z",
      completado_en: null,
      ultimo_paso_id: "paso-5",
    });

    expect(progreso.progresos_tema[1]).toEqual({
      tema_id: "tema-completado",
      estado: "completado",
      porcentaje: 100,
      iniciado_en: "2026-07-13T00:00:00.000Z",
      completado_en: "2026-07-13T00:10:00.000Z",
      ultimo_paso_id: "paso-6",
    });
  });

  it("propaga el error cuando POST /progreso/eventos falla con HTTP 500 en lugar de simular éxito", async () => {
    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = mock(async () =>
      new Response(JSON.stringify({ exito: false, error: "Error interno del servidor" }), {
        status: 500,
        headers: { "content-type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    try {
      await expect(
        enviarEventosProgreso([
          {
            evento_id_cliente: "550e8400-e29b-41d4-a716-446655440099",
            tipo_evento: "tema_completado",
            tema_id: "47a2e22f-86da-466f-92ff-1847d85de609",
            ocurrido_en_cliente: new Date().toISOString(),
          },
        ]),
      ).rejects.toThrow("Error interno del servidor");
    } finally {
      globalThis.fetch = fetchOriginal;
    }
  });
});
