import type { Perfil, Usuario } from "../../shared/api/api";

const APODOS_INCOMPLETOS = new Set(["", "semillero", "invitado"]);

export function esApodoIncompleto(
  apodo: string | null | undefined,
  correo?: string | null,
): boolean {
  const limpio = (apodo ?? "").trim();
  if (!limpio) return true;
  const normalizado = limpio.toLowerCase();
  if (APODOS_INCOMPLETOS.has(normalizado)) return true;
  const correoNormalizado = (correo ?? "").trim().toLowerCase();
  if (correoNormalizado && normalizado === correoNormalizado) return true;
  return false;
}

export function tieneAvatarSeleccionado(perfil: Perfil | null | undefined): boolean {
  return Boolean(perfil?.clave_avatar?.trim() || perfil?.url_avatar?.trim());
}

export function obtenerRutaPostLogin(perfil: Perfil | null | undefined, usuario?: Usuario | null) {
  if (usuario?.rol === "administrador") {
    return "/admin";
  }

  const grupoEdadId = perfil?.grupo_edad_id?.trim() ?? "";

  if (!perfil || !grupoEdadId) {
    return "/onboarding";
  }

  if (esApodoIncompleto(perfil.apodo, usuario?.correo) || !tieneAvatarSeleccionado(perfil)) {
    return "/onboarding/customize";
  }

  return "/app";
}
