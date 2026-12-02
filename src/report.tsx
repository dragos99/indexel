import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { Button, Progress, TextInput } from "@mantine/core";
import {
  Camera,
  Check,
  ChevronDown,
  CircleCheck,
  Clipboard,
  Download,
  Droplets,
  Flame,
  House,
  Image as ImageIcon,
  Pencil,
  X,
  Zap,
} from "lucide-react";
import { monthName, names, unit } from "./lib/model";
import type { Home, Meter, Reading } from "./lib/model";
import { photoApi } from "./lib/client";
import "./report.css";

async function preparePhoto(file: File) {
  const source = URL.createObjectURL(file);
  const image = new Image();
  try {
    image.src = source;
    await image.decode();
    const scale = Math.min(
      1,
      2200 / Math.max(image.naturalWidth, image.naturalHeight),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error();
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(Error())),
        "image/jpeg",
        0.88,
      ),
    );
  } finally {
    URL.revokeObjectURL(source);
  }
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

type Props = {
  home: Home;
  month: string;
  meters: Meter[];
  readings: Reading[];
  onSaved: (reading: Reading) => void;
};

export function Report({ home, month, meters, readings, onSaved }: Props) {
  const firstMissing = meters.find(
    (meter) => !readings.some((r) => r.meter === meter),
  );
  const [open, setOpen] = useState<Meter | null>(firstMissing ?? null);
  const openRef = useRef(open);
  const [notice, setNotice] = useState("");
  const [exportMessage, setExportMessage] = useState("");
  const [downloading, setDownloading] = useState(false);
  const completed = meters.filter((m) =>
    readings.some((r) => r.meter === m),
  ).length;

  function openMeter(meter: Meter | null) {
    openRef.current = meter;
    setOpen(meter);
  }

  function saved(reading: Reading) {
    const isNew = !readings.some((r) => r.meter === reading.meter);
    const next = meters.find(
      (m) => m !== reading.meter && !readings.some((r) => r.meter === m),
    );
    onSaved(reading);
    setNotice(
      names[reading.meter] +
        " · Index salvat." +
        (isNew && !next ? " Raportul este complet." : ""),
    );
    if (openRef.current === reading.meter) {
      openMeter(isNew ? (next ?? null) : null);
      const target = isNew && next ? next : reading.meter;
      requestAnimationFrame(() =>
        document.getElementById("meter-heading-" + target)?.focus(),
      );
    }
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
      <div className="reading-progress">
        <div>
          {completed === meters.length && completed > 0 && (
            <CircleCheck size={22} aria-hidden="true" />
          )}
          <span id="reading-progress-label">
            {completed} din {meters.length} contoare completate
          </span>
        </div>
        <Progress
          aria-labelledby="reading-progress-label"
          value={meters.length ? (completed / meters.length) * 100 : 0}
          radius="xl"
          size={7}
        />
      </div>
      <div className="reading-notice" role="status">
        {notice && (
          <>
            <Check size={20} aria-hidden="true" />
            {notice}
          </>
        )}
      </div>
      <div className="meter-list">
        {meters.map((meter) => (
          <MeterForm
            key={meter}
            meter={meter}
            home={home.id}
            month={month}
            reading={readings.find((r) => r.meter === meter)}
            expanded={open === meter}
            toggle={() => openMeter(open === meter ? null : meter)}
            onSaved={saved}
            getBlob={() => getBlob(meter)}
          />
        ))}
      </div>
      {readings.length > 0 && (
        <section className="reading-export">
          <h2>Exportă raportul</h2>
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
                          r.value.toLocaleString("ro-RO") +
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
                  download(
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
        </section>
      )}
    </div>
  );
}

type MeterProps = {
  home: string;
  month: string;
  meter: Meter;
  reading?: Reading;
  expanded: boolean;
  toggle: () => void;
  onSaved: (reading: Reading) => void;
  getBlob: () => Promise<Blob>;
};

function MeterForm({
  home,
  month,
  meter,
  reading,
  expanded,
  toggle,
  onSaved,
  getBlob,
}: MeterProps) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [storedPhoto, setStoredPhoto] = useState("");
  const [working, setWorking] = useState<
    "photo" | "save" | "view" | "download" | null
  >(null);
  const [error, setError] = useState("");
  const [valueError, setValueError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLButtonElement>(null);
  const original = useRef<Reading | undefined>(undefined);
  const showForm = editing || !reading;
  const Icon = meter === "electric" ? Zap : meter === "gas" ? Flame : Droplets;
  const titleId = "meter-heading-" + meter;
  const panelId = "meter-panel-" + meter;
  const hasDraft = showForm && Boolean(value || photo);
  const busy = working !== null;

  useEffect(() => {
    if (!photo) {
      setPhotoPreview("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function reset() {
    setValue("");
    setPhoto(null);
    setStoredPhoto("");
    setEditing(false);
    setError("");
    setValueError("");
    original.current = undefined;
  }

  async function selectPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setWorking("photo");
    setError("");
    try {
      setPhoto(await preparePhoto(file));
    } catch {
      setError(
        "Fotografia nu poate fi deschisă. Fă o altă poză sau alege o imagine JPG ori PNG.",
      );
    } finally {
      setWorking(null);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const amount = value.trim().replace(",", ".");
    if (!/^\d{1,13}(\.\d{1,3})?$/.test(amount)) {
      setValueError(
        "Introdu un index de cel mult 13 cifre, cu maximum 3 zecimale.",
      );
      inputRef.current?.focus();
      return;
    }
    if (!photo && !original.current?.photo) {
      setError("Adaugă o fotografie a contorului pentru a salva indexul.");
      cameraRef.current?.focus();
      return;
    }
    setError("");
    setWorking("save");
    try {
      let key = original.current?.photo;
      if (photo) {
        const upload = await photoApi({
          action: "upload",
          home,
          month,
          meter,
          size: photo.size,
        });
        const response = await fetch(upload.url, {
          method: "PUT",
          headers: {
            "Content-Type": "image/jpeg",
            "If-None-Match": "*",
          },
          body: photo,
        });
        if (!response.ok)
          throw Error("Fotografia nu a fost încărcată. Încearcă din nou.");
        key = upload.key;
      }
      if (!key) throw Error("Adaugă o fotografie a contorului.");
      await photoApi({
        action: "save",
        home,
        month,
        meter,
        key,
        amount,
        previousPhoto: original.current?.photo,
      });
      reset();
      onSaved({ home, month, meter, value: Number(amount), photo: key });
    } catch (e) {
      setError(
        e instanceof Error && !(e instanceof TypeError)
          ? e.message
          : "Salvarea a eșuat. Verifică conexiunea și încearcă din nou.",
      );
    } finally {
      setWorking(null);
    }
  }

  return (
    <section className="meter-row" data-expanded={expanded}>
      <h2>
        <button
          className="meter-heading"
          type="button"
          ref={headingRef}
          id={titleId}
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={toggle}
        >
          <span className={"tile " + meter}>
            <Icon aria-hidden="true" />
          </span>
          <span className="meter-name">
            {names[meter]}
            <span className={reading ? "meter-state is-saved" : "meter-state"}>
              {reading && <CircleCheck size={16} aria-hidden="true" />}
              {hasDraft
                ? "Modificări nesalvate"
                : reading
                  ? "Completat"
                  : "De completat"}
            </span>
          </span>
          {reading && (
            <span className="meter-value">
              {reading.value.toLocaleString("ro-RO")}{" "}
              <small>{unit(meter)}</small>
            </span>
          )}
          <ChevronDown className="meter-chevron" size={20} aria-hidden="true" />
        </button>
      </h2>
      <div
        className="meter-body"
        id={panelId}
        role="region"
        aria-labelledby={titleId}
        hidden={!expanded}
      >
        {showForm ? (
          <form onSubmit={submit} noValidate>
            <TextInput
              id={"index-" + meter}
              ref={inputRef}
              required
              label={"Index (" + unit(meter) + ")"}
              inputMode="decimal"
              autoComplete="off"
              disabled={working === "save"}
              error={valueError || undefined}
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                setValueError("");
              }}
            />
            <fieldset className="meter-photo">
              <legend>Fotografia contorului</legend>
              {photo && photoPreview && (
                <div className="meter-thumbnail">
                  <img
                    src={photoPreview}
                    alt={"Fotografie selectată pentru " + names[meter]}
                  />
                  <Button
                    variant="subtle"
                    disabled={busy}
                    leftSection={<X size={18} />}
                    onClick={() => {
                      setPhoto(null);
                      setError("");
                      cameraRef.current?.focus();
                    }}
                  >
                    Elimină poza
                  </Button>
                </div>
              )}
              {reading && !photo && (
                <p className="photo-retained">
                  Poza salvată se păstrează dacă nu alegi alta.
                </p>
              )}
              <div className="meter-photo-options">
                <label className="pick">
                  <Camera size={20} aria-hidden="true" /> Fă o poză
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    disabled={busy}
                    ref={cameraRef}
                    onChange={selectPhoto}
                  />
                </label>
                <label className="pick">
                  <ImageIcon size={20} aria-hidden="true" /> Alege din galerie
                  <input
                    type="file"
                    accept="image/*"
                    disabled={busy}
                    onChange={selectPhoto}
                  />
                </label>
              </div>
              {working === "photo" && (
                <span role="status">Se pregătește fotografia…</span>
              )}
            </fieldset>
            <div className="reading-actions">
              <Button
                type="submit"
                disabled={working === "photo"}
                loading={working === "save"}
                leftSection={<Check size={20} />}
              >
                Salvează contorul
              </Button>
              {(editing || hasDraft) && (
                <Button
                  variant="subtle"
                  disabled={busy}
                  onClick={() => {
                    reset();
                    headingRef.current?.focus();
                  }}
                >
                  Anulează
                </Button>
              )}
            </div>
          </form>
        ) : (
          reading && (
            <>
              <div className="reading-actions">
                <Button
                  variant="light"
                  leftSection={<ImageIcon size={18} />}
                  disabled={busy}
                  loading={working === "view"}
                  onClick={async () => {
                    if (storedPhoto) {
                      setStoredPhoto("");
                      return;
                    }
                    setWorking("view");
                    setError("");
                    try {
                      setStoredPhoto(
                        (await photoApi({ action: "view", home, month, meter }))
                          .url,
                      );
                    } catch {
                      setError(
                        "Fotografia nu a putut fi deschisă. Încearcă din nou.",
                      );
                    } finally {
                      setWorking(null);
                    }
                  }}
                >
                  {storedPhoto ? "Închide poza" : "Vezi poza"}
                </Button>
                <Button
                  variant="subtle"
                  disabled={busy}
                  leftSection={<Pencil size={18} />}
                  onClick={() => {
                    original.current = reading;
                    setValue(String(reading.value).replace(".", ","));
                    setEditing(true);
                    setError("");
                    requestAnimationFrame(() => inputRef.current?.focus());
                  }}
                >
                  Corectează
                </Button>
                <Button
                  variant="subtle"
                  disabled={busy}
                  loading={working === "download"}
                  leftSection={<Download size={18} />}
                  onClick={async () => {
                    setError("");
                    setWorking("download");
                    try {
                      download(await getBlob(), names[meter] + ".jpg");
                    } catch {
                      setError("Descărcarea a eșuat. Încearcă din nou.");
                    } finally {
                      setWorking(null);
                    }
                  }}
                >
                  Descarcă
                </Button>
              </div>
              {storedPhoto && (
                <img
                  className="meter-stored-photo"
                  src={storedPhoto}
                  alt={"Contor " + names[meter]}
                  onError={() => {
                    setStoredPhoto("");
                    setError(
                      "Fotografia nu a putut fi afișată. Deschide-o din nou.",
                    );
                  }}
                />
              )}
            </>
          )
        )}
        {error && (
          <p className="meter-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
