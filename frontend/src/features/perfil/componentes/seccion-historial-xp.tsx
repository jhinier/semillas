import { useState } from "react";
import { Award, BookOpenCheck, CheckCircle2, History, Sparkles, Trophy } from "lucide-react";
import type { HistorialXpItem } from "../profile.api";

interface SeccionHistorialXpProps {
  historial: HistorialXpItem[];
}

function etiquetaCategoria(tipoEvento: string): string {
  switch (tipoEvento) {
    case "actividad_respondida":
    case "actividad_completada":
      return "Actividad";
    case "tema_completado":
      return "Tema";
    case "recompensa_reclamada":
      return "Recompensa";
    case "bloque_completado":
      return "Paso CRECER";
    default:
      return "Progreso";
  }
}

function IconoEvento({ tipoEvento }: { tipoEvento: string }) {
  switch (tipoEvento) {
    case "tema_completado":
      return <BookOpenCheck size={20} aria-hidden="true" />;
    case "recompensa_reclamada":
      return <Trophy size={20} aria-hidden="true" />;
    case "actividad_respondida":
    case "actividad_completada":
      return <CheckCircle2 size={20} aria-hidden="true" />;
    default:
      return <Award size={20} aria-hidden="true" />;
  }
}

function formatearFechaHora(fecha: string): string {
  try {
    return new Intl.DateTimeFormat("es-EC", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(fecha));
  } catch {
    return "Recientemente";
  }
}

export function SeccionHistorialXp({ historial }: SeccionHistorialXpProps) {
  const [verTodo, setVerTodo] = useState(false);
  const visibles = verTodo ? historial : historial.slice(0, 8);

  return (
    <section id="historial-xp" className="profile-achievements-card" aria-label="Historial de puntos XP">
      <div className="profile-section-heading">
        <div>
          <p className="profile-eyebrow">Registro</p>
          <h2>Historial de puntos XP</h2>
        </div>
        {historial.length > 8 ? (
          <button
            type="button"
            className="profile-link-button"
            onClick={() => setVerTodo((prev) => !prev)}
          >
            {verTodo ? "Ver menos" : `Ver todo (${historial.length})`}
          </button>
        ) : null}
      </div>

      {visibles.length > 0 ? (
        <div className="profile-achievements-list">
          {visibles.map((item) => (
            <article key={item.id} className="profile-achievement-item">
              <span className="profile-achievement-item__icon" aria-hidden="true">
                <IconoEvento tipoEvento={item.tipo_evento} />
              </span>
              <div className="profile-achievement-item__copy">
                <div className="flex flex-wrap items-center gap-2">
                  <h3>{item.titulo}</h3>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {etiquetaCategoria(item.tipo_evento)}
                  </span>
                </div>
                {item.detalle ? <p>{item.detalle}</p> : null}
                <time dateTime={item.fecha}>{formatearFechaHora(item.fecha)}</time>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-sm font-black text-amber-900 dark:bg-amber-950/80 dark:text-amber-200">
                <Sparkles size={14} aria-hidden="true" />+{item.xp_otorgada} XP
              </span>
            </article>
          ))}
        </div>
      ) : (
        <div className="profile-empty-achievements">
          <span className="profile-empty-achievements__icon" aria-hidden="true">
            <History size={28} />
          </span>
          <div>
            <h3>Todavía no has ganado puntos XP</h3>
            <p>
              Completa actividades, temas y reclama insignias o retos para ver aquí cada punto que
              ganas.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
