import { DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "./server";

async function meterRpc(name: string, args: Record<string, string | null>) {
  const key = env("SUPABASE_SERVER_KEY");
  const response = await fetch(
    env("VITE_SUPABASE_URL") + "/rest/v1/rpc/" + name,
    {
      method: "POST",
      headers: {
        authorization: "Bearer " + key,
        apikey: key,
        "content-type": "application/json",
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok)
    throw Error("Serviciul de fotografii nu este disponibil momentan.");
  return response;
}
export async function checkMeterLimit(
  action: string,
  person: string,
  home: string,
) {
  const response = await meterRpc("reserve_meter_request", {
    p_kind: action,
    p_person: person,
    p_home: home,
  });
  const seconds: number = await response.json();
  if (seconds === 0) return;
  const message =
    action === "recognize"
      ? "Limita de citiri AI a fost atinsă. Poți introduce indexul manual."
      : "Limita de încărcări a fost atinsă.";
  return Response.json(
    {
      error: message + " Reîncearcă peste " + Math.ceil(seconds / 60) + " min.",
    },
    { status: 429, headers: { "Retry-After": String(seconds) } },
  );
}
export async function stageMeterPhoto(key: string) {
  await meterRpc("stage_meter_photo", { p_key: key });
}
export function photoStore() {
  return new S3Client({
    region: "auto",
    requestChecksumCalculation: "WHEN_REQUIRED",
    endpoint: "https://" + env("R2_ACCOUNT_ID") + ".r2.cloudflarestorage.com",
    credentials: {
      accessKeyId: env("R2_ACCESS_KEY_ID"),
      secretAccessKey: env("R2_SECRET_ACCESS_KEY"),
    },
  });
}
export async function cleanReplacedPhotos(key: string | null = null) {
  try {
    const response = await meterRpc("pending_replaced_photos", { p_key: key });
    const keys: string[] = await response.json();
    if (!keys.length) return;
    const client = photoStore();
    for (const oldKey of keys) {
      try {
        await client.send(
          new DeleteObjectCommand({ Bucket: env("R2_BUCKET"), Key: oldKey }),
        );
        await meterRpc("finish_photo_removal", { p_key: oldKey });
      } catch {
        console.error("Indexel: ștergerea fotografiei va fi reluată.");
      }
    }
  } catch {
    console.error("Indexel: lista fotografiilor înlocuite este indisponibilă.");
  }
}
