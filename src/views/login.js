import { supabase, supabaseConfigured } from "../lib/supabase.js";
import { nav } from "./nav.js";

export async function renderLogin(app) {
  let mode = "login";
  let err = "";
  let setup = false;

  if (supabaseConfigured) {
    const { data } = await supabase.rpc("needs_setup");
    setup = Boolean(data);
    if (setup) mode = "setup";
  }

  function paint() {
    app.innerHTML = `
      ${nav({ staffHref: "/", staffLabel: "Ver menú" })}
      <div class="wrap">
        <div class="login-box">
          <div class="eyebrow">${mode === "setup" ? "Primer acceso" : "Personal"}</div>
          <h1>${mode === "setup" ? "Crear administrador" : "Iniciar sesión"}</h1>
          <p class="muted" style="margin:8px 0 18px">
            ${mode === "setup"
              ? "Esta es la primera cuenta: el dueño del horno. Luego podrás crear meseros y cocina."
              : "Mesero, cocina o administrador."}
          </p>
          ${!supabaseConfigured ? `<div class="banner-warn">Supabase no está configurado todavía.</div>` : ""}
          <form id="f">
            ${mode === "setup" ? `<div class="field"><label>Nombre</label><input name="nombre" required placeholder="Ana"></div>` : ""}
            <div class="field"><label>Correo</label><input name="email" type="email" required></div>
            <div class="field"><label>Contraseña</label><input name="password" type="password" required minlength="6"></div>
            <button class="btn btn-primary" style="width:100%" ${supabaseConfigured ? "" : "disabled"}>
              ${mode === "setup" ? "Crear perfil de administrador" : "Entrar"}
            </button>
          </form>
          ${err ? `<p class="err">${err}</p>` : ""}
        </div>
      </div>
    `;
    app.querySelector("#f").onsubmit = submit;
  }

  async function submit(e) {
    e.preventDefault();
    err = "";
    const fd = new FormData(e.target);
    const email = String(fd.get("email") || "");
    const password = String(fd.get("password") || "");
    const nombre = String(fd.get("nombre") || "");
    try {
      if (mode === "setup") {
        const { error: sErr } = await supabase.auth.signUp({ email, password });
        if (sErr) throw sErr;
        await supabase.auth.signInWithPassword({ email, password });
        const { error: cErr } = await supabase.rpc("complete_setup", { p_nombre: nombre });
        if (cErr) throw cErr;
        location.href = "/admin";
        return;
      }
      const { error: lErr } = await supabase.auth.signInWithPassword({ email, password });
      if (lErr) throw lErr;
      const { data: profile, error: pErr } = await supabase.rpc("my_profile");
      if (pErr || !profile) throw pErr || new Error("Sin perfil. Pide al administrador que te cree la cuenta.");
      if (profile.role === "admin") location.href = "/admin";
      else if (profile.role === "cocina") location.href = "/cocina";
      else location.href = "/mesero";
    } catch (ex) {
      err = ex.message || String(ex);
      paint();
    }
  }

  paint();
}
