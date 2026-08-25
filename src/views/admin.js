import QRCode from "qrcode";
import { supabase } from "../lib/supabase.js";
import { staffNav } from "./nav.js";
import { money, when, estadoLabel, ymd, startOfDay, endOfDay, startOfWeek } from "../lib/format.js";

export async function renderAdmin(app, profile) {
  let tab = "hoy";
  let sedes = [];
  let mesas = [];
  let pedidos = [];
  let profiles = [];
  let selectedDay = new Date();
  let msg = "";
  let qrData = "";

  async function load() {
    const [{ data: s }, { data: m }, { data: p }, { data: pr }] = await Promise.all([
      supabase.from("sedes").select("*").order("nombre"),
      supabase.from("mesas").select("*, sedes(nombre, slug)").order("numero"),
      supabase.from("pedidos").select("*, mesas(numero), sedes(nombre), pedido_items(*)").order("created_at", { ascending: false }).limit(400),
      supabase.from("profiles").select("*").order("created_at", { ascending: false }),
    ]);
    sedes = s || [];
    mesas = m || [];
    pedidos = p || [];
    profiles = pr || [];
  }

  function inRange(list, from, to) {
    return list.filter((p) => {
      const t = new Date(p.created_at).getTime();
      return t >= from.getTime() && t <= to.getTime() && p.estado !== "cancelado";
    });
  }

  function sales(list) {
    return list.reduce((s, p) => s + (p.total || 0), 0);
  }

  function monthCells(date) {
    const y = date.getFullYear();
    const m = date.getMonth();
    const first = new Date(y, m, 1);
    const startPad = (first.getDay() || 7) - 1;
    const days = new Date(y, m + 1, 0).getDate();
    const cells = Array(startPad).fill(null);
    for (let d = 1; d <= days; d++) cells.push(new Date(y, m, d));
    return cells;
  }

  async function createMesa(e) {
    e.preventDefault();
    msg = "";
    const fd = new FormData(e.target);
    const { error } = await supabase.from("mesas").insert({
      sede_id: fd.get("sede_id"),
      numero: Number(fd.get("numero")),
    });
    if (error) msg = error.message;
    else msg = "Mesa creada. Genera el QR en la lista.";
    await load();
    paint();
  }

  async function makeQr(mesa) {
    const url = `${location.origin}/?sede=${mesa.sedes?.slug || ""}&mesa=${mesa.numero}&t=${mesa.token}`;
    qrData = await QRCode.toDataURL(url, { width: 280, margin: 1 });
    msg = url;
    paint();
  }

  async function createStaff(e) {
    e.preventDefault();
    msg = "";
    const fd = new FormData(e.target);
    const body = {
      email: fd.get("email"),
      password: fd.get("password"),
      nombre: fd.get("nombre"),
      role: fd.get("role"),
      sede_id: fd.get("sede_id") || null,
    };
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch("/api/create-staff", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session?.access_token || ""}`,
      },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) msg = json.error || "No se pudo crear el usuario. Revisa SUPABASE_SERVICE_ROLE_KEY en Vercel.";
    else {
      msg = "Usuario creado.";
      e.target.reset();
    }
    await load();
    paint();
  }

  function paint() {
    const todayList = inRange(pedidos, startOfDay(new Date()), endOfDay(new Date()));
    const weekList = inRange(pedidos, startOfWeek(new Date()), endOfDay(new Date()));
    const dayList = inRange(pedidos, startOfDay(selectedDay), endOfDay(selectedDay));
    const live = pedidos.filter((p) => ["nuevo", "confirmado", "en_cocina", "listo"].includes(p.estado));
    const cells = monthCells(selectedDay);

    app.innerHTML = `
      ${staffNav(profile, "/admin")}
      <section class="page">
        <div class="wrap">
          <div class="eyebrow">Administrador</div>
          <h1>Contabilidad del horno</h1>
          <p class="lede">Pedidos en vivo, ventas por día y semana, QR de mesas y usuarios del personal.</p>

          <div class="stats">
            <div class="stat"><div class="k">Pedidos hoy</div><div class="v">${todayList.length}</div></div>
            <div class="stat"><div class="k">Ventas hoy</div><div class="v">${money(sales(todayList))}</div></div>
            <div class="stat"><div class="k">Ventas semana</div><div class="v">${money(sales(weekList))}</div></div>
          </div>
          <p class="muted">Esta semana: ${weekList.length} pedidos.</p>

          <div class="tabs-staff">
            <button class="menu-tab ${tab === "hoy" ? "active" : ""}" data-tab="hoy">En vivo</button>
            <button class="menu-tab ${tab === "cal" ? "active" : ""}" data-tab="cal">Calendario</button>
            <button class="menu-tab ${tab === "mesas" ? "active" : ""}" data-tab="mesas">Mesas y QR</button>
            <button class="menu-tab ${tab === "users" ? "active" : ""}" data-tab="users">Usuarios</button>
          </div>
          ${msg ? `<p class="${msg.includes("No") || msg.includes("error") || msg.includes("Revisa") ? "err" : "ok"}">${msg}</p>` : ""}

          ${tab === "hoy" ? `
            <h2>Pedidos activos</h2>
            ${live.map((p) => `
              <article class="ticket">
                <div class="ticket-head">
                  <div>
                    <strong>Mesa ${p.mesas?.numero ?? "—"} · ${p.sedes?.nombre || ""}</strong>
                    <div class="muted">${when(p.created_at)}</div>
                  </div>
                  <span class="status ${p.estado}">${estadoLabel(p.estado)}</span>
                </div>
                ${(p.pedido_items || []).map((it) => `<div>${it.cantidad} × ${it.nombre}</div>`).join("")}
                <div class="cart-total"><span>Total</span><span>${money(p.total)}</span></div>
              </article>
            `).join("") || "<p class='muted'>No hay pedidos activos.</p>"}
          ` : ""}

          ${tab === "cal" ? `
            <div class="split">
              <div>
                <h2>${selectedDay.toLocaleDateString("es-CO", { month: "long", year: "numeric" })}</h2>
                <div class="cal" style="margin-top:12px">
                  ${["L","M","X","J","V","S","D"].map((d) => `<div class="hd">${d}</div>`).join("")}
                  ${cells.map((d) => {
                    if (!d) return `<div></div>`;
                    const list = inRange(pedidos, startOfDay(d), endOfDay(d));
                    const on = ymd(d) === ymd(selectedDay);
                    return `<button class="day ${on ? "on" : ""}" data-day="${ymd(d)}">
                      <div class="n">${d.getDate()}</div>
                      <div class="s">${list.length ? list.length + " · " + money(sales(list)) : ""}</div>
                    </button>`;
                  }).join("")}
                </div>
              </div>
              <div>
                <h2>${selectedDay.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" })}</h2>
                <p class="muted">${dayList.length} pedidos · ${money(sales(dayList))}</p>
                <table class="data">
                  <thead><tr><th>Hora</th><th>Mesa</th><th>Estado</th><th>Total</th></tr></thead>
                  <tbody>
                    ${dayList.map((p) => `<tr>
                      <td>${when(p.created_at)}</td>
                      <td>${p.mesas?.numero ?? "—"}</td>
                      <td>${estadoLabel(p.estado)}</td>
                      <td>${money(p.total)}</td>
                    </tr>`).join("") || `<tr><td colspan="4">Sin ventas este día.</td></tr>`}
                  </tbody>
                </table>
              </div>
            </div>
          ` : ""}

          ${tab === "mesas" ? `
            <div class="split">
              <div>
                <h2>Crear mesa</h2>
                <form id="mesa-form">
                  <div class="field"><label>Sede</label>
                    <select name="sede_id" required>
                      ${sedes.map((s) => `<option value="${s.id}">${s.nombre}</option>`).join("")}
                    </select>
                  </div>
                  <div class="field"><label>Número de mesa</label><input name="numero" type="number" min="1" required></div>
                  <button class="btn btn-primary">Crear mesa</button>
                </form>
                <div style="margin-top:22px">
                  ${mesas.map((m) => `
                    <div class="ticket">
                      <div class="ticket-head">
                        <strong>Mesa ${m.numero} · ${m.sedes?.nombre || ""}</strong>
                        <button class="btn btn-sm btn-ghost" data-qr="${m.id}">QR</button>
                      </div>
                      <div class="muted">token ${m.token}</div>
                    </div>
                  `).join("")}
                </div>
              </div>
              <div class="qr-box">
                <h2>Código QR</h2>
                ${qrData ? `<img src="${qrData}" alt="QR de mesa">` : `<p class="muted">Elige una mesa para generar el QR que se imprime y se pega en la mesa.</p>`}
                ${msg && msg.startsWith("http") ? `<p class="muted">${msg}</p>` : ""}
              </div>
            </div>
          ` : ""}

          ${tab === "users" ? `
            <div class="split">
              <div>
                <h2>Crear mesero o cocina</h2>
                <form id="user-form">
                  <div class="field"><label>Nombre</label><input name="nombre" required></div>
                  <div class="field"><label>Correo</label><input name="email" type="email" required></div>
                  <div class="field"><label>Contraseña</label><input name="password" type="password" minlength="6" required></div>
                  <div class="field"><label>Rol</label>
                    <select name="role">
                      <option value="mesero">Mesero</option>
                      <option value="cocina">Cocina</option>
                      <option value="admin">Administrador</option>
                    </select>
                  </div>
                  <div class="field"><label>Sede (opcional)</label>
                    <select name="sede_id">
                      <option value="">Todas</option>
                      ${sedes.map((s) => `<option value="${s.id}">${s.nombre}</option>`).join("")}
                    </select>
                  </div>
                  <button class="btn btn-primary">Crear usuario</button>
                </form>
              </div>
              <div>
                <h2>Personal</h2>
                <table class="data">
                  <thead><tr><th>Nombre</th><th>Rol</th></tr></thead>
                  <tbody>
                    ${profiles.map((p) => `<tr><td>${p.nombre || "—"}</td><td>${p.role}</td></tr>`).join("")}
                  </tbody>
                </table>
              </div>
            </div>
          ` : ""}
        </div>
      </section>
    `;

    const logout = app.querySelector("#logout-link");
    if (logout) logout.onclick = async (e) => { e.preventDefault(); await supabase.auth.signOut(); location.href = "/"; };
    app.querySelectorAll("[data-tab]").forEach((b) => {
      b.onclick = () => { tab = b.dataset.tab; paint(); };
    });
    app.querySelectorAll("[data-day]").forEach((b) => {
      b.onclick = () => { selectedDay = new Date(b.dataset.day + "T12:00:00"); paint(); };
    });
    app.querySelectorAll("[data-qr]").forEach((b) => {
      b.onclick = () => makeQr(mesas.find((m) => m.id === b.dataset.qr));
    });
    const mf = app.querySelector("#mesa-form");
    if (mf) mf.onsubmit = createMesa;
    const uf = app.querySelector("#user-form");
    if (uf) uf.onsubmit = createStaff;
  }

  await load();
  paint();
  const ch = supabase
    .channel("admin-pedidos")
    .on("postgres_changes", { event: "*", schema: "public", table: "pedidos" }, async () => {
      await load();
      paint();
    })
    .subscribe();
  return () => { supabase.removeChannel(ch); };
}
