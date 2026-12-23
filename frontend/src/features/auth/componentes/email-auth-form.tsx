import { useState } from "react";
import { AlertCircle, CheckCircle2, Eye, EyeOff, LoaderCircle, Lock, Mail, RefreshCw } from "lucide-react";
import { useEmailAuth, type ModoEmailAuth } from "../hooks/use-email-auth";
import { PasswordStrengthChecklist } from "./password-strength-checklist";

export interface EmailAuthFormProps {
  onSuccess: () => void | Promise<void>;
  modoInicial?: ModoEmailAuth;
}

export const EmailAuthForm: React.FC<EmailAuthFormProps> = ({
  onSuccess,
  modoInicial = "iniciar-sesion",
}) => {
  const [mostrarPassword, setMostrarPassword] = useState(false);
  const [mostrarConfirmacion, setMostrarConfirmacion] = useState(false);

  const {
    error,
    pending,
    reenviando,
    mensajeReenvio,
    cuentaCreada,
    correoRegistrado,
    isLogin,
    errors,
    passwordActual,
    confirmarPasswordActual,
    contrasenasCoinciden,
    puedeEnviar,
    register,
    handleSubmit,
    onSubmit,
    reenviarConfirmacion,
    toggleModo,
    resetCuentaCreada,
  } = useEmailAuth({ onSuccess, modoInicial });

  if (cuentaCreada) {
    return (
      <div className="login-success-state" role="status" aria-live="polite">
        <div className="login-success-state__badge">¡Cuenta creada!</div>
        <p>
          Hemos enviado un correo de confirmación a{" "}
          <strong>{correoRegistrado || "tu dirección de correo"}</strong>. Revisa tu bandeja de
          entrada (o spam) y abre el enlace para activar tu cuenta.
        </p>

        {mensajeReenvio && (
          <p className="login-feedback login-feedback--center">{mensajeReenvio}</p>
        )}

        <button
          onClick={() => void reenviarConfirmacion()}
          disabled={reenviando}
          className="login-switch-link inline-flex items-center gap-1.5"
          type="button"
        >
          <RefreshCw size={15} className={reenviando ? "animate-spin" : ""} aria-hidden="true" />
          <span>{reenviando ? "Reenviando..." : "Reenviar correo de confirmación"}</span>
        </button>

        <button onClick={resetCuentaCreada} className="login-submit" type="button">
          Ir a iniciar sesión
        </button>
      </div>
    );
  }

  const errorConfirmacion = (errors as Record<string, { message?: string } | undefined>)[
    "confirmarPassword"
  ]?.message;

  const mostrarErrorCoincidenciaVivo =
    !isLogin &&
    confirmarPasswordActual.length > 0 &&
    !contrasenasCoinciden &&
    !errorConfirmacion;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="login-email-form" noValidate>
      <div className="login-field-group">
        <label htmlFor="email" className="sr-only">
          Correo electrónico
        </label>
        <div className={`login-field ${errors.email ? "is-error" : ""}`}>
          <Mail size={18} className="login-field__icon" aria-hidden="true" />
          <input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="Correo electrónico"
            aria-invalid={Boolean(errors.email)}
            {...register("email")}
            className="login-field__input"
          />
        </div>
        {errors.email && (
          <p className="login-feedback login-feedback--error" role="alert">
            {errors.email.message}
          </p>
        )}
      </div>

      <div className="login-field-group">
        <label htmlFor="password" className="sr-only">
          Contraseña
        </label>
        <div className={`login-field ${isLogin && errors.password ? "is-error" : ""}`}>
          <Lock size={18} className="login-field__icon" aria-hidden="true" />
          <input
            id="password"
            type={mostrarPassword ? "text" : "password"}
            autoComplete={isLogin ? "current-password" : "new-password"}
            placeholder="Contraseña"
            aria-invalid={Boolean(isLogin && errors.password)}
            {...register("password")}
            className="login-field__input"
          />
          <button
            type="button"
            className="login-field__toggle"
            aria-label={mostrarPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
            onClick={() => setMostrarPassword((actual) => !actual)}
          >
            {mostrarPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
        </div>
        {isLogin && errors.password && (
          <p className="login-feedback login-feedback--error" role="alert">
            {errors.password.message}
          </p>
        )}
        {!isLogin && <PasswordStrengthChecklist password={passwordActual} />}
      </div>

      {isLogin && (
        <div className="flex justify-end -mt-2 mb-2 pr-1">
          <a
            href="/recuperar-contrasena"
            className="text-[11px] font-bold text-slate-400 hover:text-green-950 transition"
          >
            ¿Olvidaste tu contraseña?
          </a>
        </div>
      )}

      {!isLogin && (
        <div className="login-field-group">
          <label htmlFor="confirmarPassword" className="sr-only">
            Confirmar contraseña
          </label>
          <div
            className={`login-field ${
              errorConfirmacion || mostrarErrorCoincidenciaVivo ? "is-error" : ""
            }`}
          >
            <Lock size={18} className="login-field__icon" aria-hidden="true" />
            <input
              id="confirmarPassword"
              type={mostrarConfirmacion ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Confirmar contraseña"
              aria-invalid={Boolean(errorConfirmacion || mostrarErrorCoincidenciaVivo)}
              {...register("confirmarPassword")}
              className="login-field__input"
            />
            <button
              type="button"
              className="login-field__toggle"
              aria-label={
                mostrarConfirmacion
                  ? "Ocultar confirmación de contraseña"
                  : "Mostrar confirmación de contraseña"
              }
              onClick={() => setMostrarConfirmacion((actual) => !actual)}
            >
              {mostrarConfirmacion ? (
                <EyeOff size={18} aria-hidden="true" />
              ) : (
                <Eye size={18} aria-hidden="true" />
              )}
            </button>
          </div>
          {errorConfirmacion ? (
            <p className="login-feedback login-feedback--error" role="alert">
              {errorConfirmacion}
            </p>
          ) : mostrarErrorCoincidenciaVivo ? (
            <p className="login-feedback login-feedback--error" role="alert">
              Las contraseñas no coinciden
            </p>
          ) : contrasenasCoinciden ? (
            <p className="login-feedback login-feedback--success" role="status">
              <CheckCircle2 size={14} aria-hidden="true" />
              <span>Las contraseñas coinciden</span>
            </p>
          ) : null}
        </div>
      )}

      {error && (
        <div className="login-feedback login-feedback--alert" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={!puedeEnviar}
        aria-disabled={!puedeEnviar}
        className="login-submit"
      >
        {pending && <LoaderCircle size={18} className="animate-spin" aria-hidden="true" />}
        <span>{isLogin ? "Iniciar sesión" : "Crear cuenta"}</span>
      </button>

      <button type="button" onClick={toggleModo} className="login-switch-link">
        {isLogin ? "¿No tienes cuenta? Regístrate" : "¿Ya tienes cuenta? Inicia sesión"}
      </button>
    </form>
  );
};
