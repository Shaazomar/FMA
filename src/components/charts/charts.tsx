"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

// Marks follow the dataviz spec: thin bars with rounded data ends, a 2px line,
// recessive grid and axes, a hover tooltip, text in ink colors. Single-series
// charts need no legend because the panel title names the series.
const BLUE = "#2a78d6";
const AXIS = { fontSize: 11, fill: "#5a6780" };

function TipBox({ label, value }: { label?: string; value: string }) {
  return (
    <div className="rounded-md border border-border bg-card px-2.5 py-1.5 text-xs shadow-sm">
      <p className="text-muted-foreground">{label}</p>
      <p className="tabular font-semibold text-primary">{value}</p>
    </div>
  );
}

type Format = (value: number) => string;

const euros = (currency: string): Format => (v) => new Intl.NumberFormat("en-GB", { style: "currency", currency, maximumFractionDigits: 0 }).format(v);

function Tip({ active, payload, label, format }: { active?: boolean; payload?: { value?: number }[]; label?: string; format: Format }) {
  if (!active || !payload?.length) return null;
  return <TipBox label={label} value={format(Number(payload[0].value))} />;
}

export function TrendChart({ data, dataKey, kind }: { data: Record<string, string | number>[]; dataKey: string; kind: { type: "money"; currency: string } | { type: "percent" } }) {
  const format: Format = kind.type === "money" ? euros(kind.currency) : (v) => `${v}%`;
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={`fill-${dataKey}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={BLUE} stopOpacity={0.14} />
              <stop offset="100%" stopColor={BLUE} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#e8ecf3" vertical={false} />
          <XAxis dataKey="month" tick={AXIS} tickLine={false} axisLine={false} interval="preserveStartEnd" />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={52} tickFormatter={format} domain={kind.type === "percent" ? [0, 100] : undefined} />
          <Tooltip content={<Tip format={format} />} cursor={{ stroke: "#c4cede" }} />
          <Area type="monotone" dataKey={dataKey} stroke={BLUE} strokeWidth={2} fill={`url(#fill-${dataKey})`} activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

// Status colors are reserved for state, and each row also carries its label and count.
const STATUS_COLORS: Record<string, string> = { PAID: "#1c7c4d", PARTIALLY_PAID: "#c98a00", PENDING: "#2a78d6", OVERDUE: "#c62828", FAILED: "#8c1d18", REFUNDED: "#7b8699" };

export function StatusBars({ data }: { data: { status: string; label: string; count: number }[] }) {
  const max = Math.max(...data.map((d) => d.count), 1);
  return (
    <ul className="space-y-2.5">
      {data.map((d) => (
        <li key={d.status} className="group" title={`${d.label}: ${d.count}`}>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-foreground">{d.label}</span>
            <span className="tabular font-medium text-primary">{d.count}</span>
          </div>
          <div className="h-2 rounded-full bg-muted">
            <div className="h-2 rounded-full" style={{ width: `${(d.count / max) * 100}%`, background: STATUS_COLORS[d.status] ?? "#7b8699" }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ReportBars({ data }: { data: { label: string; value: number; format?: "money" | "percent" | "number" }[] }) {
  const kind = data[0]?.format ?? "number";
  const format: Format = kind === "percent" ? (v) => `${v}%` : kind === "money" ? (v) => new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 }).format(v) : (v) => String(v);
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="35%">
          <CartesianGrid stroke="#e8ecf3" vertical={false} />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} interval="preserveStartEnd" />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={48} tickFormatter={format} />
          <Tooltip content={<Tip format={format} />} cursor={{ fill: "#eef2f8" }} />
          <Bar dataKey="value" maxBarSize={32} radius={[4, 4, 0, 0]}>
            {data.map((d) => (
              <Cell key={d.label} fill={BLUE} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
