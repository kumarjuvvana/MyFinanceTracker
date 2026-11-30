import {
  FAMILY_RELATIONSHIP_CATEGORIES,
  type FamilyMember,
  type FamilyRelationshipCategory,
  type FamilyRelationshipLink,
} from "../types.js";

const inverseCategories: Record<FamilyRelationshipCategory, FamilyRelationshipCategory> = {
  Parent: "Child",
  Child: "Parent",
  Spouse: "Spouse",
  Sibling: "Sibling",
  Grandparent: "Grandchild",
  Grandchild: "Grandparent",
  "Aunt / Uncle": "Other",
  Cousin: "Cousin",
  "In-law": "In-law",
  Other: "Other",
};

export function inverseFamilyRelationship(category: FamilyRelationshipCategory): FamilyRelationshipCategory {
  return inverseCategories[category];
}

export function createFamilyRelationshipPair(
  sourcePersonId: string,
  targetPersonId: string,
  category: FamilyRelationshipCategory,
  specificRole = "",
): FamilyRelationshipLink[] {
  const role = specificRole.trim();
  return [
    { sourcePersonId, targetPersonId, category, ...(role ? { specificRole: role } : {}) },
    {
      sourcePersonId: targetPersonId,
      targetPersonId: sourcePersonId,
      category: inverseFamilyRelationship(category),
      ...(category === "Aunt / Uncle" ? { specificRole: "Niece / Nephew" } : {}),
    },
  ];
}

export function backfillFamilyRelationships(members: FamilyMember[]): FamilyRelationshipLink[] {
  const root = members.find((member) => member.relationship === "Self") ?? members[0];
  if (!root) return [];

  return members.flatMap((member) => {
    if (member.id === root.id || member.relationship === "Self") return [];
    return createFamilyRelationshipPair(root.id, member.id, member.relationship, member.relationshipDetail);
  });
}

export interface ResolvedFamilyMember {
  relationship: string;
  parentId: string | null;
  pathPersonIds: string[];
}

function relationshipFromPath(categories: FamilyRelationshipCategory[]): string {
  if (categories.length === 1) return categories[0];

  if (categories.every((category) => category === "Parent")) {
    const generations = categories.length;
    return generations === 2 ? "Grandparent" : `${"Great-".repeat(generations - 2)}Grandparent`;
  }
  if (categories.every((category) => category === "Child")) {
    const generations = categories.length;
    return generations === 2 ? "Grandchild" : `${"Great-".repeat(generations - 2)}Grandchild`;
  }
  if (categories[0] === "Sibling" && categories.slice(1).every((category) => category === "Child")) {
    return categories.length === 2
      ? "Niece / Nephew"
      : `${"Great-".repeat(categories.length - 2)}Niece / Nephew`;
  }
  if (categories[categories.length - 1] === "Sibling" &&
    categories.slice(0, -1).every((category) => category === "Parent")) {
    return categories.length === 2
      ? "Aunt / Uncle"
      : `${"Great-".repeat(categories.length - 2)}Aunt / Uncle`;
  }
  const siblingIndex = categories.indexOf("Sibling");
  if (siblingIndex > 0 && categories.lastIndexOf("Sibling") === siblingIndex &&
    categories.slice(0, siblingIndex).every((category) => category === "Parent") &&
    categories.slice(siblingIndex + 1).length > 0 &&
    categories.slice(siblingIndex + 1).every((category) => category === "Child")) {
    const degree = Math.min(siblingIndex, categories.length - siblingIndex - 1);
    const suffix = degree % 100 >= 11 && degree % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[degree % 10] ?? "th");
    const ordinal = degree === 1 ? "First" : degree === 2 ? "Second" : degree === 3 ? "Third" : `${degree}${suffix}`;
    const removed = Math.abs(siblingIndex - (categories.length - siblingIndex - 1));
    return `${ordinal} cousin${removed ? ` ${removed} time${removed === 1 ? "" : "s"} removed` : ""}`;
  }
  if (categories.length === 2) {
    const key = `${categories[0]}|${categories[1]}`;
    const twoStep: Record<string, string> = {
      "Parent|Child": "Sibling",
      "Child|Parent": "Parent",
      "Child|Sibling": "Child",
      "Sibling|Sibling": "Sibling",
      "Spouse|Child": "Stepchild",
      "Child|Spouse": "Child-in-law",
      "Spouse|Parent": "Parent-in-law",
      "Parent|Spouse": "Step-parent",
      "Sibling|Spouse": "Sibling-in-law",
    };
    if (twoStep[key]) return twoStep[key];
  }

  return `Relative via ${categories.join(" → ")}`;
}

export function resolveFamilyRelationships(
  rootPersonId: string,
  members: FamilyMember[],
  relationships: FamilyRelationshipLink[],
): Map<string, ResolvedFamilyMember> {
  const memberIds = new Set(members.map((member) => member.id));
  const adjacency = new Map<string, FamilyRelationshipLink[]>();
  const directedKeys = new Set<string>();

  function addEdge(link: FamilyRelationshipLink) {
    if (!memberIds.has(link.sourcePersonId) || !memberIds.has(link.targetPersonId) ||
      link.sourcePersonId === link.targetPersonId) return;
    const key = `${link.sourcePersonId}\u0000${link.targetPersonId}`;
    if (directedKeys.has(key)) return;
    directedKeys.add(key);
    adjacency.set(link.sourcePersonId, [...(adjacency.get(link.sourcePersonId) ?? []), link]);
  }

  for (const relationship of relationships) {
    addEdge(relationship);
    addEdge({
      sourcePersonId: relationship.targetPersonId,
      targetPersonId: relationship.sourcePersonId,
      category: inverseFamilyRelationship(relationship.category),
    });
  }

  const resolved = new Map<string, ResolvedFamilyMember>();
  if (!memberIds.has(rootPersonId)) return resolved;
  resolved.set(rootPersonId, { relationship: "Self", parentId: null, pathPersonIds: [rootPersonId] });
  const queue: { personId: string; categories: FamilyRelationshipCategory[]; pathPersonIds: string[] }[] = [
    { personId: rootPersonId, categories: [], pathPersonIds: [rootPersonId] },
  ];

  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const current = queue[cursor];
    for (const edge of adjacency.get(current.personId) ?? []) {
      if (resolved.has(edge.targetPersonId)) continue;
      const categories = [...current.categories, edge.category];
      const pathPersonIds = [...current.pathPersonIds, edge.targetPersonId];
      resolved.set(edge.targetPersonId, {
        relationship: relationshipFromPath(categories),
        parentId: current.personId,
        pathPersonIds,
      });
      queue.push({ personId: edge.targetPersonId, categories, pathPersonIds });
    }
  }
  return resolved;
}

export function isFamilyRelationshipCategory(value: unknown): value is FamilyRelationshipCategory {
  return FAMILY_RELATIONSHIP_CATEGORIES.some((category) => category === value);
}
