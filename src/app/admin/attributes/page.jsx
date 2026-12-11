import { adminPageUser } from "@/lib/admin/access";
import { directory } from "@/lib/admin/directory";
import { prisma } from "@/lib/prisma";
import { Heading } from "@/components/admin/Panel";
import AttributeManager from "@/components/admin/AttributeManager";

export default async function AttributesPage({ searchParams }) {
  await adminPageUser();
  const def = directory.attributes,
    { tab } = await searchParams;
  const attributes = await prisma.attribute.findMany({
    orderBy: [{ position: "asc" }, { id: "asc" }],
    take: 500,
    select: {
      id: true,
      name: true,
      position: true,
      updatedAt: true,
      _count: { select: { options: true } },
      values: {
        orderBy: [{ position: "asc" }, { id: "asc" }],
        select: {
          id: true,
          value: true,
          position: true,
          attributeId: true,
          _count: { select: { options: true } },
        },
      },
    },
  });
  return (
    <>
      <Heading eyebrow={`Operations / ${def.group}`} title={def.name} description={def.intro} />
      <AttributeManager
        attributes={JSON.parse(JSON.stringify(attributes))}
        initialTab={tab === "values" ? "values" : "attributes"}
      />
    </>
  );
}
