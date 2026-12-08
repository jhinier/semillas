import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { DbClient } from "../../db/client";
import { schema } from "../../db/client";
import { evaluarYDesbloquearLogros, reclamarLogro } from "./gamification-awards";
import { calcularRachaDiaria } from "./racha.service";

export type GamificationRepository = ReturnType<typeof crearGamificationRepository>;

export function crearGamificationRepository(db: DbClient) {
  return {
    async obtenerNivelUsuario(usuarioId: string) {
      const level = await db.execute(sql`
        select usuario_id, xp_total, numero_nivel, nombre_nivel
        from v_nivel_usuario
        where usuario_id = ${usuarioId}
        limit 1
      `);

      return Array.isArray(level) ? level[0] ?? null : (level as unknown as Array<Record<string, unknown>>)[0] ?? null;
    },

    async listarReglasNivel() {
      return db.select().from(schema.reglaNivel).orderBy(desc(schema.reglaNivel.xpMinima));
    },

    async obtenerRachaUsuario(usuarioId: string) {
      const filas = await db
        .select({ dia: sql<string>`(${schema.eventoProgreso.recibidoEnServidor} at time zone 'America/Guayaquil')::date::text` })
        .from(schema.eventoProgreso)
        .where(and(
          eq(schema.eventoProgreso.usuarioId, usuarioId),
          inArray(schema.eventoProgreso.tipoEvento, [
            "tema_completado",
            "actividad_respondida",
            "actividad_completada",
          ]),
          sql`(${schema.eventoProgreso.tipoEvento} in ('tema_completado', 'actividad_completada') or ${schema.eventoProgreso.correcta} = true)`,
        ))
        .groupBy(sql`(${schema.eventoProgreso.recibidoEnServidor} at time zone 'America/Guayaquil')::date`)
        .orderBy(desc(sql`(${schema.eventoProgreso.recibidoEnServidor} at time zone 'America/Guayaquil')::date`))
        .limit(366);
      return calcularRachaDiaria(filas.map((fila) => fila.dia));
    },

    async listarLogrosUsuario(usuarioId: string) {
      return db
        .select({
          usuario_id: schema.logroUsuario.usuarioId,
          logro_id: schema.logroUsuario.logroId,
          ganado_en: schema.logroUsuario.ganadoEn,
          reclamado_en: schema.logroUsuario.reclamadoEn,
          logro: schema.logro
        })
        .from(schema.logroUsuario)
        .leftJoin(schema.logro, eq(schema.logroUsuario.logroId, schema.logro.id))
        .where(eq(schema.logroUsuario.usuarioId, usuarioId));
    },

    async listarCatalogoLogrosActivos() {
      return db
        .select()
        .from(schema.logro)
        .where(eq(schema.logro.activo, true))
        .orderBy(asc(schema.logro.creadoEn));
    },

    async reclamarLogro(usuarioId: string, logroId: string) {
      return reclamarLogro(db, usuarioId, logroId);
    },

    async contarLogrosPendientesReclamar(usuarioId: string): Promise<number> {
      const [resultado] = await db
        .select({ total: sql<number>`count(*)::int` })
        .from(schema.logroUsuario)
        .where(
          sql`${schema.logroUsuario.usuarioId} = ${usuarioId} AND ${schema.logroUsuario.reclamadoEn} IS NULL`
        )
        .limit(1);
      return Number(resultado?.total ?? 0);
    },

    async reconciliarLogrosUsuario(usuarioId: string) {
      return evaluarYDesbloquearLogros(db, usuarioId);
    },

    async listarHistorialXp(usuarioId: string, limite = 50) {
      const filas = await db
        .select({
          id: schema.eventoProgreso.id,
          tipoEvento: schema.eventoProgreso.tipoEvento,
          xpOtorgada: schema.eventoProgreso.xpOtorgada,
          recibidoEnServidor: schema.eventoProgreso.recibidoEnServidor,
          datos: schema.eventoProgreso.datos,
          temaTitulo: schema.tema.titulo,
          actividadTitulo: schema.actividad.titulo,
        })
        .from(schema.eventoProgreso)
        .leftJoin(schema.tema, eq(schema.eventoProgreso.temaId, schema.tema.id))
        .leftJoin(schema.actividad, eq(schema.eventoProgreso.actividadId, schema.actividad.id))
        .where(
          and(
            eq(schema.eventoProgreso.usuarioId, usuarioId),
            sql`${schema.eventoProgreso.xpOtorgada} > 0`,
          ),
        )
        .orderBy(desc(schema.eventoProgreso.recibidoEnServidor))
        .limit(limite);

      return filas.map((fila) => {
        const datosObj =
          fila.datos && typeof fila.datos === "object" && !Array.isArray(fila.datos)
            ? (fila.datos as Record<string, unknown>)
            : {};
        let origen: "tema" | "actividad" | "insignia" | "club" | "otro" = "otro";
        let titulo = "Experiencia obtenida";

        if (fila.tipoEvento === "tema_completado") {
          origen = "tema";
          titulo = fila.temaTitulo ? `Tema: ${fila.temaTitulo}` : "Tema completado";
        } else if (
          fila.tipoEvento === "actividad_completada" ||
          fila.tipoEvento === "actividad_respondida"
        ) {
          origen = "actividad";
          titulo = fila.actividadTitulo
            ? `Actividad: ${fila.actividadTitulo}`
            : fila.temaTitulo
              ? `Actividad en ${fila.temaTitulo}`
              : "Actividad completada";
        } else if (fila.tipoEvento === "recompensa_reclamada") {
          if (typeof datosObj.reto_id === "string" || typeof datosObj.club_id === "string") {
            origen = "club";
            titulo =
              typeof datosObj.reto_titulo === "string" && datosObj.reto_titulo.trim()
                ? `Reto de club: ${datosObj.reto_titulo}`
                : "Reto de club completado";
          } else {
            origen = "insignia";
            const nombreLogro =
              typeof datosObj.nombre_logro === "string" && datosObj.nombre_logro.trim()
                ? datosObj.nombre_logro
                : typeof datosObj.logro_codigo === "string" && datosObj.logro_codigo.trim()
                  ? datosObj.logro_codigo
                  : "";
            titulo = nombreLogro ? `Insignia: ${nombreLogro}` : "Insignia reclamada";
          }
        }

        return {
          id: fila.id,
          tipo_evento: fila.tipoEvento,
          origen,
          titulo,
          xp_otorgada: Number(fila.xpOtorgada ?? 0),
          fecha: fila.recibidoEnServidor.toISOString(),
        };
      });
    },
  };
}
