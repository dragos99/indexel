import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
export const db = createClient<Database>(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_KEY,
);
export async function photoApi(
  data: Record<string, unknown>,
  expectedMemberId?: string,
  signal?: AbortSignal,
) {
  const {
    data: { session },
  } = await db.auth.getSession();
  if (!session || (expectedMemberId && session.user.id !== expectedMemberId))
    throw new Error(
      "Sesiunea s-a schimbat. Autentifică-te din nou pentru a salva.",
    );
  const r = await fetch("/api/photos", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + session.access_token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
    signal,
  });
  if (!r.ok) throw new Error((await r.json()).error);
  return r.json();
}
export function rpc(
  name: "configure_home",
  args: Record<string, unknown>,
): Promise<string>;
export function rpc(
  name: "manage_member",
  args: Record<string, unknown>,
): Promise<void>;
export async function rpc(
  name: "configure_home" | "manage_member",
  args: Record<string, unknown>,
): Promise<string | void> {
  const {
    data: { session },
  } = await db.auth.getSession();
  const r = await fetch(
    import.meta.env.VITE_SUPABASE_URL + "/rest/v1/rpc/" + name,
    {
      method: "POST",
      headers: {
        apikey: import.meta.env.VITE_SUPABASE_KEY,
        Authorization: "Bearer " + session?.access_token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
    },
  );
  if (!r.ok) throw new Error((await r.json()).message);
  if (name === "configure_home") {
    const homeId: unknown = await r.json();
    if (typeof homeId !== "string")
      throw new Error("Locuința nu a putut fi identificată.");
    return homeId;
  }
}

export function downloadPhotoFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
