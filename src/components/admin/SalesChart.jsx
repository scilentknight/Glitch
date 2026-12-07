"use client";
import { useState } from "react";
import {
  AreaChart,
  Area,
  CartesianGrid,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import { money } from "@/lib/admin/directory";
const short = (v) => Intl.NumberFormat("en", { notation: "compact" }).format(v);
export default function SalesChart({ rows }) {
  const [metric, set] = useState("revenue");
  return (
    <section className="ops-card">
      <div className="ops-cardhead">
        <div>
          <p className="ops-label">Sales analytics / daily</p>
          <h2>Performance trend</h2>
        </div>
        <div className="ops-segment">
          {["revenue", "sales", "orders"].map((m) => (
            <button type="button" aria-pressed={metric === m} key={m} onClick={() => set(m)}>
              {m}
            </button>
          ))}
        </div>
      </div>
      <div className="ops-chart" role="group" aria-label={`${metric} by Nepal-local order date`}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={rows} margin={{ top: 12, right: 10, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="ops-curve" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#00ff88" stopOpacity=".33" />
                <stop offset="100%" stopColor="#00ff88" stopOpacity=".01" />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#26352e" strokeDasharray="3 4" vertical={false} />
            <XAxis
              dataKey="day"
              tickFormatter={(v) => v.slice(5)}
              tick={{ fill: "#a5b3ab", fontSize: 11 }}
              minTickGap={26}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tickFormatter={(v) => short(metric === "revenue" ? v / 100 : v)}
              allowDecimals={false}
              tick={{ fill: "#a5b3ab", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              formatter={(v) => (metric === "revenue" ? money(v) : v)}
              contentStyle={{ background: "#101a16", border: "1px solid #365042", color: "white" }}
            />
            <Area
              type="linear"
              dataKey={metric}
              stroke="#00ff88"
              strokeWidth={2}
              fill="url(#ops-curve)"
              isAnimationActive={false}
              dot={rows.length === 1}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <details className="ops-details">
        <summary>Daily figures in a table</summary>
        <div className="ops-scroll">
          <table>
            <thead>
              <tr>
                {["Date (NPT)", "Orders", "Sales", "Revenue"].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.day}>
                  <td>{r.day}</td>
                  <td>{r.orders}</td>
                  <td>{r.sales}</td>
                  <td>{money(r.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
