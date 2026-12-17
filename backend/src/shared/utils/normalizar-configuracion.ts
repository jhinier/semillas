/**
 * Normaliza `actividad.configuracion` garantizando un objeto plano,
 * incluso cuando filas heredadas en Supabase guardan JSON doblemente serializado como cadena.
 */
export function normalizarConfiguracionActividad(raw: unknown): Record<string, unknown> {
  let valor: unknown = raw;
  for (let intento = 0; intento < 2 && typeof valor === "string"; intento++) {
    const recortado = valor.trim();
    if (!recortado) return {};
    try {
      valor = JSON.parse(recortado);
    } catch {
      return {};
    }
  }
  if (valor && typeof valor === "object" && !Array.isArray(valor)) {
    return valor as Record<string, unknown>;
  }
  return {};
}

const SUPABASE_STORAGE_URL_REGEX =
  /\/storage\/v1\/object\/(?:sign|public)\/([^/?#]+)\/([^?#]+)/i;

/**
 * Extrae bucket y clave de almacenamiento desde una URL de Supabase Storage
 * (firmada o pública) para rehidratar referencias expiradas a `/media/:id/url`.
 */
export function extraerClaveStorageDesdeUrl(
  url: unknown,
): { bucket: string; clave: string } | null {
  if (typeof url !== "string") return null;
  const match = url.trim().match(SUPABASE_STORAGE_URL_REGEX);
  if (!match?.[1] || !match?.[2]) return null;
  const bucket = decodeURIComponent(match[1]).trim();
  let clave: string;
  try {
    clave = decodeURIComponent(match[2]).trim().replace(/^\/+/, "");
  } catch {
    clave = match[2].trim().replace(/^\/+/, "");
  }
  if (!bucket || !clave) return null;
  return { bucket, clave };
}

export function normalizarClaveStorage(clave: string, bucket = "media"): string {
  let limpia = clave.trim().replace(/^\/+/, "");
  if (limpia.startsWith(`${bucket}/`)) {
    limpia = limpia.slice(bucket.length + 1);
  }
  return limpia;
}

const CAMPOS_MEDIA_ACTIVIDAD = [
  "imagen",
  "imagen_url",
  "audio_url",
  "video_url",
  "cancion_url",
  "imagen_apoyo",
] as const;

type StorageLookupDb = {
  from: (table: string) => any;
  storage?: {
    from: (bucket: string) => {
      createSignedUrl: (
        path: string,
        expiresIn: number,
      ) => Promise<{ data?: { signedUrl?: string } | null; error?: unknown }>;
    };
  };
};

/**
 * Rehidrata configuraciones de actividades que guardaron URLs firmadas expiradas
 * o públicas del bucket privado `media` sin `*_recurso_id`, convirtiéndolas en
 * referencias estables `/media/<id>/url` + `<campo>_recurso_id` (o firmando como respaldo).
 */
export async function rehidratarReferenciasMultimediaActividades<
  T extends { configuracion?: unknown },
>(db: StorageLookupDb, actividades: T[]): Promise<T[]> {
  if (!actividades.length) return actividades;

  const clavesPendientes = new Set<string>();
  const configs = actividades.map((act) => normalizarConfiguracionActividad(act.configuracion));

  for (const cfg of configs) {
    for (const campo of CAMPOS_MEDIA_ACTIVIDAD) {
      const info = extraerClaveStorageDesdeUrl(cfg[campo]);
      if (!info) continue;
      const claveNorm = normalizarClaveStorage(info.clave, info.bucket);
      clavesPendientes.add(info.clave);
      clavesPendientes.add(claveNorm);
      clavesPendientes.add(`${info.bucket}/${claveNorm}`);
    }
  }

  if (clavesPendientes.size === 0) {
    return actividades.map((act, idx) => ({ ...act, configuracion: configs[idx]! }));
  }

  const porClave = new Map<string, string>();
  try {
    const { data: recursos } = await db
      .from("recurso_multimedia")
      .select("id, bucket_almacenamiento, clave_almacenamiento")
      .in("clave_almacenamiento", Array.from(clavesPendientes))
      .eq("activo", true);

    for (const r of (recursos ?? []) as Array<{
      id: string;
      bucket_almacenamiento?: string | null;
      clave_almacenamiento?: string | null;
    }>) {
      if (!r?.id || !r.clave_almacenamiento) continue;
      const bucket = r.bucket_almacenamiento || "media";
      const norm = normalizarClaveStorage(r.clave_almacenamiento, bucket);
      porClave.set(r.clave_almacenamiento, r.id);
      porClave.set(norm, r.id);
      porClave.set(`${bucket}/${norm}`, r.id);
    }
  } catch {
    // Continuar con firma directa si la consulta auxiliar falla
  }

  return Promise.all(
    actividades.map(async (act, idx) => {
      const cfg = { ...configs[idx]! };
      let modificado = false;

      for (const campo of CAMPOS_MEDIA_ACTIVIDAD) {
        const info = extraerClaveStorageDesdeUrl(cfg[campo]);
        if (!info) continue;
        const claveNorm = normalizarClaveStorage(info.clave, info.bucket);
        const recursoId =
          porClave.get(info.clave) ??
          porClave.get(claveNorm) ??
          porClave.get(`${info.bucket}/${claveNorm}`);

        if (recursoId) {
          cfg[campo] = `/media/${recursoId}/url`;
          cfg[`${campo}_recurso_id`] = recursoId;
          if (campo === "imagen_url" && !cfg.imagen_recurso_id) {
            cfg.imagen_recurso_id = recursoId;
          }
          modificado = true;
        } else if (info.bucket === "media" && db.storage?.from) {
          try {
            const { data } = await db.storage
              .from(info.bucket)
              .createSignedUrl(claveNorm, 3600);
            if (data?.signedUrl) {
              cfg[campo] = data.signedUrl;
              modificado = true;
            }
          } catch {
            // Mantener valor actual si falla la firma
          }
        }
      }

      return modificado || act.configuracion !== configs[idx]
        ? { ...act, configuracion: cfg }
        : act;
    }),
  );
}

/**
 * Rehidrata `url_icono` en logros si contiene URLs firmadas expiradas o públicas del bucket privado `media`.
 */
export async function rehidratarUrlIconoLogros<
  T extends { url_icono?: string | null },
>(db: StorageLookupDb, logros: T[]): Promise<T[]> {
  if (!logros.length) return logros;

  const claves = new Set<string>();
  for (const logro of logros) {
    const info = extraerClaveStorageDesdeUrl(logro.url_icono);
    if (!info || info.bucket !== "media") continue;
    const norm = normalizarClaveStorage(info.clave, info.bucket);
    claves.add(info.clave);
    claves.add(norm);
    claves.add(`${info.bucket}/${norm}`);
  }
  if (claves.size === 0) return logros;

  const porClave = new Map<string, string>();
  try {
    const { data: recursos } = await db
      .from("recurso_multimedia")
      .select("id, bucket_almacenamiento, clave_almacenamiento")
      .in("clave_almacenamiento", Array.from(claves))
      .eq("activo", true);

    for (const r of (recursos ?? []) as Array<{
      id: string;
      bucket_almacenamiento?: string | null;
      clave_almacenamiento?: string | null;
    }>) {
      if (!r?.id || !r.clave_almacenamiento) continue;
      const bucket = r.bucket_almacenamiento || "media";
      const norm = normalizarClaveStorage(r.clave_almacenamiento, bucket);
      porClave.set(r.clave_almacenamiento, r.id);
      porClave.set(norm, r.id);
      porClave.set(`${bucket}/${norm}`, r.id);
    }
  } catch {
    return logros;
  }

  return Promise.all(
    logros.map(async (logro) => {
      const info = extraerClaveStorageDesdeUrl(logro.url_icono);
      if (!info || info.bucket !== "media") return logro;
      const norm = normalizarClaveStorage(info.clave, info.bucket);
      const recursoId =
        porClave.get(info.clave) ??
        porClave.get(norm) ??
        porClave.get(`${info.bucket}/${norm}`);
      if (recursoId) {
        return { ...logro, url_icono: `/media/${recursoId}/url` };
      }
      if (db.storage?.from) {
        try {
          const { data } = await db.storage.from(info.bucket).createSignedUrl(norm, 3600);
          if (data?.signedUrl) {
            return { ...logro, url_icono: data.signedUrl };
          }
        } catch {
          // conservar actual
        }
      }
      return logro;
    }),
  );
}
