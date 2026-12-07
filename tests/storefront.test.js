import { describe, expect, it } from "vitest";
import {
  catalogLink,
  dropStatus,
  editorialImage,
  rupees,
  storeLink,
} from "../src/components/store/format.js";

describe("storefront public URLs", () => {
  it("preserves active filters and encodes option labels", () => {
    expect(
      catalogLink({ q: "Field", page: 3, sort: "price-asc" }, { color: "Black / green" }),
    ).toBe("/shop?q=Field&sort=price-asc&color=Black+%2F+green");
  });
  it("drops the old page after filtering, but keeps explicit pagination", () => {
    expect(catalogLink({ page: 9, color: "Carbon" }, { color: null, category: "tees" }, "/")).toBe(
      "/?category=tees#catalog",
    );
    expect(catalogLink({ sort: "newest" }, { page: 1 })).toBe("/shop");
    expect(catalogLink({ category: "tees" }, { page: 2 })).toBe("/shop?category=tees&page=2");
  });
  it.each([
    "https://elsewhere.invalid/",
    "//elsewhere.invalid/x",
    "/\\elsewhere.invalid",
    "/path\ninjected",
    "javascript:void(0)",
  ])("rejects a non-local campaign URL: %s", (value) => {
    expect(storeLink(value)).toBe("/#catalog");
  });
  it("maps only retired editorial filenames, preserving merchant uploads", () => {
    expect(editorialImage("/editorial/cargo.svg")).toBe("/editorial/cargo.webp");
    expect(editorialImage("/media/shell.svg")).toBe("/media/shell.svg");
    expect(editorialImage("/media/new.webp")).toBe("/media/new.webp");
    expect(editorialImage(undefined)).toBe("");
  });
});

describe("storefront prices and release boundaries", () => {
  it("shows whole and fractional rupees without losing paisa", () => {
    expect(rupees(249000)).toBe("Rs. 2,490");
    expect(rupees(249099)).toBe("Rs. 2,490.99");
    expect(rupees(0)).toBe("Rs. 0");
  });
  const drop = { startsAt: "2026-03-04T00:00:00Z", endsAt: "2026-03-05T00:00:00Z" };
  it("launches at the first included instant and ends at the exclusive boundary", () => {
    expect(dropStatus(drop, Date.parse(drop.startsAt) - 1)).toBe("Upcoming");
    expect(dropStatus(drop, Date.parse(drop.startsAt))).toBe("Live");
    expect(dropStatus(drop, Date.parse(drop.endsAt) - 1)).toBe("Live");
    expect(dropStatus(drop, Date.parse(drop.endsAt))).toBe("Past");
  });
  it("keeps an open-ended release live", () => {
    expect(dropStatus({ ...drop, endsAt: null }, Date.parse(drop.endsAt))).toBe("Live");
  });
});
