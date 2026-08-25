import { supabase, supabaseConfigured } from "../lib/supabase.js";
import { money, CATS } from "../lib/format.js";
import { mesaFromUrl } from "../lib/mesa.js";
import { nav } from "./nav.js";

export async function renderMenu(app) {
  const mesaCtx = mesaFromUrl();
  let mesaRow = null;
  let sedeNombre = mesaCtx?.sede || "";
  let products = [];
  let error = "";

  if (!supabaseConfigured) {
    error = "Falta configurar Supabase (VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY).";
  } else {
    const { data } = await supabase.from("productos").select("*").eq("activo", true).order("orden");
    products = data || [];
    if (mesaCtx?.token) {
      const { data: mesas } = await supabase
        .from("mesas")
        .select("id, numero, token, sedes(slug, nombre)")
        .eq("token", mesaCtx.token)
        .eq("activa", true)
        .maybeSingle();
      mesaRow = mesas;
      sedeNombre = mesas?.sedes?.nombre || mesaCtx.sede;
    }
  }

  const cart = [];
  let cat = "all";
  let notes = "";
  let msg = "";

  function filtered() {
    return cat === "all" ? products : products.filter((p) => p.categoria === cat);
  }

  function add(p) {
    const found = cart.find((c) => c.id === p.id);
    if (found) found.cantidad += 1;
    else cart.push({ id: p.id, nombre: p.nombre, precio: p.precio, cantidad: 1 });
    paint();
  }

  function changeQty(id, d) {
    const found = cart.find((c) => c.id === id);
    if (!found) return;
    found.cantidad += d;
    if (found.cantidad <= 0) {
      const i = cart.findIndex((c) => c.id === id);
      cart.splice(i, 1);
    }
    paint();
  }

  const total = () => cart.reduce((s, c) => s + c.precio * c.cantidad, 0);

  async function send() {
    msg = "";
    if (!mesaRow) {
      msg = "Escanea el QR de tu mesa para enviar el pedido.";
      paint();
      return;
    }
    if (!cart.length) {
      msg = "Agrega productos al pedido.";
      paint();
      return;
    }
    const items = cart.map((c) => ({
      producto_id: c.id,
      cantidad: c.cantidad,
      nombre: c.nombre,
      precio: c.precio,
    }));
    const { error: err } = await supabase.rpc("crear_pedido", {
      p_token: mesaRow.token,
      p_items: items,
      p_notas: notes,
    });
    if (err) {
      msg = err.message;
    } else {
      cart.splice(0, cart.length);
      notes = "";
      msg = "Pedido enviado a cocina. Gracias.";
    }
    paint();
  }

  function paint() {
    app.innerHTML = `
      ${nav({ mesa: mesaRow ? { mesa: mesaRow.numero, sede: sedeNombre } : mesaCtx })}
      <section class="page">
        <div class="wrap">
          <div class="eyebrow">Carta</div>
          <h1>El menú del horno</h1>
          <p class="lede">Desayunos, almuerzos, panadería y pastelería. Pide desde tu mesa y llega a cocina al instante.</p>
          ${error ? `<div class="banner-warn">${error}</div>` : ""}
          ${!mesaRow ? `<div class="banner-warn">Para pedir, escanea el código QR de tu mesa. Puedes ver el menú mientras tanto.</div>` : ""}
          <div class="menu-tabs">
            ${CATS.map((c) => `
              <button class="menu-tab ${cat === c.id ? "active" : ""}" data-cat="${c.id}">
                <img src="${c.img}" alt=""> ${c.label}
              </button>
            `).join("")}
          </div>
          <div class="menu-layout">
            <div class="prod-grid">
              ${filtered().map((p) => `
                <article class="product-card">
                  <div class="photo">
                    <img src="${p.imagen}" alt="${p.nombre}">
                    <span class="badge">${p.categoria}</span>
                  </div>
                  <div class="body">
                    <h3>${p.nombre}</h3>
                    <p>${p.descripcion}</p>
                    <div class="meta">
                      <span class="price">${money(p.precio)}</span>
                      <button class="btn btn-primary btn-sm" data-add="${p.id}">Agregar</button>
                    </div>
                  </div>
                </article>
              `).join("") || "<p class='muted'>No hay productos.</p>"}
            </div>
            <aside class="cart">
              <h2>Tu pedido</h2>
              ${cart.length ? cart.map((c) => `
                <div class="cart-item">
                  <div>
                    <strong>${c.nombre}</strong>
                    <div class="muted">${money(c.precio)}</div>
                  </div>
                  <div class="qty">
                    <button class="qty-btn" data-q="${c.id}" data-d="-1">−</button>
                    ${c.cantidad}
                    <button class="qty-btn" data-q="${c.id}" data-d="1">+</button>
                  </div>
                </div>
              `).join("") : "<p class='muted'>Aún no hay ítems.</p>"}
              <div class="cart-total"><span>Total</span><span>${money(total())}</span></div>
              <div class="field">
                <label>Notas para cocina</label>
                <textarea id="notes" rows="2" placeholder="Sin cebolla, para llevar…">${notes}</textarea>
              </div>
              <button class="btn btn-primary" id="send" ${mesaRow ? "" : "disabled"} style="width:100%">Enviar a cocina</button>
              ${msg ? `<p class="${msg.includes("Gracias") ? "ok" : "err"}">${msg}</p>` : ""}
            </aside>
          </div>
        </div>
      </section>
    `;

    app.querySelectorAll(".menu-tab").forEach((b) => {
      b.onclick = () => { cat = b.dataset.cat; paint(); };
    });
    app.querySelectorAll("[data-add]").forEach((b) => {
      b.onclick = () => add(products.find((p) => p.id === b.dataset.add));
    });
    app.querySelectorAll("[data-q]").forEach((b) => {
      b.onclick = () => changeQty(b.dataset.q, Number(b.dataset.d));
    });
    const ta = app.querySelector("#notes");
    if (ta) ta.oninput = () => { notes = ta.value; };
    const sendBtn = app.querySelector("#send");
    if (sendBtn) sendBtn.onclick = send;
  }

  paint();
}
