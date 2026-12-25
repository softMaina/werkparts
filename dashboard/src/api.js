export const shopURL =
  location.port === "5173"
    ? import.meta.env.VITE_STOREFRONT_URL || "http://127.0.0.1:3000/"
    : "/";
export async function api(path, data, method = "POST") {
  const response = await fetch(
    "/api/" + path,
    data
      ? {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : { cache: "no-store" },
  );
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Request failed.");
  return result;
}
export const tabs = {
  orders: "My orders",
  garage: "My garage",
  queue: "Fulfillment",
  stock: "Inventory",
  flags: "Feature flags",
};
export const date = (t) => new Date(t * 1000).toLocaleString();
export function allowed(user) {
  return [
    "orders",
    ...(user.features.garage ? ["garage"] : []),
    ...(user.admin
      ? ["queue", ...(user.features.inventory ? ["stock"] : []), "flags"]
      : []),
  ];
}
