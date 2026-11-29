import { useDeferredValue, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { obtenerAvatarRespaldo, resolverAvatar } from "@/shared/constants/avatares";
import {
  obtenerUsuariosAdmin,
  type EstadoUsuarioAdmin,
  type UsuarioAdmin,
} from "../admin.api";

export function avatarUsuario(usuario: Pick<UsuarioAdmin, "id" | "perfil">) {
  const preferido = usuario.perfil?.clave_avatar || usuario.perfil?.avatar_url;
  return resolverAvatar(preferido, usuario.id);
}

export function avatarRespaldoUsuario(usuarioId: string) {
  return obtenerAvatarRespaldo(usuarioId);
}

export function etiquetaRol(rol: UsuarioAdmin["rol"]) {
  return {
    administrador: "Administrador",
    padre: "Padre/Madre",
    usuario: "Estudiante",
    invitado: "Invitado",
  }[rol];
}

export function etiquetaUltimoAcceso(fecha: string | null) {
  if (!fecha) return "Sin actividad";
  const valor = new Date(fecha);
  if (Number.isNaN(valor.getTime())) return "Sin registro";
  return new Intl.DateTimeFormat("es-EC", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(valor);
}

export function useAdminUsers() {
  const [searchValue, setSearchValue] = useState("");
  const [selectedRol, setSelectedRol] = useState("");
  const [selectedFranja, setSelectedFranja] = useState("");
  const [selectedEstado, setSelectedEstado] = useState<EstadoUsuarioAdmin | "">("");
  const [selectedClub, setSelectedClub] = useState("");
  const [paginaActual, setPaginaActual] = useState(1);
  const [porPagina, setPorPagina] = useState(20);
  const [seleccionados, setSeleccionados] = useState<Set<string>>(new Set());

  const busquedaDiferida = useDeferredValue(searchValue.trim());
  const offset = (paginaActual - 1) * porPagina;

  const usersQuery = useQuery({
    queryKey: [
      "admin",
      "users",
      busquedaDiferida,
      selectedRol,
      selectedFranja,
      selectedEstado,
      selectedClub,
      porPagina,
      offset,
    ],
    queryFn: () =>
      obtenerUsuariosAdmin({
        q: busquedaDiferida || undefined,
        rol: selectedRol || undefined,
        grupo_edad_id: selectedFranja || undefined,
        estado: selectedEstado || undefined,
        club_id: selectedClub || undefined,
        limit: porPagina,
        offset,
      }),
    placeholderData: (anterior) => anterior,
  });

  const usuarios = usersQuery.data?.usuarios ?? [];
  const total = usersQuery.data?.total ?? 0;

  const idsPagina = useMemo(() => usuarios.map((usuario) => usuario.id), [usuarios]);
  const todosSeleccionados =
    idsPagina.length > 0 && idsPagina.every((id) => seleccionados.has(id));

  function cambiarFiltro(setter: (valor: string) => void, valor: string) {
    setter(valor);
    setPaginaActual(1);
    setSeleccionados(new Set());
  }

  function toggleUsuario(usuarioId: string) {
    setSeleccionados((actuales) => {
      const siguientes = new Set(actuales);
      if (siguientes.has(usuarioId)) siguientes.delete(usuarioId);
      else siguientes.add(usuarioId);
      return siguientes;
    });
  }

  function togglePagina() {
    setSeleccionados((actuales) => {
      const siguientes = new Set(actuales);
      if (todosSeleccionados) idsPagina.forEach((id) => siguientes.delete(id));
      else idsPagina.forEach((id) => siguientes.add(id));
      return siguientes;
    });
  }

  function clearFilters() {
    setSearchValue("");
    setSelectedRol("");
    setSelectedFranja("");
    setSelectedEstado("");
    setSelectedClub("");
    setPaginaActual(1);
    setSeleccionados(new Set());
  }

  function cambiarPorPagina(cantidad: number) {
    setPorPagina(cantidad);
    setPaginaActual(1);
    setSeleccionados(new Set());
  }

  return {
    searchValue,
    setSearchValue: (valor: string) => cambiarFiltro(setSearchValue, valor),
    selectedRol,
    setSelectedRol: (valor: string) => cambiarFiltro(setSelectedRol, valor),
    selectedFranja,
    setSelectedFranja: (valor: string) => cambiarFiltro(setSelectedFranja, valor),
    selectedEstado,
    setSelectedEstado: (valor: string) =>
      cambiarFiltro(
        setSelectedEstado as (valor: string) => void,
        valor
      ),
    selectedClub,
    setSelectedClub: (valor: string) => cambiarFiltro(setSelectedClub, valor),
    paginaActual,
    setPaginaActual,
    porPagina,
    setPorPagina: cambiarPorPagina,
    isLoading: usersQuery.isLoading,
    isFetching: usersQuery.isFetching,
    isError: usersQuery.isError,
    error: usersQuery.error,
    refetch: usersQuery.refetch,
    usuarios,
    total,
    resumen: usersQuery.data?.resumen ?? {
      total: 0,
      registrados: 0,
      invitados: 0,
      activos: 0,
      inactivos: 0,
      pendientes: 0,
      bloqueados: 0,
      administradores: 0,
      estudiantes: 0,
      padres: 0,
    },
    catalogos: usersQuery.data?.catalogos ?? {
      grupos_edad: [],
      clubes: [],
      tutores: [],
    },
    seleccionados,
    seleccionadosIds: [...seleccionados],
    todosSeleccionados,
    toggleUsuario,
    togglePagina,
    limpiarSeleccion: () => setSeleccionados(new Set()),
    clearFilters,
    tieneFiltros: Boolean(
      searchValue ||
        selectedRol ||
        selectedFranja ||
        selectedEstado ||
        selectedClub
    ),
  };
}
