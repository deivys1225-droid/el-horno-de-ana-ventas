export function money(n) {
  const v = Number(n) || 0;
  return "$" + v.toLocaleString("es-CO");
}

export function when(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString("es-CO", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ymd(date) {
  const d = date instanceof Date ? date : new Date(date);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfDay(date) {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

export function startOfWeek(date) {
  const d = startOfDay(date);
  const day = d.getDay() || 7;
  d.setDate(d.getDate() - day + 1);
  return d;
}

export const ESTADOS = [
  { id: "nuevo", label: "Nuevo" },
  { id: "confirmado", label: "Confirmado" },
  { id: "en_cocina", label: "En cocina" },
  { id: "listo", label: "Listo" },
  { id: "entregado", label: "Entregado" },
  { id: "cancelado", label: "Cancelado" },
];

export function estadoLabel(id) {
  return ESTADOS.find((e) => e.id === id)?.label || id;
}

export const CATS = [
  { id: "all", label: "Todo", img: "https://images.unsplash.com/photo-1517433670267-08bbd4be890f?auto=format&fit=crop&w=80&q=70" },
  { id: "desayunos", label: "Desayunos", img: "https://images.unsplash.com/photo-1525351484163-7529414344d8?auto=format&fit=crop&w=80&q=70" },
  { id: "almuerzos", label: "Almuerzos", img: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&w=80&q=70" },
  { id: "panaderia", label: "Panadería", img: "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=80&q=70" },
  { id: "pasteleria", label: "Pastelería", img: "https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=80&q=70" },
];
