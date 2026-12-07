"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from "lucide-react";
import { request, notify } from "@/components/commerce/client";
import { directory, human } from "@/lib/admin/directory";
import { adminPolicy } from "@/lib/admin/policies";
import { binaryRequest } from "./binary";
import ProductPicker from "./ProductPicker";

const freshVariant = () => ({
  color: "",
  size: "",
  sku: "",
  amount: "",
  stock: 0,
  lowStockThreshold: 3,
});
const npt = (v) => (v ? new Date(Date.parse(v) + 20700000).toISOString().slice(0, 19) : "");
const utc = (v) => (v ? new Date(`${v}+05:45`).toISOString() : null);
const number = (v) => (v === "" ? NaN : Number(v));
const defaults = {
  products: {
    name: "",
    slug: "",
    description: "",
    categoryId: "",
    status: "DRAFT",
    option1Name: "Color",
    option2Name: "Size",
    seoTitle: "",
    seoDescription: "",
    images: [],
    variants: [freshVariant()],
  },
  categories: { name: "", slug: "", visible: true, position: 0 },
  banners: { title: "", subtitle: "", image: "", href: "/#catalog", visible: true, position: 0 },
  sections: { key: "collections", title: "", position: 0, visible: true },
  drops: {
    name: "",
    description: "",
    banner: "",
    startsAt: "",
    endsAt: "",
    enabled: false,
    productIds: [],
  },
};
function initialForm(resource, record) {
  if (!record) return structuredClone(defaults[resource]);
  if (resource === "inventory") return { ...record, reason: "" };
  if (resource === "products")
    return {
      ...record,
      variants: record.variants.map((v) => ({ ...v, amount: String(v.price / 100) })),
    };
  if (resource === "drops")
    return { ...record, startsAt: npt(record.startsAt), endsAt: npt(record.endsAt) };
  return { ...record };
}
function payload(resource, form) {
  if (resource === "products")
    return {
      ...form,
      categoryId: number(form.categoryId),
      variants: form.variants.map(({ amount, ...v }) => ({
        ...v,
        price: /^\d+(\.\d{1,2})?$/.test(amount) ? Math.round(Number(amount) * 100) : NaN,
        stock: number(v.stock),
        lowStockThreshold: number(v.lowStockThreshold),
      })),
    };
  if (resource === "inventory")
    return {
      ...form,
      stock: number(form.stock),
      lowStockThreshold: number(form.lowStockThreshold),
    };
  if (resource === "drops")
    return { ...form, startsAt: utc(form.startsAt), endsAt: utc(form.endsAt) };
  return { ...form, position: number(form.position) };
}
export default function Editor({ resource, record, categories = [] }) {
  const [form, setForm] = useState(() => initialForm(resource, record)),
    [errors, setErrors] = useState({}),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(""),
    [confirm, setConfirm] = useState(false);
  const router = useRouter(),
    alert = useRef(null),
    def = directory[resource],
    set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  function changeItem(list, i, key, value) {
    setForm((f) => ({
      ...f,
      [list]: f[list].map((r, index) => (index === i ? { ...r, [key]: value } : r)),
    }));
  }
  function remove(list, i) {
    setForm((f) => ({ ...f, [list]: f[list].filter((_, j) => i !== j) }));
  }
  function move(i, dir) {
    setForm((f) => {
      const images = [...f.images];
      [images[i], images[i + dir]] = [images[i + dir], images[i]];
      return { ...f, images };
    });
  }
  function show(text, issues = {}) {
    setMessage(text);
    setErrors(issues);
    requestAnimationFrame(() => alert.current?.focus());
  }
  function done(text) {
    notify(text);
    router.replace(`/admin/${resource}`);
    router.refresh();
  }
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    try {
      const body = payload(resource, form),
        result = adminPolicy(resource).validate(body);
      if (!result.valid) {
        show("Please correct the following fields.", result.errors);
        return;
      }
      setBusy("save");
      setMessage("");
      setErrors({});
      await request(
        `admin/${resource}${record ? `/${record.id}` : ""}`,
        record ? "PUT" : "POST",
        body,
      );
      done(`${human(def.one)} saved.`);
    } catch (e) {
      show(e.message, e.errors);
    } finally {
      setBusy("");
    }
  }
  async function del() {
    setBusy("delete");
    try {
      await request(`admin/${resource}/${record.id}`, "DELETE");
      done(`${human(def.one)} removed.`);
    } catch (e) {
      show(e.message, e.errors);
    } finally {
      setConfirm(false);
      setBusy("");
    }
  }
  async function upload(file, apply) {
    if (!file) return;
    setBusy("upload");
    setMessage("");
    try {
      if (file.size > 8388608) throw new Error("Choose an image under 8 MB.");
      const res = await binaryRequest("/api/v1/admin/images", {
        method: "POST",
        body: file,
        headers: { "Content-Type": file.type },
      });
      apply((await res.json()).url);
    } catch (e) {
      show(e.message);
    } finally {
      setBusy("");
    }
  }
  const control = (
    key,
    label,
    value,
    onChange,
    { type = "text", options, wide = false, hint, step } = {},
  ) => {
    const shared = {
      name: key,
      value: value ?? "",
      "aria-invalid": !!errors[key],
      "aria-describedby": errors[key] ? `err-${key}` : undefined,
      onChange: (e) => onChange(e.target.value),
    };
    return (
      <label className={wide ? "ops-wide" : ""}>
        {label}
        {options ? (
          <select {...shared}>
            {options.map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
        ) : type === "textarea" ? (
          <textarea {...shared} rows={4} />
        ) : (
          <input {...shared} type={type} min={type === "number" ? 0 : undefined} step={step} />
        )}
        {hint && <small>{hint}</small>}
        {errors[key] && (
          <small className="ops-error" id={`err-${key}`}>
            {errors[key].join(" · ")}
          </small>
        )}
      </label>
    );
  };
  const field = (k, l, o) => control(k, l, form[k], (v) => set(k, v), o);
  const check = (key, label) => (
    <label className="ops-check">
      <input type="checkbox" checked={!!form[key]} onChange={(e) => set(key, e.target.checked)} />
      {label}
    </label>
  );
  const imageField = (key, value, apply) => (
    <>
      {control(key, "Local image URL", value, apply, {
        hint: "Use an existing editorial asset or upload an image.",
      })}
      <label>
        Upload replacement
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,image/avif"
          onChange={(e) => {
            const file = e.target.files[0];
            e.target.value = "";
            upload(file, apply);
          }}
        />
      </label>
    </>
  );
  return (
    <form className="ops-card ops-editor" onSubmit={save} noValidate>
      {message && (
        <div role="alert" tabIndex={-1} ref={alert} className="ops-notice">
          <div>
            <b>{message}</b>
            {Object.keys(errors).length > 0 && (
              <ul>
                {Object.entries(errors).map(([k, msg]) => (
                  <li key={k}>{msg.join(" · ")}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
      <fieldset disabled={!!busy}>
        <legend className="ops-label">
          {def.one} / {record ? `record ${record.id}` : "new record"}
        </legend>
        <div className="ops-grid">
          {["products", "categories", "drops"].includes(resource) && field("name", "Name")}
          {["products", "categories"].includes(resource) &&
            field("slug", "URL slug", { hint: "Lowercase words separated by hyphens." })}
          {["products", "drops"].includes(resource) &&
            field("description", "Description", { type: "textarea", wide: true })}
          {resource === "products" && (
            <>
              {field("categoryId", "Category", {
                options: [["", "Select category"], ...categories.map((c) => [c.id, c.name])],
              })}
              {field("status", "Publication status", {
                options: ["DRAFT", "ACTIVE", "ARCHIVED"].map((v) => [v, human(v)]),
              })}
              {field("option1Name", "First option label")}
              {field("option2Name", "Second option label")}
              {field("seoTitle", "SEO title", { wide: true })}
              {field("seoDescription", "SEO description", { wide: true, type: "textarea" })}
            </>
          )}
          {["sections", "banners"].includes(resource) && field("title", "Display title")}
          {resource === "sections" &&
            field("key", "Homepage slot", {
              options: ["collections", "catalog", "drops"].map((k) => [k, human(k)]),
            })}
          {resource === "banners" && (
            <>
              {field("subtitle", "Subtitle")}
              {field("href", "Local destination")}
              {imageField("image", form.image, (v) => set("image", v))}
            </>
          )}
          {["categories", "sections", "banners"].includes(resource) && (
            <>
              {field("position", "Sort position", {
                type: "number",
                hint: "Lower positions appear first.",
              })}
              {check("visible", "Visible on storefront")}
            </>
          )}
          {resource === "drops" && (
            <>
              {imageField("banner", form.banner, (v) => set("banner", v))}
              {field("startsAt", "Starts at (Nepal time)", { type: "datetime-local", step: 1 })}
              {field("endsAt", "Ends at (Nepal time, optional)", {
                type: "datetime-local",
                step: 1,
              })}
              {check("enabled", "Publish this drop")}
            </>
          )}
          {resource === "inventory" && (
            <>
              {field("stock", "On-hand units", { type: "number" })}
              {field("lowStockThreshold", "Alert threshold", { type: "number" })}
              {field("reason", "Adjustment reason", {
                wide: true,
                hint: "Recorded against the change in the stock ledger.",
              })}
            </>
          )}
        </div>
        {resource === "drops" && (
          <ProductPicker
            selected={form.productIds}
            initial={record?.products}
            onChange={(v) => set("productIds", v)}
          />
        )}
        {resource === "products" && (
          <>
            <div className="ops-subcard">
              <p className="ops-label">Product imagery</p>
              <h3>Gallery ({form.images.length}/12)</h3>
              <p>
                The first image is the storefront cover. Add descriptive alt text for every image.
              </p>
              {form.images.map((img, i) => (
                <div className="ops-repeat" key={i}>
                  <div className="ops-cardhead">
                    <b>
                      Image {i + 1}
                      {i === 0 ? " / cover" : ""}
                    </b>
                    <div className="ops-actions">
                      <button
                        type="button"
                        className="ops-btn"
                        disabled={i === 0}
                        aria-label={`Move image ${i + 1} up`}
                        onClick={() => move(i, -1)}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        className="ops-btn"
                        disabled={i === form.images.length - 1}
                        aria-label={`Move image ${i + 1} down`}
                        onClick={() => move(i, 1)}
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        className="ops-btn"
                        aria-label={`Remove image ${i + 1}`}
                        onClick={() => remove("images", i)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  {/^\/(?![\\/])[^\\\s]*$/.test(img.url) && (
                    <div
                      className="ops-image-preview"
                      role="img"
                      aria-label={img.alt || "Image preview"}
                      style={{ backgroundImage: `url(${JSON.stringify(img.url)})` }}
                    />
                  )}
                  <div className="ops-grid">
                    {imageField(`images.${i}.url`, img.url, (v) =>
                      changeItem("images", i, "url", v),
                    )}
                    {control(
                      `images.${i}.alt`,
                      "Alt text",
                      img.alt,
                      (v) => changeItem("images", i, "alt", v),
                      { wide: true },
                    )}
                  </div>
                </div>
              ))}
              <button
                type="button"
                className="ops-btn"
                disabled={form.images.length >= 12}
                onClick={() => set("images", [...form.images, { url: "", alt: "" }])}
              >
                <Plus size={14} />
                Add image
              </button>
            </div>
            <div className="ops-subcard">
              <p className="ops-label">Stock keeping units</p>
              <h3>Variants ({form.variants.length})</h3>
              <p>
                Each option pair and SKU must be unique. For a SKU with orders or stock history, set
                stock to zero instead of removing it.
              </p>
              {form.variants.map((v, i) => (
                <div key={v.id || `new-${i}`} className="ops-repeat">
                  <div className="ops-cardhead">
                    <b>Variant {i + 1}</b>
                    <button
                      type="button"
                      className="ops-btn"
                      disabled={form.variants.length === 1}
                      onClick={() => remove("variants", i)}
                    >
                      Remove
                    </button>
                  </div>
                  <div className="ops-grid">
                    {[
                      ["sku", "SKU"],
                      ["color", form.option1Name || "Color"],
                      ["size", form.option2Name || "Size"],
                      ["amount", "Price (NPR)"],
                      ["stock", "On-hand units"],
                      ["lowStockThreshold", "Alert threshold"],
                    ].map(([key, label]) => (
                      <div key={key}>
                        {control(
                          `variants.${i}.${key === "amount" ? "price" : key}`,
                          label,
                          v[key],
                          (value) => changeItem("variants", i, key, value),
                          ["amount", "stock", "lowStockThreshold"].includes(key)
                            ? { type: "number", step: key === "amount" ? ".01" : "1" }
                            : {},
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              <button
                type="button"
                className="ops-btn"
                disabled={form.variants.length >= 120}
                onClick={() => set("variants", [...form.variants, freshVariant()])}
              >
                <Plus size={14} />
                Add variant
              </button>
            </div>
          </>
        )}
        <div className="ops-save">
          <button className="ops-btn ops-primary" type="submit">
            <Save size={16} />
            Save {def.one}
          </button>
          {record && def.create && !confirm && (
            <button className="ops-btn ops-danger" type="button" onClick={() => setConfirm(true)}>
              {resource === "products" ? "Archive" : "Delete"} {def.one}
            </button>
          )}
        </div>
        {confirm && (
          <div className="ops-notice">
            <div>
              <b>
                {resource === "products"
                  ? "Remove this product from the catalog? Its order history will remain."
                  : `Permanently remove this ${def.one}?`}
              </b>
              <div className="ops-actions">
                <button className="ops-btn ops-danger" type="button" onClick={del}>
                  Confirm removal
                </button>
                <button className="ops-btn" type="button" onClick={() => setConfirm(false)}>
                  Keep record
                </button>
              </div>
            </div>
          </div>
        )}
      </fieldset>
      {busy && <p role="status">{busy === "upload" ? "Uploading image…" : "Saving changes…"}</p>}
    </form>
  );
}
