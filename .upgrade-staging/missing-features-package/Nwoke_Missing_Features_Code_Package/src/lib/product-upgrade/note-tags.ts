export function normalizeTagName(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").slice(0, 40);
}

export function normalizeTagNames(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const names = values
    .filter((value): value is string => typeof value === "string")
    .map(normalizeTagName)
    .filter(Boolean);
  return [...new Set(names.map((name) => name.toLocaleLowerCase("en-US")))]
    .map((key) => names.find((name) => name.toLocaleLowerCase("en-US") === key)!)
    .slice(0, 30);
}

export function validateTagColor(value: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : "#64748b";
}
