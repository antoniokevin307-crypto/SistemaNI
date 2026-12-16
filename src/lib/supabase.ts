import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

if (!supabaseUrl || !supabaseKey) {
  throw new Error("Faltan variables de entorno de Supabase (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY)");
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

export function normalizeDui(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 9);
}

export function formatDuiInput(raw: string): string {
  const digits = normalizeDui(raw);
  if (digits.length <= 8) return digits;
  return `${digits.slice(0, 8)}-${digits.slice(8)}`;
}

export function duiToInternalEmail(rawDui: string): string {
  const clean = normalizeDui(rawDui);
  return `${clean}@santiagodemaria.internal`;
}
