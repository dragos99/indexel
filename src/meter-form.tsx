import { get, set, update } from "idb-keyval";
import { Authors, type Author } from "./authors";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { ActionIcon, Button, Loader, Modal, TextInput } from "@mantine/core";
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
  Maximize2,
} from "lucide-react";
import {
  canonicalAmount,
  formatAmount,
  readingDifference,
  names,
  unit,
} from "./lib/model";
import type { Meter, Reading } from "./lib/model";
import { downloadPhotoFile, photoApi } from "./lib/client";

async function preparePhoto(file: Blob, maxSide = 2200) {
  const source = URL.createObjectURL(file);
  const image = new Image();
  try {
    image.src = source;
    await image.decode();
    const scale = Math.min(
      1,
      maxSide / Math.max(image.naturalWidth, image.naturalHeight),
    );
    const canvas = document.createElement("canvas");
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error();
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, width, height);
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

type UploadReceipt = { key: string; startedAt: number; attached?: boolean };
type PhotoDraft = {
  id: string;
  photo: Blob;
  basePhoto: string | null;
  upload?: UploadReceipt;
};
// The daily cleanup retires unclaimed objects after seven days.
const reusableUploadAge = 6 * 24 * 60 * 60 * 1000;

type Draft = {
  value: string;
  photo: Blob | null;
  needsPhoto: boolean;
  suggestion?: string;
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
function requiresReview(draft: Draft | null) {
  return (
    !!draft?.suggestion && sameAmount(normalize(draft.value), draft.suggestion)
  );
}
function ready(draft: Draft | null) {
  return (
    !!draft &&
    !requiresReview(draft) &&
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
    const raw = localStorage.getItem(key) ?? sessionStorage.getItem(key);
    if (raw) {
      const entry = JSON.parse(raw);
      if (
        typeof entry.value === "string" &&
        entry.basePhoto === (reading?.photo ?? null)
      ) {
        const draft = {
          value: entry.value,
          suggestion:
            typeof entry.suggestion === "string" ? entry.suggestion : undefined,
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

export type PendingState = "ready" | "blocked" | undefined;
export type MeterProposal = { value: string; confirm: () => void };
type MeterProps = {
  authors: Author[];
  home: string;
  memberId: string;
  month: string;
  meter: Meter;
  reading?: Reading;
  previousReading?: Reading;
  onReview: (meter: Meter, proposal: MeterProposal | null) => void;
  expanded: boolean;
  toggle: () => void;
  onConfirmed: (meter: Meter) => void;
  onSaved: (reading: Reading, allowAdvance: boolean) => void;
  finishing: boolean;
  onPending: (meter: Meter, pending: PendingState) => void;
  getBlob: () => Promise<Blob>;
};
export function MeterForm({
  authors,
  home,
  memberId,
  month,
  meter,
  reading,
  previousReading,
  onReview,
  expanded,
  toggle,
  onSaved,
  onConfirmed,
  onPending,
  finishing,
  getBlob,
}: MeterProps) {
  const draftKey = ["indexel", "index", memberId, home, month, meter].join("/");
  const [draft, setDraft] = useState<Draft | null>(() =>
    restoreDraft(draftKey, reading),
  );
  const liveDraft = useRef(draft);
  const photoDraftId = useRef<string | null>(null);
  const [backupStatus, setBackupStatus] = useState("");
  const lastStorageWrite = useRef<string | null>(null);
  const recognitionRequest = useRef<AbortController | null>(null);
  const recognitionVersion = useRef(0);
  // null marks an active recognition request; other values are idle or feedback.
  const [recognition, setRecognition] = useState<string | null>("");
  const interacted = useRef(false);
  const photoChanged = useRef(false);
  const [saving, setSaving] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [saveError, setSaveError] = useState("");
  const needsReload = saveError.startsWith("Citirea s-a schimbat.");
  const [photoError, setPhotoError] = useState("");
  const [mediaError, setMediaError] = useState("");
  const [touched, setTouched] = useState(false);
  const [photoPreview, setPhotoPreview] = useState("");
  const [fullPhoto, setFullPhoto] = useState("");
  useEffect(
    () => () => {
      if (fullPhoto.startsWith("blob:")) URL.revokeObjectURL(fullPhoto);
    },
    [fullPhoto],
  );
  const [storedPhoto, setStoredPhoto] = useState("");
  const [working, setWorking] = useState<"view" | "download" | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLButtonElement>(null);
  const alive = useRef(false);
  const inFlight = useRef(false);
  const uploaded = useRef<{
    photo: Blob;
    startedAt: number;
    result: Promise<UploadReceipt>;
  } | null>(null);

  const titleId = "meter-heading-" + meter;
  const panelId = "meter-panel-" + meter;
  const Icon = meter === "electric" ? Zap : meter === "gas" ? Flame : Droplets;
  const dirty = changed(draft);
  const pending = dirty || saving || preparing || !!saveError || !!photoError;
  const amount = normalize(draft?.value ?? "");
  const valid = amountPattern.test(amount);
  const canSave = ready(draft);
  const photo = draft?.photo;

  const displayed = draft ? (valid ? amount : null) : reading?.value;
  const delta =
    previousReading && displayed != null
      ? readingDifference(displayed, previousReading.value) +
        " " +
        unit(meter) +
        " față de luna trecută"
      : null;

  const confirmedDraft = useRef<Draft | null>(null);
  function confirmProposal(proposal: Draft) {
    if (liveDraft.current !== proposal || !requiresReview(proposal)) return;
    const confirmed = { ...proposal, suggestion: undefined };
    confirmedDraft.current = confirmed;
    updateDraft(confirmed);
    onConfirmed(meter);
  }

  useEffect(() => {
    if (!draft?.photo || !requiresReview(draft)) return;
    const proposal = draft;
    onReview(meter, {
      value: proposal.value,
      confirm() {
        confirmProposal(proposal);
      },
    });
    return () => onReview(meter, null);
  }, [draft, meter, onReview]);

  function updateDraft(next: Draft | null) {
    if (!next?.photo && !next?.needsPhoto && photoDraftId.current) {
      const id = photoDraftId.current;
      try {
        localStorage.setItem(draftKey + "/removed", id);
      } catch {
        /* IndexedDB may still be available. */
      }
      photoDraftId.current = null;
      if (alive.current) setBackupStatus("");
      void update<PhotoDraft | undefined>(draftKey, (old) =>
        old?.id === id ? undefined : old,
      ).catch(() => {});
    }
    liveDraft.current = next;
    if (alive.current) setDraft(next);
    try {
      // A newer visit to the same report may already have written another draft.
      if (
        !alive.current &&
        localStorage.getItem(draftKey) !== lastStorageWrite.current
      )
        return;
      const text =
        next && changed(next)
          ? JSON.stringify({
              value: next.value,
              suggestion: next.suggestion,
              basePhoto: next.base?.photo ?? null,
              needsPhoto: !!next.photo || next.needsPhoto,
            })
          : null;
      if (text) localStorage.setItem(draftKey, text);
      else localStorage.removeItem(draftKey);
      sessionStorage.removeItem(draftKey);
      lastStorageWrite.current = text;
    } catch {
      /* Keep editing if browser storage is unavailable. */
    }
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      recognitionRequest.current?.abort();
      // Strict Mode immediately remounts the effect. Flush only when the view actually closes.
      queueMicrotask(() => {
        if (!alive.current) flushOnLeave();
      });
    };
  }, []);
  useEffect(() => {
    let cancelled = false;
    const version = recognitionVersion.current;
    void get<PhotoDraft>(draftKey)
      .then((saved) => {
        if (cancelled || !saved || photoChanged.current) return;
        let removed = false;
        try {
          removed = localStorage.getItem(draftKey + "/removed") === saved.id;
        } catch {
          /* Storage is optional. */
        }
        if (removed || saved.basePhoto !== (reading?.photo ?? null)) {
          void update<PhotoDraft | undefined>(draftKey, (old) =>
            old?.id === saved.id ? undefined : old,
          ).catch(() => {});
          return;
        }
        const restored = {
          value: "",
          base: reading,
          ...liveDraft.current,
          needsPhoto: false,
          photo: saved.photo,
        };
        photoDraftId.current = saved.id;
        updateDraft(restored);
        if (
          saved.upload?.attached &&
          Date.now() - saved.upload.startedAt < reusableUploadAge
        ) {
          uploaded.current = {
            photo: saved.photo,
            startedAt: saved.upload.startedAt,
            result: Promise.resolve(saved.upload),
          };
          setBackupStatus("Fotografie încărcată.");
        } else {
          void uploadPhoto(saved.photo).catch(() => {});
        }
        if (!restored.value.trim()) void recognize(saved.photo, version);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [draftKey, reading?.photo]);
  const pendingState = !pending
    ? undefined
    : !saveError && !photoError && !preparing && (canSave || (saving && !dirty))
      ? "ready"
      : "blocked";
  useEffect(() => {
    onPending(meter, pendingState);
  }, [onPending, meter, pendingState]);
  useEffect(() => {
    if (!photo) {
      setPhotoPreview("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const lastAmount = useRef<string | null>(
    reading ? canonicalAmount(String(reading.value)) : null,
  );
  const loadedPart = useRef(false);
  useEffect(() => {
    if (!expanded || reading || loadedPart.current) return;
    let cancelled = false;
    void photoApi({ action: "read", home, month, meter }, memberId)
      .then(async (part) => {
        if (cancelled || interacted.current || !liveDraft.current) return;
        if (part.complete) {
          if (!changed(liveDraft.current))
            onSaved(
              { home, month, meter, value: part.value, photo: part.key },
              false,
            );
          return;
        }
        if (
          part.value != null &&
          !liveDraft.current.value &&
          !changed(liveDraft.current)
        ) {
          lastAmount.current = canonicalAmount(part.value);
          updateDraft({ ...liveDraft.current, value: part.value });
        }
        if (part.url && !liveDraft.current.photo) {
          const response = await fetch(part.url);
          if (!response.ok) return;
          const photo = await response.blob();
          if (
            cancelled ||
            interacted.current ||
            !liveDraft.current ||
            liveDraft.current.photo
          )
            return;
          const receipt = { key: part.key, startedAt: Date.now() };
          uploaded.current = {
            photo,
            startedAt: receipt.startedAt,
            result: Promise.resolve(receipt),
          };
          updateDraft({ ...liveDraft.current, photo, needsPhoto: false });
          setBackupStatus("Fotografie salvată.");
          if (!liveDraft.current.value)
            void recognize(photo, recognitionVersion.current);
        }
        loadedPart.current = true;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [expanded, reading, home, month, meter, memberId]);

  function uploadPhoto(photo: Blob): Promise<UploadReceipt> {
    const cached = uploaded.current;
    if (
      cached?.photo === photo &&
      Date.now() - cached.startedAt < reusableUploadAge
    )
      return cached.result;
    const id = photoDraftId.current;
    const startedAt = Date.now();
    const status = (message: string) => {
      if (alive.current && id === photoDraftId.current)
        setBackupStatus(message);
    };
    status("Se încarcă fotografia…");
    const result = (async () => {
      const upload = await photoApi(
        { action: "upload", home, month, meter, size: photo.size },
        memberId,
      );
      const response = await fetch(upload.url, {
        method: "PUT",
        headers: { "Content-Type": "image/jpeg", "If-None-Match": "*" },
        body: photo,
      });
      if (!response.ok)
        throw Error("Fotografia nu a fost încărcată. Încearcă din nou.");
      if (id !== photoDraftId.current)
        throw Error("Fotografia a fost schimbată.");
      const part = await photoApi(
        { action: "photo", home, month, meter, key: upload.key },
        memberId,
      );
      if (
        part.complete &&
        !ready(liveDraft.current) &&
        !requiresReview(liveDraft.current) &&
        !liveDraft.current?.value
      )
        onSaved(
          { home, month, meter, value: part.value, photo: part.key },
          false,
        );
      const receipt: UploadReceipt = {
        key: upload.key,
        startedAt,
        attached: true,
      };
      void update<PhotoDraft | undefined>(draftKey, (old) =>
        old && old.id === id ? { ...old, upload: receipt } : old,
      ).catch(() => {});
      status("Fotografie încărcată.");
      return receipt;
    })().catch((error) => {
      if (uploaded.current?.result === result) uploaded.current = null;
      status(
        "Încărcarea fotografiei a eșuat. Se va reîncerca la salvarea indexului.",
      );
      throw error;
    });
    uploaded.current = { photo, startedAt, result };
    return result;
  }

  const persist = useEffectEvent(async function persistLatest(): Promise<void> {
    const snapshot = liveDraft.current;
    if (
      !snapshot ||
      inFlight.current ||
      requiresReview(snapshot) ||
      !amountPattern.test(normalize(snapshot.value)) ||
      !changed(snapshot)
    )
      return;
    const amount = normalize(snapshot.value);
    inFlight.current = true;
    let drain = true;
    if (alive.current) setSaving(true);
    try {
      const amountWrite =
        lastAmount.current === canonicalAmount(amount)
          ? Promise.resolve(null)
          : photoApi(
              { action: "amount", home, month, meter, amount },
              memberId,
            ).then((part) => {
              lastAmount.current = canonicalAmount(amount);
              return part;
            });
      const [part, receipt] = await Promise.all([
        amountWrite,
        snapshot.photo ? uploadPhoto(snapshot.photo) : Promise.resolve(null),
      ]);
      const key = receipt?.key ?? part?.key ?? snapshot.base?.photo;

      if (!key) return;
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
                suggestion: current ? undefined : latest.suggestion,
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
      onSaved(saved, moveOn && snapshot !== confirmedDraft.current);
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
    if (!saveError) void persist();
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
    if (saving || saveError) return;
    if (!dirty || !valid || requiresReview(draft)) return;
    if (!canSave && lastAmount.current === canonicalAmount(amount)) return;
    const timer = window.setTimeout(
      () => {
        void persist();
      },
      finishing || (draft && confirmedDraft.current === draft) ? 0 : 2000,
    );
    return () => window.clearTimeout(timer);
  }, [
    draft,
    dirty,
    canSave,
    saving,
    preparing,
    saveError,
    photoError,
    finishing,
  ]);

  async function recognize(photo: Blob, version: number) {
    const current = () =>
      alive.current &&
      recognitionVersion.current === version &&
      liveDraft.current?.photo === photo &&
      !liveDraft.current.value.trim();
    if (!current()) return;
    try {
      const input =
        photo.size > 2_999_900 ? await preparePhoto(photo, 1500) : photo;
      if (input.size > 2_999_900) throw Error();
      const image = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(Error());
        reader.readAsDataURL(input);
      });
      if (!current()) return;
      const controller = new AbortController();
      recognitionRequest.current = controller;
      setRecognition(null);
      const result = await photoApi(
        { action: "recognize", home, month, meter, image },
        memberId,
        controller.signal,
      );
      if (!current() || !liveDraft.current) return;
      if (typeof result.value !== "string" || !amountPattern.test(result.value))
        throw Error();
      updateDraft({
        ...liveDraft.current,
        value: result.value.replace(".", ","),
        suggestion: result.value,
      });
      setRecognition("");
    } catch (error) {
      if (current())
        setRecognition(
          error instanceof Error &&
            error.message.startsWith("Limita de citiri AI")
            ? error.message
            : "Introdu indexul manual. Citirea automată nu a dat un rezultat.",
        );
    }
  }

  async function selectPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || !liveDraft.current) return;
    photoChanged.current = true;
    interacted.current = true;
    recognitionRequest.current?.abort();
    const version = ++recognitionVersion.current;
    const value = requiresReview(liveDraft.current)
      ? ""
      : liveDraft.current.value;
    setRecognition("");
    setPreparing(true);
    setPhotoError("");
    setJustSaved(false);
    updateDraft({
      ...liveDraft.current,
      value,
      suggestion: undefined,
      photo: null,
      needsPhoto: true,
    });
    try {
      const ready = await preparePhoto(file);
      if (liveDraft.current) {
        updateDraft({ ...liveDraft.current, photo: ready, needsPhoto: false });
        const id = crypto.randomUUID();
        photoDraftId.current = id;
        void set(draftKey, {
          id,
          photo: ready,
          basePhoto: liveDraft.current.base?.photo ?? null,
        } satisfies PhotoDraft).catch(() => {});
        void uploadPhoto(ready).catch(() => {});
        if (!value.trim()) void recognize(ready, version);
      }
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
    photoChanged.current = true;
    recognitionRequest.current?.abort();
    recognitionVersion.current++;
    setRecognition("");
    interacted.current = true;
    setMediaError("");
    setSaveError("");
    setPhotoError("");
    setTouched(false);
    setJustSaved(false);
    uploaded.current = null;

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
  } else if (requiresReview(draft)) {
    status = "De confirmat";
    hint = "";
  } else if (recognition === null) {
    status = "Citire automată";
    hint = "Se citește indexul din fotografie…";
  } else if (recognition) {
    status = "Adaugă indexul";
    hint = recognition;
  } else if (dirty && draft) {
    if (!valid) {
      status = draft.value ? "Verifică indexul" : "Adaugă indexul";
      if (photo) hint = "Fotografia este pregătită. Introdu indexul.";
    } else if (!canSave) {
      status = "Adaugă fotografia";
      hint =
        lastAmount.current === canonicalAmount(amount)
          ? "Index salvat. Adaugă fotografia."
          : "Se salvează indexul.";
    } else {
      status = "În curs de salvare";
      hint = "Indexul se va salva automat.";
    }
  }
  if (draft && confirmedDraft.current === draft && !saveError)
    status = "Confirmat · se salvează…";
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
            <Authors entries={authors} />
            {!expanded && delta && (
              <small className="reading-delta">{delta}</small>
            )}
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
            <fieldset className="meter-photo">
              <legend>Fotografia contorului</legend>
              {photo && photoPreview && (
                <div className="meter-thumbnail">
                  <button
                    type="button"
                    className="photo-open"
                    aria-label={
                      "Deschide fotografia pe tot ecranul: " + names[meter]
                    }
                    onClick={() => setFullPhoto(URL.createObjectURL(photo))}
                  >
                    <img
                      src={photoPreview}
                      alt={"Fotografie selectată pentru " + names[meter]}
                    />
                    <Maximize2
                      className="photo-expand"
                      size={18}
                      aria-hidden="true"
                    />
                  </button>
                  <ActionIcon
                    className="photo-remove"
                    aria-label="Elimină poza"
                    title="Elimină poza"
                    variant="default"
                    size={44}
                    type="button"
                    disabled={saving || preparing}
                    onClick={() => {
                      const transfer = uploaded.current;
                      if (transfer)
                        void transfer.result
                          .then(({ key }) =>
                            photoApi(
                              { action: "remove", home, month, meter, key },
                              memberId,
                            ),
                          )
                          .catch(() =>
                            setPhotoError(
                              "Eliminarea fotografiei a eșuat. Reîncarcă raportul.",
                            ),
                          );
                      photoChanged.current = true;
                      recognitionRequest.current?.abort();
                      recognitionVersion.current++;
                      setRecognition("");
                      updateDraft({
                        ...draft,
                        value: requiresReview(draft) ? "" : draft.value,
                        suggestion: undefined,
                        photo: null,
                        needsPhoto: false,
                      });
                      uploaded.current = null;
                      setPhotoError("");
                      cameraRef.current?.focus();
                    }}
                  >
                    <X size={20} />
                  </ActionIcon>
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
                    disabled={saving || preparing}
                    onChange={selectPhoto}
                  />
                </label>
                <label className="pick">
                  <ImageIcon size={20} aria-hidden="true" /> Alege din galerie
                  <input
                    type="file"
                    accept="image/*"
                    disabled={saving || preparing}
                    onChange={selectPhoto}
                  />
                </label>
              </div>
              {photo && backupStatus && (
                <p className="photo-retained" role="status">
                  {backupStatus}
                </p>
              )}
            </fieldset>
            <div className="index-entry">
              <TextInput
                id={"index-" + meter}
                ref={inputRef}
                required
                label={"Index (" + unit(meter) + ")"}
                rightSection={
                  recognition === null ? (
                    <Loader
                      size={16}
                      color="var(--accent)"
                      aria-hidden="true"
                    />
                  ) : undefined
                }
                rightSectionPointerEvents="none"
                aria-busy={recognition === null}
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
                  recognitionRequest.current?.abort();
                  recognitionVersion.current++;
                  setRecognition("");
                  const value = event.currentTarget.value;
                  updateDraft({ ...draft, value, suggestion: undefined });
                  setTouched(false);
                  setJustSaved(false);
                }}
              />
              {requiresReview(draft) && (
                <Button
                  type="button"
                  size="compact-md"
                  className="confirm-index"
                  leftSection={<CircleCheck size={18} aria-hidden="true" />}
                  onClick={() => confirmProposal(draft)}
                >
                  Confirmă
                </Button>
              )}
            </div>
            {delta && <small className="reading-delta">{delta}</small>}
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
            {draft.base &&
              (dirty || saveError || photoError) &&
              !saving &&
              !preparing && (
                <div className="reading-actions">
                  <Button
                    type="button"
                    variant="default"
                    leftSection={<X size={18} />}
                    onClick={cancel}
                  >
                    Anulează modificările
                  </Button>
                </div>
              )}
          </form>
        ) : (
          reading && (
            <>
              {delta && <small className="reading-delta">{delta}</small>}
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
                <button
                  type="button"
                  className="photo-open"
                  aria-label={
                    "Deschide fotografia pe tot ecranul: " + names[meter]
                  }
                  onClick={() => setFullPhoto(storedPhoto)}
                >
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
                  <Maximize2
                    className="photo-expand"
                    size={18}
                    aria-hidden="true"
                  />
                </button>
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
      {fullPhoto && (
        <Modal
          opened
          fullScreen
          onClose={() => setFullPhoto("")}
          title={names[meter]}
          closeButtonProps={{ "aria-label": "Închide fotografia", size: 44 }}
          classNames={{
            content: "meter-photo-dialog",
            body: "meter-photo-dialog-body",
          }}
        >
          <img src={fullPhoto} alt={"Fotografia contorului: " + names[meter]} />
        </Modal>
      )}
    </section>
  );
}
