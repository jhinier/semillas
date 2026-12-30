import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { crearSesionInvitado, iniciarSesionFacebook, iniciarSesionGoogle } from "@/features/auth/auth.api";
import { sessionStorageApi } from "@/shared/api/session";
import { sincronizarSesionAutenticada } from "@/shared/auth/supabase";
import { obtenerMiPerfil } from "@/features/perfil/profile.api";
import {
  esFacebookPermitidoEnOrigen,
  estaGoogleHabilitado,
  guardarDestinoPostAuth,
  obtenerRedirectFacebook,
  obtenerRedirectGoogle,
} from "@/features/auth/social-login";
import { obtenerRutaPostLogin } from "@/shared/auth/post-login";
import { obtenerOrigenSitio } from "@/shared/config/env";
import { ejecutarMigracionCompletaInvitado } from "../migracion-invitado";
import { obtenerMensajeError } from "../utils/auth-errors.utils";
import type { ModoEmailAuth } from "./use-email-auth";

type UseLoginPageOptions = {
  redirectTo: string;
  tabInicial?: "social" | "email";
  modoInicial?: ModoEmailAuth;
};

export function useLoginPage({
  redirectTo,
  tabInicial = "social",
  modoInicial = "iniciar-sesion",
}: UseLoginPageOptions) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tabActivo, setTabActivo] = useState<"social" | "email">(tabInicial);
  const [socialError, setSocialError] = useState<string | null>(null);

  useEffect(() => {
    setTabActivo(tabInicial);
  }, [tabInicial]);

  const origenSitio = obtenerOrigenSitio();
  const facebookDisponible = esFacebookPermitidoEnOrigen(origenSitio);
  const googleDisponible = estaGoogleHabilitado();
  const tieneSesionInvitadoActiva = Boolean(
    sessionStorageApi.getGuestUserId() && sessionStorageApi.getGuestToken(),
  );

  const guestMutation = useMutation({
    mutationFn: crearSesionInvitado,
    onSuccess(data) {
      sessionStorageApi.clearOnboardingDraft();
      guardarDestinoPostAuth(null);
      queryClient.removeQueries({ queryKey: ["me"] });
      sessionStorageApi.setGuestUserId(data.autenticacion.valor);
      sessionStorageApi.setGuestToken(data.autenticacion.token);
      navigate({ to: "/onboarding" });
    },
  });

  const googleMutation = useMutation({
    mutationFn: () => {
      setSocialError(null);
      guardarDestinoPostAuth(redirectTo);
      return iniciarSesionGoogle(obtenerRedirectGoogle(origenSitio));
    },
    onError(error) {
      setSocialError(obtenerMensajeError(error, "oauth"));
    },
  });

  const facebookMutation = useMutation({
    mutationFn: () => {
      setSocialError(null);
      guardarDestinoPostAuth(redirectTo);
      return iniciarSesionFacebook(obtenerRedirectFacebook(origenSitio));
    },
    onError(error) {
      setSocialError(obtenerMensajeError(error, "oauth"));
    },
  });

  const handleEmailSuccess = async () => {
    sessionStorageApi.clearOnboardingDraft();
    await sincronizarSesionAutenticada();
    try {
      const resultadoMigracion = await ejecutarMigracionCompletaInvitado({
        permitirFusionEnConflicto: true,
      });
      if (resultadoMigracion.estado === "vinculada") {
        toast.success("¡Tu progreso de invitado se guardó en tu cuenta!");
      } else if (
        resultadoMigracion.estado === "fusionada-local" &&
        (resultadoMigracion.eventosMigrados > 0 || resultadoMigracion.perfilActualizado)
      ) {
        toast.success("Sincronizamos tu avance local con tu cuenta.");
      }
    } catch (e) {
      console.warn("No se pudo migrar la cuenta de invitado:", e);
      // Limpiamos la sesión de invitado para que no bloquee futuros inicios de sesión
      sessionStorageApi.clearGuestSession();
    }

    const perfilRespuesta = await queryClient.fetchQuery({
      queryKey: ["me"],
      queryFn: obtenerMiPerfil,
      staleTime: 0,
    });
    const rutaPostLogin = obtenerRutaPostLogin(perfilRespuesta.perfil, perfilRespuesta.usuario);
    const destino =
      rutaPostLogin.startsWith("/onboarding")
        ? rutaPostLogin
        : redirectTo === "/onboarding"
          ? rutaPostLogin
          : redirectTo;
    navigate({ to: destino as never, replace: true });
  };

  return {
    tabActivo,
    setTabActivo,
    modoInicial,
    socialError,
    tieneSesionInvitadoActiva,
    guestMutation,
    googleMutation,
    facebookMutation,
    googleDisponible,
    handleEmailSuccess,
    facebookDisponible,
  };
}
