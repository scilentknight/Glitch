import { notFound } from "next/navigation";
import Link from "next/link";
import { adminPageUser } from "@/lib/admin/access";
import { directory } from "@/lib/admin/directory";
import { listAdmin } from "@/lib/admin/queries";
import { prisma } from "@/lib/prisma";
import { AdminTable } from "@/components/admin/Table";
import { Action, Heading, Notice } from "@/components/admin/Panel";
import { LazyExcel } from "@/components/admin/LazyTools";

export default async function ResourcePage({ params, searchParams }) {
  await adminPageUser();
  const { resource } = await params;
  if (!Object.hasOwn(directory, resource)) notFound();
  const def = directory[resource],
    query = Object.fromEntries(Object.entries(await searchParams).filter(([, v]) => v !== ""));
  const region =
    ["orders", "addresses"].includes(resource) ||
    (resource === "delivery" && query.level !== "provinces");
  let data, options;
  try {
    const [page, categories, provinces, districts] = await Promise.all([
      listAdmin(resource, { dir: def.asc ? "asc" : "desc", ...query }),
      ["products", "inventory"].includes(resource)
        ? prisma.category.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } })
        : [],
      region
        ? prisma.province.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } })
        : null,
      region
        ? prisma.district.findMany({
            select: { id: true, name: true, provinceId: true },
            orderBy: { name: "asc" },
          })
        : null,
    ]);
    data = page;
    options = { categories, provinces, districts };
  } catch (e) {
    if (e.status !== 422 && e.name !== "ZodError") throw e;
  }
  return (
    <>
      <Heading eyebrow={`Operations / ${def.group}`} title={def.name} description={def.intro}>
        {def.create ? (
          <Action primary href={`/admin/${resource}/new`}>
            New {def.one}
          </Action>
        ) : resource === "inventory" ? (
          <Action href="/admin/movements">Stock ledger</Action>
        ) : null}
      </Heading>
      {resource === "uploads" && <LazyExcel />}
      {data ? (
        <AdminTable resource={resource} data={data} options={options} params={query} />
      ) : (
        <Notice>
          These filters aren’t valid for this table.{" "}
          <Link href={`/admin/${resource}`}>Reset filters</Link>
        </Notice>
      )}
    </>
  );
}
