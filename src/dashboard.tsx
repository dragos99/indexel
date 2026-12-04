import { Authors, type Author } from "./authors";
import { Button, NativeSelect } from "@mantine/core";
import {
  ArrowRight,
  Building2,
  CalendarDays,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  Gauge,
  History,
  House,
  MapPin,
  Plus,
  Settings2,
  UserRoundPlus,
} from "lucide-react";
import { useMemo } from "react";
import { localDay, monthName, months, previous, required } from "./lib/model";
import type { Home, MeterSet, Reading } from "./lib/model";

type Navigate = (params?: Record<string, string>) => void;
type Reports = { sets: MeterSet[]; readings: Reading[] };
function useReports({ readings, sets }: Reports) {
  return useMemo(() => {
    const saved = new Set(
      readings.map((r) => [r.home, r.month, r.meter].join("/")),
    );
    return (home: string, month: string) => {
      const expected = required(sets, home, month);
      const count = expected.filter((meter) =>
        saved.has([home, month, meter].join("/")),
      ).length;
      return {
        count,
        total: expected.length,
        complete: expected.length > 0 && count === expected.length,
      };
    };
  }, [readings, sets]);
}
type Status = { count: number; total: number; complete: boolean };
function StatusLabel({ count, total, complete }: Status) {
  const Icon = complete ? CircleCheck : count > 0 ? Gauge : Clock3;
  return (
    <span
      className={
        "status-label " + (complete ? "finished" : count > 0 ? "started" : "")
      }
    >
      <Icon size={16} aria-hidden="true" />
      {complete
        ? "Completat"
        : total === 0
          ? "Fără contoare"
          : count > 0
            ? "În lucru"
            : "De completat"}
    </span>
  );
}
function GaugeStrip({ count, total }: Status) {
  return (
    <span className="gauge-strip" aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={i < count ? "filled" : ""} />
      ))}
    </span>
  );
}
function deadline(month: string) {
  const due = new Date(month + "T12:00:00Z");
  due.setUTCMonth(due.getUTCMonth() + 1, 9);
  return new Intl.DateTimeFormat("ro-RO", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(due);
}

export function HomeReports({
  authors,
  home,
  sets,
  readings,
  isAdmin,
  go,
}: Reports & {
  authors: Author[];
  home: Home;
  isAdmin: boolean;
  go: Navigate;
}) {
  const status = useReports({ readings, sets });
  const [latest, ...history] = months(home.first_month);
  const recent = latest && status(home.id, latest);
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="kicker">
            <House size={18} aria-hidden="true" /> Locuință
          </div>
          <h1>{home.name}</h1>
          <p className="address">
            <MapPin aria-hidden="true" />
            {home.address}
          </p>
        </div>
        {isAdmin && (
          <Button
            variant="light"
            leftSection={<Settings2 size={19} />}
            onClick={() => go({ page: "setup", home: home.id })}
          >
            Setări și invitație
          </Button>
        )}
      </div>
      {recent && latest ? (
        <section className="current-report" aria-labelledby="latest-title">
          <div className="feature-heading">
            <div>
              <div className="kicker">
                <CalendarDays size={18} aria-hidden="true" /> Raportul curent
              </div>
              <h2 id="latest-title">{monthName(latest)}</h2>
              <Authors entries={authors.filter((a) => a.month === latest)} />
            </div>
            <StatusLabel {...recent} />
          </div>
          <div className="feature-progress">
            <span>
              <strong>
                {recent.count} din {recent.total}
              </strong>{" "}
              consumuri completate
            </span>
            <GaugeStrip {...recent} />
          </div>
          <div className="feature-bottom">
            <Button
              className="feature-action"
              rightSection={<ArrowRight size={19} />}
              onClick={() => go({ home: home.id, month: latest })}
            >
              {recent.complete
                ? "Vezi raportul"
                : recent.count
                  ? "Continuă raportul"
                  : "Începe raportul"}
            </Button>
            <span>
              <CalendarDays size={17} aria-hidden="true" /> Termen ·{" "}
              {deadline(latest)}
            </span>
          </div>
        </section>
      ) : (
        <div className="empty-panel">
          <CalendarDays />
          <p>Primul raport va fi pentru {monthName(home.first_month)}.</p>
        </div>
      )}
      {latest && (
        <section aria-labelledby="history-title">
          <h2 className="section-title" id="history-title">
            Istoric lunar
          </h2>
          {history.length ? (
            <div className="history-list">
              {history.map((month) => {
                const item = status(home.id, month);
                return (
                  <button
                    key={month}
                    className="history-row"
                    onClick={() => go({ home: home.id, month })}
                  >
                    <span className="calendar-icon">
                      <CalendarDays aria-hidden="true" />
                    </span>
                    <span className="history-name">
                      {monthName(month)}
                      <Authors
                        entries={authors.filter((a) => a.month === month)}
                      />
                    </span>
                    <span className="history-status">
                      {item.count}/{item.total} contoare
                    </span>
                    <StatusLabel {...item} />
                    <ChevronRight aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="empty-panel">
              <History aria-hidden="true" />
              <p>Nu ai încă rapoarte din lunile anterioare.</p>
            </div>
          )}
        </section>
      )}
    </>
  );
}

export function HomesDashboard({
  homes,
  sets,
  readings,
  period,
  go,
}: Reports & { homes: Home[]; period: string; go: Navigate }) {
  const status = useReports({ readings, sets });
  const current = previous(localDay());
  const first = homes.reduce(
    (date, home) => (home.first_month < date ? home.first_month : date),
    current,
  );
  const periods = months(first);
  if (!periods.includes(period)) period = current;
  const eligible = homes.filter((h) => h.first_month <= period);
  const complete = eligible.filter((h) => status(h.id, period).complete).length;
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Locuințe</h1>
        </div>
        <Button
          leftSection={<Plus size={19} />}
          onClick={() => go({ page: "setup" })}
        >
          Adaugă locuință
        </Button>
      </div>
      <section className="portfolio-summary" aria-label="Situația raportărilor">
        <NativeSelect
          aria-label="Luna de consum"
          label="Luna de consum"
          leftSection={<CalendarDays size={18} />}
          value={period}
          data={periods.map((value) => ({ value, label: monthName(value) }))}
          onChange={(e) => go({ period: e.currentTarget.value })}
        />
        <div className="tally">
          <span className="tally-mark pending" aria-hidden="true">
            <Clock3 size={19} />
          </span>
          <div>
            <strong>{eligible.length - complete}</strong>
            <span>De completat</span>
          </div>
        </div>
        <div className="tally">
          <span className="tally-mark finished" aria-hidden="true">
            <Check size={19} />
          </span>
          <div>
            <strong>{complete}</strong>
            <span>Completate</span>
          </div>
        </div>
      </section>
      <div className="section-header">
        <h2>Rapoarte pe locuință</h2>
        <span className="total-count">{homes.length}</span>
      </div>
      {homes.length ? (
        <div className="homes-grid">
          {homes.map((home) => {
            const active = home.first_month <= period;
            const item = status(home.id, period);
            return (
              <article className="property-card" key={home.id}>
                <div className="property-identity">
                  <div className="property-top">
                    <span className="building-icon">
                      <Building2 aria-hidden="true" />
                    </span>
                    {active && <StatusLabel {...item} />}
                  </div>
                  <h3>{home.name}</h3>
                  <p className="address">
                    <MapPin aria-hidden="true" />
                    {home.address}
                  </p>
                </div>
                <div className="property-controls">
                  <div className="property-meter">
                    {active ? (
                      <>
                        <span>
                          {item.count} din {item.total} consumuri completate
                        </span>
                        <GaugeStrip {...item} />
                      </>
                    ) : (
                      <span>
                        Prima lună de raportare · {monthName(home.first_month)}
                      </span>
                    )}
                  </div>
                  {active && (
                    <Button
                      fullWidth
                      variant="light"
                      rightSection={<ArrowRight size={18} />}
                      onClick={() => go({ home: home.id, month: period })}
                    >
                      Deschide raportul
                    </Button>
                  )}
                  <div className="property-links">
                    <button onClick={() => go({ home: home.id })}>
                      <History aria-hidden="true" />
                      Istoric
                    </button>
                    <button
                      onClick={() => go({ home: home.id, page: "setup" })}
                    >
                      <UserRoundPlus aria-hidden="true" />
                      Invită chiriași
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="empty-panel">
          <House />
          <p>Adaugă prima locuință pentru a începe raportarea.</p>
        </div>
      )}
    </>
  );
}
