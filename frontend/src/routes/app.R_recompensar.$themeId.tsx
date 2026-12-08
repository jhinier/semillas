import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Award, CheckCircle2, CircleAlert, Clock3, Sparkles } from "lucide-react";
import { CSSConfetti } from "@/componentes/ui/Confetti";
import { CrecerLayout } from "@/features/crecer/componentes";
import { ActividadWrapper } from "@/features/crecer/componentes/actividad-wrapper";
import { obtenerFaseCrecer } from "@/features/crecer/crecer-fases";
import { useRecompensarPage } from "@/features/crecer/hooks/use-recompensar-page";

export const Route = createFileRoute("/app/R_recompensar/$themeId")({
  component: RRecompensarPage,
});

const FASE = obtenerFaseCrecer("recompensar");

function RRecompensarPage() {
  const { themeId } = Route.useParams();
  const recompensa = useRecompensarPage({ themeId });
  const [portadaFallida, setPortadaFallida] = useState(false);

  const yaCompletadoAntes = Boolean(recompensa.yaCompletadoAntes);
  const xpGanada = recompensa.xpOtorgadaTema;
  const vc = recompensa.tema?.versiculo_clave;
  const citaBiblicaTema = vc
    ? `${vc.libro_nombre ? `${vc.libro_nombre} ` : ""}${vc.capitulo}:${vc.versiculo}${vc.versiculo_fin ? `-${vc.versiculo_fin}` : ""}`
    : undefined;

  return (
    <>
      <CSSConfetti />
      <CrecerLayout
        fase={FASE}
        themeId={themeId}
        themeTitle={recompensa.tema?.titulo}
        paso={
          recompensa.contenidoPaso
            ? {
                ...recompensa.contenidoPaso,
                titulo:
                  recompensa.contenidoPaso.titulo ||
                  (recompensa.progresoConfirmado ? "¡Tema completado!" : "¡Ya casi terminas!"),
                cita_biblica: citaBiblicaTema,
                versiculo_clave: vc?.texto ?? undefined,
              }
            : {
                titulo: recompensa.progresoConfirmado ? "¡Tema completado!" : "¡Ya casi terminas!",
                cuerpo: "",
                cita_biblica: citaBiblicaTema,
                versiculo_clave: vc?.texto ?? undefined,
              }
        }
        pasoId={recompensa.pasoActual?.id}
        isLoading={recompensa.isLoading}
        isError={recompensa.isError}
        activityCount={recompensa.actividadesFase.length}
        completedActivityCount={recompensa.completedActivityCount}
        canContinue={recompensa.allActivitiesCompleted}
        isSavingProgress={recompensa.isSavingProgress}
        progressError={recompensa.progressError}
        onCompleteStep={recompensa.completarTema}
        botonesAccion={{
          siguiente: { to: "/app/temas", label: "Volver a mis temas" },
          regresar: { to: "/app/E_experimentar/$themeId", themeId, label: "Anterior" },
        }}
      >
        {recompensa.actividadesFase.map((actividad) => (
          <ActividadWrapper
            key={actividad.id}
            actividad={actividad}
            onComplete={recompensa.handleActivityComplete}
          />
        ))}

        <div className="crecer-reward">
          <div className="crecer-reward__medal">
            {recompensa.portadaQuery.data?.url && !portadaFallida ? (
              <img
                src={recompensa.portadaQuery.data.url}
                alt=""
                aria-hidden="true"
                onError={() => setPortadaFallida(true)}
              />
            ) : (
              <Award aria-hidden="true" />
            )}
          </div>
          <div className="crecer-reward__copy">
            <span>
              <Sparkles size={16} aria-hidden="true" />{" "}
              {yaCompletadoAntes ? "Tema repasado" : "Recompensa obtenida"}
            </span>
            <h2>{recompensa.tema?.titulo || "Tu tema"}</h2>
            {typeof xpGanada === "number" && xpGanada > 0 ? (
              <p className="font-bold text-emerald-700 dark:text-emerald-300">
                ¡Ganaste +{xpGanada} XP por completar este tema!
              </p>
            ) : yaCompletadoAntes ? (
              <p>
                Repaso completado (sin XP adicional: la recompensa de este tema ya fue acreditada).
              </p>
            ) : typeof recompensa.tema?.xp_recompensa === "number" &&
              recompensa.tema.xp_recompensa > 0 ? (
              <p>
                Recompensa del tema: +{recompensa.tema.xp_recompensa} XP al confirmar tu avance.
              </p>
            ) : (
              <p>Completaste todas las fases de este tema.</p>
            )}
            {recompensa.logrosGanadosTema.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {recompensa.logrosGanadosTema.map((logro) => (
                  <span
                    key={logro.id}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200"
                  >
                    🏅 {logro.nombre}
                    {logro.bono_xp > 0 ? ` (+${logro.bono_xp} XP)` : ""}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
          <div className="crecer-reward__status">
            {recompensa.isSavingProgress ? (
              <>
                <Clock3 aria-hidden="true" />
                Guardando progreso…
              </>
            ) : recompensa.progressError ? (
              <>
                <CircleAlert aria-hidden="true" />
                No se guardó. Intenta nuevamente.
              </>
            ) : recompensa.progresoConfirmado ? (
              <>
                <CheckCircle2 aria-hidden="true" />
                Progreso guardado
              </>
            ) : (
              <>
                <Clock3 aria-hidden="true" />
                Pendiente de confirmar
              </>
            )}
          </div>
        </div>
      </CrecerLayout>
    </>
  );
}
