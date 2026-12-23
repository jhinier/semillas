import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import type { GrupoEdad } from "@/shared/api/api";
import { obtenerGruposEdad } from "@/features/catalog/catalog.api";
import imagenSemillas from "@/assets/images/Ilustraciones/Semilla.webp";
import imagenExploradores from "@/assets/images/Ilustraciones/Exploradores.webp";
import imagenEmbajadores from "@/assets/images/Ilustraciones/Embajadores.webp";

const imagenPorCodigo: Record<string, string> = {
  semillas: imagenSemillas,
  exploradores: imagenExploradores,
  embajadores: imagenEmbajadores,
};

export const fallbacksGrupoEdad: GrupoEdad[] = [
  {
    id: "semillas",
    codigo: "semillas",
    nombre: "Semillas",
    edad_minima: 5,
    edad_maxima: 8,
    descripcion: "Descubre a Dios a través de historias y actividades sencillas.",
    imagen_url: imagenSemillas,
    orden: 1,
  },
  {
    id: "exploradores",
    codigo: "exploradores",
    nombre: "Exploradores",
    edad_minima: 9,
    edad_maxima: 12,
    descripcion: "Aprende más de Dios y entiende su Palabra.",
    imagen_url: imagenExploradores,
    orden: 2,
  },
  {
    id: "embajadores",
    codigo: "embajadores",
    nombre: "Embajadores",
    edad_minima: 13,
    edad_maxima: 17,
    descripcion: "Profundiza en tu fe y vive con más propósito.",
    imagen_url: imagenEmbajadores,
    orden: 3,
  },
];

const REGEX_UUID =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function esUuidValido(valor: string | null | undefined): valor is string {
  return Boolean(valor && REGEX_UUID.test(valor.trim()));
}

export function resolverIdGrupoEdad(
  valorGuardado: string | null | undefined,
  grupos: GrupoEdad[],
): string | null {
  const limpio = valorGuardado?.trim();
  if (!limpio) return null;

  const encontrado = grupos.find(
    (grupo) => grupo.id === limpio || grupo.codigo.toLowerCase() === limpio.toLowerCase(),
  );
  if (encontrado && esUuidValido(encontrado.id)) {
    return encontrado.id;
  }

  return esUuidValido(limpio) ? limpio : null;
}

export function useOnboardingPage() {
  const navigate = useNavigate();
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  const ageGroupsQuery = useQuery({
    queryKey: ["catalog", "age-groups"],
    queryFn: obtenerGruposEdad,
    staleTime: 1000 * 60 * 60,
  });

  const data = useMemo(() => {
    if (ageGroupsQuery.data && ageGroupsQuery.data.length > 0) {
      return ageGroupsQuery.data.map((grupo) => ({
        ...grupo,
        imagen_url: grupo.imagen_url ?? imagenPorCodigo[grupo.codigo] ?? null,
      }));
    }

    return fallbacksGrupoEdad;
  }, [ageGroupsQuery.data]);

  useEffect(() => {
    // Si el usuario seleccionó un fallback (ej. "exploradores") antes de que cargara
    // el catálogo real, lo actualizamos automáticamente al UUID real de la BD.
    if (selectedGroupId && ageGroupsQuery.data && ageGroupsQuery.data.length > 0) {
      const resuelto = resolverIdGrupoEdad(selectedGroupId, ageGroupsQuery.data);
      if (resuelto && resuelto !== selectedGroupId) {
        setSelectedGroupId(resuelto);
        localStorage.setItem("onboarding_grupo_edad_id", resuelto);
      }
      return;
    }

    const savedId =
      localStorage.getItem("onboarding_grupo_edad_id") ??
      localStorage.getItem("onboarding_grupo_edad_codigo");
    if (!savedId) return;

    const coincidencia = data.find(
      (grupo) => grupo.id === savedId || grupo.codigo === savedId,
    );
    if (coincidencia) {
      setSelectedGroupId(coincidencia.id);
    }
  }, [ageGroupsQuery.data, data, selectedGroupId]);

  const handleContinue = useCallback(() => {
    if (!selectedGroupId) return;

    const seleccionado = data.find(
      (grupo) => grupo.id === selectedGroupId || grupo.codigo === selectedGroupId,
    );
    const idParaGuardar =
      (ageGroupsQuery.data ? resolverIdGrupoEdad(selectedGroupId, ageGroupsQuery.data) : null) ??
      seleccionado?.id ??
      selectedGroupId;

    localStorage.setItem("onboarding_grupo_edad_id", idParaGuardar);
    if (seleccionado?.codigo) {
      localStorage.setItem("onboarding_grupo_edad_codigo", seleccionado.codigo);
    }
    navigate({ to: "/onboarding/customize" as never });
  }, [ageGroupsQuery.data, data, selectedGroupId, navigate]);

  return {
    selectedGroupId,
    setSelectedGroupId,
    isHelpOpen,
    setIsHelpOpen,
    ageGroupsQuery,
    data,
    handleContinue,
  };
}
