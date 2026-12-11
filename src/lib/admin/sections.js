import { revalidateTag } from "next/cache";
import { z } from "zod";
import { HttpError } from "../api.js";
import { prisma } from "../prisma.js";
import { SECTION_ATTRIBUTE } from "../sections.js";

const ids = (max) =>
  z.array(z.coerce.number().int().positive().max(2147483647)).min(1).max(max)
    .transform((list) => [...new Set(list)]);
export const sectionBody = z.object({
  productIds: ids(500),
  valueIds: ids(50),
});

const fail = (status, message, field) =>
  new HttpError(status, message, field ? { [field]: [message] } : {});

/** The "Product Section" attribute with its values (null when it has not been created). */
export async function sectionCatalog() {
  return prisma.attribute.findFirst({
    where: { name: SECTION_ATTRIBUTE },
    select: {
      id: true,
      name: true,
      values: {
        orderBy: [{ position: "asc" }, { id: "asc" }],
        select: { id: true, value: true, position: true, _count: { select: { sections: true } } },
      },
    },
  });
}

/** Add (or remove) every product to (from) every section in one transaction.
 * Adding never touches other assignments and skips pairs that already exist. */
export async function changeSections(body, mode) {
  const { productIds, valueIds } = sectionBody.parse(body);
  return prisma.$transaction(async (tx) => {
    const attribute = await tx.attribute.findFirst({
      where: { name: SECTION_ATTRIBUTE },
      select: { id: true },
    });
    if (!attribute)
      throw fail(409, `Create the “${SECTION_ATTRIBUTE}” attribute under Attributes first.`);
    const values = await tx.attributeValue.findMany({
      where: { id: { in: valueIds }, attributeId: attribute.id },
      select: { id: true },
    });
    if (values.length !== valueIds.length)
      throw fail(422, "One or more sections no longer exist. Reload the page.", "valueIds");
    const products = await tx.product.findMany({
      where: { id: { in: productIds }, deletedAt: null },
      select: { id: true },
    });
    if (products.length !== productIds.length)
      throw fail(422, "One or more products no longer exist. Reload the page.", "productIds");
    const pairs = productIds.flatMap((productId) =>
      valueIds.map((valueId) => ({ productId, valueId })),
    );
    let changed;
    if (mode === "remove")
      changed = (
        await tx.productSection.deleteMany({
          where: { productId: { in: productIds }, valueId: { in: valueIds } },
        })
      ).count;
    else changed = (await tx.productSection.createMany({ data: pairs, skipDuplicates: true })).count;
    return {
      products: productIds.length,
      sections: valueIds.length,
      changed,
      unchanged: mode === "remove" ? 0 : pairs.length - changed,
    };
  }).then((result) => {
    revalidateTag("catalog");
    return result;
  });
}
