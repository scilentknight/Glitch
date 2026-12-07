"use client";
import dynamic from "next/dynamic";
const Chart = dynamic(() => import("./SalesChart"), {
  ssr: false,
  loading: () => <p className="ops-placeholder">Loading chart…</p>,
});
const Excel = dynamic(() => import("./ExcelIntake"), {
  ssr: false,
  loading: () => <p className="ops-placeholder">Loading workbook tools…</p>,
});
export function LazyChart({ rows }) {
  return <Chart rows={rows} />;
}
export function LazyExcel() {
  return <Excel />;
}
