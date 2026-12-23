import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Globe, Mail, ArrowLeft, LoaderCircle } from "lucide-react";
import { supabase } from "@/shared/auth/supabase";
import { obtenerRedirectRecuperacion } from "@/features/auth/social-login";
import { obtenerMensajeError } from "@/features/auth/utils/auth-errors.utils";
import { toast } from "sonner";
import logoImg from "@/assets/images/logos/Logotipo.webp";
import "../estilos.css";
import "./login.css";

export const Route = createFileRoute("/recuperar-contrasena")({
  component: RecuperarContrasenaPage,
});

function RecuperarContrasenaPage() {
  const [email, setEmail] = useState("");
  const [isPending, setIsPending] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!email.trim()) {
      toast.error("Por favor, ingresa tu correo electrónico.");
      return;
    }

    setIsPending(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: obtenerRedirectRecuperacion(),
      });

      if (error) {
        toast.error(obtenerMensajeError(error, "reset"));
      } else {
        toast.success("Correo de recuperación enviado. Revisa tu bandeja de entrada.");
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
                Seguridad de tu cuenta
              </span>
              <h1 className="text-xl md:text-2xl font-black text-green-950 mt-1">
                Recuperar Contraseña
              </h1>
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                Ingresa tu correo registrado y te enviaremos un enlace para restablecer tu contraseña.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div className="login-field-group">
                <label htmlFor="email" className="text-xs font-bold text-slate-500">
                  Correo Electrónico
                </label>
                <div className="login-field">
                  <Mail size={18} className="login-field__icon" aria-hidden="true" />
                  <input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="ejemplo@correo.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="login-field__input"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isPending}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-verde-brote hover:bg-verde-brote/90 text-white font-bold py-3.5 text-sm shadow-sm transition mt-2"
              >
                {isPending ? (
                  <>
                    <LoaderCircle className="animate-spin" size={16} />
                    <span>Enviando...</span>
                  </>
                ) : (
                  <span>Enviar instrucciones</span>
                )}
              </button>

              <div className="flex justify-center mt-4">
                <Link
                  to="/login"
                  search={{ redirect: "/onboarding" }}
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
