import { describe, expect, it } from "bun:test";
import { evaluarRequisitosContrasena, registerSchema } from "./auth.schemas";
import { obtenerMensajeError } from "../utils/auth-errors.utils";

describe("evaluarRequisitosContrasena (SG-28)", () => {
  it("marca todos los requisitos pendientes cuando está vacía", () => {
    const res = evaluarRequisitosContrasena("");
    expect(res.esValida).toBe(false);
    expect(res.cumplidos).toBe(0);
    expect(res.longitud).toBe(false);
    expect(res.mayuscula).toBe(false);
    expect(res.minuscula).toBe(false);
    expect(res.especial).toBe(false);
  });

  it("evalúa de forma incremental cada parámetro de seguridad", () => {
    const soloMinusculas = evaluarRequisitosContrasena("abcdefgh");
    expect(soloMinusculas.longitud).toBe(true);
    expect(soloMinusculas.minuscula).toBe(true);
    expect(soloMinusculas.mayuscula).toBe(false);
    expect(soloMinusculas.especial).toBe(false);
    expect(soloMinusculas.esValida).toBe(false);

    const sinEspecial = evaluarRequisitosContrasena("Abcdefgh");
    expect(sinEspecial.mayuscula).toBe(true);
    expect(sinEspecial.especial).toBe(false);
    expect(sinEspecial.esValida).toBe(false);

    const completa = evaluarRequisitosContrasena("Semilla2026!");
    expect(completa.esValida).toBe(true);
    expect(completa.cumplidos).toBe(4);
  });
});

describe("registerSchema (SG-28)", () => {
  it("rechaza contraseñas débiles y confirmaciones distintas", () => {
    const debil = registerSchema.safeParse({
      email: "nino@semillas.org",
      password: "password",
      confirmarPassword: "password",
    });
    expect(debil.success).toBe(false);

    const distinta = registerSchema.safeParse({
      email: "nino@semillas.org",
      password: "Password1!",
      confirmarPassword: "Password2!",
    });
    expect(distinta.success).toBe(false);
  });

  it("acepta correo válido, contraseña segura y confirmación exacta", () => {
    const ok = registerSchema.safeParse({
      email: "  nino@semillas.org  ",
      password: "Password1!",
      confirmarPassword: "Password1!",
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.email).toBe("nino@semillas.org");
    }
  });
});

describe("obtenerMensajeError (SG-27)", () => {
  it("traduce errores comunes de Supabase Auth a español claro", () => {
    expect(obtenerMensajeError("Invalid login credentials")).toContain("Correo o contraseña incorrectos");
    expect(obtenerMensajeError("Email not confirmed")).toContain("confirmado");
    expect(obtenerMensajeError("User already registered")).toContain("ya está registrado");
    expect(obtenerMensajeError("User not found")).toContain("No encontramos una cuenta");
    expect(obtenerMensajeError("access_denied")).toContain("canceló");
    expect(obtenerMensajeError("Email link is invalid or has expired")).toContain("expiró");
  });

  it("nunca expone '{}' ni '[object Object]' ante HTTP 500 AuthRetryableFetchError", () => {
    const error500Retryable = {
      name: "AuthRetryableFetchError",
      message: "{}",
      status: 500,
    };

    const mensajeSignup = obtenerMensajeError(error500Retryable, "signup");
    expect(mensajeSignup).not.toBe("{}");
    expect(mensajeSignup).not.toContain("[object Object]");
    expect(mensajeSignup).toContain("confirmación");

    const mensajeBasura = obtenerMensajeError("{}", "login");
    expect(mensajeBasura).not.toBe("{}");
    expect(mensajeBasura).toContain("Ocurrió un error");

    const mensajeObj = obtenerMensajeError("[object Object]", "oauth");
    expect(mensajeObj).not.toContain("[object Object]");
  });

  it("distingue error de envío de correo de confirmación, duplicados 422, rate limit 429 y red", () => {
    const errorCorreo = obtenerMensajeError(
      {
        code: "unexpected_failure",
        message: "Error sending confirmation email",
        status: 500,
      },
      "signup",
    );
    expect(errorCorreo).toContain("servidor de correos");
    expect(errorCorreo).toContain("confirmación");

    const errorDuplicado = obtenerMensajeError(
      { code: "user_already_exists", status: 422, message: "User already exists" },
      "signup",
    );
    expect(errorDuplicado).toContain("ya está registrado");

    const errorEmailExists = obtenerMensajeError(
      { code: "email_exists", status: 422, message: "" },
      "signup",
    );
    expect(errorEmailExists).toContain("ya está registrado");

    const errorRateLimit = obtenerMensajeError(
      { code: "over_email_send_rate_limit", status: 429, message: "For security purposes..." },
      "resend",
    );
    expect(errorRateLimit).toContain("Demasiados intentos");

    const errorRed = obtenerMensajeError(
      { status: 0, message: "Failed to fetch" },
      "login",
    );
    expect(errorRed).toContain("conexión");

    const errorManualLinking = obtenerMensajeError(
      { code: "manual_linking_disabled", status: 404, message: "Manual linking is disabled" },
      "oauth",
    );
    expect(errorManualLinking).toContain("vinculación manual");

    const errorYaVinculada = obtenerMensajeError(
      { code: "identity_already_exists", message: "Identity is already linked" },
      "oauth",
    );
    expect(errorYaVinculada).toContain("ya está vinculada a otro usuario");
  });
});
