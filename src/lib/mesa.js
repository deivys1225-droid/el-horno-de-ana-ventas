const KEY = "horno_mesa";

export function mesaFromUrl() {
  const q = new URLSearchParams(location.search);
  const sede = q.get("sede");
  const mesa = q.get("mesa");
  const token = q.get("t") || q.get("token");
  if (sede && mesa && token) {
    const ctx = { sede, mesa: Number(mesa), token };
    sessionStorage.setItem(KEY, JSON.stringify(ctx));
    return ctx;
  }
  try {
    return JSON.parse(sessionStorage.getItem(KEY) || "null");
  } catch {
    return null;
  }
}

export function clearMesa() {
  sessionStorage.removeItem(KEY);
}
