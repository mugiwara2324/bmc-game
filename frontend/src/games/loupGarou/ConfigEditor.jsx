import { ROLE_INFO, SPECIAL_ROLES, totalCards, validConfig } from "./roles";

function Counter({ label, description, value, min, max, onChange }) {
  return (
    <div className="lg-counter">
      <div><strong>{label}</strong><p>{description}</p></div>
      <div className="lg-stepper">
        <button type="button" aria-label={`Retirer un : ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
        <output aria-label={label}>{value}</output>
        <button type="button" aria-label={`Ajouter un : ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
      </div>
    </div>
  );
}

export default function ConfigEditor({ config, onChange, minTotal = 4 }) {
  const total = totalCards(config);
  const update = (patch) => onChange({ ...config, ...patch });
  const toggle = (role) => update({ roles: config.roles.includes(role) ?
    config.roles.filter((item) => item !== role) : [...config.roles, role] });
  return (
    <section className="lg-config">
      <div className="lg-section-heading"><h3>Composition des cartes</h3><span className="badge">{total} cartes</span></div>
      <Counter label="Loups-garous" description="Camp des loups" value={config.wolves} min={1}
        max={config.wolves + Math.max(0, 18 - total)} onChange={(wolves) => update({ wolves })} />
      <Counter label="Villageois classiques" description="Sans pouvoir particulier" value={config.villagers} min={0}
        max={config.villagers + Math.max(0, 18 - total)} onChange={(villagers) => update({ villagers })} />
      <h3>Cartes à rôles</h3>
      <div className="lg-role-grid">
        {SPECIAL_ROLES.map((role) => {
          const selected = config.roles.includes(role);
          return (
            <label key={role} className={`lg-role-option ${selected ? "selected" : ""}`}>
              <span className="lg-symbol" aria-hidden="true">{ROLE_INFO[role].symbol}</span>
              <span><strong>{ROLE_INFO[role].name}</strong><small>{ROLE_INFO[role].description}</small>
                {role === "voleur" && <small>Deux cartes Villageois supplémentaires sont mélangées avant de former la réserve.</small>}
              </span>
              <input type="checkbox" checked={selected} disabled={!selected && total >= 18}
                onChange={() => toggle(role)} />
            </label>
          );
        })}
      </div>
      <label className="lg-captain-option">
        <input type="checkbox" checked={config.captain} onChange={(event) => update({ captain: event.target.checked })} />
        <span><strong>Élection d’un capitaine</strong><small>Sa voix compte double lors des votes du village.</small></span>
      </label>
      {(!validConfig(config) || total < minTotal) && <p className="error">Prévois au moins {Math.max(4, minTotal)} cartes et un joueur dans le village.</p>}
      {config.wolves >= total - config.wolves && validConfig(config) &&
        <p className="muted">Les loups sont aussi nombreux que le reste du village ou plus. La partie risque d’être déséquilibrée.</p>}
      <p className="muted">Il faut exactement une carte par joueur connecté pour lancer la partie.</p>
    </section>
  );
}
