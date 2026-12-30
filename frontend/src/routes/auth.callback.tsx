import { useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { obtenerMiPerfil } from "../features/perfil/profile.api";
import { obtenerRutaPostLogin } from "../shared/auth/post-login";
import {
  capturarSesionDesdeCallback,
  sincronizarSesionAutenticada,
} from "../shared/auth/supabase";
import { guardarNombreSugeridoDeGoogle } from "../shared/auth/google-profile";
import { queryClient } from "../app/query-client";
import { notificarErrorVisible } from "../shared/feedback/error-feedback";
import { ejecutarMigracionCompletaInvitado } from "../features/auth/migracion-invitado";
import { consumirDestinoPostAuth } from "../features/auth/social-login";
import { obtenerMensajeError } from "../features/auth/utils/auth-errors.utils";
import { hasSession } from "../shared/api/auth-guard";
import { sessionStorageApi } from "../shared/api/session";

export const Route = createFileRoute("/auth/callback")({
  component: AuthCallbackPage,
});

type ResolverRedireccionAuthCallbackDependencias = {
  estaActivo: () => boolean;
  navegar: (opciones: { to: string; replace?: boolean; search?: { redirect?: string } }) => void;
  sincronizarSesionAutenticada?: typeof sincronizarSesionAutenticada;
  capturarSesion?: typeof capturarSesionDesdeCallback;
  migrarInvitado?: typeof ejecutarMigracionCompletaInvitado;
  consumirDestino?: typeof consumirDestinoPostAuth;
  tieneSesionActiva?: () => boolean;
  obtenerMiPerfil: typeof obtenerMiPerfil;
};

export async function resolverRedireccionAuthCallback({
  estaActivo,
  navegar,
  sincronizarSesionAutenticada: sincronizarSesion,
  capturarSesion,
  migrarInvitado = ejecutarMigracionCompletaInvitado,
  consumirDestino = consumirDestinoPostAuth,
  tieneSesionActiva = hasSession,
  obtenerMiPerfil,
}: ResolverRedireccionAuthCallbackDependencias) {
  let destinoGuardado: string | null = null;

  try {
    let session: Awaited<ReturnType<typeof sincronizarSesionAutenticada>> = null;
    let tipoCallback: string | null = null;

    if (capturarSesion) {
      const capturada = await capturarSesion();
      session = capturada.session;
      tipoCallback = capturada.tipoCallback;
    } else if (sincronizarSesion) {
      session = await sincronizarSesion();
    } else {
      const capturada = await capturarSesionDesdeCallback();
      session = capturada.session;
      tipoCallback = capturada.tipoCallback;
    }

    if (!session) {
      throw new Error("No se encontró una sesión válida al regresar del proveedor de autenticación.");
    }

    // Evitar que borradores de onboarding de una sesión anterior en el mismo
    // navegador contaminen una cuenta nueva o distinta.
    sessionStorageApi.clearOnboardingDraft();
    guardarNombreSugeridoDeGoogle(session);

    let mostroToastExito = false;
    try {
      const resultadoMigracion = await migrarInvitado({
        permitirFusionEnConflicto: true,
      });

      if (resultadoMigracion.estado === "vinculada") {
        toast.success("¡Tu progreso de invitado se guardó en tu cuenta!");
        mostroToastExito = true;
      } else if (
        resultadoMigracion.estado === "fusionada-local" &&
        (resultadoMigracion.eventosMigrados > 0 || resultadoMigracion.perfilActualizado)
      ) {
        toast.success("Sincronizamos tu avance local con tu cuenta.");
        mostroToastExito = true;
      } else if (tipoCallback === "signup") {
        toast.success("¡Correo confirmado! Bienvenido a Semillas.");
        mostroToastExito = true;
      }
    } catch (errorMigracion) {
      if (import.meta.env.DEV) {
        console.warn("Migración de invitado en callback no completada:", errorMigracion);
      }
    }

    const respuestaPerfil = await queryClient.fetchQuery({
      queryKey: ["me"],
      queryFn: obtenerMiPerfil,
      staleTime: 0,
    });
    await queryClient.invalidateQueries({ queryKey: ["auth", "identities"] });
    const destinoBase = obtenerRutaPostLogin(respuestaPerfil.perfil, respuestaPerfil.usuario);
    destinoGuardado = consumirDestino();
    if (!mostroToastExito && destinoGuardado === "/app/perfil") {
      toast.success("¡Acceso vinculado correctamente!");
    }
    const destino =
      destinoBase.startsWith("/onboarding")
        ? destinoBase
        : destinoGuardado ?? destinoBase;

    if (estaActivo()) {
      navegar({ to: destino, replace: true });
    }
  } catch (error) {
    const mensajeTraducido = obtenerMensajeError(error, "oauth");
    const destinoRetorno = destinoGuardado ?? consumirDestino();
    const volverAPerfilConSesion =
      Boolean(destinoRetorno && destinoRetorno.startsWith("/app")) && tieneSesionActiva();

    notificarErrorVisible({
      clave: volverAPerfilConSesion ? "auth:callback:link" : "auth:callback",
      error: new Error(mensajeTraducido),
      mensajeFallback: "No pudimos terminar de procesar el inicio de sesión.",
      descripcion: volverAPerfilConSesion
        ? "Tu sesión actual sigue activa."
        : "Serás redirigido al inicio de sesión para reintentar el acceso.",
    });

    if (estaActivo()) {
      if (volverAPerfilConSesion && destinoRetorno) {
        navegar({ to: destinoRetorno, replace: true });
      } else {
        navegar({ to: "/login", search: { redirect: "/app" }, replace: true });
      }
    }
  }
}

function AuthCallbackPage() {
  const navigate = useNavigate();

  useEffect(() => {
    let activo = true;
    void resolverRedireccionAuthCallback({
      estaActivo: () => activo,
      navegar: (opciones) => void navigate(opciones as never),
      capturarSesion: capturarSesionDesdeCallback,
      obtenerMiPerfil,
    });

    return () => {
      activo = false;
    };
  }, [navigate]);

  return (
    <main
      className="min-h-dvh flex flex-col items-center justify-center gap-3 p-6 text-center bg-[#f7f4ec] text-[#123b2c]"
      aria-live="polite"
    >
      <LoaderCircle className="animate-spin text-[#2e9e5b]" size={36} aria-hidden="true" />
      <h1 className="text-lg font-extrabold">Completando tu inicio de sesión…</h1>
      <p className="text-sm text-slate-600 max-w-sm">
        Estamos verificando tu cuenta y sincronizando tu progreso en Semillas.
      </p>
    </main>
  );
}
