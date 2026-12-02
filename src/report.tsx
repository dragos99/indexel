import { useState } from "react";
import { Button, Progress, TextInput } from "@mantine/core";
import {
  Camera,
  Droplets,
  Flame,
  Zap,
  Clipboard,
  Download,
  Check,
  Image as ImageIcon,
} from "lucide-react";
import { monthName, names, unit } from "./lib/model";
import type { Home, Meter, Reading } from "./lib/model";
import { photoApi } from "./lib/client";
async function jpeg(file: File) {
  const image = await createImageBitmap(file);
  try {
    const ratio = Math.min(1, 2200 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * ratio);
    canvas.height = Math.round(image.height * ratio);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Camera nu este disponibilă.");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error("Imagine indisponibilă."))),
        "image/jpeg",
        0.88,
      ),
    );
  } finally {
    image.close();
  }
}
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
type Props = {
  home: Home;
  month: string;
  meters: Meter[];
  readings: Reading[];
  refresh: () => void;
};
export function Report({ home, month, meters, readings, refresh }: Props) {
  const [msg, M] = useState(""),
    [busy, B] = useState(false);
  async function getBlob(meter: Meter) {
    const { url } = await photoApi({
      action: "view",
      home: home.id,
      month,
      meter,
    });
    const r = await fetch(url);
    if (!r.ok) throw Error("Descărcarea a eșuat.");
    return r.blob();
  }
  return (
    <>
      <div className="eyebrow">{home.name}</div>
      <h1>{monthName(month)}</h1>
      <div className="report-progress">
        <p id="report-progress-label">{readings.length} din {meters.length} contoare completate</p>
        <Progress aria-labelledby="report-progress-label" value={meters.length ? readings.length / meters.length * 100 : 0} radius="xl" size={8} />
      </div>
      {meters.map((m) => (
        <MeterForm
          key={m}
          meter={m}
          home={home.id}
          month={month}
          reading={readings.find((r) => r.meter === m)}
          refresh={refresh}
          getBlob={() => getBlob(m)}
        />
      ))}
      {readings.length > 0 && (
        <div className="panel">
          <h2>Preia raportul</h2>
          <div className="actions">
            <Button
              variant="light"
              leftSection={<Clipboard />}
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
                  M("Indexuri copiate.");
                } catch {
                  M("Copierea a eșuat.");
                }
              }}
            >
              Copiază indexurile
            </Button>
            <Button
              variant="light"
              loading={busy}
              leftSection={<Download />}
              onClick={async () => {
                B(true);
                try {
                  const { default: Zip } = await import("jszip");
                  const zip = new Zip();
                  for (const r of readings)
                    zip.file(names[r.meter] + ".jpg", await getBlob(r.meter));
                  download(
                    await zip.generateAsync({ type: "blob" }),
                    home.name + "-" + month.slice(0, 7) + ".zip",
                  );
                } catch (e) {
                  M(String(e));
                } finally {
                  B(false);
                }
              }}
            >
              Descarcă pozele
            </Button>
          </div>
          <output>{msg}</output>
        </div>
      )}
    </>
  );
}
function MeterForm({
  meter,
  home,
  month,
  reading,
  refresh,
  getBlob,
}: {
  meter: Meter;
  home: string;
  month: string;
  reading?: Reading;
  refresh: () => void;
  getBlob: () => Promise<Blob>;
}) {
  const [edit, E] = useState(!reading),
    [value, V] = useState(String(reading?.value ?? "")),
    [file, F] = useState<File | null>(null),
    [busy, B] = useState(false),
    [msg, M] = useState(""),
    [preview, P] = useState("");
  const Icon = meter === "electric" ? Zap : meter === "gas" ? Flame : Droplets;
  function selectPhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const selected = event.currentTarget.files?.[0];
    if (selected) {
      F(selected);
      M("");
    }
    event.currentTarget.value = "";
  }
  return (
    <section className="panel">
      <div className="meterTitle">
        <span className={"tile " + meter}>
          <Icon />
        </span>
        <h2>{names[meter]}</h2>
        {reading && <Check aria-label="Completat" />}
      </div>
      {edit ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!file && !reading?.photo) {
              M("Fă o poză sau alege o fotografie din galerie.");
              return;
            }
            B(true);
            M("");
            try {
              let key = reading?.photo;
              if (file) {
                const blob = await jpeg(file);
                const up = await photoApi({
                  action: "upload",
                  home,
                  month,
                  meter,
                  size: blob.size,
                });
                const res = await fetch(up.url, {
                  method: "PUT",
                  headers: {
                    "Content-Type": "image/jpeg",
                    "If-None-Match": "*",
                  },
                  body: blob,
                });
                if (!res.ok) throw Error("Încărcarea fotografiei a eșuat.");
                key = up.key;
              }
              await photoApi({
                action: "save",
                home,
                month,
                meter,
                key,
                amount: value.trim().replace(",", "."),
                previousPhoto: reading?.photo,
              });
              F(null);
              E(false);
              P("");
              refresh();
              M("Salvat.");
            } catch (err) {
              M(String(err));
            } finally {
              B(false);
            }
          }}
        >
          <TextInput
            required
            label={"Index (" + unit(meter) + ")"}
            inputMode="decimal"
            pattern="[0-9]{1,13}([,.][0-9]{1,3})?"
            value={value}
            onChange={(e) => V(e.target.value)}
          />
          <div className="photo-options" role="group" aria-label={"Fotografie · " + names[meter]}>
            <label className="pick">
              <Camera aria-hidden="true" /> Fă o poză
              <input type="file" accept="image/*" capture="environment" disabled={busy} onChange={selectPhoto} />
            </label>
            <label className="pick">
              <ImageIcon aria-hidden="true" /> Alege din galerie
              <input type="file" accept="image/*" disabled={busy} onChange={selectPhoto} />
            </label>
          </div>
          {file && <span role="status">Fotografie selectată: {file.name}</span>}
          <Button type="submit" loading={busy}>
            Salvează contorul
          </Button>
        </form>
      ) : (
        reading && (
          <>
            <p className="amount">
              {reading.value.toLocaleString("ro-RO")}{" "}
              <small>{unit(meter)}</small>
            </p>
            <div className="actions">
              <Button
                variant="light"
                onClick={() => {
                  V(String(reading.value));
                  E(true);
                }}
              >
                Corectează
              </Button>
              <Button
                variant="subtle"
                leftSection={<ImageIcon />}
                onClick={async () => {
                  try {
                    P(
                      (await photoApi({ action: "view", home, month, meter }))
                        .url,
                    );
                  } catch (e) {
                    M(String(e));
                  }
                }}
              >
                Vezi poza
              </Button>
              <Button
                variant="subtle"
                onClick={async () => {
                  try {
                    download(await getBlob(), names[meter] + ".jpg");
                  } catch (e) {
                    M(String(e));
                  }
                }}
              >
                Descarcă
              </Button>
            </div>
            {preview && (
              <img
                className="photo"
                src={preview}
                alt={"Contor " + names[meter]}
              />
            )}
          </>
        )
      )}
      <output>{msg}</output>
    </section>
  );
}
