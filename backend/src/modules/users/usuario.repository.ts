import { eq, and } from "drizzle-orm";
import type { DbClient } from "../../db/client";
import { schema } from "../../db/client";
import { ErrorConflicto } from "../../shared/errores/error-aplicacion";
import { evaluarYDesbloquearLogros } from "../gamification/gamification-awards";

type PerfilFila = typeof schema.perfil.$inferSelect;
type UsuarioFila = typeof schema.usuarioApp.$inferSelect;

const APODOS_POR_DEFECTO = new Set(["", "semillero", "invitado"]);

export function fusionarDatosPerfilExistente(
  perfilDestino: Pick<PerfilFila, "apodo" | "grupoEdadId" | "claveAvatar"> | null | undefined,
  perfilInvitado: Pick<PerfilFila, "apodo" | "grupoEdadId" | "claveAvatar"> | null | undefined
): Partial<Pick<PerfilFila, "apodo" | "grupoEdadId" | "claveAvatar">> | null {
  if (!perfilDestino || !perfilInvitado) return null;

  const cambios: Partial<Pick<PerfilFila, "apodo" | "grupoEdadId" | "claveAvatar">> = {};
  const apodoDestino = (perfilDestino.apodo ?? "").trim().toLowerCase();
  const apodoInvitado = (perfilInvitado.apodo ?? "").trim();

  if (
    APODOS_POR_DEFECTO.has(apodoDestino) &&
    apodoInvitado &&
    !APODOS_POR_DEFECTO.has(apodoInvitado.toLowerCase())
  ) {
    cambios.apodo = apodoInvitado;
  }

  if (!perfilDestino.grupoEdadId && perfilInvitado.grupoEdadId) {
    cambios.grupoEdadId = perfilInvitado.grupoEdadId;
  }

  if (!perfilDestino.claveAvatar && perfilInvitado.claveAvatar) {
    cambios.claveAvatar = perfilInvitado.claveAvatar;
  }

  return Object.keys(cambios).length > 0 ? cambios : null;
}

export function calcularXpEventoFusionado(
  evento: {
    tipoEvento: string;
    temaId: string | null;
    actividadId: string | null;
    xpOtorgada: number;
  },
  temasYaCompletadosEnDestino: ReadonlySet<string>,
  actividadesYaCompletadasEnDestino: ReadonlySet<string>
): number {
  if (evento.xpOtorgada <= 0) return 0;

  if (
    evento.tipoEvento === "tema_completado" &&
    evento.temaId &&
    temasYaCompletadosEnDestino.has(evento.temaId)
  ) {
    return 0;
  }

  if (
    (evento.tipoEvento === "actividad_respondida" || evento.tipoEvento === "actividad_completada") &&
    evento.actividadId &&
    actividadesYaCompletadasEnDestino.has(evento.actividadId)
  ) {
    return 0;
  }

  return evento.xpOtorgada;
}

type PerfilActualizacion = {
  apodo?: string | null;
  grupoEdadId?: string | null;
  urlAvatar?: string | null;
  claveAvatar?: string | null;
  prefiereAudio?: boolean | null;
  tamanoTextoPreferido?: "pequeno" | "mediano" | "grande" | null;
};

type VincularCuentaInput = {
  usuarioId: string;
  idExterno: string;
  proveedor: UsuarioFila["proveedor"];
  correo: string | null;
  nombreVisible: string;
};

type UsuarioVinculadoFila = {
  id: string;
  rol: UsuarioFila["rol"];
  proveedor: UsuarioFila["proveedor"];
  nombre_visible: string;
  correo: string | null;
};

export function crearUsuarioRepository(db: DbClient) {
  return {
    async obtenerPerfilPorUsuarioId(usuarioId: string): Promise<PerfilFila | null> {
      const [perfil] = await db
        .select()
        .from(schema.perfil)
        .where(eq(schema.perfil.usuarioId, usuarioId))
        .limit(1);

      return perfil ?? null;
    },

    async actualizarPerfilPorUsuarioId(
      usuarioId: string,
      actualizacion: PerfilActualizacion
    ): Promise<PerfilFila> {
      const cambios: Record<string, unknown> = {
        actualizadoEn: new Date()
      };

      if (actualizacion.apodo !== undefined && actualizacion.apodo !== null) {
        cambios.apodo = actualizacion.apodo;
      }

      if (actualizacion.grupoEdadId !== undefined) {
        cambios.grupoEdadId = actualizacion.grupoEdadId;
      }

      if (actualizacion.urlAvatar !== undefined) {
        cambios.urlAvatar = actualizacion.urlAvatar;
      }

      if (actualizacion.claveAvatar !== undefined) {
        cambios.claveAvatar = actualizacion.claveAvatar;
      }

      if (actualizacion.prefiereAudio !== undefined) {
        cambios.prefiereAudio = actualizacion.prefiereAudio;
      }

      if (actualizacion.tamanoTextoPreferido !== undefined) {
        cambios.tamanoTextoPreferido = actualizacion.tamanoTextoPreferido;
      }

      const [perfil] = await db
        .update(schema.perfil)
        .set(cambios as never)
        .where(eq(schema.perfil.usuarioId, usuarioId))
        .returning();

      return perfil;
    },

    async vincularCuenta({
      usuarioId,
      idExterno,
      proveedor,
      correo,
      nombreVisible
    }: VincularCuentaInput): Promise<UsuarioVinculadoFila> {
      return db.transaction(async (tx) => {
        const [existente] = await tx
          .select()
          .from(schema.usuarioApp)
          .where(eq(schema.usuarioApp.idExterno, idExterno))
          .limit(1);

        if (existente && existente.id !== usuarioId) {
          const [invitado] = await tx
            .select({ id: schema.usuarioApp.id, activo: schema.usuarioApp.activo })
            .from(schema.usuarioApp)
            .where(
              and(
                eq(schema.usuarioApp.id, usuarioId),
                eq(schema.usuarioApp.proveedor, "invitado"),
                eq(schema.usuarioApp.activo, true)
              )
            )
            .limit(1);

          if (!invitado) {
            throw new ErrorConflicto("La cuenta invitada ya fue vinculada o no existe");
          }

          const ahora = new Date();
          const [progresosTemasInvitado, progresosTemasDestino] = await Promise.all([
            tx
              .select()
              .from(schema.progresoTemaUsuario)
              .where(eq(schema.progresoTemaUsuario.usuarioId, usuarioId)),
            tx
              .select()
              .from(schema.progresoTemaUsuario)
              .where(eq(schema.progresoTemaUsuario.usuarioId, existente.id))
          ]);

          const temasDestinoPorId = new Map(
            progresosTemasDestino.map((fila) => [fila.temaId, fila])
          );
          const temasYaCompletadosEnDestino = new Set(
            progresosTemasDestino
              .filter((fila) => fila.estado === "completado")
              .map((fila) => fila.temaId)
          );

          for (const temaInvitado of progresosTemasInvitado) {
            const temaDestino = temasDestinoPorId.get(temaInvitado.temaId);
            if (!temaDestino) {
              await tx.insert(schema.progresoTemaUsuario).values({
                usuarioId: existente.id,
                temaId: temaInvitado.temaId,
                estado: temaInvitado.estado,
                porcentaje: temaInvitado.porcentaje,
                ultimoPasoId: temaInvitado.ultimoPasoId,
                iniciadoEn: temaInvitado.iniciadoEn,
                completadoEn: temaInvitado.completadoEn,
                actualizadoEn: ahora
              });
              continue;
            }

            const estadoFusionado =
              temaDestino.estado === "completado" || temaInvitado.estado === "completado"
                ? "completado"
                : "en_progreso";
            const porcentajeFusionado = Math.max(temaDestino.porcentaje, temaInvitado.porcentaje);
            const completadoEnFusionado =
              temaDestino.completadoEn ?? temaInvitado.completadoEn ?? null;
            const iniciadoEnFusionado =
              temaDestino.iniciadoEn && temaInvitado.iniciadoEn
                ? temaDestino.iniciadoEn < temaInvitado.iniciadoEn
                  ? temaDestino.iniciadoEn
                  : temaInvitado.iniciadoEn
                : temaDestino.iniciadoEn ?? temaInvitado.iniciadoEn;

            await tx
              .update(schema.progresoTemaUsuario)
              .set({
                estado: estadoFusionado,
                porcentaje: porcentajeFusionado,
                ultimoPasoId: temaDestino.ultimoPasoId ?? temaInvitado.ultimoPasoId,
                iniciadoEn: iniciadoEnFusionado,
                completadoEn: completadoEnFusionado,
                actualizadoEn: ahora
              })
              .where(
                and(
                  eq(schema.progresoTemaUsuario.usuarioId, existente.id),
                  eq(schema.progresoTemaUsuario.temaId, temaInvitado.temaId)
                )
              );
          }

          const [progresosActsInvitado, progresosActsDestino] = await Promise.all([
            tx
              .select()
              .from(schema.progresoActividadUsuario)
              .where(eq(schema.progresoActividadUsuario.usuarioId, usuarioId)),
            tx
              .select()
              .from(schema.progresoActividadUsuario)
              .where(eq(schema.progresoActividadUsuario.usuarioId, existente.id))
          ]);

          const actsDestinoPorId = new Map(
            progresosActsDestino.map((fila) => [fila.actividadId, fila])
          );
          const actividadesYaCompletadasEnDestino = new Set(
            progresosActsDestino
              .filter((fila) => fila.completado)
              .map((fila) => fila.actividadId)
          );

          for (const actInvitado of progresosActsInvitado) {
            const actDestino = actsDestinoPorId.get(actInvitado.actividadId);
            if (!actDestino) {
              await tx.insert(schema.progresoActividadUsuario).values({
                usuarioId: existente.id,
                actividadId: actInvitado.actividadId,
                intentos: actInvitado.intentos,
                mejorPuntaje: actInvitado.mejorPuntaje,
                completado: actInvitado.completado,
                completadoEn: actInvitado.completadoEn,
                actualizadoEn: ahora
              });
              continue;
            }

            await tx
              .update(schema.progresoActividadUsuario)
              .set({
                intentos: actDestino.intentos + actInvitado.intentos,
                mejorPuntaje: Math.max(actDestino.mejorPuntaje, actInvitado.mejorPuntaje),
                completado: actDestino.completado || actInvitado.completado,
                completadoEn: actDestino.completadoEn ?? actInvitado.completadoEn ?? null,
                actualizadoEn: ahora
              })
              .where(
                and(
                  eq(schema.progresoActividadUsuario.usuarioId, existente.id),
                  eq(schema.progresoActividadUsuario.actividadId, actInvitado.actividadId)
                )
              );
          }

          const eventosInvitado = await tx
            .select()
            .from(schema.eventoProgreso)
            .where(eq(schema.eventoProgreso.usuarioId, usuarioId));

          const temasConXp = new Set(temasYaCompletadosEnDestino);
          const actividadesConXp = new Set(actividadesYaCompletadasEnDestino);

          for (const evento of eventosInvitado) {
            const xpFinal = calcularXpEventoFusionado(
              evento,
              temasConXp,
              actividadesConXp
            );
            if (xpFinal > 0) {
              if (evento.tipoEvento === "tema_completado" && evento.temaId) {
                temasConXp.add(evento.temaId);
              } else if (
                (evento.tipoEvento === "actividad_respondida" ||
                  evento.tipoEvento === "actividad_completada") &&
                evento.actividadId
              ) {
                actividadesConXp.add(evento.actividadId);
              }
            }

            await tx
              .insert(schema.eventoProgreso)
              .values({
                usuarioId: existente.id,
                idEventoCliente: evento.idEventoCliente,
                tipoEvento: evento.tipoEvento,
                temaId: evento.temaId,
                pasoId: evento.pasoId,
                actividadId: evento.actividadId,
                correcta: evento.correcta,
                puntaje: evento.puntaje,
                xpOtorgada: xpFinal,
                datos: evento.datos,
                ocurridoEnCliente: evento.ocurridoEnCliente,
                dispositivoId: evento.dispositivoId,
                recibidoEnServidor: evento.recibidoEnServidor
              })
              .onConflictDoNothing();
          }

          const [[perfilDestino], [perfilInvitado]] = await Promise.all([
            tx
              .select()
              .from(schema.perfil)
              .where(eq(schema.perfil.usuarioId, existente.id))
              .limit(1),
            tx
              .select()
              .from(schema.perfil)
              .where(eq(schema.perfil.usuarioId, usuarioId))
              .limit(1)
          ]);

          const parchePerfil = fusionarDatosPerfilExistente(perfilDestino, perfilInvitado);
          if (parchePerfil) {
            await tx
              .update(schema.perfil)
              .set({ ...parchePerfil, actualizadoEn: ahora })
              .where(eq(schema.perfil.usuarioId, existente.id));
          }

          await tx
            .update(schema.usuarioApp)
            .set({
              activo: false,
              tokenInvitadoHash: null,
              actualizadoEn: ahora
            })
            .where(eq(schema.usuarioApp.id, usuarioId));

          if (progresosTemasInvitado.length > 0 || progresosActsInvitado.length > 0) {
            await evaluarYDesbloquearLogros(tx as unknown as DbClient, existente.id);
          }

          return {
            id: existente.id,
            rol: existente.rol,
            proveedor: existente.proveedor,
            nombre_visible: existente.nombreVisible,
            correo: existente.correo
          };
        }

        const [usuario] = await tx
          .update(schema.usuarioApp)
          .set({
            idExterno,
            proveedor,
            rol: "usuario",
            correo,
            nombreVisible,
            tokenInvitadoHash: null,
            actualizadoEn: new Date()
          })
          .where(and(eq(schema.usuarioApp.id, usuarioId), eq(schema.usuarioApp.proveedor, "invitado")))
          .returning({
            id: schema.usuarioApp.id,
            rol: schema.usuarioApp.rol,
            proveedor: schema.usuarioApp.proveedor,
            nombre_visible: schema.usuarioApp.nombreVisible,
            correo: schema.usuarioApp.correo
          });

        if (!usuario) {
          throw new ErrorConflicto("La cuenta invitada ya fue vinculada o no existe");
        }

        return usuario;
      });
    }
  };
}

export type UsuarioRepository = ReturnType<typeof crearUsuarioRepository>;
