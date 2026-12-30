import { obtenerOrigenSitio, obtenerSiteUrlPublicaOpcional } from "@/shared/config/env";

function normalizarBaseUrl(baseUrl?: string) {
  return (baseUrl ? baseUrl.replace(/\/$/, "") : obtenerOrigenSitio()).replace(/\/$/, "");
}

export function obtenerRedirectGoogle(baseUrl?: string) {
  return `${normalizarBaseUrl(baseUrl)}/auth/callback`;
}

export function obtenerRedirectFacebook(baseUrl?: string) {
  return `${normalizarBaseUrl(baseUrl)}/auth/callback`;
}

export function obtenerRedirectCorreo(baseUrl?: string) {
  return `${normalizarBaseUrl(baseUrl)}/auth/callback`;
}

export function obtenerRedirectRecuperacion(baseUrl?: string) {
  return `${normalizarBaseUrl(baseUrl)}/restablecer-contrasena`;
}

export function esFacebookPermitidoEnOrigen(origin: string) {
  try {
    const url = new URL(origin);
    const sitioConfigurado = obtenerSiteUrlPublicaOpcional();
    let hostConfigurado: string | null = null;
    if (sitioConfigurado) {
      try {
        hostConfigurado = new URL(sitioConfigurado).hostname;
      } catch {
        hostConfigurado = null;
      }
    }

    const origenPermitido =
      url.hostname === "localhost" ||
      url.hostname === "127.0.0.1" ||
      url.hostname === "semillas.pages.dev" ||
      url.hostname.endsWith(".semillas.pages.dev") ||
      url.hostname === "semillas.org" ||
      (hostConfigurado !== null &&
        (url.hostname === hostConfigurado || url.hostname.endsWith(`.${hostConfigurado}`)));

    return origenPermitido && import.meta.env.VITE_AUTH_FACEBOOK_ENABLED !== "false";
  } catch {
    return false;
  }
}

export function estaGoogleHabilitado() {
  return import.meta.env.VITE_AUTH_GOOGLE_ENABLED !== "false";
}

const POST_AUTH_REDIRECT_KEY = "semillas_post_auth_redirect";

function esRutaInternaSegura(ruta: string): boolean {
  return ruta.startsWith("/") && !ruta.startsWith("//") && !ruta.startsWith("/login") && !ruta.startsWith("/auth/");
}

export function guardarDestinoPostAuth(ruta: string | null | undefined) {
  if (typeof sessionStorage === "undefined") return;
  if (!ruta || !esRutaInternaSegura(ruta) || ruta === "/onboarding") {
    sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
    return;
  }
  sessionStorage.setItem(POST_AUTH_REDIRECT_KEY, ruta);
}

export function consumirDestinoPostAuth(): string | null {
  if (typeof sessionStorage === "undefined") return null;
  const destino = sessionStorage.getItem(POST_AUTH_REDIRECT_KEY);
  sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
  if (!destino || !esRutaInternaSegura(destino)) return null;
  return destino;
}
