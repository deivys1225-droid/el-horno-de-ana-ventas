import { createClient } from "@supabase/supabase-js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Método no permitido" });
    return;
  }

  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const anon = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anon || !service) {
    res.status(500).json({ error: "Faltan variables de entorno de Supabase" });
    return;
  }

  const auth = req.headers.authorization || "";
  const userClient = createClient(url, anon, {
    global: { headers: { Authorization: auth } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) {
    res.status(401).json({ error: "No autenticado" });
    return;
  }

  const { data: profile } = await userClient.from("profiles").select("role").eq("id", userData.user.id).single();
  if (profile?.role !== "admin") {
    res.status(403).json({ error: "Solo el administrador puede crear usuarios" });
    return;
  }

  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const { email, password, nombre, role, sede_id } = body;
  if (!email || !password || !role) {
    res.status(400).json({ error: "Email, contraseña y rol son obligatorios" });
    return;
  }
  if (!["mesero", "cocina", "admin"].includes(role)) {
    res.status(400).json({ error: "Rol no válido" });
    return;
  }

  const admin = createClient(url, service);
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { nombre, role, sede_id },
  });
  if (error) {
    res.status(400).json({ error: error.message });
    return;
  }

  const { error: pErr } = await admin.from("profiles").upsert({
    id: data.user.id,
    nombre: nombre || email.split("@")[0],
    role,
    sede_id: sede_id || null,
  });
  if (pErr) {
    res.status(400).json({ error: pErr.message });
    return;
  }

  res.status(200).json({ ok: true, id: data.user.id });
}
