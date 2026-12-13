/** Dependency-free SVG charts rendered on the server. Each chart carries a screen-reader table of its data. */

const PALETTE = ["#2f5d46", "#c9a24b", "#7a9e87", "#b5654a", "#4d6b8a", "#8c7aa8"];

export type Series = { label: string; values: Array<number | null> };

function niceMax(value: number) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / power) * power;
}

function compact(value: number) {
  return Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

function DataTable({ caption, labels, series }: { caption: string; labels: string[]; series: Series[] }) {
  return (
    // Tables ignore the 1px width of .sr-only; the wrapper clips them so wide data never widens the page.
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead><tr><th>Label</th>{series.map((item) => <th key={item.label}>{item.label}</th>)}</tr></thead>
        <tbody>{labels.map((label, index) => <tr key={label}><th>{label}</th>{series.map((item) => <td key={item.label}>{item.values[index] ?? "—"}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function Legend({ series }: { series: Series[] }) {
  if (series.length < 2) return null;
  return (
    <ul className="chart-legend">
      {series.map((item, index) => <li key={item.label}><i style={{ background: PALETTE[index % PALETTE.length] }} />{item.label}</li>)}
    </ul>
  );
}

export function BarChart({ title, labels, series, height = 220 }: { title: string; labels: string[]; series: Series[]; height?: number }) {
  const width = Math.max(320, labels.length * (series.length * 14 + 18) + 48);
  const max = niceMax(Math.max(0, ...series.flatMap((item) => item.values.map((value) => value ?? 0))));
  const plot = height - 36;
  const group = (width - 48) / Math.max(1, labels.length);
  const bar = Math.min(18, (group - 8) / Math.max(1, series.length));
  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title} preserveAspectRatio="xMinYMid meet">
        {[0, 0.5, 1].map((step) => (
          <g key={step}>
            <line x1={40} x2={width} y1={8 + plot * (1 - step)} y2={8 + plot * (1 - step)} className="chart-grid" />
            <text x={36} y={12 + plot * (1 - step)} textAnchor="end" className="chart-axis">{compact(max * step)}</text>
          </g>
        ))}
        {labels.map((label, index) => (
          <g key={label}>
            {series.map((item, seriesIndex) => {
              const value = item.values[index];
              if (value == null) return null;
              const barHeight = (Math.max(0, value) / max) * plot;
              return <rect key={item.label} x={44 + index * group + seriesIndex * bar} y={8 + plot - barHeight} width={bar - 2} height={barHeight} rx={2} fill={PALETTE[seriesIndex % PALETTE.length]}><title>{`${item.label} · ${label}: ${value.toLocaleString("en-US")}`}</title></rect>;
            })}
            <text x={44 + index * group + (series.length * bar) / 2} y={height - 10} textAnchor="middle" className="chart-axis">{label}</text>
          </g>
        ))}
      </svg>
      <Legend series={series} />
      <DataTable caption={title} labels={labels} series={series} />
    </figure>
  );
}

export function LineChart({ title, labels, series, height = 200, area = false }: { title: string; labels: string[]; series: Series[]; height?: number; area?: boolean }) {
  const width = Math.max(320, labels.length * 40 + 48);
  const max = niceMax(Math.max(0, ...series.flatMap((item) => item.values.map((value) => value ?? 0))));
  const plot = height - 36;
  const step = (width - 52) / Math.max(1, labels.length - 1);
  const point = (index: number, value: number) => `${44 + index * step},${8 + plot - (Math.max(0, value) / max) * plot}`;
  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title} preserveAspectRatio="xMinYMid meet">
        {[0, 0.5, 1].map((fraction) => (
          <g key={fraction}>
            <line x1={40} x2={width} y1={8 + plot * (1 - fraction)} y2={8 + plot * (1 - fraction)} className="chart-grid" />
            <text x={36} y={12 + plot * (1 - fraction)} textAnchor="end" className="chart-axis">{compact(max * fraction)}</text>
          </g>
        ))}
        {series.map((item, seriesIndex) => {
          const points = item.values.map((value, index) => (value == null ? null : point(index, value))).filter((value): value is string => value != null);
          const color = PALETTE[seriesIndex % PALETTE.length];
          return (
            <g key={item.label}>
              {area && points.length > 1 ? <polygon points={`44,${8 + plot} ${points.join(" ")} ${44 + (item.values.length - 1) * step},${8 + plot}`} fill={color} opacity={0.15} /> : null}
              <polyline points={points.join(" ")} fill="none" stroke={color} strokeWidth={2} />
              {item.values.map((value, index) => value == null ? null : <circle key={index} cx={44 + index * step} cy={8 + plot - (Math.max(0, value) / max) * plot} r={3} fill={color}><title>{`${item.label} · ${labels[index]}: ${value.toLocaleString("en-US")}`}</title></circle>)}
            </g>
          );
        })}
        {labels.map((label, index) => (index % Math.ceil(labels.length / 8) === 0 ? <text key={label} x={44 + index * step} y={height - 10} textAnchor="middle" className="chart-axis">{label}</text> : null))}
      </svg>
      <Legend series={series} />
      <DataTable caption={title} labels={labels} series={series} />
    </figure>
  );
}

export function DonutChart({ title, slices, size = 180 }: { title: string; slices: Array<{ label: string; value: number }>; size?: number }) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const radius = size / 2 - 14;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <figure className="chart chart-donut">
      <figcaption>{title}</figcaption>
      <div className="flex flex-wrap items-center gap-4">
        <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={title}>
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" className="chart-track" strokeWidth={18} />
          {total > 0 ? slices.map((slice, index) => {
            const length = (slice.value / total) * circumference;
            const element = <circle key={slice.label} cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={PALETTE[index % PALETTE.length]} strokeWidth={18} strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={-offset} transform={`rotate(-90 ${size / 2} ${size / 2})`}><title>{`${slice.label}: ${slice.value}`}</title></circle>;
            offset += length;
            return element;
          }) : null}
          <text x={size / 2} y={size / 2 + 6} textAnchor="middle" className="chart-total">{compact(total)}</text>
        </svg>
        <ul className="chart-legend chart-legend-col">
          {slices.map((slice, index) => <li key={slice.label}><i style={{ background: PALETTE[index % PALETTE.length] }} />{slice.label} <b>{slice.value.toLocaleString("en-US")}</b></li>)}
        </ul>
      </div>
    </figure>
  );
}

export function FunnelChart({ title, steps }: { title: string; steps: Array<{ label: string; value: number }> }) {
  const max = Math.max(1, ...steps.map((step) => step.value));
  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      <ol className="chart-funnel" aria-label={title}>
        {steps.map((step, index) => (
          <li key={step.label}>
            <span>{step.label}</span>
            <div><i style={{ width: `${(step.value / max) * 100}%`, background: PALETTE[index % PALETTE.length] }} /></div>
            <b>{step.value.toLocaleString("en-US")}</b>
          </li>
        ))}
      </ol>
    </figure>
  );
}

export function Progress({ label, value, target, format = (n: number) => n.toLocaleString("en-US") }: { label: string; value: number; target: number | null; format?: (n: number) => string }) {
  const ratio = target && target > 0 ? value / target : null;
  return (
    <div className="chart-progress">
      <div className="flex justify-between text-sm"><span>{label}</span><span>{format(value)}{target ? ` / ${format(target)}` : ""}</span></div>
      <div className="chart-progress-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={ratio == null ? undefined : Math.round(ratio * 100)}>
        <i style={{ width: `${Math.min(100, (ratio ?? 0) * 100)}%` }} data-over={ratio != null && ratio >= 1 ? "yes" : undefined} />
      </div>
      <small>{ratio == null ? "No target" : `${(ratio * 100).toFixed(1)}%`}</small>
    </div>
  );
}
