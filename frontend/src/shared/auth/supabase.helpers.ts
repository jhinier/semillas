import type { EmailOtpType, Session } from "@supabase/supabase-js";

import { sessionStorageApi } from "../api/session";

export type ClienteSupabaseAuth = {
  auth: {
    signInWithOAuth: (args: {
      provider: "google" | "facebook";
      options?: {
        redirectTo?: string;
        queryParams?: Record<string, string>;
        scopes?: string;
      };
    }) => Promise<{ data: { url: string | null }; error: Error | null }>;
    linkIdentity: (args: {
      provider: "google";
      options?: {
        redirectTo?: string;
      };
    }) => Promise<{ data: { url: string | null }; error: Error | null }>;
    signUp: (args: {
      email: string;
      password: string;
      options?: {
        emailRedirectTo?: string;
      };
    }) => Promise<{
      data: {
        user: { id: string; identities?: unknown[] } | null;
        session: { access_token: string; user: { id: string } } | null;
      };
      error: Error | null;
    }>;
    signInWithPassword: (args: {
      email: string;
      password: string;
    }) => Promise<{
      data: {
        user: { id: string } | null;
        session: { access_token: string; user: { id: string } } | null;
      };
      error: Error | null;
    }>;
    resend?: (args: {
      type: "signup";
      email: string;
      options?: {
        emailRedirectTo?: string;
      };
    }) => Promise<{ error: Error | null }>;
    exchangeCodeForSession?: (authCode: string) => Promise<{
      data: { session: Session | null };
      error: Error | null;
    }>;
    verifyOtp?: (params: {
      token_hash: string;
      type: EmailOtpType;
    }) => Promise<{
      data: { session: Session | null };
      error: Error | null;
    }>;
    getSession: () => Promise<{ data: { session: Session | null }; error: Error | null }>;
    onAuthStateChange: (
      callback: (_event: string, session: Session | null) => void,
    ) => { data: { subscription: { unsubscribe: () => void } } };
    signOut: () => Promise<{ error: Error | null }>;
  };
};

function sincronizarTokenSesion(
  session: { access_token: string; user?: { id?: string } | null } | null,
) {
  if (session?.access_token) {
    sessionStorageApi.setAccessToken(session.access_token);
    if (session.user?.id) sessionStorageApi.setAuthUserId(session.user.id);
    return;
  }

  sessionStorageApi.clearAccessToken();
  sessionStorageApi.clearAuthUserId();
}

export async function sincronizarSesionAutenticadaConCliente(cliente: ClienteSupabaseAuth) {
  const { data, error } = await cliente.auth.getSession();

  if (error) {
    sessionStorageApi.clearAccessToken();
    sessionStorageApi.clearAuthUserId();
    throw error;
  }

  sincronizarTokenSesion(data.session);
  return data.session;
}

export type ParametrosCallbackAuth = {
  search: string;
  hash: string;
};

const TIPOS_OTP_VALIDOS: ReadonlySet<string> = new Set([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

export function extraerErrorDeUrlCallback(url: ParametrosCallbackAuth): string | null {
  const queryParams = new URLSearchParams(url.search);
  const hashClean = url.hash.startsWith("#") ? url.hash.slice(1) : url.hash;
  const hashParams = new URLSearchParams(hashClean);

  const errorCode = queryParams.get("error") ?? hashParams.get("error");
  const errorDesc =
    queryParams.get("error_description") ?? hashParams.get("error_description");

  if (errorDesc) return errorDesc;
  if (errorCode) return errorCode;
  return null;
}

export async function capturarSesionDesdeCallbackConCliente(
  cliente: ClienteSupabaseAuth,
  url: ParametrosCallbackAuth,
): Promise<{ session: Session | null; tipoCallback: string | null }> {
  const errorUrl = extraerErrorDeUrlCallback(url);
  if (errorUrl) {
    throw new Error(errorUrl);
  }

  const queryParams = new URLSearchParams(url.search);
  const hashClean = url.hash.startsWith("#") ? url.hash.slice(1) : url.hash;
  const hashParams = new URLSearchParams(hashClean);
  const tipoCallback = queryParams.get("type") ?? hashParams.get("type");

  let session = await sincronizarSesionAutenticadaConCliente(cliente);
  if (session) {
    return { session, tipoCallback };
  }

  const code = queryParams.get("code");
  if (code && cliente.auth.exchangeCodeForSession) {
    const { data, error } = await cliente.auth.exchangeCodeForSession(code);
    if (error) {
      sessionStorageApi.clearAccessToken();
      sessionStorageApi.clearAuthUserId();
      throw error;
    }
    session = data.session;
    sincronizarTokenSesion(session);
    return { session, tipoCallback };
  }

  const tokenHash = queryParams.get("token_hash");
  if (tokenHash && tipoCallback && TIPOS_OTP_VALIDOS.has(tipoCallback) && cliente.auth.verifyOtp) {
    const { data, error } = await cliente.auth.verifyOtp({
      token_hash: tokenHash,
      type: tipoCallback as EmailOtpType,
    });
    if (error) {
      sessionStorageApi.clearAccessToken();
      sessionStorageApi.clearAuthUserId();
      throw error;
    }
    session = data.session;
    sincronizarTokenSesion(session);
    return { session, tipoCallback };
  }

  return { session: null, tipoCallback };
}

export function escucharCambiosAutenticacionConCliente(
  cliente: ClienteSupabaseAuth,
  onCambio?: (session: Session | null) => void | Promise<void>,
) {
  const { data } = cliente.auth.onAuthStateChange((_event, session) => {
    sincronizarTokenSesion(session);
    void onCambio?.(session);
  });

  return () => data.subscription.unsubscribe();
}

export async function iniciarSesionGoogleConCliente(cliente: ClienteSupabaseAuth, redirectTo: string) {
  const { data, error } = await cliente.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      queryParams: {
        access_type: "offline",
        prompt: "consent",
      },
    },
  });

  if (error) {
    throw error;
  }

  return data.url ?? "";
}

export async function iniciarSesionFacebookConCliente(cliente: ClienteSupabaseAuth, redirectTo: string) {
  const { data, error } = await cliente.auth.signInWithOAuth({
    provider: "facebook",
    options: {
      redirectTo,
    },
  });

  if (error) {
    throw error;
  }

  return data.url ?? "";
}

export async function vincularGoogleConCliente(cliente: ClienteSupabaseAuth, redirectTo?: string) {
  const { data, error } = await cliente.auth.linkIdentity(
    redirectTo
      ? {
          provider: "google",
          options: { redirectTo },
        }
      : {
          provider: "google",
        },
  );

  if (error) {
    throw error;
  }

  return data.url ?? "";
}

export async function cerrarSesionAutenticadaConCliente(cliente: ClienteSupabaseAuth) {
  await cliente.auth.signOut();
  sessionStorageApi.clearAccessToken();
  sessionStorageApi.clearAuthUserId();
}

export async function registrarConCorreoConCliente(
  cliente: ClienteSupabaseAuth,
  email: string,
  password: string,
  emailRedirectTo?: string,
) {
  const { data, error } = await cliente.auth.signUp({
    email,
    password,
    ...(emailRedirectTo ? { options: { emailRedirectTo } } : {}),
  });

  if (!error && data.session) {
    sincronizarTokenSesion(data.session);
  }

  return { data, error };
}

export async function iniciarSesionConCorreoConCliente(
  cliente: ClienteSupabaseAuth,
  email: string,
  password: string,
) {
  const { data, error } = await cliente.auth.signInWithPassword({
    email,
    password,
  });

  if (!error && data.session) {
    sincronizarTokenSesion(data.session);
  }

  return { data, error };
}

export async function reenviarCorreoConfirmacionConCliente(
  cliente: ClienteSupabaseAuth,
  email: string,
  emailRedirectTo?: string,
) {
  if (!cliente.auth.resend) {
    throw new Error("El cliente de autenticación no soporta reenvío de confirmación.");
  }

  const { error } = await cliente.auth.resend({
    type: "signup",
    email,
    ...(emailRedirectTo ? { options: { emailRedirectTo } } : {}),
  });

  return { error };
}
