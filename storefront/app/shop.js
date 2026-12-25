export const money = (value) => "KES " + value.toLocaleString("en-US");

export function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

export async function api(path, options) {
  const response = await fetch("/api/" + path, {
    cache: "no-store",
    ...options,
  });
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Request failed.");
  return data;
}

export const post = (path, data) =>
  api(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });

export function filterParts(
  parts,
  { query, model, category, onlySaved, saved, sort },
) {
  const terms = query.trim().toLowerCase().split(/\s+/);
  return parts
    .filter(
      (p) =>
        (!onlySaved || saved.includes(p.sku)) &&
        (!model || p.models.includes(model)) &&
        (category === "All parts" || p.category === category) &&
        terms.every(
          (t) =>
            p.sku.toLowerCase().includes(t) ||
            (p.name + " " + p.brand)
              .toLowerCase()
              .split(" ")
              .some((word) => word.startsWith(t)),
        ),
    )
    .sort((a, b) => (a.price - b.price) * sort);
}
