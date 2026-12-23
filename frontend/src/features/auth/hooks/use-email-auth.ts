import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  evaluarRequisitosContrasena,
  loginSchema,
  registerSchema,
  type EvaluacionContrasena,
  type LoginFormData,
  type RegisterFormData,
} from "../schemas/auth.schemas";
import { obtenerMensajeError } from "../utils/auth-errors.utils";
import {
  iniciarSesionConCorreo,
  reenviarCorreoConfirmacion,
  registrarConCorreo,
} from "../auth.api";
import { obtenerRedirectCorreo } from "../social-login";

export type ModoEmailAuth = "iniciar-sesion" | "registrarse";

export interface UseEmailAuthOptions {
  onSuccess: () => void | Promise<void>;
  modoInicial?: ModoEmailAuth;
}

export interface UseEmailAuthReturn {
  modo: ModoEmailAuth;
  setModo: (modo: ModoEmailAuth) => void;
  error: string | null;
  pending: boolean;
  reenviando: boolean;
  mensajeReenvio: string | null;
  cuentaCreada: boolean;
  correoRegistrado: string;
  isLogin: boolean;
  schema: typeof loginSchema | typeof registerSchema;
  errors: Record<string, { message?: string } | undefined>;
  passwordActual: string;
  confirmarPasswordActual: string;
  evaluacionContrasena: EvaluacionContrasena;
  contrasenasCoinciden: boolean;
  puedeEnviar: boolean;
  register: ReturnType<typeof useForm<LoginFormData | RegisterFormData>>["register"];
  handleSubmit: ReturnType<typeof useForm<LoginFormData | RegisterFormData>>["handleSubmit"];
  onSubmit: (data: LoginFormData | RegisterFormData) => Promise<void>;
  reenviarConfirmacion: () => Promise<void>;
  toggleModo: () => void;
  resetCuentaCreada: () => void;
}

const REGEX_CORREO_BASICO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function useEmailAuth({
  onSuccess,
  modoInicial = "iniciar-sesion",
}: UseEmailAuthOptions): UseEmailAuthReturn {
  const [modo, setModo] = useState<ModoEmailAuth>(modoInicial);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [reenviando, setReenviando] = useState(false);
  const [mensajeReenvio, setMensajeReenvio] = useState<string | null>(null);
  const [cuentaCreada, setCuentaCreada] = useState(false);
  const [correoRegistrado, setCorreoRegistrado] = useState("");

  useEffect(() => {
    setModo(modoInicial);
  }, [modoInicial]);

  const isLogin = modo === "iniciar-sesion";
  const schema = isLogin ? loginSchema : registerSchema;

  const {
    register,
    handleSubmit,
    watch,
    clearErrors,
    resetField,
    formState: { errors },
  } = useForm<LoginFormData | RegisterFormData>({
    resolver: zodResolver(schema),
    mode: "onChange",
    defaultValues: {
      email: "",
      password: "",
      confirmarPassword: "",
    },
  });

  const emailActual = watch("email") ?? "";
  const passwordActual = watch("password") ?? "";
  const confirmarPasswordActual =
    (watch("confirmarPassword" as keyof (LoginFormData | RegisterFormData)) as string | undefined) ?? "";

  const evaluacionContrasena = evaluarRequisitosContrasena(passwordActual);
  const contrasenasCoinciden =
    confirmarPasswordActual.length > 0 && passwordActual === confirmarPasswordActual;

  const puedeEnviar = isLogin
    ? !pending
    : !pending &&
      REGEX_CORREO_BASICO.test(emailActual.trim()) &&
      evaluacionContrasena.esValida &&
      contrasenasCoinciden;

  const onSubmit = async (data: LoginFormData | RegisterFormData) => {
    setError(null);
    setMensajeReenvio(null);
    setPending(true);

    try {
      const correoLimpio = data.email.trim();

      if (isLogin) {
        const { error: err } = await iniciarSesionConCorreo(correoLimpio, data.password);
        if (err) {
          setError(obtenerMensajeError(err, "login"));
          return;
        }
        await onSuccess();
      } else {
        const registerData = data as RegisterFormData;
        const emailRedirectTo = obtenerRedirectCorreo();
        const { data: signUpData, error: err } = await registrarConCorreo(
          correoLimpio,
          registerData.password,
          emailRedirectTo,
        );
        if (err) {
          setError(obtenerMensajeError(err, "signup"));
          return;
        }

        // Cuando la confirmación de correo está activa, Supabase puede responder
        // sin error pero con identities vacío si el correo ya existe.
        if (
          signUpData?.user &&
          Array.isArray(signUpData.user.identities) &&
          signUpData.user.identities.length === 0
        ) {
          setError("Este correo ya está registrado. Inicia sesión o recupera tu contraseña.");
          return;
        }

        if (signUpData?.session) {
          await onSuccess();
          return;
        }

        setCorreoRegistrado(correoLimpio);
        setCuentaCreada(true);
      }
    } catch (caught) {
      setError(obtenerMensajeError(caught, isLogin ? "login" : "signup"));
    } finally {
      setPending(false);
    }
  };

  const reenviarConfirmacion = async () => {
    if (!correoRegistrado || reenviando) return;
    setReenviando(true);
    setMensajeReenvio(null);
    try {
      const { error: err } = await reenviarCorreoConfirmacion(
        correoRegistrado,
        obtenerRedirectCorreo(),
      );
      if (err) {
        setMensajeReenvio(obtenerMensajeError(err, "resend"));
      } else {
        setMensajeReenvio("Reenviamos el correo de confirmación. Revisa tu bandeja de entrada o spam.");
      }
    } catch (caught) {
      setMensajeReenvio(obtenerMensajeError(caught, "resend"));
    } finally {
      setReenviando(false);
    }
  };

  const toggleModo = () => {
    setModo((actual) => (actual === "iniciar-sesion" ? "registrarse" : "iniciar-sesion"));
    setError(null);
    setMensajeReenvio(null);
    clearErrors();
    resetField("confirmarPassword" as keyof (LoginFormData | RegisterFormData));
  };

  const resetCuentaCreada = () => {
    setCuentaCreada(false);
    setMensajeReenvio(null);
    setError(null);
    setModo("iniciar-sesion");
  };

  return {
    modo,
    setModo,
    error,
    pending,
    reenviando,
    mensajeReenvio,
    cuentaCreada,
    correoRegistrado,
    isLogin,
    schema,
    errors,
    passwordActual,
    confirmarPasswordActual,
    evaluacionContrasena,
    contrasenasCoinciden,
    puedeEnviar,
    register,
    handleSubmit,
    onSubmit,
    reenviarConfirmacion,
    toggleModo,
    resetCuentaCreada,
  };
}
