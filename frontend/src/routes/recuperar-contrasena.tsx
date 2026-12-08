import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AlertCircle, ArrowLeft, CheckCircle2, Globe, LoaderCircle, Mail } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/shared/auth/supabase";
import { obtenerMensajeError } from "@/features/auth/utils/auth-errors.utils";
import logoImg from "@/assets/images/logos/Logotipo.webp";
import "../estilos.css";
import "./login.css";

export const Route = createFileRoute("/recuperar-contrasena")({
  component: RecuperarContrasenaPage,
});

const EMAIL_BASICO_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function RecuperarContrasenaPage() {
  const [email, setEmail] = useState("");
  const [isPending, setIsPending] = useState(false);
  const [errorMensaje, setErrorMensaje] = useState<string | null>(null);
  const [correoEnviado, setCorreoEnviado] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const correoLimpio = email.trim();
    setErrorMensaje(null);

    if (!correoLimpio) {
      const msg = "Por favor, ingresa tu correo electrónico.";
      setErrorMensaje(msg);
      toast.error(msg);
      return;
    }

    if (!EMAIL_BASICO_REGEX.test(correoLimpio)) {
      const msg = "Ingresa un correo electrónico válido (ejemplo@correo.com).";
      setErrorMensaje(msg);
      toast.error(msg);
      return;
    }

    setIsPending(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(correoLimpio, {
        redirectTo: `${window.location.origin}/restablecer-contrasena`,
      });

      if (error) {
        const msg = obtenerMensajeError(
          error,
          "No se pudo enviar el correo de recuperación en este momento. Inténtalo de nuevo en unos minutos.",
        );
        setErrorMensaje(msg);
        toast.error(msg);
        return;
      }

      setCorreoEnviado(correoLimpio);
      toast.success("Correo de recuperación enviado. Revisa tu bandeja de entrada.");
    } catch (err) {
      const msg = obtenerMensajeError(
        err,
        "Ocurrió un error al conectar con el servicio de recuperación.",
      );
      setErrorMensaje(msg);
      toast.error(msg);
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-shell">
        <header className="login-topbar" role="banner">
          <Link to="/" className="login-brand" aria-label="Ir al inicio de Semillas">
            <img src={logoImg} alt="Logo de Semillas" className="login-brand__img" width="56" height="56" />
            <div className="login-brand__text">
              <span className="login-brand__name">Semillas</span>
              <span className="login-brand__tagline">Crecer en la Palabra, vivir Su verdad</span>
            </div>
          </Link>

          <div className="login-lang" aria-label="Idioma actual: Español">
            <Globe size={20} aria-hidden="true" />
            <span className="login-lang__label login-lang__label--full">Español</span>
          </div>
        </header>

        <main className="login-main login-main--centered" id="main-content" role="main">
          <section className="login-recovery-card" aria-labelledby="recuperar-titulo">
            {correoEnviado ? (
              <div className="login-recovery-success" role="status">
                <span className="login-recovery-success__icon" aria-hidden="true">
                  <CheckCircle2 size={28} />
                </span>
                <h1 id="recuperar-titulo" className="login-recovery-title">
                  Revisa tu correo
                </h1>
                <p>
                  Si existe una cuenta registrada con <strong>{correoEnviado}</strong>, te enviamos un enlace para restablecer tu contraseña. Revisa también tu carpeta de spam.
                </p>
                <Link
                  to="/login"
                  search={{ redirect: "/onboarding" }}
                  className="login-submit mt-2"
                >
                  Volver al inicio de sesión
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setCorreoEnviado(null);
                    setErrorMensaje(null);
                  }}
                  className="login-recovery-back"
                >
                  Probar con otro correo
                </button>
              </div>
            ) : (
              <>
                <div className="login-recovery-header">
                  <span className="login-welcome__eyebrow">Seguridad de tu cuenta</span>
                  <h1 id="recuperar-titulo" className="login-recovery-title">
                    Recuperar contraseña
                  </h1>
                  <p className="login-recovery-subtitle">
                    Ingresa tu correo registrado y te enviaremos un enlace para crear una nueva contraseña.
                  </p>
                </div>

                {errorMensaje ? (
                  <div className="login-recovery-alert" role="alert">
                    <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{errorMensaje}</span>
                  </div>
                ) : null}

                <form onSubmit={handleSubmit} noValidate className="login-email-form">
                  <div className="login-field-group">
                    <label htmlFor="email" className="login-recovery-label">
                      Correo electrónico
                    </label>
                    <div className="login-field">
                      <Mail size={18} className="login-field__icon" aria-hidden="true" />
                      <input
                        id="email"
                        type="email"
                        required
                        autoComplete="email"
                        inputMode="email"
                        placeholder="ejemplo@correo.com"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (errorMensaje) setErrorMensaje(null);
                        }}
                        className="login-field__input"
                        aria-invalid={errorMensaje ? true : undefined}
                      />
                    </div>
                  </div>

                  <button type="submit" disabled={isPending} className="login-submit">
                    {isPending ? (
                      <>
                        <LoaderCircle className="animate-spin" size={18} aria-hidden="true" />
                        <span>Enviando instrucciones...</span>
                      </>
                    ) : (
                      <span>Enviar instrucciones</span>
                    )}
                  </button>

                  <Link
                    to="/login"
                    search={{ redirect: "/onboarding" }}
                    className="login-recovery-back"
                  >
                    <ArrowLeft size={15} aria-hidden="true" />
                    Volver al inicio de sesión
                  </Link>
                </form>
              </>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
