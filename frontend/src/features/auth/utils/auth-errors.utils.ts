function esMensajeVacioOGenerico(texto: string): boolean {
  const limpio = texto.trim();
  return !limpio || limpio === "{}" || limpio === "[]" || limpio === "[object Object]" || limpio === "null";
}

function extraerTextoErrorAuth(entrada: unknown): { texto: string; status?: number; code?: string } {
  if (typeof entrada === "string") {
    return { texto: entrada.trim() };
  }
  if (entrada && typeof entrada === "object") {
    const obj = entrada as {
      message?: unknown;
      msg?: unknown;
      error_description?: unknown;
      error?: unknown;
      code?: unknown;
      error_code?: unknown;
      status?: unknown;
    };
    const status = typeof obj.status === "number" ? obj.status : undefined;
    const code =
      typeof obj.code === "string"
        ? obj.code
        : typeof obj.error_code === "string"
          ? obj.error_code
          : undefined;
    for (const candidato of [obj.message, obj.msg, obj.error_description, obj.error]) {
      if (typeof candidato === "string" && !esMensajeVacioOGenerico(candidato)) {
        return { texto: candidato.trim(), status, code };
      }
    }
    return { texto: "", status, code };
  }
  return { texto: "" };
}

export function obtenerMensajeError(
  entrada: unknown,
  fallback = "No se pudo completar la autenticación. Inténtalo de nuevo.",
): string {
  const { texto, status, code } = extraerTextoErrorAuth(entrada);
  const limpio = esMensajeVacioOGenerico(texto) ? "" : texto;
  const combinado = `${limpio} ${code ?? ""}`.trim().toLowerCase();

  if (
    status === 429 ||
    combinado.includes("over_email_send_rate_limit") ||
    combinado.includes("rate limit") ||
    combinado.includes("too many requests") ||
    combinado.includes("429")
  ) {
    return "Has solicitado demasiados correos seguidos. Espera unos minutos antes de volver a intentarlo.";
  }
  if (
    combinado.includes("already registered") ||
    combinado.includes("already exists") ||
    combinado.includes("user_already_exists")
  ) {
    return "Este correo ya está registrado. Inicia sesión.";
  }
  if (
    combinado.includes("invalid login credentials") ||
    combinado.includes("invalid_credentials")
  ) {
    return "Correo o contraseña incorrectos.";
  }
  if (combinado.includes("email not confirmed") || combinado.includes("email_not_confirmed")) {
    return "Por favor confirma tu correo electrónico antes de iniciar sesión (revisa tu bandeja o spam).";
  }
  if (combinado.includes("password should be at least") || combinado.includes("weak_password")) {
    return "La contraseña es demasiado corta o débil. Usa al menos 6 caracteres.";
  }
  if (
    combinado.includes("new password should be different") ||
    combinado.includes("same_password")
  ) {
    return "La nueva contraseña debe ser diferente a tu contraseña anterior.";
  }
  if (
    combinado.includes("auth session missing") ||
    combinado.includes("session_not_found") ||
    combinado.includes("otp_expired") ||
    combinado.includes("expired")
  ) {
    return "El enlace de recuperación expiró o ya fue utilizado. Solicita uno nuevo.";
  }
  if (
    combinado.includes("unable to validate email address") ||
    combinado.includes("invalid email") ||
    combinado.includes("email_address_invalid") ||
    combinado.includes("validation_failed")
  ) {
    return "El formato del correo electrónico no es válido.";
  }
  if (
    combinado.includes("error sending recovery email") ||
    combinado.includes("error sending") ||
    combinado.includes("smtp")
  ) {
    return "El servicio de correo no pudo enviar el mensaje en este momento. Inténtalo de nuevo en unos minutos.";
  }
  if (combinado.includes("signup is disabled") || combinado.includes("signups not allowed")) {
    return "El registro por correo no está habilitado en este momento.";
  }
  if (combinado.includes("email logins are disabled")) {
    return "El inicio de sesión con correo no está habilitado.";
  }
  if (
    combinado.includes("failed to fetch") ||
    combinado.includes("networkerror") ||
    combinado.includes("network")
  ) {
    return "Sin conexión con el servidor de autenticación. Revisa tu internet e inténtalo nuevamente.";
  }
  if (!limpio) {
    return fallback;
  }
  return limpio;
}
