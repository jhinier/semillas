type EntornoProceso = { env?: Record<string, string | undefined> };

const entornoProceso = (globalThis as typeof globalThis & { process?: EntornoProceso }).process?.env;

function requerida(nombre: string, valor: string | undefined): string {
  const normalizado = valor?.trim();
  if (!normalizado) {
    throw new Error(`[semillas] Falta la variable de entorno ${nombre}`);
  }
  return normalizado;
}

function variablePublica(nombre: string, valorVite: string | undefined): string {
  return requerida(nombre, valorVite ?? entornoProceso?.[nombre]);
}

function obtenerApiUrl(): string {
  const valor = variablePublica("VITE_API_URL", import.meta.env.VITE_API_URL ?? entornoProceso?.VITE_API_URL);
  return valor.replace(/\/$/, "");
}

export const env = {
  supabaseUrl: variablePublica("VITE_SUPABASE_URL", import.meta.env.VITE_SUPABASE_URL).replace(/\/$/, ""),
  supabaseAnonKey: variablePublica("VITE_SUPABASE_ANON_KEY", import.meta.env.VITE_SUPABASE_ANON_KEY),
};

export function obtenerApiUrlPublica(): string {
  return obtenerApiUrl();
}

export function obtenerSiteUrlPublicaOpcional(): string | null {
  const raw = (import.meta.env.VITE_PUBLIC_SITE_URL ?? entornoProceso?.VITE_PUBLIC_SITE_URL)?.trim();
  if (!raw) return null;
  return raw.replace(/\/$/, "");
}

export function obtenerOrigenSitio(originActual?: string): string {
  const actual = (
    originActual ??
    (typeof window !== "undefined" && window.location?.origin ? window.location.origin : "")
  ).replace(/\/$/, "");

  if (actual && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(actual)) {
    return actual;
  }

  const configurado = obtenerSiteUrlPublicaOpcional();
  if (configurado) return configurado;

  return actual;
}
