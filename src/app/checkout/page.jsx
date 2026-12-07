"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import NepalAddressSelect, { initialAddress } from "@/components/address/NepalAddressSelect";
import { Field, Panel, Summary, combine, readableErrors } from "@/components/commerce/Controls";
import PhoneField from "@/components/commerce/PhoneField";
import { consumeBag, subtotalOf, useBag } from "@/components/commerce/bag";
import { followOrder, money, notify, openAuth, request } from "@/components/commerce/client";
import s from "@/components/commerce/commerce.module.css";
import { capitalizeName, formValidation } from "@/lib/validation/formValidation";
import { quote, shippingRates } from "@/lib/pricing";

const providers = [
  ["COD", "Cash on delivery"],
  ["ESEWA", "eSewa"],
  ["KHALTI", "Khalti"],
  ["CONNECTIPS", "ConnectIPS"],
];

export default function CheckoutPage() {
  const router = useRouter();
  const { items, promoCode, user, ready } = useBag();
  const [contact, setContact] = useState({
    fullName: "",
    email: "",
    countryCode: "+977",
    number: "",
  });
  const [address, setAddress] = useState(initialAddress);
  const [context, setContext] = useState({});
  const [saved, setSaved] = useState([]);
  const [shippingMethod, setShipping] = useState("STANDARD");
  const [provider, setProvider] = useState("COD");
  const [createAccount, setCreateAccount] = useState(false);
  const [errors, setErrors] = useState({});
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState(false);
  const [checkoutKey] = useState(() => crypto.randomUUID());

  useEffect(() => {
    if (!user) return;
    setContact((prev) => ({
      ...prev,
      fullName: `${user.firstName} ${user.lastName}`.trim(),
      email: user.email,
      countryCode: user.countryCode || "+977",
      number: user.number || "",
    }));
    request("account/addresses")
      .then((rows) => setSaved(rows.addresses || []))
      .catch(() => {});
  }, [user]);

  const totals = useMemo(() => {
    try {
      return quote(subtotalOf(items), shippingMethod, promoCode);
    } catch {
      return quote(subtotalOf(items), shippingMethod, "");
    }
  }, [items, shippingMethod, promoCode]);

  function pickSaved(row) {
    setContact({
      fullName: row.fullName,
      email: contact.email || user?.email || "",
      countryCode: row.countryCode,
      number: row.number,
    });
    setAddress({
      provinceId: row.provinceId,
      districtId: row.districtId,
      municipalityId: row.municipalityId,
      ward: row.ward,
      street: row.street,
      landmark: row.landmark || "",
    });
  }

  async function submit(event) {
    event.preventDefault();
    const payload = {
      ...contact,
      fullName: capitalizeName(contact.fullName),
      ...address,
      landmark: address.landmark || "",
    };
    const check = combine(formValidation.contact.validate(payload), formValidation.address.validate(payload, context));
    if (!check.valid) {
      setErrors(check.errors);
      setSummary(check);
      return;
    }
    if (!items.length) {
      notify("Your bag is empty.");
      return;
    }
    setBusy(true);
    setSummary(null);
    setErrors({});
    try {
      const body = {
        checkoutKey,
        contact: {
          fullName: payload.fullName,
          email: contact.email.trim().toLowerCase(),
          countryCode: contact.countryCode,
          number: contact.number,
        },
        address: {
          provinceId: Number(address.provinceId),
          districtId: Number(address.districtId),
          municipalityId: Number(address.municipalityId),
          ward: Number(address.ward),
          street: address.street.trim(),
          landmark: address.landmark?.trim() || undefined,
        },
        items: items.map(({ variantId, quantity }) => ({ variantId, quantity })),
        shippingMethod,
        provider,
        promoCode: promoCode || undefined,
      };
      const receipt = await request("orders", "POST", body);
      await consumeBag(items.map(({ variantId, quantity }) => ({ variantId, quantity })));
      if (createAccount && !user) openAuth("register", { email: body.contact.email });
      followOrder(receipt, router);
    } catch (error) {
      if (error.status === 422) {
        const mapped = readableErrors(error);
        setErrors(mapped.errors);
        setSummary(mapped);
      } else notify(error.message);
    } finally {
      setBusy(false);
    }
  }

  if (!ready) {
    return (
      <main className={s.page}>
        <p className={s.muted}>Preparing checkout…</p>
      </main>
    );
  }

  if (!items.length) {
    return (
      <main className={s.page}>
        <p className={s.eyebrow}>Checkout</p>
        <h1>Your bag is empty</h1>
        <Link className={s.primary} href="/shop">
          Continue shopping
        </Link>
      </main>
    );
  }

  return (
    <main className={s.page}>
      <p className={s.eyebrow}>Checkout</p>
      <h1>Complete your order</h1>
      <form className={s.split} onSubmit={submit}>
        <div className={s.stack}>
          <Summary result={summary} />
          <Panel index="01" title="Contact">
            <div className={s.fields}>
              <Field
                label="Full name"
                autoComplete="name"
                value={contact.fullName}
                error={errors.fullName}
                onChange={(e) => setContact({ ...contact, fullName: e.target.value })}
                onBlur={(e) => setContact({ ...contact, fullName: capitalizeName(e.target.value) })}
              />
              <Field
                label="Email"
                type="email"
                autoComplete="email"
                value={contact.email}
                error={errors.email}
                onChange={(e) => setContact({ ...contact, email: e.target.value })}
              />
            </div>
            <PhoneField
              countryCode={contact.countryCode}
              number={contact.number}
              errors={errors}
              onChange={(phone) => setContact({ ...contact, ...phone })}
            />
          </Panel>
          <Panel index="02" title="Delivery address">
            {saved.length > 0 && (
              <label className={s.field}>
                Saved addresses
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const row = saved.find((a) => String(a.id) === e.target.value);
                    if (row) pickSaved(row);
                  }}
                >
                  <option value="">Choose a saved address</option>
                  {saved.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.fullName} — {row.municipality?.name || "Address"}, Ward {row.ward}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <NepalAddressSelect value={address} onChange={setAddress} onContext={setContext} errors={errors} />
          </Panel>
          <Panel index="03" title="Shipping">
            {Object.entries(shippingRates).map(([key, rate]) => (
              <label className={s.radio} key={key}>
                <input
                  type="radio"
                  name="shipping"
                  checked={shippingMethod === key}
                  onChange={() => setShipping(key)}
                />
                <span>
                  {key === "STANDARD" ? "Standard (2–4 days)" : "Express (1–2 days)"}
                  <small className={s.muted}> {money(rate)}</small>
                </span>
              </label>
            ))}
          </Panel>
          <Panel index="04" title="Payment">
            {providers.map(([key, label]) => (
              <label className={s.radio} key={key}>
                <input type="radio" name="provider" checked={provider === key} onChange={() => setProvider(key)} />
                <span>{label}</span>
              </label>
            ))}
            {!user && (
              <label className={s.check}>
                <input type="checkbox" checked={createAccount} onChange={(e) => setCreateAccount(e.target.checked)} />
                Create an account after this order
              </label>
            )}
          </Panel>
        </div>
        <aside className={`${s.panel} ${s.aside}`}>
          <h2>Order summary</h2>
          <ul className={s.summaryList}>
            {items.map((line) => (
              <li key={line.variantId}>
                <span>
                  {line.productName} × {line.quantity}
                </span>
                <span>{money(line.price * line.quantity)}</span>
              </li>
            ))}
          </ul>
          <div className={s.line}>
            <span>Subtotal</span>
            <span>{money(totals.subtotal)}</span>
          </div>
          {totals.discount > 0 && (
            <div className={s.line}>
              <span>Discount</span>
              <span>-{money(totals.discount)}</span>
            </div>
          )}
          <div className={s.line}>
            <span>Shipping</span>
            <span>{money(totals.shipping)}</span>
          </div>
          <div className={`${s.line} ${s.total}`}>
            <span>Total</span>
            <strong>{money(totals.total)}</strong>
          </div>
          <button className={`${s.primary} ${s.wide}`} disabled={busy} type="submit">
            {busy ? "Placing order…" : provider === "COD" ? "Place order" : `Pay with ${provider}`}
          </button>
        </aside>
      </form>
    </main>
  );
}
