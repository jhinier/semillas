import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "../../db/database.types";
import { schema, type DbClient } from "../../db/client";
import { BadRequestError, NotFoundError, UnprocessableEntityError } from "../../shared/errors/http-error";
import { z } from "zod";
import { crearSlugCopia, crearTituloCopia, mapActivity, mapStep, mapTheme, normalizarConfiguracionJson } from "./admin.formatters";
import { actualizarAjustesSistemaSchema, createActivitySchema, createSendaSchema, createThemeSchema, reorderActivitiesSchema, resolveReviewSchema, submitReviewSchema, updateActivitySchema, updateGrupoEdadSchema, updateSendaSchema, updateThemeSchema, updateUserSchema, upsertStepContentSchema } from "./admin.schemas";
import { evaluarMatrizCrecer, MOMENTOS, type MomentoCrecer } from "./publicacion/matriz-crecer";
import { validarPublicacion } from "./publicacion/validar-publicacion";
import { validarTransicionEditorial, puedePublicar } from "./publicacion/editorial-policy";
import { CODIGOS_ACTIVIDAD_CANONICOS, validarConfiguracionActividad } from "../activities/activity-config.schemas";
import { rehidratarReferenciasMultimediaActividades } from "../../shared/utils/normalizar-configuracion";

export type AdminUser = {
  id: string;
  role: string;
  displayName: string;
};

type AdminDb = {
  supabase: SupabaseClient<Database>;
  drizzle?: DbClient;
};

type CreateThemeInput = z.infer<typeof createThemeSchema>;
type UpdateThemeInput = z.infer<typeof updateThemeSchema>;
type UpsertStepContentInput = z.infer<typeof upsertStepContentSchema>;
type CreateActivityInput = z.infer<typeof createActivitySchema>;
type UpdateActivityInput = z.infer<typeof updateActivitySchema>;
type UpdateUserInput = z.infer<typeof updateUserSchema>;
type CreateSendaInput = z.infer<typeof createSendaSchema>;
type UpdateSendaInput = z.infer<typeof updateSendaSchema>;
type ReorderActivitiesInput = z.infer<typeof reorderActivitiesSchema>;
type SubmitReviewInput = z.infer<typeof submitReviewSchema>;
type ResolveReviewInput = z.infer<typeof resolveReviewSchema>;
type UpdateAjustesSistemaInput = z.infer<typeof actualizarAjustesSistemaSchema>;
type UpdateGrupoEdadInput = z.infer<typeof updateGrupoEdadSchema>;

function convertirErrorSupabaseAdmin(error: unknown, respaldo = "No se pudo guardar en la base de datos"): Error {
  if (error instanceof Error) return error;
  if (error && typeof error === "object") {
    const pg = error as { code?: string; message?: string; details?: string };
    if (pg.code === "23505") {
      return new BadRequestError("Ya existe un registro con ese nombre o identificador único.", pg);
    }
    if (pg.code === "23503") {
      return new BadRequestError("Uno de los catálogos seleccionados (senda, versión bíblica o franja) no es válido.", pg);
    }
    const texto = [pg.message, pg.details].filter(Boolean).join(" — ");
    if (texto) return new BadRequestError(texto, pg);
  }
  return new Error(respaldo);
}

function construirSlugAlternativo(baseSlug: string, intento: number): string {
  const limpio = baseSlug.replace(/-\d+$/, "").slice(0, 128) || "tema";
  if (intento <= 5) return `${limpio}-${intento + 1}`;
  return `${limpio}-${Date.now().toString(36).slice(-5)}`;
}

function resumirErroresPublicacion(errores: Array<{ codigo: string; mensaje: string }>): string {
  if (!errores.length) return "Listo para publicar";

  const mensajes: string[] = [];
  const agregar = (texto: string) => {
    if (!mensajes.includes(texto)) mensajes.push(texto);
  };

  for (const error of errores) {
    const codigo = String(error.codigo || "");
    if (codigo === "TITULO_REQUERIDO" || codigo === "SENDA_REQUERIDA" || codigo === "VERSION_BIBLICA_REQUERIDA") {
      agregar("completa la información básica");
    } else if (codigo === "VERSICULO_REQUERIDO" || codigo === "REFERENCIA_BIBLICA_REQUERIDA") {
      agregar("agrega el versículo clave con su cita bíblica");
    } else if (codigo === "PORTADA_REQUERIDA" || codigo === "ALT_REQUERIDO") {
      agregar("elige una imagen de portada");
    } else if (codigo === "FRANJA_REQUERIDA") {
      agregar("selecciona al menos una franja de edad");
    } else if (codigo.startsWith("CRECER_")) {
      agregar("completa los 6 momentos CRECER en al menos una franja de edad");
    } else if (codigo === "ACTIVIDAD_REQUERIDA") {
      agregar("agrega al menos 1 actividad interactiva");
    } else if (
      codigo === "ACTIVIDAD_TITULO_REQUERIDO" ||
      codigo === "ACTIVIDAD_CONSIGNA_REQUERIDA" ||
      codigo === "RESPUESTA_CORRECTA_REQUERIDA" ||
      codigo === "MEDIA_INVALIDA" ||
      codigo === "CONFIGURACION_ACTIVIDAD_INVALIDA"
    ) {
      agregar("revisa una actividad con configuración o respuesta pendiente");
    } else if (codigo !== "NARRACION_SEMILLAS_REQUERIDA" && error.mensaje) {
      agregar(error.mensaje.toLowerCase());
    }
  }

  return mensajes.length ? `Pendiente: ${mensajes.join("; ")}` : "Listo para publicar";
}

function evaluarCompletitudDesdeDatos({
  tema,
  grupos,
  pasos,
  actividades,
  versiculo,
  portada,
  revisionAprobada,
}: {
  tema: any;
  grupos: any[];
  pasos: any[];
  actividades: any[];
  versiculo: any;
  portada: { id: string; texto_alternativo?: string | null } | null;
  revisionAprobada: boolean;
}) {
  const esperados = Math.max(grupos.length * 6, 1);
  const gruposEdadIds = grupos.map((grupo: any) => String(grupo.grupo_edad_id));
  const gruposEdadIdsSet = new Set(gruposEdadIds);
  const contenidosValidos = pasos
    .flatMap((paso: any) => paso.contenidos ?? [])
    .filter((contenido: any) => {
      if (gruposEdadIdsSet.size > 0 && !gruposEdadIdsSet.has(String(contenido.grupo_edad_id))) {
        return false;
      }
      return Boolean(contenido.titulo?.trim() && contenido.cuerpo?.trim());
    }).length;

  const celdas = pasos.flatMap((paso: any) => {
    const tipoPaso = Array.isArray(paso.tipo_paso) ? paso.tipo_paso[0] : paso.tipo_paso;
    const codigoMomento = tipoPaso?.codigo as MomentoCrecer | undefined;
    if (!codigoMomento) return [];
    return (paso.contenidos ?? [])
      .filter((contenido: any) => gruposEdadIdsSet.size === 0 || gruposEdadIdsSet.has(String(contenido.grupo_edad_id)))
      .map((contenido: any) => ({
        grupoEdadId: String(contenido.grupo_edad_id),
        codigoMomento,
        completa: Boolean(contenido.titulo?.trim() && contenido.cuerpo?.trim()),
        audioValida: Boolean(contenido.recurso_audio_id),
        orden: paso.orden,
      }));
  });

  const actividadesDeFranjas =
    gruposEdadIdsSet.size > 0
      ? actividades.filter((a: any) => !a.grupo_edad_id || gruposEdadIdsSet.has(String(a.grupo_edad_id)))
      : actividades;

  const franjasDetalle = grupos.map((grupo: any) => {
    const gid = String(grupo.grupo_edad_id);
    const infoGrupo = Array.isArray(grupo.grupo_edad) ? grupo.grupo_edad[0] : grupo.grupo_edad;
    const momentosCompletos = MOMENTOS.filter((momento) =>
      celdas.some((celda) => celda.grupoEdadId === gid && celda.codigoMomento === momento && celda.completa),
    ).length;
    const actividadesGrupo = actividades.filter((a: any) => String(a.grupo_edad_id) === gid).length;
    const crecerCompleto = momentosCompletos === MOMENTOS.length;
    return {
      grupo_edad_id: gid,
      codigo: String(infoGrupo?.codigo ?? ""),
      nombre: String(infoGrupo?.nombre ?? "Franja"),
      momentos_completos: momentosCompletos,
      momentos_total: MOMENTOS.length,
      actividades: actividadesGrupo,
      incluida: true,
      lista_para_publicar:
        crecerCompleto &&
        (actividadesGrupo > 0 || (grupos.length <= 1 && actividades.length > 0)),
    };
  });

  const franjasCompletas = franjasDetalle.filter((f) => f.momentos_completos === MOMENTOS.length).length;
  const algunaFranjaCrecerCompleta = franjasCompletas > 0;

  const publicacion = validarPublicacion({
    titulo: tema.titulo,
    sendaId: tema.senda_id,
    versionBiblicaId: tema.version_biblica_id,
    versiculo: versiculo
      ? { texto: versiculo.texto, libroId: String(versiculo.libro_id), capitulo: versiculo.capitulo, numero: versiculo.versiculo }
      : null,
    portada: portada
      ? { id: portada.id, alt: portada.texto_alternativo || tema.titulo }
      : tema.portada_recurso_id
        ? { id: tema.portada_recurso_id, alt: tema.titulo }
        : null,
    gruposEdadIds,
    celdasCrecer: celdas,
    actividades: actividadesDeFranjas.map((actividad: any) => {
      const codigoTipo = String((Array.isArray(actividad.tipo_actividad) ? actividad.tipo_actividad[0] : actividad.tipo_actividad)?.codigo ?? "");
      const opcionesLista = Array.isArray(actividad.opciones) ? actividad.opciones : [];
      const configNorm = normalizarConfiguracionJson(actividad.configuracion);
      const configDirectaValida = validarConfiguracionActividad(codigoTipo, configNorm).success;
      const esCuestionario = codigoTipo === "cuestionario" || codigoTipo === "quiz";
      const preguntasLegadasValidas =
        esCuestionario &&
        Array.isArray(configNorm.preguntas) &&
        configNorm.preguntas.length > 0 &&
        configNorm.preguntas.every(
          (p: any) =>
            p &&
            Array.isArray(p.opciones) &&
            p.opciones.length >= 2 &&
            typeof p.respuesta_correcta === "number",
        );
      const configOpcionesFallbackValida =
        esCuestionario &&
        opcionesLista.length >= 2 &&
        opcionesLista.filter((op: any) => op.correcta).length === 1;
      return {
        id: actividad.id,
        titulo: actividad.titulo,
        consigna: actividad.consigna,
        requiereOpciones: esCuestionario,
        configuracionValida:
          configDirectaValida || configOpcionesFallbackValida || preguntasLegadasValidas,
        opciones: opcionesLista,
      };
    }),
    revisionAprobada,
    narracionSemillasValida: true,
  });

  const crecimientoDetalle = algunaFranjaCrecerCompleta
    ? `${franjasCompletas} de ${Math.max(grupos.length, 1)} franja(s) listas (6/6 momentos)`
    : `Completa 6 momentos en al menos 1 franja (${contenidosValidos}/${esperados})`;

  const publicacionDetalle =
    tema.estado === "publicado"
      ? "Tema publicado y visible para los estudiantes"
      : resumirErroresPublicacion(publicacion.errores);

  const fichaValida = Boolean(
    String(tema.titulo ?? "").trim().length >= 3 &&
      tema.slug &&
      String(tema.objetivo ?? "").trim().length >= 10 &&
      String(tema.resumen ?? "").trim().length >= 10 &&
      tema.senda_id,
  );
  const versiculoValido = Boolean(
    versiculo &&
      String(versiculo.texto ?? "").trim().length >= 3 &&
      Number(versiculo.libro_id) > 0 &&
      Number(versiculo.capitulo) > 0 &&
      Number(versiculo.versiculo) > 0,
  );
  const erroresActividad = publicacion.errores.filter((err) =>
    [
      "ACTIVIDAD_REQUERIDA",
      "ACTIVIDAD_TITULO_REQUERIDO",
      "ACTIVIDAD_CONSIGNA_REQUERIDA",
      "RESPUESTA_CORRECTA_REQUERIDA",
      "MEDIA_INVALIDA",
      "CONFIGURACION_ACTIVIDAD_INVALIDA",
    ].includes(err.codigo),
  );
  const infoDetalle = !fichaValida
    ? "Completa título, senda, resumen y objetivo"
    : !versiculoValido
      ? "Falta completar el versículo clave"
      : undefined;
  const actividadesDetalle =
    actividadesDeFranjas.length === 0
      ? "Falta agregar al menos 1 actividad"
      : erroresActividad.length > 0
        ? erroresActividad[0]?.mensaje || "Revisa la configuración de una actividad"
        : `${actividadesDeFranjas.length} actividad(es)`;

  const criterios = [
    { codigo: "informacion", etiqueta: "Información general y versículo", completo: fichaValida && versiculoValido, ...(infoDetalle ? { detalle: infoDetalle } : {}) },
    { codigo: "portada", etiqueta: "Portada", completo: Boolean(tema.portada_recurso_id), ...(!tema.portada_recurso_id ? { detalle: "Falta elegir imagen de portada" } : {}) },
    { codigo: "publico", etiqueta: "Público objetivo", completo: grupos.length > 0, ...(grupos.length === 0 ? { detalle: "Elige al menos una franja de edad" } : {}) },
    { codigo: "crecer", etiqueta: "Recorrido CRECER", completo: algunaFranjaCrecerCompleta, detalle: crecimientoDetalle },
    { codigo: "actividades", etiqueta: "Actividades", completo: actividadesDeFranjas.length > 0 && erroresActividad.length === 0, detalle: actividadesDetalle },
    { codigo: "configuracion", etiqueta: "Configuración", completo: Boolean(tema.version_biblica_id && tema.minutos_estimados > 0 && tema.xp_recompensa >= 0), ...(!tema.version_biblica_id ? { detalle: "Selecciona la versión bíblica" } : {}) },
    { codigo: "publicacion", etiqueta: "Validación de publicación", completo: publicacion.valido, detalle: publicacionDetalle },
  ];

  const porcentaje = Math.round((criterios.filter((criterio) => criterio.completo).length / criterios.length) * 100);

  return {
    porcentaje,
    listo_para_revision: criterios.every((criterio) => criterio.completo),
    criterios,
    franjas_detalle: franjasDetalle,
    estadisticas: {
      grupos_edad: grupos.length,
      pasos_creados: pasos.length,
      contenidos_creados: contenidosValidos,
      contenidos_esperados: esperados,
      actividades: actividadesDeFranjas.length,
    },
    revisionAprobada,
    errores_publicacion: publicacion.errores,
  };
}

const CLAVES_AJUSTES_SISTEMA = {
  nombrePlataforma: "administracion.nombre_plataforma",
  correoSoporte: "administracion.correo_soporte",
  zonaHoraria: "administracion.zona_horaria",
  notasObligatoriasCambios: "administracion.notas_obligatorias_cambios",
  notasObligatoriasRechazo: "administracion.notas_obligatorias_rechazo"
} as const;

const VALORES_AJUSTES_SISTEMA = Object.values(CLAVES_AJUSTES_SISTEMA);

export function crearAdminRepository({ supabase, drizzle }: AdminDb) {
  function requerirDrizzle() {
    if (!drizzle) {
      throw new Error("Cliente Drizzle no disponible: configura HYPERDRIVE o SUPABASE_DATABASE_URL");
    }
    return drizzle;
  }

  async function registrarAuditoria(input: {
    actorId?: string | null;
    accion: string;
    tipoEntidad: string;
    entidadId?: string | null;
    antes?: unknown;
    despues?: unknown;
  }) {
    const { error } = await supabase.from("registro_auditoria").insert({
      actor_usuario_id: input.actorId ?? null,
      accion: input.accion,
      tipo_entidad: input.tipoEntidad,
      entidad_id: input.entidadId ?? null,
      datos_antes: (input.antes ?? null) as Json,
      datos_despues: (input.despues ?? null) as Json
    });
    if (error) throw error;
  }

  async function validarConfiguracionActividadPersistida(
    tipoActividadId: string,
    configuracion: unknown,
    opciones?: Array<{
      etiqueta: string;
      texto: string;
      correcta: boolean;
      orden: number;
      retroalimentacion?: string;
    }>,
  ) {
    const { data, error } = await supabase.from("tipo_actividad").select("codigo").eq("id", tipoActividadId).single();
    if (error || !data) throw new NotFoundError("Tipo de actividad no encontrado");
    if (!CODIGOS_ACTIVIDAD_CANONICOS.includes(data.codigo as typeof CODIGOS_ACTIVIDAD_CANONICOS[number])) {
      throw new BadRequestError("El tipo de actividad no usa un código canónico", { codigo: data.codigo });
    }
    const configObjeto = normalizarConfiguracionJson(configuracion);
    const opcionesOrdenadas = Array.isArray(opciones) && opciones.length > 0
      ? [...opciones]
          .sort((a, b) => Number(a.orden ?? 0) - Number(b.orden ?? 0))
          .map((op, idx) => ({
            etiqueta: (op.etiqueta || String.fromCharCode(65 + idx)).slice(0, 5),
            texto: String(op.texto ?? "").trim(),
            correcta: Boolean(op.correcta),
            orden: idx + 1,
            ...(op.retroalimentacion !== undefined ? { retroalimentacion: op.retroalimentacion } : {}),
          }))
      : opciones;

    const configSincronizada =
      data.codigo === "cuestionario" && Array.isArray(opcionesOrdenadas) && opcionesOrdenadas.length > 0
        ? {
            ...configObjeto,
            opciones: opcionesOrdenadas.map((op, idx) => ({
              id: `opcion-${idx + 1}`,
              texto: op.texto,
              correcta: op.correcta,
            })),
          }
        : configObjeto;

    const resultado = validarConfiguracionActividad(data.codigo, configSincronizada);
    if (!resultado.success) {
      throw new BadRequestError("La configuración de la actividad es inválida", resultado.error.flatten());
    }
    return { configuracion: resultado.data, opciones: opcionesOrdenadas };
  }

  async function calcularCompletitudTema(temaId: string, opciones: { requiereRevisionAprobada?: boolean } = {}) {
    const [temaResult, gruposResult, pasosResult, actividadesResult, versiculoResult] = await Promise.all([
      supabase.from("tema").select("id, titulo, slug, objetivo, resumen, estado, portada_recurso_id, version_biblica_id, senda_id, xp_recompensa, minutos_estimados").eq("id", temaId).single(),
      supabase.from("tema_grupo_edad").select("grupo_edad_id, grupo_edad:grupo_edad_id(codigo, nombre)").eq("tema_id", temaId),
      supabase.from("paso_tema").select("id, tipo_paso_id, orden, tipo_paso:tipo_paso_id(codigo), contenidos:contenido_paso_tema(id, grupo_edad_id, titulo, cuerpo, recurso_audio_id)").eq("tema_id", temaId),
      supabase.from("actividad").select("id, paso_id, grupo_edad_id, titulo, consigna, configuracion, tipo_actividad:tipo_actividad_id(codigo), opciones:opcion_actividad(correcta)").eq("tema_id", temaId),
      supabase.from("versiculo_clave").select("texto, libro_id, capitulo, versiculo").eq("tema_id", temaId).maybeSingle()
    ]);

    if (temaResult.error || !temaResult.data) throw new NotFoundError("Tema no encontrado");
    if (gruposResult.error) throw gruposResult.error;
    if (pasosResult.error) throw pasosResult.error;
    if (actividadesResult.error) throw actividadesResult.error;
    if (versiculoResult.error) throw versiculoResult.error;
    const portadaResult = await supabase.from("recurso_multimedia").select("id, texto_alternativo").eq("id", temaResult.data.portada_recurso_id ?? "00000000-0000-0000-0000-000000000000").maybeSingle();
    if (portadaResult.error) throw portadaResult.error;
    let revisionAprobada = true;
    if (opciones.requiereRevisionAprobada) {
      const revisionResult = await supabase
        .from("revision_contenido")
        .select("id")
        .eq("tema_id", temaId)
        .eq("estado", "aprobado")
        .limit(1)
        .maybeSingle();
      if (revisionResult.error) throw revisionResult.error;
      revisionAprobada = Boolean(revisionResult.data);
    }

    return evaluarCompletitudDesdeDatos({
      tema: temaResult.data,
      grupos: gruposResult.data ?? [],
      pasos: pasosResult.data ?? [],
      actividades: actividadesResult.data ?? [],
      versiculo: versiculoResult.data,
      portada: portadaResult.data,
      revisionAprobada,
    });
  }

  async function calcularCompletitudTemasEnLote(temasData: any[]) {
    if (temasData.length === 0) return new Map();
    const temaIds = temasData.map(t => String(t.id));

    const [gruposResult, pasosResult, actividadesResult, versiculoResult] = await Promise.all([
      supabase.from("tema_grupo_edad").select("tema_id, grupo_edad_id, grupo_edad:grupo_edad_id(codigo, nombre)").in("tema_id", temaIds),
      supabase.from("paso_tema").select("tema_id, id, tipo_paso_id, orden, tipo_paso:tipo_paso_id(codigo), contenidos:contenido_paso_tema(id, grupo_edad_id, titulo, cuerpo, recurso_audio_id)").in("tema_id", temaIds),
      supabase.from("actividad").select("tema_id, id, paso_id, grupo_edad_id, titulo, consigna, configuracion, tipo_actividad:tipo_actividad_id(codigo), opciones:opcion_actividad(correcta)").in("tema_id", temaIds),
      supabase.from("versiculo_clave").select("tema_id, texto, libro_id, capitulo, versiculo").in("tema_id", temaIds)
    ]);

    const gruposMap = new Map<string, any[]>();
    const pasosMap = new Map<string, any[]>();
    const actMap = new Map<string, any[]>();
    const verMap = new Map<string, any>();

    temaIds.forEach(id => {
      gruposMap.set(id, []);
      pasosMap.set(id, []);
      actMap.set(id, []);
    });

    (gruposResult.data ?? []).forEach((g: any) => gruposMap.get(g.tema_id)?.push(g));
    (pasosResult.data ?? []).forEach((p: any) => pasosMap.get(p.tema_id)?.push(p));
    (actividadesResult.data ?? []).forEach((a: any) => actMap.get(a.tema_id)?.push(a));
    (versiculoResult.data ?? []).forEach((v: any) => verMap.set(v.tema_id, v));

    const completitudMap = new Map<string, any>();

    temasData.forEach(tema => {
      const grupos = gruposMap.get(String(tema.id)) ?? [];
      const pasos = pasosMap.get(String(tema.id)) ?? [];
      const actividades = actMap.get(String(tema.id)) ?? [];
      const versiculoResultData = verMap.get(String(tema.id));
      const portadaResultData = tema.portada_recurso ? { id: tema.portada_recurso.id, texto_alternativo: tema.portada_recurso.texto_alternativo } : null;

      completitudMap.set(
        String(tema.id),
        evaluarCompletitudDesdeDatos({
          tema,
          grupos,
          pasos,
          actividades,
          versiculo: versiculoResultData,
          portada: portadaResultData,
          revisionAprobada: true,
        }),
      );
    });

    return completitudMap;
  }

  function limpiarTextoConfiguracion(valor: unknown, porDefecto: string | null): string | null {
    if (valor === null || valor === undefined) return porDefecto;
    if (typeof valor !== "string") return porDefecto;
    const limpio = valor.trim();
    if (!limpio || limpio === "null") return porDefecto;
    if (limpio.length >= 2 && limpio.startsWith('"') && limpio.endsWith('"')) {
      try {
        const parseado = JSON.parse(limpio);
        if (parseado === null) return porDefecto;
        if (typeof parseado === "string") return parseado.trim() || porDefecto;
      } catch {
        return limpio.slice(1, -1).trim() || porDefecto;
      }
    }
    return limpio;
  }

  function limpiarBooleanoConfiguracion(valor: unknown, porDefecto: boolean): boolean {
    if (typeof valor === "boolean") return valor;
    if (valor === "true") return true;
    if (valor === "false") return false;
    return porDefecto;
  }

  async function leerAjustesSistema() {
    const { data, error } = await supabase
      .from("configuracion_plataforma")
      .select("clave, valor, actualizado_en")
      .in("clave", VALORES_AJUSTES_SISTEMA);

    if (error) throw error;
    const valores = new Map((data ?? []).map((fila) => [fila.clave, fila.valor]));
    const actualizadoEn = (data ?? []).reduce<string | null>((reciente, fila) =>
      !reciente || fila.actualizado_en > reciente ? fila.actualizado_en : reciente, null);

    return {
      id: "principal",
      nombre_plataforma:
        limpiarTextoConfiguracion(valores.get(CLAVES_AJUSTES_SISTEMA.nombrePlataforma), "Semillas") ?? "Semillas",
      correo_soporte: limpiarTextoConfiguracion(valores.get(CLAVES_AJUSTES_SISTEMA.correoSoporte), null),
      zona_horaria:
        limpiarTextoConfiguracion(valores.get(CLAVES_AJUSTES_SISTEMA.zonaHoraria), "America/Guayaquil") ??
        "America/Guayaquil",
      notas_obligatorias_cambios: limpiarBooleanoConfiguracion(
        valores.get(CLAVES_AJUSTES_SISTEMA.notasObligatoriasCambios),
        true,
      ),
      notas_obligatorias_rechazo: limpiarBooleanoConfiguracion(
        valores.get(CLAVES_AJUSTES_SISTEMA.notasObligatoriasRechazo),
        true,
      ),
      creado_en: actualizadoEn,
      actualizado_en: actualizadoEn
    };
  }

  return {
    async obtenerAjustesSistema() {
      return leerAjustesSistema();
    },

    async actualizarAjustesSistema(body: UpdateAjustesSistemaInput, actorId: string) {
      const actuales = await leerAjustesSistema();
      const siguientes = {
        nombre_plataforma: body.nombre_plataforma ?? actuales.nombre_plataforma,
        correo_soporte: body.correo_soporte === undefined ? actuales.correo_soporte : body.correo_soporte,
        zona_horaria: body.zona_horaria ?? actuales.zona_horaria,
        notas_obligatorias_cambios: body.notas_obligatorias_cambios ?? actuales.notas_obligatorias_cambios,
        notas_obligatorias_rechazo: body.notas_obligatorias_rechazo ?? actuales.notas_obligatorias_rechazo
      };
      const actualizadoEn = new Date().toISOString();
      const { error } = await supabase.from("configuracion_plataforma").upsert([
        { clave: CLAVES_AJUSTES_SISTEMA.nombrePlataforma, categoria: "administracion", valor: siguientes.nombre_plataforma, descripcion: "Nombre administrativo de la plataforma.", actualizado_por: actorId, actualizado_en: actualizadoEn },
        { clave: CLAVES_AJUSTES_SISTEMA.correoSoporte, categoria: "administracion", valor: siguientes.correo_soporte, descripcion: "Correo de soporte de la plataforma.", actualizado_por: actorId, actualizado_en: actualizadoEn },
        { clave: CLAVES_AJUSTES_SISTEMA.zonaHoraria, categoria: "administracion", valor: siguientes.zona_horaria, descripcion: "Zona horaria de referencia.", actualizado_por: actorId, actualizado_en: actualizadoEn },
        { clave: CLAVES_AJUSTES_SISTEMA.notasObligatoriasCambios, categoria: "administracion", valor: siguientes.notas_obligatorias_cambios, descripcion: "Exige notas al solicitar cambios.", actualizado_por: actorId, actualizado_en: actualizadoEn },
        { clave: CLAVES_AJUSTES_SISTEMA.notasObligatoriasRechazo, categoria: "administracion", valor: siguientes.notas_obligatorias_rechazo, descripcion: "Exige motivo al rechazar contenido.", actualizado_por: actorId, actualizado_en: actualizadoEn }
      ], { onConflict: "clave" });

      if (error) throw error;
      const data = await leerAjustesSistema();

      await registrarAuditoria({
        actorId,
        accion: "actualizar_ajustes",
        tipoEntidad: "configuracion_plataforma",
        antes: actuales,
        despues: data
      });

      return data;
    },

    async obtenerResumen() {
      const [themes, users, activities, published] = await Promise.all([
        supabase.from("tema").select("id", { count: "exact", head: true }),
        supabase.from("usuario_app").select("id", { count: "exact", head: true }),
        supabase.from("actividad").select("id", { count: "exact", head: true }),
        supabase.from("tema").select("id", { count: "exact", head: true }).eq("estado", "publicado")
      ]);

      for (const resultado of [themes, users, activities, published]) {
        if (resultado.error) throw resultado.error;
      }

      return {
        temas: themes.count ?? 0,
        publicados: published.count ?? 0,
        usuarios: users.count ?? 0,
        actividades: activities.count ?? 0
      };
    },

    async obtenerResumenDetallado() {
      const ahora = new Date();
      const inicioSemana = new Date(ahora);
      inicioSemana.setDate(ahora.getDate() - 6);
      inicioSemana.setHours(0, 0, 0, 0);
      const hace30DiasIso = new Date(ahora.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();

      const [temasResult, usuariosResult, actividadesResult, clubesResult, revisionesResult, auditoriaResult, eventos30dResult] = await Promise.all([
        supabase.from("tema").select("id, titulo, estado, actualizado_en, publicado_en, senda:senda_id(nombre), autor:creado_por(nombre_visible)").order("actualizado_en", { ascending: false }),
        supabase.from("usuario_app").select("id, id_externo, correo, rol, activo, ultimo_login_en"),
        supabase.from("actividad").select("id", { count: "exact", head: true }),
        supabase.from("club").select("id", { count: "exact", head: true }).eq("activo", true),
        supabase.from("revision_contenido").select("id, tema_id, estado, notas, creado_en, revisado_en, tema:tema_id(titulo, senda:senda_id(nombre)), enviado:enviado_por(nombre_visible)").in("estado", ["enviado", "cambios_solicitados"]).order("creado_en", { ascending: false }).limit(8),
        supabase.from("registro_auditoria").select("id, accion, tipo_entidad, entidad_id, creado_en, actor:actor_usuario_id(nombre_visible)").order("creado_en", { ascending: false }).limit(10),
        supabase.from("evento_progreso").select("usuario_id, ocurrido_en_cliente").gte("ocurrido_en_cliente", hace30DiasIso)
      ]);

      for (const resultado of [temasResult, usuariosResult, actividadesResult, clubesResult, revisionesResult, auditoriaResult]) {
        if (resultado.error) throw resultado.error;
      }

      const usuariosData = Array.isArray(usuariosResult.data) ? usuariosResult.data : [];
      const usuariosConEventos30d = new Set<string>();
      for (const ev of eventos30dResult.data ?? []) {
        if (ev.usuario_id) usuariosConEventos30d.add(ev.usuario_id);
      }

      const authRecientesPorExterno = new Set<string>();
      const authRecientesPorCorreo = new Set<string>();
      const hace30DiasMs = Date.parse(hace30DiasIso);
      try {
        const authRes = await supabase.auth?.admin?.listUsers?.({ page: 1, perPage: 1000 });
        for (const u of authRes?.data?.users ?? []) {
          if (u.last_sign_in_at && Date.parse(u.last_sign_in_at) >= hace30DiasMs) {
            authRecientesPorExterno.add(u.id);
            if (u.email) authRecientesPorCorreo.add(u.email.toLowerCase());
          }
        }
      } catch {
        // continuar sin auth.admin en entornos mockeados
      }

      let usuariosActivosReales = 0;
      let usuariosRegistrados = 0;
      for (const u of usuariosData) {
        if (u.rol !== "invitado" || Boolean(u.correo)) {
          usuariosRegistrados += 1;
        }
        if (!u.activo) continue;
        const loginTablaReciente = Boolean(
          u.ultimo_login_en && Date.parse(u.ultimo_login_en) >= hace30DiasMs,
        );
        const loginAuthReciente =
          (u.id_externo ? authRecientesPorExterno.has(u.id_externo) : false) ||
          (u.correo ? authRecientesPorCorreo.has(u.correo.toLowerCase()) : false);
        const progresoReciente = usuariosConEventos30d.has(u.id);
        if (loginTablaReciente || loginAuthReciente || progresoReciente) {
          usuariosActivosReales += 1;
        }
      }

      const conteoFallback = typeof (usuariosResult as { count?: number | null }).count === "number"
        ? (usuariosResult as { count: number }).count
        : 0;
      const totalUsuariosActivosMetric =
        usuariosData.length > 0 ? usuariosActivosReales : conteoFallback;

      const temas = temasResult.data ?? [];
      const estados = ["borrador", "revision", "aprobado", "publicado", "archivado"].reduce<Record<string, number>>((acumulado, estado) => {
        acumulado[estado] = temas.filter((tema) => tema.estado === estado).length;
        return acumulado;
      }, {});

      const publicacionesSemana = Array.from({ length: 7 }, (_, indice) => {
        const fecha = new Date(inicioSemana);
        fecha.setDate(inicioSemana.getDate() + indice);
        const clave = fecha.toISOString().slice(0, 10);
        return {
          fecha: clave,
          etiqueta: new Intl.DateTimeFormat("es-EC", { weekday: "short" }).format(fecha),
          total: temas.filter((tema) => tema.publicado_en?.slice(0, 10) === clave).length
        };
      });

      return {
        metricas: {
          temas: temas.length,
          publicados: estados.publicado ?? 0,
          usuarios_activos: totalUsuariosActivosMetric,
          usuarios_registrados: usuariosRegistrados,
          usuarios_totales: usuariosData.length || conteoFallback,
          actividades: actividadesResult.count ?? 0,
          clubes_activos: clubesResult.count ?? 0,
          pendientes_revision: revisionesResult.data?.length ?? 0
        },
        estados,
        temas_recientes: temas.slice(0, 6).map((tema: any) => ({
          id: tema.id,
          titulo: tema.titulo,
          estado: tema.estado,
          actualizado_en: tema.actualizado_en,
          senda: tema.senda?.nombre ?? "Sin senda",
          autor: tema.autor?.nombre_visible ?? "Sin autor"
        })),
        revisiones: (revisionesResult.data ?? []).map((revision: any) => ({
          id: revision.id,
          tema_id: revision.tema_id,
          titulo: revision.tema?.titulo ?? "Tema",
          senda: revision.tema?.senda?.nombre ?? "Sin senda",
          estado: revision.estado,
          notas: revision.notas,
          creado_en: revision.creado_en,
          enviado_por: revision.enviado?.nombre_visible ?? "Administrador"
        })),
        actividad_reciente: (auditoriaResult.data ?? []).map((evento: any) => ({
          id: evento.id,
          accion: evento.accion,
          tipo_entidad: evento.tipo_entidad,
          entidad_id: evento.entidad_id,
          creado_en: evento.creado_en,
          actor: evento.actor?.nombre_visible ?? "Sistema"
        })),
        publicaciones_semana: publicacionesSemana
      };
    },

    async listarTemasPaginados(filtros: { q?: string; estado?: string; sendaId?: string; grupoEdadId?: string; limit: number; offset: number }) {
      let themeIdsByAge: string[] | null = null;
      if (filtros.grupoEdadId) {
        const { data: relaciones, error: relacionesError } = await supabase.from("tema_grupo_edad").select("tema_id").eq("grupo_edad_id", filtros.grupoEdadId);
        if (relacionesError) throw relacionesError;
        themeIdsByAge = [...new Set((relaciones ?? []).map((relacion) => relacion.tema_id))];
        if (themeIdsByAge.length === 0) return { temas: [], total: 0, limit: filtros.limit, offset: filtros.offset };
      }

      let query = supabase
        .from("tema")
        .select("*, path:senda_id(id, codigo, nombre, color_hex), created_by:creado_por(id, nombre_visible), portada_recurso:portada_recurso_id(id, url_publica, texto_alternativo, titulo), grupos_edad:tema_grupo_edad(grupo_edad:grupo_edad_id(id, codigo, nombre))", { count: "exact" })
        .order("actualizado_en", { ascending: false })
        .range(filtros.offset, filtros.offset + filtros.limit - 1);

      if (filtros.q) {
        const q = filtros.q.replace(/[,%()]/g, " ").trim();
        if (q) query = query.or(`titulo.ilike.%${q}%,resumen.ilike.%${q}%,slug.ilike.%${q}%`);
      }
      if (filtros.estado && filtros.estado !== "todos") query = query.eq("estado", filtros.estado as Database["public"]["Enums"]["estado_publicacion"]);
      if (filtros.sendaId) query = query.eq("senda_id", filtros.sendaId);
      if (themeIdsByAge) query = query.in("id", themeIdsByAge);

      const { data, error, count } = await query;
      if (error) throw error;
      const dataArray = data ?? [];
      const completitudBatch = await calcularCompletitudTemasEnLote(dataArray);

      const temas = dataArray.map((theme: Record<string, unknown>) => ({
        ...mapTheme(theme),
        completitud: completitudBatch.get(String(theme.id))
      }));

      return { temas, total: count ?? 0, limit: filtros.limit, offset: filtros.offset };
    },

    async obtenerEstudioTema(temaId: string) {
      const [tema, pasos, actividades, completitud, revisionesResult, versiculoResult] = await Promise.all([
        this.obtenerTema(temaId),
        this.listarPasosTema(temaId),
        this.listarActividades({ temaId, limit: 500, offset: 0 }),
        calcularCompletitudTema(temaId),
        supabase.from("revision_contenido").select("*").eq("tema_id", temaId).order("creado_en", { ascending: false }).limit(10),
        supabase.from("versiculo_clave").select("*").eq("tema_id", temaId).maybeSingle()
      ]);
      if (revisionesResult.error) throw revisionesResult.error;
      const temaConVersiculo = versiculoResult.data
        ? {
            ...tema,
            versiculo_clave: {
              id: String(versiculoResult.data.id ?? ""),
              tema_id: temaId,
              texto: String(versiculoResult.data.texto ?? ""),
              libro_id: Number(versiculoResult.data.libro_id ?? 43),
              capitulo: Number(versiculoResult.data.capitulo ?? 1),
              versiculo: Number(versiculoResult.data.versiculo ?? 1),
              parte_historia: null
            }
          }
        : tema;
      return { tema: temaConVersiculo, pasos, actividades: actividades.actividades, completitud, revisiones: revisionesResult.data ?? [] };
    },

    async listarActividades(filtros: { temaId?: string; tipoId?: string; grupoEdadId?: string; estado?: string; limit: number; offset: number }) {
      let themeIdsByStatus: string[] | null = null;
      if (filtros.estado && filtros.estado !== "todas") {
        const estadoTema = filtros.estado === "publicada"
          ? "publicado"
          : filtros.estado === "revision"
            ? "revision"
            : "borrador";
        const { data: temasEstado, error: temasEstadoError } = await supabase
          .from("tema")
          .select("id")
          .eq("estado", estadoTema as Database["public"]["Enums"]["estado_publicacion"]);
        if (temasEstadoError) throw temasEstadoError;
        themeIdsByStatus = (temasEstado ?? []).map((tema) => tema.id);
        if (themeIdsByStatus.length === 0) return { actividades: [], total: 0 };
      }

      let query = supabase
        .from("actividad")
        .select(`
      *,
      tipo_actividad:tipo_actividad_id(id, codigo, nombre),
      opciones:opcion_actividad(id, actividad_id, etiqueta, texto, correcta, orden, retroalimentacion),
      tema:tema_id(id, titulo, slug, estado, senda:senda_id(id, codigo, nombre, color_hex)),
      grupo_edad:grupo_edad_id(id, codigo, nombre)
    `, { count: "exact" })
        .order("creado_en", { ascending: false })
        .range(filtros.offset, filtros.offset + filtros.limit - 1);

      if (filtros.temaId) query = query.eq("tema_id", filtros.temaId);
      if (filtros.tipoId) query = query.eq("tipo_actividad_id", filtros.tipoId);
      if (filtros.grupoEdadId) query = query.eq("grupo_edad_id", filtros.grupoEdadId);
      if (themeIdsByStatus) query = query.in("tema_id", themeIdsByStatus);

      const { data, error, count } = await query;
      if (error) throw error;

      const mapeadas = (data ?? []).map((a: Record<string, unknown>) => mapActivity(a));
      const actividades = await rehidratarReferenciasMultimediaActividades(supabase, mapeadas);

      return {
        actividades,
        total: count ?? 0
      };
    },

    async obtenerActividad(actividadId: string) {
      const { data, error } = await supabase
        .from("actividad")
        .select(`
          *,
          tipo_actividad:tipo_actividad_id(id, codigo, nombre),
          opciones:opcion_actividad(id, actividad_id, etiqueta, texto, correcta, orden, retroalimentacion),
          tema:tema_id(id, titulo, slug, estado, senda:senda_id(id, codigo, nombre, color_hex)),
          grupo_edad:grupo_edad_id(id, codigo, nombre)
        `)
        .eq("id", actividadId)
        .single();

      if (error || !data) throw new NotFoundError("Actividad no encontrada");
      const [actividad] = await rehidratarReferenciasMultimediaActividades(supabase, [
        mapActivity(data as Record<string, unknown>),
      ]);
      return actividad!;
    },

    async listarTemas(status?: string) {
      let query = supabase
        .from("tema")
        .select("*, path:senda_id(id, codigo, nombre, color_hex), created_by:creado_por(id, nombre_visible), portada_recurso:portada_recurso_id(id, url_publica, texto_alternativo, titulo), grupos_edad:tema_grupo_edad(grupo_edad:grupo_edad_id(id, codigo, nombre))")
        .order("actualizado_en", { ascending: false });

      if (status) query = query.eq("estado", status as Database["public"]["Enums"]["estado_publicacion"]);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []).map((theme: Record<string, unknown>) => mapTheme(theme));
    },

    async obtenerTema(temaId: string) {
      const { data, error } = await supabase
        .from("tema")
        .select("*, path:senda_id(id, codigo, nombre, color_hex), created_by:creado_por(id, nombre_visible), portada_recurso:portada_recurso_id(id, url_publica, texto_alternativo, titulo), grupos_edad:tema_grupo_edad(grupo_edad:grupo_edad_id(id, codigo, nombre)), versiculo_clave(*)")
        .eq("id", temaId)
        .single();
      if (error || !data) throw new NotFoundError("Tema no encontrado");
      return mapTheme(data as unknown as Record<string, unknown>);
    },

    async crearTema(body: CreateThemeInput, userId: string) {
      let slugCandidato = body.slug;
      let theme: Database["public"]["Tables"]["tema"]["Row"] | null = null;
      let ultimoError: unknown = null;

      for (let intento = 1; intento <= 7; intento++) {
        const { data, error } = await supabase
          .from("tema")
          .insert({
            senda_id: body.senda_ids?.[0] ?? body.senda_id,
            titulo: body.titulo,
            slug: slugCandidato,
            objetivo: body.objetivo,
            resumen: body.resumen,
            version_biblica_id: body.version_biblica_id,
            estado: "borrador",
            xp_recompensa: body.xp_recompensa,
            minutos_estimados: body.minutos_estimados,
            portada_recurso_id: body.portada_recurso_id ?? null,
            creado_por: userId
          })
          .select("*")
          .single();

        if (!error && data) {
          theme = data;
          ultimoError = null;
          break;
        }
        ultimoError = error;
        const esSlugDuplicado =
          error &&
          typeof error === "object" &&
          (error as { code?: string }).code === "23505" &&
          String((error as { message?: string; details?: string }).message ?? "") +
            String((error as { details?: string }).details ?? "") !==
            "" &&
          (String((error as { message?: string }).message ?? "").includes("slug") ||
            String((error as { details?: string }).details ?? "").includes("slug"));

        if (!esSlugDuplicado) break;
        slugCandidato = construirSlugAlternativo(body.slug, intento);
      }

      if (ultimoError || !theme) throw convertirErrorSupabaseAdmin(ultimoError, "No se pudo crear el tema");
      const rows = body.grupo_edad_ids.map((grupoEdadId: string) => ({ tema_id: theme.id, grupo_edad_id: grupoEdadId }));
      const { error: ageError } = await supabase.from("tema_grupo_edad").insert(rows);
      if (ageError) {
        // Supabase REST no agrupa estas escrituras en una transacción. Eliminamos
        // el padre para no dejar un tema huérfano si falla la relación etaria.
        await supabase.from("tema").delete().eq("id", theme.id);
        throw convertirErrorSupabaseAdmin(ageError, "No se pudieron guardar las franjas de edad del tema");
      }
      if (body.versiculo_clave?.texto?.trim()) {
        const { error: verseError } = await supabase.from("versiculo_clave").upsert({
          tema_id: theme.id,
          libro_id: body.versiculo_clave.libro_id,
          capitulo: body.versiculo_clave.capitulo,
          versiculo: body.versiculo_clave.versiculo,
          texto: body.versiculo_clave.texto.trim()
        }, { onConflict: "tema_id" });
        if (verseError) throw convertirErrorSupabaseAdmin(verseError, "No se pudo guardar el versículo clave");
      }
      try {
        const { data: tiposPaso } = await supabase.from("tipo_paso_crecer").select("id, orden").order("orden");
        if (Array.isArray(tiposPaso) && tiposPaso.length > 0) {
          await supabase.from("paso_tema").insert(
            tiposPaso.map((tp: any) => ({
              tema_id: theme.id,
              tipo_paso_id: tp.id,
              orden: tp.orden ?? 1,
              obligatorio: true
            }))
          );
        }
      } catch {
        // Opcional en entornos mockeados sin tipo_paso_crecer
      }
      return mapTheme({
        ...(theme as Record<string, unknown>),
        ...(body.versiculo_clave?.texto?.trim()
          ? {
              versiculo_clave: {
                tema_id: theme.id,
                libro_id: body.versiculo_clave.libro_id,
                capitulo: body.versiculo_clave.capitulo,
                versiculo: body.versiculo_clave.versiculo,
                texto: body.versiculo_clave.texto.trim(),
                parte_historia: body.versiculo_clave.parte_historia ?? null
              }
            }
          : {})
      });
    },

    async actualizarTema(temaId: string, body: UpdateThemeInput) {
      const baseCampos = {
        ...(body.senda_ids?.[0] !== undefined || body.senda_id !== undefined ? { senda_id: body.senda_ids?.[0] ?? body.senda_id } : {}),
        ...(body.titulo !== undefined ? { titulo: body.titulo } : {}),
        ...(body.objetivo !== undefined ? { objetivo: body.objetivo } : {}),
        ...(body.resumen !== undefined ? { resumen: body.resumen } : {}),
        ...(body.minutos_estimados !== undefined ? { minutos_estimados: body.minutos_estimados } : {}),
        ...(body.xp_recompensa !== undefined ? { xp_recompensa: body.xp_recompensa } : {}),
        ...(body.version_biblica_id !== undefined ? { version_biblica_id: body.version_biblica_id } : {}),
        ...(body.portada_recurso_id !== undefined ? { portada_recurso_id: body.portada_recurso_id } : {}),
        actualizado_en: new Date().toISOString()
      };

      let { data: theme, error } = await supabase
        .from("tema")
        .update({
          ...baseCampos,
          ...(body.slug !== undefined ? { slug: body.slug } : {})
        })
        .eq("id", temaId)
        .select("*")
        .single();

      if (
        error &&
        body.slug !== undefined &&
        typeof error === "object" &&
        (error as { code?: string }).code === "23505"
      ) {
        const slugUnico = `${body.slug.replace(/-\d+$/, "").slice(0, 128)}-${temaId.slice(0, 4)}`;
        const retry = await supabase
          .from("tema")
          .update({ ...baseCampos, slug: slugUnico })
          .eq("id", temaId)
          .select("*")
          .single();
        theme = retry.data;
        error = retry.error;
      }

      if (error) {
        const code = typeof error === "object" ? (error as { code?: string }).code : undefined;
        if (code && code !== "PGRST116") {
          throw convertirErrorSupabaseAdmin(error, "No se pudo actualizar el tema");
        }
        throw new NotFoundError("Tema no encontrado");
      }
      if (!theme) throw new NotFoundError("Tema no encontrado");
      if (body.grupo_edad_ids) {
        const { data: relacionesAnteriores, error: relacionesError } = await supabase
          .from("tema_grupo_edad")
          .select("grupo_edad_id")
          .eq("tema_id", temaId);
        if (relacionesError) throw relacionesError;

        const { error: deleteError } = await supabase.from("tema_grupo_edad").delete().eq("tema_id", temaId);
        if (deleteError) throw deleteError;

        const { error: insertError } = await supabase
          .from("tema_grupo_edad")
          .insert(body.grupo_edad_ids.map((grupoEdadId: string) => ({ tema_id: temaId, grupo_edad_id: grupoEdadId })));

        if (insertError) {
          const restaurar = (relacionesAnteriores ?? []).map((relacion) => ({
            tema_id: temaId,
            grupo_edad_id: relacion.grupo_edad_id
          }));
          if (restaurar.length > 0) await supabase.from("tema_grupo_edad").insert(restaurar);
          throw insertError;
        }
      }
      if (body.versiculo_clave?.texto?.trim()) {
        const { error: verseError } = await supabase.from("versiculo_clave").upsert({
          tema_id: temaId,
          libro_id: body.versiculo_clave.libro_id,
          capitulo: body.versiculo_clave.capitulo,
          versiculo: body.versiculo_clave.versiculo,
          texto: body.versiculo_clave.texto.trim()
        }, { onConflict: "tema_id" });
        if (verseError) throw verseError;
      }
      try {
        return await this.obtenerTema(temaId);
      } catch {
        return mapTheme({
          ...(theme as Record<string, unknown>),
          ...(body.versiculo_clave?.texto?.trim()
            ? {
                versiculo_clave: {
                  tema_id: temaId,
                  libro_id: body.versiculo_clave.libro_id,
                  capitulo: body.versiculo_clave.capitulo,
                  versiculo: body.versiculo_clave.versiculo,
                  texto: body.versiculo_clave.texto.trim(),
                  parte_historia: body.versiculo_clave.parte_historia ?? null
                }
              }
            : {})
        });
      }
    },

    async borrarTema(temaId: string) {
      const { error } = await supabase.from("tema").delete().eq("id", temaId);
      if (error) throw error;
      return { deleted: true };
    },

    async crearPasoTema(temaId: string, body: UpsertStepContentInput) {
      const { data: stepType } = await supabase.from("tipo_paso_crecer").select("orden").eq("id", body.tipo_paso_id).single();
      const sortOrder = stepType?.orden ?? 1;
      const { data: step, error: stepError } = await supabase.from("paso_tema").upsert({ tema_id: temaId, tipo_paso_id: body.tipo_paso_id, orden: sortOrder, obligatorio: true }, { onConflict: "tema_id,tipo_paso_id" }).select("*").single();
      if (stepError || !step) throw stepError;
      const { data: content, error: contentError } = await supabase.from("contenido_paso_tema").upsert({
        paso_id: step.id,
        grupo_edad_id: body.grupo_edad_id,
        titulo: body.titulo,
        cuerpo: body.cuerpo,
        instruccion_corta: body.instruccion_corta ?? null,
        recurso_id: body.recurso_id ?? null,
        recurso_audio_id: body.recurso_audio_id ?? null,
        datos_extra: (body.datos_extra ?? {}) as Json
      }, { onConflict: "paso_id,grupo_edad_id" }).select("*").single();
      if (contentError) throw contentError;

      if (body.preguntas) {
        const { error: deleteQuestionsError } = await supabase.from("pregunta_reflexion").delete().eq("paso_id", step.id).eq("grupo_edad_id", body.grupo_edad_id);
        if (deleteQuestionsError) throw deleteQuestionsError;
        if (body.preguntas.length > 0) {
          const { error: insertQuestionsError } = await supabase.from("pregunta_reflexion").insert(body.preguntas.map((pregunta) => ({
            paso_id: step.id,
            grupo_edad_id: body.grupo_edad_id,
            pregunta: pregunta.pregunta,
            orden: pregunta.orden
          })));
          if (insertQuestionsError) throw insertQuestionsError;
        }
      }

      return { paso: mapStep(step as Record<string, unknown>), contenido: {
        id: String(content.id), paso_id: String(content.paso_id), grupo_edad_id: String(content.grupo_edad_id),
        titulo: String(content.titulo), cuerpo: String(content.cuerpo),
        instruccion_corta: (content.instruccion_corta ?? null) as string | null,
        recurso_id: (content.recurso_id ?? null) as string | null,
        recurso_audio_id: (content.recurso_audio_id ?? null) as string | null,
        datos_extra: (content.datos_extra ?? {}) as Record<string, unknown>
      } };
    },

    async listarPasosTema(temaId: string) {
      const { data: steps, error } = await supabase.from("paso_tema").select(`*, tipo_paso:tipo_paso_id(*), contenidos:contenido_paso_tema(*), preguntas:pregunta_reflexion(*)`).eq("tema_id", temaId).order("orden", { ascending: true });
      if (error) throw error;
      return (steps ?? []).map((step: Record<string, unknown>) => mapStep(step));
    },

    async borrarPasoTema(temaId: string, tipoPasoId: string) {
      const { data: step } = await supabase.from("paso_tema").select("id").eq("tema_id", temaId).eq("tipo_paso_id", tipoPasoId).single();
      if (!step) throw new NotFoundError("Paso no encontrado");
      await supabase.from("contenido_paso_tema").delete().eq("paso_id", step.id);
      await supabase.from("paso_tema").delete().eq("id", step.id);
      return { deleted: true };
    },

    async crearActividad(body: CreateActivityInput) {
      const preparada = await validarConfiguracionActividadPersistida(
        body.tipo_actividad_id,
        body.configuracion,
        body.opciones,
      );
      const opcionesFinales = preparada.opciones ?? body.opciones;
      const { data: activity, error } = await supabase.from("actividad").insert({ tema_id: body.tema_id, paso_id: body.paso_id ?? null, grupo_edad_id: body.grupo_edad_id, tipo_actividad_id: body.tipo_actividad_id, titulo: body.titulo, consigna: body.consigna, retroalimentacion: body.retroalimentacion ?? null, orden: body.orden, xp_recompensa: body.xp_recompensa, limite_tiempo_seg: body.limite_tiempo_seg ?? null, dificultad: body.dificultad, obligatorio: body.obligatorio, configuracion: preparada.configuracion as Json }).select("*").single();
      if (error || !activity) throw error;
      if (opcionesFinales.length > 0) {
        const rows = opcionesFinales.map((opcion) => ({ actividad_id: activity.id, etiqueta: opcion.etiqueta, texto: opcion.texto, correcta: opcion.correcta, orden: opcion.orden, retroalimentacion: opcion.retroalimentacion ?? null }));
        const { error: optionsError } = await supabase.from("opcion_actividad").insert(rows);
        if (optionsError) {
          await supabase.from("actividad").delete().eq("id", activity.id);
          throw optionsError;
        }
      }
      return activity;
    },

    async actualizarActividad(actividadId: string, body: UpdateActivityInput) {
      const preparada = body.configuracion === undefined ? undefined : await (async () => {
        const { data: actual, error } = await supabase.from("actividad").select("tipo_actividad_id").eq("id", actividadId).single();
        if (error || !actual) throw new NotFoundError("Actividad no encontrada");
        return validarConfiguracionActividadPersistida(
          body.tipo_actividad_id ?? actual.tipo_actividad_id,
          body.configuracion,
          body.opciones,
        );
      })();
      const opcionesFinales = preparada?.opciones ?? body.opciones;
      const { data: activity, error } = await supabase.from("actividad").update({
        ...(body.tema_id !== undefined ? { tema_id: body.tema_id } : {}),
        ...(body.paso_id !== undefined ? { paso_id: body.paso_id } : {}),
        ...(body.grupo_edad_id !== undefined ? { grupo_edad_id: body.grupo_edad_id } : {}),
        ...(body.tipo_actividad_id !== undefined ? { tipo_actividad_id: body.tipo_actividad_id } : {}),
        ...(body.titulo !== undefined ? { titulo: body.titulo } : {}),
        ...(body.consigna !== undefined ? { consigna: body.consigna } : {}),
        ...(body.retroalimentacion !== undefined ? { retroalimentacion: body.retroalimentacion } : {}),
        ...(body.orden !== undefined ? { orden: body.orden } : {}),
        ...(body.xp_recompensa !== undefined ? { xp_recompensa: body.xp_recompensa } : {}),
        ...(body.limite_tiempo_seg !== undefined ? { limite_tiempo_seg: body.limite_tiempo_seg } : {}),
        ...(body.dificultad !== undefined ? { dificultad: body.dificultad } : {}),
        ...(body.obligatorio !== undefined ? { obligatorio: body.obligatorio } : {}),
        ...(preparada !== undefined ? { configuracion: preparada.configuracion as Json } : {}),
        actualizado_en: new Date().toISOString()
      } as Database["public"]["Tables"]["actividad"]["Update"]).eq("id", actividadId).select("*").single();
      if (error || !activity) throw new NotFoundError("Actividad no encontrada");
      if (opcionesFinales) {
        const { data: opcionesAnteriores, error: opcionesError } = await supabase
          .from("opcion_actividad")
          .select("etiqueta, texto, correcta, orden, retroalimentacion")
          .eq("actividad_id", actividadId);
        if (opcionesError) throw opcionesError;

        const { error: delError } = await supabase.from("opcion_actividad").delete().eq("actividad_id", actividadId);
        if (delError) throw delError;

        const rows = opcionesFinales.map((opcion) => ({ actividad_id: actividadId, etiqueta: opcion.etiqueta, texto: opcion.texto, correcta: opcion.correcta, orden: opcion.orden, retroalimentacion: opcion.retroalimentacion ?? null }));
        const { error: insError } = rows.length > 0
          ? await supabase.from("opcion_actividad").insert(rows)
          : { error: null };

        if (insError) {
          const restaurar = (opcionesAnteriores ?? []).map((opcion) => ({ ...opcion, actividad_id: actividadId }));
          if (restaurar.length > 0) await supabase.from("opcion_actividad").insert(restaurar);
          throw insError;
        }
      }
      return activity;
    },

    async borrarActividad(actividadId: string) {
      await supabase.from("opcion_actividad").delete().eq("actividad_id", actividadId);
      await supabase.from("progreso_actividad_usuario").delete().eq("actividad_id", actividadId);
      const { error } = await supabase.from("actividad").delete().eq("id", actividadId);
      if (error) throw error;
      return { deleted: true };
    },

    async reordenarActividades(temaId: string, body: ReorderActivitiesInput) {
      const { data: actividades, error } = await supabase.from("actividad").select("id").eq("tema_id", temaId).in("id", body.actividad_ids);
      if (error) throw error;
      if ((actividades ?? []).length !== body.actividad_ids.length) throw new BadRequestError("Una o más actividades no pertenecen al tema");

      for (let indice = 0; indice < body.actividad_ids.length; indice += 1) {
        const { error: updateError } = await supabase.from("actividad").update({ orden: 1000 + indice }).eq("id", body.actividad_ids[indice]);
        if (updateError) throw updateError;
      }
      for (let indice = 0; indice < body.actividad_ids.length; indice += 1) {
        const { error: updateError } = await supabase.from("actividad").update({ orden: indice + 1, actualizado_en: new Date().toISOString() }).eq("id", body.actividad_ids[indice]);
        if (updateError) throw updateError;
      }
      return this.listarActividades({ temaId, limit: 500, offset: 0 });
    },

    async duplicarActividad(actividadId: string) {
      const { data: origen, error } = await supabase.from("actividad").select("*, opciones:opcion_actividad(*)").eq("id", actividadId).single();
      if (error || !origen) throw new NotFoundError("Actividad no encontrada");
      const { data: creada, error: createError } = await supabase.from("actividad").insert({
        tema_id: origen.tema_id,
        paso_id: origen.paso_id,
        grupo_edad_id: origen.grupo_edad_id,
        tipo_actividad_id: origen.tipo_actividad_id,
        titulo: crearTituloCopia(origen.titulo),
        consigna: origen.consigna,
        retroalimentacion: origen.retroalimentacion,
        orden: Number(origen.orden ?? 0) + 1,
        xp_recompensa: origen.xp_recompensa,
        limite_tiempo_seg: origen.limite_tiempo_seg,
        dificultad: origen.dificultad,
        obligatorio: origen.obligatorio,
        configuracion: origen.configuracion
      }).select("*").single();
      if (createError || !creada) throw createError;
      const opciones = Array.isArray(origen.opciones) ? origen.opciones : [];
      if (opciones.length > 0) {
        const { error: optionsError } = await supabase.from("opcion_actividad").insert(opciones.map((opcion: any) => ({
          actividad_id: creada.id,
          etiqueta: opcion.etiqueta,
          texto: opcion.texto,
          correcta: opcion.correcta,
          orden: opcion.orden,
          retroalimentacion: opcion.retroalimentacion
        })));
        if (optionsError) throw optionsError;
      }
      return this.obtenerActividad(creada.id);
    },

    async enviarTemaRevision(temaId: string, body: SubmitReviewInput, userId: string) {
      const completitud = await calcularCompletitudTema(temaId);
      if (!completitud.listo_para_revision) {
        throw new BadRequestError("Completa la información, CRECER y actividades antes de enviar a revisión", completitud);
      }
      const { data, error } = await supabase.from("revision_contenido").insert({
        tema_id: temaId,
        enviado_por: userId,
        estado: "enviado",
        notas: body.notas ?? null
      }).select("*").single();
      if (error) throw error;
      await supabase.from("tema").update({ estado: "revision", actualizado_en: new Date().toISOString() }).eq("id", temaId);
      await registrarAuditoria({ actorId: userId, accion: "enviar_revision", tipoEntidad: "tema", entidadId: temaId, despues: data });
      return data;
    },

    async resolverRevisionTema(temaId: string, body: ResolveReviewInput, userId: string) {
      const { data: revision, error: revisionError } = await supabase.from("revision_contenido").select("id").eq("tema_id", temaId).eq("estado", "enviado").order("creado_en", { ascending: false }).limit(1).maybeSingle();
      if (revisionError) throw revisionError;
      if (!revision) throw new BadRequestError("El tema no tiene una revisión pendiente");
      const { data, error } = await supabase.from("revision_contenido").update({
        estado: body.estado,
        notas: body.notas ?? null,
        revisado_por: userId,
        revisado_en: new Date().toISOString()
      }).eq("id", revision.id).select("*").single();
      if (error) throw error;
      const estadoTema = body.estado === "aprobado" ? "aprobado" : "borrador";
      await supabase.from("tema").update({ estado: estadoTema, actualizado_en: new Date().toISOString() }).eq("id", temaId);
      await registrarAuditoria({ actorId: userId, accion: `revision_${body.estado}`, tipoEntidad: "tema", entidadId: temaId, despues: data });
      return data;
    },

    async publicarTema(temaId: string, userId: string) {
      const { data: theme, error: themeError } = await supabase.from("tema").select("id, estado, version_contenido").eq("id", temaId).single();
      if (themeError || !theme) throw new NotFoundError("Tema no encontrado");
      if (theme.estado === "publicado") return mapTheme(theme as Record<string, unknown>);
      const completitud = await calcularCompletitudTema(temaId, { requiereRevisionAprobada: false });
      if (!completitud.listo_para_revision) throw new UnprocessableEntityError("El tema todavía no está completo para publicarse", completitud);
      const franjasListasIds = (completitud.franjas_detalle ?? [])
        .filter((f) => f.momentos_completos >= f.momentos_total)
        .map((f) => f.grupo_edad_id);
      if (
        franjasListasIds.length > 0 &&
        (completitud.franjas_detalle ?? []).some((f) => f.momentos_completos < f.momentos_total)
      ) {
        await this.actualizarTema(temaId, { grupo_edad_ids: franjasListasIds });
      }
      if (theme.estado !== "aprobado") {
        await supabase.from("revision_contenido").insert({
          tema_id: temaId,
          enviado_por: userId,
          revisado_por: userId,
          revisado_en: new Date().toISOString(),
          estado: "aprobado",
          notas: "Aprobación directa de administrador al 100% de completitud"
        });
        await supabase.from("tema").update({ estado: "aprobado", actualizado_en: new Date().toISOString() }).eq("id", temaId);
      }
      const currentVersion = theme.version_contenido ?? 0;
      const { data: filasPublicadas, error } = await supabase.rpc("publicar_tema_con_auditoria", {
        p_tema_id: temaId,
        p_actor_id: userId,
        p_version_esperada: currentVersion,
      });
      if (error) throw error;
      const data = filasPublicadas?.[0];
      if (!data) throw new BadRequestError("El tema cambió mientras se publicaba; vuelve a cargarlo");
      return mapTheme(data as Record<string, unknown>);
    },

    async guardarBorradorTema(temaId: string) {
      const { data, error } = await supabase.from("tema").update({ estado: "borrador", actualizado_en: new Date().toISOString() }).eq("id", temaId).select("*").single();
      if (error) throw error;
      return mapTheme(data as Record<string, unknown>);
    },

    async archivarTema(temaId: string) {
      const { error } = await supabase.from("tema").update({ estado: "archivado", actualizado_en: new Date().toISOString() }).eq("id", temaId);
      if (error) throw error;
      return this.obtenerTema(temaId);
    },

    async duplicarTema(temaId: string, user: AdminUser) {
      const [temaOrigenResult, pasosResult, actividadesResult, versiculoResult, referenciasResult] = await Promise.all([
        supabase.from("tema").select("*, path:senda_id(id, codigo, nombre, color_hex), created_by:creado_por(id, nombre_visible), portada_recurso:portada_recurso_id(id, url_publica, texto_alternativo, titulo), grupos_edad:tema_grupo_edad(grupo_edad:grupo_edad_id(id, codigo, nombre))").eq("id", temaId).single(),
        supabase.from("paso_tema").select("*, contenidos:contenido_paso_tema(*), preguntas:pregunta_reflexion(*)").eq("tema_id", temaId).order("orden"),
        supabase.from("actividad").select("*, opciones:opcion_actividad(*)").eq("tema_id", temaId).order("orden"),
        supabase.from("versiculo_clave").select("*").eq("tema_id", temaId).maybeSingle(),
        supabase.from("referencia_biblica").select("*").eq("tema_id", temaId)
      ]);
      if (temaOrigenResult.error || !temaOrigenResult.data) throw new NotFoundError("Tema no encontrado");
      if (pasosResult.error) throw pasosResult.error;
      if (actividadesResult.error) throw actividadesResult.error;

      const temaBase = temaOrigenResult.data as any;
      const { data: temaDuplicado, error: duplicadoError } = await supabase.from("tema").insert({
        senda_id: temaBase.senda_id,
        titulo: crearTituloCopia(temaBase.titulo ?? "Tema"),
        slug: crearSlugCopia(temaBase.slug ?? "tema"),
        objetivo: temaBase.objetivo,
        resumen: temaBase.resumen,
        portada_recurso_id: temaBase.portada_recurso_id,
        estado: "borrador",
        version_biblica_id: temaBase.version_biblica_id,
        xp_recompensa: temaBase.xp_recompensa,
        minutos_estimados: temaBase.minutos_estimados,
        version_contenido: 0,
        creado_por: user.id,
        actualizado_en: new Date().toISOString()
      }).select("*").single();
      if (duplicadoError || !temaDuplicado) throw duplicadoError ?? new Error("No se pudo duplicar el tema");

      try {
        const gruposEdad = Array.isArray(temaBase.grupos_edad) ? temaBase.grupos_edad.map((grupo: any) => ({
          tema_id: temaDuplicado.id,
          grupo_edad_id: grupo.grupo_edad?.id ?? grupo.id
        })) : [];
        if (gruposEdad.length > 0) {
          const { error } = await supabase.from("tema_grupo_edad").insert(gruposEdad);
          if (error) throw error;
        }
        if (versiculoResult.data?.texto?.trim()) {
          const { error: verseCopyError } = await supabase.from("versiculo_clave").insert({
            tema_id: temaDuplicado.id,
            libro_id: versiculoResult.data.libro_id,
            capitulo: versiculoResult.data.capitulo,
            versiculo: versiculoResult.data.versiculo,
            texto: versiculoResult.data.texto.trim()
          });
          if (verseCopyError) throw verseCopyError;
        }
        if (Array.isArray(referenciasResult.data) && referenciasResult.data.length > 0) {
          const { error: refCopyError } = await supabase.from("referencia_biblica").insert(
            referenciasResult.data.map((ref: any) => ({
              tema_id: temaDuplicado.id,
              libro_id: ref.libro_id,
              capitulo: ref.capitulo,
              versiculo_inicio: ref.versiculo_inicio,
              versiculo_fin: ref.versiculo_fin,
              principal: ref.principal
            }))
          );
          if (refCopyError) throw refCopyError;
        }

        const pasoIdMap = new Map<string, string>();
        for (const paso of pasosResult.data ?? []) {
          const { data: nuevoPaso, error } = await supabase.from("paso_tema").insert({
            tema_id: temaDuplicado.id,
            tipo_paso_id: paso.tipo_paso_id,
            orden: paso.orden,
            obligatorio: paso.obligatorio
          }).select("*").single();
          if (error || !nuevoPaso) throw error;
          pasoIdMap.set(paso.id, nuevoPaso.id);

          const contenidos = Array.isArray(paso.contenidos) ? paso.contenidos : [];
          if (contenidos.length > 0) {
            const { error: contentError } = await supabase.from("contenido_paso_tema").insert(contenidos.map((contenido: any) => ({
              paso_id: nuevoPaso.id,
              grupo_edad_id: contenido.grupo_edad_id,
              titulo: contenido.titulo,
              cuerpo: contenido.cuerpo,
              instruccion_corta: contenido.instruccion_corta,
              recurso_id: contenido.recurso_id,
              recurso_audio_id: contenido.recurso_audio_id,
              datos_extra: contenido.datos_extra
            })));
            if (contentError) throw contentError;
          }
          const preguntas = Array.isArray(paso.preguntas) ? paso.preguntas : [];
          if (preguntas.length > 0) {
            const { error: questionsError } = await supabase.from("pregunta_reflexion").insert(preguntas.map((pregunta: any) => ({
              paso_id: nuevoPaso.id,
              grupo_edad_id: pregunta.grupo_edad_id,
              pregunta: pregunta.pregunta,
              orden: pregunta.orden
            })));
            if (questionsError) throw questionsError;
          }
        }

        for (const actividad of actividadesResult.data ?? []) {
          const { data: nuevaActividad, error } = await supabase.from("actividad").insert({
            tema_id: temaDuplicado.id,
            paso_id: actividad.paso_id ? pasoIdMap.get(actividad.paso_id) ?? null : null,
            grupo_edad_id: actividad.grupo_edad_id,
            tipo_actividad_id: actividad.tipo_actividad_id,
            titulo: actividad.titulo,
            consigna: actividad.consigna,
            retroalimentacion: actividad.retroalimentacion,
            orden: actividad.orden,
            xp_recompensa: actividad.xp_recompensa,
            limite_tiempo_seg: actividad.limite_tiempo_seg,
            dificultad: actividad.dificultad,
            obligatorio: actividad.obligatorio,
            configuracion: actividad.configuracion
          }).select("*").single();
          if (error || !nuevaActividad) throw error;
          const opciones = Array.isArray(actividad.opciones) ? actividad.opciones : [];
          if (opciones.length > 0) {
            const { error: optionsError } = await supabase.from("opcion_actividad").insert(opciones.map((opcion: any) => ({
              actividad_id: nuevaActividad.id,
              etiqueta: opcion.etiqueta,
              texto: opcion.texto,
              correcta: opcion.correcta,
              orden: opcion.orden,
              retroalimentacion: opcion.retroalimentacion
            })));
            if (optionsError) throw optionsError;
          }
        }
      } catch (error) {
        await supabase.from("tema").delete().eq("id", temaDuplicado.id);
        throw error;
      }

      await registrarAuditoria({ actorId: user.id, accion: "duplicar", tipoEntidad: "tema", entidadId: temaDuplicado.id, despues: { origen_id: temaId } });
      return this.obtenerTema(temaDuplicado.id);
    },

    async listarUsuarios(params: { q?: string; rol?: string; limit: number; offset: number }) {
      const condiciones = [] as Array<ReturnType<typeof eq> | ReturnType<typeof or>>;
      if (params.q) condiciones.push(or(ilike(schema.usuarioApp.nombreVisible, `%${params.q}%`), ilike(schema.usuarioApp.correo, `%${params.q}%`))!);
      if (params.rol) condiciones.push(eq(schema.usuarioApp.rol, params.rol as Database["public"]["Enums"]["rol_usuario"]));
      const whereClause = condiciones.length > 0 ? and(...condiciones) : undefined;
      const clienteDrizzle = requerirDrizzle();
      const usuarios = await clienteDrizzle.select({ usuario: schema.usuarioApp, perfil: schema.perfil }).from(schema.usuarioApp).leftJoin(schema.perfil, eq(schema.usuarioApp.id, schema.perfil.usuarioId)).where(whereClause).orderBy(desc(schema.usuarioApp.creadoEn)).limit(params.limit).offset(params.offset);
      const [countRow] = await clienteDrizzle.select({ total: sql<number>`count(*)` }).from(schema.usuarioApp).where(whereClause);
      return { usuarios: usuarios.map((fila) => ({ id: fila.usuario.id, rol: fila.usuario.rol, proveedor: fila.usuario.proveedor, nombre_visible: fila.usuario.nombreVisible, correo: fila.usuario.correo, activo: fila.usuario.activo, creado_en: fila.usuario.creadoEn.toISOString(), actualizado_en: fila.usuario.actualizadoEn.toISOString(), ultimo_login_en: fila.usuario.ultimoLoginEn ? fila.usuario.ultimoLoginEn.toISOString() : null, perfil: fila.perfil })), total: Number(countRow?.total ?? 0) };
    },

    async obtenerUsuario(usuarioId: string) {
      const clienteDrizzle = requerirDrizzle();
      const [usuario] = await clienteDrizzle.select({ usuario: schema.usuarioApp, perfil: schema.perfil }).from(schema.usuarioApp).leftJoin(schema.perfil, eq(schema.usuarioApp.id, schema.perfil.usuarioId)).where(eq(schema.usuarioApp.id, usuarioId)).limit(1);
      if (!usuario) throw new NotFoundError("Usuario no encontrado");
      return { id: usuario.usuario.id, rol: usuario.usuario.rol, proveedor: usuario.usuario.proveedor, nombre_visible: usuario.usuario.nombreVisible, correo: usuario.usuario.correo, activo: usuario.usuario.activo, creado_en: usuario.usuario.creadoEn.toISOString(), actualizado_en: usuario.usuario.actualizadoEn.toISOString(), ultimo_login_en: usuario.usuario.ultimoLoginEn ? usuario.usuario.ultimoLoginEn.toISOString() : null, perfil: usuario.perfil };
    },

    async actualizarUsuario(usuarioId: string, body: UpdateUserInput) {
      const clienteDrizzle = requerirDrizzle();
      const [existing] = await clienteDrizzle.select({ id: schema.usuarioApp.id }).from(schema.usuarioApp).where(eq(schema.usuarioApp.id, usuarioId)).limit(1); if (!existing) throw new NotFoundError("Usuario no encontrado");
      await clienteDrizzle.update(schema.usuarioApp).set({ ...(body.rol !== undefined ? { rol: body.rol } : {}), ...(body.nombre_visible !== undefined ? { nombreVisible: body.nombre_visible } : {}), actualizadoEn: new Date() }).where(eq(schema.usuarioApp.id, usuarioId));
      return this.obtenerUsuario(usuarioId);
    },

    async eliminarUsuario(usuarioId: string) {
      const clienteDrizzle = requerirDrizzle();
      const [existing] = await clienteDrizzle.select({ id: schema.usuarioApp.id }).from(schema.usuarioApp).where(eq(schema.usuarioApp.id, usuarioId)).limit(1); if (!existing) throw new NotFoundError("Usuario no encontrado");
      await clienteDrizzle.update(schema.usuarioApp).set({ activo: false, actualizadoEn: new Date() }).where(eq(schema.usuarioApp.id, usuarioId));
      return { eliminado: true };
    },

    async listarSendas() {
      const clienteDrizzle = requerirDrizzle();
      return clienteDrizzle
        .select()
        .from(schema.senda)
        .orderBy(asc(schema.senda.orden));
    },

    async crearSenda(body: CreateSendaInput) {
      const clienteDrizzle = requerirDrizzle();
      const [senda] = await clienteDrizzle
        .insert(schema.senda)
        .values({
          codigo: body.codigo,
          nombre: body.nombre,
          descripcion: body.descripcion ?? null,
          colorHex: body.color_hex,
          nombreIcono: body.nombre_icono ?? null,
          imagenRecursoId: body.imagen_recurso_id ?? null,
          orden: body.orden,
          activo: body.activo
        })
        .returning();
      return senda;
    },

    async obtenerSenda(sendaId: string) {
      const clienteDrizzle = requerirDrizzle();
      const [senda] = await clienteDrizzle
        .select()
        .from(schema.senda)
        .where(eq(schema.senda.id, sendaId))
        .limit(1);
      if (!senda) throw new NotFoundError("Senda no encontrada");
      return senda;
    },

    async actualizarSenda(sendaId: string, body: UpdateSendaInput) {
      const clienteDrizzle = requerirDrizzle();
      const updateData: Partial<typeof schema.senda.$inferInsert> = {};
      if (body.codigo !== undefined) updateData.codigo = body.codigo;
      if (body.nombre !== undefined) updateData.nombre = body.nombre;
      if (body.descripcion !== undefined) updateData.descripcion = body.descripcion;
      if (body.color_hex !== undefined) updateData.colorHex = body.color_hex;
      if (body.nombre_icono !== undefined) updateData.nombreIcono = body.nombre_icono;
      if (body.imagen_recurso_id !== undefined) updateData.imagenRecursoId = body.imagen_recurso_id;
      if (body.orden !== undefined) updateData.orden = body.orden;
      if (body.activo !== undefined) updateData.activo = body.activo;

      const [senda] = await clienteDrizzle
        .update(schema.senda)
        .set(updateData)
        .where(eq(schema.senda.id, sendaId))
        .returning();
      if (!senda) throw new NotFoundError("Senda no encontrada");
      return senda;
    },

    async actualizarGrupoEdad(grupoId: string, body: UpdateGrupoEdadInput) {
      if (!drizzle) {
        const updateSupabase: {
          nombre?: string;
          descripcion?: string | null;
          edad_minima?: number;
          edad_maxima?: number;
        } = {};
        if (body.nombre !== undefined) updateSupabase.nombre = body.nombre;
        if (body.descripcion !== undefined) updateSupabase.descripcion = body.descripcion;
        if (body.edad_minima !== undefined) updateSupabase.edad_minima = body.edad_minima;
        if (body.edad_maxima !== undefined) updateSupabase.edad_maxima = body.edad_maxima;

        const { data: grupo, error } = await supabase
          .from("grupo_edad")
          .update(updateSupabase)
          .eq("id", grupoId)
          .select("id, codigo, nombre, descripcion, edad_minima, edad_maxima, orden")
          .maybeSingle();
        if (error) throw error;
        if (!grupo) throw new NotFoundError("Franja de edad no encontrada");
        return grupo;
      }

      const clienteDrizzle = requerirDrizzle();
      const updateData: Partial<typeof schema.grupoEdad.$inferInsert> = {};
      if (body.nombre !== undefined) updateData.nombre = body.nombre;
      if (body.descripcion !== undefined) updateData.descripcion = body.descripcion;
      if (body.edad_minima !== undefined) updateData.edadMinima = body.edad_minima;
      if (body.edad_maxima !== undefined) updateData.edadMaxima = body.edad_maxima;

      const [grupo] = await clienteDrizzle
        .update(schema.grupoEdad)
        .set(updateData)
        .where(eq(schema.grupoEdad.id, grupoId))
        .returning();
      if (!grupo) throw new NotFoundError("Franja de edad no encontrada");
      return {
        id: grupo.id,
        codigo: grupo.codigo,
        nombre: grupo.nombre,
        descripcion: grupo.descripcion,
        edad_minima: grupo.edadMinima,
        edad_maxima: grupo.edadMaxima,
        orden: grupo.orden
      };
    }
  };
}
