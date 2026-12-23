export type ContextoErrorAuth = "signup" | "login" | "resend" | "reset" | "oauth";

type ErrorAuthEstructurado = {
  message?: unknown;
  msg?: unknown;
  error_description?: unknown;
  code?: unknown;
  status?: unknown;
  name?: unknown;
};

const MENSAJES_BASURA = new Set([
  "",
  "{}",
  "[]",
  "null",
  "undefined",
  "[object object]",
]);

function extraerCamposError(entrada: unknown): {
  texto: string;
  codigo: string;
  status: number | null;
  nombre: string;
} {
  if (typeof entrada === "string") {
    return { texto: entrada.trim(), codigo: "", status: null, nombre: "" };
  }

  if (entrada && typeof entrada === "object") {
    const obj = entrada as ErrorAuthEstructurado;
    const candidatosTexto = [obj.message, obj.msg, obj.error_description];
    const texto =
      candidatosTexto.find((v): v is string => typeof v === "string" && v.trim().length > 0)?.trim() ??
      "";
    const codigo = typeof obj.code === "string" ? obj.code.trim().toLowerCase() : "";
    const status = typeof obj.status === "number" && Number.isFinite(obj.status) ? obj.status : null;
    const nombre = typeof obj.name === "string" ? obj.name.trim() : "";
    return { texto, codigo, status, nombre };
  }

  return { texto: "", codigo: "", status: null, nombre: "" };
}

function esMensajeBasura(texto: string): boolean {
  const normalizado = texto.trim().toLowerCase();
  return MENSAJES_BASURA.has(normalizado) || /^\{\s*\}$/.test(normalizado);
}

export function obtenerMensajeError(
  entrada: unknown,
  contexto?: ContextoErrorAuth,
): string {
  const { texto, codigo, status, nombre } = extraerCamposError(entrada);
  const limpio = esMensajeBasura(texto) ? "" : texto;
  const normalizado = `${limpio} ${codigo}`.toLowerCase();

  if (
    normalizado.includes("sending confirmation email") ||
    normalizado.includes("sending recovery email") ||
    normalizado.includes("sending magic link") ||
    normalizado.includes("error sending email")
  ) {
    return "El servidor de correos no pudo enviar el mensaje de confirmación en este momento. Intenta de nuevo en unos minutos o accede con Google.";
  }

  if (
    codigo === "user_already_exists" ||
    codigo === "email_exists" ||
    status === 422 ||
    normalizado.includes("already registered") ||
    normalizado.includes("already exists") ||
    normalizado.includes("user_already_exists") ||
    normalizado.includes("email_exists")
  ) {
    return "Este correo ya está registrado. Inicia sesión o recupera tu contraseña.";
  }

  if (
    codigo === "invalid_credentials" ||
    normalizado.includes("invalid login credentials") ||
    normalizado.includes("invalid_credentials")
  ) {
    return "Correo o contraseña incorrectos. Verifica tus datos e inténtalo de nuevo.";
  }

  if (
    codigo === "email_not_confirmed" ||
    normalizado.includes("email not confirmed") ||
    normalizado.includes("email_not_confirmed")
  ) {
    return "Tu correo aún no ha sido confirmado. Revisa tu bandeja de entrada o carpeta de spam.";
  }

  if (
    codigo === "user_not_found" ||
    normalizado.includes("user not found") ||
    normalizado.includes("user_not_found")
  ) {
    return "No encontramos una cuenta registrada con ese correo.";
  }

  if (
    codigo === "weak_password" ||
    normalizado.includes("password should be at least") ||
    normalizado.includes("weak_password") ||
    normalizado.includes("password is too weak")
  ) {
    return "La contraseña no cumple con los requisitos mínimos de seguridad.";
  }

  if (
    status === 429 ||
    codigo === "over_email_send_rate_limit" ||
    codigo === "over_request_rate_limit" ||
    normalizado.includes("email rate limit exceeded") ||
    normalizado.includes("over_email_send_rate_limit") ||
    normalizado.includes("for security purposes, you can only request this after") ||
    normalizado.includes("too many requests") ||
    normalizado.includes("rate limit")
  ) {
    return "Demasiados intentos en poco tiempo. Espera unos minutos e intenta de nuevo.";
  }

  if (
    normalizado.includes("invalid email") ||
    normalizado.includes("unable to validate email address")
  ) {
    return "Ingresa un correo electrónico válido.";
  }

  if (
    codigo === "signup_disabled" ||
    normalizado.includes("signup is disabled") ||
    normalizado.includes("signups not allowed")
  ) {
    return "El registro con correo está temporalmente deshabilitado.";
  }

  if (
    codigo === "identity_already_exists" ||
    normalizado.includes("identity is already linked") ||
    normalizado.includes("identity_already_exists")
  ) {
    return "Esta cuenta de Google ya está vinculada a otro usuario de Semillas. Elige otra cuenta de Google o inicia sesión directamente con ella.";
  }

  if (
    codigo === "manual_linking_disabled" ||
    normalizado.includes("manual linking is disabled") ||
    normalizado.includes("manual_linking_disabled")
  ) {
    return "La vinculación manual con otros proveedores aún no está habilitada en la configuración del servidor.";
  }

  if (
    codigo === "provider_disabled" ||
    normalizado.includes("provider is not enabled") ||
    normalizado.includes("unsupported provider")
  ) {
    return "Este método de acceso no está habilitado en este momento.";
  }

  if (normalizado.includes("access_denied") || normalizado.includes("cancelled")) {
    return "Se canceló el inicio de sesión. Puedes intentarlo nuevamente cuando quieras.";
  }

  if (
    codigo === "otp_expired" ||
    normalizado.includes("otp_expired") ||
    normalizado.includes("email link is invalid or has expired") ||
    normalizado.includes("token has expired")
  ) {
    return "El enlace de verificación expiró o ya fue utilizado. Solicita uno nuevo.";
  }

  if (normalizado.includes("new password should be different")) {
    return "La nueva contraseña debe ser diferente a tu contraseña anterior.";
  }

  if (
    nombre === "AuthSessionMissingError" ||
    normalizado.includes("auth session missing")
  ) {
    return "Tu enlace de recuperación expiró o no es válido. Solicita uno nuevo.";
  }

  if (
    (status !== null && status >= 500) ||
    codigo === "unexpected_failure" ||
    normalizado.includes("unexpected_failure")
  ) {
    if (contexto === "signup" || contexto === "resend" || contexto === "reset") {
      return "El servidor de autenticación respondió con un error interno (500) al enviar el correo de confirmación. Intenta más tarde o continúa con Google.";
    }
    return "El servicio de autenticación tuvo un error temporal del servidor. Intenta nuevamente en unos minutos.";
  }

  if (
    status === 0 ||
    nombre === "AuthRetryableFetchError" ||
    normalizado.includes("failed to fetch") ||
    normalizado.includes("networkerror") ||
    normalizado.includes("load failed") ||
    normalizado.includes("network request failed") ||
    normalizado.includes("timeout") ||
    normalizado.includes("aborted")
  ) {
    return "No pudimos conectarnos con el servidor de autenticación. Revisa tu conexión a internet e intenta de nuevo.";
  }

  if (!limpio) {
    return "Ocurrió un error inesperado al comunicarnos con el servidor. Intenta nuevamente.";
  }

  return limpio;
}
