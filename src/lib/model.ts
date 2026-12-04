import type { Tables, Enums } from "./database.types";
export type Meter = Enums<"meter">;
export type Home = Tables<"homes">;
// Preserve all 16 decimal digits when PostgREST returns the reading.
export type Reading = Omit<Tables<"readings">, "value"> & { value: string };
export type Member = Tables<"members">;
export type MeterSet = Tables<"meter_sets">;
export const names: Record<Meter, string> = {
  cold_bath: "Apă rece · baie",
  hot_bath: "Apă caldă · baie",
  cold_kitchen: "Apă rece · bucătărie",
  hot_kitchen: "Apă caldă · bucătărie",
  gas: "Gaze",
  electric: "Curent",
};
export const meters = Object.keys(names).filter((x): x is Meter => x in names);
export function unit(m: Meter) {
  return m === "electric" ? "kWh" : "m³";
}
export function canonicalAmount(amount: string) {
  const [whole, fraction = ""] = String(amount).split(".");
  const decimals = fraction.replace(/0+$/, "");
  return whole.replace(/^0+(?=\d)/, "") + (decimals ? "." + decimals : "");
}
export function formatAmount(amount: string) {
  const [whole, fraction] = canonicalAmount(amount).split(".");
  const grouped = Number(whole).toLocaleString("ro-RO");
  return fraction ? grouped + "," + fraction : grouped;
}
export function monthName(month: string, { includeYear = true } = {}) {
  return new Intl.DateTimeFormat("ro-RO", {
    month: "long",
    year: includeYear ? "numeric" : undefined,
    timeZone: "UTC",
  }).format(new Date(month + "T12:00:00Z"));
}
export function localDay(date = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Bucharest",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}
export function previous(month: string) {
  const d = new Date(month.slice(0, 7) + "-01T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 10);
}
export function months(first: string) {
  const result: string[] = [];
  for (let m = previous(localDay()); m >= first; m = previous(m))
    result.push(m);
  return result;
}
export function required(sets: MeterSet[], home: string, month: string) {
  return (
    sets
      .filter((s) => s.home === home && s.since <= month)
      .sort((a, b) => b.since.localeCompare(a.since))[0]?.meters ?? []
  );
}
export function checked<T>(r: { data: T; error: { message: string } | null }) {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}
export function validMonth(s: string) {
  return /^\d{4}-(0[1-9]|1[0-2])-01$/.test(s);
}

export function readingDifference(current: string, previous: string) {
  function thousandths(value: string) {
    const [whole, fraction = ""] = String(value).split(".");
    return BigInt(whole + fraction.padEnd(3, "0"));
  }
  const difference = thousandths(current) - thousandths(previous);
  const absolute = difference < 0n ? -difference : difference;
  const amount = formatAmount(
    String(absolute / 1000n) + "." + String(absolute % 1000n).padStart(3, "0"),
  );
  return (difference > 0n ? "+" : difference < 0n ? "−" : "") + amount;
}
