import { describe, expect, it } from "bun:test";
import {
  REGLAS_NIVEL_DEFAULT,
  crearGamificacionOffline,
} from "./gamification.utils";

describe("API de gamificación", () => {
  it("mantiene un resumen offline sin catálogo inventado", () => {
    expect(crearGamificacionOffline()).toEqual({
      nivel: {
        usuario_id: "local",
        xp_total: 0,
        numero_nivel: 1,
        nombre_nivel: "Brote",
      },
      logros: [],
      catalogo_logros: [],
      reglas_nivel: REGLAS_NIVEL_DEFAULT,
      racha: { actual: 0, mejor: 0 },
      pendientes_reclamar: 0,
    });
  });
});
