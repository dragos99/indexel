import type { Database } from "./lib/database.types";

export type Author =
  Database["public"]["Functions"]["report_authors"]["Returns"][number];

export function Authors({ entries }: { entries: Author[] }) {
  const people = new Map(
    entries.map(({ member_id, label }) => [member_id, label]),
  );
  if (!people.size) return null;
  return (
    <small className="reading-authors">
      Completat de {Array.from(people.values()).join(", ")}
    </small>
  );
}
