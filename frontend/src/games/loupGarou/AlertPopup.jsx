import { useEffect, useRef, useState } from "react";
import { socket } from "../../shared/socket";
import { ROLE_INFO, roleName } from "./roles";
import { DeathList } from "./GameNotices";

export default function AlertPopup({ event }) {
  const button = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const previous = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    button.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  const acknowledge = () => {
    if (busy) return;
    setBusy(true);
    setError("");
    socket.timeout(5000).emit("loup_garou_action", { type: "acknowledgeEvent", id: event.id }, (err, res) => {
      setBusy(false);
      if (err || res?.error) setError(res?.error || "Impossible de fermer cette fenêtre. Réessaie.");
    });
  };
  const vision = event.type === "vision";
  const deaths = event.type === "announcement" && Boolean(event.entries?.length);
  const info = ROLE_INFO[event.role];
  return <div className="lg-alert-layer">
    <section className={`lg-alert-card ${deaths ? "lg-alert-deaths" : ""}` } role="dialog" aria-modal="true" aria-labelledby="lg-private-title"
      onKeyDown={(key) => {
        if (key.key === "Tab") key.preventDefault();
        if (key.key === "Escape") acknowledge();
      }}>
      <p className="lg-vision-kicker">{deaths ? "Annonce du village" : "Information privée"}</p>
      <h2 id="lg-private-title">{deaths ? event.title : vision ? "La carte se révèle" : "Ta carte de rôle"}</h2>
      {deaths ? <>
        {event.text && <p>{event.text}</p>}
        <DeathList entries={event.entries} />
      </> : <>
      <div className="lg-revealed-card">
        <span className="lg-revealed-symbol" aria-hidden="true">{info?.symbol || "◉"}</span>
        <strong>{roleName(event.role)}</strong>
        {vision && <span>{event.name}</span>}
      </div>
      <p>{info?.description}</p>
      {event.partners?.length > 0 && <p className="lg-private-detail">Ta meute · {event.partners.join(", ")}</p>}
      <p className="muted">Cette fenêtre est visible uniquement sur ton écran.</p>
      </>}
      {error && <p className="error" role="alert">{error}</p>}
      <button ref={button} className="btn btn-primary" disabled={busy} onClick={acknowledge}>
        {vision ? "Masquer la vision" : "Continuer"}
      </button>
    </section>
  </div>;
}
