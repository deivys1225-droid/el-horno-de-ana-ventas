import "./styles.css";
import { supabase, supabaseConfigured } from "./lib/supabase.js";
import { renderMenu } from "./views/menu.js";
import { renderLogin } from "./views/login.js";
import { renderMesero } from "./views/mesero.js";
import { renderCocina } from "./views/cocina.js";
import { renderAdmin } from "./views/admin.js";

const app = document.getElementById("app");
let cleanup = null;

function path() {
  return location.pathname.replace(/\/$/, "") || "/";
}

async function requireProfile(roles) {
  if (!supabaseConfigured) {
    location.href = "/login";
    return null;
  }
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    location.href = "/login";
    return null;
  }
  const { data: profile } = await supabase.rpc("my_profile");
  if (!profile || (roles && !roles.includes(profile.role))) {
    location.href = "/login";
    return null;
  }
  return profile;
}

async function route() {
  if (cleanup) {
    cleanup();
    cleanup = null;
  }
  const p = path();
  if (p === "/login") {
    await renderLogin(app);
    return;
  }
  if (p === "/mesero") {
    const profile = await requireProfile(["mesero", "admin"]);
    if (profile) cleanup = await renderMesero(app, profile);
    return;
  }
  if (p === "/cocina") {
    const profile = await requireProfile(["cocina", "admin"]);
    if (profile) cleanup = await renderCocina(app, profile);
    return;
  }
  if (p === "/admin") {
    const profile = await requireProfile(["admin"]);
    if (profile) cleanup = await renderAdmin(app, profile);
    return;
  }
  await renderMenu(app);
}

document.body.addEventListener("click", (e) => {
  const a = e.target.closest("a");
  if (!a) return;
  const href = a.getAttribute("href");
  if (!href || href.startsWith("http") || href.startsWith("#") || a.target === "_blank") return;
  if (e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  history.pushState({}, "", href);
  route();
});

window.addEventListener("popstate", route);
route();
