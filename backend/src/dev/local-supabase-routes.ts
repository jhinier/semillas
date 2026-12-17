import { Hono } from "hono";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AppBindings } from "../config/env";
import type { Database } from "../db/database.types";
import { createSupabaseAdmin } from "../db/client";
import { calcularRachaDiaria } from "../modules/gamification/racha.service";
import { responderError, responderExito } from "../shared/http/respuesta";
import { authMiddleware } from "../shared/middleware/auth.middleware";
import { requireRole } from "../shared/middleware/role.middleware";
import { zValidator } from "../shared/middleware/validate.middleware";
import { serializarPerfil } from "../shared/serializers/perfil.serializer";
import { serializarUsuario } from "../shared/serializers/usuario.serializer";
import {
  normalizarConfiguracionActividad,
  rehidratarReferenciasMultimediaActividades,
  rehidratarUrlIconoLogros,
} from "../shared/utils/normalizar-configuracion";
import { updateProfileSchema } from "../modules/users/users.schemas";
import { progressEventSchema } from "../modules/progress/progress.schemas";
import { responderActividadSchema } from "../modules/activities/activities.schemas";
import { syncPullQuerySchema, syncPushBodySchema } from "../modules/sync/sync.schemas";
import {
  createChallengeSchema,
  createClubSchema,
  joinClubSchema,
  transferLeadershipPublicSchema,
  transferLeadershipSchema,
  updateClubSchema,
} from "../modules/clubs/clubs.schemas";
import {
  actualizarLogroAdminSchema,
  adminLogrosListSchema,
  crearLogroAdminSchema,
} from "../modules/gamification/admin-logros.schemas";
import {
  actualizarClubAdminSchema,
  adminClubListSchema,
  agregarMiembroAdminSchema,
  crearClubAdminSchema,
} from "../modules/clubs/admin-clubs.schemas";
import { crearReporteClubSchema, resolverReporteClubSchema } from "../modules/clubs/moderation.schemas";

type Db = SupabaseClient<Database>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyDb = SupabaseClient<any>;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getDb(c: { get: (k: "db") => Db }): Db {
  return c.get("db");
}

function asAnyDb(db: Db): AnyDb {
  return db as unknown as AnyDb;
}

function toGuayaquilDateStr(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Guayaquil",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

async function calcularRachaUsuarioDb(db: Db, usuarioId: string) {
  const { data } = await db
    .from("evento_progreso")
    .select("tipo_evento, correcta, recibido_en_servidor")
    .eq("usuario_id", usuarioId)
    .in("tipo_evento", ["tema_completado", "actividad_respondida", "actividad_completada"])
    .order("recibido_en_servidor", { ascending: false })
    .limit(500);

  const diasSet = new Set<string>();
  for (const row of data ?? []) {
    if (
      row.tipo_evento === "tema_completado" ||
      row.tipo_evento === "actividad_completada" ||
      row.correcta === true
    ) {
      if (row.recibido_en_servidor) {
        diasSet.add(toGuayaquilDateStr(row.recibido_en_servidor));
      }
    }
  }
  return calcularRachaDiaria(Array.from(diasSet).sort((a, b) => (a < b ? 1 : -1)));
}

async function reconciliarLogrosDb(db: Db, usuarioId: string) {
  const [temasRes, actRes, racha, logrosRes, yaGanadosRes] = await Promise.all([
    db
      .from("progreso_tema_usuario")
      .select("tema_id")
      .eq("usuario_id", usuarioId)
      .eq("estado", "completado"),
    db
      .from("progreso_actividad_usuario")
      .select("actividad_id")
      .eq("usuario_id", usuarioId)
      .eq("completado", true),
    calcularRachaUsuarioDb(db, usuarioId),
    db.from("logro").select("*").eq("activo", true),
    db.from("logro_usuario").select("logro_id").eq("usuario_id", usuarioId),
  ]);

  const metricas: Record<string, number> = {
    temas_completados: (temasRes.data ?? []).length,
    actividades_completadas: (actRes.data ?? []).length,
    dias_racha: racha.actual,
  };

  const ganadosSet = new Set((yaGanadosRes.data ?? []).map((l) => l.logro_id));
  const desbloqueados: Array<{
    id: string;
    codigo: string;
    nombre: string;
    descripcion: string | null;
    codigo_criterio: string;
    valor_criterio: number | null;
    bono_xp: number;
    url_icono: string | null;
  }> = [];

  for (const logro of logrosRes.data ?? []) {
    if (ganadosSet.has(logro.id)) continue;
    if (!(logro.codigo_criterio in metricas)) continue;
    const requerido = Math.max(1, Number(logro.valor_criterio ?? 1));
    if ((metricas[logro.codigo_criterio] ?? 0) < requerido) continue;

    const { error } = await db.from("logro_usuario").insert({
      usuario_id: usuarioId,
      logro_id: logro.id,
      reclamado_en: null,
    });
    if (!error) {
      desbloqueados.push({
        id: logro.id,
        codigo: logro.codigo,
        nombre: logro.nombre,
        descripcion: logro.descripcion ?? null,
        codigo_criterio: logro.codigo_criterio,
        valor_criterio: logro.valor_criterio ?? null,
        bono_xp: Math.max(0, Number(logro.bono_xp ?? 0)),
        url_icono: logro.url_icono ?? null,
      });
    }
  }
  return desbloqueados;
}

async function listarHistorialXpDb(db: Db, usuarioId: string, limite = 50) {
  const { data } = await db
    .from("evento_progreso")
    .select("id, tipo_evento, xp_otorgada, recibido_en_servidor, datos, tema:tema_id(titulo), actividad:actividad_id(titulo)")
    .eq("usuario_id", usuarioId)
    .gt("xp_otorgada", 0)
    .order("recibido_en_servidor", { ascending: false })
    .limit(limite);

  return (data ?? []).map((row) => {
    const datosObj =
      row.datos && typeof row.datos === "object" && !Array.isArray(row.datos)
        ? (row.datos as Record<string, unknown>)
        : {};
    const temaTitulo = (row.tema as { titulo?: string } | null)?.titulo ?? null;
    const actividadTitulo = (row.actividad as { titulo?: string } | null)?.titulo ?? null;
    let origen: "tema" | "actividad" | "insignia" | "club" | "otro" = "otro";
    let titulo = "Experiencia obtenida";

    if (row.tipo_evento === "tema_completado") {
      origen = "tema";
      titulo = temaTitulo ? `Tema: ${temaTitulo}` : "Tema completado";
    } else if (
      row.tipo_evento === "actividad_completada" ||
      row.tipo_evento === "actividad_respondida"
    ) {
      origen = "actividad";
      titulo = actividadTitulo
        ? `Actividad: ${actividadTitulo}`
        : temaTitulo
          ? `Actividad en ${temaTitulo}`
          : "Actividad completada";
    } else if (row.tipo_evento === "recompensa_reclamada") {
      if (typeof datosObj.reto_club_id === "string" || typeof datosObj.reto_id === "string" || typeof datosObj.club_id === "string") {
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
      id: row.id,
      tipo_evento: row.tipo_evento,
      origen,
      titulo,
      xp_otorgada: Number(row.xp_otorgada ?? 0),
      fecha: row.recibido_en_servidor,
    };
  });
}

async function procesarEventoProgresoDb(
  db: Db,
  usuarioId: string,
  body: {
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
  },
) {
  let xpOtorga = 0;

  if (body.tipo_evento === "tema_completado" && body.tema_id) {
    const { data: tema } = await db
      .from("tema")
      .select("xp_recompensa")
      .eq("id", body.tema_id)
      .maybeSingle();
    xpOtorga = Number(tema?.xp_recompensa ?? 0);
  } else if (body.tipo_evento === "actividad_completada" && body.actividad_id) {
    const { data: act } = await db
      .from("actividad")
      .select("xp_recompensa")
      .eq("id", body.actividad_id)
      .maybeSingle();
    xpOtorga = Number(act?.xp_recompensa ?? 0);

    const { data: actPrev } = await db
      .from("progreso_actividad_usuario")
      .select("intentos, mejor_puntaje, completado_en")
      .eq("usuario_id", usuarioId)
      .eq("actividad_id", body.actividad_id)
      .maybeSingle();

    const nowIso = new Date().toISOString();
    await db.from("progreso_actividad_usuario").upsert(
      {
        usuario_id: usuarioId,
        actividad_id: body.actividad_id,
        completado: true,
        intentos: Number(actPrev?.intentos ?? 0) + 1,
        mejor_puntaje: Math.max(Number(actPrev?.mejor_puntaje ?? 0), body.puntaje ?? 100),
        completado_en: actPrev?.completado_en ?? nowIso,
        actualizado_en: nowIso,
      },
      { onConflict: "usuario_id,actividad_id" },
    );
  }

  if (body.tema_id && body.tipo_evento === "tema_completado") {
    const { data: dupTema } = await db
      .from("evento_progreso")
      .select("id")
      .eq("usuario_id", usuarioId)
      .eq("tema_id", body.tema_id)
      .eq("tipo_evento", "tema_completado")
      .gt("xp_otorgada", 0)
      .limit(1);

    if (dupTema && dupTema.length > 0) {
      const { data: prevProg } = await db
        .from("progreso_tema_usuario")
        .select("completado_en")
        .eq("usuario_id", usuarioId)
        .eq("tema_id", body.tema_id)
        .maybeSingle();
      const nowIso = new Date().toISOString();
      await db.from("progreso_tema_usuario").upsert(
        {
          usuario_id: usuarioId,
          tema_id: body.tema_id,
          estado: "completado",
          porcentaje: 100,
          completado_en: prevProg?.completado_en ?? nowIso,
          actualizado_en: nowIso,
        },
        { onConflict: "usuario_id,tema_id" },
      );
      const logrosGanados = await reconciliarLogrosDb(db, usuarioId);
      return {
        duplicado: true,
        ya_completada: true,
        xp_otorgada: 0,
        logros_ganados: logrosGanados,
        mensaje: "Evento ya procesado",
      };
    }
  }

  if (body.actividad_id && body.tipo_evento === "actividad_completada") {
    const { data: dupAct } = await db
      .from("evento_progreso")
      .select("id")
      .eq("usuario_id", usuarioId)
      .eq("actividad_id", body.actividad_id)
      .in("tipo_evento", ["actividad_completada", "actividad_respondida"])
      .gt("xp_otorgada", 0)
      .limit(1);

    if (dupAct && dupAct.length > 0) {
      const logrosGanados = await reconciliarLogrosDb(db, usuarioId);
      return {
        duplicado: true,
        ya_completada: true,
        xp_otorgada: 0,
        logros_ganados: logrosGanados,
        mensaje: "Evento ya procesado",
      };
    }
  }

  const { data: dupClient } = await db
    .from("evento_progreso")
    .select("id")
    .eq("usuario_id", usuarioId)
    .eq("id_evento_cliente", body.evento_id_cliente)
    .maybeSingle();
  if (dupClient) {
    return {
      duplicado: true,
      ya_completada: false,
      xp_otorgada: 0,
      logros_ganados: [],
      mensaje: "Evento ya procesado",
    };
  }

  const { data: insertado, error: insertError } = await db
    .from("evento_progreso")
    .insert({
      usuario_id: usuarioId,
      id_evento_cliente: body.evento_id_cliente,
      tipo_evento: body.tipo_evento as Database["public"]["Enums"]["tipo_evento_progreso"],
      tema_id: body.tema_id ?? null,
      paso_id: body.paso_id ?? null,
      actividad_id: body.actividad_id ?? null,
      correcta: body.correcta ?? null,
      puntaje: body.puntaje ?? null,
      xp_otorgada: xpOtorga,
      datos: (body.datos ?? {}) as Database["public"]["Tables"]["evento_progreso"]["Insert"]["datos"],
      ocurrido_en_cliente: body.ocurrido_en_cliente ?? new Date().toISOString(),
      dispositivo_id: body.dispositivo_id ?? null,
    })
    .select("*")
    .maybeSingle();

  if (insertError || !insertado) {
    return {
      duplicado: true,
      ya_completada: false,
      xp_otorgada: 0,
      logros_ganados: [],
      mensaje: "Evento ya procesado",
    };
  }

  const nowIso = new Date().toISOString();
  if (body.tipo_evento === "bloque_completado" && body.tema_id) {
    const [{ data: pasosTema }, { data: bloqueEventos }, { data: progActual }] = await Promise.all([
      db.from("paso_tema").select("id").eq("tema_id", body.tema_id).eq("obligatorio", true),
      db
        .from("evento_progreso")
        .select("paso_id")
        .eq("usuario_id", usuarioId)
        .eq("tema_id", body.tema_id)
        .eq("tipo_evento", "bloque_completado"),
      db
        .from("progreso_tema_usuario")
        .select("estado, porcentaje, iniciado_en")
        .eq("usuario_id", usuarioId)
        .eq("tema_id", body.tema_id)
        .maybeSingle(),
    ]);

    const totalPasos = Math.max(1, (pasosTema ?? []).length);
    const completadosDistinct = new Set(
      (bloqueEventos ?? []).map((b) => b.paso_id).filter(Boolean),
    ).size;
    const porcentajeCalc = Math.min(95, Math.round((completadosDistinct / totalPasos) * 100));
    const yaCompletado = progActual?.estado === "completado";

    await db.from("progreso_tema_usuario").upsert(
      {
        usuario_id: usuarioId,
        tema_id: body.tema_id,
        estado: yaCompletado ? "completado" : "en_progreso",
        porcentaje: yaCompletado
          ? 100
          : Math.max(Number(progActual?.porcentaje ?? 0), porcentajeCalc),
        ultimo_paso_id: body.paso_id ?? null,
        iniciado_en: progActual?.iniciado_en ?? nowIso,
        actualizado_en: nowIso,
      },
      { onConflict: "usuario_id,tema_id" },
    );
  } else if (body.tipo_evento === "tema_completado" && body.tema_id) {
    const { data: progActual } = await db
      .from("progreso_tema_usuario")
      .select("completado_en, iniciado_en")
      .eq("usuario_id", usuarioId)
      .eq("tema_id", body.tema_id)
      .maybeSingle();

    await db.from("progreso_tema_usuario").upsert(
      {
        usuario_id: usuarioId,
        tema_id: body.tema_id,
        estado: "completado",
        porcentaje: 100,
        iniciado_en: progActual?.iniciado_en ?? nowIso,
        completado_en: progActual?.completado_en ?? nowIso,
        actualizado_en: nowIso,
      },
      { onConflict: "usuario_id,tema_id" },
    );
  } else if (body.tipo_evento === "tema_iniciado" && body.tema_id) {
    const { data: progActual } = await db
      .from("progreso_tema_usuario")
      .select("estado, porcentaje")
      .eq("usuario_id", usuarioId)
      .eq("tema_id", body.tema_id)
      .maybeSingle();

    if (!progActual) {
      await db.from("progreso_tema_usuario").insert({
        usuario_id: usuarioId,
        tema_id: body.tema_id,
        estado: "en_progreso",
        porcentaje: 0,
        iniciado_en: nowIso,
        actualizado_en: nowIso,
      });
    }
  }

  const logrosGanados = await reconciliarLogrosDb(db, usuarioId);
  return {
    duplicado: false,
    ya_completada: false,
    xp_otorgada: xpOtorga,
    evento: insertado,
    logros_ganados: logrosGanados,
  };
}

function endOfDayIso(fechaIso: string): string {
  const d = new Date(fechaIso);
  if (Number.isNaN(d.getTime())) return fechaIso;
  const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999));
  return end > d ? end.toISOString() : d.toISOString();
}

async function generarCodigoInvitacionUnico(db: Db): Promise<string> {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let i = 0; i < 10; i++) {
    let code = "";
    for (let j = 0; j < 6; j++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    const { data } = await db.from("club").select("id").eq("codigo_invitacion", code).maybeSingle();
    if (!data) return code;
  }
  return `S${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

async function calcularProgresoRetoDb(
  db: Db,
  clubId: string,
  usuarioId: string,
  reto: {
    codigo_metrica: string;
    fecha_inicio: string;
    fecha_fin: string;
    creado_en?: string | null;
  },
) {
  const { data: miembros } = await db
    .from("miembro_club")
    .select("usuario_id, unido_en")
    .eq("club_id", clubId);
  const memberIds = (miembros ?? []).map((m) => m.usuario_id);
  if (memberIds.length === 0) return { total: 0, miAporte: 0 };
  const joinedAtByMember = new Map((miembros ?? []).map((m) => [m.usuario_id, m.unido_en]));

  const fechaInicioMs = Date.parse(reto.fecha_inicio);
  const creadoEnMs = reto.creado_en ? Date.parse(reto.creado_en) : Number.NaN;
  const inicioEfectivoMs = Number.isFinite(creadoEnMs)
    ? Math.max(Number.isFinite(fechaInicioMs) ? fechaInicioMs : 0, creadoEnMs)
    : Number.isFinite(fechaInicioMs)
      ? fechaInicioMs
      : 0;
  const inicioEfectivoIso = inicioEfectivoMs > 0 ? new Date(inicioEfectivoMs).toISOString() : reto.fecha_inicio;

  const fechaFinMax = endOfDayIso(reto.fecha_fin);
  let evQuery = db
    .from("evento_progreso")
    .select("id, usuario_id, tema_id, actividad_id, tipo_evento, correcta, xp_otorgada, ocurrido_en_cliente, recibido_en_servidor")
    .in("usuario_id", memberIds)
    .gte("ocurrido_en_cliente", inicioEfectivoIso)
    .lte("ocurrido_en_cliente", fechaFinMax);

  if (reto.codigo_metrica === "xp_grupal") {
    evQuery = evQuery.neq("tipo_evento", "recompensa_reclamada");
  }

  const { data: eventos } = await evQuery;
  let total = 0;
  let miAporte = 0;
  const temasContados = new Set<string>();
  const actividadesContadas = new Set<string>();

  for (const ev of eventos ?? []) {
    const joinedAt = joinedAtByMember.get(ev.usuario_id);
    if (joinedAt && ev.ocurrido_en_cliente < joinedAt) continue;
    if (
      reto.creado_en &&
      ev.recibido_en_servidor &&
      Date.parse(ev.recibido_en_servidor) < Date.parse(reto.creado_en)
    ) {
      continue;
    }

    if (reto.codigo_metrica === "xp_grupal") {
      const xp = Number(ev.xp_otorgada ?? 0);
      total += xp;
      if (ev.usuario_id === usuarioId) miAporte += xp;
    } else if (reto.codigo_metrica === "temas_completados") {
      if (ev.tipo_evento === "tema_completado") {
        const claveTema = `${ev.usuario_id}:${ev.tema_id ?? ev.id}`;
        if (temasContados.has(claveTema)) continue;
        temasContados.add(claveTema);
        total += 1;
        if (ev.usuario_id === usuarioId) miAporte += 1;
      }
    } else {
      if (
        ev.tipo_evento === "actividad_completada" ||
        (ev.tipo_evento === "actividad_respondida" && ev.correcta === true)
      ) {
        const claveAct = `${ev.usuario_id}:${ev.actividad_id ?? ev.id}`;
        if (actividadesContadas.has(claveAct)) continue;
        actividadesContadas.add(claveAct);
        total += 1;
        if (ev.usuario_id === usuarioId) miAporte += 1;
      }
    }
  }

  return { total, miAporte };
}

async function listarMiembrosClubConXp(db: Db, clubId: string, usuarioActualId?: string) {
  const { data: miembros } = (await asAnyDb(db)
    .from("miembro_club")
    .select("club_id, usuario_id, token_publico, rol_miembro, unido_en")
    .eq("club_id", clubId)) as {
    data: Array<{
      club_id: string;
      usuario_id: string;
      token_publico: string;
      rol_miembro: string;
      unido_en: string;
    }> | null;
  };
  if (!miembros || miembros.length === 0) return [];

  const ids = miembros.map((m) => m.usuario_id);
  const now = new Date();
  const mondayOffset = (now.getUTCDay() + 6) % 7;
  const startOfWeek = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - mondayOffset, 0, 0, 0)).toISOString();

  const [usuariosRes, perfilesRes, xpViewRes, semanalRes] = await Promise.all([
    db.from("usuario_app").select("id, nombre_visible").in("id", ids),
    db.from("perfil").select("usuario_id, apodo, clave_avatar, url_avatar").in("usuario_id", ids),
    db.from("v_xp_usuario").select("usuario_id, xp_total").in("usuario_id", ids),
    db
      .from("evento_progreso")
      .select("usuario_id, tipo_evento, correcta, xp_otorgada")
      .in("usuario_id", ids)
      .gte("ocurrido_en_cliente", startOfWeek),
  ]);

  const userMap = new Map((usuariosRes.data ?? []).map((u) => [u.id, u]));
  const profileMap = new Map((perfilesRes.data ?? []).map((p) => [p.usuario_id, p]));
  const xpMap = new Map((xpViewRes.data ?? []).map((x) => [x.usuario_id ?? "", Number(x.xp_total ?? 0)]));
  const semanaXp = new Map<string, number>();
  const semanaAct = new Map<string, number>();

  for (const ev of semanalRes.data ?? []) {
    semanaXp.set(ev.usuario_id, (semanaXp.get(ev.usuario_id) ?? 0) + Number(ev.xp_otorgada ?? 0));
    if (
      ev.tipo_evento === "actividad_completada" ||
      (ev.tipo_evento === "actividad_respondida" && ev.correcta === true)
    ) {
      semanaAct.set(ev.usuario_id, (semanaAct.get(ev.usuario_id) ?? 0) + 1);
    }
  }

  return miembros
    .map((m) => {
      const p = profileMap.get(m.usuario_id);
      const u = userMap.get(m.usuario_id);
      return {
        usuario_id: m.usuario_id,
        miembro_token: m.token_publico,
        es_actual: usuarioActualId ? m.usuario_id === usuarioActualId : false,
        rol_miembro: m.rol_miembro,
        unido_en: m.unido_en,
        apodo: p?.apodo ?? u?.nombre_visible ?? "Semillero",
        clave_avatar: p?.clave_avatar ?? null,
        url_avatar: p?.url_avatar ?? null,
        xp_total: xpMap.get(m.usuario_id) ?? 0,
        xp_semana: semanaXp.get(m.usuario_id) ?? 0,
        actividades_semana: semanaAct.get(m.usuario_id) ?? 0,
      };
    })
    .sort((a, b) => b.xp_semana - a.xp_semana || b.xp_total - a.xp_total || a.apodo.localeCompare(b.apodo, "es"));
}

export function crearLocalSupabaseRoutes(): Hono<AppBindings> {
  const app = new Hono<AppBindings>();

  // ── CATALOGO Y SENDAS ──────────────────────────────────────
  app.get("/sendas", async (c) => {
    const db = getDb(c);
    const { data, error } = await db
      .from("senda")
      .select("*")
      .eq("activo", true)
      .order("orden", { ascending: true });
    if (error) return responderError(error.message, "DB_ERROR", 500);
    return responderExito(data ?? []);
  });

  app.get("/catalogo/grupos-etarios", async (c) => {
    const db = getDb(c);
    const { data, error } = await db
      .from("grupo_edad")
      .select("*")
      .order("edad_minima", { ascending: true });
    if (error) return responderError(error.message, "DB_ERROR", 500);
    return responderExito(data ?? []);
  });

  app.get("/catalogo/tipos-actividad", async (c) => {
    const { data } = await getDb(c).from("tipo_actividad").select("*").eq("activo", true);
    return responderExito(data ?? []);
  });

  app.get("/catalogo/libros-biblicos", async (c) => {
    const { data } = await getDb(c).from("libro_biblico").select("*").order("orden", { ascending: true });
    return responderExito(data ?? []);
  });

  app.get("/catalogo/versiones-biblicas", async (c) => {
    const { data } = await getDb(c).from("version_biblica").select("*");
    return responderExito(data ?? []);
  });

  app.get("/catalogo/pasos-crecer", async (c) => {
    const { data } = await getDb(c).from("tipo_paso_crecer").select("*").order("orden", { ascending: true });
    return responderExito(data ?? []);
  });

  // ── TEMAS PUBLICOS ─────────────────────────────────────────
  app.get("/temas", async (c) => {
    const db = getDb(c);
    const sendaId = c.req.query("senda_id");
    const grupoEdadParam = c.req.query("grupo_edad_id");

    let query = db
      .from("tema")
      .select("*, senda:senda_id(*), portada_recurso:portada_recurso_id(*)")
      .eq("estado", "publicado")
      .order("publicado_en", { ascending: true });

    if (sendaId && UUID_REGEX.test(sendaId)) {
      query = query.eq("senda_id", sendaId);
    }

    const { data: temas, error } = await query;
    if (error) return responderError(error.message, "DB_ERROR", 500);
    let filas = temas ?? [];

    if (grupoEdadParam && filas.length > 0) {
      let grupoIdResuelto = grupoEdadParam;
      if (!UUID_REGEX.test(grupoEdadParam)) {
        const { data: grp } = await db
          .from("grupo_edad")
          .select("id")
          .eq("codigo", grupoEdadParam)
          .maybeSingle();
        if (grp?.id) grupoIdResuelto = grp.id;
      }
      const { data: rels } = await db
        .from("tema_grupo_edad")
        .select("tema_id, grupo_edad_id")
        .in("tema_id", filas.map((f) => f.id));

      const mapGrupos = new Map<string, Set<string>>();
      for (const rel of rels ?? []) {
        if (!mapGrupos.has(rel.tema_id)) mapGrupos.set(rel.tema_id, new Set());
        mapGrupos.get(rel.tema_id)!.add(rel.grupo_edad_id);
      }
      filas = filas.filter((f) => {
        const set = mapGrupos.get(f.id);
        if (!set || set.size === 0) return true;
        return set.has(grupoIdResuelto);
      });
    }

    if (sendaId && !UUID_REGEX.test(sendaId)) {
      filas = filas.filter((f) => (f.senda as { codigo?: string } | null)?.codigo === sendaId);
    }

    if (filas.length > 0) {
      const { data: versiculos } = await db
        .from("versiculo_clave")
        .select("*, libro:libro_id(nombre)")
        .in("tema_id", filas.map((f) => f.id));
      const vMap = new Map(
        (versiculos ?? []).map((v) => [
          v.tema_id,
          {
            id: v.id,
            tema_id: v.tema_id,
            libro_id: v.libro_id,
            capitulo: v.capitulo,
            versiculo: v.versiculo,
            texto: v.texto,
            libro_nombre: (v.libro as { nombre?: string } | null)?.nombre ?? undefined,
          },
        ]),
      );
      filas = filas.map((f) => ({
        ...f,
        ...(vMap.has(f.id) ? { versiculo_clave: vMap.get(f.id) } : {}),
      }));
    }

    return responderExito(filas);
  });

  app.get("/temas/:temaId/portada", async (c) => {
    const db = getDb(c);
    const temaId = c.req.param("temaId");
    if (!UUID_REGEX.test(temaId)) {
      return responderError("El ID del tema debe ser un UUID válido", "VALIDATION_ERROR", 400);
    }
    const { data: tema } = await db
      .from("tema")
      .select("estado, portada:portada_recurso_id(bucket_almacenamiento, clave_almacenamiento, activo)")
      .eq("id", temaId)
      .eq("estado", "publicado")
      .maybeSingle();

    const portada = tema?.portada as {
      bucket_almacenamiento?: string;
      clave_almacenamiento?: string;
      activo?: boolean;
    } | null;

    if (!portada?.clave_almacenamiento || !portada.activo) {
      return responderError("El tema no tiene portada activa", "NOT_FOUND", 404);
    }
    const { data, error } = await db.storage
      .from(portada.bucket_almacenamiento || "media")
      .createSignedUrl(portada.clave_almacenamiento, 300);
    if (error || !data?.signedUrl) {
      return responderError("No se pudo generar URL firmada de la portada", "STORAGE_ERROR", 500);
    }
    return responderExito({ url: data.signedUrl, expira_en_segundos: 300 });
  });

  app.get("/temas/:temaId/pasos", async (c) => {
    const db = getDb(c);
    const temaId = c.req.param("temaId");
    const grupoEdadId = c.req.query("grupo_edad_id");

    const { data: temaCheck } = await db
      .from("tema")
      .select("id")
      .eq("id", temaId)
      .eq("estado", "publicado")
      .maybeSingle();
    if (!temaCheck) return responderExito([]);

    const { data: pasos } = await db
      .from("paso_tema")
      .select("*, tipo_paso:tipo_paso_id(*)")
      .eq("tema_id", temaId)
      .order("orden", { ascending: true });

    const pasoIds = (pasos ?? []).map((p) => p.id);
    if (pasoIds.length === 0) return responderExito([]);

    const [contRes, pregRes] = await Promise.all([
      db.from("contenido_paso_tema").select("*").in("paso_id", pasoIds),
      db.from("pregunta_reflexion").select("*").in("paso_id", pasoIds).order("orden", { ascending: true }),
    ]);

    const resultado = (pasos ?? []).map((p) => {
      let contenidos = (contRes.data ?? []).filter((ct) => ct.paso_id === p.id);
      let preguntas = (pregRes.data ?? []).filter((pr) => pr.paso_id === p.id);
      if (grupoEdadId) {
        contenidos = contenidos.filter((ct) => ct.grupo_edad_id === grupoEdadId);
        preguntas = preguntas.filter((pr) => pr.grupo_edad_id === grupoEdadId);
      }
      return { ...p, contenidos, preguntas };
    });

    return responderExito(resultado);
  });

  app.get("/temas/:temaId/actividades", async (c) => {
    const db = getDb(c);
    const temaId = c.req.param("temaId");
    const grupoEdadId = c.req.query("grupo_edad_id");

    const { data: temaCheck } = await db
      .from("tema")
      .select("id")
      .eq("id", temaId)
      .eq("estado", "publicado")
      .maybeSingle();
    if (!temaCheck) return responderExito([]);

    let query = db
      .from("actividad")
      .select("*, tipo_actividad:tipo_actividad_id(*)")
      .eq("tema_id", temaId)
      .order("orden", { ascending: true });
    if (grupoEdadId) {
      query = query.or(`grupo_edad_id.eq.${grupoEdadId},grupo_edad_id.is.null`);
    }

    const { data: actividades } = await query;
    const actIds = (actividades ?? []).map((a) => a.id);
    const { data: opciones } = actIds.length
      ? await db
          .from("opcion_actividad")
          .select("*")
          .in("actividad_id", actIds)
          .order("orden", { ascending: true })
      : { data: [] };

    const actividadesBase = (actividades ?? []).map((a) => ({
      ...a,
      configuracion: normalizarConfiguracionActividad(a.configuracion),
      opciones: (opciones ?? []).filter((o) => o.actividad_id === a.id),
    }));
    const actividadesSaneadas = await rehidratarReferenciasMultimediaActividades(db, actividadesBase);

    return responderExito(actividadesSaneadas);
  });

  app.get("/temas/:temaId", async (c) => {
    const db = getDb(c);
    const temaId = c.req.param("temaId");
    const col = UUID_REGEX.test(temaId) ? "id" : "slug";
    const { data: tema } = await db
      .from("tema")
      .select("*, senda:senda_id(*), portada_recurso:portada_recurso_id(*)")
      .eq(col, temaId)
      .eq("estado", "publicado")
      .maybeSingle();
    if (!tema) return responderError("Tema no encontrado", "NOT_FOUND", 404);

    const [{ data: versiculo }, { data: referencia }] = await Promise.all([
      db.from("versiculo_clave").select("*, libro:libro_id(nombre)").eq("tema_id", tema.id).maybeSingle(),
      db.from("referencia_biblica").select("*").eq("tema_id", tema.id).eq("principal", true).maybeSingle(),
    ]);

    return responderExito({
      ...tema,
      ...(versiculo
        ? {
            versiculo_clave: {
              id: versiculo.id,
              tema_id: versiculo.tema_id,
              libro_id: versiculo.libro_id,
              capitulo: versiculo.capitulo,
              versiculo: versiculo.versiculo,
              texto: versiculo.texto,
              libro_nombre: (versiculo.libro as { nombre?: string } | null)?.nombre ?? undefined,
            },
          }
        : {}),
      ...(referencia ? { referencia_biblica: referencia } : {}),
    });
  });

  app.post("/temas/:temaId/paquete-offline", authMiddleware, async (c) => {
    const db = getDb(c);
    const temaId = c.req.param("temaId");
    if (!UUID_REGEX.test(temaId)) {
      return responderError("El ID del tema debe ser un UUID válido", "VALIDATION_ERROR", 400);
    }
    const body = await c.req.json<{ grupo_edad_id?: string }>().catch(() => ({} as { grupo_edad_id?: string }));
    if (!body.grupo_edad_id || !UUID_REGEX.test(body.grupo_edad_id)) {
      return responderError("El grupo de edad es obligatorio", "VALIDATION_ERROR", 400);
    }

    const { data: tema } = await db
      .from("tema")
      .select("*, senda:senda_id(*), portada_recurso:portada_recurso_id(*)")
      .eq("id", temaId)
      .eq("estado", "publicado")
      .maybeSingle();
    if (!tema) return responderError("Tema no encontrado", "NOT_FOUND", 404);

    const [{ data: pasos }, { data: actividades }] = await Promise.all([
      db.from("paso_tema").select("*, tipo_paso:tipo_paso_id(*)").eq("tema_id", temaId).order("orden", { ascending: true }),
      db
        .from("actividad")
        .select("*, tipo_actividad:tipo_actividad_id(*)")
        .eq("tema_id", temaId)
        .or(`grupo_edad_id.eq.${body.grupo_edad_id},grupo_edad_id.is.null`)
        .order("orden", { ascending: true }),
    ]);

    const pasoIds = (pasos ?? []).map((p) => p.id);
    const actIds = (actividades ?? []).map((a) => a.id);
    const [{ data: contenidos }, { data: preguntas }, { data: opciones }] = await Promise.all([
      pasoIds.length
        ? db.from("contenido_paso_tema").select("*").in("paso_id", pasoIds).eq("grupo_edad_id", body.grupo_edad_id)
        : Promise.resolve({ data: [] }),
      pasoIds.length
        ? db.from("pregunta_reflexion").select("*").in("paso_id", pasoIds).eq("grupo_edad_id", body.grupo_edad_id)
        : Promise.resolve({ data: [] }),
      actIds.length
        ? db.from("opcion_actividad").select("*").in("actividad_id", actIds).order("orden", { ascending: true })
        : Promise.resolve({ data: [] }),
    ]);

    const idsRecursos = new Set<string>();
    if (tema.portada_recurso_id) idsRecursos.add(tema.portada_recurso_id);
    for (const ct of contenidos ?? []) {
      if (ct.recurso_id) idsRecursos.add(ct.recurso_id);
      if (ct.recurso_audio_id) idsRecursos.add(ct.recurso_audio_id);
    }
    const buscarUuids = (v: unknown) => {
      if (typeof v === "string" && UUID_REGEX.test(v)) idsRecursos.add(v);
      else if (Array.isArray(v)) v.forEach(buscarUuids);
      else if (v && typeof v === "object") Object.values(v).forEach(buscarUuids);
    };
    for (const act of actividades ?? []) buscarUuids(normalizarConfiguracionActividad(act.configuracion));

    const { data: recursos } = idsRecursos.size
      ? await db.from("recurso_multimedia").select("*").in("id", [...idsRecursos]).eq("activo", true)
      : { data: [] };

    const adminSupabase = createSupabaseAdmin(c.env);
    const medios = await Promise.all(
      (recursos ?? []).map(async (r) => {
        let urlDescarga = r.url_publica;
        if (r.clave_almacenamiento) {
          const { data: signed } = await adminSupabase.storage
            .from(r.bucket_almacenamiento || "media")
            .createSignedUrl(r.clave_almacenamiento, 3600);
          if (signed?.signedUrl) urlDescarga = signed.signedUrl;
        }
        return {
          id: r.id,
          tipo: r.tipo,
          titulo: r.titulo,
          url_descarga: urlDescarga,
          texto_alternativo: r.texto_alternativo,
          tipo_mime: r.tipo_mime,
          tamano_bytes: r.tamano_bytes,
          duracion_seg: r.duracion_seg,
          ancho_px: r.ancho_px,
          alto_px: r.alto_px,
        };
      }),
    );

    const paquete = {
      schema_version: 1,
      generado_en: new Date().toISOString(),
      grupo_edad_id: body.grupo_edad_id,
      tema,
      pasos: (pasos ?? []).map((p) => ({
        ...p,
        contenidos: (contenidos ?? []).filter((ct) => ct.paso_id === p.id),
        preguntas: (preguntas ?? []).filter((pr) => pr.paso_id === p.id),
      })),
      actividades: (actividades ?? []).map((a) => ({
        ...a,
        configuracion: normalizarConfiguracionActividad(a.configuracion),
        opciones: (opciones ?? []).filter((o) => o.actividad_id === a.id),
      })),
      medios,
    };
    const bytesJson = new TextEncoder().encode(JSON.stringify(paquete)).byteLength;
    const bytesMedios = medios.reduce((acc, m) => acc + Number(m.tamano_bytes ?? 0), 0);

    return responderExito({
      paquete_id: null,
      tamano_bytes: bytesJson + bytesMedios,
      ...paquete,
    });
  });

  // ── PERFIL ─────────────────────────────────────────────────
  app.get("/perfil", authMiddleware, async (c) => {
    const db = getDb(c);
    const user = c.get("user");
    const { data: perfil } = await db
      .from("perfil")
      .select("*")
      .eq("usuario_id", user.id)
      .maybeSingle();

    return responderExito({
      usuario: serializarUsuario({
        id: user.id,
        rol: user.role,
        proveedor: user.provider,
        nombre_visible: user.displayName,
        correo: user.email,
      }),
      perfil: perfil ? serializarPerfil(perfil) : null,
    });
  });

  app.patch("/perfil/actualizar", authMiddleware, zValidator("json", updateProfileSchema), async (c) => {
    const db = getDb(c);
    const user = c.get("user");
    const body = c.req.valid("json");
    const cambios: Database["public"]["Tables"]["perfil"]["Update"] = {
      actualizado_en: new Date().toISOString(),
    };
    if (body.apodo !== undefined && body.apodo !== null) cambios.apodo = body.apodo;
    if (body.grupo_edad_id === null) {
      cambios.grupo_edad_id = null;
    } else if (typeof body.grupo_edad_id === "string" && body.grupo_edad_id) {
      if (UUID_REGEX.test(body.grupo_edad_id)) {
        cambios.grupo_edad_id = body.grupo_edad_id;
      } else {
        const { data: grupoRow } = await db
          .from("grupo_edad")
          .select("id")
          .eq("codigo", body.grupo_edad_id.toLowerCase())
          .maybeSingle();
        if (grupoRow?.id) {
          cambios.grupo_edad_id = grupoRow.id;
        }
      }
    }
    if (body.url_avatar !== undefined) cambios.url_avatar = body.url_avatar;
    if (body.clave_avatar !== undefined) cambios.clave_avatar = body.clave_avatar;
    if (body.prefiere_audio !== undefined) cambios.prefiere_audio = body.prefiere_audio;
    if (body.tamano_texto_preferido !== undefined) cambios.tamano_texto_preferido = body.tamano_texto_preferido;

    const { data: perfil, error } = await db
      .from("perfil")
      .update(cambios)
      .eq("usuario_id", user.id)
      .select("*")
      .single();
    if (error || !perfil) return responderError("No se pudo actualizar el perfil", "DB_ERROR", 500);
    return responderExito(serializarPerfil(perfil));
  });

  app.post("/perfil/vincular-cuenta", authMiddleware, async (c) => {
    const db = getDb(c);
    const user = c.get("user");
    const authSessionUser = c.get("authSessionUser");
    if (user.provider !== "invitado") {
      return responderError("Solo las cuentas invitadas pueden reclamar una cuenta vinculada", "CONFLICT", 409);
    }
    if (!authSessionUser) {
      return responderError("Falta la sesión autenticada para vincular la cuenta", "UNAUTHORIZED", 401);
    }

    const { data: existente } = await db
      .from("usuario_app")
      .select("id, correo")
      .eq("proveedor", authSessionUser.provider)
      .eq("id_externo", authSessionUser.id)
      .maybeSingle();

    if (existente && existente.id !== user.id) {
      const correoOculto = existente.correo
        ? existente.correo.replace(/(.{2})(.*)(@.*)/, "$1***$3")
        : null;
      return responderError(
        correoOculto
          ? `El correo ${correoOculto} ya pertenece a otra cuenta de Semillas. Inicia sesión con esa cuenta para acceder a tu progreso.`
          : "Ya existe una cuenta vinculada a este proveedor. Cierra sesión e inicia sesión con esa cuenta.",
        "CONFLICT",
        409,
      );
    }

    const { data: actualizado, error } = await db
      .from("usuario_app")
      .update({
        id_externo: authSessionUser.id,
        proveedor: authSessionUser.provider,
        rol: "usuario",
        correo: authSessionUser.email ?? user.email,
        nombre_visible: user.displayName,
        token_invitado_hash: null,
        actualizado_en: new Date().toISOString(),
      })
      .eq("id", user.id)
      .eq("proveedor", "invitado")
      .select("*")
      .maybeSingle();

    if (error || !actualizado) {
      return responderError("La cuenta invitada ya fue vinculada o no existe", "CONFLICT", 409);
    }

    const { data: perfil } = await db.from("perfil").select("*").eq("usuario_id", user.id).maybeSingle();
    return responderExito({
      vinculada: true,
      usuario: serializarUsuario(actualizado),
      perfil: perfil ? serializarPerfil(perfil) : null,
    });
  });

  // ── GAMIFICACION ───────────────────────────────────────────
  app.get("/gamificacion/mi", authMiddleware, async (c) => {
    const db = getDb(c);
    const usuarioId = c.get("user").id;
    await reconciliarLogrosDb(db, usuarioId).catch(() => undefined);

    const [nivelRes, logrosRes, pendientesRes, reglasRes, racha, catalogoRes, historial_xp] =
      await Promise.all([
        db.from("v_nivel_usuario").select("*").eq("usuario_id", usuarioId).maybeSingle(),
        db
          .from("logro_usuario")
          .select("usuario_id, logro_id, ganado_en, reclamado_en, logro:logro_id(*)")
          .eq("usuario_id", usuarioId),
        db
          .from("logro_usuario")
          .select("logro_id", { count: "exact", head: true })
          .eq("usuario_id", usuarioId)
          .is("reclamado_en", null),
        db.from("regla_nivel").select("*").order("xp_minima", { ascending: false }),
        calcularRachaUsuarioDb(db, usuarioId),
        db.from("logro").select("*").eq("activo", true).order("creado_en", { ascending: true }),
        listarHistorialXpDb(db, usuarioId),
      ]);

    const nivel = nivelRes.data;
    const catalogoSaneado = await rehidratarUrlIconoLogros(db, catalogoRes.data ?? []);
    const logrosUsuarioRaw = logrosRes.data ?? [];
    const logrosAnidados = logrosUsuarioRaw
      .map((l) => l.logro)
      .filter((l): l is NonNullable<typeof l> => Boolean(l));
    const logrosAnidadosSaneados = await rehidratarUrlIconoLogros(db, logrosAnidados);
    const iconoPorLogroId = new Map(logrosAnidadosSaneados.map((l) => [l.id, l.url_icono]));

    return responderExito({
      nivel: nivel
        ? {
            usuario_id: String(nivel.usuario_id ?? ""),
            xp_total: Number(nivel.xp_total ?? 0),
            numero_nivel: Number(nivel.numero_nivel ?? 0),
            nombre_nivel: String(nivel.nombre_nivel ?? ""),
          }
        : null,
      logros: logrosUsuarioRaw.map((l) =>
        l.logro
          ? {
              ...l,
              logro: {
                ...l.logro,
                url_icono: iconoPorLogroId.get(l.logro.id) ?? l.logro.url_icono,
              },
            }
          : l,
      ),
      catalogo_logros: catalogoSaneado,
      reglas_nivel: (reglasRes.data ?? []).map((r) => ({
        numero_nivel: r.numero_nivel,
        nombre: r.nombre,
        xp_minima: r.xp_minima,
      })),
      racha: { actual: racha.actual, mejor: racha.mejor },
      pendientes_reclamar: pendientesRes.count ?? 0,
      historial_xp,
    });
  });

  app.post("/gamificacion/logros/:logroId/reclamar", authMiddleware, async (c) => {
    const db = getDb(c);
    const usuarioId = c.get("user").id;
    const logroId = c.req.param("logroId");

    const { data: existente } = await db
      .from("logro_usuario")
      .select("logro_id, reclamado_en, logro:logro_id(nombre, codigo, bono_xp)")
      .eq("usuario_id", usuarioId)
      .eq("logro_id", logroId)
      .maybeSingle();

    if (!existente) {
      return responderError("Logro no encontrado o no pertenece al usuario", "NOT_FOUND", 404);
    }
    const metaLogro = existente.logro as { nombre?: string; codigo?: string; bono_xp?: number } | null;
    if (existente.reclamado_en !== null) {
      return responderExito({
        reclamado: true,
        bono_xp: 0,
        nombre: metaLogro?.nombre ?? "",
      });
    }

    const ahora = new Date().toISOString();
    const { data: reclamado } = await db
      .from("logro_usuario")
      .update({ reclamado_en: ahora })
      .eq("usuario_id", usuarioId)
      .eq("logro_id", logroId)
      .is("reclamado_en", null)
      .select("logro_id")
      .maybeSingle();

    if (!reclamado) {
      return responderExito({ reclamado: true, bono_xp: 0, nombre: metaLogro?.nombre ?? "" });
    }

    const bonoXp = Math.max(0, Number(metaLogro?.bono_xp ?? 0));
    if (bonoXp > 0) {
      await db.from("evento_progreso").insert({
        usuario_id: usuarioId,
        id_evento_cliente: crypto.randomUUID(),
        tipo_evento: "recompensa_reclamada",
        datos: {
          logro_id: logroId,
          logro_codigo: metaLogro?.codigo ?? "",
          nombre_logro: metaLogro?.nombre ?? "",
          origen: "reclamacion_usuario",
        },
        xp_otorgada: bonoXp,
        ocurrido_en_cliente: ahora,
        recibido_en_servidor: ahora,
      });
    }

    return responderExito({
      reclamado: true,
      bono_xp: bonoXp,
      nombre: metaLogro?.nombre ?? "",
    });
  });

  // ── PROGRESO ───────────────────────────────────────────────
  app.get("/progreso/mi", authMiddleware, async (c) => {
    const db = getDb(c);
    const usuarioId = c.get("user").id;
    const [temasRes, actRes] = await Promise.all([
      db.from("progreso_tema_usuario").select("*").eq("usuario_id", usuarioId),
      db.from("progreso_actividad_usuario").select("*").eq("usuario_id", usuarioId),
    ]);
    return responderExito({
      progresos_tema: temasRes.data ?? [],
      progresos_actividad: actRes.data ?? [],
    });
  });

  app.post("/progreso/eventos", authMiddleware, zValidator("json", progressEventSchema), async (c) => {
    const res = await procesarEventoProgresoDb(getDb(c), c.get("user").id, c.req.valid("json"));
    return responderExito(res, res.duplicado ? 200 : 201);
  });

  // ── ACTIVIDADES ────────────────────────────────────────────
  app.get("/actividades", async (c) => {
    const db = getDb(c);
    const { data: actividades } = await db
      .from("actividad")
      .select("*, tipo_actividad:tipo_actividad_id(*), tema:tema_id(estado)")
      .order("orden", { ascending: true });

    const publicadas = (actividades ?? []).filter(
      (a) => (a.tema as { estado?: string } | null)?.estado === "publicado",
    );
    const actIds = publicadas.map((a) => a.id);
    const { data: opciones } = actIds.length
      ? await db
          .from("opcion_actividad")
          .select("*")
          .in("actividad_id", actIds)
          .order("orden", { ascending: true })
      : { data: [] };

    const base = publicadas.map(({ tema: _tema, ...a }) => ({
      ...a,
      configuracion: normalizarConfiguracionActividad(a.configuracion),
      opciones: (opciones ?? []).filter((o) => o.actividad_id === a.id),
    }));
    const saneadas = await rehidratarReferenciasMultimediaActividades(db, base);
    return responderExito(saneadas);
  });

  app.get("/actividades/:actividadId", async (c) => {
    const db = getDb(c);
    const actividadId = c.req.param("actividadId");
    if (!UUID_REGEX.test(actividadId)) {
      return responderError("El ID de la actividad debe ser un UUID válido", "VALIDATION_ERROR", 400);
    }
    const { data: act } = await db
      .from("actividad")
      .select("*, tipo_actividad:tipo_actividad_id(*), tema:tema_id(estado)")
      .eq("id", actividadId)
      .maybeSingle();

    const estadoTema = (act?.tema as { estado?: string } | null)?.estado;
    if (!act || estadoTema !== "publicado") {
      return responderError("Actividad no encontrada", "NOT_FOUND", 404);
    }

    const { data: opciones } = await db
      .from("opcion_actividad")
      .select("*")
      .eq("actividad_id", actividadId)
      .order("orden", { ascending: true });

    const { tema: _tema, ...resto } = act;
    const [saneada] = await rehidratarReferenciasMultimediaActividades(db, [
      {
        ...resto,
        configuracion: normalizarConfiguracionActividad(resto.configuracion),
        opciones: opciones ?? [],
      },
    ]);
    return responderExito(saneada!);
  });

  app.post(
    "/actividades/:actividadId/responder",
    authMiddleware,
    zValidator("json", responderActividadSchema),
    async (c) => {
      const db = getDb(c);
      const user = c.get("user");
      const actividadId = c.req.param("actividadId");
      const entrada = c.req.valid("json");

      const { data: act } = await db
        .from("actividad")
        .select("id, tema_id, xp_recompensa, tipo_actividad:tipo_actividad_id(codigo), tema:tema_id(estado)")
        .eq("id", actividadId)
        .maybeSingle();

      const estadoTema = (act?.tema as { estado?: string } | null)?.estado;
      const tipoCodigo = (act?.tipo_actividad as { codigo?: string } | null)?.codigo;
      if (!act || estadoTema !== "publicado") {
        return responderError("Actividad no encontrada", "NOT_FOUND", 404);
      }
      if (entrada.completada === true && tipoCodigo === "cuestionario") {
        return responderError("Los cuestionarios deben enviarse con una opción de respuesta", "BAD_REQUEST", 400);
      }

      const { data: opciones } = await db
        .from("opcion_actividad")
        .select("*")
        .eq("actividad_id", actividadId);

      const opcion = entrada.opcion_id_seleccionada
        ? (opciones ?? []).find((o) => o.id === entrada.opcion_id_seleccionada) ?? null
        : null;
      if (entrada.opcion_id_seleccionada && !opcion) {
        return responderError("Opción no encontrada", "NOT_FOUND", 404);
      }
      const opcionCorrecta = (opciones ?? []).find((o) => o.correcta) ?? null;
      const correcta = entrada.completada === true || Boolean(opcion?.correcta);
      const retroalimentacion = opcion?.retroalimentacion ?? opcionCorrecta?.retroalimentacion ?? null;

      let yaCompletada = false;
      if (correcta) {
        const { data: prevXp } = await db
          .from("evento_progreso")
          .select("id")
          .eq("usuario_id", user.id)
          .eq("actividad_id", actividadId)
          .in("tipo_evento", ["actividad_respondida", "actividad_completada"])
          .gt("xp_otorgada", 0)
          .limit(1);
        yaCompletada = Boolean(prevXp && prevXp.length > 0);
      }

      const xpOtorgada = correcta && !yaCompletada ? Number(act.xp_recompensa ?? 0) : 0;

      const { data: dupEv } = await db
        .from("evento_progreso")
        .select("id")
        .eq("usuario_id", user.id)
        .eq("id_evento_cliente", entrada.evento_id_cliente)
        .maybeSingle();

      if (dupEv) {
        return responderExito(
          {
            resultado: {
              correcta,
              xp_otorgada: 0,
              opcion_correcta_id: opcionCorrecta?.id ?? null,
              retroalimentacion,
            },
            duplicado: true,
            ya_completada: yaCompletada,
            correcta,
            xp_otorgada: 0,
            logros_desbloqueados: [],
          },
          200,
        );
      }

      await db.from("evento_progreso").insert({
        usuario_id: user.id,
        id_evento_cliente: entrada.evento_id_cliente,
        tipo_evento: "actividad_respondida",
        tema_id: act.tema_id,
        actividad_id: actividadId,
        correcta,
        puntaje: correcta ? 100 : 0,
        xp_otorgada: xpOtorgada,
        datos: {
          opcion_id_seleccionada: entrada.opcion_id_seleccionada ?? null,
          texto_respuesta: entrada.texto_respuesta ?? null,
          completada: entrada.completada === true,
        },
        ocurrido_en_cliente: entrada.ocurrido_en_cliente ?? new Date().toISOString(),
        dispositivo_id: entrada.dispositivo_id ?? null,
      });

      const nowIso = new Date().toISOString();
      const { data: actPrev } = await db
        .from("progreso_actividad_usuario")
        .select("intentos, mejor_puntaje, completado, completado_en")
        .eq("usuario_id", user.id)
        .eq("actividad_id", actividadId)
        .maybeSingle();

      await db.from("progreso_actividad_usuario").upsert(
        {
          usuario_id: user.id,
          actividad_id: actividadId,
          intentos: Number(actPrev?.intentos ?? 0) + 1,
          mejor_puntaje: Math.max(Number(actPrev?.mejor_puntaje ?? 0), correcta ? 100 : 0),
          completado: Boolean(actPrev?.completado) || correcta,
          completado_en: actPrev?.completado_en ?? (correcta ? nowIso : null),
          actualizado_en: nowIso,
        },
        { onConflict: "usuario_id,actividad_id" },
      );

      let logrosDesbloqueados: Awaited<ReturnType<typeof reconciliarLogrosDb>> = [];
      if (correcta) {
        const { data: prevTema } = await db
          .from("progreso_tema_usuario")
          .select("estado, porcentaje")
          .eq("usuario_id", user.id)
          .eq("tema_id", act.tema_id)
          .maybeSingle();
        if (!prevTema) {
          await db.from("progreso_tema_usuario").insert({
            usuario_id: user.id,
            tema_id: act.tema_id,
            estado: "en_progreso",
            porcentaje: 0,
            actualizado_en: nowIso,
          });
        }
        logrosDesbloqueados = await reconciliarLogrosDb(db, user.id);
      }

      return responderExito(
        {
          resultado: {
            correcta,
            xp_otorgada: xpOtorgada,
            opcion_correcta_id: opcionCorrecta?.id ?? null,
            retroalimentacion,
          },
          duplicado: false,
          ya_completada: yaCompletada,
          correcta,
          xp_otorgada: xpOtorgada,
          logros_desbloqueados: logrosDesbloqueados.map((l) => ({
            id: l.id,
            codigo: l.codigo,
            nombre: l.nombre,
            bono_xp: l.bono_xp,
          })),
        },
        201,
      );
    },
  );

  // ── SYNC ───────────────────────────────────────────────────
  app.get("/sync/pull", authMiddleware, zValidator("query", syncPullQuerySchema), async (c) => {
    const db = getDb(c);
    const usuarioId = c.get("user").id;
    const { since } = c.req.valid("query");
    let evQ = db
      .from("evento_progreso")
      .select("*")
      .eq("usuario_id", usuarioId)
      .order("recibido_en_servidor", { ascending: false });
    if (since) evQ = evQ.gte("recibido_en_servidor", since);

    const [evRes, temRes, actRes] = await Promise.all([
      evQ,
      db.from("progreso_tema_usuario").select("*").eq("usuario_id", usuarioId),
      db.from("progreso_actividad_usuario").select("*").eq("usuario_id", usuarioId),
    ]);

    return responderExito({
      servidor_ahora: new Date().toISOString(),
      eventos: evRes.data ?? [],
      progresos_tema: temRes.data ?? [],
      progresos_actividad: actRes.data ?? [],
    });
  });

  app.post("/sync/push", authMiddleware, zValidator("json", syncPushBodySchema), async (c) => {
    const db = getDb(c);
    const usuarioId = c.get("user").id;
    const { eventos } = c.req.valid("json");
    const procesados_ids: string[] = [];
    const omitidos_ids: string[] = [];
    const errores: Array<{ evento_id_cliente: string; error: string }> = [];
    const logrosMap = new Map<string, { id: string; codigo: string; nombre: string; bono_xp: number }>();

    for (const ev of eventos) {
      try {
        if (ev.tipo_evento === "actividad_respondida") {
          const actividadId = ev.actividad_id;
          const opcionId = typeof ev.datos?.opcion_id_seleccionada === "string"
            ? ev.datos.opcion_id_seleccionada
            : null;
          if (!actividadId || !opcionId) {
            throw new Error("La respuesta offline no contiene actividad y opción válidas");
          }
          const [{ data: act }, { data: op }] = await Promise.all([
            db.from("actividad").select("tema_id, xp_recompensa").eq("id", actividadId).maybeSingle(),
            db.from("opcion_actividad").select("id, correcta").eq("actividad_id", actividadId).eq("id", opcionId).maybeSingle(),
          ]);
          if (!act || !op) throw new Error("La actividad u opción ya no está disponible");

          const { data: dupClient } = await db
            .from("evento_progreso")
            .select("id")
            .eq("usuario_id", usuarioId)
            .eq("id_evento_cliente", ev.evento_id_cliente)
            .maybeSingle();
          if (dupClient) {
            omitidos_ids.push(ev.evento_id_cliente);
            continue;
          }

          let yaXp = false;
          if (op.correcta) {
            const { data: prevXp } = await db
              .from("evento_progreso")
              .select("id")
              .eq("usuario_id", usuarioId)
              .eq("actividad_id", actividadId)
              .in("tipo_evento", ["actividad_respondida", "actividad_completada"])
              .gt("xp_otorgada", 0)
              .limit(1);
            yaXp = Boolean(prevXp && prevXp.length > 0);
          }

          await db.from("evento_progreso").insert({
            usuario_id: usuarioId,
            id_evento_cliente: ev.evento_id_cliente,
            tipo_evento: "actividad_respondida",
            tema_id: act.tema_id,
            actividad_id: actividadId,
            correcta: op.correcta,
            puntaje: op.correcta ? 100 : 0,
            xp_otorgada: op.correcta && !yaXp ? Number(act.xp_recompensa ?? 0) : 0,
            datos: ev.datos as Database["public"]["Tables"]["evento_progreso"]["Insert"]["datos"],
            ocurrido_en_cliente: ev.creado_en_cliente ?? new Date().toISOString(),
            dispositivo_id: ev.dispositivo_id ?? null,
          });
          const nowIso = new Date().toISOString();
          const { data: prevAct } = await db
            .from("progreso_actividad_usuario")
            .select("intentos, mejor_puntaje, completado, completado_en")
            .eq("usuario_id", usuarioId)
            .eq("actividad_id", actividadId)
            .maybeSingle();
          await db.from("progreso_actividad_usuario").upsert(
            {
              usuario_id: usuarioId,
              actividad_id: actividadId,
              intentos: Number(prevAct?.intentos ?? 0) + 1,
              mejor_puntaje: Math.max(Number(prevAct?.mejor_puntaje ?? 0), op.correcta ? 100 : 0),
              completado: Boolean(prevAct?.completado) || op.correcta,
              completado_en: prevAct?.completado_en ?? (op.correcta ? nowIso : null),
              actualizado_en: nowIso,
            },
            { onConflict: "usuario_id,actividad_id" },
          );
          if (op.correcta) {
            const nuevos = await reconciliarLogrosDb(db, usuarioId);
            for (const l of nuevos) logrosMap.set(l.id, l);
          }
          procesados_ids.push(ev.evento_id_cliente);
        } else {
          const r = await procesarEventoProgresoDb(db, usuarioId, {
            ...ev,
            ocurrido_en_cliente: ev.creado_en_cliente,
          });
          if (r.duplicado) {
            omitidos_ids.push(ev.evento_id_cliente);
          } else {
            procesados_ids.push(ev.evento_id_cliente);
            for (const l of r.logros_ganados ?? []) logrosMap.set(l.id, l);
          }
        }
      } catch (err) {
        errores.push({
          evento_id_cliente: ev.evento_id_cliente,
          error: err instanceof Error ? err.message : "Error al procesar evento",
        });
      }
    }

    return responderExito(
      {
        procesados: procesados_ids.length,
        omitidos: omitidos_ids.length,
        procesados_ids,
        omitidos_ids,
        errores,
        logros_desbloqueados: Array.from(logrosMap.values()),
      },
      procesados_ids.length > 0 ? 201 : 200,
    );
  });

  // ── CLUBES (USUARIOS + INVITADOS) ──────────────────────────
  app.get("/clubes/mios", authMiddleware, async (c) => {
    const db = getDb(c);
    const usuarioId = c.get("user").id;
    const { data: membresias } = await db
      .from("miembro_club")
      .select("rol_miembro, unido_en, club:club_id(*)")
      .eq("usuario_id", usuarioId)
      .order("unido_en", { ascending: false });

    const activos = (membresias ?? []).filter(
      (m) => (m.club as { activo?: boolean } | null)?.activo === true,
    );
    const clubIds = activos.map((m) => (m.club as { id: string }).id);
    const { data: allMiembros } = clubIds.length
      ? await db.from("miembro_club").select("club_id").in("club_id", clubIds)
      : { data: [] };

    const conteos = new Map<string, number>();
    for (const row of allMiembros ?? []) {
      conteos.set(row.club_id, (conteos.get(row.club_id) ?? 0) + 1);
    }

    return responderExito(
      activos.map((m) => {
        const club = m.club as Database["public"]["Tables"]["club"]["Row"];
        return {
          ...club,
          member_count: conteos.get(club.id) ?? 0,
          rol_miembro: m.rol_miembro,
          unido_en: m.unido_en,
        };
      }),
    );
  });

  app.get("/clubes", authMiddleware, async (c) => {
    const db = getDb(c);
    const q = c.req.query("q")?.trim();
    let query = db.from("club").select("*").eq("activo", true).order("creado_en", { ascending: false });
    if (q) query = query.ilike("nombre", `%${q}%`);
    const { data: clubes } = await query;
    const ids = (clubes ?? []).map((cl) => cl.id);
    const { data: allMiembros } = ids.length
      ? await db.from("miembro_club").select("club_id").in("club_id", ids)
      : { data: [] };
    const conteos = new Map<string, number>();
    for (const row of allMiembros ?? []) {
      conteos.set(row.club_id, (conteos.get(row.club_id) ?? 0) + 1);
    }
    return responderExito(
      (clubes ?? []).map((cl) => ({
        id: cl.id,
        nombre: cl.nombre,
        descripcion: cl.descripcion,
        creado_por: cl.creado_por,
        activo: cl.activo,
        creado_en: cl.creado_en,
        member_count: conteos.get(cl.id) ?? 0,
      })),
    );
  });

  app.post("/clubes", authMiddleware, zValidator("json", createClubSchema), async (c) => {
    const db = getDb(c);
    const user = c.get("user");
    if (user.provider === "invitado") {
      return responderError("Vincula tu cuenta antes de crear un club", "CUENTA_REQUERIDA", 403);
    }
    const body = c.req.valid("json");
    const codigo_invitacion = await generarCodigoInvitacionUnico(db);
    const { data: club, error } = await db
      .from("club")
      .insert({
        nombre: body.nombre,
        descripcion: body.descripcion ?? null,
        codigo_invitacion,
        creado_por: user.id,
      })
      .select("*")
      .single();
    if (error || !club) return responderError("No se pudo crear el club", "DB_ERROR", 500);

    await db.from("miembro_club").insert({
      club_id: club.id,
      usuario_id: user.id,
      rol_miembro: "propietario",
    });
    return responderExito(club, 201);
  });

  app.post("/clubes/unirse", authMiddleware, zValidator("json", joinClubSchema), async (c) => {
    const db = getDb(c);
    const usuarioId = c.get("user").id;
    const codigo = c.req.valid("json").codigo_acceso.trim().toUpperCase();
    const { data: club } = await db
      .from("club")
      .select("*")
      .eq("codigo_invitacion", codigo)
      .eq("activo", true)
      .maybeSingle();
    if (!club) return responderError("Código de invitación no válido", "NOT_FOUND", 404);

    const { data: existing } = await db
      .from("miembro_club")
      .select("usuario_id")
      .eq("club_id", club.id)
      .eq("usuario_id", usuarioId)
      .maybeSingle();
    if (!existing) {
      await db.from("miembro_club").insert({
        club_id: club.id,
        usuario_id: usuarioId,
        rol_miembro: "miembro",
      });
    }
    return responderExito({ unido: !existing, ya_era_miembro: Boolean(existing), club });
  });

  app.post("/clubes/:clubId/unirse", authMiddleware, zValidator("json", joinClubSchema), async (c) => {
    const db = getDb(c);
    const usuarioId = c.get("user").id;
    const clubId = c.req.param("clubId");
    const codigo = c.req.valid("json").codigo_acceso.trim().toUpperCase();
    const { data: club } = await db.from("club").select("*").eq("id", clubId).maybeSingle();
    if (!club) return responderError("Club no encontrado", "NOT_FOUND", 404);
    if (!club.activo) return responderError("Club inactivo", "FORBIDDEN", 403);

    if (codigo !== club.codigo_invitacion.toUpperCase()) {
      return responderError("Código de invitación incorrecto", "CODIGO_INCORRECTO", 403);
    }
    const { data: existing } = await db
      .from("miembro_club")
      .select("usuario_id")
      .eq("club_id", clubId)
      .eq("usuario_id", usuarioId)
      .maybeSingle();
    if (!existing) {
      await db.from("miembro_club").insert({
        club_id: clubId,
        usuario_id: usuarioId,
        rol_miembro: "miembro",
      });
    }
    return responderExito({ unido: !existing, ya_era_miembro: Boolean(existing), club });
  });

  app.post("/clubes/:clubId/salir", authMiddleware, async (c) => {
    const db = getDb(c);
    const usuarioId = c.get("user").id;
    const clubId = c.req.param("clubId");
    const [{ data: mem }, { count: totalMiembros }] = await Promise.all([
      db
        .from("miembro_club")
        .select("rol_miembro")
        .eq("club_id", clubId)
        .eq("usuario_id", usuarioId)
        .maybeSingle(),
      db
        .from("miembro_club")
        .select("*", { count: "exact", head: true })
        .eq("club_id", clubId),
    ]);
    if (!mem) return responderError("No eres miembro de este club", "NOT_FOUND", 404);
    if (["propietario", "lider"].includes(mem.rol_miembro) && (totalMiembros ?? 0) > 1) {
      return responderError("Transfiere el liderazgo antes de salir", "TRANSFERIR_LIDERAZGO", 400);
    }
    await db.from("miembro_club").delete().eq("club_id", clubId).eq("usuario_id", usuarioId);
    const { count: restantes } = await db
      .from("miembro_club")
      .select("*", { count: "exact", head: true })
      .eq("club_id", clubId);
    if ((restantes ?? 0) === 0) {
      await db.from("club").update({ activo: false }).eq("id", clubId);
    }
    return responderExito({ left: true });
  });

  app.get("/clubes/:clubId", authMiddleware, async (c) => {
    const db = getDb(c);
    const clubId = c.req.param("clubId");
    const usuarioId = c.get("user").id;
    const [{ data: mem }, { data: club }] = await Promise.all([
      db
        .from("miembro_club")
        .select("rol_miembro, unido_en")
        .eq("club_id", clubId)
        .eq("usuario_id", usuarioId)
        .maybeSingle(),
      db.from("club").select("*").eq("id", clubId).maybeSingle(),
    ]);
    if (!mem) return responderError("No perteneces a este club", "FORBIDDEN", 403);
    if (!club) return responderError("Club no encontrado", "NOT_FOUND", 404);
    if (!club.activo) return responderError("Club inactivo", "FORBIDDEN", 403);

    const [{ data: creador }, members] = await Promise.all([
      db.from("usuario_app").select("id, nombre_visible").eq("id", club.creado_por).maybeSingle(),
      listarMiembrosClubConXp(db, clubId, usuarioId),
    ]);

    return responderExito({
      ...club,
      created_by: creador ?? null,
      membership: { rol_miembro: mem.rol_miembro, unido_en: mem.unido_en },
      members,
    });
  });

  app.patch("/clubes/:clubId", authMiddleware, zValidator("json", updateClubSchema), async (c) => {
    const db = getDb(c);
    const clubId = c.req.param("clubId");
    const usuarioId = c.get("user").id;
    const [{ data: mem }, { data: clubActual }] = await Promise.all([
      db
        .from("miembro_club")
        .select("rol_miembro")
        .eq("club_id", clubId)
        .eq("usuario_id", usuarioId)
        .maybeSingle(),
      db.from("club").select("id, activo").eq("id", clubId).maybeSingle(),
    ]);
    if (!clubActual) return responderError("Club no encontrado", "NOT_FOUND", 404);
    if (!clubActual.activo) return responderError("Club inactivo", "FORBIDDEN", 403);
    if (!mem || !["propietario", "lider"].includes(mem.rol_miembro)) {
      return responderError("Solo el líder o propietario puede editar este club", "FORBIDDEN", 403);
    }
    const { data: club, error } = await db
      .from("club")
      .update(c.req.valid("json"))
      .eq("id", clubId)
      .select("*")
      .single();
    if (error || !club) return responderError("Club no encontrado", "NOT_FOUND", 404);
    return responderExito(club);
  });

  app.post("/clubes/:clubId/regenerar-codigo", authMiddleware, async (c) => {
    const db = getDb(c);
    const clubId = c.req.param("clubId");
    const usuarioId = c.get("user").id;
    const [{ data: mem }, { data: clubActual }] = await Promise.all([
      db
        .from("miembro_club")
        .select("rol_miembro")
        .eq("club_id", clubId)
        .eq("usuario_id", usuarioId)
        .maybeSingle(),
      db.from("club").select("id, activo").eq("id", clubId).maybeSingle(),
    ]);
    if (!clubActual) return responderError("Club no encontrado", "NOT_FOUND", 404);
    if (!clubActual.activo) return responderError("Club inactivo", "FORBIDDEN", 403);
    if (!mem || !["propietario", "lider"].includes(mem.rol_miembro)) {
      return responderError("Solo el líder puede regenerar el código", "FORBIDDEN", 403);
    }
    const codigo = await generarCodigoInvitacionUnico(db);
    const { data: club } = await db
      .from("club")
      .update({ codigo_invitacion: codigo })
      .eq("id", clubId)
      .select("*")
      .single();
    return responderExito(club);
  });

  app.delete("/clubes/:clubId", authMiddleware, async (c) => {
    const db = getDb(c);
    const clubId = c.req.param("clubId");
    const usuarioId = c.get("user").id;
    const [{ data: mem }, { data: clubActual }, { count: totalMiembros }] = await Promise.all([
      db
        .from("miembro_club")
        .select("rol_miembro")
        .eq("club_id", clubId)
        .eq("usuario_id", usuarioId)
        .maybeSingle(),
      db.from("club").select("id, activo").eq("id", clubId).maybeSingle(),
      db
        .from("miembro_club")
        .select("*", { count: "exact", head: true })
        .eq("club_id", clubId),
    ]);
    if (!clubActual) return responderError("Club no encontrado", "NOT_FOUND", 404);
    if (!clubActual.activo) return responderError("Club inactivo", "FORBIDDEN", 403);
    if (!mem || !["propietario", "lider"].includes(mem.rol_miembro)) {
      return responderError("Solo el líder puede archivar el club", "FORBIDDEN", 403);
    }
    if ((totalMiembros ?? 0) > 1) {
      return responderError("Retira a los miembros o transfiere el liderazgo antes de archivar", "CLUB_CON_MIEMBROS", 400);
    }
    await db.from("club").update({ activo: false }).eq("id", clubId);
    return responderExito({ archived: true });
  });

  app.delete("/clubes/:clubId/miembros/:miembroToken", authMiddleware, async (c) => {
    const db = getDb(c);
    const clubId = c.req.param("clubId");
    const usuarioId = c.get("user").id;
    const token = c.req.param("miembroToken");
    const [{ data: clubActual }, { data: actor }, { data: target }] = await Promise.all([
      db.from("club").select("id, activo").eq("id", clubId).maybeSingle(),
      db.from("miembro_club").select("rol_miembro").eq("club_id", clubId).eq("usuario_id", usuarioId).maybeSingle(),
      asAnyDb(db).from("miembro_club").select("usuario_id, rol_miembro").eq("club_id", clubId).eq("token_publico", token).maybeSingle(),
    ]);
    if (!clubActual) return responderError("Club no encontrado", "NOT_FOUND", 404);
    if (!clubActual.activo) return responderError("Club inactivo", "FORBIDDEN", 403);
    if (!actor || !["propietario", "lider"].includes(actor.rol_miembro)) {
      return responderError("Solo el líder puede administrar miembros", "FORBIDDEN", 403);
    }
    if (!target) return responderError("Miembro no encontrado", "NOT_FOUND", 404);
    if (target.usuario_id === usuarioId) {
      return responderError("Usa la opción Salir del club", "INVALID_OPERATION", 400);
    }
    if (["propietario", "lider"].includes(target.rol_miembro)) {
      return responderError("No puedes retirar al líder del club", "INVALID_OPERATION", 400);
    }
    await db.from("miembro_club").delete().eq("club_id", clubId).eq("usuario_id", target.usuario_id);
    return responderExito({ removed: true });
  });

  app.post("/clubes/:clubId/transferir-liderazgo", authMiddleware, zValidator("json", transferLeadershipPublicSchema), async (c) => {
    const db = getDb(c);
    const clubId = c.req.param("clubId");
    const usuarioId = c.get("user").id;
    const token = c.req.valid("json").miembro_token;
    const [{ data: clubActual }, { data: actor }, { data: target }] = await Promise.all([
      db.from("club").select("id, activo").eq("id", clubId).maybeSingle(),
      db.from("miembro_club").select("rol_miembro").eq("club_id", clubId).eq("usuario_id", usuarioId).maybeSingle(),
      asAnyDb(db).from("miembro_club").select("usuario_id").eq("club_id", clubId).eq("token_publico", token).maybeSingle(),
    ]);
    if (!clubActual) return responderError("Club no encontrado", "NOT_FOUND", 404);
    if (!clubActual.activo) return responderError("Club inactivo", "FORBIDDEN", 403);
    if (!actor || !["propietario", "lider"].includes(actor.rol_miembro)) {
      return responderError("Solo el líder puede transferir la responsabilidad", "FORBIDDEN", 403);
    }
    if (!target) return responderError("Miembro no encontrado", "NOT_FOUND", 404);
    if (target.usuario_id === usuarioId) {
      return responderError("Ya eres el líder del club", "INVALID_OPERATION", 400);
    }
    await db.from("miembro_club").update({ rol_miembro: actor.rol_miembro }).eq("club_id", clubId).eq("usuario_id", target.usuario_id);
    await db.from("miembro_club").update({ rol_miembro: "miembro" }).eq("club_id", clubId).eq("usuario_id", usuarioId);
    return responderExito({ transferred: true, usuario_id: target.usuario_id });
  });

  app.get("/clubes/:clubId/ranking", authMiddleware, async (c) => {
    const db = getDb(c);
    const clubId = c.req.param("clubId");
    const usuarioId = c.get("user").id;
    const [{ data: mem }, { data: club }] = await Promise.all([
      db.from("miembro_club").select("rol_miembro").eq("club_id", clubId).eq("usuario_id", usuarioId).maybeSingle(),
      db.from("club").select("activo").eq("id", clubId).maybeSingle(),
    ]);
    if (!mem) return responderError("No perteneces a este club", "FORBIDDEN", 403);
    if (!club?.activo) return responderError("Club inactivo", "FORBIDDEN", 403);

    const members = await listarMiembrosClubConXp(db, clubId, usuarioId);
    return responderExito(
      members.map((m, idx) => ({
        ...m,
        numero_ranking: idx + 1,
      })),
    );
  });

  app.get("/clubes/:clubId/retos", authMiddleware, async (c) => {
    const db = getDb(c);
    const clubId = c.req.param("clubId");
    const usuarioId = c.get("user").id;
    const [{ data: mem }, { data: club }] = await Promise.all([
      db.from("miembro_club").select("rol_miembro").eq("club_id", clubId).eq("usuario_id", usuarioId).maybeSingle(),
      db.from("club").select("activo").eq("id", clubId).maybeSingle(),
    ]);
    if (!mem) return responderError("No perteneces a este club", "FORBIDDEN", 403);
    if (!club?.activo) return responderError("Club inactivo", "FORBIDDEN", 403);

    const { data: retos } = await db
      .from("reto_club")
      .select("*")
      .eq("club_id", clubId)
      .order("fecha_inicio", { ascending: false });

    const retoIds = (retos ?? []).map((r) => r.id);
    const { data: reclamos } = retoIds.length
      ? await db
          .from("recompensa_reto_club_usuario")
          .select("reto_id")
          .eq("usuario_id", usuarioId)
          .in("reto_id", retoIds)
      : { data: [] };
    const reclamadosSet = new Set((reclamos ?? []).map((r) => r.reto_id));

    const enriquecidos = await Promise.all(
      (retos ?? []).map(async (reto) => {
        const prog = await calcularProgresoRetoDb(db, clubId, usuarioId, reto);
        const pct = Math.min(100, Math.round((prog.total / Math.max(1, reto.valor_objetivo)) * 100));
        return {
          ...reto,
          progreso_actual: prog.total,
          mi_aporte: prog.miAporte,
          porcentaje: pct,
          completado: prog.total >= reto.valor_objetivo,
          recompensa_reclamada: reclamadosSet.has(reto.id),
        };
      }),
    );
    return responderExito(enriquecidos);
  });

  app.post("/clubes/:clubId/retos", authMiddleware, zValidator("json", createChallengeSchema), async (c) => {
    const db = getDb(c);
    const clubId = c.req.param("clubId");
    const usuarioId = c.get("user").id;
    const [{ data: clubActual }, { data: mem }] = await Promise.all([
      db.from("club").select("id, activo").eq("id", clubId).maybeSingle(),
      db
        .from("miembro_club")
        .select("rol_miembro")
        .eq("club_id", clubId)
        .eq("usuario_id", usuarioId)
        .maybeSingle(),
    ]);
    if (!clubActual || !clubActual.activo) {
      return responderError("Club inactivo", "FORBIDDEN", 403);
    }
    if (!mem || !["propietario", "lider"].includes(mem.rol_miembro)) {
      return responderError("Solo el líder puede crear retos del club", "FORBIDDEN", 403);
    }
    const body = c.req.valid("json");
    const { data: reto, error } = await db
      .from("reto_club")
      .insert({
        club_id: clubId,
        nombre: body.nombre,
        descripcion: body.descripcion ?? null,
        codigo_metrica: body.codigo_metrica,
        valor_objetivo: body.valor_objetivo,
        xp_reto: body.xp_reto,
        fecha_inicio: new Date(body.fecha_inicio).toISOString(),
        fecha_fin: endOfDayIso(body.fecha_fin),
        creado_por: usuarioId,
      })
      .select("*")
      .single();
    if (error || !reto) return responderError("No se pudo crear el reto", "DB_ERROR", 500);
    return responderExito(
      {
        ...reto,
        progreso_actual: 0,
        mi_aporte: 0,
        porcentaje: 0,
        completado: false,
        recompensa_reclamada: false,
      },
      201,
    );
  });

  app.post("/clubes/:clubId/retos/:retoId/reclamar", authMiddleware, async (c) => {
    const db = getDb(c);
    const clubId = c.req.param("clubId");
    const retoId = c.req.param("retoId");
    const usuarioId = c.get("user").id;

    const [{ data: clubActual }, { data: mem }, { data: reto }] = await Promise.all([
      db.from("club").select("id, activo").eq("id", clubId).maybeSingle(),
      db.from("miembro_club").select("rol_miembro").eq("club_id", clubId).eq("usuario_id", usuarioId).maybeSingle(),
      db.from("reto_club").select("*").eq("id", retoId).eq("club_id", clubId).maybeSingle(),
    ]);
    if (!clubActual || !clubActual.activo) return responderError("Club inactivo", "FORBIDDEN", 403);
    if (!mem) return responderError("No perteneces a este club", "FORBIDDEN", 403);
    if (!reto) return responderError("Reto no encontrado", "NOT_FOUND", 404);

    const prog = await calcularProgresoRetoDb(db, clubId, usuarioId, reto);
    if (prog.total < reto.valor_objetivo) {
      return responderError("El reto todavía no alcanza su meta", "CONFLICT", 409);
    }

    const { data: yaReclamado } = await db
      .from("recompensa_reto_club_usuario")
      .select("reto_id")
      .eq("reto_id", retoId)
      .eq("usuario_id", usuarioId)
      .maybeSingle();

    if (yaReclamado) {
      return responderExito({ reclamado: true, ya_reclamada: true, xp_otorgada: 0 });
    }

    const xp = Math.max(0, Number(reto.xp_reto ?? 0));
    const { error: reclError } = await db.from("recompensa_reto_club_usuario").insert({
      reto_id: retoId,
      usuario_id: usuarioId,
      xp_otorgada: xp,
    });
    if (reclError) {
      return responderExito({ reclamado: true, ya_reclamada: true, xp_otorgada: 0 });
    }
    if (xp > 0) {
      await db.from("evento_progreso").insert({
        usuario_id: usuarioId,
        id_evento_cliente: crypto.randomUUID(),
        tipo_evento: "recompensa_reclamada",
        datos: {
          reto_club_id: retoId,
          club_id: clubId,
          reto_titulo: reto.nombre,
        },
        xp_otorgada: xp,
        ocurrido_en_cliente: new Date().toISOString(),
      });
    }
    return responderExito({ reclamado: true, ya_reclamado: false, xp_otorgada: xp });
  });

  app.post("/clubes/:clubId/reportes", authMiddleware, zValidator("json", crearReporteClubSchema), async (c) => {
    const db = getDb(c);
    const clubId = c.req.param("clubId");
    const usuarioId = c.get("user").id;
    const body = c.req.valid("json");
    const { data: mem } = await db
      .from("miembro_club")
      .select("rol_miembro")
      .eq("club_id", clubId)
      .eq("usuario_id", usuarioId)
      .maybeSingle();
    if (!mem) return responderError("No perteneces a este club", "FORBIDDEN", 403);

    let reportadoUsuarioId = usuarioId;
    if (body.miembro_token) {
      const { data: target } = (await asAnyDb(db)
        .from("miembro_club")
        .select("usuario_id")
        .eq("club_id", clubId)
        .eq("token_publico", body.miembro_token)
        .maybeSingle()) as { data: { usuario_id: string } | null };
      if (!target) return responderError("Miembro reportado no encontrado", "NOT_FOUND", 404);
      reportadoUsuarioId = target.usuario_id;
    }

    const { data: reporte, error } = (await asAnyDb(db)
      .from("reporte_club")
      .insert({
        club_id: clubId,
        reportado_por: usuarioId,
        reportado_usuario_id: reportadoUsuarioId,
        categoria: body.categoria,
        detalle: body.detalle ?? null,
      })
      .select("id")
      .single()) as { data: { id: string } | null; error: unknown };
    if (error || !reporte) return responderError("No se pudo crear el reporte", "DB_ERROR", 500);
    return responderExito({ id: reporte.id }, 201);
  });

  // ── ADMIN LOGROS / CLUBES / REPORTES CLUBES ────────────────
  app.get(
    "/administracion/logros",
    authMiddleware,
    requireRole("administrador"),
    zValidator("query", adminLogrosListSchema),
    async (c) => {
      const db = getDb(c);
      const q = c.req.valid("query");
      let query = db.from("logro").select("*", { count: "exact" });
      if (q.estado === "activo") query = query.eq("activo", true);
      if (q.estado === "archivado") query = query.eq("activo", false);
      if (q.criterio) query = query.eq("codigo_criterio", q.criterio);
      if (q.q) query = query.or(`nombre.ilike.%${q.q}%,codigo.ilike.%${q.q}%,descripcion.ilike.%${q.q}%`);

      const { data: logros, count } = await query
        .order("creado_en", { ascending: false })
        .range(q.offset, q.offset + q.limit - 1);

      const logroIds = (logros ?? []).map((l) => l.id);
      const { data: otorgadosRows } = logroIds.length
        ? await db.from("logro_usuario").select("logro_id").in("logro_id", logroIds)
        : { data: [] };
      const conteoMap = new Map<string, number>();
      for (const r of otorgadosRows ?? []) {
        conteoMap.set(r.logro_id, (conteoMap.get(r.logro_id) ?? 0) + 1);
      }

      const logrosSaneados = await rehidratarUrlIconoLogros(db, logros ?? []);

      return responderExito({
        logros: logrosSaneados.map((l) => ({ ...l, otorgados: conteoMap.get(l.id) ?? 0 })),
        meta: { total: count ?? 0, limit: q.limit, offset: q.offset },
      });
    },
  );

  app.get("/administracion/logros/catalogo", authMiddleware, requireRole("administrador"), async (c) => {
    const { data } = await getDb(c)
      .from("logro")
      .select("id, codigo, nombre")
      .eq("activo", true)
      .order("nombre", { ascending: true });
    return responderExito(data ?? []);
  });

  app.get("/administracion/logros/:logroId", authMiddleware, requireRole("administrador"), async (c) => {
    const db = getDb(c);
    const id = c.req.param("logroId");
    const [{ data: logro }, { count }] = await Promise.all([
      db.from("logro").select("*").eq("id", id).maybeSingle(),
      db.from("logro_usuario").select("logro_id", { count: "exact", head: true }).eq("logro_id", id),
    ]);
    if (!logro) return responderError("Logro no encontrado", "NOT_FOUND", 404);
    const [saneado] = await rehidratarUrlIconoLogros(db, [logro]);
    return responderExito({ ...saneado!, otorgados: count ?? 0 });
  });

  app.post(
    "/administracion/logros",
    authMiddleware,
    requireRole("administrador"),
    zValidator("json", crearLogroAdminSchema),
    async (c) => {
      const db = getDb(c);
      const body = c.req.valid("json");
      const { data: creado, error } = await db
        .from("logro")
        .insert({
          codigo: body.codigo.toLowerCase(),
          nombre: body.nombre,
          descripcion: body.descripcion ?? null,
          url_icono: body.url_icono ?? null,
          bono_xp: body.bono_xp ?? 0,
          codigo_criterio: body.codigo_criterio,
          valor_criterio: body.valor_criterio,
          activo: true,
        })
        .select("*")
        .single();
      if (error || !creado) {
        if (error?.code === "23505") {
          return responderError("Ya existe un logro con ese código", "CONFLICT", 409);
        }
        return responderError(error?.message || "No se pudo crear el logro", "DB_ERROR", 500);
      }
      return responderExito({ ...creado, otorgados: 0 }, 201);
    },
  );

  app.patch(
    "/administracion/logros/:logroId",
    authMiddleware,
    requireRole("administrador"),
    zValidator("json", actualizarLogroAdminSchema),
    async (c) => {
      const db = getDb(c);
      const id = c.req.param("logroId");
      const { data: actualizado, error } = await db
        .from("logro")
        .update(c.req.valid("json"))
        .eq("id", id)
        .select("*")
        .single();
      if (error || !actualizado) return responderError("Logro no encontrado", "NOT_FOUND", 404);
      const { count } = await db.from("logro_usuario").select("logro_id", { count: "exact", head: true }).eq("logro_id", id);
      return responderExito({ ...actualizado, otorgados: count ?? 0 });
    },
  );

  app.post("/administracion/logros/:logroId/archivar", authMiddleware, requireRole("administrador"), async (c) => {
    const { data } = await getDb(c)
      .from("logro")
      .update({ activo: false })
      .eq("id", c.req.param("logroId"))
      .select("id")
      .maybeSingle();
    if (!data) return responderError("Logro no encontrado", "NOT_FOUND", 404);
    return responderExito({ archived: true });
  });

  app.post("/administracion/logros/:logroId/reactivar", authMiddleware, requireRole("administrador"), async (c) => {
    const { data } = await getDb(c)
      .from("logro")
      .update({ activo: true })
      .eq("id", c.req.param("logroId"))
      .select("id")
      .maybeSingle();
    if (!data) return responderError("Logro no encontrado", "NOT_FOUND", 404);
    return responderExito({ reactivated: true });
  });

  app.get(
    "/administracion/clubes",
    authMiddleware,
    requireRole("administrador"),
    zValidator("query", adminClubListSchema),
    async (c) => {
      const db = getDb(c);
      const q = c.req.valid("query");
      let query = db.from("club").select("*", { count: "exact" });
      if (q.estado === "activo") query = query.eq("activo", true);
      if (q.estado === "archivado") query = query.eq("activo", false);
      if (q.q) query = query.ilike("nombre", `%${q.q}%`);

      const { data: clubes, count } = await query
        .order(q.orden === "nombre" ? "nombre" : "creado_en", { ascending: q.orden === "nombre" })
        .range(q.offset, q.offset + q.limit - 1);

      const ids = (clubes ?? []).map((cl) => cl.id);
      const [{ data: miembros }, { data: retos }] = await Promise.all([
        ids.length ? db.from("miembro_club").select("club_id, usuario_id, rol_miembro").in("club_id", ids) : { data: [] },
        ids.length
          ? db.from("reto_club").select("club_id, fecha_fin").in("club_id", ids).gte("fecha_fin", new Date().toISOString())
          : { data: [] },
      ]);

      const liderIds = Array.from(
        new Set((miembros ?? []).filter((m) => m.rol_miembro === "propietario" || m.rol_miembro === "lider").map((m) => m.usuario_id)),
      );
      const { data: perfiles } = liderIds.length
        ? await db.from("perfil").select("usuario_id, apodo").in("usuario_id", liderIds)
        : { data: [] };
      const apodoMap = new Map((perfiles ?? []).map((p) => [p.usuario_id, p.apodo]));

      const listado = (clubes ?? []).map((cl) => {
        const memsClub = (miembros ?? []).filter((m) => m.club_id === cl.id);
        const lider =
          memsClub.find((m) => m.rol_miembro === "propietario") ??
          memsClub.find((m) => m.rol_miembro === "lider");
        return {
          id: cl.id,
          nombre: cl.nombre,
          descripcion: cl.descripcion,
          activo: cl.activo,
          creado_en: cl.creado_en,
          miembros: memsClub.length,
          retos_abiertos: (retos ?? []).filter((r) => r.club_id === cl.id).length,
          lider: lider
            ? { usuario_id: lider.usuario_id, apodo: apodoMap.get(lider.usuario_id) ?? "Semillero" }
            : null,
        };
      });

      return responderExito({
        clubes: listado,
        meta: { total: count ?? 0, limit: q.limit, offset: q.offset },
      });
    },
  );

  app.post(
    "/administracion/clubes",
    authMiddleware,
    requireRole("administrador"),
    zValidator("json", crearClubAdminSchema),
    async (c) => {
      const db = getDb(c);
      const body = c.req.valid("json");
      const actorId = c.get("user").id;
      const codigo = await generarCodigoInvitacionUnico(db);
      const { data: club, error } = await db
        .from("club")
        .insert({
          nombre: body.nombre,
          descripcion: body.descripcion ?? null,
          codigo_invitacion: codigo,
          creado_por: body.lider_usuario_id ?? actorId,
        })
        .select("*")
        .single();
      if (error || !club) return responderError("No se pudo crear el club", "DB_ERROR", 500);
      await db.from("miembro_club").insert({
        club_id: club.id,
        usuario_id: body.lider_usuario_id ?? actorId,
        rol_miembro: "propietario",
      });
      return responderExito(club, 201);
    },
  );

  app.get("/administracion/clubes/:clubId", authMiddleware, requireRole("administrador"), async (c) => {
    const db = getDb(c);
    const clubId = c.req.param("clubId");
    const { data: club } = await db.from("club").select("*").eq("id", clubId).maybeSingle();
    if (!club) return responderError("Club no encontrado", "NOT_FOUND", 404);
    const [miembros, { data: retos }] = await Promise.all([
      listarMiembrosClubConXp(db, clubId),
      db.from("reto_club").select("*").eq("club_id", clubId).order("fecha_inicio", { ascending: false }),
    ]);
    return responderExito({ club, miembros, retos: retos ?? [] });
  });

  app.patch(
    "/administracion/clubes/:clubId",
    authMiddleware,
    requireRole("administrador"),
    zValidator("json", actualizarClubAdminSchema),
    async (c) => {
      const { data, error } = await getDb(c)
        .from("club")
        .update(c.req.valid("json"))
        .eq("id", c.req.param("clubId"))
        .select("*")
        .single();
      if (error || !data) return responderError("Club no encontrado", "NOT_FOUND", 404);
      return responderExito(data);
    },
  );

  app.post(
    "/administracion/clubes/:clubId/miembros",
    authMiddleware,
    requireRole("administrador"),
    zValidator("json", agregarMiembroAdminSchema),
    async (c) => {
      const db = getDb(c);
      const clubId = c.req.param("clubId");
      const body = c.req.valid("json");
      const { error } = await db.from("miembro_club").upsert(
        { club_id: clubId, usuario_id: body.usuario_id, rol_miembro: "miembro" },
        { onConflict: "club_id,usuario_id" },
      );
      if (error) return responderError(error.message, "DB_ERROR", 500);
      return responderExito({ agregado: true }, 201);
    },
  );

  app.post("/administracion/clubes/:clubId/archivar", authMiddleware, requireRole("administrador"), async (c) => {
    await getDb(c).from("club").update({ activo: false }).eq("id", c.req.param("clubId"));
    return responderExito({ archivado: true });
  });

  app.post("/administracion/clubes/:clubId/reactivar", authMiddleware, requireRole("administrador"), async (c) => {
    await getDb(c).from("club").update({ activo: true }).eq("id", c.req.param("clubId"));
    return responderExito({ reactivado: true });
  });

  app.post("/administracion/clubes/:clubId/regenerar-codigo", authMiddleware, requireRole("administrador"), async (c) => {
    const db = getDb(c);
    const codigo = await generarCodigoInvitacionUnico(db);
    const { data } = await db
      .from("club")
      .update({ codigo_invitacion: codigo })
      .eq("id", c.req.param("clubId"))
      .select("*")
      .single();
    return responderExito(data);
  });

  app.delete("/administracion/clubes/:clubId/miembros/:usuarioId", authMiddleware, requireRole("administrador"), async (c) => {
    await getDb(c)
      .from("miembro_club")
      .delete()
      .eq("club_id", c.req.param("clubId"))
      .eq("usuario_id", c.req.param("usuarioId"));
    return responderExito({ eliminado: true });
  });

  app.post(
    "/administracion/clubes/:clubId/transferir-liderazgo",
    authMiddleware,
    requireRole("administrador"),
    zValidator("json", transferLeadershipSchema),
    async (c) => {
      const db = getDb(c);
      const clubId = c.req.param("clubId");
      const nuevoLiderId = c.req.valid("json").usuario_id;
      await db.from("miembro_club").update({ rol_miembro: "miembro" }).eq("club_id", clubId).in("rol_miembro", ["propietario", "lider"]);
      await db.from("miembro_club").update({ rol_miembro: "propietario" }).eq("club_id", clubId).eq("usuario_id", nuevoLiderId);
      return responderExito({ transferido: true });
    },
  );

  app.post(
    "/administracion/clubes/:clubId/retos",
    authMiddleware,
    requireRole("administrador"),
    zValidator("json", createChallengeSchema),
    async (c) => {
      const db = getDb(c);
      const body = c.req.valid("json");
      const { data: reto, error } = await db
        .from("reto_club")
        .insert({
          club_id: c.req.param("clubId"),
          nombre: body.nombre,
          descripcion: body.descripcion ?? null,
          codigo_metrica: body.codigo_metrica,
          valor_objetivo: body.valor_objetivo,
          xp_reto: body.xp_reto,
          fecha_inicio: new Date(body.fecha_inicio).toISOString(),
          fecha_fin: endOfDayIso(body.fecha_fin),
          creado_por: c.get("user").id,
        })
        .select("*")
        .single();
      if (error || !reto) return responderError("No se pudo crear el reto", "DB_ERROR", 500);
      return responderExito(reto, 201);
    },
  );

  app.post("/administracion/clubes/:clubId/retos/:retoId/cerrar", authMiddleware, requireRole("administrador"), async (c) => {
    const { data } = await getDb(c)
      .from("reto_club")
      .update({ fecha_fin: new Date().toISOString() })
      .eq("club_id", c.req.param("clubId"))
      .eq("id", c.req.param("retoId"))
      .select("*")
      .single();
    return responderExito(data);
  });

  app.get("/administracion/reportes-clubes", authMiddleware, requireRole("administrador"), async (c) => {
    const db = getDb(c);
    const estado = c.req.query("estado");
    let q = asAnyDb(db).from("reporte_club").select("*").order("creado_en", { ascending: false });
    if (estado) q = q.eq("estado", estado);
    const { data } = await q;
    return responderExito(data ?? []);
  });

  app.patch(
    "/administracion/reportes-clubes/:reporteId",
    authMiddleware,
    requireRole("administrador"),
    zValidator("json", resolverReporteClubSchema),
    async (c) => {
      const db = getDb(c);
      const body = c.req.valid("json");
      const { data, error } = await asAnyDb(db)
        .from("reporte_club")
        .update({
          estado: body.estado,
          nota_resolucion: body.nota ?? null,
          resuelto_por: c.get("user").id,
          actualizado_en: new Date().toISOString(),
        })
        .eq("id", c.req.param("reporteId"))
        .select("*")
        .single();
      if (error || !data) return responderError("Reporte no encontrado", "NOT_FOUND", 404);
      return responderExito(data);
    },
  );

  return app;
}
