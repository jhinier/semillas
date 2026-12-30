import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env";
import { queryClient } from "../../app/query-client";
import {
  capturarSesionDesdeCallbackConCliente,
  cerrarSesionAutenticadaConCliente,
  escucharCambiosAutenticacionConCliente,
  iniciarSesionFacebookConCliente,
  iniciarSesionConCorreoConCliente,
  iniciarSesionGoogleConCliente,
  reenviarCorreoConfirmacionConCliente,
  registrarConCorreoConCliente,
  vincularGoogleConCliente,
  sincronizarSesionAutenticadaConCliente,
  type ParametrosCallbackAuth,
} from "./supabase.helpers";
import { limpiarDatosSesionOffline } from "./logout-cleanup";
import { sessionStorageApi } from "../api/session";
import { guardarDestinoPostAuth } from "@/features/auth/social-login";
import { obtenerScopeOffline } from "@/lib/offline/user-scope";
import { limpiarCacheClubesScope } from "@/features/clubes/club-cache-storage";

export const supabase = createClient(env.supabaseUrl, env.supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export async function sincronizarSesionAutenticada() {
  return sincronizarSesionAutenticadaConCliente(supabase);
}

export async function capturarSesionDesdeCallback(url?: ParametrosCallbackAuth) {
  const parametros = url ?? {
    search: typeof window !== "undefined" ? window.location.search : "",
    hash: typeof window !== "undefined" ? window.location.hash : "",
  };
  return capturarSesionDesdeCallbackConCliente(supabase, parametros);
}

export function escucharCambiosAutenticacion(onCambio?: Parameters<typeof escucharCambiosAutenticacionConCliente>[1]) {
  return escucharCambiosAutenticacionConCliente(supabase, onCambio);
}

export async function iniciarSesionGoogle(redirectTo: string) {
  return iniciarSesionGoogleConCliente(supabase, redirectTo);
}

export async function iniciarSesionFacebook(redirectTo: string) {
  return iniciarSesionFacebookConCliente(supabase, redirectTo);
}

export async function vincularGoogle(redirectTo?: string) {
  return vincularGoogleConCliente(supabase, redirectTo);
}

export async function cerrarSesionAutenticada() {
  const scopeId = await obtenerScopeOffline();
  await queryClient.cancelQueries();
  guardarDestinoPostAuth(null);
  sessionStorageApi.clearAccessToken();
  sessionStorageApi.clearAuthUserId();
  sessionStorageApi.clearOnboardingDraft();
  try {
    await cerrarSesionAutenticadaConCliente(supabase);
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn("No se pudo completar signOut remoto en Supabase:", error);
    }
  }
  // Los datos offline permanecen asociados a su scope para que el usuario
  // pueda continuar después; al cambiar de cuenta nunca se reutilizan.
  await limpiarDatosSesionOffline({
    clearOfflineTables: scopeId ? [() => limpiarCacheClubesScope(scopeId)] : [],
    listCacheNames: typeof caches === "undefined" ? undefined : () => caches.keys(),
    deleteCache: typeof caches === "undefined" ? undefined : (nombre) => caches.delete(nombre),
    clearQueries: () => queryClient.removeQueries(),
  });
}

export async function registrarConCorreo(email: string, password: string, emailRedirectTo?: string) {
  return registrarConCorreoConCliente(supabase, email, password, emailRedirectTo);
}

export async function iniciarSesionConCorreo(email: string, password: string) {
  return iniciarSesionConCorreoConCliente(supabase, email, password);
}

export async function reenviarCorreoConfirmacion(email: string, emailRedirectTo?: string) {
  return reenviarCorreoConfirmacionConCliente(supabase, email, emailRedirectTo);
}
