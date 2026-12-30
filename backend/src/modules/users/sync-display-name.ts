const APODOS_POR_DEFECTO = new Set(["", "semillero", "invitado"]);

export type ClienteAuthAdminSupabase = {
  auth: {
    admin: {
      getUserById: (uid: string) => Promise<{
        data: { user: { user_metadata?: Record<string, unknown> | null } | null } | null;
        error: unknown;
      }>;
      updateUserById: (
        uid: string,
        attributes: { user_metadata: Record<string, unknown> }
      ) => Promise<{
        data: unknown;
        error: unknown;
      }>;
    };
  };
};

export function esApodoSincronizable(apodo: string | null | undefined): apodo is string {
  const limpio = (apodo ?? "").trim();
  return limpio.length > 0 && !APODOS_POR_DEFECTO.has(limpio.toLowerCase());
}

/**
 * Construye el objeto user_metadata preservando todas las claves existentes
 * (avatar_url, email_verified, iss, provider_id, etc.), respaldando el nombre
 * original del proveedor OAuth como `provider_full_name` la primera vez y
 * sincronizando los campos que lee Supabase Auth para `Display name`.
 *
 * Nunca almacena edad numérica ni fecha de nacimiento (RS-03).
 */
export function construirMetadataDisplayName(
  metadataActual: Record<string, unknown> | null | undefined,
  apodo: string
): Record<string, unknown> {
  const apodoLimpio = apodo.trim();
  const base: Record<string, unknown> =
    metadataActual && typeof metadataActual === "object" ? { ...metadataActual } : {};

  // Garantizar cumplimiento RS-03: jamás persistir edad ni fecha de nacimiento.
  delete base.edad;
  delete base.fecha_nacimiento;

  const nombreOriginalProveedor =
    typeof base.full_name === "string" && base.full_name.trim()
      ? base.full_name.trim()
      : typeof base.name === "string" && base.name.trim()
        ? base.name.trim()
        : null;

  const yaTieneRespaldo =
    typeof base.provider_full_name === "string" && base.provider_full_name.trim().length > 0;

  if (!yaTieneRespaldo && nombreOriginalProveedor && nombreOriginalProveedor !== apodoLimpio) {
    base.provider_full_name = nombreOriginalProveedor;
  }

  return {
    ...base,
    full_name: apodoLimpio,
    name: apodoLimpio,
    display_name: apodoLimpio,
    apodo: apodoLimpio
  };
}

export type SincronizarDisplayNameParams = {
  supabaseAdmin: ClienteAuthAdminSupabase | null | undefined;
  idExterno: string | null | undefined;
  apodo: string | null | undefined;
  logger?: Pick<Console, "warn">;
};

export type ResultadoSyncDisplayName = {
  sincronizado: boolean;
  motivo?: "omitido" | "error";
};

export async function sincronizarDisplayNameSupabase({
  supabaseAdmin,
  idExterno,
  apodo,
  logger = console
}: SincronizarDisplayNameParams): Promise<ResultadoSyncDisplayName> {
  if (!supabaseAdmin || !idExterno || !esApodoSincronizable(apodo)) {
    return { sincronizado: false, motivo: "omitido" };
  }

  try {
    const { data, error: getError } = await supabaseAdmin.auth.admin.getUserById(idExterno);
    if (getError || !data?.user) {
      logger.warn("[users] No se pudo leer user_metadata en Supabase Auth para sincronizar Display name:", getError);
      return { sincronizado: false, motivo: "error" };
    }

    const userMetadata = construirMetadataDisplayName(data.user.user_metadata, apodo);
    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(idExterno, {
      user_metadata: userMetadata
    });

    if (updateError) {
      logger.warn("[users] No se pudo actualizar Display name en Supabase Auth:", updateError);
      return { sincronizado: false, motivo: "error" };
    }

    return { sincronizado: true };
  } catch (error) {
    logger.warn("[users] Error no bloqueante sincronizando Display name en Supabase Auth:", error);
    return { sincronizado: false, motivo: "error" };
  }
}
