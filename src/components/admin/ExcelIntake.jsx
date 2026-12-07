"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { binaryRequest, download } from "./binary";
import { money } from "@/lib/admin/directory";
const type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export default function ExcelIntake() {
  const [file, setFile] = useState(null),
    [result, setResult] = useState(null),
    [page, setPage] = useState(1),
    [errorsOnly, setErrorsOnly] = useState(false),
    [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const router = useRouter(),
    rows = (result?.rows || []).filter((r) => !errorsOnly || r.errors.length),
    count = Math.max(1, Math.ceil(rows.length / 20));
  async function run(mode) {
    setBusy(mode);
    setError("");
    try {
      if (mode === "template") {
        await download("/api/v1/admin/excel", "glitch-products.xlsx");
        return;
      }
      if (!file || file.size > 5242880 || !file.name.toLowerCase().endsWith(".xlsx"))
        throw new Error("Choose an .xlsx workbook under 5 MB.");
      const url = `/api/v1/admin/excel?${new URLSearchParams({ mode, filename: file.name })}`,
        options = {
          method: "POST",
          headers: {
            "Content-Type": type,
            ...(mode !== "preview" && result?.revision
              ? { "X-Preview-Revision": result.revision }
              : {}),
          },
          body: file,
        };
      if (mode === "report") {
        if (result?.logId)
          await download(
            `/api/v1/admin/excel?reportId=${result.logId}`,
            "glitch-import-errors.xlsx",
          );
        else await download(url, "glitch-preview-errors.xlsx", options);
        return;
      }
      const res = await binaryRequest(url, options);
      setResult(await res.json());
      setPage(1);
      setErrorsOnly(false);
      if (mode === "commit") router.refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }
  return (
    <section className="ops-card">
      <div className="ops-cardhead">
        <div>
          <p className="ops-label">Catalog pipeline / XLSX</p>
          <h2>Workbook intake</h2>
        </div>
        <FileSpreadsheet size={25} />
      </div>
      <div className="ops-intake">
        <div>
          <p className="ops-label">01 / Prepare</p>
          <p>
            Download live category slugs and replace the example rows. One new SKU per row, up to
            1,000 per workbook.
          </p>
          <button disabled={!!busy} className="ops-btn" onClick={() => run("template")}>
            <Download size={15} />
            Download template
          </button>
        </div>
        <div>
          <p className="ops-label">02 / Stage</p>
          <label>
            Choose workbook
            <input
              type="file"
              accept=".xlsx"
              disabled={!!busy}
              onChange={(e) => {
                setFile(e.target.files[0] || null);
                setResult(null);
                setError("");
                setPage(1);
              }}
            />
          </label>
          <button className="ops-btn" disabled={!!busy || !file} onClick={() => run("preview")}>
            <Upload size={15} />
            Preview rows
          </button>
        </div>
        <div>
          <p className="ops-label">03 / Commit</p>
          <p>
            Only valid rows are imported. Existing SKUs stay untouched. Rejected rows are saved in
            the import report.
          </p>
          <button
            className="ops-btn ops-primary"
            disabled={!!busy || !result?.valid || !!result.logId}
            onClick={() => run("commit")}
          >
            Import {result?.valid || 0} valid rows
          </button>
        </div>
      </div>
      {busy && (
        <p role="status" className="ops-placeholder">
          Processing {busy}…
        </p>
      )}
      {error && (
        <p role="alert" className="ops-notice">
          {error}
        </p>
      )}
      {result && (
        <div className="ops-subcard">
          <p className="ops-label">
            {result.logId ? `Committed / log #${result.logId}` : "Preview / no changes made"}
          </p>
          <h3>
            {result.logId ? `${result.imported} imported` : `${result.valid} ready`} ·{" "}
            {result.rejected} rejected
          </h3>
          <div className="ops-actions">
            <label className="ops-check">
              <input
                type="checkbox"
                checked={errorsOnly}
                onChange={(e) => {
                  setErrorsOnly(e.target.checked);
                  setPage(1);
                }}
              />
              Rejected rows only
            </label>
            <button
              type="button"
              className="ops-btn"
              disabled={!!busy || !result.rejected}
              onClick={() => run("report")}
            >
              <Download size={15} />
              Error report
            </button>
          </div>
          <div className="ops-scroll">
            <table>
              <thead>
                <tr>
                  {["Source row", "SKU", "Product", "Price", "Stock", "Result"].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice((page - 1) * 20, page * 20).map((r) => (
                  <tr key={r.row}>
                    <td>{r.row}</td>
                    <td>{r.sku || "—"}</td>
                    <td>{r.name || "—"}</td>
                    <td>{money(r.price)}</td>
                    <td>{r.stock}</td>
                    <td>{r.errors.join(" · ") || (result.logId ? "Imported" : "Ready")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="ops-pager">
            <span>
              Page {page} / {count}
            </span>
            <div>
              <button
                className="ops-btn"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </button>
              <button
                className="ops-btn"
                disabled={page >= count}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
