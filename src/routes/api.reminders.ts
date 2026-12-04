import { createFileRoute } from "@tanstack/react-router";
import { cleanReplacedPhotos } from "../lib/meter-requests.server";
import { Resend } from "resend";
import { env, getHomeName, service } from "../lib/server";
import { deliverReportConfirmations } from "../lib/report-confirmations";
import { localDay, previous, required, checked } from "../lib/model";
export const Route = createFileRoute("/api/reminders")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (
          !process.env.CRON_SECRET ||
          request.headers.get("authorization") !==
            "Bearer " + process.env.CRON_SECRET
        )
          return new Response("Acces interzis", { status: 401 });
        const day = localDay(),
          month = previous(day);
        await cleanReplacedPhotos();
        const confirmations = await deliverReportConfirmations();
        if (![3, 6, 7, 8, 9].includes(Number(day.slice(-2))))
          return Response.json(
            { sent: 0, confirmations },
            { status: confirmations.failed ? 503 : 200 },
          );
        const db = service(),
          resend = new Resend(env("RESEND_API_KEY"));
        const members =
          checked(
            await db
              .from("members")
              .select("id")
              .eq("role", "tenant")
              .eq("active", true)
              .eq("reminders", true)
              .not("home", "is", null),
          ) ?? [];
        let sent = 0,
          failed = 0;
        for (const { id } of members) {
          try {
            const member = checked(
              await db.from("members").select("*").eq("id", id).single(),
            );
            if (
              !member?.home ||
              !member.active ||
              !member.reminders ||
              member.role !== "tenant"
            )
              continue;
            const home = member.home;
            const delivered = checked(
              await db
                .from("deliveries")
                .select("member")
                .eq("day", day)
                .eq("member", id)
                .maybeSingle(),
            );
            if (delivered) continue;
            const sets =
              checked(
                await db.from("meter_sets").select("*").eq("home", home),
              ) ?? [];
            const readings =
              checked(
                await db
                  .from("readings")
                  .select("meter")
                  .eq("home", home)
                  .eq("month", month),
              ) ?? [];
            if (
              required(sets, home, month).every((x) =>
                readings.some((r) => r.meter === x),
              )
            )
              continue;
            const url = new URL(
              "/?home=" + home + "&month=" + month,
              env("APP_URL"),
            ).href;
            const result = await resend.emails.send(
              {
                from: env("RESEND_FROM"),
                to: member.email,
                subject: "Mai sunt contoare de completat · " + await getHomeName(home),
                text:
                  "Bună! Mai sunt indexuri și fotografii de adăugat pentru luna precedentă. Poți continua aici: " +
                  url +
                  "\n\nPoți opri aceste e-mailuri din Cont.",
              },
              { idempotencyKey: "indexel/" + day + "/" + id },
            );
            if (result.error) throw new Error(result.error.message);
            checked(await db.from("deliveries").upsert({ day, member: id }));
            sent++;
          } catch {
            failed++;
          }
        }
        return Response.json(
          { sent, failed, confirmations },
          { status: failed || confirmations.failed ? 503 : 200 },
        );
      },
    },
  },
});
