import { describe, expect, it } from "bun:test";
import {
  extraerClaveStorageDesdeUrl,
  normalizarConfiguracionActividad,
  rehidratarReferenciasMultimediaActividades,
} from "./normalizar-configuracion";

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

describe("rehidratarReferenciasMultimediaActividades", () => {
  it("extrae bucket y clave desde URLs firmadas o públicas de Supabase Storage", () => {
    const firmada =
      "https://proj.supabase.co/storage/v1/object/sign/media/imagen/u1/abc-conejito.jpg?token=eyJabc";
    expect(extraerClaveStorageDesdeUrl(firmada)).toEqual({
      bucket: "media",
      clave: "imagen/u1/abc-conejito.jpg",
    });
  });

  it("convierte URL firmada expirada sin imagen_recurso_id en /media/:id/url + imagen_recurso_id", async () => {
    const recursoId = "31879d47-5aa4-4cf5-8622-6620263b7a13";
    const fakeDb = {
      from: () => ({
        select: () => ({
          in: () => ({
            eq: async () => ({
              data: [
                {
                  id: recursoId,
                  bucket_almacenamiento: "media",
                  clave_almacenamiento: "imagen/u1/abc-conejito.jpg",
                },
              ],
            }),
          }),
        }),
      }),
    };

    const [act] = await rehidratarReferenciasMultimediaActividades(fakeDb, [
      {
        id: "act-1",
        configuracion: {
          tipo: "rompecabezas",
          filas: 3,
          columnas: 3,
          imagen:
            "https://proj.supabase.co/storage/v1/object/sign/media/imagen/u1/abc-conejito.jpg?token=expired",
        },
      },
    ]);

    expect((act!.configuracion as Record<string, unknown>).imagen).toBe(`/media/${recursoId}/url`);
    expect((act!.configuracion as Record<string, unknown>).imagen_recurso_id).toBe(recursoId);
  });
});
