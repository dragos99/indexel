import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { Button, TextInput } from "@mantine/core";
import {
  Camera,
  ChevronDown,
  CircleCheck,
  Droplets,
  Flame,
  Image as ImageIcon,
  Pencil,
  RotateCw,
  X,
  Zap,
} from "lucide-react";
import { canonicalAmount, formatAmount, names, unit } from "./lib/model";
import type { Meter, Reading } from "./lib/model";
import { downloadPhotoFile, photoApi } from "./lib/client";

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

type Draft = {
  value: string;
  photo: Blob | null;
  needsPhoto: boolean;
  base?: Reading;
};

const amountPattern = /^\d{1,13}(\.\d{1,3})?$/;
function normalize(value: string) {
  return value.trim().replace(",", ".");
}
function sameAmount(amount: string, value: Reading["value"]) {
  return (
    amountPattern.test(amount) &&
    canonicalAmount(amount) === canonicalAmount(String(value))
  );
}
function ready(draft: Draft | null) {
  return (
    !!draft &&
    amountPattern.test(normalize(draft.value)) &&
    !!(draft.photo || (draft.base?.photo && !draft.needsPhoto))
  );
}
function changed(draft: Draft | null) {
  if (!draft) return false;
  return (
    !!draft.photo ||
    draft.needsPhoto ||
    (draft.base
      ? !sameAmount(normalize(draft.value), draft.base.value)
      : !!draft.value)
  );
}
function restoreDraft(key: string, reading?: Reading): Draft | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (raw) {
      const entry = JSON.parse(raw);
      if (
        typeof entry.value === "string" &&
        entry.basePhoto === (reading?.photo ?? null)
      ) {
        const draft = {
          value: entry.value,
          photo: null,
          needsPhoto: entry.needsPhoto === true,
          base: reading,
        };
        if (changed(draft)) return draft;
      }
    }
  } catch {
    /* Storage is optional in private browsing. */
  }
  return reading ? null : { value: "", photo: null, needsPhoto: false };
}

type MeterProps = {
  home: string;
  memberId: string;
  month: string;
  meter: Meter;
  reading?: Reading;
  expanded: boolean;
  toggle: () => void;
  onSaved: (reading: Reading, allowAdvance: boolean) => void;
  onPending: (meter: Meter, pending: boolean) => void;
  getBlob: () => Promise<Blob>;
};
export function MeterForm({
  home,
  memberId,
  month,
  meter,
  reading,
  expanded,
  toggle,
  onSaved,
  onPending,
  getBlob,
}: MeterProps) {
  const draftKey = ["indexel", "index", memberId, home, month, meter].join("/");
  const [draft, setDraft] = useState<Draft | null>(() =>
    restoreDraft(draftKey, reading),
  );
  const liveDraft = useRef(draft);
  const lastStorageWrite = useRef<string | null>(null);
  const interacted = useRef(false);
  const [saving, setSaving] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [saveError, setSaveError] = useState("");
  const needsReload = saveError.startsWith("Citirea s-a schimbat.");
  const [photoError, setPhotoError] = useState("");
  const [mediaError, setMediaError] = useState("");
  const [touched, setTouched] = useState(false);
  const [photoPreview, setPhotoPreview] = useState("");
  const [storedPhoto, setStoredPhoto] = useState("");
  const [working, setWorking] = useState<"view" | "download" | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLButtonElement>(null);
  const alive = useRef(false);
  const inFlight = useRef(false);
  const uploaded = useRef<{ photo: Blob; key: string } | null>(null);
  const retrySnapshot = useRef<Draft | null>(null);
  const titleId = "meter-heading-" + meter;
  const panelId = "meter-panel-" + meter;
  const Icon = meter === "electric" ? Zap : meter === "gas" ? Flame : Droplets;
  const dirty = changed(draft);
  const pending = dirty || saving || preparing || !!saveError || !!photoError;
  const amount = normalize(draft?.value ?? "");
  const valid = amountPattern.test(amount);
  const canSave = ready(draft);
  const photo = draft?.photo;

  function updateDraft(next: Draft | null) {
    liveDraft.current = next;
    if (alive.current) setDraft(next);
    try {
      // A newer visit to the same report may already have written another draft.
      if (
        !alive.current &&
        sessionStorage.getItem(draftKey) !== lastStorageWrite.current
      )
        return;
      const text =
        next && changed(next)
          ? JSON.stringify({
              value: next.value,
              basePhoto: next.base?.photo ?? null,
              needsPhoto: !!next.photo || next.needsPhoto,
            })
          : null;
      if (text) sessionStorage.setItem(draftKey, text);
      else sessionStorage.removeItem(draftKey);
      lastStorageWrite.current = text;
    } catch {
      /* Keep editing if browser storage is unavailable. */
    }
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      // Strict Mode immediately remounts the effect. Flush only when the view actually closes.
      queueMicrotask(() => {
        if (!alive.current) flushOnLeave();
      });
    };
  }, []);
  useEffect(() => {
    onPending(meter, pending);
  }, [onPending, meter, pending]);
  useEffect(() => {
    if (!photo) {
      setPhotoPreview("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const persist = useEffectEvent(async function persistLatest(): Promise<void> {
    const retry = retrySnapshot.current;
    const snapshot = retry ?? liveDraft.current;
    if (!snapshot || inFlight.current || !ready(snapshot) || !changed(snapshot))
      return;
    const amount = normalize(snapshot.value);
    inFlight.current = true;
    let drain = true;
    if (alive.current) setSaving(true);
    try {
      let key = snapshot.base?.photo;
      if (snapshot.photo) {
        if (uploaded.current?.photo !== snapshot.photo) {
          const upload = await photoApi(
            {
              action: "upload",
              home,
              month,
              meter,
              size: snapshot.photo.size,
            },
            memberId,
          );
          const response = await fetch(upload.url, {
            method: "PUT",
            headers: { "Content-Type": "image/jpeg", "If-None-Match": "*" },
            body: snapshot.photo,
          });
          if (!response.ok)
            throw Error("Fotografia nu a fost încărcată. Încearcă din nou.");
          uploaded.current = { photo: snapshot.photo, key: upload.key };
        }
        key = uploaded.current.key;
      }
      if (!key) throw Error("Fotografia nu a putut fi identificată.");
      if (!retry && liveDraft.current !== snapshot) return;
      // The reply may be lost after a successful write. Retry the identical write before a newer edit.
      retrySnapshot.current = snapshot;
      await photoApi(
        {
          action: "save",
          home,
          month,
          meter,
          key,
          amount,
          previousPhoto: snapshot.base?.photo,
        },
        memberId,
      );
      retrySnapshot.current = null;
      const saved = {
        home,
        month,
        meter,
        value: canonicalAmount(amount),
        photo: key,
      };
      const latest = liveDraft.current;
      const current = latest === snapshot;
      const moveOn =
        alive.current && current && document.activeElement !== inputRef.current;
      if (latest) {
        updateDraft(
          moveOn
            ? null
            : {
                ...latest,
                base: saved,
                photo: latest.photo === snapshot.photo ? null : latest.photo,
                needsPhoto:
                  latest.photo === snapshot.photo ? false : latest.needsPhoto,
              },
        );
      }
      if (uploaded.current?.photo === snapshot.photo) uploaded.current = null;
      if (alive.current) {
        setStoredPhoto("");
        setJustSaved(true);
      }
      onSaved(saved, moveOn);
    } catch (e) {
      drain = false;
      if (alive.current)
        setSaveError(
          e instanceof Error && !(e instanceof TypeError)
            ? e.message
            : "Salvarea a eșuat. Verifică conexiunea și încearcă din nou.",
        );
    } finally {
      inFlight.current = false;
      if (alive.current) setSaving(false);
      else if (drain && ready(liveDraft.current) && changed(liveDraft.current))
        await persistLatest();
    }
  });
  const flushOnLeave = useEffectEvent(() => {
    if (!saveError && !photoError) void persist();
  });
  useEffect(() => {
    // A previous visit may finish its write just after this view has reopened.
    if (
      reading &&
      draft &&
      ((!expanded && !changed(draft) && !saving && !preparing) ||
        (!interacted.current &&
          reading.photo !== draft.base?.photo &&
          sameAmount(normalize(draft.value), reading.value)))
    )
      updateDraft(null);
  }, [reading, draft, expanded, saving, preparing]);
  useEffect(() => {
    if (saving || preparing || saveError || photoError) return;
    if (!retrySnapshot.current && (!dirty || !canSave)) return;
    const timer = window.setTimeout(() => {
      void persist();
    }, 750);
    return () => window.clearTimeout(timer);
  }, [draft, dirty, canSave, saving, preparing, saveError, photoError]);

  async function selectPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || !liveDraft.current) return;
    interacted.current = true;
    setPreparing(true);
    setPhotoError("");
    setJustSaved(false);
    updateDraft({ ...liveDraft.current, photo: null, needsPhoto: true });
    try {
      const ready = await preparePhoto(file);
      if (liveDraft.current)
        updateDraft({ ...liveDraft.current, photo: ready, needsPhoto: false });
    } catch {
      if (alive.current)
        setPhotoError(
          "Fotografia nu poate fi deschisă. Fă o altă poză sau alege o imagine JPG ori PNG.",
        );
    } finally {
      if (alive.current) setPreparing(false);
      else flushOnLeave();
    }
  }
  function cancel() {
    interacted.current = true;
    setMediaError("");
    setSaveError("");
    setPhotoError("");
    setTouched(false);
    setJustSaved(false);
    uploaded.current = null;
    retrySnapshot.current = null;
    updateDraft(
      reading || draft?.base
        ? null
        : { value: "", photo: null, needsPhoto: false },
    );
    headingRef.current?.focus();
  }
  let status = reading ? "Completat" : "De completat";
  let hint = justSaved && !pending ? "Index salvat automat." : "";
  if (saving) {
    status = hint = "Se salvează…";
  } else if (preparing) {
    status = hint = "Se pregătește fotografia…";
  } else if (saveError) {
    status = "Salvare nereușită";
  } else if (photoError) {
    status = "Verifică fotografia";
  } else if (dirty && draft) {
    if (!valid) {
      status = draft.value ? "Verifică indexul" : "Adaugă indexul";
      if (photo) hint = "Fotografia este pregătită. Introdu indexul.";
    } else if (!canSave) {
      status = "Adaugă fotografia";
      hint = "Adaugă o fotografie pentru a salva indexul.";
    } else {
      status = "În curs de salvare";
      hint = "Indexul se va salva automat.";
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
            <span
              className={
                reading && !pending ? "meter-state is-saved" : "meter-state"
              }
            >
              {reading && !pending && (
                <CircleCheck size={16} aria-hidden="true" />
              )}
              {status}
            </span>
          </span>
          {reading && (
            <span className="meter-value">
              {formatAmount(reading.value)} <small>{unit(meter)}</small>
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
        {draft ? (
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              setTouched(true);
              inputRef.current?.blur();
            }}
          >
            <TextInput
              id={"index-" + meter}
              ref={inputRef}
              required
              label={"Index (" + unit(meter) + ")"}
              inputMode="decimal"
              autoComplete="off"
              value={draft.value}
              error={
                touched && !valid && (dirty || draft.value)
                  ? "Introdu cel mult 13 cifre, cu maximum 3 zecimale."
                  : undefined
              }
              onBlur={() => setTouched(true)}
              onChange={(event) => {
                interacted.current = true;
                updateDraft({ ...draft, value: event.currentTarget.value });
                setTouched(false);
                setJustSaved(false);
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
                    type="button"
                    variant="subtle"
                    disabled={saving || preparing || !!retrySnapshot.current}
                    leftSection={<X size={18} />}
                    onClick={() => {
                      updateDraft({ ...draft, photo: null, needsPhoto: false });
                      uploaded.current = null;
                      setPhotoError("");
                      cameraRef.current?.focus();
                    }}
                  >
                    Elimină poza
                  </Button>
                </div>
              )}
              {draft.base && !photo && !draft.needsPhoto && (
                <p className="photo-retained">
                  Poza salvată se păstrează dacă nu alegi alta.
                </p>
              )}
              <div className="meter-photo-options">
                <label className="pick">
                  <Camera size={20} aria-hidden="true" /> Fă o poză
                  <input
                    ref={cameraRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    disabled={saving || preparing || !!retrySnapshot.current}
                    onChange={selectPhoto}
                  />
                </label>
                <label className="pick">
                  <ImageIcon size={20} aria-hidden="true" /> Alege din galerie
                  <input
                    type="file"
                    accept="image/*"
                    disabled={saving || preparing || !!retrySnapshot.current}
                    onChange={selectPhoto}
                  />
                </label>
              </div>
            </fieldset>
            <p className="photo-retained" role="status" hidden={!hint}>
              {hint}
            </p>
            {saveError && (
              <div>
                <p role="alert">{saveError}</p>
                <Button
                  type="button"
                  variant="light"
                  leftSection={<RotateCw size={18} />}
                  onClick={() =>
                    needsReload ? window.location.reload() : setSaveError("")
                  }
                >
                  {needsReload ? "Reîncarcă raportul" : "Reîncearcă"}
                </Button>
              </div>
            )}
            {photoError && <p role="alert">{photoError}</p>}
            {(dirty || saveError || photoError) && !saving && !preparing && (
              <div className="reading-actions">
                <Button type="button" variant="subtle" onClick={cancel}>
                  Anulează modificările
                </Button>
              </div>
            )}
          </form>
        ) : (
          reading && (
            <>
              <div className="reading-actions">
                <Button
                  variant="light"
                  leftSection={<ImageIcon size={18} />}
                  disabled={!!working}
                  loading={working === "view"}
                  onClick={async () => {
                    if (storedPhoto) {
                      setStoredPhoto("");
                      return;
                    }
                    setWorking("view");
                    setMediaError("");
                    try {
                      setStoredPhoto(
                        (await photoApi({ action: "view", home, month, meter }))
                          .url,
                      );
                    } catch {
                      setMediaError(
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
                  disabled={!!working}
                  leftSection={<Pencil size={18} />}
                  onClick={() => {
                    updateDraft({
                      base: reading,
                      value: String(reading.value).replace(".", ","),
                      photo: null,
                      needsPhoto: false,
                    });
                    setTouched(false);
                    setJustSaved(false);
                    setMediaError("");
                    requestAnimationFrame(() => inputRef.current?.focus());
                  }}
                >
                  Corectează
                </Button>
                <Button
                  variant="subtle"
                  disabled={!!working}
                  loading={working === "download"}
                  onClick={async () => {
                    setWorking("download");
                    setMediaError("");
                    try {
                      downloadPhotoFile(await getBlob(), names[meter] + ".jpg");
                    } catch {
                      setMediaError("Descărcarea a eșuat. Încearcă din nou.");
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
                    setMediaError(
                      "Fotografia nu a putut fi afișată. Deschide-o din nou.",
                    );
                  }}
                />
              )}
              {mediaError && (
                <p className="meter-error" role="alert">
                  {mediaError}
                </p>
              )}
            </>
          )
        )}
      </div>
    </section>
  );
}
