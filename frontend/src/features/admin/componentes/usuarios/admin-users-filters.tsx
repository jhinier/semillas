import { Search, SlidersHorizontal, X } from "lucide-react";

import type { CatalogosUsuariosAdmin, EstadoUsuarioAdmin } from "../../admin.api";
import { AdminSelect } from "../admin-select";
import type { UserStats } from "./admin-users-summary";

type Props = {
  searchValue: string;
  onSearchChange: (value: string) => void;
  selectedRol: string;
  onRolChange: (value: string) => void;
  selectedFranja: string;
  onFranjaChange: (value: string) => void;
  selectedEstado: EstadoUsuarioAdmin | "";
  onEstadoChange: (value: string) => void;
  selectedClub: string;
  onClubChange: (value: string) => void;
  catalogos: CatalogosUsuariosAdmin;
  stats?: UserStats;
  tieneFiltros: boolean;
  onClear: () => void;
};

export function AdminUsersFilters({
  searchValue,
  onSearchChange,
  selectedRol,
  onRolChange,
  selectedFranja,
  onFranjaChange,
  selectedEstado,
  onEstadoChange,
  selectedClub,
  onClubChange,
  catalogos,
  stats,
  tieneFiltros,
  onClear,
}: Props) {
  const registrados = stats?.registrados ?? 0;
  const invitados = stats?.invitados ?? 0;

  const roleTabs = [
    { value: "", label: "Todos", count: stats?.total },
    { value: "registrados", label: "Registrados", count: registrados },
    { value: "usuario", label: "Estudiantes", count: stats?.estudiantes },
    { value: "padre", label: "Padres o tutores", count: stats?.padres },
    { value: "administrador", label: "Administradores", count: stats?.administradores },
    { value: "invitado", label: "Invitados", count: invitados },
  ];

  return (
    <section className="admin-users-toolbar" aria-label="Filtros de usuarios">
      <div className="admin-users-role-tabs" role="tablist" aria-label="Segmento de usuarios">
        {roleTabs.map((tab) => {
          const isActive = selectedRol === tab.value;
          return (
            <button
              key={tab.value || "todos"}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`admin-users-role-tab ${isActive ? "is-active" : ""}`}
              onClick={() => onRolChange(tab.value)}
            >
              <span>{tab.label}</span>
              {typeof tab.count === "number" ? <em>{tab.count}</em> : null}
            </button>
          );
        })}
      </div>

      <div className="admin-users-filters">
        <div className="admin-users-search">
          <Search size={17} aria-hidden="true" />
          <input
            value={searchValue}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Buscar por nombre, apodo o correo…"
            aria-label="Buscar usuarios"
          />
          {searchValue ? (
            <button type="button" onClick={() => onSearchChange("")} aria-label="Limpiar búsqueda">
              <X size={15} />
            </button>
          ) : null}
        </div>

        <AdminSelect
          variant="filter"
          ariaLabel="Filtrar por rol"
          value={selectedRol}
          onChange={onRolChange}
          options={[
            { value: "", label: "Todos los roles", count: stats?.total },
            { value: "registrados", label: "Cuentas registradas", count: registrados, dotColor: "#6c37f5" },
            { value: "administrador", label: "Administradores", count: stats?.administradores, dotColor: "#147d3e" },
            { value: "usuario", label: "Estudiantes", count: stats?.estudiantes, dotColor: "#3f63b8" },
            { value: "padre", label: "Padres o tutores", count: stats?.padres, dotColor: "#b95b1a" },
            { value: "invitado", label: "Invitados", count: invitados, dotColor: "#8b5cf6" },
          ]}
        />

        <AdminSelect
          variant="filter"
          ariaLabel="Filtrar por franja etaria"
          value={selectedFranja}
          onChange={onFranjaChange}
          options={[
            { value: "", label: "Todas las franjas" },
            ...(catalogos?.grupos_edad ?? []).map((grupo) => ({
              value: grupo.id,
              label: `${grupo.nombre} (${grupo.edad_minima}–${grupo.edad_maxima})`,
            })),
          ]}
        />

        <AdminSelect
          variant="filter"
          ariaLabel="Filtrar por estado"
          value={selectedEstado}
          onChange={onEstadoChange}
          options={[
            { value: "", label: "Todos los estados", count: stats?.total },
            { value: "activo", label: "Activos (30 días)", count: stats?.activos, dotColor: "#159447" },
            { value: "inactivo", label: "Inactivos / sin uso", count: stats?.inactivos, dotColor: "#64748b" },
            { value: "pendiente", label: "Invitación pendiente", count: stats?.pendientes, dotColor: "#c57b12" },
            { value: "bloqueado", label: "Bloqueados", count: stats?.bloqueados, dotColor: "#dc2626" },
          ]}
        />

        <AdminSelect
          variant="filter"
          ariaLabel="Filtrar por club"
          value={selectedClub}
          onChange={onClubChange}
          options={[
            { value: "", label: "Todos los clubes" },
            ...(catalogos?.clubes ?? []).map((club) => ({
              value: club.id,
              label: club.nombre,
            })),
          ]}
        />

        {tieneFiltros ? (
          <button type="button" className="admin-users-filter-clear" onClick={onClear}>
            <SlidersHorizontal size={15} />
            Limpiar
          </button>
        ) : null}
      </div>
    </section>
  );
}
