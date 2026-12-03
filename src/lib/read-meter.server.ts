import sharp from "sharp";
import { canonicalAmount, type Meter } from "./model";

export async function readMeterPhoto(
  meter: Meter,
  image: unknown,
  signal: AbortSignal,
) {
  if (
    typeof image !== "string" ||
    image.length > 4_000_000 ||
    !image.startsWith("data:image/jpeg;base64,/9j/") ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(image.slice(23))
  ) {
    throw new Error("Fotografia nu poate fi analizată.");
  }
  if (!process.env.GROQ_API_KEY)
    throw new Error("Citirea automată nu este disponibilă momentan.");
  let value = await readOrientation(meter, image, signal);
  if (value !== null || meter === "gas" || meter === "electric") return value;
  const original = Buffer.from(image.slice(23), "base64");
  for (const angle of [270, 180, 90]) {
    signal.throwIfAborted();
    const rotated = await sharp(original, { limitInputPixels: 10_000_000 })
      .rotate(angle)
      .jpeg({ quality: 88 })
      .toBuffer();
    value = await readOrientation(
      meter,
      "data:image/jpeg;base64," + rotated.toString("base64"),
      signal,
    );
    if (value !== null) break;
  }
  return value;
}

async function readOrientation(
  meter: Meter,
  image: string,
  signal: AbortSignal,
) {
  const instruction =
    meter === "gas"
      ? "Read the gas meter reading in whole cubic metres. Read only the white digits on the black background. Ignore all digits on the red background."
      : meter === "electric"
        ? "Read the total imported electricity shown on the display in kWh (1.8.0 if a register is shown). Keep any visible decimal point. Ignore serial numbers and printed ratings."
        : "Read the water meter in whole cubic metres. Read only the black digits on the light wheels. Stop before the first red digit. Ignore the small dials.";
  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.GROQ_API_KEY,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
      body: JSON.stringify({
        model: "qwen/qwen3.8-27b",
        temperature: 0,
        max_completion_tokens: 512,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              instruction +
              (meter === "electric"
                ? ' Return JSON with "value" as a numeric string, or null if the reading is unclear.'
                : ' Return JSON with "value" as a digit string, or null if the reading is unclear.'),
          },
          {
            role: "user",
            content: [{ type: "image_url", image_url: { url: image } }],
          },
        ],
      }),
    },
  );
  if (!response.ok)
    throw new Error("Citirea automată nu este disponibilă momentan.");
  const answer = await response.json();
  const value = JSON.parse(
    answer.choices?.[0]?.message?.content ?? "{}",
  )?.value;
  const pattern =
    meter === "electric" ? /^\d{1,13}(?:\.\d{1,3})?$/ : /^\d{1,13}$/;
  if (value === null) return null;
  if (typeof value !== "string" || !pattern.test(value))
    throw new Error("Rezultat AI invalid.");
  return canonicalAmount(value);
}
