import { Resend } from "resend";
import { monthName } from "./model";
import { env, getHomeName } from "./server";

type Confirmation = {
  home_id: string;
  report_month: string;
  member_id: string;
  recipient_email: string;
  home_address: string;
};

async function queueRpc(
  name: "claim_report_confirmations" | "mark_report_confirmation_sent",
  body: Record<string, string | null>,
) {
  const key = env("SUPABASE_SERVER_KEY");
  const response = await fetch(
    env("VITE_SUPABASE_URL") + "/rest/v1/rpc/" + name,
    {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    },
  );
  if (name === "claim_report_confirmations" && response.status === 404) {
    const error = await response.json();
    if (error.code === "PGRST202") {
      // Older database versions can still process the usual reminder schedule.
      console.warn("Indexel report confirmation migration pending");
      return Response.json([]);
    }
  }
  if (!response.ok) throw new Error(name + " HTTP " + response.status);
  return response;
}

async function sendConfirmation(job: Confirmation, resend: Resend) {
  const month = monthName(job.report_month);
  const subjectMonth = monthName(job.report_month, { includeYear: false });
  const homeName = await getHomeName(job.home_id);
  const url = new URL("/", env("APP_URL"));
  url.searchParams.set("home", job.home_id);
  url.searchParams.set("month", job.report_month);
  const message = {
    from: env("RESEND_FROM"),
    to: job.recipient_email,
    subject: `Indexuri completate pentru ${subjectMonth} · ${homeName}`,
    text: [
      "Bună!",
      "Au fost înregistrate toate indexurile și fotografiile contoarelor pentru " +
        month +
        ".",
      "Adresa locuinței: " + job.home_address,
      "Poți vedea raportul în Indexel: " + url.href,
    ].join("\n\n"),
  };
  const options = {
    idempotencyKey: [
      "indexel",
      "report-complete",
      job.home_id,
      job.report_month,
      job.member_id,
    ].join("/"),
  };
  let result = await resend.emails.send(message, options);
  if (result.error?.name === "rate_limit_exceeded") {
    const delay = Number(result.headers?.["retry-after"] ?? 1);
    if (Number.isFinite(delay) && delay >= 0 && delay <= 5) {
      await new Promise((resolve) =>
        setTimeout(resolve, Math.max(delay, 1) * 1000),
      );
      result = await resend.emails.send(message, options);
    }
  }
  if (result.error || !result.data?.id)
    throw new Error("Resend " + (result.error?.name ?? "missing email ID"));

  const receipt = {
    p_home: job.home_id,
    p_month: job.report_month,
    p_member: job.member_id,
  };
  try {
    await queueRpc("mark_report_confirmation_sent", receipt);
  } catch {
    // The provider accepted the message. Retry only the database receipt.
    await queueRpc("mark_report_confirmation_sent", receipt);
  }
}

export async function deliverReportConfirmations(
  home: string | null = null,
  month: string | null = null,
) {
  let sent = 0,
    failed = 0;
  try {
    let count: number;
    do {
      const response = await queueRpc("claim_report_confirmations", {
        p_home: home,
        p_month: month,
      });
      const jobs: Confirmation[] = await response.json();
      count = jobs.length;
      if (!count) break;
      const resend = new Resend(env("RESEND_API_KEY"));
      for (const job of jobs) {
        try {
          await sendConfirmation(job, resend);
          sent++;
        } catch (error) {
          failed++;
          console.error(
            "Indexel report confirmation failed",
            job.home_id,
            job.report_month,
            error instanceof Error ? error.message : "delivery error",
          );
        }
      }
    } while (count === 50 && !failed);
  } catch (error) {
    failed++;
    console.error(
      "Indexel confirmation queue unavailable",
      error instanceof Error ? error.message : "queue error",
    );
  }
  return { sent, failed };
}

export async function acknowledgeReading(
  request: Request,
  home: string,
  month: string,
) {
  const delivery = deliverReportConfirmations(home, month);
  if ("waitUntil" in request && typeof request.waitUntil === "function") {
    request.waitUntil(delivery);
  } else {
    await delivery;
  }
  return Response.json({ ok: true });
}
