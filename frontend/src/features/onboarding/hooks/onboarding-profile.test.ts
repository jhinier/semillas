import { describe, expect, it } from "bun:test";
import type { GrupoEdad, Perfil } from "@/shared/api/api";
import { obtenerClaveAvatarPerfil, resolverAvatar } from "@/shared/constants/avatares";
import { construirPayloadOnboarding } from "./use-customize-page";
import { resolverIdGrupoEdad } from "./use-onboarding-page";

const GRUPOS_MOCK: GrupoEdad[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    codigo: "semillas",
    nombre: "Semillas",
    edad_minima: 5,
    edad_maxima: 8,
    descripcion: null,
    orden: 1,
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    codigo: "exploradores",
    nombre: "Exploradores",
    edad_minima: 9,
    edad_maxima: 12,
    descripcion: null,
    orden: 2,
  },
  {
    id: "33333333-3333-4333-8333-333333333333",
    codigo: "embajadores",
    nombre: "Embajadores",
    edad_minima: 13,
    edad_maxima: 17,
    descripcion: null,
    orden: 3,
  },
];

describe("Onboarding: avatar y franja de edad", () => {
  it("envía el avatar seleccionado (distinto al primero) como clave_avatar sin sobrescribir con avatar 1", () => {
    const payload = construirPayloadOnboarding({
      nickname: "  Mateo  ",
      selectedAvatar: 4,
      grupoEdadGuardado: "22222222-2222-4222-8222-222222222222",
      gruposEdad: GRUPOS_MOCK,
    });

    expect(payload).toEqual({
      apodo: "Mateo",
      clave_avatar: "4",
      url_avatar: null,
      grupo_edad_id: "22222222-2222-4222-8222-222222222222",
    });

    const perfilGuardado: Perfil = {
      id: "perfil-1",
      usuario_id: "usuario-1",
      apodo: payload.apodo ?? "Mateo",
      grupo_edad_id: payload.grupo_edad_id ?? null,
      clave_avatar: payload.clave_avatar ?? null,
      url_avatar: "https://lh3.googleusercontent.com/foto-externa",
      tamano_texto_preferido: "mediano",
      prefiere_audio: true,
    };

    // Aunque el perfil traiga url_avatar de Google, clave_avatar elegida tiene prioridad
    const claveResuelta = obtenerClaveAvatarPerfil(perfilGuardado);
    expect(claveResuelta).toBe("4");
    expect(claveResuelta).not.toBe("1");
    expect(resolverAvatar(claveResuelta)).toBe(resolverAvatar("4"));

    // Si clave_avatar no está definida, cae al url_avatar o a "1"
    expect(obtenerClaveAvatarPerfil({ clave_avatar: null, url_avatar: "https://cdn.example/a.png" })).toBe(
      "https://cdn.example/a.png",
    );
    expect(obtenerClaveAvatarPerfil({ clave_avatar: null, url_avatar: null })).toBe("1");
  });

  it("resuelve el código fallback ('exploradores') al UUID real del catálogo para no perder la franja de edad", () => {
    expect(resolverIdGrupoEdad("exploradores", GRUPOS_MOCK)).toBe(
      "22222222-2222-4222-8222-222222222222",
    );

    const payload = construirPayloadOnboarding({
      nickname: "Lucas",
      selectedAvatar: 6,
      grupoEdadGuardado: "exploradores",
      grupoEdadCodigoGuardado: "exploradores",
      gruposEdad: GRUPOS_MOCK,
    });

    expect(payload.grupo_edad_id).toBe("22222222-2222-4222-8222-222222222222");
    expect(payload.clave_avatar).toBe("6");
  });

  it("preserva la franja ya existente en el perfil si localStorage estaba vacío y nunca envía null", () => {
    const payloadConPerfil = construirPayloadOnboarding({
      nickname: "Sofía",
      selectedAvatar: 5,
      grupoEdadGuardado: "",
      gruposEdad: GRUPOS_MOCK,
      perfilActual: {
        id: "perfil-2",
        usuario_id: "usuario-2",
        apodo: "Sofía",
        grupo_edad_id: "33333333-3333-4333-8333-333333333333",
        clave_avatar: "1",
        url_avatar: null,
        tamano_texto_preferido: "mediano",
        prefiere_audio: true,
      },
    });

    expect(payloadConPerfil.grupo_edad_id).toBe("33333333-3333-4333-8333-333333333333");

    const payloadSinCatalogo = construirPayloadOnboarding({
      nickname: "Sofía",
      selectedAvatar: 5,
      grupoEdadGuardado: "semillas",
      gruposEdad: [],
    });

    expect("grupo_edad_id" in payloadSinCatalogo).toBe(false);
  });

  it("cumple RS-03: el payload de onboarding nunca incluye edad numérica ni fecha de nacimiento", () => {
    const payload = construirPayloadOnboarding({
      nickname: "Juancito",
      selectedAvatar: 8,
      grupoEdadGuardado: "22222222-2222-4222-8222-222222222222",
      gruposEdad: GRUPOS_MOCK,
    });

    expect(Object.keys(payload).sort()).toEqual([
      "apodo",
      "clave_avatar",
      "grupo_edad_id",
      "url_avatar",
    ]);
    expect("edad" in payload).toBe(false);
    expect("fecha_nacimiento" in payload).toBe(false);
  });
});
