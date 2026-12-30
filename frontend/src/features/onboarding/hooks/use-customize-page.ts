import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { obtenerGruposEdad } from "@/features/catalog/catalog.api";
import {
  actualizarPerfil,
  obtenerMiPerfil,
  type ActualizarPerfilDatos,
} from "@/features/perfil/profile.api";
import { hasSession } from "@/shared/api/auth-guard";
import { sessionStorageApi } from "@/shared/api/session";
import type { GrupoEdad, Perfil } from "@/shared/api/api";
import { leerNombreSugeridoDeGoogle } from "@/shared/auth/google-profile";
import { esApodoIncompleto } from "@/shared/auth/post-login";
import { esUuidValido, resolverIdGrupoEdad } from "./use-onboarding-page";

export function construirPayloadOnboarding(params: {
  nickname: string;
  selectedAvatar: number;
  grupoEdadGuardado: string | null | undefined;
  grupoEdadCodigoGuardado?: string | null | undefined;
  gruposEdad: GrupoEdad[];
  perfilActual?: Perfil | null;
}): ActualizarPerfilDatos {
  const grupoEdadResuelto =
    resolverIdGrupoEdad(params.grupoEdadGuardado, params.gruposEdad) ??
    resolverIdGrupoEdad(params.grupoEdadCodigoGuardado, params.gruposEdad) ??
    (esUuidValido(params.perfilActual?.grupo_edad_id)
      ? params.perfilActual!.grupo_edad_id
      : null);

  return {
    apodo: params.nickname.trim(),
    clave_avatar: String(params.selectedAvatar),
    url_avatar: null,
    ...(grupoEdadResuelto ? { grupo_edad_id: grupoEdadResuelto } : {}),
  };
}

export function useCustomizePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [grupoEdadId, setGrupoEdadId] = useState<string>("");
  const [grupoEdadCodigo, setGrupoEdadCodigo] = useState<string>("");
  const [nickname, setNickname] = useState<string>(() => leerNombreSugeridoDeGoogle());
  const [selectedAvatar, setSelectedAvatar] = useState<number>(1);
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  const ageGroupsQuery = useQuery({
    queryKey: ["catalog", "age-groups"],
    queryFn: obtenerGruposEdad,
    staleTime: 1000 * 60 * 60,
  });

  const meQuery = useQuery({
    queryKey: ["me"],
    queryFn: obtenerMiPerfil,
    enabled: hasSession(),
    staleTime: 1000 * 60 * 5,
  });

  useEffect(() => {
    const savedId = localStorage.getItem("onboarding_grupo_edad_id");
    const savedCode = localStorage.getItem("onboarding_grupo_edad_codigo");
    if (savedId) setGrupoEdadId(savedId);
    if (savedCode) setGrupoEdadCodigo(savedCode);
  }, []);

  useEffect(() => {
    const perfil = meQuery.data?.perfil;
    const usuario = meQuery.data?.usuario;
    if (!perfil) return;

    setNickname((actual) => {
      if (actual.trim().length > 0) return actual;
      return esApodoIncompleto(perfil.apodo, usuario?.correo) ? actual : perfil.apodo.trim();
    });

    const avatarNumero = Number(perfil.clave_avatar);
    if (Number.isInteger(avatarNumero) && avatarNumero >= 1 && avatarNumero <= 10) {
      setSelectedAvatar(avatarNumero);
    }
  }, [meQuery.data?.perfil, meQuery.data?.usuario]);

  const actualizarPerfilMutation = useMutation({
    mutationFn: actualizarPerfil,
    async onSuccess(perfilActualizado) {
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
      sessionStorageApi.clearOnboardingDraft();
      navigate({ to: "/app", replace: true });
    },
  });

  const handleFinish = () => {
    const payload = construirPayloadOnboarding({
      nickname,
      selectedAvatar,
      grupoEdadGuardado: grupoEdadId,
      grupoEdadCodigoGuardado: grupoEdadCodigo,
      gruposEdad: ageGroupsQuery.data ?? [],
      perfilActual: meQuery.data?.perfil,
    });
    actualizarPerfilMutation.mutate(payload);
  };

  const isButtonEnabled = nickname.trim().length > 0 && !actualizarPerfilMutation.isPending;

  return {
    nickname,
    setNickname,
    selectedAvatar,
    setSelectedAvatar,
    isHelpOpen,
    setIsHelpOpen,
    handleFinish,
    isButtonEnabled,
    actualizarPerfilMutation,
    navigateToBack: () => navigate({ to: "/onboarding" }),
  };
}
