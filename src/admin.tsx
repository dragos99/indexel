import { useEffect, useRef, useState } from "react";
import { Button, Checkbox, NativeSelect, TextInput } from "@mantine/core";
import {
  Check,
  ChevronDown,
  Copy,
  History,
  House,
  Link2,
  Pencil,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  X,
} from "lucide-react";
import { db, rpc } from "./lib/client";
import { checked, localDay, meters, names, previous, unit } from "./lib/model";
import type { Home, Member, Meter, MeterSet } from "./lib/model";
import type { Json, Tables } from "./lib/database.types";
import "./admin.css";

function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

const dateTime = new Intl.DateTimeFormat("ro-RO", {
  dateStyle: "medium",
  timeStyle: "short",
});

function Invitation({ home }: { home: Home }) {
  const [revision, refresh] = useState(0);
  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(true);
  const [rotating, setRotating] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [manual, setManual] = useState(false);
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const manualInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError("");
    async function load() {
      const row = checked(
        await db
          .from("invitations")
          .select("token")
          .eq("home", home.id)
          .single(),
      );
      if (!row?.token)
        throw new Error("Invitația locuinței este indisponibilă.");
      if (current) setToken(row.token);
    }
    load()
      .catch((e) => {
        if (current) setError(message(e));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [home.id, revision]);

  useEffect(() => {
    if (manual) {
      manualInput.current?.focus();
      manualInput.current?.select();
    }
  }, [manual]);

  const link = token
    ? new URL("/?invite=" + token, window.location.origin).href
    : "";
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setStatus("Link copiat. Îl poți trimite chiriașilor.");
    } catch {
      setManual(true);
      setStatus("Selectează și copiază linkul de mai jos.");
    }
  }
  async function rotate() {
    setRotating(true);
    setError("");
    try {
      checked(await db.rpc("rotate_invite", { h: home.id }));
      setToken("");
      setCopied(false);
      setManual(false);
      setConfirm(false);
      setStatus("Linkul a fost înlocuit.");
      refresh((n) => n + 1);
    } catch (e) {
      setError(message(e));
    } finally {
      setRotating(false);
    }
  }
  return (
    <section
      className="panel adm-invitation"
      aria-labelledby="invitation-title"
    >
      <div className="adm-section-heading">
        <span className="adm-icon">
          <Link2 aria-hidden="true" />
        </span>
        <div>
          <h2 id="invitation-title">Invitație pentru chiriași</h2>
          <p>
            Trimite acest link chiriașilor de la {home.name} ca să se înscrie în
            locuință.
          </p>
        </div>
      </div>
      <div className="actions">
        <Button
          onClick={copy}
          disabled={!link || rotating}
          loading={loading}
          leftSection={copied ? <Check size={19} /> : <Copy size={19} />}
        >
          {copied ? "Link copiat" : "Copiază linkul"}
        </Button>
        {!confirm && token && (
          <Button variant="subtle" onClick={() => setConfirm(true)}>
            Regenerează linkul
          </Button>
        )}
        {!token && !loading && (
          <Button variant="light" onClick={() => refresh((n) => n + 1)}>
            Reîncearcă
          </Button>
        )}
      </div>
      {confirm && (
        <div className="adm-confirm">
          <p>
            Linkul vechi va deveni inutilizabil. Conturile chiriașilor deja
            înscriși rămân active.
          </p>
          <div className="actions">
            <Button variant="light" loading={rotating} onClick={rotate}>
              Confirmă regenerarea
            </Button>
            <Button
              variant="subtle"
              disabled={rotating}
              onClick={() => setConfirm(false)}
            >
              Anulează
            </Button>
          </div>
        </div>
      )}
      <output>{status}</output>
      {manual && link && (
        <TextInput
          ref={manualInput}
          label="Link de invitație"
          value={link}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
        />
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export function HomeForm({
  home,
  sets,
  done,
}: {
  home?: Home;
  sets: MeterSet[];
  done: (homeId: string) => Promise<void>;
}) {
  const [name, setName] = useState(home?.name ?? "");
  const [address, setAddress] = useState(home?.address ?? "");
  const [first, setFirst] = useState(
    (home?.first_month ?? previous(localDay())).slice(0, 7),
  );
  const [selected, setSelected] = useState<Meter[]>(
    () =>
      sets
        .filter((s) => s.home === home?.id)
        .sort((a, b) => b.since.localeCompare(a.since))[0]?.meters ?? meters,
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  return (
    <>
      <h1>{home ? home.name : "Locuință nouă"}</h1>
      {home && (
        <>
          <p>{home.address}</p>
          <Invitation key={home.id} home={home} />
        </>
      )}
      <form
        className="panel adm-form"
        onChange={() => setSaved(false)}
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setSaved(false);
          setError("");
          try {
            const id = await rpc("configure_home", {
              h: home?.id ?? null,
              title: name.trim(),
              street: address.trim(),
              first: first + "-01",
              selected,
            });
            await done(id);
            if (home) setSaved(true);
          } catch (e) {
            setError(message(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <h2>{home ? "Setări locuință" : "Detalii locuință"}</h2>
        <div className="adm-form-grid">
          <TextInput
            required
            label="Denumire"
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
          />
          <TextInput
            required
            disabled={!!home}
            type="month"
            label="Prima lună de consum"
            value={first}
            onChange={(e) => setFirst(e.currentTarget.value)}
          />
          <TextInput
            className="adm-full"
            required
            label="Adresă"
            value={address}
            onChange={(e) => setAddress(e.currentTarget.value)}
          />
        </div>
        <fieldset>
          <legend>Contoare</legend>
          <div className="adm-checks">
            {meters.map((meter) => (
              <Checkbox
                size="lg"
                key={meter}
                label={names[meter]}
                checked={selected.includes(meter)}
                onChange={(e) =>
                  setSelected(
                    e.currentTarget.checked
                      ? [...selected, meter]
                      : selected.filter((v) => v !== meter),
                  )
                }
              />
            ))}
          </div>
        </fieldset>
        {home && (
          <p>
            Modificările contoarelor se aplică începând cu următoarea raportare.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <Button
          type="submit"
          className="adm-primary"
          disabled={!selected.length || !name.trim() || !address.trim()}
          loading={busy}
        >
          {home ? "Salvează locuința" : "Creează locuința"}
        </Button>
        {saved && <output>Setările locuinței au fost salvate.</output>}
      </form>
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

function fields(value: Json | undefined) {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value
    : {};
}

function eventSummary(event: Log) {
  const details = fields(event.details);
  const after = fields(details.after);
  const before = fields(details.before);
  if (event.action.startsWith("readings.")) {
    const meter = meters.find((m) => m === after.meter);
    if (meter && typeof after.value === "number") {
      return (
        names[meter] +
        " · " +
        after.value.toLocaleString("ro-RO", { maximumFractionDigits: 3 }) +
        " " +
        unit(meter)
      );
    }
  }
  if (event.action === "members.UPDATE") {
    const changes: string[] = [];
    if (before.role !== after.role)
      changes.push(
        after.role === "admin" ? "Rol de administrator" : "Rol de chiriaș",
      );
    if (before.active !== after.active)
      changes.push(after.active ? "Acces activat" : "Acces retras");
    if (before.reminders !== after.reminders)
      changes.push(after.reminders ? "Remindere activate" : "Remindere oprite");
    if (before.home !== after.home) changes.push("Locuință modificată");
    return changes.join(" · ");
  }
  return "";
}

export function Admin({
  page,
  homes,
  onChange,
}: {
  page: string;
  homes: Home[];
  onChange: () => void;
}) {
  const [members, setMembers] = useState<Member[]>([]);
  const [logs, setLogs] = useState<Log[]>([]);
  const [actor, setActor] = useState("");
  const [home, setHome] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [filtersOpen, showFilters] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [limit, setLimit] = useState(50);
  const [revision, refresh] = useState(0);
  const usersPage = page === "users";
  const invalidRange = !usersPage && !!from && !!to && from > to;
  useEffect(() => {
    let current = true;
    setError("");
    if (invalidRange) {
      setLoading(false);
      return;
    }
    setLoading(true);
    async function load() {
      let query = db
        .from("events")
        .select("*")
        .order("id", { ascending: false })
        .limit(usersPage ? 1000 : limit);
      if (!usersPage) {
        if (actor) query = query.eq("actor", actor);
        if (home) query = query.eq("home", home);
        if (from)
          query = query.gte("at", new Date(from + "T00:00:00").toISOString());
        if (to)
          query = query.lte("at", new Date(to + "T23:59:59.999").toISOString());
      }
      const [people, events] = await Promise.all([
        db.from("members").select("*").order("email"),
        query,
      ]);
      if (current) {
        setMembers(checked(people) ?? []);
        setLogs(checked(events) ?? []);
      }
    }
    load()
      .catch((e) => {
        if (current) setError(message(e));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [usersPage, actor, home, from, to, limit, revision, invalidRange]);
  const homeNames = new Map(homes.map((h) => [h.id, h.name]));
  const people = new Map(members.map((m) => [m.id, m.display_name || m.email]));
  const latest = new Map<string, string>();
  for (const log of logs)
    if (log.actor && !latest.has(log.actor)) latest.set(log.actor, log.at);
  const term = search.trim().toLocaleLowerCase("ro");
  const matches = members.filter((m) =>
    [m.display_name ?? "", m.email, homeNames.get(m.home ?? "") ?? ""].some(
      (value) => value.toLocaleLowerCase("ro").includes(term),
    ),
  );
  const count = [actor, home, from, to].filter(Boolean).length;
  return (
    <>
      <h1>{usersPage ? "Utilizatori" : "Jurnal de activitate"}</h1>
      {usersPage ? (
        <TextInput
          className="adm-search"
          label="Caută utilizatori"
          type="search"
          placeholder="E-mail sau locuință"
          leftSection={<Search size={20} aria-hidden="true" />}
          value={search}
          onChange={(e) => setSearch(e.currentTarget.value)}
        />
      ) : (
        <div className="adm-filter-area">
          <Button
            variant="light"
            leftSection={<SlidersHorizontal size={19} />}
            rightSection={<ChevronDown size={17} />}
            aria-expanded={filtersOpen}
            aria-controls="journal-filters"
            onClick={() => showFilters(!filtersOpen)}
          >
            Filtre{count ? " (" + count + ")" : ""}
          </Button>
          <div id="journal-filters" hidden={!filtersOpen}>
            <div className="filters">
              <NativeSelect
                label="Utilizator"
                data={[
                  { label: "Toți utilizatorii", value: "" },
                  ...members.map((m) => ({
                    label: m.display_name || m.email,
                    value: m.id,
                  })),
                ]}
                value={actor}
                onChange={(e) => setActor(e.currentTarget.value)}
              />
              <NativeSelect
                label="Locuință"
                data={[
                  { label: "Toate locuințele", value: "" },
                  ...homes.map((h) => ({ label: h.name, value: h.id })),
                ]}
                value={home}
                onChange={(e) => setHome(e.currentTarget.value)}
              />
              <TextInput
                type="date"
                label="De la"
                max={to || undefined}
                value={from}
                onChange={(e) => setFrom(e.currentTarget.value)}
              />
              <TextInput
                type="date"
                label="Până la"
                min={from || undefined}
                value={to}
                onChange={(e) => setTo(e.currentTarget.value)}
              />
              {count > 0 && (
                <Button
                  variant="subtle"
                  leftSection={<X size={18} />}
                  onClick={() => {
                    setActor("");
                    setHome("");
                    setFrom("");
                    setTo("");
                    setLimit(50);
                  }}
                >
                  Șterge filtrele
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
      {usersPage && <output>{notice}</output>}
      {error && (
        <div role="alert">
          {error}
          <Button variant="subtle" onClick={() => refresh((n) => n + 1)}>
            Reîncearcă
          </Button>
        </div>
      )}
      {invalidRange && (
        <p role="alert">
          Data de început trebuie să fie înaintea datei de sfârșit.
        </p>
      )}
      {loading && (
        <p className="adm-state" role="status">
          {usersPage ? "Se încarcă utilizatorii…" : "Se încarcă activitatea…"}
        </p>
      )}
      {(!loading || (usersPage && members.length > 0)) &&
        !error &&
        !invalidRange &&
        (usersPage ? (
          matches.length ? (
            <div className="adm-list">
              {matches.map((m) => (
                <MemberRow
                  key={m.id}
                  member={m}
                  homes={homes}
                  last={latest.get(m.id)}
                  done={() => {
                    setNotice("Accesul a fost salvat pentru " + m.email + ".");
                    refresh((n) => n + 1);
                    onChange();
                  }}
                />
              ))}
            </div>
          ) : (
            <p className="adm-state" role="status">
              {search
                ? "Niciun utilizator nu corespunde căutării."
                : "Niciun utilizator înregistrat."}
            </p>
          )
        ) : (
          <>
            {logs.length ? (
              <div className="adm-list">
                {logs.map((l) => (
                  <article key={l.id} className="adm-event">
                    <span className="adm-icon">
                      <History size={21} aria-hidden="true" />
                    </span>
                    <div>
                      <h2>{actions[l.action] ?? l.action}</h2>
                      <p className="adm-event-change">{eventSummary(l)}</p>
                      <p>
                        {l.actor
                          ? (people.get(l.actor) ?? "Utilizator necunoscut")
                          : "Sistem"}
                        {l.home &&
                          homeNames.get(l.home) &&
                          " · " + homeNames.get(l.home)}
                      </p>
                      {l.subject && people.has(l.subject) && (
                        <p>Cont vizat · {people.get(l.subject)}</p>
                      )}
                      <time dateTime={l.at}>
                        {dateTime.format(new Date(l.at))}
                      </time>
                      <details>
                        <summary>Detalii modificare</summary>
                        <pre>{JSON.stringify(l.details, null, 2)}</pre>
                      </details>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="adm-state" role="status">
                {count
                  ? "Nicio activitate pentru filtrele selectate."
                  : "Nicio activitate înregistrată."}
              </p>
            )}
            {logs.length === limit && (
              <Button variant="light" onClick={() => setLimit(limit + 50)}>
                Mai multe evenimente
              </Button>
            )}
          </>
        ))}
    </>
  );
}

function MemberRow({
  member,
  homes,
  last,
  done,
}: {
  member: Member;
  homes: Home[];
  last?: string;
  done: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [role, setRole] = useState(member.role);
  const [home, setHome] = useState(member.home ?? "");
  const [active, setActive] = useState(member.active);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const roleSelect = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (editing) roleSelect.current?.focus();
  }, [editing]);
  const changed =
    role !== member.role ||
    active !== member.active ||
    home !== (member.home ?? "");
  function close() {
    setEditing(false);
    editButton.current?.focus();
  }
  return (
    <article className="adm-member">
      <div className="adm-member-heading">
        <span className="adm-icon">
          {member.role === "admin" ? (
            <ShieldCheck aria-hidden="true" />
          ) : (
            <UserRound aria-hidden="true" />
          )}
        </span>
        <div className="adm-person">
          <h2>{member.display_name || member.email}</h2>
          {member.display_name && <p>{member.email}</p>}
          <p>
            {member.role === "admin" ? "Administrator" : "Chiriaș"} ·{" "}
            {member.active ? "Acces activ" : "Acces retras"}
          </p>
          <p className="adm-home">
            <House size={16} aria-hidden="true" />
            {member.role === "admin"
              ? "Toate locuințele"
              : (homes.find((h) => h.id === member.home)?.name ??
                "Fără locuință")}
          </p>
          <p>
            Ultima activitate ·{" "}
            {last ? dateTime.format(new Date(last)) : "Fără activitate recentă"}
          </p>
        </div>
        <Button
          ref={editButton}
          variant="light"
          leftSection={<Pencil size={17} />}
          aria-expanded={editing}
          aria-label={
            (editing
              ? "Închide editarea pentru "
              : "Editează accesul pentru ") + member.email
          }
          disabled={busy}
          onClick={() => {
            if (editing) return close();
            setRole(member.role);
            setHome(member.home ?? "");
            setActive(member.active);
            setError("");
            setEditing(true);
          }}
        >
          {editing ? "Închide" : "Editează"}
        </Button>
      </div>
      {editing && (
        <form
          className="adm-editor"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!changed || busy) return;
            setBusy(true);
            setError("");
            try {
              await rpc("manage_member", {
                person: member.id,
                new_role: role,
                enabled: active,
                location: home || null,
              });
              close();
              done();
            } catch (e) {
              setError(message(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="adm-form-grid">
            <NativeSelect
              ref={roleSelect}
              label="Rol"
              value={role}
              data={[
                { value: "tenant", label: "Chiriaș" },
                { value: "admin", label: "Administrator" },
              ]}
              onChange={(e) => setRole(e.currentTarget.value)}
            />
            <NativeSelect
              label="Locuință"
              value={home}
              data={[
                { value: "", label: "Fără locuință" },
                ...homes.map((h) => ({ value: h.id, label: h.name })),
              ]}
              onChange={(e) => setHome(e.currentTarget.value)}
            />
          </div>
          <Checkbox
            size="lg"
            label="Acces activ"
            checked={active}
            onChange={(e) => setActive(e.currentTarget.checked)}
          />
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <Button disabled={!changed} loading={busy} type="submit">
              Salvează accesul
            </Button>
            <Button
              type="button"
              disabled={busy}
              variant="subtle"
              onClick={close}
            >
              Anulează
            </Button>
          </div>
        </form>
      )}
    </article>
  );
}
