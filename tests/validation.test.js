import { describe, expect, it } from "vitest";
import {
  capitalizeName,
  formValidation,
  normalizeEmail,
  normalizePhone,
  passwordRules,
  validateEmail,
  validateName,
  validatePassword,
  validatePhone,
} from "../src/lib/validation/formValidation.js";

const credentials = { password: "Abcdef1!", confirmPassword: "Abcdef1!" };
const phone = { countryCode: "+977", number: "9861252006" };
const profile = {
  firstName: "Ram",
  lastName: "Thapa",
  email: "  RAM+store@Example.ORG ",
  ...phone,
};
const address = {
  fullName: "Ram Thapa",
  ...phone,
  provinceId: "3",
  districtId: "29",
  municipalityId: "335",
  ward: "7",
  street: "Ward office road",
  landmark: "",
};
const context = {
  province: { id: 3, name: "Bagmati Province" },
  district: { id: 29, provinceId: 3, name: "Lalitpur" },
  municipality: {
    id: 335,
    districtId: 29,
    name: "Bagmati Rural Municipality",
    wardCount: 7,
  },
};
const variant = {
  sku: "GL-01-M",
  color: "Carbon",
  size: "M",
  stock: 0,
  price: 250000,
};
const product = {
  name: "Signal Hoodie 001",
  slug: "signal-hoodie-001",
  description: "Heavyweight brushed cotton.",
  categoryId: 12,
  status: "ACTIVE",
  variants: [variant],
};
const valid = { valid: true, errors: {}, summary: [] };

describe("name rules and canonical storage", () => {
  it.each([
    ["  ram   thapa  ", "Ram Thapa"],
    ["MAry-ANNE o’NEIL", "Mary-Anne O’Neil"],
    ["e\u0301loi D'ARC", "Éloi D'Arc"],
  ])("normalizes %s without uppercasing the entire name", (raw, expected) => {
    expect(capitalizeName(raw)).toBe(expected);
    expect(capitalizeName(expected)).toBe(expected);
    expect(validateName(expected, { fullName: true })).toEqual([]);
  });
  it.each([
    "R",
    "9am",
    "Ra@m",
    "-Ram",
    "Ram-",
    "Ram--Thapa",
    "Ram Thapa1",
    "ram",
    {},
    null,
  ])("rejects invalid name %j", (value) => {
    expect(validateName(value).length).toBeGreaterThan(0);
  });
  it("distinguishes one-part names from full names", () => {
    expect(validateName("Ram")).toEqual([]);
    expect(validateName("Ram", { fullName: true })).toContainEqual(
      expect.stringContaining("space"),
    );
  });
  it("accepts non-Latin letters, not just ASCII", () => {
    expect(validateName("रमेश थापा", { fullName: true })).toEqual([]);
  });
});

describe("phone rules", () => {
  it.each(["9600000000", "9700000000", "9899999999"])(
    "accepts allowed Nepal prefix: %s",
    (number) => {
      expect(validatePhone("+977", number)).toEqual([]);
      expect(normalizePhone("+977", number)).toBe(`+977${number}`);
    },
  );
  it.each([
    "9500000000",
    "9900000000",
    "980000000",
    "98000000000",
    "98 61252006",
    "98-61252006",
    "986125200a",
    " 9861252006",
    "९८६१२५२००६",
    "",
    9861252006,
  ])("rejects invalid Nepal national number %j", (number) => {
    expect(validatePhone("+977", number).length).toBeGreaterThan(0);
    expect(() => normalizePhone("+977", number)).toThrow(RangeError);
  });
  it("does not accept an invented dial code", () => {
    expect(validatePhone("+999", "1234567890")).toContain(
      "Select a valid country calling code",
    );
    expect(
      formValidation.profile.validate({ ...profile, countryCode: "977" })
        .errors,
    ).toHaveProperty("countryCode");
  });
  it("uses country metadata and canonicalizes formatted international numbers", () => {
    expect(validatePhone("+1", "(202) 555-0123")).toEqual([]);
    expect(normalizePhone("+1", "(202) 555-0123")).toBe("+12025550123");
    expect(validatePhone("+1", "1234567890")).not.toEqual([]);
    expect(validatePhone("+44", "9")).not.toEqual([]);
    expect(validatePhone("+1", "2025550123 ext 123")).not.toEqual([]);
  });
});

describe("email and password rules", () => {
  it("accepts aliases and normalizes lookup keys", () => {
    expect(validateEmail(profile.email)).toEqual([]);
    expect(normalizeEmail(profile.email)).toBe("ram+store@example.org");
  });
  it.each([
    "ram..thapa@example.org",
    ".ram@example.org",
    "ram@example..org",
    "a@-example.com",
    "ram@example.c",
    `${"a".repeat(65)}@example.org`,
    "a@b@c.com",
    55,
  ])("rejects invalid mailbox %j", (email) =>
    expect(validateEmail(email)).not.toEqual([]),
  );
  it("returns all missing rules and drives the frontend checklist from the same source", () => {
    const errors = validatePassword("a");
    expect(errors).toHaveLength(4);
    expect(errors).toContain("Password needs at least 1 special character");
    expect(errors).toEqual(
      passwordRules
        .filter((rule) => !rule.test("a"))
        .map((rule) => rule.message),
    );
    expect(validatePassword("Abcdef1 ")).toContain(
      "Password needs at least 1 special character",
    );
  });
  it("enforces inclusive password bounds without trimming", () => {
    expect(validatePassword("Aa1!xxx")).not.toEqual([]);
    for (const n of [8, 16])
      expect(validatePassword(`Aa1!${"x".repeat(n - 4)}`)).toEqual([]);
    expect(validatePassword(`Aa1!${"x".repeat(13)}`)).not.toEqual([]);
    expect(
      formValidation.reset.validate({
        ...credentials,
        confirmPassword: `${credentials.password} `,
      }).errors,
    ).toHaveProperty("confirmPassword");
  });
});

describe("composed authentication and contact validators", () => {
  it("applies separate name rules on registration, and exposes every field failure together", () => {
    expect(
      formValidation.register.validate({ ...profile, ...credentials }),
    ).toEqual(valid);
    const result = formValidation.register.validate({
      ...profile,
      firstName: "ram",
      lastName: "A",
      email: "",
      number: "123",
      password: "x",
      confirmPassword: "y",
    });
    expect(result.valid).toBe(false);
    expect(Object.keys(result.errors).sort()).toEqual([
      "confirmPassword",
      "email",
      "firstName",
      "lastName",
      "number",
      "password",
    ]);
    expect(result.summary).toEqual(Object.values(result.errors).flat());
    expect(result.errors.password.length).toBe(4);
  });
  it.each(["ram@domain.org", "9861252006", "+9779861252006", "+12025550123"])(
    "accepts login identity %s",
    (identifier) => {
      expect(
        formValidation.login.validate({
          identifier,
          password: credentials.password,
        }),
      ).toEqual(valid);
    },
  );
  it("rejects malformed or empty logins", () => {
    expect(
      Object.keys(
        formValidation.login.validate({ identifier: "ram@", password: "" })
          .errors,
      ),
    ).toEqual(["identifier", "password"]);
    expect(
      formValidation.login.validate({
        identifier: "+9779500000000",
        password: "x",
      }).valid,
    ).toBe(false);
    expect(
      formValidation.login.validate({ identifier: "letters", password: "x" })
        .valid,
    ).toBe(false);
  });
  it("validates checkout contacts, saved profiles, and password reset independently", () => {
    expect(
      formValidation.contact.validate({
        fullName: "Ram Thapa",
        email: profile.email,
        ...phone,
      }),
    ).toEqual(valid);
    expect(
      formValidation.contact.validate({ fullName: "Ram", ...phone }).errors,
    ).toHaveProperty("fullName");
    expect(formValidation.profile.validate(profile)).toEqual(valid);
    expect(formValidation.reset.validate(credentials)).toEqual(valid);
  });
  it.each([null, [], false, "name"])(
    "returns a structured failure for a non-object body %j",
    (input) => {
      expect(formValidation.register.validate(input)).toMatchObject({
        valid: false,
        errors: { _form: ["Expected a form object"] },
      });
    },
  );
});

describe("delivery address hierarchy", () => {
  it("accepts valid relational IDs from HTML controls and both ward boundaries", () => {
    expect(formValidation.address.validate(address, context)).toEqual(valid);
    expect(
      formValidation.address.validate({ ...address, ward: 1 }, context),
    ).toEqual(valid);
  });
  it("rejects a district outside the selected province", () => {
    const foreign = {
      ...context,
      district: { ...context.district, provinceId: 4 },
    };
    expect(
      formValidation.address.validate(address, foreign).errors.districtId,
    ).toContain("Selected district does not belong to the selected province");
  });
  it("checks municipality parentage even when a name exists in two districts", () => {
    const other = {
      ...context.municipality,
      id: 344,
      districtId: 30,
      wardCount: 9,
    };
    const result = formValidation.address.validate(
      { ...address, municipalityId: 344 },
      { ...context, municipality: other },
    );
    expect(result.errors.municipalityId).toContain(
      "Selected municipality does not belong to the selected district",
    );
    expect(result.summary).toEqual(result.errors.municipalityId);
  });
  it("never trusts forged parent records in the input, or existing records with unrelated IDs", () => {
    expect(
      formValidation.address.validate({ ...address, ...context }).valid,
    ).toBe(false);
    const result = formValidation.address.validate(
      { ...address, municipalityId: 344 },
      context,
    );
    expect(result.errors.municipalityId).toContain(
      "Selected municipality does not exist in the address book",
    );
  });
  it.each([0, -1, 8, "", null, true, 1.5, "1e0", "0x1", "1.5"])(
    "rejects invalid ward %j",
    (ward) => {
      expect(
        formValidation.address.validate({ ...address, ward }, context).errors
          .ward,
      ).toHaveLength(1);
    },
  );
  it("shows all missing required address fields", () => {
    expect(
      Object.keys(formValidation.address.validate({}).errors).sort(),
    ).toEqual([
      "countryCode",
      "districtId",
      "fullName",
      "municipalityId",
      "number",
      "provinceId",
      "street",
      "ward",
    ]);
  });
  it("enforces street and landmark rules, allowing absent landmarks", () => {
    expect(
      formValidation.address.validate({ ...address, landmark: null }, context),
    ).toEqual(valid);
    expect(
      formValidation.address.validate(
        { ...address, landmark: "x".repeat(120) },
        context,
      ),
    ).toEqual(valid);
    expect(
      Object.keys(
        formValidation.address.validate(
          { ...address, street: " x ", landmark: "x".repeat(121) },
          context,
        ).errors,
      ),
    ).toEqual(["street", "landmark"]);
  });
});

describe("admin product policies", () => {
  it("accepts zero stock and integer paisa", () => {
    expect(formValidation.adminProduct.validate(product)).toEqual(valid);
  });
  it.each([0, -1, 0.99, "2.50", true, null, "", "1e2", 2147483648])(
    "rejects invalid integer paisa %j",
    (price) => {
      expect(
        formValidation.adminProduct.validate({
          ...product,
          variants: [{ ...variant, price }],
        }).errors["variants.0.price"],
      ).toHaveLength(1);
    },
  );
  it("reports all invalid variant values by row and field", () => {
    const result = formValidation.adminProduct.validate({
      ...product,
      categoryId: "x",
      status: "LIVE",
      variants: [
        variant,
        { ...variant, sku: variant.sku.toLowerCase(), stock: -1 },
        null,
      ],
    });
    for (const path of [
      "categoryId",
      "status",
      "variants.1.sku",
      "variants.1.size",
      "variants.1.stock",
      "variants.2.price",
      "variants.2.color",
    ])
      expect(result.errors[path]?.length).toBeGreaterThan(0);
    expect(result.summary.length).toEqual(
      Object.values(result.errors).flat().length,
    );
  });
  it("requires variants and product metadata", () => {
    expect(
      Object.keys(formValidation.adminProduct.validate({}).errors).sort(),
    ).toEqual([
      "categoryId",
      "description",
      "name",
      "slug",
      "status",
      "variants",
    ]);
  });
});
