import { ActivityFilters } from "@/components/activity-filters";
import { PERIOD_PRESETS, type ActivityFilters as Filters, type crmActivity } from "@/server/analytics/crm-activity";
import { describeChange } from "@/server/analytics/change";
import { ArrowUpRight, CalendarDays, Target, Users } from "lucide-react";
import Link from "next/link";

type ActivityReport = NonNullable<Awaited<ReturnType<typeof crmActivity>>>;
const DAY = 86_400_000;
const number = (value: number) => value.toLocaleString("en-US");

export function ActivityOverview({ report, filters }: { report: ActivityReport; filters: Filters }) {
  const { current, previous, zone, cards } = report;
  const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: zone });
  const dateRange = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: zone });
  const iso = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: zone });
  const last = new Date(current.end.getTime() - 1);
  const startDay = Date.parse(iso.format(current.start));
  const days = Math.round((Date.parse(iso.format(last)) - startDay) / DAY) + 1;
  const peak = Math.max(0, ...cards.flatMap((card) => card.points.map((point) => point.count)));
  const events = cards.flatMap((card) => card.recent.map((event) => ({
    ...event,
    href: `${card.href}/${event.id}`,
    kind: card.href === "/crm/leads" ? "Lead" : "Customer",
  }))).sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 5);

  return (
    <section className="crm-home-panel crm-home-activity" aria-labelledby="crm-home-activity">
      <header>
        <h2 id="crm-home-activity">CRM activity</h2>
        {!report.error ? <p className="crm-home-caption">{dateRange.formatRange(current.start, last)} · {zone}</p> : null}
      </header>
      <ActivityFilters key={JSON.stringify(filters)} period={report.key} presets={PERIOD_PRESETS} filters={filters}
        departments={report.departments} employees={report.employees} canFilter={report.canFilter} />
      {report.error ? <p className="crm-home-error" role="alert">{report.error}</p> : (
        <>
          <dl className="crm-home-activity-totals">
            {cards.map(({ href, label, value, previous: baseline }) => {
              const change = describeChange(value, baseline);
              return (
                <div key={href}>
                  <dt><span className="crm-home-dot" data-series={href === "/crm/leads" ? "leads" : "customers"} />{label}</dt>
                  <dd>{number(value)}</dd>
                  <dd className="crm-home-comparison" title={change.detail}>
                    {baseline > 0 ? `${change.label} vs ` : ""}{previous.label.toLowerCase()}: {number(baseline)}
                  </dd>
                </div>
              );
            })}
          </dl>
          {peak ? (
            <figure className="crm-home-trend">
              <figcaption>New records by day</figcaption>
              <div className="crm-home-trend-plot">
                <div className="crm-home-trend-scale" aria-hidden="true"><span>{number(peak)}</span><span>0</span></div>
                <svg viewBox="0 0 600 100" preserveAspectRatio="none" role="img" aria-label={`Daily record creation; peak of ${number(peak)} per series.`}>
                  {[1, 50, 99].map((y) => <path key={y} d={`M 0 ${y} H 600`} className="crm-home-trend-line" />)}
                  {cards.map((card, index) => {
                    const slot = 600 / days / cards.length;
                    const width = Math.min(20, slot * 0.8);
                    return (
                      <g key={card.href} data-series={card.href === "/crm/leads" ? "leads" : "customers"}>
                        {card.points.map(({ day, count }) => {
                          const dayIndex = Math.round((Date.parse(day) - startDay) / DAY);
                          const x = (dayIndex * cards.length + index) * slot + (slot - width) / 2;
                          const height = count / peak * 98;
                          return <rect key={day} x={x} y={99 - height} width={width} height={height}><title>{day} · {card.label} · {number(count)}</title></rect>;
                        })}
                      </g>
                    );
                  })}
                </svg>
              </div>
              <div className="crm-home-trend-dates"><span>{date.format(current.start)}</span>{days > 1 ? <span>{date.format(last)}</span> : null}</div>
            </figure>
          ) : <p className="crm-home-chart-empty"><CalendarDays aria-hidden="true" /> No new records in this period.</p>}
          {events.length ? (
            <section className="crm-home-recent" aria-labelledby="crm-home-recent">
              <h3 id="crm-home-recent">Recent additions</h3>
              <ul className="crm-home-rows">
                {events.map(({ href, name, kind, at }) => {
                  const Icon = kind === "Lead" ? Target : Users;
                  return (
                    <li key={href}><Link href={href}>
                      <Icon aria-hidden="true" />
                      <span className="crm-home-event"><strong>{name}</strong><small>{kind} · {date.format(at)}</small></span>
                      <ArrowUpRight aria-hidden="true" />
                    </Link></li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </section>
  );
}
