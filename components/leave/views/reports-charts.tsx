'use client'

// Recharts lives HERE and only here: the Reports view lazy-loads this module,
// so the ~640 KB charting chunk never ships with the first paint of the app.
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts'

export type ZoneChartRow = { zone_id: string; zone: string; requests: number; days: number }
export type TypeChartRow = { leave_type_id: string; name: string; value: number; color?: string }
export type StatusChartRow = { status: string; label: string; value: number; color: string }
export type MonthlyChartRow = { month: string; days: number }

function EmptyChart() {
  return <div className="flex h-full items-center justify-center text-[12px] text-muted-foreground">No data in the selected range and filters.</div>
}

const TOOLTIP = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 12 }

export function ZoneUsageChart({ rows }: { rows: ZoneChartRow[] }) {
  if (rows.length === 0) return <EmptyChart />
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
        <XAxis type="number" stroke="var(--muted-foreground)" tick={{ fontSize: 11 }} />
        <YAxis type="category" dataKey="zone" width={100} stroke="var(--muted-foreground)" tick={{ fontSize: 12 }} />
        <Tooltip contentStyle={TOOLTIP} />
        <Bar dataKey="days" name="leave days" fill="#0f766e" radius={[0, 6, 6, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export function TypeUsageChart({ rows, colors }: { rows: TypeChartRow[]; colors: string[] }) {
  if (rows.length === 0) return <EmptyChart />
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 16 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
        <XAxis type="number" allowDecimals={false} stroke="var(--muted-foreground)" tick={{ fontSize: 11 }} />
        <YAxis type="category" dataKey="name" width={100} stroke="var(--muted-foreground)" tick={{ fontSize: 12 }} />
        <Tooltip contentStyle={TOOLTIP} />
        <Bar dataKey="value" name="days" radius={[0, 6, 6, 0]}>
          {rows.map((t, i) => (
            <Cell key={i} fill={t.color ?? colors[i % colors.length]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

export function StatusMixChart({ rows }: { rows: StatusChartRow[] }) {
  if (rows.length === 0) return <EmptyChart />
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 16 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
        <XAxis type="number" allowDecimals={false} stroke="var(--muted-foreground)" tick={{ fontSize: 11 }} />
        <YAxis type="category" dataKey="label" width={150} stroke="var(--muted-foreground)" tick={{ fontSize: 12 }} interval={0} />
        <Tooltip contentStyle={TOOLTIP} />
        <Bar dataKey="value" name="requests" radius={[0, 6, 6, 0]}>
          {rows.map((s, i) => (
            <Cell key={i} fill={s.color} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

export function MonthlyDaysChart({ rows }: { rows: MonthlyChartRow[] }) {
  if (rows.length === 0) return <EmptyChart />
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} margin={{ top: 12, left: 8, right: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
        <XAxis dataKey="month" stroke="var(--muted-foreground)" tick={{ fontSize: 11 }} />
        <YAxis allowDecimals={false} stroke="var(--muted-foreground)" tick={{ fontSize: 11 }} />
        <Tooltip contentStyle={TOOLTIP} />
        <Bar dataKey="days" name="days off" fill="#059669" radius={[6, 6, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}
