import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button, Switch, TextInput } from "@mantine/core";
import {
  Gauge,
  Droplet,
  Mail,
  House,
  UserRound,
  Users,
  History,
  ChevronLeft,
  CircleCheck,
  CalendarDays,
  ChevronRight,
  Plus,
  Settings2,
} from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { db } from "../lib/client";
import {
  checked,
  months,
  monthName,
  required,
  previous,
  localDay,
} from "../lib/model";
import type { Home, Reading, MeterSet, Member } from "../lib/model";
import { AppearanceMenu } from "../appearance";
import { Report } from "../report";
import { Admin, HomeForm } from "../admin";
export const Route = createFileRoute("/")({ component: App });
function Login() {
  const [email, E] = useState(""),
    [code, C] = useState(""),
    [sent, S] = useState(false),
    [busy, B] = useState(false),
    [error, X] = useState("");
  return (
    <main className="welcome">
      <div className="login-card">
        <div className="instrument-art" aria-hidden="true">
          <div className="instrument-pipe" />
          <div className="instrument-dial">
            <i className="dial-ticks" />
            <Droplet />
            <i className="dial-hand" />
          </div>
        </div>
        <div className="login-content">
          <h1>Intră în Indexel</h1>
          <p>
            {sent
              ? "Introdu codul primit pe e-mail."
              : "Introdu adresa de e-mail pentru a primi un cod de acces."}
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              B(true);
              X("");
              try {
                if (sent) {
                  checked(
                    await db.auth.verifyOtp({
                      email,
                      token: code.trim(),
                      type: "email",
                    }),
                  );
                } else {
                  checked(
                    await db.auth.signInWithOtp({
                      email,
                      options: {
                        emailRedirectTo: location.origin + location.search,
                      },
                    }),
                  );
                  S(true);
                }
              } catch (err) {
                X(String(err));
              } finally {
                B(false);
              }
            }}
          >
            {sent ? (
              <TextInput
                label={"Cod trimis la " + email}
                required
                autoComplete="one-time-code"
                inputMode="numeric"
                value={code}
                onChange={(e) => C(e.target.value)}
              />
            ) : (
              <TextInput
                type="email"
                label="Adresa de e-mail"
                autoComplete="email"
                placeholder="nume@exemplu.ro"
                required
                value={email}
                onChange={(e) => E(e.target.value)}
              />
            )}
            <Button
              type="submit"
              fullWidth
              loading={busy}
              leftSection={<Mail />}
            >
              {sent ? "Confirmă codul" : "Primește codul"}
            </Button>
            {sent && (
              <Button variant="subtle" onClick={() => S(false)}>
                Schimbă e-mailul sau retrimite
              </Button>
            )}
            {error && <p role="alert">{error}</p>}
          </form>
        </div>
      </div>
    </main>
  );
}
type Data = {
  member: Member;
  homes: Home[];
  sets: MeterSet[];
  readings: Reading[];
};
async function loadReadings() {
  const pageSize = 500;
  const readings: Reading[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page =
      checked(
        await db
          .from("readings")
          .select("*")
          .order("home")
          .order("month")
          .order("meter")
          .range(offset, offset + pageSize - 1),
      ) ?? [];
    readings.push(...page);
    if (page.length < pageSize) return readings;
  }
}
async function load(id: string): Promise<Data> {
  const [member, homes, sets, readings] = await Promise.all([
    db.from("members").select("*").eq("id", id).single(),
    db.from("homes").select("*").order("name"),
    db.from("meter_sets").select("*"),
    loadReadings(),
  ]);
  const m = checked(member);
  if (!m) throw Error("Profil indisponibil.");
  return {
    member: m,
    homes: checked(homes) ?? [],
    sets: checked(sets) ?? [],
    readings,
  };
}
function App() {
  const [session, S] = useState<Session | null | undefined>(undefined),
    [data, D] = useState<Data>(),
    [error, X] = useState(""),
    [revision, R] = useState(0),
    [search, Q] = useState(""),
    [install, I] = useState<{ prompt: () => Promise<void> } | null>(null);
  useEffect(() => {
    Q(location.search);
    const pop = () => Q(location.search);
    const offer = (event: Event) => {
      if ("prompt" in event && typeof event.prompt === "function") {
        event.preventDefault();
        I({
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
    } = db.auth.onAuthStateChange((_event, s) => S(s));
    return () => {
      subscription.unsubscribe();
      window.removeEventListener("popstate", pop);
      window.removeEventListener("beforeinstallprompt", offer);
    };
  }, []);
  const go = (params: Record<string, string> = {}) => {
    const dest = new URLSearchParams(params).toString();
    history.pushState(null, "", dest ? "/?" + dest : "/");
    Q(location.search);
    X("");
    window.scrollTo(0, 0);
  };
  const refresh = () => R((x) => x + 1);
  useEffect(() => {
    if (!session) {
      D(undefined);
      return;
    }
    let active = true;
    async function run(id: string) {
      try {
        const invite = new URLSearchParams(location.search).get("invite");
        if (invite) {
          checked(await db.rpc("join_home", { invite }));
          history.replaceState(null, "", "/");
          Q("");
        }
        const next = await load(id);
        if (active) {
          D(next);
          X("");
        }
      } catch (err) {
        if (active) X(String(err));
      }
    }
    void run(session.user.id);
    return () => {
      active = false;
    };
  }, [session?.user.id, revision]);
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
  function progress(h: string, m: string) {
    const list = required(data?.sets ?? [], h, m);
    const n = list.filter((k) =>
      data?.readings.some(
        (r) => r.home === h && r.month === m && r.meter === k,
      ),
    ).length;
    return (
      <span className={n === list.length && n ? "done" : "progress"}>
        {n === list.length && n ? (
          <>
            <CircleCheck size={18} /> Completat
          </>
        ) : (
          n + " din " + list.length + " contoare"
        )}
      </span>
    );
  }
  return (
    <>
      <header>
        <div className="bar">
          <span className="brand">
            <span className="brand-icon">
              <Gauge aria-hidden="true" />
            </span>
            Indexel
          </span>
          <div className="header-actions">
            <AppearanceMenu />
            {session && (
              <button
                className="utility-button account"
                onClick={() => go({ page: "account" })}
              >
                <UserRound /> Cont
              </button>
            )}
          </div>
        </div>
      </header>
      {session === undefined ? (
        <main>Se încarcă…</main>
      ) : !session ? (
        <Login />
      ) : (
        <main>
          {error && (
            <div role="alert">
              {error}{" "}
              <button
                onClick={() => {
                  if (new URLSearchParams(location.search).has("invite")) go();
                  refresh();
                }}
              >
                Reîncearcă
              </button>
            </div>
          )}
          {!data ? (
            !error && "Se încarcă…"
          ) : page === "account" ? (
            <>
              <Back onClick={() => go()} />
              <h1>Contul meu</h1>
              <p>{data.member.email}</p>
              {data.member.active && (
                <div className="setting-row">
                  <Switch
                    size="lg"
                    label="Primesc remindere prin e-mail"
                    checked={data.member.reminders}
                    onChange={async (e) => {
                      try {
                        checked(
                          await db.rpc("set_reminders", {
                            enabled: e.target.checked,
                          }),
                        );
                        refresh();
                      } catch (err) {
                        X(String(err));
                      }
                    }}
                  />
                </div>
              )}
              {install ? (
                <Button
                  onClick={async () => {
                    await install.prompt();
                    I(null);
                  }}
                >
                  Instalează Indexel
                </Button>
              ) : (
                <p>
                  Pentru instalare, alege „Adaugă pe ecranul principal” din
                  meniul browserului sau din Partajare pe iPhone.
                </p>
              )}
              <Button variant="light" onClick={() => db.auth.signOut()}>
                Deconectare
              </Button>
            </>
          ) : !data.member.active ? (
            <p>Accesul tău este retras. Contactează administratorul.</p>
          ) : (
            <>
              {isAdmin && (
                <nav className="admin-nav" aria-label="Administrare">
                  {[
                    ["Locuințe", House, ""],
                    ["Utilizatori", Users, "users"],
                    ["Jurnal", History, "logs"],
                  ].map(
                    ([label, Icon, val]) =>
                      typeof Icon !== "string" && (
                        <button
                          key={String(label)}
                          aria-current={
                            (page ?? "") === val ? "page" : undefined
                          }
                          onClick={() => go(val ? { page: String(val) } : {})}
                        >
                          <Icon size={20} />
                          {String(label)}
                        </button>
                      ),
                  )}
                </nav>
              )}
              {isAdmin && (page === "users" || page === "logs") ? (
                <Admin page={page} homes={data.homes} onChange={refresh} />
              ) : isAdmin && page === "setup" ? (
                <HomeForm
                  home={home}
                  sets={data.sets}
                  done={() => {
                    refresh();
                    go();
                  }}
                />
              ) : home ? (
                <>
                  {month && months(home.first_month).includes(month) ? (
                    <>
                      <Back onClick={() => go({ home: home.id })} />
                      <Report
                        key={home.id + month}
                        {...{ home, month }}
                        meters={required(data.sets, home.id, month)}
                        readings={data.readings.filter(
                          (r) => r.home === home.id && r.month === month,
                        )}
                        refresh={refresh}
                      />
                    </>
                  ) : (
                    <>
                      {isAdmin && <Back onClick={() => go()} />}
                      <div className="eyebrow">
                        <House size={18} /> Locuința
                      </div>
                      <h1>{home.name}</h1>
                      <p>{home.address}</p>
                      {isAdmin && (
                        <Button
                          variant="light"
                          leftSection={<Settings2 />}
                          onClick={() => go({ page: "setup", home: home.id })}
                        >
                          Setări și invitație
                        </Button>
                      )}
                      <h2 className="section-title">Rapoarte lunare</h2>
                      {months(home.first_month).map((m) => (
                        <button
                          className="card"
                          key={m}
                          onClick={() => go({ home: home.id, month: m })}
                        >
                          <span className="calendar-icon">
                            <CalendarDays aria-hidden="true" />
                          </span>
                          <span className="month-label">
                            <strong>{monthName(m)}</strong>
                            {progress(home.id, m)}
                          </span>
                          <small>
                            {required(data.sets, home.id, m).every((k) =>
                              data.readings.some(
                                (r) =>
                                  r.home === home.id &&
                                  r.month === m &&
                                  r.meter === k,
                              ),
                            )
                              ? "Deschide"
                              : "Continuă"}
                          </small>
                          <ChevronRight />
                        </button>
                      ))}
                    </>
                  )}
                </>
              ) : isAdmin ? (
                <>
                  <h1>Locuințe</h1>
                  <div className="toolbar">
                    <TextInput
                      type="month"
                      label="Luna de consum"
                      value={period.slice(0, 7)}
                      max={current.slice(0, 7)}
                      onChange={(e) =>
                        e.target.value && go({ period: e.target.value + "-01" })
                      }
                    />
                    <Button
                      leftSection={<Plus />}
                      onClick={() => go({ page: "setup" })}
                    >
                      Adaugă locuință
                    </Button>
                  </div>
                  {data.homes.map((h) => (
                    <div className="panel" key={h.id}>
                      <h2>{h.name}</h2>
                      <p>{h.address}</p>
                      {period >= h.first_month && progress(h.id, period)}
                      <div className="actions">
                        {period >= h.first_month && (
                          <Button
                            onClick={() => go({ home: h.id, month: period })}
                          >
                            Deschide raportul
                          </Button>
                        )}
                        <Button
                          variant="light"
                          onClick={() => go({ home: h.id })}
                        >
                          Istoric și setări
                        </Button>
                      </div>
                    </div>
                  ))}
                </>
              ) : (
                <>
                  <h1>Acces la locuință</h1>
                  <p>
                    Deschide linkul de înregistrare primit de la administrator.
                  </p>
                </>
              )}
            </>
          )}
        </main>
      )}
    </>
  );
}
function Back({ onClick }: { onClick: () => void }) {
  return (
    <button className="back" onClick={onClick}>
      <ChevronLeft /> Înapoi
    </button>
  );
}
