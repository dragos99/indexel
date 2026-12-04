import { Authors, type Author } from "./authors";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Progress } from "@mantine/core";
import {
  CircleCheck,
  Clipboard,
  Download,
  House,
  PartyPopper,
} from "lucide-react";
import { formatAmount, monthName, names, unit } from "./lib/model";
import type { Home, Meter, Reading } from "./lib/model";
import { downloadPhotoFile, photoApi } from "./lib/client";
import { MeterForm, type MeterProposal, type PendingState } from "./meter-form";
import "./report.css";

type Props = {
  memberId: string;
  home: Home;
  month: string;
  meters: Meter[];
  readings: Reading[];
  previousReadings: Reading[];
  authors: Author[];
  onSaved: (reading: Reading) => void;
  onDone: () => void;
};

export function Report({
  memberId,
  home,
  month,
  meters,
  readings,
  previousReadings,
  authors,
  onSaved,
  onDone,
}: Props) {
  const firstMissing = meters.find(
    (meter) => !readings.some((r) => r.meter === meter),
  );
  const [open, setOpen] = useState<Meter | null>(firstMissing ?? null);
  const openRef = useRef(open);
  const finishButton = useRef<HTMLButtonElement>(null);
  const [finishing, setFinishing] = useState(false);
  const [pending, setPending] = useState<Partial<Record<Meter, PendingState>>>(
    {},
  );
  const meterPending = useCallback((meter: Meter, state: PendingState) => {
    setPending((previous) =>
      previous[meter] === state ? previous : { ...previous, [meter]: state },
    );
  }, []);
  const [proposals, setProposals] = useState<
    Partial<Record<Meter, MeterProposal>>
  >({});
  const review = useCallback((meter: Meter, proposal: MeterProposal | null) => {
    setProposals((current) => {
      const next = { ...current };
      if (proposal) next[meter] = proposal;
      else delete next[meter];
      return next;
    });
  }, []);
  const reviewMeters = meters.filter((meter) => proposals[meter]);
  const [exportMessage, setExportMessage] = useState("");
  const [downloading, setDownloading] = useState(false);
  const completed = meters.filter(
    (m) => !pending[m] && readings.some((r) => r.meter === m && r.photo),
  ).length;
  const complete = meters.length > 0 && completed === meters.length;

  const canFinish =
    meters.length > 0 &&
    meters.every((m) =>
      pending[m]
        ? pending[m] === "ready"
        : readings.some((r) => r.meter === m && r.photo),
    );
  useEffect(() => {
    if (!finishing) return;
    if (complete) {
      setFinishing(false);
      onDone();
    } else if (!canFinish) {
      setFinishing(false);
      const blocked = meters.find((m) => pending[m] === "blocked");
      if (blocked) openMeter(blocked);
    }
  }, [finishing, complete, canFinish, onDone, meters, pending]);

  function openMeter(meter: Meter | null) {
    openRef.current = meter;
    setOpen(meter);
  }

  function saved(reading: Reading, allowAdvance: boolean) {
    const isNew = !readings.some((r) => r.meter === reading.meter);
    const next = meters.find(
      (m) => m !== reading.meter && !readings.some((r) => r.meter === m),
    );
    onSaved(reading);
    if (!allowAdvance || openRef.current !== reading.meter) return;
    openMeter(isNew ? (next ?? null) : null);
    requestAnimationFrame(() => {
      if (!next && !finishButton.current?.disabled)
        finishButton.current?.focus();
      else
        document
          .getElementById(
            "meter-heading-" + (isNew && next ? next : reading.meter),
          )
          ?.focus();
    });
  }

  async function getBlob(meter: Meter) {
    const { url } = await photoApi({
      action: "view",
      home: home.id,
      month,
      meter,
    });
    const result = await fetch(url);
    if (!result.ok) throw Error("Fotografia nu a putut fi descărcată.");
    return result.blob();
  }

  return (
    <div className="reading-report">
      <div className="eyebrow">
        <House size={18} aria-hidden="true" />
        {home.name}
      </div>
      <h1>{monthName(month)}</h1>
      <Authors entries={authors} />
      <div className="reading-progress">
        <div>
          {complete && <CircleCheck size={22} aria-hidden="true" />}
          <span id="reading-progress-label">
            {completed} din {meters.length} consumuri completate
          </span>
        </div>
        <Progress
          aria-labelledby="reading-progress-label"
          value={meters.length ? (completed / meters.length) * 100 : 0}
          radius="xl"
          size={7}
        />
      </div>
      <p className="autosave-hint">
        Introdu indexul sau lasă câmpul gol pentru citirea pozei cu AI. Verifică
        valorile propuse înainte să le confirmi.
      </p>
      <div className="meter-list">
        {meters.map((meter) => (
          <MeterForm
            key={meter}
            authors={authors.filter((a) => a.meter === meter)}
            memberId={memberId}
            meter={meter}
            home={home.id}
            month={month}
            onReview={review}
            previousReading={previousReadings.find((r) => r.meter === meter)}
            reading={readings.find((r) => r.meter === meter)}
            expanded={open === meter}
            toggle={() => openMeter(open === meter ? null : meter)}
            finishing={finishing}
            onPending={meterPending}
            onConfirmed={(confirmed) => {
              if (openRef.current !== confirmed) return;
              const next = meters.find(
                (m) =>
                  m !== confirmed &&
                  pending[m] !== "ready" &&
                  !readings.some((r) => r.meter === m),
              );
              openMeter(next ?? null);
              requestAnimationFrame(() => {
                if (next)
                  document.getElementById("meter-heading-" + next)?.focus();
                else if (!finishButton.current?.disabled)
                  finishButton.current?.focus();
              });
            }}
            onSaved={saved}
            getBlob={() => getBlob(meter)}
          />
        ))}
      </div>
      {reviewMeters.length > 0 && (
        <section
          id="review-ai"
          className="report-finish"
          aria-label="Verifică citirile automate"
        >
          <h2>Verifică citirile din poze</h2>
          {reviewMeters.map((m) => (
            <Button
              key={m}
              variant="subtle"
              onClick={() => {
                openMeter(m);
                requestAnimationFrame(() =>
                  document.getElementById("index-" + m)?.focus(),
                );
              }}
            >
              {names[m]} · {proposals[m]?.value} {unit(m)}
            </Button>
          ))}
          <Button
            onClick={() => reviewMeters.forEach((m) => proposals[m]?.confirm())}
          >
            {reviewMeters.length === 1
              ? "Confirm indexul citit"
              : "Confirm indexurile citite"}
          </Button>
        </section>
      )}
      {reviewMeters.length === 0 && (
        <div className="report-finish">
          <p role="status" id="finish-status">
            {finishing
              ? "Se salvează raportul…"
              : complete
                ? "Toate indexurile și fotografiile sunt salvate."
                : canFinish
                  ? "Poți încheia raportul acum."
                  : "Poți încheia raportul după completarea tuturor contoarelor."}
          </p>
          <Button
            ref={finishButton}
            type="button"
            disabled={!canFinish}
            loading={finishing}
            aria-describedby="finish-status"
            leftSection={<PartyPopper size={20} aria-hidden="true" />}
            onClick={() => (complete ? onDone() : setFinishing(true))}
          >
            Gata pe luna asta!
          </Button>
        </div>
      )}
      {readings.length > 0 && (
        <details className="reading-export">
          <summary>Exportă raportul</summary>
          <div className="reading-actions">
            <Button
              variant="light"
              leftSection={<Clipboard size={19} />}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    [
                      home.name + " · " + monthName(month),
                      ...readings.map(
                        (r) =>
                          names[r.meter] +
                          ": " +
                          formatAmount(r.value) +
                          " " +
                          unit(r.meter),
                      ),
                    ].join("\n"),
                  );
                  setExportMessage("Indexurile au fost copiate.");
                } catch {
                  setExportMessage(
                    "Copierea a eșuat. Verifică permisiunea de copiere a browserului.",
                  );
                }
              }}
            >
              Copiază indexurile
            </Button>
            <Button
              variant="light"
              leftSection={<Download size={19} />}
              loading={downloading}
              onClick={async () => {
                setDownloading(true);
                setExportMessage("");
                try {
                  const { default: Zip } = await import("jszip");
                  const zip = new Zip();
                  for (const reading of readings)
                    zip.file(
                      names[reading.meter] + ".jpg",
                      await getBlob(reading.meter),
                    );
                  downloadPhotoFile(
                    await zip.generateAsync({ type: "blob" }),
                    home.name + "-" + month.slice(0, 7) + ".zip",
                  );
                  setExportMessage(
                    "Arhiva cu fotografii este pregătită pentru descărcare.",
                  );
                } catch {
                  setExportMessage("Descărcarea a eșuat. Încearcă din nou.");
                } finally {
                  setDownloading(false);
                }
              }}
            >
              Descarcă pozele
            </Button>
          </div>
          <output>{exportMessage}</output>
        </details>
      )}
    </div>
  );
}
