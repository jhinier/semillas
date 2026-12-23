import type { Session } from "@supabase/supabase-js";

const GOOGLE_NOMBRE_SUGERIDO_KEY = "semillas_google_nombre_sugerido";

function extraerNombreSugerido(session: Session | null) {
  if (!session?.user) {
    return "";
  }
  const provider = session.user.app_metadata?.provider;
  if (provider !== "google" && provider !== "facebook") {
    return "";
  }

  const nombre =
    session.user.user_metadata?.full_name ??
    session.user.user_metadata?.name ??
    session.user.email?.split("@")[0] ??
    "";

  return String(nombre).trim();
}

export function guardarNombreSugeridoDeGoogle(session: Session | null) {
  if (typeof localStorage === "undefined") return;
  const nombre = extraerNombreSugerido(session);

  if (!nombre) {
    limpiarNombreSugeridoDeGoogle();
    return;
  }

  localStorage.setItem(GOOGLE_NOMBRE_SUGERIDO_KEY, nombre);
}

export function leerNombreSugeridoDeGoogle() {
  if (typeof localStorage === "undefined") return "";
  return localStorage.getItem(GOOGLE_NOMBRE_SUGERIDO_KEY) ?? "";
}

export function limpiarNombreSugeridoDeGoogle() {
  if (typeof localStorage === "undefined") return;
  localStorage.removeItem(GOOGLE_NOMBRE_SUGERIDO_KEY);
}
