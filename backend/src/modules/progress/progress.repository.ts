import { and, eq, inArray, sql } from "drizzle-orm";
import type { DbClient } from "../../db/client";
import { schema } from "../../db/client";
import { evaluarYDesbloquearLogros } from "../gamification/gamification-awards";

type LogroGanadoEvento = {
  id: string;
  nombre: string;
  codigo: string;
  descripcion: string | null;
  codigo_criterio: string;
  valor_criterio: number | null;
  bono_xp: number;
  url_icono: string | null;
};

async function evaluarYDesbloquearLogrosSeguro(
  db: DbClient,
  usuarioId: string,
): Promise<LogroGanadoEvento[]> {
  try {
    const desbloqueados = await evaluarYDesbloquearLogros(db, usuarioId);
    return desbloqueados.map((l) => ({
      id: l.id,
      nombre: l.nombre,
      codigo: l.codigo,
      descripcion: l.descripcion,
      codigo_criterio: l.codigo_criterio,
      valor_criterio: l.valor_criterio,
      bono_xp: l.bonoXp,
      url_icono: l.url_icono,
    }));
  } catch {
    return [];
  }
}

/** Actualiza (o inserta) el registro de progreso de un tema al 100% completado */
async function actualizarProgresoTema100(db: DbClient, usuarioId: string, temaId: string) {
  const [existing] = await db
    .select({
      id: schema.progresoTemaUsuario.usuarioId,
      completadoEn: schema.progresoTemaUsuario.completadoEn,
    })
    .from(schema.progresoTemaUsuario)
    .where(
      sql`${schema.progresoTemaUsuario.usuarioId} = ${usuarioId} AND
          ${schema.progresoTemaUsuario.temaId} = ${temaId}`
    )
    .limit(1);

  if (existing) {
    await db.update(schema.progresoTemaUsuario)
      .set({
        porcentaje: 100,
        estado: "completado",
        actualizadoEn: new Date(),
        completadoEn: existing.completadoEn ?? new Date(),
      })
      .where(
        sql`${schema.progresoTemaUsuario.usuarioId} = ${usuarioId} AND
            ${schema.progresoTemaUsuario.temaId} = ${temaId}`
      );
  } else {
    await db.insert(schema.progresoTemaUsuario)
      .values({ usuarioId, temaId, porcentaje: 100, estado: "completado", completadoEn: new Date() });
  }
}

/** Registra una actividad como completada en progreso_actividad_usuario */
async function asegurarActividadCompletada(
  db: DbClient,
  usuarioId: string,
  actividadId: string,
  puntaje?: number | null
) {
  try {
    const [existing] = await db
      .select({ usuarioId: schema.progresoActividadUsuario.usuarioId })
      .from(schema.progresoActividadUsuario)
      .where(
        and(
          eq(schema.progresoActividadUsuario.usuarioId, usuarioId),
          eq(schema.progresoActividadUsuario.actividadId, actividadId)
        )
      )
      .limit(1);

    if (existing) {
      await db
        .update(schema.progresoActividadUsuario)
        .set({
          completado: true,
          mejorPuntaje: puntaje ?? 100,
          actualizadoEn: new Date(),
          completadoEn: sql`coalesce(${schema.progresoActividadUsuario.completadoEn}, now())`,
        })
        .where(
          and(
            eq(schema.progresoActividadUsuario.usuarioId, usuarioId),
            eq(schema.progresoActividadUsuario.actividadId, actividadId)
          )
        );
    } else {
      await db.insert(schema.progresoActividadUsuario).values({
        usuarioId,
        actividadId,
        completado: true,
        intentos: 1,
        mejorPuntaje: puntaje ?? 100,
        actualizadoEn: new Date(),
        completadoEn: new Date(),
      });
    }
  } catch (err) {
    console.warn("[PROGRESO] No se pudo sincronizar progreso_actividad_usuario:", err);
  }
}

export function crearProgressRepository(db: DbClient) {
  return {
    async obtenerProgresoPropio(usuarioId: string) {
      const themes = await db
        .select()
        .from(schema.progresoTemaUsuario)
        .where(eq(schema.progresoTemaUsuario.usuarioId, usuarioId));

      const activities = await db
        .select()
        .from(schema.progresoActividadUsuario)
        .where(eq(schema.progresoActividadUsuario.usuarioId, usuarioId));

      return { themes, activities };
    },

    async registrarEvento(usuarioId: string, body: {
      evento_id_cliente: string;
      tipo_evento: string;
      tema_id?: string;
      paso_id?: string;
      actividad_id?: string;
      correcta?: boolean;
      puntaje?: number;
      xp_otorgada?: number;
      datos?: Record<string, unknown>;
      ocurrido_en_cliente?: string;
      dispositivo_id?: string;
    }) {
      let xpOtorga = body.xp_otorgada ?? 0;

      // La recompensa del tema siempre se determina en el servidor.
      if (body.tipo_evento === "tema_completado" && body.tema_id) {
        const [tema] = await db
          .select({ xpRecompensa: schema.tema.xpRecompensa })
          .from(schema.tema)
          .where(eq(schema.tema.id, body.tema_id))
          .limit(1);

        xpOtorga = Number(tema?.xpRecompensa ?? 0);
      }

      // La recompensa de la actividad siempre se determina en el servidor.
      if (body.tipo_evento === "actividad_completada" && body.actividad_id) {
        const [act] = await db
          .select({ xpRecompensa: schema.actividad.xpRecompensa })
          .from(schema.actividad)
          .where(eq(schema.actividad.id, body.actividad_id))
          .limit(1);

        xpOtorga = Number(act?.xpRecompensa ?? 0);
        await asegurarActividadCompletada(db, usuarioId, body.actividad_id, body.puntaje);
      }

      // ANTI-FARMING: evitar duplicar XP por mismo tema o actividad (incluyendo cuestionarios previos)
      if (body.tema_id && body.tipo_evento === "tema_completado") {
        const [exists] = await db
          .select({ id: schema.eventoProgreso.id })
          .from(schema.eventoProgreso)
          .where(and(
            eq(schema.eventoProgreso.usuarioId, usuarioId),
            eq(schema.eventoProgreso.temaId, body.tema_id),
            eq(schema.eventoProgreso.tipoEvento, "tema_completado"),
            sql`${schema.eventoProgreso.xpOtorgada} > 0`,
          ))
          .limit(1);

        if (exists) {
          await actualizarProgresoTema100(db, usuarioId, body.tema_id);
          const logrosGanados = await evaluarYDesbloquearLogrosSeguro(db, usuarioId);
          return { data: null, logrosGanados, yaCompletada: true, xpOtorgada: 0 };
        }
      }

      if (body.actividad_id && body.tipo_evento === "actividad_completada") {
        const [exists] = await db
          .select({ id: schema.eventoProgreso.id })
          .from(schema.eventoProgreso)
          .where(and(
            eq(schema.eventoProgreso.usuarioId, usuarioId),
            eq(schema.eventoProgreso.actividadId, body.actividad_id),
            inArray(schema.eventoProgreso.tipoEvento, ["actividad_completada", "actividad_respondida"]),
            sql`${schema.eventoProgreso.xpOtorgada} > 0`,
          ))
          .limit(1);

        if (exists) {
          const logrosGanados = await evaluarYDesbloquearLogrosSeguro(db, usuarioId);
          return { data: null, logrosGanados, yaCompletada: true, xpOtorgada: 0 };
        }
      }

      const fila = {
        usuarioId,
        idEventoCliente: body.evento_id_cliente,
        tipoEvento: body.tipo_evento as any,
        temaId: body.tema_id ?? null,
        pasoId: body.paso_id ?? null,
        actividadId: body.actividad_id ?? null,
        correcta: body.correcta ?? null,
        puntaje: body.puntaje ?? null,
        xpOtorgada: xpOtorga,
        datos: body.datos ?? {},
        ocurridoEnCliente: body.ocurrido_en_cliente ? new Date(body.ocurrido_en_cliente) : new Date(),
        dispositivoId: body.dispositivo_id ?? null
      };

      const [data] = await db
        .insert(schema.eventoProgreso)
        .values(fila as never)
        .onConflictDoNothing({ target: [schema.eventoProgreso.usuarioId, schema.eventoProgreso.idEventoCliente] })
        .returning();

      // ACTUALIZACIÓN DE PORCENTAJE DEL TEMA
      if (data && data.tipoEvento === "bloque_completado" && data.temaId) {
        const resultPasos = await db
          .select({ count: sql<number>`count(*)` })
          .from(schema.pasoTema)
          .where(and(
            eq(schema.pasoTema.temaId, data.temaId),
            eq(schema.pasoTema.obligatorio, true)
          ));

        const total = Number(resultPasos[0]?.count ?? 0);

        if (total > 0) {
          const resultCompletados = await db
            .select({ count: sql<number>`count(distinct ${schema.eventoProgreso.pasoId})` })
            .from(schema.eventoProgreso)
            .where(and(
              eq(schema.eventoProgreso.usuarioId, usuarioId),
              eq(schema.eventoProgreso.temaId, data.temaId),
              eq(schema.eventoProgreso.tipoEvento, 'bloque_completado')
            ));

          const completados = Number(resultCompletados[0]?.count ?? 0);
          const porcentaje = Math.min(95, Math.round((completados / total) * 100));

          const [existingProgress] = await db
            .select({
              id: schema.progresoTemaUsuario.usuarioId,
              estadoActual: schema.progresoTemaUsuario.estado,
              porcentajeActual: schema.progresoTemaUsuario.porcentaje
            })
            .from(schema.progresoTemaUsuario)
            .where(and(
              eq(schema.progresoTemaUsuario.usuarioId, usuarioId),
              eq(schema.progresoTemaUsuario.temaId, data.temaId)
            ))
            .limit(1);

          if (existingProgress) {
            const yaCompletado = existingProgress.estadoActual === "completado";
            const nuevoPorcentaje = yaCompletado
              ? 100
              : Math.max(existingProgress.porcentajeActual, porcentaje);

            await db.update(schema.progresoTemaUsuario)
              .set({
                porcentaje: nuevoPorcentaje,
                estado: yaCompletado ? "completado" : "en_progreso",
                ultimoPasoId: data.pasoId,
                actualizadoEn: new Date(),
              })
              .where(and(
                eq(schema.progresoTemaUsuario.usuarioId, usuarioId),
                eq(schema.progresoTemaUsuario.temaId, data.temaId)
              ));
          } else {
            await db.insert(schema.progresoTemaUsuario)
              .values({
                usuarioId,
                temaId: data.temaId,
                porcentaje,
                estado: "en_progreso",
                ultimoPasoId: data.pasoId,
              });
          }
        }
      } else if (data && data.tipoEvento === "tema_completado" && data.temaId) {
        await actualizarProgresoTema100(db, usuarioId, data.temaId);
      }

      const logrosGanados = data
        ? await evaluarYDesbloquearLogrosSeguro(db, usuarioId)
        : [];

      return { data: data ?? null, logrosGanados, yaCompletada: false, xpOtorgada: xpOtorga };
    }
  };
}

export type ProgressRepository = ReturnType<typeof crearProgressRepository>;
