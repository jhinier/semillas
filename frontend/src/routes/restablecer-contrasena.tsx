import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  LoaderCircle,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/shared/auth/supabase";
import { obtenerMensajeError } from "@/features/auth/utils/auth-errors.utils";
import logoImg from "@/assets/images/logos/Logotipo.webp";
import "../estilos.css";
import "./login.css";

export const Route = createFileRoute("/restablecer-contrasena")({
  component: RestablecerContrasenaPage,
});

function RestablecerContrasenaPage() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [mostrarPassword, setMostrarPassword] = useState(false);
  const [mostrarConfirmar, setMostrarConfirmar] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [errorMensaje, setErrorMensaje] = useState<string | null>(null);
  const [sesionRecuperacionLista, setSesionRecuperacionLista] = useState<boolean | null>(null);
  const [actualizada, setActualizada] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let activo = true;

    const verificarSesion = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (activo) {
          setSesionRecuperacionLista(Boolean(data.session));
        }
      } catch {
        if (activo) {
          setSesionRecuperacionLista(false);
        }
      }
    };

    void verificarSesion();

    const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!activo) return;
      if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") {
        setSesionRecuperacionLista(Boolean(session));
      }
    });

    return () => {
      activo = false;
      authSub.subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMensaje(null);

    if (password.length < 6) {
      const msg = "La contraseña debe tener al menos 6 caracteres.";
      setErrorMensaje(msg);
      toast.error(msg);
      return;
    }
    if (password !== confirmPassword) {
      const msg = "Las contraseñas no coinciden.";
      setErrorMensaje(msg);
      toast.error(msg);
      return;
    }

    setIsPending(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });

      if (error) {
        const msg = obtenerMensajeError(
          error,
          "No se pudo actualizar la contraseña. Verifica que el enlace de recuperación siga vigente.",
        );
        setErrorMensaje(msg);
        toast.error(msg);
        return;
      }

      setActualizada(true);
      toast.success("¡Contraseña restablecida con éxito! Ya puedes iniciar sesión.");
    } catch (err) {
      const msg = obtenerMensajeError(
        err,
        "Ocurrió un error inesperado al guardar tu nueva contraseña.",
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
          <section className="login-recovery-card" aria-labelledby="restablecer-titulo">
            {actualizada ? (
              <div className="login-recovery-success" role="status">
                <span className="login-recovery-success__icon" aria-hidden="true">
                  <CheckCircle2 size={28} />
                </span>
                <h1 id="restablecer-titulo" className="login-recovery-title">
                  Contraseña actualizada
                </h1>
                <p>
                  Tu nueva contraseña ya está guardada. Ahora puedes ingresar a tu cuenta de Semillas.
                </p>
                <button
                  type="button"
                  onClick={() => void navigate({ to: "/login", search: { redirect: "/onboarding" } })}
                  className="login-submit mt-2"
                >
                  Ir a iniciar sesión
                </button>
              </div>
            ) : (
              <>
                <div className="login-recovery-header">
                  <span className="login-welcome__eyebrow">Nueva contraseña</span>
                  <h1 id="restablecer-titulo" className="login-recovery-title">
                    Restablecer contraseña
                  </h1>
                  <p className="login-recovery-subtitle">
                    Ingresa y confirma tu nueva contraseña de acceso.
                  </p>
                </div>

                {sesionRecuperacionLista === false ? (
                  <div className="login-recovery-alert login-recovery-alert--warning" role="status">
                    <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>
                      No detectamos un enlace de recuperación activo. Abre esta página desde el enlace de tu correo o{" "}
                      <Link to="/recuperar-contrasena" className="underline font-extrabold">
                        solicita uno nuevo
                      </Link>
                      .
                    </span>
                  </div>
                ) : null}

                {errorMensaje ? (
                  <div className="login-recovery-alert" role="alert">
                    <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{errorMensaje}</span>
                  </div>
                ) : null}

                <form onSubmit={handleSubmit} noValidate className="login-email-form">
                  <div className="login-field-group">
                    <label htmlFor="pass" className="login-recovery-label">
                      Nueva contraseña
                    </label>
                    <div className="login-field">
                      <Lock size={18} className="login-field__icon" aria-hidden="true" />
                      <input
                        id="pass"
                        type={mostrarPassword ? "text" : "password"}
                        required
                        autoComplete="new-password"
                        placeholder="Mínimo 6 caracteres"
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (errorMensaje) setErrorMensaje(null);
                        }}
                        className="login-field__input"
                      />
                      <button
                        type="button"
                        onClick={() => setMostrarPassword((prev) => !prev)}
                        aria-label={mostrarPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                        className="login-field__toggle"
                      >
                        {mostrarPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                  </div>

                  <div className="login-field-group">
                    <label htmlFor="confirmPass" className="login-recovery-label">
                      Confirmar nueva contraseña
                    </label>
                    <div className="login-field">
                      <Lock size={18} className="login-field__icon" aria-hidden="true" />
                      <input
                        id="confirmPass"
                        type={mostrarConfirmar ? "text" : "password"}
                        required
                        autoComplete="new-password"
                        placeholder="Repite la contraseña"
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          if (errorMensaje) setErrorMensaje(null);
                        }}
                        className="login-field__input"
                      />
                      <button
                        type="button"
                        onClick={() => setMostrarConfirmar((prev) => !prev)}
                        aria-label={mostrarConfirmar ? "Ocultar confirmación" : "Mostrar confirmación"}
                        className="login-field__toggle"
                      >
                        {mostrarConfirmar ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                  </div>

                  <button type="submit" disabled={isPending} className="login-submit">
                    {isPending ? (
                      <>
                        <LoaderCircle className="animate-spin" size={18} aria-hidden="true" />
                        <span>Guardando...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={18} aria-hidden="true" />
                        <span>Guardar contraseña</span>
                      </>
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
