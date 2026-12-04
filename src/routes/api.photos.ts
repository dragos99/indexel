import { createFileRoute } from "@tanstack/react-router";
import {
  GetObjectCommand,
  PutObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env, scoped } from "../lib/server";
import {
  checkMeterLimit,
  photoStore,
  cleanReplacedPhotos,
  stageMeterPhoto,
} from "../lib/meter-requests.server";
import { readMeterPhoto } from "../lib/read-meter.server";
import { acknowledgeReading } from "../lib/report-confirmations";
import {
  checked,
  meters,
  required,
  validMonth,
  previous,
  localDay,
} from "../lib/model";
export const Route = createFileRoute("/api/photos")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const token = request.headers
            .get("authorization")
            ?.replace(/^Bearer /, "");
          if (!token)
            return Response.json(
              { error: "Autentificare necesară." },
              { status: 401 },
            );
          const user = scoped(token),
            {
              data: { user: person },
            } = await user.auth.getUser(token);
          if (!person) throw new Error("Sesiune expirată.");
          const {
            action,
            home,
            month,
            meter,
            key,
            amount,
            image,
            previousPhoto,
            size,
          } = await request.json();
          if (
            !meters.includes(meter) ||
            typeof month !== "string" ||
            !validMonth(month) ||
            month > previous(localDay())
          )
            throw new Error("Raport invalid.");
          if (!["amount", "read", "remove"].includes(action)) {
            const sets =
              checked(
                await user.from("meter_sets").select("*").eq("home", home),
              ) ?? [];
            if (!required(sets, home, month).includes(meter))
              throw new Error("Contor indisponibil.");
          }
          if (["amount", "photo", "read", "remove"].includes(action)) {
            const prefix = [home, month, meter, ""].join("/");
            if (
              action === "amount" &&
              (typeof amount !== "string" ||
                !/^\d{1,13}(\.\d{1,3})?$/.test(amount))
            )
              throw Error("Index invalid.");
            if (action === "photo" || action === "remove") {
              if (
                typeof key !== "string" ||
                !key.startsWith(prefix) ||
                !/^[-a-f0-9]{36}\.jpg$/.test(key.slice(prefix.length))
              )
                throw Error("Fotografie invalidă.");
            }
            if (action === "photo") {
              const head = await photoStore().send(
                new HeadObjectCommand({ Bucket: env("R2_BUCKET"), Key: key }),
              );
              if (
                head.ContentType !== "image/jpeg" ||
                !head.ContentLength ||
                head.ContentLength > 8 * 1024 * 1024
              )
                throw Error("Fotografie invalidă.");
            }
            const secret = env("SUPABASE_SERVER_KEY");
            const response = await fetch(
              env("VITE_SUPABASE_URL") + "/rest/v1/rpc/meter_part",
              {
                method: "POST",
                headers: {
                  apikey: secret,
                  Authorization: "Bearer " + secret,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  h: home,
                  period: month,
                  kind: meter,
                  op: action,
                  amount: action === "amount" ? amount : null,
                  object_key: key ?? null,
                  person: person.id,
                }),
              },
            );
            const part = await response.json();
            if (!response.ok) throw Error(part.message || "Salvarea a eșuat.");
            if (action === "read" && part.key && !part.complete)
              part.url = await getSignedUrl(
                photoStore(),
                new GetObjectCommand({
                  Bucket: env("R2_BUCKET"),
                  Key: part.key,
                }),
                { expiresIn: 300 },
              );
            if (part.notify) await acknowledgeReading(request, home, month);
            return Response.json(part);
          }
          if (action === "recognize") {
            const limited = await checkMeterLimit(action, person.id, home);
            if (limited) return limited;
            return Response.json({
              value: await readMeterPhoto(meter, image, request.signal),
            });
          }
          const bucket = env("R2_BUCKET"),
            client = photoStore();
          const prefix = [home, month, meter, ""].join("/");
          if (action === "upload") {
            if (!Number.isInteger(size) || size <= 0 || size > 8 * 1024 * 1024)
              throw new Error("Poza trebuie să aibă cel mult 8 MB.");
            const limited = await checkMeterLimit(action, person.id, home);
            if (limited) return limited;
            const path = prefix + crypto.randomUUID() + ".jpg";
            const url = await getSignedUrl(
              client,
              new PutObjectCommand({
                Bucket: bucket,
                Key: path,
                ContentType: "image/jpeg",
                ContentLength: size,
                IfNoneMatch: "*",
              }),
              {
                expiresIn: 300,
                signableHeaders: new Set([
                  "content-length",
                  "content-type",
                  "if-none-match",
                ]),
              },
            );
            await stageMeterPhoto(path);
            return Response.json({ url, key: path });
          }
          const scopedReading = user
            .from("readings")
            .select("photo")
            .eq("home", home)
            .eq("month", month)
            .eq("meter", meter);
          if (action === "view") {
            const reading = checked(await scopedReading.maybeSingle());
            if (!reading) throw new Error("Fotografia nu este disponibilă.");
            return Response.json({
              url: await getSignedUrl(
                client,
                new GetObjectCommand({ Bucket: bucket, Key: reading.photo }),
                { expiresIn: 300 },
              ),
            });
          }
          if (
            action !== "save" ||
            typeof key !== "string" ||
            !key.startsWith(prefix) ||
            !/^[-a-f0-9]{36}\.jpg$/.test(key.slice(prefix.length)) ||
            typeof amount !== "string" ||
            !/^\d{1,13}([.]\d{1,3})?$/.test(amount)
          )
            throw new Error("Index sau fotografie invalidă.");
          // A connection can drop after the database commits. A retry of that exact
          // reading should acknowledge it without writing a second audit event.
          const alreadySaved = checked(
            await scopedReading
              .eq("photo", key)
              .filter("value", "eq", amount)
              .maybeSingle(),
          );
          if (alreadySaved) return acknowledgeReading(request, home, month);
          const head = await client.send(
            new HeadObjectCommand({ Bucket: bucket, Key: key }),
          );
          if (
            head.ContentType !== "image/jpeg" ||
            !head.ContentLength ||
            head.ContentLength > 8 * 1024 * 1024
          )
            throw new Error("Fotografie invalidă.");
          // PostgREST accepts JSON null for the previous photo of a new reading.
          const response = await fetch(
            env("VITE_SUPABASE_URL") + "/rest/v1/rpc/save_reading",
            {
              method: "POST",
              headers: {
                apikey: env("SUPABASE_SERVER_KEY"),
                Authorization: "Bearer " + env("SUPABASE_SERVER_KEY"),
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                person: person.id,
                h: home,
                period: month,
                kind: meter,
                amount,
                object_key: key,
                previous_photo: previousPhoto ?? null,
              }),
            },
          );
          if (!response.ok) throw new Error((await response.json()).message);
          if (previousPhoto && previousPhoto !== key)
            await cleanReplacedPhotos(previousPhoto);
          return acknowledgeReading(request, home, month);
        } catch (error) {
          return Response.json(
            {
              error:
                error instanceof Error ? error.message : "Operațiunea a eșuat.",
            },
            { status: 400 },
          );
        }
      },
    },
  },
});
