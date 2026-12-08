import { useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { obtenerMiPerfil, reclamarCuentaInvitada } from "../features/perfil/profile.api";
import { obtenerRutaPostLogin } from "../shared/auth/post-login";
import { sincronizarSesionAutenticada } from "../shared/auth/supabase";
import { sessionStorageApi } from "../shared/api/session";
import { migrarInvitadoSiCorresponde } from "../features/auth/migracion-invitado";
import { queryClient } from "../app/query-client";
import { notificarErrorVisible } from "../shared/feedback/error-feedback";

export const Route = createFileRoute("/auth/callback")({
  component: AuthCallbackPage,
});

type ResolverRedireccionAuthCallbackDependencias = {
  estaActivo: () => boolean;
  navegar: (opciones: { to: string; replace?: boolean; search?: { redirect?: string } }) => void;
  sincronizarSesionAutenticada: typeof sincronizarSesionAutenticada;
  obtenerMiPerfil: typeof obtenerMiPerfil;
};

function consumirRedirectGuardado(): string | null {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const raw = sessionStorage.getItem("semillas_auth_redirect");
    sessionStorage.removeItem("semillas_auth_redirect");
    if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
    return raw;
  } catch {
    return null;
  }
}

export async function resolverRedireccionAuthCallback({
  estaActivo,
  navegar,
  sincronizarSesionAutenticada,
  obtenerMiPerfil,
}: ResolverRedireccionAuthCallbackDependencias) {
  try {
    await sincronizarSesionAutenticada();
    await migrarInvitadoSiCorresponde({
      guestUserId: sessionStorageApi.getGuestUserId(),
      accessToken: sessionStorageApi.getAccessToken(),
      vincularCuenta: reclamarCuentaInvitada,
      limpiarSesionInvitado: () => sessionStorageApi.clearGuestSession(),
    }).catch(() => {
      sessionStorageApi.clearGuestSession();
    });
    queryClient.removeQueries({ queryKey: ["me"] });

    const respuestaPerfil = await queryClient.ensureQueryData({
      queryKey: ["me"],
      queryFn: obtenerMiPerfil,
    });
    const destinoPorRol = obtenerRutaPostLogin(respuestaPerfil.perfil, respuestaPerfil.usuario);
    const redirectGuardado = consumirRedirectGuardado();
    const destino =
      redirectGuardado &&
      redirectGuardado !== "/onboarding" &&
      (!redirectGuardado.startsWith("/admin") || respuestaPerfil.usuario?.rol === "administrador")
        ? redirectGuardado
        : destinoPorRol;

    if (estaActivo()) {
      if (destino.includes("?") && typeof window !== "undefined") {
        window.location.replace(destino);
      } else {
        navegar({ to: destino, replace: true });
      }
    }
  } catch (error) {
    notificarErrorVisible({
      clave: "auth:callback",
      error,
      mensajeFallback: "No pudimos terminar de procesar el inicio de sesión.",
      descripcion: "Serás redirigido al inicio de sesión para reintentar el acceso.",
    });

    if (estaActivo()) {
      navegar({ to: "/login", search: { redirect: "/app" }, replace: true });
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
      sincronizarSesionAutenticada,
      obtenerMiPerfil,
    });

    return () => {
      activo = false;
    };
  }, [navigate]);

  return <div aria-live="polite">Procesando inicio de sesión...</div>;
}
