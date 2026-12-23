import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, LoaderCircle, RefreshCcw } from "lucide-react";
import { toast } from "sonner";
import { obtenerGruposEdad } from "@/features/catalog/catalog.api";
import {
  actualizarPerfil,
  obtenerMiGamificacion,
  obtenerMiPerfil,
  obtenerMiProgreso,
  type ActualizarPerfilDatos,
} from "@/features/perfil/profile.api";
import { ProfileDashboard } from "@/features/perfil/profile-dashboard";
import type { ProfileSection } from "@/features/perfil/componentes/profile-section-nav";
import { iniciarSesionFacebook, iniciarSesionGoogle, supabase, vincularGoogle } from "@/shared/auth/supabase";
import {
  esFacebookPermitidoEnOrigen,
  guardarDestinoPostAuth,
  obtenerRedirectFacebook,
  obtenerRedirectGoogle,
} from "@/features/auth/social-login";
import { obtenerMensajeError } from "@/features/auth/utils/auth-errors.utils";
import { obtenerOrigenSitio } from "@/shared/config/env";
import { hasSession } from "@/shared/api/auth-guard";
import { useAppLayout } from "@/shared/layout/hooks/use-app-layout";
import "./app-perfil.css";

function normalizarSeccion(value: unknown): ProfileSection {
  return value === "editar" || value === "ajustes" ? value : "resumen";
}

export const Route = createFileRoute("/app/perfil")({
  validateSearch: (search: Record<string, unknown>): {
    seccion?: Exclude<ProfileSection, "resumen">;
  } => {
    if (search.seccion === "editar" || search.seccion === "ajustes") {
      return { seccion: search.seccion };
    }
    return {};
  },
  component: ProfilePage,
});

function ProfilePage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const { handleLogout } = useAppLayout();

  const sesionActiva = hasSession();

  const meQuery = useQuery({
    queryKey: ["me"],
    queryFn: obtenerMiPerfil,
    enabled: sesionActiva,
    staleTime: 1000 * 60 * 5,
  });
  const gamificacionQuery = useQuery({
    queryKey: ["gamification", "me"],
    queryFn: obtenerMiGamificacion,
    enabled: sesionActiva,
    staleTime: 1000 * 60 * 3,
  });
  const progresoQuery = useQuery({
    queryKey: ["progress"],
    queryFn: obtenerMiProgreso,
    enabled: sesionActiva,
    staleTime: 1000 * 60 * 3,
  });
  const gruposEdadQuery = useQuery({
    queryKey: ["catalog", "age-groups"],
    queryFn: obtenerGruposEdad,
    staleTime: 1000 * 60 * 60,
  });
  const identidadesQuery = useQuery({
    queryKey: ["auth", "identities"],
    queryFn: async () => {
      const { data } = await supabase.auth.getUser();
      return data.user?.identities ?? [];
    },
    enabled: sesionActiva,
    staleTime: 1000 * 60 * 2,
  });

  const actualizarMutation = useMutation({
    mutationFn: (data: ActualizarPerfilDatos) => actualizarPerfil(data),
    onSuccess: async (perfilActualizado) => {
      queryClient.setQueryData<Awaited<ReturnType<typeof obtenerMiPerfil>>>(
        ["me"],
        (actual) =>
          actual
            ? {
                ...actual,
                perfil: { ...actual.perfil, ...perfilActualizado },
              }
            : actual,
      );
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      toast.success("Perfil actualizado");
      void navigate({ search: { seccion: undefined }, replace: true });
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "No se pudo actualizar el perfil");
    },
  });

  const usuario = meQuery.data?.usuario;
  const perfil = meQuery.data?.perfil;
  const estaCargando =
    meQuery.isLoading ||
    gamificacionQuery.isLoading ||
    progresoQuery.isLoading ||
    gruposEdadQuery.isLoading;
  const tieneError =
    (meQuery.isError && !meQuery.data) ||
    (gamificacionQuery.isError && !gamificacionQuery.data) ||
    (progresoQuery.isError && !progresoQuery.data) ||
    (gruposEdadQuery.isError && !gruposEdadQuery.data);
  const esInvitado = usuario?.proveedor === "invitado";

  function cambiarSeccion(seccion: ProfileSection) {
    void navigate({
      search: { seccion: seccion === "resumen" ? undefined : seccion },
      replace: true,
    });
  }

  const origenSitio = obtenerOrigenSitio();
  const facebookDisponible = esFacebookPermitidoEnOrigen(origenSitio);

  async function linkGoogle() {
    try {
      const redirectCallback = obtenerRedirectGoogle(origenSitio);
      guardarDestinoPostAuth("/app/perfil");
      if (esInvitado) {
        await iniciarSesionGoogle(redirectCallback);
        return;
      }
      await vincularGoogle(redirectCallback);
    } catch (error) {
      guardarDestinoPostAuth(null);
      toast.error(obtenerMensajeError(error, "oauth"));
    }
  }

  async function linkFacebook() {
    try {
      const redirectCallback = obtenerRedirectFacebook(origenSitio);
      guardarDestinoPostAuth("/app/perfil");
      await iniciarSesionFacebook(redirectCallback);
    } catch (error) {
      toast.error(obtenerMensajeError(error, "oauth"));
    }
  }

  function linkCorreo() {
    void navigate({
      to: "/login",
      search: {
        redirect: "/app/perfil",
        tab: "email",
        modo: "registrarse",
      },
    });
  }

  function recargar() {
    void Promise.all([
      meQuery.refetch(),
      gamificacionQuery.refetch(),
      progresoQuery.refetch(),
      gruposEdadQuery.refetch(),
    ]);
  }

  if (estaCargando) {
    return (
      <div className="profile-loading-state" aria-live="polite">
        <LoaderCircle className="animate-spin" size={30} aria-hidden="true" />
        <span>Preparando tu perfil...</span>
      </div>
    );
  }

  if (tieneError || !perfil) {
    return (
      <div className="profile-error-state" role="alert">
        <AlertCircle size={32} aria-hidden="true" />
        <h1>No pudimos cargar tu perfil</h1>
        <p>{!navigator.onLine ? "Sin conexión. Conéctate para ver tu perfil completo." : "Revisa tu conexión e inténtalo nuevamente."}</p>
        <button type="button" className="profile-primary-button" onClick={recargar}>
          <RefreshCcw size={18} aria-hidden="true" />
          Reintentar
        </button>
      </div>
    );
  }

  const googleVinculado =
    usuario?.proveedor === "google" ||
    Boolean(identidadesQuery.data?.some((identidad) => identidad.provider === "google"));

  return (
    <ProfileDashboard
      usuario={usuario}
      perfil={perfil}
      gamificacion={gamificacionQuery.data}
      progreso={progresoQuery.data}
      gruposEdad={gruposEdadQuery.data ?? []}
      googleVinculado={googleVinculado}
      activeSection={normalizarSeccion(search.seccion)}
      isSaving={actualizarMutation.isPending}
      onSectionChange={cambiarSeccion}
      onSaveProfile={(data) => actualizarMutation.mutate(data)}
      onVincularGoogle={() => void linkGoogle()}
      onVincularFacebook={facebookDisponible ? () => void linkFacebook() : undefined}
      onVincularCorreo={linkCorreo}
      onVerLogros={() => void navigate({ to: "/app/logros" })}
      onEmpezarTema={() => void navigate({ to: "/app/temas" })}
      onCerrarSesion={() => void handleLogout()}
    />
  );
}
