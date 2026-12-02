import { useEffect, useState } from "react";
import { Button, TextInput, Checkbox, NativeSelect } from "@mantine/core";
import { db, rpc } from "./lib/client";
import { checked, meters, names, localDay, previous } from "./lib/model";
import type { Home, MeterSet, Member, Meter } from "./lib/model";
import type { Tables } from "./lib/database.types";
export function HomeForm({
  home,
  sets,
  done,
}: {
  home?: Home;
  sets: MeterSet[];
  done: () => void;
}) {
  const [name, N] = useState(home?.name ?? ""),
    [addr, A] = useState(home?.address ?? ""),
    [first, F] = useState(
      (home?.first_month ?? previous(localDay())).slice(0, 7),
    ),
    [selected, S] = useState<Meter[]>(
      sets
        .filter((s) => s.home === home?.id)
        .sort((a, b) => b.since.localeCompare(a.since))[0]?.meters ?? meters,
    ),
    [token, T] = useState(""),
    [msg, M] = useState(""),
    [busy, B] = useState(false);
  async function invitation() {
    if (home) {
      const row = checked(
        await db
          .from("invitations")
          .select("token")
          .eq("home", home.id)
          .single(),
      );
      T(row?.token ?? "");
    }
  }
  useEffect(() => {
    invitation().catch((e) => M(String(e)));
  }, [home?.id]);
  return (
    <>
      <h1>{home ? "Setări locuință" : "Locuință nouă"}</h1>
      <form
        className="panel"
        onSubmit={async (e) => {
          e.preventDefault();
          B(true);
          try {
            await rpc("configure_home", {
              h: home?.id ?? null,
              title: name,
              street: addr,
              first: first + "-01",
              selected,
            });
            done();
          } catch (e) {
            M(String(e));
          } finally {
            B(false);
          }
        }}
      >
        <TextInput
          required
          label="Denumire"
          value={name}
          onChange={(e) => N(e.target.value)}
        />
        <TextInput
          required
          label="Adresă"
          value={addr}
          onChange={(e) => A(e.target.value)}
        />
        <TextInput
          required
          disabled={!!home}
          type="month"
          label="Prima lună de consum"
          value={first}
          onChange={(e) => F(e.target.value)}
        />
        <fieldset>
          <legend>Contoare</legend>
          {meters.map((m) => (
            <Checkbox
              size="lg"
              key={m}
              label={names[m]}
              checked={selected.includes(m)}
              onChange={(e) =>
                S(
                  e.target.checked
                    ? [...selected, m]
                    : selected.filter((v) => v !== m),
                )
              }
            />
          ))}
        </fieldset>
        {home && (
          <p>
            Modificările contoarelor se aplică începând cu următoarea raportare.
          </p>
        )}
        <Button type="submit" disabled={!selected.length} loading={busy}>
          Salvează locuința
        </Button>
      </form>
      {home && (
        <section className="panel">
          <h2>Invitație pentru chiriași</h2>
          <div className="actions">
            <Button
              disabled={!token}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    location.origin + "/?invite=" + token,
                  );
                  M("Link copiat.");
                } catch (e) {
                  M(String(e));
                }
              }}
            >
              Copiază linkul
            </Button>
            <Button
              variant="light"
              onClick={async () => {
                try {
                  checked(await db.rpc("rotate_invite", { h: home.id }));
                  await invitation();
                  M("Linkul a fost regenerat.");
                } catch (e) {
                  M(String(e));
                }
              }}
            >
              Regenerează linkul
            </Button>
          </div>
        </section>
      )}
      <output>{msg}</output>
    </>
  );
}
type Log = Tables<"events">;
const actions: Record<string, string> = {
  "members.INSERT": "Cont creat",
  "members.UPDATE": "Cont actualizat",
  "homes.INSERT": "Locuință creată",
  "homes.UPDATE": "Locuință actualizată",
  "meter_sets.INSERT": "Contoare configurate",
  "meter_sets.UPDATE": "Contoare actualizate",
  "invitations.INSERT": "Invitație creată",
  "invitations.UPDATE": "Invitație regenerată",
  "readings.INSERT": "Index înregistrat",
  "readings.UPDATE": "Index corectat",
};
export function Admin({
  page,
  homes,
  onChange,
}: {
  page: string;
  homes: Home[];
  onChange: () => void;
}) {
  const [members, U] = useState<Member[]>([]),
    [logs, L] = useState<Log[]>([]),
    [actor, A] = useState(""),
    [home, H] = useState(""),
    [from, F] = useState(""),
    [to, T] = useState(""),
    [error, X] = useState(""),
    [limit, P] = useState(50),
    [revision, R] = useState(0);
  useEffect(() => {
    let active = true;
    async function run() {
      const members =
        checked(await db.from("members").select("*").order("email")) ?? [];
      let query = db
        .from("events")
        .select("*")
        .order("id", { ascending: false })
        .limit(page === "users" ? 1000 : limit);
      if (page === "logs") {
        if (actor) query = query.eq("actor", actor);
        if (home) query = query.eq("home", home);
        if (from)
          query = query.gte("at", new Date(from + "T00:00:00").toISOString());
        if (to)
          query = query.lte("at", new Date(to + "T23:59:59.999").toISOString());
      }
      const logs = checked(await query) ?? [];
      if (active) {
        U(members);
        L(logs);
        X("");
      }
    }
    run().catch((e) => X(String(e)));
    return () => {
      active = false;
    };
  }, [page, actor, home, from, to, limit, revision]);
  const homeOptions = [
    { label: "Toate locuințele", value: "" },
    ...homes.map((h) => ({ value: h.id, label: h.name })),
  ];
  return (
    <>
      <h1>{page === "users" ? "Utilizatori" : "Jurnal de activitate"}</h1>
      {error && <p role="alert">{error}</p>}
      {page === "users" ? (
        members.map((m) => (
          <MemberRow
            key={m.id}
            member={m}
            homes={homes}
            last={logs.find((l) => l.actor === m.id)?.at}
            done={() => {
              R((x) => x + 1);
              onChange();
            }}
          />
        ))
      ) : (
        <>
          <div className="filters">
            <NativeSelect
              label="Utilizator"
              data={[
                { label: "Toți utilizatorii", value: "" },
                ...members.map((m) => ({ label: m.email, value: m.id })),
              ]}
              value={actor}
              onChange={(e) => A(e.target.value)}
            />
            <NativeSelect
              label="Locuință"
              data={homeOptions}
              value={home}
              onChange={(e) => H(e.target.value)}
            />
            <TextInput
              type="date"
              label="De la"
              value={from}
              onChange={(e) => F(e.target.value)}
            />
            <TextInput
              type="date"
              label="Până la"
              value={to}
              onChange={(e) => T(e.target.value)}
            />
          </div>
          {logs.map((l) => (
            <article className="panel" key={l.id}>
              <h2>{actions[l.action] ?? l.action}</h2>
              <p>
                {members.find((m) => m.id === l.actor)?.email ?? "Sistem"} ·{" "}
                {new Date(l.at).toLocaleString("ro-RO")}
              </p>
              <span>{homes.find((h) => h.id === l.home)?.name}</span>
              <details>
                <summary>Detalii modificare</summary>
                <pre>{JSON.stringify(l.details, null, 2)}</pre>
              </details>
            </article>
          ))}
          {!logs.length && <p>Nicio activitate pentru filtrele selectate.</p>}
          {logs.length === limit && (
            <Button onClick={() => P(limit + 50)}>Mai multe</Button>
          )}
        </>
      )}
    </>
  );
}
function MemberRow({
  member: m,
  homes,
  last,
  done,
}: {
  member: Member;
  homes: Home[];
  last?: string;
  done: () => void;
}) {
  const [role, R] = useState(m.role),
    [home, H] = useState(m.home ?? ""),
    [active, A] = useState(m.active),
    [msg, M] = useState("");
  return (
    <form
      className="panel"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await rpc("manage_member", {
            person: m.id,
            new_role: role,
            enabled: active,
            location: home || null,
          });
          M("Salvat.");
          done();
        } catch (e) {
          M(String(e));
        }
      }}
    >
      <h2>{m.email}</h2>
      <p>
        Ultima activitate ·{" "}
        {last ? new Date(last).toLocaleString("ro-RO") : "Fără modificări"}
      </p>
      <NativeSelect
        label="Rol"
        value={role}
        data={[
          { value: "tenant", label: "Chiriaș" },
          { value: "admin", label: "Administrator" },
        ]}
        onChange={(e) => R(e.target.value)}
      />
      <NativeSelect
        label="Locuință"
        value={home}
        data={[
          { value: "", label: "Fără locuință" },
          ...homes.map((h) => ({ value: h.id, label: h.name })),
        ]}
        onChange={(e) => H(e.target.value)}
      />
      <Checkbox
        size="lg"
        label="Acces activ"
        checked={active}
        onChange={(e) => A(e.target.checked)}
      />
      <Button type="submit">Salvează accesul</Button>
      <output>{msg}</output>
    </form>
  );
}
