import { describe, expect, it } from "bun:test";

import {
  esFacebookPermitidoEnOrigen,
  estaGoogleHabilitado,
  obtenerRedirectCorreo,
  obtenerRedirectFacebook,
  obtenerRedirectGoogle,
  obtenerRedirectRecuperacion,
} from "./social-login";

describe("esFacebookPermitidoEnOrigen", () => {
  it("permite localhost", () => {
    expect(esFacebookPermitidoEnOrigen("http://localhost:5173")).toBe(true);
  });

  it("permite 127.0.0.1", () => {
    expect(esFacebookPermitidoEnOrigen("http://127.0.0.1:5173")).toBe(true);
  });

  it("permite produccion y previews de Cloudflare Pages", () => {
    expect(esFacebookPermitidoEnOrigen("https://semillas.pages.dev")).toBe(true);
    expect(esFacebookPermitidoEnOrigen("https://rama-anthony.semillas.pages.dev")).toBe(true);
  });

  it("rechaza orígenes no autorizados", () => {
    expect(esFacebookPermitidoEnOrigen("https://sitio-no-autorizado.example")).toBe(false);
  });

  it("expone una bandera explícita para Google", () => {
    expect(estaGoogleHabilitado()).toBe(true);
  });

  it("genera URLs de redirección dinámicas para desarrollo local y producción", () => {
    expect(obtenerRedirectGoogle("http://localhost:5173/")).toBe("http://localhost:5173/auth/callback");
    expect(obtenerRedirectFacebook("https://semillas.pages.dev")).toBe("https://semillas.pages.dev/auth/callback");
    expect(obtenerRedirectCorreo("http://localhost:5173")).toBe("http://localhost:5173/auth/callback");
    expect(obtenerRedirectRecuperacion("http://localhost:5173")).toBe("http://localhost:5173/restablecer-contrasena");
  });
});
