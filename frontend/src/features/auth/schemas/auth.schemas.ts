import { z } from "zod";

export const REGEX_MAYUSCULA = /[A-Z]/;
export const REGEX_MINUSCULA = /[a-z]/;
export const REGEX_CARACTER_ESPECIAL = /[^A-Za-z0-9\s]/;
export const LONGITUD_MINIMA_CONTRASENA = 8;

export type RequisitoContrasenaId =
  | "longitud"
  | "mayuscula"
  | "minuscula"
  | "especial";

export type RequisitoContrasenaItem = {
  id: RequisitoContrasenaId;
  etiqueta: string;
  cumplido: boolean;
};

export type EvaluacionContrasena = {
  longitud: boolean;
  mayuscula: boolean;
  minuscula: boolean;
  especial: boolean;
  cumplidos: number;
  total: number;
  esValida: boolean;
  requisitos: RequisitoContrasenaItem[];
};

export function evaluarRequisitosContrasena(password: string): EvaluacionContrasena {
  const valor = password ?? "";
  const longitud = valor.length >= LONGITUD_MINIMA_CONTRASENA;
  const mayuscula = REGEX_MAYUSCULA.test(valor);
  const minuscula = REGEX_MINUSCULA.test(valor);
  const especial = REGEX_CARACTER_ESPECIAL.test(valor);

  const requisitos: RequisitoContrasenaItem[] = [
    { id: "longitud", etiqueta: "Mínimo 8 caracteres", cumplido: longitud },
    { id: "mayuscula", etiqueta: "Al menos una letra mayúscula (A-Z)", cumplido: mayuscula },
    { id: "minuscula", etiqueta: "Al menos una letra minúscula (a-z)", cumplido: minuscula },
    { id: "especial", etiqueta: "Al menos un carácter especial (!@#$%^&*...)", cumplido: especial },
  ];

  const cumplidos = requisitos.filter((item) => item.cumplido).length;

  return {
    longitud,
    mayuscula,
    minuscula,
    especial,
    cumplidos,
    total: requisitos.length,
    esValida: cumplidos === requisitos.length,
    requisitos,
  };
}

export const contrasenaSeguraSchema = z
  .string()
  .min(LONGITUD_MINIMA_CONTRASENA, "La contraseña debe tener al menos 8 caracteres")
  .regex(REGEX_MAYUSCULA, "Debe incluir al menos una letra mayúscula")
  .regex(REGEX_MINUSCULA, "Debe incluir al menos una letra minúscula")
  .regex(REGEX_CARACTER_ESPECIAL, "Debe incluir al menos un carácter especial");

export const loginSchema = z.object({
  email: z.string().trim().email("Correo electrónico inválido"),
  password: z.string().min(1, "La contraseña es obligatoria"),
});

export const registerSchema = z
  .object({
    email: z.string().trim().email("Correo electrónico inválido"),
    password: contrasenaSeguraSchema,
    confirmarPassword: z.string().min(1, "Confirma tu contraseña"),
  })
  .refine((data) => data.password === data.confirmarPassword, {
    message: "Las contraseñas no coinciden",
    path: ["confirmarPassword"],
  });

export const resetPasswordSchema = z
  .object({
    password: contrasenaSeguraSchema,
    confirmarPassword: z.string().min(1, "Confirma tu contraseña"),
  })
  .refine((data) => data.password === data.confirmarPassword, {
    message: "Las contraseñas no coinciden",
    path: ["confirmarPassword"],
  });

export type LoginFormData = z.infer<typeof loginSchema>;
export type RegisterFormData = z.infer<typeof registerSchema>;
export type ResetPasswordFormData = z.infer<typeof resetPasswordSchema>;
