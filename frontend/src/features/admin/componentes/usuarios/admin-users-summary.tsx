import { Clock3, ShieldCheck, UserCheck, UserMinus, UserX, Users } from "lucide-react";

export type UserStats = {
  total: number;
  registrados?: number;
  invitados?: number;
  activos: number;
  inactivos?: number;
  pendientes: number;
  bloqueados: number;
  administradores: number;
  estudiantes?: number;
  padres: number;
};

type Props = {
  stats: UserStats;
  selectedRol?: string;
  selectedEstado?: string;
  onSelectFilter?: (filtro: { rol?: string; estado?: string }) => void;
};

export function AdminUsersSummary({
  stats,
  selectedRol = "",
  selectedEstado = "",
  onSelectFilter,
}: Props) {
  const registrados = stats.registrados ?? Math.max(0, stats.total - (stats.invitados ?? 0));
  const inactivos =
    stats.inactivos ??
    Math.max(0, stats.total - stats.activos - stats.pendientes - stats.bloqueados);

  const items = [
    {
      key: "registrados",
      label: "Cuentas registradas",
      value: registrados,
      helper: `${stats.administradores} admin · ${stats.estudiantes ?? 0} estudiantes · ${stats.padres} padres`,
      icon: Users,
      tone: "violet",
      active: selectedRol === "registrados",
      onClick: () =>
        onSelectFilter?.({ rol: selectedRol === "registrados" ? "" : "registrados", estado: "" }),
    },
    {
      key: "activos",
      label: "Activos (últimos 30 días)",
      value: stats.activos,
      helper: "Con sesión o progreso reciente",
      icon: UserCheck,
      tone: "emerald",
      active: selectedEstado === "activo",
      onClick: () =>
        onSelectFilter?.({ estado: selectedEstado === "activo" ? "" : "activo" }),
    },
    {
      key: "inactivos",
      label: "Sin uso reciente",
      value: inactivos,
      helper: "Más de 30 días o 0 eventos",
      icon: UserMinus,
      tone: "amber",
      active: selectedEstado === "inactivo",
      onClick: () =>
        onSelectFilter?.({ estado: selectedEstado === "inactivo" ? "" : "inactivo" }),
    },
    stats.pendientes > 0 && stats.bloqueados === 0
      ? {
          key: "pendientes",
          label: "Invitaciones pendientes",
          value: stats.pendientes,
          helper: "Aún no iniciaron sesión",
          icon: Clock3,
          tone: "amber",
          active: selectedEstado === "pendiente",
          onClick: () =>
            onSelectFilter?.({ estado: selectedEstado === "pendiente" ? "" : "pendiente" }),
        }
      : {
          key: "bloqueados",
          label: "Acceso bloqueado",
          value: stats.bloqueados,
          helper:
            stats.pendientes > 0
              ? `${stats.pendientes} invitaciones pendientes`
              : "Sin cuentas bloqueadas",
          icon: UserX,
          tone: "rose",
          active: selectedEstado === "bloqueado",
          onClick: () =>
            onSelectFilter?.({ estado: selectedEstado === "bloqueado" ? "" : "bloqueado" }),
        },
  ];

  return (
    <section className="admin-users-metrics" aria-label="Resumen de usuarios">
      {items.map((item) => {
        const InteractiveTag = onSelectFilter ? "button" : "article";
        return (
          <InteractiveTag
            key={item.key}
            {...(onSelectFilter ? { type: "button" as const, onClick: item.onClick } : {})}
            className={[
              "admin-users-metric",
              `admin-users-metric--${item.tone}`,
              item.active ? "is-active" : "",
              onSelectFilter ? "is-interactive" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <span className="admin-users-metric__icon" aria-hidden="true">
              <item.icon size={19} strokeWidth={2} />
            </span>
            <div>
              <p>{item.label}</p>
              <strong>{item.value.toLocaleString("es-EC")}</strong>
              <small>{item.helper}</small>
            </div>
          </InteractiveTag>
        );
      })}
      <span className="sr-only">
        <ShieldCheck /> {stats.administradores} administradores
      </span>
    </section>
  );
}
