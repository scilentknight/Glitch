/** Homepage product sections are the values of one dedicated parent attribute. Only the
 * attribute's name is a convention; every section is an admin-managed value. */
export const SECTION_ATTRIBUTE = "Product Section";

const collective = /\b(products?|sale|sales|deals?|picks?|edit|drops?|arrivals|collection|essentials|offers?)$/i;
/** "Trending" → "Trending Products"; values already naming a group ("Flash Sale") stay as they are. */
export function sectionTitle(value) {
  const name = String(value || "").trim();
  return collective.test(name) ? name : `${name} Products`;
}
/** Case-insensitive match on the attribute name. */
export const isSectionAttribute = (name) =>
  String(name || "").trim().toLowerCase() === SECTION_ATTRIBUTE.toLowerCase();
