import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { duiToInternalEmail, normalizeDui, supabase } from "../lib/supabase";
import type { UserProfile } from "../types/domain";

interface AuthContextValue {
  profile: UserProfile | null;
  loading: boolean;
  error: string | null;
  signInWithDui: (dui: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    const { data: sessionRes } = await supabase.auth.getSession();
    if (!sessionRes.session) {
      setProfile(null);
      setLoading(false);
      return;
    }

    const { data, error: rpcErr } = await supabase.rpc("record_my_login");
    if (rpcErr || !data) {
      await supabase.auth.signOut();
      setProfile(null);
      setError(rpcErr?.message ?? "Tu cuenta no está activa o autorizada");
      setLoading(false);
      return;
    }

    setProfile(data as UserProfile);
    setError(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadProfile();

    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setProfile(null);
        setLoading(false);
      } else if (event === "TOKEN_REFRESHED") {
        void loadProfile();
      }
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const signInWithDui = useCallback(async (dui: string, password: string) => {
    setError(null);
    const cleanDui = normalizeDui(dui);
    if (cleanDui.length !== 9) {
      const msg = "Ingresa un número de DUI válido de 9 dígitos";
      setError(msg);
      throw new Error(msg);
    }

    const email = duiToInternalEmail(cleanDui);
    const { error: authErr } = await supabase.auth.signInWithPassword({ email, password });
    if (authErr) {
      const msg = "DUI o contraseña incorrectos, o cuenta desactivada";
      setError(msg);
      throw new Error(msg);
    }

    const { data, error: rpcErr } = await supabase.rpc("record_my_login");
    if (rpcErr || !data) {
      await supabase.auth.signOut();
      const msg = rpcErr?.message ?? "Tu cuenta se encuentra desactivada";
      setError(msg);
      throw new Error(msg);
    }

    setProfile(data as UserProfile);
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setProfile(null);
  }, []);

  return (
    <AuthContext.Provider value={{ profile, loading, error, signInWithDui, signOut, refreshProfile: loadProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de AuthProvider");
  return ctx;
}
