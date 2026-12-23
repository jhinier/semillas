import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Globe, Lock, ArrowLeft, LoaderCircle, CheckCircle, Eye, EyeOff } from "lucide-react";
import { supabase } from "@/shared/auth/supabase";
import { toast } from "sonner";
import { PasswordStrengthChecklist } from "@/features/auth/componentes/password-strength-checklist";
import { evaluarRequisitosContrasena } from "@/features/auth/schemas/auth.schemas";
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
  const [mostrarConfirm, setMostrarConfirm] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const navigate = useNavigate();

  const evaluacion = evaluarRequisitosContrasena(password);
  const coinciden = confirmPassword.length > 0 && password === confirmPassword;
  const puedeGuardar = !isPending && evaluacion.esValida && coinciden;

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!evaluacion.esValida) {
      toast.error("La contraseña debe cumplir todos los requisitos de seguridad.");
      return;
    }
    if (!coinciden) {
      toast.error("Las contraseñas no coinciden.");
      return;
    }

    setIsPending(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });

      if (error) {
        toast.error(obtenerMensajeError(error, "reset"));
      } else {
        toast.success("¡Contraseña restablecida con éxito! Ya puedes iniciar sesión.");
        void navigate({ to: "/login", search: { redirect: "/onboarding", tab: "email" } });
      }
    } catch (caught) {
      toast.error(obtenerMensajeError(caught, "reset"));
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

        <main className="login-main flex items-center justify-center py-10" id="main-content" role="main">
          <section className="login-panel login-panel--form max-w-md w-full bg-white p-6 md:p-8 rounded-3xl shadow-sm border border-slate-100">
            <div className="login-welcome mb-6">
              <span className="login-welcome__eyebrow font-bold text-verde-brote uppercase tracking-wider text-xs">
                Nueva Contraseña
              </span>
              <h1 className="text-xl md:text-2xl font-black text-green-950 mt-1">
                Restablecer Contraseña
              </h1>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                Ingresa y confirma tu nueva contraseña de acceso.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
              {/* Contraseña */}
              <div className="login-field-group">
                <label htmlFor="pass" className="text-xs font-bold text-slate-500">
                  Nueva contraseña
                </label>
                <div className="login-field">
                  <Lock size={18} className="login-field__icon" aria-hidden="true" />
                  <input
                    id="pass"
                    type={mostrarPassword ? "text" : "password"}
                    required
                    autoComplete="new-password"
                    placeholder="Mínimo 8 caracteres seguros"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="login-field__input"
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarPassword((actual) => !actual)}
                    aria-label={mostrarPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                    className="login-field__toggle"
                  >
                    {mostrarPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                </div>
                <PasswordStrengthChecklist password={password} />
              </div>

              {/* Confirmar Contraseña */}
              <div className="login-field-group">
                <label htmlFor="confirmPass" className="text-xs font-bold text-slate-500">
                  Confirmar nueva contraseña
                </label>
                <div
                  className={`login-field ${
                    confirmPassword.length > 0 && !coinciden ? "is-error" : ""
                  }`}
                >
                  <Lock size={18} className="login-field__icon" aria-hidden="true" />
                  <input
                    id="confirmPass"
                    type={mostrarConfirm ? "text" : "password"}
                    required
                    autoComplete="new-password"
                    placeholder="Repite la contraseña"
                    aria-invalid={confirmPassword.length > 0 && !coinciden}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="login-field__input"
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarConfirm((actual) => !actual)}
                    aria-label={mostrarConfirm ? "Ocultar confirmación" : "Mostrar confirmación"}
                    className="login-field__toggle"
                  >
                    {mostrarConfirm ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                </div>
                {confirmPassword.length > 0 && !coinciden ? (
                  <p className="login-feedback login-feedback--error" role="alert">
                    Las contraseñas no coinciden
                  </p>
                ) : null}
              </div>

              <button
                type="submit"
                disabled={!puedeGuardar}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-verde-brote hover:bg-verde-brote/90 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-3.5 text-sm shadow-sm transition mt-2"
              >
                {isPending ? (
                  <>
                    <LoaderCircle className="animate-spin" size={16} />
                    <span>Guardando...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle size={16} />
                    <span>Guardar contraseña</span>
                  </>
                )}
              </button>

              <div className="flex justify-center mt-4">
                <Link
                  to="/login"
                  search={{ redirect: "/onboarding", tab: "email" }}
                  className="flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-green-950 transition"
                >
                  <ArrowLeft size={14} />
                  Volver al inicio de sesión
                </Link>
              </div>
            </form>
          </section>
        </main>
      </div>
    </div>
  );
}
