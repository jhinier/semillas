import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../db/database.types";
import type { DbClient } from "../../db/client";
import { BadRequestError, NotFoundError } from "../../shared/errors/http-error";
import type {
  BulkUserActionInput,
  CreateChildUserInput,
  InviteUserInput,
  UpdateUserInput
} from "./admin.schemas";

type AdminUsersDb = {
  supabase: SupabaseClient<Database>;
  drizzle?: DbClient;
};

type EstadoUsoUsuario = "activo" | "inactivo" | "pendiente" | "bloqueado";

type ListUsersParams = {
  q?: string;
  rol?: string;
  estado?: EstadoUsoUsuario;
  grupoEdadId?: string;
  clubId?: string;
  actorId?: string;
  limit: number;
  offset: number;
};

const VENTANA_USO_ACTIVO_MS = 30 * 24 * 60 * 60 * 1000;

type UsuarioFila = Database["public"]["Tables"]["usuario_app"]["Row"];
type PerfilFila = Database["public"]["Tables"]["perfil"]["Row"];
type GrupoEdadFila = Database["public"]["Tables"]["grupo_edad"]["Row"];

type AuthLoginCache = {
  expiraEn: number;
  porIdExterno: Map<string, string>;
  porCorreo: Map<string, string>;
};

let cacheAuthLogins: AuthLoginCache = {
  expiraEn: 0,
  porIdExterno: new Map(),
  porCorreo: new Map()
};

function tokenHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hashSha256(valor: string) {
  const bytes = new TextEncoder().encode(valor);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return tokenHex(new Uint8Array(hash));
}

function elegirFechaMasReciente(fechas: Array<string | null | undefined>): string | null {
  let mejorIso: string | null = null;
  let mejorMs = -Infinity;
  for (const candidata of fechas) {
    if (!candidata) continue;
    const ms = Date.parse(candidata);
    if (!Number.isNaN(ms) && ms > mejorMs) {
      mejorMs = ms;
      mejorIso = new Date(ms).toISOString();
    }
  }
  return mejorIso;
}

function esCuentaRegistrada(usuario: Pick<UsuarioFila, "rol" | "correo">) {
  return usuario.rol !== "invitado" || Boolean(usuario.correo);
}

function resolverEstadoYAccesoUsuario(
  usuario: UsuarioFila,
  authLogins: AuthLoginCache,
  ultimoEventoIso?: string | null,
  actorId?: string
): { estado: EstadoUsoUsuario; ultimoLoginEn: string | null } {
  const loginAuth =
    (usuario.id_externo ? authLogins.porIdExterno.get(usuario.id_externo) : null) ??
    (usuario.correo ? authLogins.porCorreo.get(usuario.correo.toLowerCase()) : null) ??
    null;

  const sesionActualIso = actorId && usuario.id === actorId ? new Date().toISOString() : null;

  const ultimoLoginEn = elegirFechaMasReciente([
    usuario.ultimo_login_en,
    loginAuth,
    ultimoEventoIso,
    sesionActualIso
  ]);

  if (!usuario.activo) {
    return { estado: "bloqueado", ultimoLoginEn };
  }
  if (usuario.proveedor === "correo" && !ultimoLoginEn) {
    return { estado: "pendiente", ultimoLoginEn: null };
  }
  if (!ultimoLoginEn) {
    return { estado: "inactivo", ultimoLoginEn: null };
  }

  const antiguedadMs = Date.now() - Date.parse(ultimoLoginEn);
  if (!Number.isNaN(antiguedadMs) && antiguedadMs <= VENTANA_USO_ACTIVO_MS) {
    return { estado: "activo", ultimoLoginEn };
  }

  return { estado: "inactivo", ultimoLoginEn };
}

function normalizarAvatarPerfil(perfil: PerfilFila | null) {
  if (!perfil) return { avatarUrl: null as string | null, claveAvatar: null as string | null };
  const rawUrl = perfil.url_avatar?.trim() || null;
  const rawClave = perfil.clave_avatar?.trim() || null;
  const esClaveNumerica = rawUrl && /^([1-9]|10)$/.test(rawUrl);
  return {
    avatarUrl: esClaveNumerica ? null : rawUrl,
    claveAvatar: rawClave ?? (esClaveNumerica ? rawUrl : null)
  };
}

export function crearAdminUsersRepository({ supabase }: AdminUsersDb) {
  async function obtenerAuthLogins(): Promise<AuthLoginCache> {
    const ahora = Date.now();
    if (cacheAuthLogins.expiraEn > ahora && cacheAuthLogins.porIdExterno.size > 0) {
      return cacheAuthLogins;
    }
    try {
      const { data, error } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
      if (!error && Array.isArray(data?.users)) {
        const porIdExterno = new Map<string, string>();
        const porCorreo = new Map<string, string>();
        for (const u of data.users) {
          if (u.last_sign_in_at) {
            porIdExterno.set(u.id, u.last_sign_in_at);
            if (u.email) porCorreo.set(u.email.toLowerCase(), u.last_sign_in_at);
          }
        }
        cacheAuthLogins = {
          expiraEn: ahora + 20_000,
          porIdExterno,
          porCorreo
        };
      }
    } catch {
      // En entornos de prueba sin endpoint auth.admin disponible continuar con datos de tabla
    }
    return cacheAuthLogins;
  }

  async function registrarAuditoria(input: {
    actorId: string;
    accion: string;
    entidadId?: string | null;
    antes?: unknown;
    despues?: unknown;
  }) {
    const { error } = await supabase.from("registro_auditoria").insert({
      actor_usuario_id: input.actorId,
      accion: input.accion,
      tipo_entidad: "usuario",
      entidad_id: input.entidadId ?? null,
      datos_antes: (input.antes ?? null) as Database["public"]["Tables"]["registro_auditoria"]["Insert"]["datos_antes"],
      datos_despues: (input.despues ?? null) as Database["public"]["Tables"]["registro_auditoria"]["Insert"]["datos_despues"]
    });
    if (error) console.warn("No se pudo registrar auditoría de usuario", error.message);
  }

  async function cargarCatalogos() {
    const [{ data: gruposEdad }, { data: clubes }, { data: tutores }] = await Promise.all([
      supabase
        .from("grupo_edad")
        .select("id, codigo, nombre, edad_minima, edad_maxima")
        .order("orden", { ascending: true }),
      supabase
        .from("club")
        .select("id, nombre, activo")
        .eq("activo", true)
        .order("nombre", { ascending: true }),
      supabase
        .from("usuario_app")
        .select("id, nombre_visible, correo, rol")
        .in("rol", ["padre", "administrador"])
        .eq("activo", true)
        .order("nombre_visible", { ascending: true })
    ]);

    const tutoresOrdenados = [...(tutores ?? [])].sort((a, b) => {
      if (a.rol === "padre" && b.rol !== "padre") return -1;
      if (a.rol !== "padre" && b.rol === "padre") return 1;
      return a.nombre_visible.localeCompare(b.nombre_visible, "es");
    });

    return {
      grupos_edad: (gruposEdad ?? []).map((grupo) => ({
        id: grupo.id,
        codigo: grupo.codigo,
        nombre: grupo.nombre,
        edad_minima: grupo.edad_minima,
        edad_maxima: grupo.edad_maxima
      })),
      clubes: clubes ?? [],
      tutores: tutoresOrdenados.map((tutor) => ({
        id: tutor.id,
        nombre_visible: tutor.nombre_visible,
        correo: tutor.correo
      }))
    };
  }

  async function enriquecerUsuarios(
    usuariosBase: UsuarioFila[],
    perfilesPorUsuario: Map<string, PerfilFila>,
    gruposPorId: Map<string, GrupoEdadFila>,
    authLogins: AuthLoginCache,
    actorId?: string
  ) {
    const ids = usuariosBase.map((u) => u.id);
    if (ids.length === 0) return [];

    const [{ data: membresiasRaw }, { data: vinculosMenor }, { data: vinculosTutor }, { data: eventosRaw }] =
      await Promise.all([
        supabase
          .from("miembro_club")
          .select("usuario_id, club_id, rol_miembro, unido_en, club:club_id(id, nombre)")
          .in("usuario_id", ids),
        supabase
          .from("vinculo_tutor_menor")
          .select("menor_id, tutor_id, relacion, estado")
          .in("menor_id", ids),
        supabase
          .from("vinculo_tutor_menor")
          .select("menor_id, tutor_id, relacion, estado")
          .in("tutor_id", ids),
        supabase
          .from("evento_progreso")
          .select("usuario_id, xp_otorgada, ocurrido_en_cliente")
          .in("usuario_id", ids)
      ]);

    const membresiasPorUsuario = new Map<
      string,
      Array<{ id: string; nombre: string; rol_miembro: string; unido_en: string }>
    >();

    for (const m of membresiasRaw ?? []) {
      const clubObj = Array.isArray(m.club) ? m.club[0] : m.club;
      if (!clubObj) continue;
      const lista = membresiasPorUsuario.get(m.usuario_id) ?? [];
      lista.push({
        id: clubObj.id,
        nombre: clubObj.nombre,
        rol_miembro: m.rol_miembro,
        unido_en: m.unido_en
      });
      membresiasPorUsuario.set(m.usuario_id, lista);
    }

    const vinculosSetPorUsuario = new Map<string, Set<string>>();
    for (const v of [...(vinculosMenor ?? []), ...(vinculosTutor ?? [])]) {
      const clave = `${v.tutor_id}:${v.menor_id}`;
      const setMenor = vinculosSetPorUsuario.get(v.menor_id) ?? new Set<string>();
      setMenor.add(clave);
      vinculosSetPorUsuario.set(v.menor_id, setMenor);

      const setTutor = vinculosSetPorUsuario.get(v.tutor_id) ?? new Set<string>();
      setTutor.add(clave);
      vinculosSetPorUsuario.set(v.tutor_id, setTutor);
    }

    const progresoPorUsuario = new Map<
      string,
      { xp: number; eventos: number; ultimoEventoEn: string | null }
    >();
    for (const ev of eventosRaw ?? []) {
      const actual = progresoPorUsuario.get(ev.usuario_id) ?? {
        xp: 0,
        eventos: 0,
        ultimoEventoEn: null
      };
      actual.xp += Number(ev.xp_otorgada ?? 0);
      actual.eventos += 1;
      actual.ultimoEventoEn = elegirFechaMasReciente([actual.ultimoEventoEn, ev.ocurrido_en_cliente]);
      progresoPorUsuario.set(ev.usuario_id, actual);
    }

    return usuariosBase.map((usuario) => {
      const perfil = perfilesPorUsuario.get(usuario.id) ?? null;
      const grupoEdad = perfil?.grupo_edad_id ? gruposPorId.get(perfil.grupo_edad_id) ?? null : null;
      const resumenProgreso = progresoPorUsuario.get(usuario.id) ?? {
        xp: 0,
        eventos: 0,
        ultimoEventoEn: null
      };
      const { estado, ultimoLoginEn } = resolverEstadoYAccesoUsuario(
        usuario,
        authLogins,
        resumenProgreso.ultimoEventoEn,
        actorId
      );
      const avatarNorm = normalizarAvatarPerfil(perfil);

      return {
        id: usuario.id,
        rol: usuario.rol,
        proveedor: usuario.proveedor,
        nombre_visible: usuario.nombre_visible,
        correo: usuario.correo,
        activo: usuario.activo,
        estado,
        creado_en: usuario.creado_en,
        actualizado_en: usuario.actualizado_en,
        ultimo_login_en: ultimoLoginEn,
        perfil: perfil
          ? {
              id: perfil.id,
              apodo: perfil.apodo,
              avatar_url: avatarNorm.avatarUrl,
              clave_avatar: avatarNorm.claveAvatar,
              grupo_edad_id: perfil.grupo_edad_id,
              prefiere_audio: perfil.prefiere_audio,
              tamano_texto_preferido: perfil.tamano_texto_preferido
            }
          : null,
        grupo_edad: grupoEdad
          ? {
              id: grupoEdad.id,
              codigo: grupoEdad.codigo,
              nombre: grupoEdad.nombre,
              edad_minima: grupoEdad.edad_minima,
              edad_maxima: grupoEdad.edad_maxima
            }
          : null,
        clubes: membresiasPorUsuario.get(usuario.id) ?? [],
        vinculos_familiares: vinculosSetPorUsuario.get(usuario.id)?.size ?? 0,
        progreso: {
          xp_total: resumenProgreso.xp,
          eventos: resumenProgreso.eventos
        }
      };
    });
  }

  return {
    async listarUsuarios(params: ListUsersParams) {
      const [
        { data: todosUsuarios, error: errUsuarios },
        { data: todosPerfiles },
        { data: gruposEdadRows },
        { data: membresiasClubFiltro },
        { data: ultimosEventosRows },
        authLogins,
        catalogos
      ] = await Promise.all([
        supabase.from("usuario_app").select("*").order("creado_en", { ascending: false }),
        supabase.from("perfil").select("*"),
        supabase.from("grupo_edad").select("*"),
        params.clubId
          ? supabase.from("miembro_club").select("usuario_id").eq("club_id", params.clubId)
          : Promise.resolve({ data: null }),
        supabase.from("evento_progreso").select("usuario_id, ocurrido_en_cliente"),
        obtenerAuthLogins(),
        cargarCatalogos()
      ]);

      if (errUsuarios) throw errUsuarios;

      const listaCompleta = todosUsuarios ?? [];
      const perfilesPorUsuario = new Map<string, PerfilFila>();
      for (const p of todosPerfiles ?? []) {
        perfilesPorUsuario.set(p.usuario_id, p);
      }

      const gruposPorId = new Map<string, GrupoEdadFila>();
      for (const g of gruposEdadRows ?? []) {
        gruposPorId.set(g.id, g);
      }

      const ultimoEventoGlobal = new Map<string, string>();
      for (const ev of ultimosEventosRows ?? []) {
        const previo = ultimoEventoGlobal.get(ev.usuario_id);
        const masReciente = elegirFechaMasReciente([previo, ev.ocurrido_en_cliente]);
        if (masReciente) ultimoEventoGlobal.set(ev.usuario_id, masReciente);
      }

      // Calcular métricas globales reales sobre toda la base
      let totalActivos = 0;
      let totalInactivos = 0;
      let totalPendientes = 0;
      let totalBloqueados = 0;
      let totalAdministradores = 0;
      let totalPadres = 0;
      let totalEstudiantes = 0;
      let totalRegistrados = 0;
      let totalInvitados = 0;

      const estadoCalculadoPorId = new Map<string, EstadoUsoUsuario>();
      const ultimoAccesoCalculadoPorId = new Map<string, number>();

      for (const u of listaCompleta) {
        const { estado, ultimoLoginEn } = resolverEstadoYAccesoUsuario(
          u,
          authLogins,
          ultimoEventoGlobal.get(u.id) ?? null,
          params.actorId
        );
        estadoCalculadoPorId.set(u.id, estado);
        if (ultimoLoginEn) {
          const ts = Date.parse(ultimoLoginEn);
          if (!Number.isNaN(ts)) ultimoAccesoCalculadoPorId.set(u.id, ts);
        }

        if (estado === "activo") totalActivos += 1;
        else if (estado === "inactivo") totalInactivos += 1;
        else if (estado === "pendiente") totalPendientes += 1;
        else if (estado === "bloqueado") totalBloqueados += 1;

        if (u.rol === "administrador") totalAdministradores += 1;
        else if (u.rol === "padre") totalPadres += 1;
        else if (u.rol === "usuario") totalEstudiantes += 1;

        if (esCuentaRegistrada(u)) totalRegistrados += 1;
        else totalInvitados += 1;
      }

      const resumen = {
        total: listaCompleta.length,
        registrados: totalRegistrados,
        invitados: totalInvitados,
        activos: totalActivos,
        inactivos: totalInactivos,
        pendientes: totalPendientes,
        bloqueados: totalBloqueados,
        administradores: totalAdministradores,
        estudiantes: totalEstudiantes,
        padres: totalPadres
      };

      const idsClubPermitidos = params.clubId
        ? new Set((membresiasClubFiltro ?? []).map((m) => m.usuario_id))
        : null;

      const busqueda = params.q?.trim().toLowerCase() ?? "";

      const filtrados = listaCompleta.filter((u) => {
        const perfil = perfilesPorUsuario.get(u.id);
        if (params.grupoEdadId && perfil?.grupo_edad_id !== params.grupoEdadId) {
          return false;
        }
        if (idsClubPermitidos && !idsClubPermitidos.has(u.id)) {
          return false;
        }
        if (params.rol === "registrados") {
          if (!esCuentaRegistrada(u)) return false;
        } else if (params.rol === "invitado") {
          if (u.rol !== "invitado") return false;
        } else if (params.rol) {
          if (u.rol !== params.rol) return false;
        }
        if (params.estado) {
          if (estadoCalculadoPorId.get(u.id) !== params.estado) return false;
        }
        if (busqueda) {
          const coincideNombre = u.nombre_visible.toLowerCase().includes(busqueda);
          const coincideCorreo = (u.correo ?? "").toLowerCase().includes(busqueda);
          const coincideApodo = (perfil?.apodo ?? "").toLowerCase().includes(busqueda);
          if (!coincideNombre && !coincideCorreo && !coincideApodo) return false;
        }
        return true;
      });

      // Priorizar cuentas reales registradas arriba para que los invitados anónimos no oculten el directorio real
      const prioridadEstado: Record<EstadoUsoUsuario, number> = {
        activo: 0,
        pendiente: 1,
        inactivo: 2,
        bloqueado: 3
      };

      // Priorizar cuentas registradas y usuarios con uso real reciente arriba
      filtrados.sort((a, b) => {
        const regA = esCuentaRegistrada(a) ? 1 : 0;
        const regB = esCuentaRegistrada(b) ? 1 : 0;
        if (regA !== regB) return regB - regA;

        const estA = prioridadEstado[estadoCalculadoPorId.get(a.id) ?? "inactivo"];
        const estB = prioridadEstado[estadoCalculadoPorId.get(b.id) ?? "inactivo"];
        if (estA !== estB) return estA - estB;

        const usoA = ultimoAccesoCalculadoPorId.get(a.id) ?? 0;
        const usoB = ultimoAccesoCalculadoPorId.get(b.id) ?? 0;
        if (usoA !== usoB) return usoB - usoA;

        return Date.parse(b.creado_en) - Date.parse(a.creado_en);
      });

      const pagina = filtrados.slice(params.offset, params.offset + params.limit);
      const usuariosEnriquecidos = await enriquecerUsuarios(
        pagina,
        perfilesPorUsuario,
        gruposPorId,
        authLogins,
        params.actorId
      );

      return {
        usuarios: usuariosEnriquecidos,
        total: filtrados.length,
        resumen,
        catalogos
      };
    },

    async obtenerUsuario(usuarioId: string, actorId?: string) {
      const { data: baseUsuario, error: errBase } = await supabase
        .from("usuario_app")
        .select("*")
        .eq("id", usuarioId)
        .maybeSingle();

      if (errBase) throw errBase;
      if (!baseUsuario) throw new NotFoundError("Usuario no encontrado");

      const [
        { data: perfilRow },
        { data: gruposRows },
        authLogins,
        { data: membresiasRaw },
        { data: vinculosMenor },
        { data: vinculosTutor },
        { data: temasProgreso },
        { data: actividadesProgreso },
        { data: eventosRecientes },
        { data: auditoriaRows }
      ] = await Promise.all([
        supabase.from("perfil").select("*").eq("usuario_id", usuarioId).maybeSingle(),
        supabase.from("grupo_edad").select("*"),
        obtenerAuthLogins(),
        supabase
          .from("miembro_club")
          .select("club_id, rol_miembro, unido_en, club:club_id(id, nombre)")
          .eq("usuario_id", usuarioId),
        supabase.from("vinculo_tutor_menor").select("*").eq("menor_id", usuarioId),
        supabase.from("vinculo_tutor_menor").select("*").eq("tutor_id", usuarioId),
        supabase.from("progreso_tema_usuario").select("estado").eq("usuario_id", usuarioId),
        supabase
          .from("progreso_actividad_usuario")
          .select("completado, intentos")
          .eq("usuario_id", usuarioId),
        supabase
          .from("evento_progreso")
          .select("id, tipo_evento, tema_id, actividad_id, puntaje, correcta, xp_otorgada, ocurrido_en_cliente")
          .eq("usuario_id", usuarioId)
          .order("ocurrido_en_cliente", { ascending: false })
          .limit(20),
        supabase
          .from("registro_auditoria")
          .select("id, accion, datos_antes, datos_despues, actor_usuario_id, creado_en")
          .eq("entidad_id", usuarioId)
          .order("creado_en", { ascending: false })
          .limit(20)
      ]);

      const perfilesMap = new Map<string, PerfilFila>();
      if (perfilRow) perfilesMap.set(usuarioId, perfilRow);
      const gruposMap = new Map<string, GrupoEdadFila>();
      for (const g of gruposRows ?? []) gruposMap.set(g.id, g);

      const [usuario] = await enriquecerUsuarios([baseUsuario], perfilesMap, gruposMap, authLogins, actorId);

      const todosVinculosMap = new Map<
        string,
        Database["public"]["Tables"]["vinculo_tutor_menor"]["Row"]
      >();
      for (const v of [...(vinculosMenor ?? []), ...(vinculosTutor ?? [])]) {
        todosVinculosMap.set(v.id, v);
      }
      const vinculos = [...todosVinculosMap.values()];

      const idsRelacionados = [
        ...new Set(
          vinculos
            .flatMap((v) => [v.menor_id, v.tutor_id])
            .filter((id) => id !== usuarioId)
        )
      ];

      const { data: relacionados } = idsRelacionados.length
        ? await supabase
            .from("usuario_app")
            .select("id, nombre_visible, correo")
            .in("id", idsRelacionados)
        : { data: [] as Array<{ id: string; nombre_visible: string; correo: string | null }> };

      const relacionadosPorId = new Map((relacionados ?? []).map((item) => [item.id, item]));

      const listaTemas = temasProgreso ?? [];
      const listaActividades = actividadesProgreso ?? [];

      return {
        ...usuario!,
        clubes: (membresiasRaw ?? [])
          .map((m) => {
            const clubObj = Array.isArray(m.club) ? m.club[0] : m.club;
            if (!clubObj) return null;
            return {
              id: clubObj.id,
              nombre: clubObj.nombre,
              rol_miembro: m.rol_miembro,
              unido_en: m.unido_en
            };
          })
          .filter((item): item is NonNullable<typeof item> => item !== null),
        vinculos: vinculos.map((vinculo) => {
          const esMenor = vinculo.menor_id === usuarioId;
          const contraparteId = esMenor ? vinculo.tutor_id : vinculo.menor_id;
          const contraparte = relacionadosPorId.get(contraparteId);
          return {
            id: vinculo.id,
            tipo: (esMenor ? "tutor" : "menor") as "tutor" | "menor",
            relacion: vinculo.relacion,
            estado: vinculo.estado,
            aceptado_en: vinculo.aceptado_en ?? null,
            usuario: {
              id: contraparteId,
              nombre_visible: contraparte?.nombre_visible ?? "Usuario",
              correo: contraparte?.correo ?? null
            }
          };
        }),
        estadisticas: {
          temas_total: listaTemas.length,
          temas_completados: listaTemas.filter((t) => t.estado === "completado").length,
          actividades_total: listaActividades.length,
          actividades_completadas: listaActividades.filter((a) => a.completado).length,
          intentos: listaActividades.reduce((acc, a) => acc + Number(a.intentos ?? 0), 0),
          xp_total: usuario?.progreso.xp_total ?? 0
        },
        actividad_reciente: (eventosRecientes ?? []).map((evento) => ({
          id: evento.id,
          tipo: evento.tipo_evento,
          tema_id: evento.tema_id,
          actividad_id: evento.actividad_id,
          puntaje: evento.puntaje,
          correcta: evento.correcta,
          xp_otorgada: evento.xp_otorgada,
          ocurrido_en: evento.ocurrido_en_cliente
        })),
        auditoria: (auditoriaRows ?? []).map((evento) => ({
          id: evento.id,
          accion: evento.accion,
          datos_antes: evento.datos_antes,
          datos_despues: evento.datos_despues,
          actor_usuario_id: evento.actor_usuario_id,
          creado_en: evento.creado_en
        }))
      };
    },

    async actualizarUsuario(usuarioId: string, body: UpdateUserInput, actorId: string) {
      if (
        usuarioId === actorId &&
        (body.activo === false || (body.rol && body.rol !== "administrador"))
      ) {
        throw new BadRequestError(
          "No puedes desactivar ni retirar tu propio rol de administrador"
        );
      }

      const { data: existente, error: errExistente } = await supabase
        .from("usuario_app")
        .select("*")
        .eq("id", usuarioId)
        .maybeSingle();

      if (errExistente) throw errExistente;
      if (!existente) throw new NotFoundError("Usuario no encontrado");

      const ahoraIso = new Date().toISOString();
      const cambiosUsuario: Database["public"]["Tables"]["usuario_app"]["Update"] = {
        actualizado_en: ahoraIso
      };
      if (body.rol !== undefined) cambiosUsuario.rol = body.rol;
      if (body.nombre_visible !== undefined) cambiosUsuario.nombre_visible = body.nombre_visible;
      if (body.activo !== undefined) cambiosUsuario.activo = body.activo;

      const { error: errUpdateUser } = await supabase
        .from("usuario_app")
        .update(cambiosUsuario)
        .eq("id", usuarioId);
      if (errUpdateUser) throw errUpdateUser;

      if (
        body.apodo !== undefined ||
        body.grupo_edad_id !== undefined ||
        body.avatar_url !== undefined ||
        body.clave_avatar !== undefined ||
        body.prefiere_audio !== undefined ||
        body.tamano_texto_preferido !== undefined
      ) {
        const { data: perfilActual } = await supabase
          .from("perfil")
          .select("*")
          .eq("usuario_id", usuarioId)
          .maybeSingle();

        const normActual = normalizarAvatarPerfil(perfilActual ?? null);
        const nuevaClaveAvatar =
          body.clave_avatar === undefined ? normActual.claveAvatar : body.clave_avatar;
        const nuevaUrlAvatar =
          body.avatar_url !== undefined
            ? body.avatar_url
            : body.clave_avatar !== undefined
              ? null
              : normActual.avatarUrl;

        const datosPerfil = {
          apodo: body.apodo ?? perfilActual?.apodo ?? body.nombre_visible ?? existente.nombre_visible,
          grupo_edad_id:
            body.grupo_edad_id === undefined
              ? perfilActual?.grupo_edad_id ?? null
              : body.grupo_edad_id,
          url_avatar: nuevaUrlAvatar,
          clave_avatar: nuevaClaveAvatar,
          prefiere_audio: body.prefiere_audio ?? perfilActual?.prefiere_audio ?? false,
          tamano_texto_preferido:
            body.tamano_texto_preferido ?? perfilActual?.tamano_texto_preferido ?? "mediano",
          actualizado_en: ahoraIso
        };

        const respuestaPerfil = perfilActual
          ? await supabase.from("perfil").update(datosPerfil).eq("usuario_id", usuarioId)
          : await supabase.from("perfil").insert({ usuario_id: usuarioId, ...datosPerfil });
        if (respuestaPerfil.error) throw respuestaPerfil.error;
      }

      if (body.club_ids !== undefined) {
        const { error: errDelClubes } = await supabase
          .from("miembro_club")
          .delete()
          .eq("usuario_id", usuarioId);
        if (errDelClubes) throw errDelClubes;

        if (body.club_ids.length > 0) {
          const { error: errInsClubes } = await supabase.from("miembro_club").insert(
            body.club_ids.map((clubId) => ({
              usuario_id: usuarioId,
              club_id: clubId,
              rol_miembro: "miembro" as const
            }))
          );
          if (errInsClubes) throw errInsClubes;
        }
      }

      await registrarAuditoria({
        actorId,
        accion: "actualizar",
        entidadId: usuarioId,
        antes: {
          rol: existente.rol,
          nombre_visible: existente.nombre_visible,
          activo: existente.activo
        },
        despues: body
      });

      return this.obtenerUsuario(usuarioId);
    },

    async invitarUsuario(body: InviteUserInput, actorId: string) {
      const { data, error } = await supabase.auth.admin.inviteUserByEmail(body.correo, {
        data: {
          nombre_visible: body.nombre_visible,
          rol: body.rol
        },
        ...(body.redirect_to ? { redirectTo: body.redirect_to } : {})
      });
      if (error || !data.user) {
        throw new BadRequestError(error?.message ?? "No se pudo enviar la invitación");
      }

      cacheAuthLogins.expiraEn = 0;
      const authUser = data.user;
      const { error: userError } = await supabase.from("usuario_app").upsert(
        {
          id: authUser.id,
          correo: body.correo,
          id_externo: authUser.id,
          nombre_visible: body.nombre_visible,
          proveedor: "correo",
          rol: body.rol,
          activo: true,
          actualizado_en: new Date().toISOString()
        },
        { onConflict: "id" }
      );
      if (userError) throw userError;

      if (body.apodo || body.grupo_edad_id || body.clave_avatar) {
        const { data: perfilActual } = await supabase
          .from("perfil")
          .select("id")
          .eq("usuario_id", authUser.id)
          .maybeSingle();

        const perfil = {
          apodo: body.apodo ?? body.nombre_visible,
          grupo_edad_id: body.grupo_edad_id ?? null,
          clave_avatar: body.clave_avatar ?? "1",
          actualizado_en: new Date().toISOString()
        };
        const respuesta = perfilActual
          ? await supabase.from("perfil").update(perfil).eq("usuario_id", authUser.id)
          : await supabase.from("perfil").insert({ usuario_id: authUser.id, ...perfil });
        if (respuesta.error) throw respuesta.error;
      }

      if (body.club_id) {
        const { error: clubError } = await supabase.from("miembro_club").insert({
          usuario_id: authUser.id,
          club_id: body.club_id,
          rol_miembro: "miembro"
        });
        if (clubError) throw clubError;
      }

      await registrarAuditoria({
        actorId,
        accion: "invitar",
        entidadId: authUser.id,
        despues: { correo: body.correo, rol: body.rol }
      });

      return this.obtenerUsuario(authUser.id);
    },

    async crearMenor(body: CreateChildUserInput, actorId: string) {
      const usuarioId = crypto.randomUUID();
      const token = tokenHex(crypto.getRandomValues(new Uint8Array(32)));
      const tokenHash = await hashSha256(token);

      const { error: userError } = await supabase.from("usuario_app").insert({
        id: usuarioId,
        correo: null,
        id_externo: null,
        token_invitado_hash: tokenHash,
        nombre_visible: body.nombre_visible,
        proveedor: "invitado",
        rol: "usuario",
        activo: true
      });
      if (userError) throw userError;

      try {
        const { error: profileError } = await supabase.from("perfil").insert({
          usuario_id: usuarioId,
          apodo: body.apodo,
          grupo_edad_id: body.grupo_edad_id,
          clave_avatar: body.clave_avatar ?? "1",
          prefiere_audio: body.prefiere_audio ?? false,
          tamano_texto_preferido: body.tamano_texto_preferido ?? "mediano"
        });
        if (profileError) throw profileError;

        if (body.tutor_id) {
          const { error: linkError } = await supabase.from("vinculo_tutor_menor").insert({
            menor_id: usuarioId,
            tutor_id: body.tutor_id,
            relacion: body.relacion ?? "representante",
            estado: "aceptado",
            aceptado_en: new Date().toISOString()
          });
          if (linkError) throw linkError;
        }

        if (body.club_id) {
          const { error: clubError } = await supabase.from("miembro_club").insert({
            usuario_id: usuarioId,
            club_id: body.club_id,
            rol_miembro: "miembro"
          });
          if (clubError) throw clubError;
        }
      } catch (error) {
        await supabase.from("usuario_app").delete().eq("id", usuarioId);
        throw error;
      }

      await registrarAuditoria({
        actorId,
        accion: "crear_menor",
        entidadId: usuarioId,
        despues: {
          nombre_visible: body.nombre_visible,
          grupo_edad_id: body.grupo_edad_id,
          tutor_id: body.tutor_id ?? null
        }
      });

      return {
        usuario: await this.obtenerUsuario(usuarioId),
        credencial_temporal: {
          usuario_id: usuarioId,
          token
        }
      };
    },

    async accionMasiva(body: BulkUserActionInput, actorId: string) {
      if (body.usuario_ids.includes(actorId) && body.accion === "desactivar") {
        throw new BadRequestError("No puedes desactivar tu propia cuenta");
      }

      const activo = body.accion === "activar";
      const { error } = await supabase
        .from("usuario_app")
        .update({ activo, actualizado_en: new Date().toISOString() })
        .in("id", body.usuario_ids);
      if (error) throw error;

      await registrarAuditoria({
        actorId,
        accion: `${body.accion}_masivo`,
        despues: { usuario_ids: body.usuario_ids }
      });

      return { actualizados: body.usuario_ids.length };
    },

    async eliminarUsuario(usuarioId: string, actorId: string) {
      if (usuarioId === actorId) {
        throw new BadRequestError("No puedes desactivar tu propia cuenta");
      }

      const { data: base, error: errBase } = await supabase
        .from("usuario_app")
        .select("id, activo")
        .eq("id", usuarioId)
        .maybeSingle();
      if (errBase) throw errBase;
      if (!base) throw new NotFoundError("Usuario no encontrado");

      const { error } = await supabase
        .from("usuario_app")
        .update({ activo: false, actualizado_en: new Date().toISOString() })
        .eq("id", usuarioId);
      if (error) throw error;

      await registrarAuditoria({
        actorId,
        accion: "desactivar",
        entidadId: usuarioId,
        antes: { activo: base.activo },
        despues: { activo: false }
      });
      return { desactivado: true };
    }
  };
}

export type AdminUsersRepository = ReturnType<typeof crearAdminUsersRepository>;
