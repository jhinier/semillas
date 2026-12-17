import { z } from "zod";

/**
 * Criterios que el motor de logros soporta.
 * Mantener sincronizado con `MetricasLogros` en
 * `backend/src/modules/gamification/gamification-awards.ts`.
 */
export const criteriosLogro = [
  "temas_completados",
  "actividades_completadas",
  "dias_racha",
] as const;

export const codigoCriterioLogroSchema = z.enum(criteriosLogro);

export const logroParamsSchema = z.object({
  logroId: z.string().uuid(),
});

export const adminLogrosListSchema = z.object({
  q: z.string().trim().max(120).optional(),
  estado: z.enum(["activo", "archivado", "todos"]).default("todos"),
  criterio: codigoCriterioLogroSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

const PRESET_ICONO_REGEX = /^preset:[a-z0-9_-]+$/u;

export function esReferenciaIconoLogroValida(valor: string): boolean {
  const limpio = valor.trim();
  if (!limpio) return false;
  if (/[\r\n\t]/.test(limpio)) return false;
  if (PRESET_ICONO_REGEX.test(limpio)) return true;
  if (limpio.startsWith("/")) {
    return !limpio.startsWith("//");
  }
  try {
    const parsed = new URL(limpio);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

const urlIconoCrearSchema = z.preprocess(
  (valor) => {
    if (typeof valor !== "string") return valor;
    const limpio = valor.trim();
    return limpio === "" ? undefined : limpio;
  },
  z
    .string()
    .max(500)
    .refine(esReferenciaIconoLogroValida, "Ingresa una URL http(s), una ruta interna de medios o un diseño predefinido válido.")
    .optional(),
);

const urlIconoActualizarSchema = z.preprocess(
  (valor) => {
    if (valor === null || valor === undefined) return valor;
    if (typeof valor !== "string") return valor;
    const limpio = valor.trim();
    return limpio === "" ? null : limpio;
  },
  z
    .string()
    .max(500)
    .refine(esReferenciaIconoLogroValida, "Ingresa una URL http(s), una ruta interna de medios o un diseño predefinido válido.")
    .nullable()
    .optional(),
);

export const crearLogroAdminSchema = z.object({
  codigo: z
    .string()
    .trim()
    .min(3)
    .max(50)
    .regex(/^[a-z0-9_-]+$/u, "Usa solo minúsculas, números, guion o guion bajo."),
  nombre: z.string().trim().min(3).max(100),
  descripcion: z.string().trim().max(300).optional(),
  url_icono: urlIconoCrearSchema,
  bono_xp: z.coerce.number().int().min(0).max(10_000).default(0),
  codigo_criterio: codigoCriterioLogroSchema,
  valor_criterio: z.coerce.number().int().min(1).max(10_000),
});

export const actualizarLogroAdminSchema = z
  .object({
    nombre: z.string().trim().min(3).max(100).optional(),
    descripcion: z.string().trim().max(300).nullable().optional(),
    url_icono: urlIconoActualizarSchema,
    bono_xp: z.coerce.number().int().min(0).max(10_000).optional(),
    codigo_criterio: codigoCriterioLogroSchema.optional(),
    valor_criterio: z.coerce.number().int().min(1).max(10_000).optional(),
  })
  .refine(
    (datos) =>
      datos.nombre !== undefined ||
      datos.descripcion !== undefined ||
      datos.url_icono !== undefined ||
      datos.bono_xp !== undefined ||
      datos.codigo_criterio !== undefined ||
      datos.valor_criterio !== undefined,
    { message: "Envía al menos un campo para actualizar" },
  );

export type CrearLogroAdminEntrada = z.infer<typeof crearLogroAdminSchema>;
export type ActualizarLogroAdminEntrada = z.infer<typeof actualizarLogroAdminSchema>;
export type AdminLogrosListEntrada = z.infer<typeof adminLogrosListSchema>;
export type CodigoCriterioLogro = z.infer<typeof codigoCriterioLogroSchema>;