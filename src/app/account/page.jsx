"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import NepalAddressSelect, { initialAddress } from "@/components/address/NepalAddressSelect";
import { Field, Summary, readableErrors } from "@/components/commerce/Controls";
import PhoneField from "@/components/commerce/PhoneField";
import { syncBag, useBag } from "@/components/commerce/bag";
import { money, notify, openAuth, pretty, request } from "@/components/commerce/client";
import s from "@/components/commerce/commerce.module.css";
import { capitalizeName, formValidation } from "@/lib/validation/formValidation";

const tabs = ["Orders", "Addresses", "Wishlist", "Profile"];

export default function AccountPage() {
  const { user, ready } = useBag();
  const [tab, setTab] = useState("Orders");
  const [orders, setOrders] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [wishlist, setWishlist] = useState([]);
  const [addressForm, setAddressForm] = useState({ fullName: "", countryCode: "+977", number: "", ...initialAddress });
  const [context, setContext] = useState({});
  const [profile, setProfile] = useState({ firstName: "", lastName: "", countryCode: "+977", number: "" });
  const [errors, setErrors] = useState({});
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const load = useCallback(async () => {
    if (!user) return;
    const [orderData, addressData, wishData] = await Promise.all([
      request("orders"),
      request("account/addresses"),
      request("account/wishlist"),
    ]);
    setOrders(orderData.orders || []);
    setAddresses(addressData.addresses || []);
    setWishlist(wishData.products || []);
    setProfile({
      firstName: user.firstName,
      lastName: user.lastName,
      countryCode: user.countryCode,
      number: user.number,
    });
    setAddressForm((prev) => ({
      ...prev,
      fullName: `${user.firstName} ${user.lastName}`.trim(),
      countryCode: user.countryCode,
      number: user.number,
    }));
  }, [user]);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      openAuth("login");
      return;
    }
    load().catch((error) => notify(error.message));
  }, [ready, user, load]);

  async function saveAddress(event) {
    event.preventDefault();
    const payload = { ...addressForm, fullName: capitalizeName(addressForm.fullName), landmark: addressForm.landmark || "" };
    const check = formValidation.address.validate(payload, context);
    if (!check.valid) {
      setErrors(check.errors);
      setSummary(check);
      return;
    }
    setBusy(true);
    try {
      const body = {
        fullName: payload.fullName,
        countryCode: payload.countryCode,
        number: payload.number,
        provinceId: Number(payload.provinceId),
        districtId: Number(payload.districtId),
        municipalityId: Number(payload.municipalityId),
        ward: Number(payload.ward),
        street: payload.street.trim(),
        landmark: payload.landmark?.trim() || undefined,
      };
      if (editingId) await request(`account/addresses/${editingId}`, "PATCH", body);
      else await request("account/addresses", "POST", body);
      setEditingId(null);
      setAddressForm({ fullName: payload.fullName, countryCode: payload.countryCode, number: payload.number, ...initialAddress });
      setSummary(null);
      setErrors({});
      await load();
      notify("Address saved.");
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

  async function saveProfile(event) {
    event.preventDefault();
    const data = {
      ...profile,
      firstName: capitalizeName(profile.firstName),
      lastName: capitalizeName(profile.lastName),
      email: user.email,
    };
    const check = formValidation.profile.validate(data);
    if (!check.valid) {
      setErrors(check.errors);
      setSummary(check);
      return;
    }
    setBusy(true);
    try {
      await request("account/profile", "PATCH", {
        firstName: data.firstName,
        lastName: data.lastName,
        countryCode: data.countryCode,
        number: data.number,
      });
      await syncBag();
      setSummary(null);
      setErrors({});
      notify("Profile updated.");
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

  async function logout() {
    await request("auth/logout", "POST", {});
    await syncBag();
    notify("Signed out.");
    openAuth("login");
  }

  if (!ready || !user) {
    return (
      <main className={s.page}>
        <p className={s.eyebrow}>Account</p>
        <h1>Sign in to continue</h1>
        <p className={s.muted}>Your orders, addresses and wishlist live here.</p>
        <button type="button" className={s.primary} onClick={() => openAuth("login")}>
          Sign in
        </button>
      </main>
    );
  }

  return (
    <main className={s.page}>
      <p className={s.eyebrow}>Account</p>
      <h1>
        {user.firstName} {user.lastName}
      </h1>
      <p className={s.muted}>{user.email}</p>
      <div className={s.tabs} role="tablist" aria-label="Account sections">
        {tabs.map((name) => (
          <button key={name} type="button" className={s.btn} aria-pressed={tab === name} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
        <button type="button" className={s.btn} onClick={logout}>
          Sign out
        </button>
      </div>

      {tab === "Orders" && (
        <section className={s.stack}>
          {!orders.length && <p className={s.muted}>No orders yet.</p>}
          <ul className={s.dataList}>
            {orders.map((order) => (
              <li key={order.number}>
                <div className={s.line}>
                  <Link href={`/order/${order.number}`}>
                    <strong>{order.number}</strong>
                  </Link>
                  <span>{pretty(order.status)}</span>
                </div>
                <small className={s.muted}>{new Date(order.createdAt).toLocaleString()}</small>
                <div className={s.line}>
                  <span>{order.items?.length || 0} item(s)</span>
                  <span className={s.price}>{money(order.total)}</span>
                </div>
                <ol className={s.timeline}>
                  {(order.events || []).map((event, index) => (
                    <li key={`${order.number}-${index}`}>
                      <strong>{pretty(event.status)}</strong>
                      <small className={s.muted}>
                        {event.note} · {new Date(event.createdAt).toLocaleString()}
                      </small>
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === "Addresses" && (
        <section className={s.split}>
          <form className={`${s.panel} ${s.stack}`} onSubmit={saveAddress}>
            <h2>{editingId ? "Edit address" : "Add address"}</h2>
            <Summary result={summary} />
            <Field
              label="Full name"
              value={addressForm.fullName}
              error={errors.fullName}
              onChange={(e) => setAddressForm({ ...addressForm, fullName: e.target.value })}
              onBlur={(e) => setAddressForm({ ...addressForm, fullName: capitalizeName(e.target.value) })}
            />
            <PhoneField
              countryCode={addressForm.countryCode}
              number={addressForm.number}
              errors={errors}
              onChange={(phone) => setAddressForm({ ...addressForm, ...phone })}
            />
            <NepalAddressSelect
              value={addressForm}
              onChange={(next) => setAddressForm({ ...addressForm, ...next })}
              onContext={setContext}
              errors={errors}
            />
            <button className={`${s.primary} ${s.wide}`} disabled={busy} type="submit">
              {busy ? "Saving…" : "Save address"}
            </button>
          </form>
          <ul className={s.dataList}>
            {addresses.map((row) => (
              <li key={row.id}>
                <strong>{row.fullName}</strong>
                <span>
                  {row.street}, Ward {row.ward}
                  {row.landmark ? ` · ${row.landmark}` : ""}
                </span>
                <small className={s.muted}>
                  {row.municipality?.name}, {row.district?.name}, {row.province?.name}
                </small>
                <div className={s.actions}>
                  <button
                    type="button"
                    className={s.btn}
                    onClick={() => {
                      setEditingId(row.id);
                      setAddressForm({
                        fullName: row.fullName,
                        countryCode: row.countryCode,
                        number: row.number,
                        provinceId: row.provinceId,
                        districtId: row.districtId,
                        municipalityId: row.municipalityId,
                        ward: row.ward,
                        street: row.street,
                        landmark: row.landmark || "",
                      });
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className={s.btn}
                    onClick={async () => {
                      await request(`account/addresses/${row.id}`, "DELETE");
                      await load();
                      notify("Address removed.");
                    }}
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === "Wishlist" && (
        <section>
          {!wishlist.length && <p className={s.muted}>Nothing saved yet.</p>}
          <ul className={s.dataList}>
            {wishlist.map((product) => (
              <li key={product.id} className={s.cartLine} style={{ border: "none", padding: 0 }}>
                {product.images?.[0]?.url ? (
                  <Image className={s.thumb} src={product.images[0].url} alt="" width={66} height={84} />
                ) : (
                  <div className={s.thumb} />
                )}
                <div>
                  <Link href={`/products/${product.slug}`}>
                    <strong>{product.name}</strong>
                  </Link>
                  <p className={s.price}>{money(product.variants?.[0]?.price || 0)}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === "Profile" && (
        <form className={`${s.panel} ${s.stack}`} onSubmit={saveProfile}>
          <h2>Profile</h2>
          <Summary result={summary} />
          <div className={s.fields}>
            <Field
              label="First name"
              value={profile.firstName}
              error={errors.firstName}
              onChange={(e) => setProfile({ ...profile, firstName: e.target.value })}
              onBlur={(e) => setProfile({ ...profile, firstName: capitalizeName(e.target.value) })}
            />
            <Field
              label="Last name"
              value={profile.lastName}
              error={errors.lastName}
              onChange={(e) => setProfile({ ...profile, lastName: e.target.value })}
              onBlur={(e) => setProfile({ ...profile, lastName: capitalizeName(e.target.value) })}
            />
          </div>
          <p className={s.muted}>Email is your sign-in identity and cannot be changed here: {user.email}</p>
          <PhoneField
            countryCode={profile.countryCode}
            number={profile.number}
            errors={errors}
            onChange={(phone) => setProfile({ ...profile, ...phone })}
          />
          <button className={`${s.primary} ${s.wide}`} disabled={busy} type="submit">
            {busy ? "Saving…" : "Save profile"}
          </button>
        </form>
      )}
    </main>
  );
}
