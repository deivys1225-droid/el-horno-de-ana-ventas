import { supabase } from "../lib/supabase.js";
import { staffNav } from "./nav.js";
import { money, when, estadoLabel } from "../lib/format.js";

export async function renderMesero(app, profile) {
  let mesas = [];
  let pedidos = [];
  let selected = null;
  let err = "";

  async function load() {
    const { data: m } = await supabase.from("mesas").select("*, sedes(nombre, slug)").eq("activa", true).order("numero");
    mesas = m || [];
    const { data: p } = await supabase
      .from("pedidos")
      .select("*, mesas(numero), sedes(nombre), pedido_items(*)")
      .in("estado", ["nuevo", "confirmado", "en_cocina", "listo"])
      .order("created_at", { ascending: false });
    pedidos = p || [];
  }

  function pedidosDe(mesaId) {
    return pedidos.filter((p) => p.mesa_id === mesaId);
  }

  async function setEstado(id, estado) {
    await supabase.from("pedidos").update({ estado }).eq("id", id);
    await load();
    paint();
  }

  async function changeItemQty(item, d) {
    const qty = item.cantidad + d;
    if (qty <= 0) await supabase.from("pedido_items").delete().eq("id", item.id);
    else await supabase.from("pedido_items").update({ cantidad: qty }).eq("id", item.id);
    const pedido = pedidos.find((p) => p.id === item.pedido_id) || selectedPedido();
    if (pedido) {
      const { data: items } = await supabase.from("pedido_items").select("*").eq("pedido_id", pedido.id);
      const total = (items || []).reduce((s, i) => s + i.precio * i.cantidad, 0);
      await supabase.from("pedidos").update({ total }).eq("id", pedido.id);
    }
    await load();
    paint();
  }

  function selectedPedido() {
    if (!selected) return null;
    return pedidosDe(selected)[0] || null;
  }

  function paint() {
    const sel = mesas.find((m) => m.id === selected);
    const list = selected ? pedidosDe(selected) : [];
    app.innerHTML = `
      ${staffNav(profile, "/mesero")}
      <section class="page">
        <div class="wrap">
          <div class="eyebrow">Mesero</div>
          <h1>Mesas en vivo</h1>
          <p class="lede">Los pedidos que hacen los clientes aparecen aquí. Toca una mesa para ver y editar.</p>
          ${err ? `<p class="err">${err}</p>` : ""}
          <div class="staff-grid" style="margin-top:24px">
            ${mesas.map((m) => {
              const ps = pedidosDe(m.id);
              const fresh = ps.some((p) => p.estado === "nuevo");
              return `
                <button class="mesa-card ${selected === m.id ? "on" : ""} ${fresh ? "warn" : ""}" data-mesa="${m.id}">
                  <div class="muted" style="color:var(--crust)">Mesa</div>
                  <h3>${m.numero}</h3>
                  <div class="sub">${m.sedes?.nombre || ""} · ${ps.length ? ps.length + " pedido(s)" : "libre"}</div>
                  ${fresh ? `<div class="sub"><span class="dot"></span>Nuevo pedido</div>` : ""}
                </button>
              `;
            }).join("") || "<p class='muted'>Aún no hay mesas. El administrador debe crearlas.</p>"}
          </div>
          <div style="margin-top:28px">
            <h2>${sel ? "Mesa " + sel.numero : "Elige una mesa"}</h2>
            ${list.map((p) => `
              <article class="ticket">
                <div class="ticket-head">
                  <strong>${when(p.created_at)}</strong>
                  <span class="status ${p.estado}">${estadoLabel(p.estado)}</span>
                </div>
                ${(p.pedido_items || []).map((it) => `
                  <div class="cart-item">
                    <div>${it.nombre} · ${money(it.precio)}</div>
                    <div class="qty">
                      <button class="qty-btn" data-item="${it.id}" data-d="-1">−</button>
                      ${it.cantidad}
                      <button class="qty-btn" data-item="${it.id}" data-d="1">+</button>
                    </div>
                  </div>
                `).join("")}
                <div class="cart-total"><span>Total</span><span>${money(p.total)}</span></div>
                <div style="display:flex;gap:8px;flex-wrap:wrap">
                  <button class="btn btn-sm btn-primary" data-st="${p.id}" data-e="confirmado">Confirmar</button>
                  <button class="btn btn-sm btn-ghost" data-st="${p.id}" data-e="entregado">Entregado</button>
                  <button class="btn btn-sm btn-danger" data-st="${p.id}" data-e="cancelado">Cancelar</button>
                </div>
              </article>
            `).join("") || (sel ? "<p class='muted'>Sin pedidos activos en esta mesa.</p>" : "")}
          </div>
        </div>
      </section>
    `;
    const logout = app.querySelector("#logout-link");
    if (logout) logout.onclick = async (e) => { e.preventDefault(); await supabase.auth.signOut(); location.href = "/"; };
    app.querySelectorAll("[data-mesa]").forEach((b) => {
      b.onclick = () => { selected = b.dataset.mesa; paint(); };
    });
    app.querySelectorAll("[data-st]").forEach((b) => {
      b.onclick = () => setEstado(b.dataset.st, b.dataset.e);
    });
    app.querySelectorAll("[data-item]").forEach((b) => {
      b.onclick = () => {
        const item = list.flatMap((p) => p.pedido_items || []).find((i) => i.id === b.dataset.item);
        if (item) changeItemQty(item, Number(b.dataset.d));
      };
    });
  }

  await load();
  paint();

  const ch = supabase
    .channel("mesero-pedidos")
    .on("postgres_changes", { event: "*", schema: "public", table: "pedidos" }, async () => {
      await load();
      paint();
    })
    .subscribe();

  return () => { supabase.removeChannel(ch); };
}
