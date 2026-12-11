import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
} from "libphonenumber-js/max";
import { z } from "zod";

/**
 * Errors use form field names, including dotted paths such as `variants.1.price`.
 * @typedef {{valid: boolean, errors: Record<string, string[]>, summary: string[]}} ValidationResult
 */
/**
 * IDs come from the address service, never from display names. On the server these
 * records must be fetched from the database, not accepted from the request body.
 * @typedef {{province?: {id:number}|null, district?: {id:number,provinceId:number}|null,
 * municipality?: {id:number,districtId:number,wardCount:number}|null}} AddressContext
 */

const text = (value) => (typeof value === "string" ? value : "");
const tidy = (value) =>
  text(value).normalize("NFC").trim().replace(/\s+/gu, " ");
const letters = /^\p{L}[\p{L}\p{M}]*(?:[ '’-]\p{L}[\p{L}\p{M}]*)*$/u;
const dialCodes = new Set(
  getCountries().map((country) => `+${getCountryCallingCode(country)}`),
);
const maxInt = 2147483647; // MySQL signed INT, also the Prisma Int domain.
const posInt = (value) => integer(value, 1);
const emailLocal =
  /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i;
const emailHost =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/i;

/** @param {unknown} value @param {number} minimum @returns {boolean} */
function integer(value, minimum) {
  if (
    typeof value !== "number" &&
    !(typeof value === "string" && /^(?:0|[1-9]\d*)$/.test(value))
  )
    return false;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= minimum && n <= maxInt;
}

/** Trim, collapse spaces, and title-case each part, including hyphenated names.
 * @param {unknown} value @returns {string} */
export function capitalizeName(value) {
  return tidy(value)
    .toLowerCase()
    .replace(
      /(^|[ '’-])(\p{L})/gu,
      (_, boundary, letter) => boundary + letter.toUpperCase(),
    );
}

/** Check the spelling and initial capitalization of one name, or a full name.
 * @param {unknown} value @param {{fullName?: boolean, label?: string}} [options] @returns {string[]} */
export function validateName(value, { fullName = false, label = "Name" } = {}) {
  const name = tidy(value);
  const errors = [];
  if (!name) return [`${label} is required`];
  if ((name.match(/\p{L}/gu) ?? []).length < 2)
    errors.push(`${label} needs at least 2 letters`);
  if (Array.from(name).length > 120)
    errors.push(`${label} cannot exceed 120 characters`);
  if (!letters.test(name))
    errors.push(
      `${label} may contain only letters, spaces, apostrophes, or hyphens between name parts`,
    );
  if (/^\p{Ll}/u.test(name))
    errors.push(`${label} must start with a capital letter`);
  if (fullName && !name.includes(" "))
    errors.push(
      `${label} must include at least two parts separated by a space`,
    );
  return errors;
}

/** Canonical value for database lookup/storage. Validate before persisting.
 * @param {unknown} value @returns {string} */
export function normalizeEmail(value) {
  return text(value).trim().toLowerCase();
}

/** Validate a deliverable-looking mailbox (delivery itself is verified by OTP).
 * @param {unknown} value @returns {string[]} */
export function validateEmail(value) {
  const email = normalizeEmail(value);
  if (!email) return ["Email is required"];
  const parts = email.split("@");
  return email.length <= 254 &&
    parts.length === 2 &&
    parts[0].length <= 64 &&
    emailLocal.test(parts[0]) &&
    emailHost.test(parts[1])
    ? []
    : ["Enter a valid email address"];
}

/** @param {unknown} countryCode @param {unknown} number @returns {string[]} */
export function validatePhone(countryCode, number) {
  const issues = [];
  if (!dialCodes.has(countryCode))
    issues.push("Select a valid country calling code");
  if (typeof number !== "string" || !number.trim())
    return [...issues, "Phone number is required"];
  if (countryCode === "+977") {
    // The local mobile policy intentionally supersedes global metadata for Nepal.
    if (!/^\d+$/.test(number))
      issues.push("Nepal phone numbers must contain digits only");
    if (number.replace(/\D/g, "").length !== 10)
      issues.push("Nepal phone numbers must be exactly 10 digits");
    if (!/^9[678]/.test(number))
      issues.push("Nepal phone numbers must start with 98, 97, or 96");
    return issues;
  }
  if (issues.length) return issues;
  if (number.length > 32 || !/^[\d ()-]+$/.test(number))
    return ["Enter a valid national phone number without the country code"];
  const parsed = parsePhoneNumberFromString(`${countryCode}${number}`, {
    extract: false,
  });
  if (!parsed?.isValid() || `+${parsed.countryCallingCode}` !== countryCode)
    issues.push("Phone number is invalid for the selected country code");
  return issues;
}

/** @param {string} countryCode @param {string} number @returns {string} E.164
 * @throws {RangeError} If the pair fails validation. */
export function normalizePhone(countryCode, number) {
  const issues = validatePhone(countryCode, number);
  if (issues.length) throw new RangeError(issues.join("; "));
  return countryCode === "+977"
    ? `${countryCode}${number}`
    : parsePhoneNumberFromString(`${countryCode}${number}`, { extract: false })
        .number;
}

/** Each rule also drives the live password policy checklist. */
export const passwordRules = Object.freeze([
  {
    message: "Password needs at least 8 characters",
    test: (s) => Array.from(s).length >= 8,
  },
  {
    message: "Password cannot exceed 16 characters",
    test: (s) => Array.from(s).length <= 16,
  },
  {
    message: "Password needs at least 1 uppercase letter",
    test: (s) => /\p{Lu}/u.test(s),
  },
  {
    message: "Password needs at least 1 lowercase letter",
    test: (s) => /\p{Ll}/u.test(s),
  },
  { message: "Password needs at least 1 digit", test: (s) => /\d/.test(s) },
  {
    message: "Password needs at least 1 special character",
    test: (s) => /[\p{P}\p{S}]/u.test(s),
  },
]);

/** Password characters, including spaces, are never trimmed or case-normalized.
 * @param {unknown} value @returns {string[]} */
export function validatePassword(value) {
  return passwordRules
    .filter((rule) => !rule.test(text(value)))
    .map((rule) => rule.message);
}

/**
 * Composes Zod refinements without short-circuiting unrelated fields. Callers
 * can display every failure on the first submit; successful validation is
 * not a substitute for explicitly picking approved fields before persistence.
 */
export class FormValidation {
  /** @param {Function[]} checks Functions receiving (input, report, context). */
  constructor(...checks) {
    this.checks = checks;
  }

  /** @param {unknown} input @param {AddressContext} [context] @returns {ValidationResult} */
  validate(input, context = {}) {
    const schema = z
      .object({})
      .passthrough()
      .superRefine((data, ctx) => {
        const report = (path, messages) => {
          for (const message of [].concat(messages)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: [].concat(path),
              message,
            });
          }
        };
        for (const check of this.checks) check(data, report, context ?? {});
      });
    const result = schema.safeParse(input);
    const errors = {};
    const summary = [];
    if (!result.success) {
      for (const issue of result.error.issues) {
        const key = issue.path.join(".") || "_form";
        const message =
          key === "_form" ? "Expected a form object" : issue.message;
        (errors[key] ??= []).push(message);
        summary.push(message);
      }
    }
    return { valid: result.success, errors, summary };
  }
}

function phoneFields(data, report) {
  for (const message of validatePhone(data.countryCode, data.number)) {
    report(
      message === "Select a valid country calling code"
        ? "countryCode"
        : "number",
      message,
    );
  }
}

function profileFields(data, report) {
  report("firstName", validateName(data.firstName, { label: "First name" }));
  report("lastName", validateName(data.lastName, { label: "Last name" }));
  report("email", validateEmail(data.email));
  phoneFields(data, report);
}

function addressContactFields(data, report) {
  report(
    "fullName",
    validateName(data.fullName, { label: "Full name", fullName: true }),
  );
  phoneFields(data, report);
}

function passwordFields(data, report) {
  report("password", validatePassword(data.password));
  if (!text(data.confirmPassword))
    report("confirmPassword", "Confirm your password");
  else if (data.password !== data.confirmPassword)
    report("confirmPassword", "Confirm password must match the password");
}

function loginFields(data, report) {
  const id = text(data.identifier).trim();
  if (!id) report("identifier", "Enter an email address or phone number");
  else if (id.includes("@")) report("identifier", validateEmail(id));
  else {
    const parsed =
      id.startsWith("+") && id.length <= 32
        ? parsePhoneNumberFromString(id, { extract: false })
        : null;
    const errors = id.startsWith("+977")
      ? validatePhone("+977", id.slice(4))
      : parsed && /^[+\d ()-]+$/.test(id)
        ? validatePhone(`+${parsed.countryCallingCode}`, parsed.nationalNumber)
        : validatePhone("+977", id);
    if (errors.length)
      report(
        "identifier",
        "Enter a valid email address or phone number with country code",
      );
  }
  if (!text(data.password)) report("password", "Password is required");
}

function regionFields(data, report, { province, district, municipality }) {
  const resolved = {};
  for (const [field, record] of Object.entries({
    province,
    district,
    municipality,
  })) {
    const key = `${field}Id`;
    if (!posInt(data[key])) report(key, `Select a ${field}`);
    else if (!record || record.id !== Number(data[key]))
      report(key, `Selected ${field} does not exist in the address book`);
    else resolved[field] = record;
  }
  if (
    resolved.district &&
    posInt(data.provinceId) &&
    district.provinceId !== Number(data.provinceId)
  )
    report(
      "districtId",
      "Selected district does not belong to the selected province",
    );
  if (
    resolved.municipality &&
    posInt(data.districtId) &&
    municipality.districtId !== Number(data.districtId)
  )
    report(
      "municipalityId",
      "Selected municipality does not belong to the selected district",
    );
  if (!posInt(data.ward))
    report("ward", "Select a ward (a positive whole number)");
  else if (resolved.municipality && Number(data.ward) > municipality.wardCount)
    report(
      "ward",
      `Ward must be between 1 and ${municipality.wardCount} for the selected municipality`,
    );
  if (tidy(data.street).length < 2)
    report("street", "Tole/street needs at least 2 characters");
  if (tidy(data.street).length > 191)
    report("street", "Tole/street cannot exceed 191 characters");
  if (
    data.landmark != null &&
    (typeof data.landmark !== "string" || data.landmark.trim().length > 120)
  )
    report("landmark", "Landmark must be text of at most 120 characters");
}

function productFields(data, report) {
  if (!tidy(data.name) || tidy(data.name).length > 191)
    report("name", "Product name is required and cannot exceed 191 characters");
  if (
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(text(data.slug)) ||
    data.slug.length > 191
  )
    report(
      "slug",
      "Use a slug of at most 191 lowercase letters, digits, or single hyphens between words",
    );
  if (!posInt(data.categoryId)) report("categoryId", "Select a valid category");
  if (!tidy(data.description))
    report("description", "Product description is required");
  if (!["DRAFT", "ACTIVE", "ARCHIVED"].includes(data.status))
    report("status", "Select a valid product status");
  if (!Array.isArray(data.variants) || !data.variants.length) {
    report("variants", "Add at least one product variant");
    return;
  }
  const skus = new Set();
  const pairs = new Set();
  let attributeSet = null;
  data.variants.forEach((v, index) => {
    const fail = (field, message) =>
      report(["variants", index, field], `Variant ${index + 1}: ${message}`);
    const sku = tidy(v?.sku).toUpperCase();
    if (!sku || sku.length > 191)
      fail("sku", "SKU is required and cannot exceed 191 characters");
    else if (skus.has(sku)) fail("sku", "SKU must be unique");
    skus.add(sku);
    if (v && Object.hasOwn(v, "options")) {
      // Attribute-driven variants: one existing value per selected attribute.
      const options = Array.isArray(v.options) ? v.options : [];
      const attrs = options.map((o) => o?.attributeId);
      if (
        !options.length ||
        options.some((o) => !posInt(o?.attributeId) || !posInt(o?.valueId))
      )
        fail("options", "Choose a value for every selected attribute");
      else if (new Set(attrs).size !== attrs.length)
        fail("options", "Use one value per attribute");
      else {
        const set = JSON.stringify([...attrs].sort((a, b) => a - b));
        if (attributeSet === null) attributeSet = set;
        else if (set !== attributeSet)
          fail("options", "Every variant must use the same attributes");
        const key = JSON.stringify(
          [...options]
            .sort((a, b) => a.attributeId - b.attributeId)
            .map((o) => o.valueId),
        );
        if (pairs.has(key)) fail("options", "This combination already exists");
        pairs.add(key);
      }
    } else {
      // Spreadsheet rows still describe options as color and size labels.
      const color = tidy(v?.color),
        size = tidy(v?.size);
      for (const [field, label] of Object.entries({ color, size })) {
        if (!label || label.length > 100)
          fail(field, `Enter a ${field} of at most 100 characters`);
      }
      const pair = JSON.stringify([color.toLowerCase(), size.toLowerCase()]);
      if (color && size && pairs.has(pair))
        fail("size", "Color and size combination must be unique");
      pairs.add(pair);
    }
    if (!integer(v?.stock, 0))
      fail("stock", "Stock must be a nonnegative whole number");
    if (!posInt(v?.price))
      fail("price", "Price must be a positive whole number of paisa");
  });
}

export const formValidation = Object.freeze({
  register: new FormValidation(profileFields, passwordFields),
  login: new FormValidation(loginFields),
  address: new FormValidation(addressContactFields, regionFields),
  adminProduct: new FormValidation(productFields),
  contact: new FormValidation(addressContactFields, (data, report) =>
    report("email", validateEmail(data.email)),
  ),
  profile: new FormValidation(profileFields),
  reset: new FormValidation(passwordFields),
});
