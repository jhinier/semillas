import { beforeEach, describe, expect, it } from "bun:test";
import "@/shared/config/zod-init";
import { z } from "zod";
import type { Tema } from "@/shared/api/api";
import { guardarFavoritos, leerFavoritos, mapearTema } from "./temas-favorites.utils";

const TEMA_AMOR: Tema = {
  id: "47a2e22f-86da-466f-92ff-1847d85de609",
  slug: "el-amor-de-dios",
  titulo: "El Amor de Dios",
  resumen: "Un recorrido tierno y alegre.",
  objetivo: "Conocer el amor de Dios.",
  portada_recurso_id: null,
  version_biblica_id: null,
  publicado_en: "2026-10-01T00:00:00.000Z",
  minutos_estimados: 20,
  xp_recompensa: 150,
  estado: "publicado",
  version_contenido: 1,
  senda_id: "senda-padre",
  senda: {
    id: "senda-padre",
    codigo: "padre",
    nombre: "Senda del Padre",
    descripcion: null,
    color_hex: "#3D8BD4",
    nombre_icono: null,
    orden: 1,
  },
  portada_recurso: null,
};

const TEMA_PARABOLAS: Tema = {
  id: "fc54e07e-6ed2-4541-909d-041cfc679b81",
  slug: "jesus-ensena-con-parabolas",
  titulo: "Jesús enseña con parábolas",
  resumen: "Jesús usa parábolas para enseñar verdades profundas.",
  objetivo: "Entender las parábolas de Jesús.",
  portada_recurso_id: null,
  version_biblica_id: null,
  publicado_en: "2026-10-01T00:00:00.000Z",
  minutos_estimados: 20,
  xp_recompensa: 150,
  estado: "publicado",
  version_contenido: 1,
  senda_id: "senda-hijo",
  senda: {
    id: "senda-hijo",
    codigo: "hijo",
    nombre: "Senda del Hijo",
    descripcion: null,
    color_hex: "#E9A23B",
    nombre_icono: null,
    orden: 2,
  },
  portada_recurso: null,
};

describe("temas-favorites.utils y filtros de temas", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
        removeItem: (key: string) => store.delete(key),
        clear: () => store.clear(),
      },
      configurable: true,
    });
  });

  it("refleja 100% completado para El Amor de Dios y Jesús enseña con parábolas y actualiza contadores/favoritos", () => {
    const amorCompletado = mapearTema(TEMA_AMOR, 100, "completado");
    const parabolasCompletado = mapearTema(TEMA_PARABOLAS, 100, "completado");
    const parabolasEnProgreso = mapearTema(TEMA_PARABOLAS, 0, "en_progreso");

    expect(amorCompletado.estado).toBe("completada");
    expect(amorCompletado.progreso).toBe(100);
    expect(parabolasCompletado.estado).toBe("completada");
    expect(parabolasCompletado.progreso).toBe(100);
    expect(parabolasEnProgreso.estado).toBe("enProgreso");

    guardarFavoritos({ [TEMA_AMOR.slug]: true });
    const favs = leerFavoritos();
    expect(favs[TEMA_AMOR.slug]).toBe(true);
    expect(favs[TEMA_PARABOLAS.slug]).toBeUndefined();

    const lista = [
      { ...amorCompletado, favorito: favs[TEMA_AMOR.slug] ?? false },
      { ...parabolasEnProgreso, favorito: favs[TEMA_PARABOLAS.slug] ?? false },
    ];

    expect(lista.filter((t) => t.estado === "completada")).toHaveLength(1);
    expect(lista.filter((t) => t.estado === "enProgreso")).toHaveLength(1);
    expect(lista.filter((t) => t.favorito)).toHaveLength(1);
  });

  it("zod-init configura jitless=true antes de crear esquemas para cumplir CSP script-src 'self'", () => {
    expect(z.config().jitless).toBe(true);
  });
});
