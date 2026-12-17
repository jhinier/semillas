import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { crearSesionInvitado, iniciarSesionFacebook, iniciarSesionGoogle } from "@/features/auth/auth.api";
import { sessionStorageApi } from "@/shared/api/session";
import { sincronizarSesionAutenticada } from "@/shared/auth/supabase";
import { obtenerMiPerfil, reclamarCuentaInvitada } from "@/features/perfil/profile.api";
import { esFacebookPermitidoEnOrigen, estaGoogleHabilitado, obtenerRedirectGoogle, obtenerRedirectFacebook } from "@/features/auth/social-login";
import { obtenerRutaPostLogin } from "@/shared/auth/post-login";
import { descartarConflictoVinculacion } from "@/shared/auth/conflicto-vinculacion";
import { migrarInvitadoSiCorresponde } from "../migracion-invitado";

type UseLoginPageOptions = {
  redirectTo: string;
};

export function useLoginPage({ redirectTo }: UseLoginPageOptions) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tabActivo, setTabActivo] = useState<"social" | "email">("social");
  const facebookDisponible = esFacebookPermitidoEnOrigen(window.location.origin);
  const googleDisponible = estaGoogleHabilitado();

  const guestMutation = useMutation({
    mutationFn: crearSesionInvitado,
    onSuccess(data) {
      sessionStorageApi.setGuestUserId(data.autenticacion.valor);
      sessionStorageApi.setGuestToken(data.autenticacion.token);
      navigate({ to: "/onboarding" });
    },
  });

  const googleMutation = useMutation({
    mutationFn: () => {
      try {
        sessionStorage.setItem("semillas_auth_redirect", redirectTo);
      } catch {
        // ignorar si sessionStorage no está disponible
      }
      return iniciarSesionGoogle(obtenerRedirectGoogle(window.location.origin));
    },
  });

  const facebookMutation = useMutation({
    mutationFn: () => {
      try {
        sessionStorage.setItem("semillas_auth_redirect", redirectTo);
      } catch {
        // ignorar si sessionStorage no está disponible
      }
      return iniciarSesionFacebook(obtenerRedirectFacebook(window.location.origin));
    },
  });

  const handleEmailSuccess = async () => {
    await sincronizarSesionAutenticada();
    queryClient.removeQueries({ queryKey: ["me"] });
    const guestUserId = sessionStorageApi.getGuestUserId();
    const guestToken = sessionStorageApi.getGuestToken();
    if (guestUserId && !guestToken) {
      sessionStorageApi.clearGuestSession();
    } else if (guestUserId && guestToken) {
      try {
        await migrarInvitadoSiCorresponde({
          guestUserId,
          accessToken: sessionStorageApi.getAccessToken(),
          vincularCuenta: reclamarCuentaInvitada,
          limpiarSesionInvitado: () => sessionStorageApi.clearGuestSession(),
        });
      } catch (e) {
        console.warn("No se pudo migrar la cuenta de invitado:", e);
        sessionStorageApi.clearGuestSession();
        descartarConflictoVinculacion();
      }
    }
    const perfilRespuesta = await queryClient.fetchQuery({
      queryKey: ["me"],
      queryFn: obtenerMiPerfil,
    });
    const rutaPostLogin = obtenerRutaPostLogin(perfilRespuesta.perfil, perfilRespuesta.usuario);
    const destino =
      perfilRespuesta.usuario?.rol === "administrador"
        ? (redirectTo.startsWith("/admin") || redirectTo.startsWith("/app") ? redirectTo : "/admin")
        : (redirectTo === "/onboarding" ? rutaPostLogin : redirectTo);
    navigate({ to: destino });
  };

  return {
    tabActivo,
    setTabActivo,
    guestMutation,
    googleMutation,
    facebookMutation,
    googleDisponible,
    handleEmailSuccess,
    facebookDisponible,
  };
}
