import { beforeAll, describe, expect, it, vi } from "vitest";
import { addressBookSchema, importAddressBook, readAddressBook } from "../prisma/addressBook.js";

let data;
beforeAll(async () => { data = await readAddressBook(); });

function referenceTable() {
  const rows = new Map();
  return {
    rows,
    findMany: async () => [...rows.values()],
    createMany: vi.fn(async ({ data }) => { for (const row of data) if (!rows.has(row.id)) rows.set(row.id, { ...row }); }),
    upsert: vi.fn(async ({ where, update }) => rows.set(where.id, { ...rows.get(where.id), ...update })),
  };
}
describe("canonical delivery data", () => {
  it("uses the supplied file, with repeat municipality names scoped by ID", () => {
    expect([data.provinces.length, data.districts.length, data.municipalities.length]).toEqual([7, 77, 753]);
    const matches = data.municipalities.filter(row => row.name === "Mahakali Municipality");
    expect(new Set(matches.map(row => row.districtId)).size).toBeGreaterThan(1);
  });
  it.each(["duplicate", "orphan", "unknown type", "invalid wards", "missing district"])("rejects %s", scenario => {
    const altered = structuredClone(data);
    if (scenario === "duplicate") altered.municipalities[1].id = altered.municipalities[0].id;
    if (scenario === "orphan") altered.districts[0].provinceId = 99999;
    if (scenario === "unknown type") altered.municipalities[0].municipalityType = "CITY";
    if (scenario === "invalid wards") altered.municipalities[0].wardCount = 0;
    if (scenario === "missing district") altered.districts.pop();
    expect(addressBookSchema.safeParse(altered).success).toBe(false);
  });
  it("batches inserts and updates only changed IDs when run twice", async () => {
    const db = { province: referenceTable(), district: referenceTable(), municipality: referenceTable() };
    await importAddressBook(db, data);
    expect(db.municipality.createMany.mock.calls.map(([args]) => args.data.length)).toEqual([500, 253]);
    const altered = structuredClone(data);
    altered.municipalities[0].wardCount += 1;
    await importAddressBook(db, altered);
    expect(db.municipality.rows.size).toBe(753);
    expect(db.municipality.upsert).toHaveBeenCalledTimes(1);
    expect(db.municipality.rows.get(altered.municipalities[0].id)).toEqual(altered.municipalities[0]);
    expect(db.province.upsert).not.toHaveBeenCalled();
  });
});
