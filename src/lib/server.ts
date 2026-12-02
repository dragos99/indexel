import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
export function env(name: string) {
  const value = process.env[name];
  if (!value) throw new Error("Serviciul nu este configurat.");
  return value;
}
export function service() {
  return createClient<Database>(
    env("VITE_SUPABASE_URL"),
    env("SUPABASE_SERVER_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
export function scoped(token: string) {
  return createClient<Database>(
    env("VITE_SUPABASE_URL"),
    env("VITE_SUPABASE_KEY"),
    {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
}
