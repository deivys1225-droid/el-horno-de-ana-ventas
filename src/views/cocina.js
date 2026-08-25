import { supabase } from "../lib/supabase.js";
import { staffNav } from "./nav.js";
import { money, when, estadoLabel } from "../lib/format.js";

export async function renderCocina(app, profile) {
  let pedidos = [];

  async function load() {
    const { data } = await supabase
      .from("pedidos")
      .select("*, mesas(numero), sedes(nombre), pedido_items(*)")
      .in("estado", ["nuevo", "confirmado", "en_cocina"])
      .order("created_at", { ascending: true });
    pedidos = data || [];
  }

  async function setEstado(id, estado) {
    await supabase.from("pedidos").update({ estado }).eq("id", id);
    await load();
    paint();
  }

  function paint() {
    app.innerHTML = `
      ${staffNav(profile, "/cocina")}
      <section class="page">
        <div class="wrap">
          <div class="eyebrow">Cocina</div>
          <h1>Cola del horno</h1>
          <p class="lede">Pedidos nuevos y en preparación. Márcalos cuando salgan.</p>
          <div style="margin-top:24px">
            ${pedidos.map((p) => `
              <article class="ticket">
                <div class="ticket-head">
                  <div>
                    <strong>Mesa ${p.mesas?.numero ?? "—"} · ${p.sedes?.nombre || ""}</strong>
                    <div class="muted">${when(p.created_at)}</div>
                  </div>
                  <span class="status ${p.estado}">${estadoLabel(p.estado)}</span>
                </div>
                ${(p.pedido_items || []).map((it) => `
                  <div>${it.cantidad} × ${it.nombre}${it.notas ? " — " + it.notas : ""}</div>
                `).join("")}
                ${p.notas ? `<p class="muted">Notas: ${p.notas}</p>` : ""}
                <div class="muted" style="margin:8px 0">${money(p.total)}</div>
                <div style="display:flex;gap:8px;flex-wrap:wrap">
                  <button class="btn btn-sm btn-primary" data-st="${p.id}" data-e="en_cocina">En cocina</button>
                  <button class="btn btn-sm btn-ink" data-st="${p.id}" data-e="listo">Listo</button>
                </div>
              </article>
            `).join("") || "<p class='muted'>No hay pedidos pendientes.</p>"}
          </div>
        </div>
      </section>
    `;
    const logout = app.querySelector("#logout-link");
    if (logout) logout.onclick = async (e) => { e.preventDefault(); await supabase.auth.signOut(); location.href = "/"; };
    app.querySelectorAll("[data-st]").forEach((b) => {
      b.onclick = () => setEstado(b.dataset.st, b.dataset.e);
    });
  }

  await load();
  paint();
  const ch = supabase
    .channel("cocina-pedidos")
    .on("postgres_changes", { event: "*", schema: "public", table: "pedidos" }, async () => {
      await load();
      paint();
    })
    .subscribe();
  return () => { supabase.removeChannel(ch); };
}
