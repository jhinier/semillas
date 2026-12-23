import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CloudUpload, LogIn, Sparkles, UserPlus, X } from "lucide-react";
import "./guest-save-progress-banner.css";

export interface GuestSaveProgressBannerProps {
  esInvitado: boolean;
  rutaActual: string;
  xpTotal?: number;
  eventosPendientes?: number;
  esPantallaRecompensa?: boolean;
}

const DISMISS_SESSION_KEY = "semillas_guest_banner_dismissed";

export function GuestSaveProgressBanner({
  esInvitado,
  rutaActual,
  xpTotal = 0,
  eventosPendientes = 0,
  esPantallaRecompensa = false,
}: GuestSaveProgressBannerProps) {
  const [oculto, setOculto] = useState<boolean>(() => {
    if (typeof sessionStorage === "undefined") return false;
    return sessionStorage.getItem(DISMISS_SESSION_KEY) === "1";
  });

  // Si llega a una pantalla de recompensa CRECER o gana nuevo progreso,
  // vuelve a mostrar el aviso de respaldo para no perder lo recién logrado.
  useEffect(() => {
    if (esPantallaRecompensa) {
      setOculto(false);
    }
  }, [esPantallaRecompensa, xpTotal]);

  if (!esInvitado || oculto) {
    return null;
  }

  const tieneAvance = xpTotal > 0 || eventosPendientes > 0 || esPantallaRecompensa;
  const redirectDestino =
    rutaActual.startsWith("/app") || rutaActual.startsWith("/onboarding")
      ? rutaActual
      : "/app";

  const titulo = esPantallaRecompensa
    ? "¡Gran avance! Guarda tu progreso en la nube"
    : tieneAvance
      ? xpTotal > 0
        ? `¡Llevas ${xpTotal} XP en modo invitado!`
        : "Tienes progreso guardado solo en este dispositivo"
      : "Estás navegando en modo invitado";

  const descripcion = tieneAvance
    ? "Crea una cuenta o inicia sesión con Correo, Google o Facebook para conservar tu apodo, XP, temas y avances sin perder nada."
    : "Crea una cuenta o inicia sesión cuando quieras para respaldar tu progreso en la nube y continuar desde cualquier dispositivo.";

  const cerrarBanner = () => {
    setOculto(true);
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(DISMISS_SESSION_KEY, "1");
    }
  };

  return (
    <aside
      className="guest-save-banner"
      data-testid="guest-save-progress-banner"
      role="region"
      aria-label="Respaldar progreso de invitado"
    >
      <div className="guest-save-banner__content">
        <span className="guest-save-banner__icon" aria-hidden="true">
          {esPantallaRecompensa ? <Sparkles size={20} /> : <CloudUpload size={20} />}
        </span>

        <div className="guest-save-banner__copy">
          <strong className="guest-save-banner__title">{titulo}</strong>
          <p className="guest-save-banner__description">{descripcion}</p>
        </div>
      </div>

      <div className="guest-save-banner__actions">
        <Link
          to="/login"
          search={{
            redirect: redirectDestino,
            tab: "email",
            modo: "registrarse",
          }}
          className="guest-save-banner__cta guest-save-banner__cta--primary"
        >
          <UserPlus size={16} aria-hidden="true" />
          <span>Crear cuenta</span>
        </Link>

        <Link
          to="/login"
          search={{
            redirect: redirectDestino,
            tab: "social",
          }}
          className="guest-save-banner__cta guest-save-banner__cta--secondary"
        >
          <LogIn size={16} aria-hidden="true" />
          <span>Iniciar sesión</span>
        </Link>

        {!esPantallaRecompensa ? (
          <button
            type="button"
            onClick={cerrarBanner}
            className="guest-save-banner__dismiss"
            aria-label="Ocultar aviso de modo invitado"
          >
            <X size={16} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </aside>
  );
}
