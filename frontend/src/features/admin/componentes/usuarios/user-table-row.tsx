import { ChevronRight, Mail, MoreHorizontal, Sparkles } from "lucide-react";

import type { UsuarioAdmin } from "../../admin.api";
import {
  avatarRespaldoUsuario,
  avatarUsuario,
  etiquetaRol,
  etiquetaUltimoAcceso,
} from "../../hooks/use-admin-users";

type Props = {
  usuario: UsuarioAdmin;
  selected: boolean;
  onToggle: () => void;
  onView: () => void;
  onEdit: () => void;
};

function estadoLabel(estado: UsuarioAdmin["estado"]) {
  return {
    activo: "Activo",
    inactivo: "Inactivo",
    pendiente: "Pendiente",
    bloqueado: "Bloqueado",
  }[estado];
}

function etiquetaProveedor(proveedor: UsuarioAdmin["proveedor"]) {
  return {
    google: "Google",
    facebook: "Facebook",
    correo: "Correo",
    invitado: "Sesión invitado",
  }[proveedor];
}

export type UserTableRow = UsuarioAdmin;

export function FilaUsuario({ usuario, selected, onToggle, onView, onEdit }: Props) {
  const clubes = (usuario.clubes ?? []).map((club) => club.nombre).join(", ");
  const franja = usuario.grupo_edad
    ? `${usuario.grupo_edad.nombre} · ${usuario.grupo_edad.edad_minima}–${usuario.grupo_edad.edad_maxima}`
    : "Sin franja";
  const xpTotal = usuario.progreso?.xp_total ?? 0;
  const eventos = usuario.progreso?.eventos ?? 0;
  const estadoActual = usuario.estado ?? (usuario.activo ? "activo" : "bloqueado");
  const apodoDistinto =
    usuario.perfil?.apodo &&
    usuario.perfil.apodo.trim().toLowerCase() !== usuario.nombre_visible.trim().toLowerCase()
      ? usuario.perfil.apodo.trim()
      : null;

  return (
    <tr className={selected ? "is-selected" : undefined}>
      <td className="admin-users-table__check">
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggle}
          aria-label={`Seleccionar a ${usuario.nombre_visible}`}
        />
      </td>
      <td>
        <button type="button" className="admin-users-person" onClick={onView}>
          <img
            src={avatarUsuario(usuario)}
            alt={`Avatar de ${usuario.nombre_visible}`}
            loading="lazy"
            onError={(event) => {
              const fallback = avatarRespaldoUsuario(usuario.id);
              if (event.currentTarget.src !== fallback) {
                event.currentTarget.src = fallback;
              }
            }}
          />
          <span>
            <strong>
              {usuario.nombre_visible}
              {apodoDistinto ? <em> · {apodoDistinto}</em> : null}
            </strong>
            <small>
              {usuario.correo ? (
                <>
                  <Mail size={12} />
                  {usuario.correo}
                </>
              ) : (
                <>
                  <Sparkles size={11} />
                  Cuenta sin correo · {etiquetaProveedor(usuario.proveedor)}
                </>
              )}
            </small>
          </span>
        </button>
      </td>
      <td>
        <span className={`admin-users-role admin-users-role--${usuario.rol}`}>
          {etiquetaRol(usuario.rol)}
        </span>
      </td>
      <td>
        <span className="admin-users-cell-main">{franja}</span>
      </td>
      <td>
        <span className="admin-users-cell-main">{clubes || "Sin club"}</span>
        {(usuario.vinculos_familiares ?? 0) > 0 ? (
          <small className="admin-users-cell-helper">
            {usuario.vinculos_familiares} vínculo{usuario.vinculos_familiares === 1 ? "" : "s"}
          </small>
        ) : null}
      </td>
      <td>
        <span className="admin-users-xp">{xpTotal.toLocaleString("es-EC")} XP</span>
        <small className="admin-users-cell-helper">{eventos} eventos</small>
      </td>
      <td>
        <span className={`admin-users-status admin-users-status--${estadoActual}`}>
          <i aria-hidden="true" />
          {estadoLabel(estadoActual)}
        </span>
      </td>
      <td>
        <span className="admin-users-cell-main">{etiquetaUltimoAcceso(usuario.ultimo_login_en)}</span>
      </td>
      <td className="admin-users-table__actions">
        <button type="button" onClick={onEdit} aria-label={`Editar ${usuario.nombre_visible}`}>
          <MoreHorizontal size={18} />
        </button>
        <button type="button" onClick={onView} aria-label={`Ver detalle de ${usuario.nombre_visible}`}>
          <ChevronRight size={18} />
        </button>
      </td>
    </tr>
  );
}
