import { describe, expect, it } from "bun:test";

import { esApodoIncompleto, obtenerRutaPostLogin, tieneAvatarSeleccionado } from "./post-login";

describe("obtenerRutaPostLogin", () => {
  it("manda a administracion si el usuario tiene rol administrador", () => {
    expect(
      obtenerRutaPostLogin(
        {
          id: "perfil-1",
          usuario_id: "usuario-1",
          apodo: "Admin",
          grupo_edad_id: null,
          url_avatar: null,
          clave_avatar: null,
          prefiere_audio: false,
          tamano_texto_preferido: "mediano",
        },
        {
          id: "usuario-1",
          rol: "administrador",
          proveedor: "correo",
          nombre_visible: "Admin",
          correo: "admin@correo.com",
        },
      ),
    ).toBe("/admin");
  });

  it("manda al onboarding si es un usuario nuevo de Google/Facebook sin franja aunque tenga nombre del proveedor", () => {
    expect(
      obtenerRutaPostLogin(
        {
          id: "perfil-1",
          usuario_id: "usuario-1",
          apodo: "Evelin Lisbet",
          grupo_edad_id: null,
          url_avatar: null,
          clave_avatar: null,
          prefiere_audio: false,
          tamano_texto_preferido: "mediano",
        },
        {
          id: "usuario-1",
          rol: "usuario",
          proveedor: "google",
          nombre_visible: "Evelin Lisbet",
          correo: "evelin@gmail.com",
        },
      ),
    ).toBe("/onboarding");
  });

  it("manda a customize si ya hay franja pero falta apodo o tiene apodo por defecto / correo", () => {
    expect(
      obtenerRutaPostLogin({
        id: "perfil-1",
        usuario_id: "usuario-1",
        apodo: "",
        grupo_edad_id: "grupo-1",
        url_avatar: null,
        clave_avatar: "2",
        prefiere_audio: false,
        tamano_texto_preferido: "mediano",
      }),
    ).toBe("/onboarding/customize");

    expect(
      obtenerRutaPostLogin({
        id: "perfil-1",
        usuario_id: "usuario-1",
        apodo: "Semillero",
        grupo_edad_id: "grupo-1",
        url_avatar: null,
        clave_avatar: "2",
        prefiere_audio: false,
        tamano_texto_preferido: "mediano",
      }),
    ).toBe("/onboarding/customize");

    expect(
      obtenerRutaPostLogin(
        {
          id: "perfil-1",
          usuario_id: "usuario-1",
          apodo: "nuevo@correo.com",
          grupo_edad_id: "grupo-1",
          url_avatar: null,
          clave_avatar: "2",
          prefiere_audio: false,
          tamano_texto_preferido: "mediano",
        },
        {
          id: "usuario-1",
          rol: "usuario",
          proveedor: "correo",
          nombre_visible: "nuevo@correo.com",
          correo: "nuevo@correo.com",
        },
      ),
    ).toBe("/onboarding/customize");
  });

  it("manda a customize si la cuenta existente tiene franja y apodo pero falta avatar", () => {
    expect(
      obtenerRutaPostLogin({
        id: "perfil-1",
        usuario_id: "usuario-1",
        apodo: "Ana",
        grupo_edad_id: "grupo-1",
        url_avatar: null,
        clave_avatar: null,
        prefiere_audio: false,
        tamano_texto_preferido: "mediano",
      }),
    ).toBe("/onboarding/customize");
  });

  it("manda al app cuando franja, apodo y avatar ya están completos", () => {
    expect(
      obtenerRutaPostLogin({
        id: "perfil-1",
        usuario_id: "usuario-1",
        apodo: "Ana",
        grupo_edad_id: "grupo-1",
        url_avatar: null,
        clave_avatar: "4",
        prefiere_audio: false,
        tamano_texto_preferido: "mediano",
      }),
    ).toBe("/app");
  });

  it("evalúa helpers de apodo y avatar correctamente", () => {
    expect(esApodoIncompleto("Semillero")).toBe(true);
    expect(esApodoIncompleto("invitado")).toBe(true);
    expect(esApodoIncompleto("user@test.com", "user@test.com")).toBe(true);
    expect(esApodoIncompleto("Juancito", "user@test.com")).toBe(false);
    expect(tieneAvatarSeleccionado({ clave_avatar: null, url_avatar: null } as never)).toBe(false);
    expect(tieneAvatarSeleccionado({ clave_avatar: "3", url_avatar: null } as never)).toBe(true);
  });
});
