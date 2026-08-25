export function nav(opts) {
  const { mesa, staffHref = "/login", staffLabel = "Soy personal", extra = "" } = opts;
  return `
    <nav class="top">
      <div class="wrap">
        <a class="brand" href="/"><span class="brand-mark">H</span>El Horno de Ana</a>
        <div class="nav-right">
          ${mesa ? `<span class="mesa-pill">Mesa ${mesa.mesa} · ${mesa.sede}</span>` : ""}
          ${extra}
          <a class="nav-cta" href="${staffHref}">${staffLabel}</a>
        </div>
      </div>
    </nav>
  `;
}

export function staffNav(profile, current) {
  const links = [];
  if (profile.role === "mesero" || profile.role === "admin") links.push(["/mesero", "Mesero"]);
  if (profile.role === "cocina" || profile.role === "admin") links.push(["/cocina", "Cocina"]);
  if (profile.role === "admin") links.push(["/admin", "Administrador"]);
  const extra = links.map(([href, label]) =>
    `<a class="btn btn-ghost btn-sm ${current === href ? "active" : ""}" href="${href}">${label}</a>`
  ).join("");
  return nav({
    staffHref: "#",
    staffLabel: "Salir",
    extra: `${extra}<span class="mesa-pill hide-sm">${profile.nombre || profile.role}</span>`,
  }).replace('href="#"', 'href="/" id="logout-link"');
}
