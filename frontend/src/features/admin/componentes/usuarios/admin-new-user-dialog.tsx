import { useEffect, useState, type FormEvent } from "react";
import { Copy, MailPlus, UserRoundPlus, X } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { MAPA_AVATARES } from "@/shared/constants/avatares";
import {
  crearMenorAdmin,
  invitarUsuarioAdmin,
  type CatalogosUsuariosAdmin,
  type RolUsuarioAdmin,
} from "../../admin.api";
import { AdminSelect } from "../admin-select";

type Props = {
  open: boolean;
  mode: "invite" | "child";
  catalogos: CatalogosUsuariosAdmin;
  onClose: () => void;
};

const CLAVES_AVATAR = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];

export function AdminNewUserDialog({ open, mode, catalogos, onClose }: Props) {
  const queryClient = useQueryClient();
  const [nombre, setNombre] = useState("");
  const [correo, setCorreo] = useState("");
  const [apodo, setApodo] = useState("");
  const [rol, setRol] = useState<Exclude<RolUsuarioAdmin, "invitado">>("usuario");
  const [grupoEdadId, setGrupoEdadId] = useState("");
  const [clubId, setClubId] = useState("");
  const [tutorId, setTutorId] = useState("");
  const [relacion, setRelacion] = useState("representante");
  const [claveAvatar, setClaveAvatar] = useState("1");
  const [credencial, setCredencial] = useState<{ usuario_id: string; token: string } | null>(null);

  useEffect(() => {
    if (!open) {
      setNombre("");
      setCorreo("");
      setApodo("");
      setRol("usuario");
      setGrupoEdadId("");
      setClubId("");
      setTutorId("");
      setRelacion("representante");
      setClaveAvatar("1");
      setCredencial(null);
    }
  }, [open]);

  const inviteMutation = useMutation({
    mutationFn: () =>
      invitarUsuarioAdmin({
        nombre_visible: nombre.trim(),
        correo: correo.trim(),
        rol,
        apodo: apodo.trim() || undefined,
        grupo_edad_id: grupoEdadId || null,
        club_id: clubId || null,
        clave_avatar: claveAvatar,
        redirect_to: `${window.location.origin}/login`,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
      toast.success("Invitación enviada correctamente");
      onClose();
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "No se pudo enviar la invitación"),
  });

  const childMutation = useMutation({
    mutationFn: () =>
      crearMenorAdmin({
        nombre_visible: nombre.trim(),
        apodo: apodo.trim(),
        grupo_edad_id: grupoEdadId,
        tutor_id: tutorId || null,
        relacion,
        club_id: clubId || null,
        clave_avatar: claveAvatar,
      }),
    onSuccess: async (resultado) => {
      setCredencial(resultado.credencial_temporal);
      await queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
      toast.success("Perfil del menor creado");
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "No se pudo crear el perfil"),
  });

  if (!open) return null;

  const esMenor = mode === "child";
  const enviando = inviteMutation.isPending || childMutation.isPending;
  const valido = esMenor
    ? nombre.trim().length >= 2 && apodo.trim().length >= 2 && Boolean(grupoEdadId)
    : nombre.trim().length >= 2 && correo.includes("@");

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!valido || enviando) return;
    if (esMenor) childMutation.mutate();
    else inviteMutation.mutate();
  }

  async function copiarCredencial() {
    if (!credencial) return;
    await navigator.clipboard.writeText(
      `Usuario: ${credencial.usuario_id}\nToken: ${credencial.token}`,
    );
    toast.success("Credencial copiada");
  }

  return (
    <div
      className="admin-users-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target && !enviando) onClose();
      }}
    >
      <section
        className="admin-users-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-user-title"
      >
        <header>
          <div className="admin-users-dialog__heading">
            <span>{esMenor ? <UserRoundPlus /> : <MailPlus />}</span>
            <div>
              <small>{esMenor ? "Cuenta sin correo" : "Invitación segura"}</small>
              <h2 id="new-user-title">{esMenor ? "Registrar menor" : "Invitar usuario"}</h2>
              <p>
                {esMenor
                  ? "Crea un perfil infantil y entrega su credencial una sola vez."
                  : "La persona recibirá un enlace en su correo para activar su cuenta."}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={enviando} aria-label="Cerrar">
            <X />
          </button>
        </header>

        {credencial ? (
          <div className="admin-users-credential">
            <strong>Guarda esta credencial ahora</strong>
            <p>El token no volverá a mostrarse. Entrégalo únicamente al tutor responsable.</p>
            <dl>
              <div>
                <dt>ID de usuario</dt>
                <dd>{credencial.usuario_id}</dd>
              </div>
              <div>
                <dt>Token temporal</dt>
                <dd>{credencial.token}</dd>
              </div>
            </dl>
            <button type="button" onClick={copiarCredencial}>
              <Copy size={16} /> Copiar credencial
            </button>
          </div>
        ) : (
          <form onSubmit={submit}>
            <div className="admin-users-form-grid">
              <div className="admin-users-avatar-field is-wide">
                <span>Avatar del perfil</span>
                <div className="admin-users-avatar-picker" role="radiogroup" aria-label="Elegir avatar">
                  {CLAVES_AVATAR.map((clave) => (
                    <button
                      key={clave}
                      type="button"
                      role="radio"
                      aria-checked={claveAvatar === clave}
                      aria-label={`Avatar ${clave}`}
                      className={claveAvatar === clave ? "is-selected" : undefined}
                      onClick={() => setClaveAvatar(clave)}
                    >
                      <img src={MAPA_AVATARES[clave]} alt="" />
                    </button>
                  ))}
                </div>
              </div>

              <label className="is-wide">
                <span>Nombre visible</span>
                <input
                  value={nombre}
                  onChange={(event) => setNombre(event.target.value)}
                  placeholder="Ej. María Fernanda López"
                  autoFocus
                />
              </label>

              {esMenor ? (
                <label>
                  <span>Apodo</span>
                  <input
                    value={apodo}
                    onChange={(event) => setApodo(event.target.value)}
                    placeholder="Ej. Fer"
                  />
                </label>
              ) : (
                <label>
                  <span>Correo electrónico</span>
                  <input
                    type="email"
                    value={correo}
                    onChange={(event) => setCorreo(event.target.value)}
                    placeholder="nombre@correo.com"
                  />
                </label>
              )}

              {!esMenor ? (
                <div className="admin-users-field-block">
                  <span>Rol en la plataforma</span>
                  <AdminSelect
                    variant="field"
                    ariaLabel="Rol del usuario invitado"
                    value={rol}
                    onChange={(val) => setRol(val as Exclude<RolUsuarioAdmin, "invitado">)}
                    options={[
                      { value: "usuario", label: "Estudiante", dotColor: "#3f63b8" },
                      { value: "padre", label: "Padre o tutor", dotColor: "#b95b1a" },
                      { value: "administrador", label: "Administrador", dotColor: "#147d3e" },
                    ]}
                  />
                </div>
              ) : null}

              <div className="admin-users-field-block">
                <span>{esMenor ? "Franja etaria *" : "Franja etaria"}</span>
                <AdminSelect
                  variant="field"
                  ariaLabel="Franja etaria"
                  value={grupoEdadId}
                  onChange={setGrupoEdadId}
                  options={[
                    { value: "", label: esMenor ? "Selecciona una franja…" : "Sin franja asignada" },
                    ...catalogos.grupos_edad.map((grupo) => ({
                      value: grupo.id,
                      label: `${grupo.nombre} (${grupo.edad_minima}–${grupo.edad_maxima} años)`,
                    })),
                  ]}
                />
              </div>

              <div className="admin-users-field-block">
                <span>Club</span>
                <AdminSelect
                  variant="field"
                  ariaLabel="Club inicial"
                  value={clubId}
                  onChange={setClubId}
                  options={[
                    { value: "", label: "Sin club inicial" },
                    ...catalogos.clubes.map((club) => ({
                      value: club.id,
                      label: club.nombre,
                    })),
                  ]}
                />
              </div>

              {esMenor ? (
                <>
                  <div className="admin-users-field-block">
                    <span>Tutor responsable</span>
                    <AdminSelect
                      variant="field"
                      ariaLabel="Tutor responsable"
                      value={tutorId}
                      onChange={setTutorId}
                      options={[
                        { value: "", label: "Vincular después" },
                        ...catalogos.tutores.map((tutor) => ({
                          value: tutor.id,
                          label: tutor.nombre_visible,
                          sublabel: tutor.correo ?? undefined,
                        })),
                      ]}
                    />
                  </div>
                  <div className="admin-users-field-block">
                    <span>Relación familiar</span>
                    <AdminSelect
                      variant="field"
                      ariaLabel="Relación familiar"
                      value={relacion}
                      onChange={setRelacion}
                      options={[
                        { value: "representante", label: "Representante" },
                        { value: "madre", label: "Madre" },
                        { value: "padre", label: "Padre" },
                        { value: "tutor", label: "Tutor" },
                      ]}
                    />
                  </div>
                </>
              ) : (
                <label>
                  <span>Apodo opcional</span>
                  <input
                    value={apodo}
                    onChange={(event) => setApodo(event.target.value)}
                    placeholder="Nombre corto opcional"
                  />
                </label>
              )}
            </div>

            <footer>
              <button type="button" className="secondary" onClick={onClose} disabled={enviando}>
                Cancelar
              </button>
              <button type="submit" className="primary" disabled={!valido || enviando}>
                {enviando ? "Guardando…" : esMenor ? "Crear perfil" : "Enviar invitación"}
              </button>
            </footer>
          </form>
        )}

        {credencial ? (
          <footer className="admin-users-dialog__standalone-footer">
            <button type="button" className="primary" onClick={onClose}>
              Terminar
            </button>
          </footer>
        ) : null}
      </section>
    </div>
  );
}
