"use client";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { notify, request } from "@/components/commerce/client";

const blankAttribute = { name: "", position: 0 };
const blankValue = { attributeId: "", value: "", position: 0 };

/** Two-level attribute management: attribute types, and values under a parent type. */
export default function AttributeManager({ attributes, initialTab = "attributes" }) {
  const router = useRouter(),
    alert = useRef(null);
  const [tab, setTab] = useState(initialTab),
    [draft, setDraft] = useState(blankAttribute),
    [valueDraft, setValueDraft] = useState({
      ...blankValue,
      attributeId: attributes[0]?.id ? String(attributes[0].id) : "",
    }),
    [editing, setEditing] = useState(null),
    [confirm, setConfirm] = useState(null),
    [filter, setFilter] = useState(""),
    [q, setQ] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [errors, setErrors] = useState({});

  const values = useMemo(
    () =>
      attributes.flatMap((a) =>
        a.values.map((v) => ({ ...v, attributeName: a.name, attributePosition: a.position })),
      ),
    [attributes],
  );
  const shownValues = values.filter(
    (v) =>
      (!filter || String(v.attributeId) === filter) &&
      (!q || v.value.toLowerCase().includes(q.toLowerCase())),
  );
  const shownAttributes = attributes.filter(
    (a) => !q || a.name.toLowerCase().includes(q.toLowerCase()),
  );

  function switchTab(next) {
    setTab(next);
    setEditing(null);
    setConfirm(null);
    setMessage("");
    setErrors({});
    window.history.replaceState(null, "", next === "values" ? "?tab=values" : "?");
  }
  function fail(e) {
    setMessage(e.message);
    setErrors(e.errors || {});
    requestAnimationFrame(() => alert.current?.focus());
  }
  async function run(task, success) {
    if (busy) return false;
    setBusy(true);
    setMessage("");
    setErrors({});
    try {
      await task();
      notify(success);
      router.refresh();
      return true;
    } catch (e) {
      fail(e);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const attributeBody = (d) => ({ name: d.name, position: Number(d.position) || 0 });
  const valueBody = (d) => ({
    attributeId: Number(d.attributeId),
    value: d.value,
    position: Number(d.position) || 0,
  });
  async function createAttribute(e) {
    e.preventDefault();
    if (!draft.name.trim()) return fail({ message: "Enter an attribute name.", errors: { name: ["Required"] } });
    if (await run(() => request("admin/attributes", "POST", attributeBody(draft)), "Attribute created."))
      setDraft(blankAttribute);
  }
  async function createValue(e) {
    e.preventDefault();
    if (!valueDraft.attributeId)
      return fail({ message: "Select a parent attribute.", errors: { attributeId: ["Required"] } });
    if (!valueDraft.value.trim())
      return fail({ message: "Enter a value name.", errors: { value: ["Required"] } });
    if (await run(() => request("admin/attributeValues", "POST", valueBody(valueDraft)), "Value created."))
      setValueDraft((d) => ({ ...blankValue, attributeId: d.attributeId }));
  }
  async function saveEdit() {
    const { kind, id, data } = editing;
    const ok = await run(
      () =>
        request(
          `admin/${kind === "attribute" ? "attributes" : "attributeValues"}/${id}`,
          "PUT",
          kind === "attribute" ? attributeBody(data) : valueBody(data),
        ),
      `${kind === "attribute" ? "Attribute" : "Value"} updated.`,
    );
    if (ok) setEditing(null);
  }
  async function remove() {
    const { kind, id, label } = confirm;
    const ok = await run(
      () => request(`admin/${kind === "attribute" ? "attributes" : "attributeValues"}/${id}`, "DELETE"),
      `${label} deleted.`,
    );
    setConfirm(null);
    if (ok && editing?.id === id) setEditing(null);
  }
  const editField = (key, props = {}) => (
    <input
      aria-label={key}
      value={editing.data[key]}
      onChange={(e) => setEditing((x) => ({ ...x, data: { ...x.data, [key]: e.target.value } }))}
      {...props}
    />
  );
  const err = (key) =>
    errors[key] && (
      <small className="ops-error" id={`err-${key}`}>
        {errors[key].join(" · ")}
      </small>
    );
  const rowActions = (kind, row, label, used) => (
    <div className="ops-actions">
      <button
        type="button"
        className="ops-btn"
        aria-label={`Edit ${label}`}
        onClick={() => {
          setConfirm(null);
          setEditing({
            kind,
            id: row.id,
            data:
              kind === "attribute"
                ? { name: row.name, position: row.position }
                : { attributeId: String(row.attributeId), value: row.value, position: row.position },
          });
        }}
      >
        <Pencil size={14} /> Edit
      </button>
      <button
        type="button"
        className="ops-btn ops-danger"
        aria-label={`Delete ${label}`}
        title={used ? "In use by product variants" : undefined}
        onClick={() => {
          setEditing(null);
          setConfirm({ kind, id: row.id, label, used });
        }}
      >
        <Trash2 size={14} /> Delete
      </button>
    </div>
  );
  const editActions = (
    <div className="ops-actions">
      <button type="button" className="ops-btn ops-primary" onClick={saveEdit} disabled={busy}>
        <Check size={14} /> Save
      </button>
      <button type="button" className="ops-btn" onClick={() => setEditing(null)}>
        <X size={14} /> Cancel
      </button>
    </div>
  );

  return (
    <section className="ops-card">
      <div className="ops-cardhead">
        <div>
          <p className="ops-label">Catalog / variant building blocks</p>
          <h2>{tab === "attributes" ? "Attribute types" : "Attribute values"}</h2>
        </div>
        <span className="ops-count">
          {attributes.length} attributes · {values.length} values
        </span>
      </div>
      <nav className="ops-segment" aria-label="Attribute level">
        <button type="button" aria-pressed={tab === "attributes"} onClick={() => switchTab("attributes")}>
          Parent attributes
        </button>
        <button type="button" aria-pressed={tab === "values"} onClick={() => switchTab("values")}>
          Attribute values
        </button>
      </nav>
      {message && (
        <div role="alert" tabIndex={-1} ref={alert} className="ops-notice">
          <div>
            <b>{message}</b>
            {Object.keys(errors).length > 0 && (
              <ul>
                {Object.entries(errors).map(([k, m]) => (
                  <li key={k}>{m.join(" · ")}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
      {confirm && (
        <div className="ops-notice" role="alertdialog" aria-label="Confirm deletion">
          <div>
            <b>
              {confirm.used
                ? `“${confirm.label}” is used by ${confirm.used} product variant(s), so it can’t be deleted. Remove it from those products first.`
                : `Permanently delete “${confirm.label}”?${
                    confirm.kind === "attribute" ? " Its unused values are deleted too." : ""
                  }`}
            </b>
            <div className="ops-actions">
              {!confirm.used && (
                <button className="ops-btn ops-danger" type="button" onClick={remove} disabled={busy}>
                  Confirm deletion
                </button>
              )}
              <button className="ops-btn" type="button" onClick={() => setConfirm(null)}>
                {confirm.used ? "Close" : "Keep it"}
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === "attributes" ? (
        <form className="ops-filters ops-inline-create" onSubmit={createAttribute} noValidate>
          <label>
            New attribute name
            <input
              value={draft.name}
              maxLength={100}
              placeholder="e.g. Size, Color, Material"
              aria-invalid={!!errors.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
            {err("name")}
          </label>
          <label>
            Sort position
            <input
              type="number"
              min={0}
              value={draft.position}
              onChange={(e) => setDraft({ ...draft, position: e.target.value })}
            />
          </label>
          <button className="ops-btn ops-primary" disabled={busy}>
            <Plus size={14} /> Add attribute
          </button>
        </form>
      ) : (
        <form className="ops-filters ops-inline-create" onSubmit={createValue} noValidate>
          <label>
            Parent attribute
            <select
              value={valueDraft.attributeId}
              aria-invalid={!!errors.attributeId}
              onChange={(e) => setValueDraft({ ...valueDraft, attributeId: e.target.value })}
            >
              <option value="">Select attribute</option>
              {attributes.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            {err("attributeId")}
          </label>
          <label>
            Value name
            <input
              value={valueDraft.value}
              maxLength={100}
              placeholder="e.g. XL, Black, Cotton"
              aria-invalid={!!errors.value}
              onChange={(e) => setValueDraft({ ...valueDraft, value: e.target.value })}
            />
            {err("value")}
          </label>
          <label>
            Sort position
            <input
              type="number"
              min={0}
              value={valueDraft.position}
              onChange={(e) => setValueDraft({ ...valueDraft, position: e.target.value })}
            />
          </label>
          <button className="ops-btn ops-primary" disabled={busy || !attributes.length}>
            <Plus size={14} /> Add value
          </button>
        </form>
      )}

      <div className="ops-filters">
        <label className="ops-search">
          Search
          <div>
            <Search size={16} />
            <input
              value={q}
              maxLength={100}
              onChange={(e) => setQ(e.target.value)}
              placeholder={tab === "attributes" ? "Search attributes…" : "Search values…"}
            />
          </div>
        </label>
        {tab === "values" && (
          <label>
            Parent attribute
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">All attributes</option>
              {attributes.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {tab === "attributes" ? (
        shownAttributes.length ? (
          <div className="ops-scroll" tabIndex={0} role="region" aria-label="Attributes">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Attribute</th>
                  <th>Values</th>
                  <th>Position</th>
                  <th>Used by</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {shownAttributes.map((a) => {
                  const on = editing?.kind === "attribute" && editing.id === a.id;
                  return (
                    <tr key={a.id}>
                      <td data-label="ID">{a.id}</td>
                      <td data-label="Attribute">
                        {on ? editField("name", { maxLength: 100 }) : <b>{a.name}</b>}
                      </td>
                      <td data-label="Values">
                        <div className="ops-chips">
                          {a.values.length ? (
                            a.values.map((v) => (
                              <span key={v.id} className="ops-chip">
                                {v.value}
                              </span>
                            ))
                          ) : (
                            <small>No values yet</small>
                          )}
                        </div>
                      </td>
                      <td data-label="Position">
                        {on ? editField("position", { type: "number", min: 0 }) : a.position}
                      </td>
                      <td data-label="Used by">{a._count.options} variants</td>
                      <td>{on ? editActions : rowActions("attribute", a, a.name, a._count.options)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="ops-empty">
            {attributes.length
              ? "No attributes match this search."
              : "No attributes yet. Add Size or Color above to start building variants."}
          </p>
        )
      ) : shownValues.length ? (
        <div className="ops-scroll" tabIndex={0} role="region" aria-label="Attribute values">
          <table>
            <thead>
              <tr>
                <th>Value</th>
                <th>Parent attribute</th>
                <th>Position</th>
                <th>Used by</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {shownValues.map((v) => {
                const on = editing?.kind === "value" && editing.id === v.id;
                return (
                  <tr key={v.id}>
                    <td data-label="Value">
                      {on ? editField("value", { maxLength: 100 }) : <b>{v.value}</b>}
                    </td>
                    <td data-label="Parent attribute">
                      {on ? (
                        <select
                          aria-label="Parent attribute"
                          value={editing.data.attributeId}
                          onChange={(e) =>
                            setEditing((x) => ({ ...x, data: { ...x.data, attributeId: e.target.value } }))
                          }
                        >
                          {attributes.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="ops-badge" data-tone="neutral">
                          {v.attributeName}
                        </span>
                      )}
                    </td>
                    <td data-label="Position">
                      {on ? editField("position", { type: "number", min: 0 }) : v.position}
                    </td>
                    <td data-label="Used by">{v._count.options} variants</td>
                    <td>{on ? editActions : rowActions("value", v, v.value, v._count.options)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="ops-empty">
          {attributes.length
            ? "No values match. Add one above under its parent attribute."
            : "Create a parent attribute first, then add its values here."}
        </p>
      )}
    </section>
  );
}
