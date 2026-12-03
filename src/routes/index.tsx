import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Button, Loader, Switch, TextInput } from "@mantine/core";
import {
  Bell,
  ChevronLeft,
  Download,
  Gauge,
  House,
  Users,
  History,
  LogOut,
  UserRound,
} from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { db } from "../lib/client";
import { checked, months, required, previous, localDay } from "../lib/model";
import { Login } from "../login";
import { HomeReports, HomesDashboard } from "../dashboard";
import type { Home, Reading, MeterSet, Member } from "../lib/model";
import { AppearanceMenu } from "../appearance";
import { Report } from "../report";
import { Admin, HomeForm } from "../admin";
export const Route = createFileRoute("/")({ component: App });
import type { Author } from "../authors";
type Data = {
  member: Member;
  homes: Home[];
  sets: MeterSet[];
  readings: Reading[];
  authors: Author[];
};
async function loadReadings() {
  const pageSize = 500;
  const readings: Reading[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page =
      checked(
        await db
          .from("readings")
          .select("home,month,meter,photo,value::text")
          .order("home")
          .order("month")
          .order("meter")
          .range(offset, offset + pageSize - 1),
      ) ?? [];
    readings.push(...page);
    if (page.length < pageSize) return readings;
  }
}
async function loadAuthors() {
  const authors: Author[] = [];
  for (let offset = 0; ; offset += 500) {
    const page =
      checked(
        await db
          .rpc("report_authors")
          .order("home")
          .order("month")
          .order("meter")
          .order("member_id")
          .range(offset, offset + 499),
      ) ?? [];
    authors.push(...page);
    if (page.length < 500) return authors;
  }
}
async function load(id: string): Promise<Data> {
  const [member, homes, sets, readings, authors] = await Promise.all([
    db.from("members").select("*").eq("id", id).single(),
    db.from("homes").select("*").order("name"),
    db.from("meter_sets").select("*"),
    loadReadings(),
    loadAuthors(),
  ]);
  const m = checked(member);
  if (!m) throw Error("Profil indisponibil.");
  return {
    member: m,
    homes: checked(homes) ?? [],
    sets: checked(sets) ?? [],
    readings,
    authors,
  };
}
function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined),
    [loaded, setData] = useState<Data>(),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0),
    [search, setSearch] = useState(""),
    [install, setInstall] = useState<{ prompt: () => Promise<void> } | null>(
      null,
    );
  useEffect(() => {
    setSearch(location.search);
    const pop = () => setSearch(location.search);
    const offer = (event: Event) => {
      if ("prompt" in event && typeof event.prompt === "function") {
        event.preventDefault();
        setInstall({
          prompt: async () => {
            if ("prompt" in event && typeof event.prompt === "function")
              await event.prompt();
          },
        });
      }
    };
    window.addEventListener("beforeinstallprompt", offer);
    window.addEventListener("popstate", pop);
    const {
      data: { subscription },
    } = db.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => {
      subscription.unsubscribe();
      window.removeEventListener("popstate", pop);
      window.removeEventListener("beforeinstallprompt", offer);
    };
  }, []);
  const content = useRef<HTMLDivElement>(null);
  const accountReturn = useRef("");
  const go = (params: Record<string, string> = {}) => {
    const next = new URLSearchParams(params);
    const previousSearch = new URLSearchParams(location.search);
    const selectedPeriod = previousSearch.get("period");
    if (!next.has("period") && selectedPeriod)
      next.set("period", selectedPeriod);
    const dest = next.toString();
    history.pushState(null, "", dest ? "/?" + dest : "/");
    setSearch(location.search);
    setError("");
    if (!("period" in params) || "page" in params || "home" in params)
      content.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };
  const refresh = () => setRevision((x) => x + 1);
  useEffect(() => {
    if (!session) {
      setData(undefined);
      return;
    }
    let active = true;
    async function run(id: string) {
      try {
        const invite = new URLSearchParams(location.search).get("invite");
        if (invite) {
          checked(await db.rpc("join_home", { invite }));
          history.replaceState(null, "", "/");
          setSearch("");
        }
        const next = await load(id);
        if (active) {
          setData(next);
          setError("");
        }
      } catch (err) {
        if (active) setError(String(err));
      }
    }
    void run(session.user.id);
    return () => {
      active = false;
    };
  }, [session?.user.id, revision]);
  const data = loaded?.member.id === session?.user.id ? loaded : undefined;
  const params = new URLSearchParams(search),
    page = params.get("page"),
    month = params.get("month"),
    isAdmin = data?.member.active && data.member.role === "admin",
    home = data?.homes.find(
      (h) =>
        h.id === (params.get("home") ?? (!isAdmin ? data.member.home : null)),
    );
  const current = previous(localDay()),
    period = params.get("period") ?? current;
  function saved(reading: Reading) {
    setData((old) => {
      if (!old || old.member.id !== session?.user.id) return old;
      return {
        ...old,
        authors: old.authors.some(
          (a) =>
            a.home === reading.home &&
            a.month === reading.month &&
            a.meter === reading.meter &&
            a.member_id === old.member.id,
        )
          ? old.authors
          : [
              ...old.authors,
              {
                home: reading.home,
                month: reading.month,
                meter: reading.meter,
                member_id: old.member.id,
                label: old.member.display_name || old.member.email,
              },
            ],
        readings: [
          ...old.readings.filter(
            (r) =>
              !(
                r.home === reading.home &&
                r.month === reading.month &&
                r.meter === reading.meter
              ),
          ),
          reading,
        ],
      };
    });
  }
  async function homeSaved(id: string) {
    if (!session) return;
    try {
      const updated = await load(session.user.id);
      setData(updated);
      go({ page: "setup", home: id });
    } catch {
      go({ page: "setup", home: id });
      refresh();
    }
  }
  const inAccount = page === "account";
  useEffect(() => {
    const title = inAccount
      ? "Contul meu"
      : page === "users"
        ? "Utilizatori"
        : page === "logs"
          ? "Jurnal"
          : home?.name || (isAdmin ? "Locuințe" : "");
    document.title = title ? title + " · Indexel" : "Indexel";
  }, [inAccount, page, home?.name, isAdmin]);
  return (
    <>
      <header className="app-header">
        <div className="bar">
          {session && (
            <a className="skip-link" href="#workspace-content">
              Sari la conținut
            </a>
          )}
          <a
            className="brand"
            href="/"
            aria-label="Indexel · Pagina principală"
            onClick={(e) => {
              if (!session || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
                return;
              e.preventDefault();
              go();
            }}
          >
            <span className="brand-icon">
              <Gauge aria-hidden="true" />
            </span>
            Indexel
          </a>
          <div className="header-actions">
            <AppearanceMenu />
            {session && (
              <button
                className="utility-button account"
                aria-current={inAccount ? "page" : undefined}
                onClick={() => {
                  if (!inAccount) {
                    accountReturn.current = search;
                    go({ page: "account" });
                  }
                }}
              >
                <UserRound size={20} aria-hidden="true" /> Cont
              </button>
            )}
          </div>
        </div>
      </header>
      {session === undefined ? (
        <main>
          <Loading />
        </main>
      ) : !session ? (
        <Login invited={params.has("invite")} />
      ) : (
        <main className={"workspace" + (isAdmin ? " admin-workspace" : "")}>
          {isAdmin && (
            <nav className="admin-nav" aria-label="Administrare">
              {[
                { label: "Locuințe", Icon: House, value: "" },
                { label: "Utilizatori", Icon: Users, value: "users" },
                { label: "Jurnal", Icon: History, value: "logs" },
              ].map(({ label, Icon, value }) => (
                <button
                  key={label}
                  aria-current={
                    (page === "setup" ? "" : (page ?? "")) === value
                      ? "page"
                      : undefined
                  }
                  onClick={() => go(value ? { page: value } : {})}
                >
                  <Icon size={20} aria-hidden="true" />
                  {label}
                </button>
              ))}
            </nav>
          )}
          <div
            className="workspace-body"
            id="workspace-content"
            ref={content}
            tabIndex={-1}
          >
            {error && (
              <div role="alert" className="load-error">
                <p>
                  {params.has("invite")
                    ? "Nu am putut deschide invitația. Verifică dacă ai primit cel mai recent link."
                    : error}
                </p>
                <div className="actions">
                  <Button variant="light" onClick={refresh}>
                    Reîncearcă
                  </Button>
                  {params.has("invite") && (
                    <Button
                      variant="subtle"
                      onClick={() => {
                        go();
                        refresh();
                      }}
                    >
                      Mergi la contul tău
                    </Button>
                  )}
                </div>
              </div>
            )}
            {!data ? (
              !error && <Loading />
            ) : inAccount ? (
              <>
                <Back
                  label="Înapoi"
                  onClick={() =>
                    go(
                      Object.fromEntries(
                        new URLSearchParams(accountReturn.current),
                      ),
                    )
                  }
                />
                <Account
                  key={data.member.id}
                  member={data.member}
                  onName={(name) =>
                    setData(
                      (old) =>
                        old && {
                          ...old,
                          member: { ...old.member, display_name: name },
                          authors: old.authors.map((a) =>
                            a.member_id === old.member.id
                              ? { ...a, label: name || old.member.email }
                              : a,
                          ),
                        },
                    )
                  }
                  install={install}
                  onInstall={() => setInstall(null)}
                  onPreference={(enabled) =>
                    setData(
                      (old) =>
                        old && {
                          ...old,
                          member: { ...old.member, reminders: enabled },
                        },
                    )
                  }
                />
              </>
            ) : !data.member.active ? (
              <div className="empty-panel">
                <UserRound />
                <p>Accesul tău este retras. Contactează administratorul.</p>
              </div>
            ) : isAdmin && (page === "users" || page === "logs") ? (
              <Admin page={page} homes={data.homes} onChange={refresh} />
            ) : isAdmin && page === "setup" && (!params.has("home") || home) ? (
              <>
                <Back label="Locuințe" onClick={() => go()} />
                <HomeForm
                  key={home?.id ?? "new"}
                  home={home}
                  sets={data.sets}
                  done={homeSaved}
                />
              </>
            ) : home ? (
              month && months(home.first_month).includes(month) ? (
                <>
                  <Back
                    label="Rapoarte lunare"
                    onClick={() => go({ home: home.id })}
                  />
                  <Report
                    key={data.member.id + home.id + month}
                    memberId={data.member.id}
                    home={home}
                    month={month}
                    authors={data.authors.filter(
                      (a) => a.home === home.id && a.month === month,
                    )}
                    previousReadings={data.readings.filter(
                      (r) => r.home === home.id && r.month === previous(month),
                    )}
                    meters={required(data.sets, home.id, month)}
                    readings={data.readings.filter(
                      (r) => r.home === home.id && r.month === month,
                    )}
                    onSaved={saved}
                    onDone={() => {
                      go({ home: home.id });
                      refresh();
                    }}
                  />
                </>
              ) : (
                <>
                  {isAdmin && <Back label="Locuințe" onClick={() => go()} />}
                  <HomeReports
                    authors={data.authors.filter((a) => a.home === home.id)}
                    home={home}
                    sets={data.sets}
                    readings={data.readings}
                    isAdmin={!!isAdmin}
                    go={go}
                  />
                </>
              )
            ) : isAdmin ? (
              <HomesDashboard
                homes={data.homes}
                sets={data.sets}
                readings={data.readings}
                period={period}
                go={go}
              />
            ) : (
              <>
                <h1>Acces la locuință</h1>
                <p>
                  Deschide linkul de invitație primit de la administrator pentru
                  a vedea rapoartele locuinței tale.
                </p>
              </>
            )}
          </div>
        </main>
      )}
    </>
  );
}
function Loading() {
  return (
    <div role="status" className="loading">
      <Loader size="sm" /> Se încarcă…
    </div>
  );
}
function Back({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="back" onClick={onClick}>
      <ChevronLeft size={19} aria-hidden="true" />
      {label}
    </button>
  );
}
function Account({
  member,
  onName,
  install,
  onInstall,
  onPreference,
}: {
  member: Member;
  onName: (name: string | null) => void;
  install: { prompt: () => Promise<void> } | null;
  onInstall: () => void;
  onPreference: (enabled: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState(member.display_name ?? "");
  const [notice, setNotice] = useState("");
  const standalone = window.matchMedia("(display-mode: standalone)").matches;
  return (
    <>
      <h1>Contul meu</h1>
      <div className="account-identity">
        <span className="building-icon">
          <UserRound />
        </span>
        <div>
          <strong>{member.display_name || member.email}</strong>
          <p>{member.role === "admin" ? "Administrator" : "Chiriaș"}</p>
        </div>
      </div>
      <form
        className="panel account-panel"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          const clean = name.trim();
          setBusy(true);
          setError("");
          setNotice("");
          try {
            checked(await db.rpc("set_display_name", { p_name: clean }));
            onName(clean || null);
            setName(clean);
            setNotice("Numele de afișare a fost salvat.");
          } catch {
            setError("Numele nu a putut fi salvat. Încearcă din nou.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <TextInput
          label="Nume de afișare"
          description="Apare lângă indexurile completate de tine. Dacă lași câmpul gol, apare adresa ta de e-mail."
          autoComplete="name"
          maxLength={80}
          placeholder={member.email}
          value={name}
          disabled={busy}
          onChange={(event) => {
            setName(event.currentTarget.value);
            setNotice("");
          }}
        />
        <Button
          type="submit"
          disabled={busy || name.trim() === (member.display_name ?? "")}
        >
          Salvează numele
        </Button>
        {notice && <p role="status">{notice}</p>}
      </form>
      {member.active && member.role === "tenant" && (
        <section className="panel account-panel">
          <h2>
            <Bell aria-hidden="true" /> Notificări
          </h2>
          <Switch
            size="lg"
            label="Primesc remindere și confirmări prin e-mail"
            disabled={busy}
            checked={member.reminders}
            onChange={async (e) => {
              const enabled = e.currentTarget.checked;
              setBusy(true);
              setError("");
              try {
                checked(await db.rpc("set_reminders", { enabled }));
                onPreference(enabled);
              } catch {
                setError("Setarea nu a fost salvată. Încearcă din nou.");
              } finally {
                setBusy(false);
              }
            }}
          />
          <p>
            Trimitem un e-mail pe 3, apoi zilnic între 6 și 9, dacă mai ai
            contoare de completat. Când raportul este complet, primești o
            confirmare.
          </p>
        </section>
      )}
      {!standalone && (
        <section className="panel account-panel">
          <h2>
            <Download aria-hidden="true" /> Instalare
          </h2>
          {install ? (
            <Button
              variant="light"
              onClick={async () => {
                try {
                  await install.prompt();
                  onInstall();
                } catch {
                  setError(
                    "Instalarea nu a reușit. Încearcă din meniul browserului.",
                  );
                }
              }}
            >
              Instalează Indexel
            </Button>
          ) : (
            <p>
              Alege „Adaugă pe ecranul principal” din meniul browserului sau din
              meniul Partajare pe iPhone.
            </p>
          )}
        </section>
      )}
      {error && <p role="alert">{error}</p>}
      <Button
        variant="subtle"
        leftSection={<LogOut size={18} />}
        onClick={async () => {
          const result = await db.auth.signOut();
          if (result.error)
            setError("Deconectarea nu a reușit. Încearcă din nou.");
        }}
      >
        Deconectare
      </Button>
    </>
  );
}
