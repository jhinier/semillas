import { describe, expect, it } from "bun:test";
import {
  actualizarLogroAdminSchema,
  adminLogrosListSchema,
  crearLogroAdminSchema,
  criteriosLogro,
} from "./admin-logros.schemas";

describe("schemas administrativos de logros", () => {
  it("valida la creación con criterio permitido", () => {
    const parsed = crearLogroAdminSchema.parse({
      codigo: "primer-tema",
      nombre: "Primer paso",
      descripcion: "Completaste tu primer tema",
      url_icono: "https://cdn.example.com/medios/logros/primer-tema.png",
      bono_xp: 30,
      codigo_criterio: "temas_completados",
      valor_criterio: 1,
    });
    expect(parsed.codigo).toBe("primer-tema");
    expect(parsed.codigo_criterio).toBe("temas_completados");
  });

  it("normaliza bono_xp y url_icono opcionales", () => {
    const parsed = crearLogroAdminSchema.parse({
      codigo: "racha-3",
      nombre: "Tres dias seguidos",
      codigo_criterio: "dias_racha",
      valor_criterio: 3,
    });
    expect(parsed.bono_xp).toBe(0);
    expect(parsed.descripcion).toBeUndefined();
    expect(parsed.url_icono).toBeUndefined();
  });

  it("rechaza un código con caracteres no permitidos", () => {
    const resultado = crearLogroAdminSchema.safeParse({
      codigo: "Primer Tema!",
      nombre: "Nombre valido",
      codigo_criterio: "temas_completados",
      valor_criterio: 1,
    });
    expect(resultado.success).toBe(false);
  });

  it("rechaza un criterio fuera del conjunto permitido", () => {
    const resultado = crearLogroAdminSchema.safeParse({
      codigo: "nivel-5",
      nombre: "Nivel cinco",
      codigo_criterio: "nivel_alcanzado",
      valor_criterio: 5,
    });
    expect(resultado.success).toBe(false);
  });

  it("rechaza una actualización vacía", () => {
    expect(actualizarLogroAdminSchema.safeParse({}).success).toBe(false);
  });

  it("permite actualización parcial", () => {
    const parsed = actualizarLogroAdminSchema.parse({ bono_xp: 60 });
    expect(parsed.bono_xp).toBe(60);
  });

  it("interpreta query string con coerción de números", () => {
    const parsed = adminLogrosListSchema.parse({
      estado: "activo",
      limit: "10",
      offset: "0",
      criterio: "actividades_completadas",
    });
    expect(parsed.limit).toBe(10);
    expect(parsed.offset).toBe(0);
    expect(parsed.criterio).toBe("actividades_completadas");
  });

  it("acepta rutas internas /media/:id/url, presets canónicos y normaliza cadenas vacías", () => {
    const conMedia = crearLogroAdminSchema.parse({
      codigo: "medalla-media",
      nombre: "Medalla personalizada",
      url_icono: "/media/7c6af2d3-b97f-4449-907b-4920366c9632/url",
      codigo_criterio: "actividades_completadas",
      valor_criterio: 5,
    });
    expect(conMedia.url_icono).toBe("/media/7c6af2d3-b97f-4449-907b-4920366c9632/url");

    const conPreset = crearLogroAdminSchema.parse({
      codigo: "medalla-preset",
      nombre: "Estrella brillante",
      url_icono: "preset:estrella",
      codigo_criterio: "temas_completados",
      valor_criterio: 2,
    });
    expect(conPreset.url_icono).toBe("preset:estrella");

    const conVacioCrear = crearLogroAdminSchema.parse({
      codigo: "medalla-vacia",
      nombre: "Sin icono",
      url_icono: "   ",
      codigo_criterio: "dias_racha",
      valor_criterio: 3,
    });
    expect(conVacioCrear.url_icono).toBeUndefined();

    const conVacioActualizar = actualizarLogroAdminSchema.parse({ url_icono: "   " });
    expect(conVacioActualizar.url_icono).toBeNull();
  });

  it("rechaza referencias de icono inseguras o sin esquema válido", () => {
    expect(
      crearLogroAdminSchema.safeParse({
        codigo: "medalla-xss",
        nombre: "Inválida",
        url_icono: "javascript:alert(1)",
        codigo_criterio: "temas_completados",
        valor_criterio: 1,
      }).success,
    ).toBe(false);

    expect(
      actualizarLogroAdminSchema.safeParse({
        url_icono: "sin-esquema-valido",
      }).success,
    ).toBe(false);
  });

  it("expone los criterios soportados", () => {
    expect(criteriosLogro).toContain("temas_completados");
    expect(criteriosLogro).toContain("actividades_completadas");
    expect(criteriosLogro).toContain("dias_racha");
    expect(criteriosLogro).toHaveLength(3);
  });
});