import { ArrowRight, Crown, Users } from "lucide-react";
import type { Club } from "@/features/clubes/clubes.api";

interface SeccionClubesProps {
  clubes: Club[];
  cargando?: boolean;
  onVerClubes: () => void;
}

function formatearRolClub(rol?: string): string {
  if (rol === "propietario" || rol === "lider") return "Líder";
  return "Miembro";
}

export function SeccionClubes({ clubes, cargando = false, onVerClubes }: SeccionClubesProps) {
  return (
    <section className="profile-achievements-card">
      <div className="profile-section-heading">
        <div>
          <p className="profile-eyebrow">Comunidad</p>
          <h2>Mis clubes</h2>
        </div>
        <button type="button" className="profile-link-button" onClick={onVerClubes}>
          {clubes.length > 0 ? "Ir a mis clubes" : "Unirme a un club"}
          <ArrowRight size={17} aria-hidden="true" />
        </button>
      </div>

      {cargando && clubes.length === 0 ? (
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Cargando tus clubes…
        </p>
      ) : clubes.length > 0 ? (
        <div className="profile-achievements-list">
          {clubes.map((club) => {
            const esLider = club.rol_miembro === "propietario" || club.rol_miembro === "lider";
            const totalMiembros = club.member_count ?? 1;
            return (
              <article key={club.id} className="profile-achievement-item">
                <span className="profile-achievement-item__icon" aria-hidden="true">
                  {esLider ? <Crown size={20} /> : <Users size={20} />}
                </span>
                <div className="profile-achievement-item__copy">
                  <h3>{club.nombre}</h3>
                  <p>
                    {formatearRolClub(club.rol_miembro)} · {totalMiembros}{" "}
                    {totalMiembros === 1 ? "miembro" : "miembros"}
                  </p>
                </div>
                <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-800 dark:bg-violet-950/70 dark:text-violet-200">
                  {formatearRolClub(club.rol_miembro)}
                </span>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="profile-empty-achievements">
          <span className="profile-empty-achievements__icon" aria-hidden="true">
            <Users size={28} />
          </span>
          <div>
            <h3>Aún no perteneces a un club</h3>
            <p>
              Únete con un código de invitación para participar en retos cooperativos y ver el
              progreso de tu grupo.
            </p>
          </div>
          <button type="button" className="profile-primary-button" onClick={onVerClubes}>
            Explorar o unirme a un club
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}
