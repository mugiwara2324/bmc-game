import { useState } from "react";
import { socket } from "../../shared/socket";
import { roleName } from "./roles";

const CAUSES = {
  loups: "Attaque des loups-garous",
  sorciere: "Potion de la Sorcière",
  chasseur: "Choix du Chasseur",
  amour: "Lien amoureux",
  vote: "Vote du village",
};

function isCritical(event) {
  return ["role", "vision"].includes(event.type) ||
    (event.type === "announcement" && Boolean(event.entries?.length));
}

export function criticalEvent(personal) {
  return personal?.revelations?.find(isCritical) || null;
}

export function DeathList({ entries }) {
  return <div className="lg-death-list">
    {entries.map((entry, index) => <div key={index} className="lg-death-row">
      <strong>Décès · {entry.name}</strong>
      <span>Rôle · {roleName(entry.role)}</span>
      <span>Cause · {CAUSES[entry.cause] || "Élimination"}</span>
    </div>)}
  </div>;
}

function Notice({ event }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dismiss = () => {
    setBusy(true);
    setError("");
    socket.timeout(5000).emit("loup_garou_action", { type: "acknowledgeEvent", id: event.id }, (err, res) => {
      setBusy(false);
      if (err || res?.error) setError(res?.error || "Impossible de fermer l’annonce.");
    });
  };
  const title = event.title || ({ potions: "Choix des potions", pack: "Choix de la meute" }[event.type]) || "Action enregistrée";
  return <article className="lg-notice" aria-label={title}>
    <div className="lg-notice-heading">
      <div>
        <p className="lg-notice-kicker">{event.type === "announcement" ? "Annonce du village" : "Information privée"}</p>
        <h2>{title}</h2>
      </div>
      <button type="button" className="btn btn-ghost btn-inline" disabled={busy} onClick={dismiss}>Fermer</button>
    </div>
    {event.text && <p>{event.text}</p>}
    {event.type === "potions" && <div className="lg-result-tiles">
      <p><strong>Guérison</strong>{event.healed || (event.healAvailable ? "Potion conservée" : "Indisponible")}</p>
      <p><strong>Élimination</strong>{event.poisoned || (event.poisonAvailable ? "Potion conservée" : "Déjà utilisée")}</p>
    </div>}
    {event.type === "pack" && <p>{event.target ? "La meute a désigné " + event.target + "." : "La meute n’a désigné personne."}</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </article>;
}

export default function GameNotices({ personal }) {
  const events = (personal?.revelations || []).filter((event) => !isCritical(event));
  if (!events.length) return null;
  return <section className="lg-notices" aria-label="Annonces et résultats">
    {events.map((event) => <Notice key={event.id} event={event} />)}
  </section>;
}
