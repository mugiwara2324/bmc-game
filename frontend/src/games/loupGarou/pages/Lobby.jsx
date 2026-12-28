import { useState } from "react";
import { socket } from "../../../shared/socket";
import ConfigEditor from "../ConfigEditor";
import { ROLE_INFO, validConfig, totalCards } from "../roles";

export default function Lobby({ room, myId, onLeave }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  if (!room) return <div className="screen"><p>Chargement...</p></div>;
  const host = room.host === myId;
  const connected = room.players.filter((player) => player.connected).length;
  const ready = connected === room.totalCards && room.players.length === room.totalCards;
  const save = () => {
    socket.emit("loup_garou_config", draft, (res) => {
      if (res?.error) return setError(res.error);
      setEditing(false);
      setError("");
    });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch { setError("Copie indisponible. Le code est affiché ci-dessus."); }
  };
  return <div className="screen lobby-screen lg-screen">
    <div className="screen-actions screen-actions-left">
      <button className="btn btn-ghost btn-inline" onClick={onLeave}>Quitter la partie</button>
    </div>
    <header className="lobby-header">
      <h2>Salon Loup-Garou</h2>
      <button type="button" className="code-block" onClick={copy}>
        <span className="code-label">Code de la partie</span><span className="code-value">{room.code}</span>
        <span className="code-copy">{copied ? "Code copié" : "Copier le code"}</span>
      </button>
    </header>
    <section className="players-list">
      <h3>Joueurs ({connected}/{room.totalCards})</h3>
      {room.players.map((player) => <div key={player.id} className="player-row">
        <span className="player-avatar">{player.name[0]?.toUpperCase()}</span>
        <span className="player-name">{player.name}</span>
        {player.id === room.host && <span className="badge">Hôte</span>}
        {player.id === myId && <span className="badge badge-me">Moi</span>}
        {!player.connected && <span className="badge">Reconnexion...</span>}
      </div>)}
    </section>
    {editing && draft ? <section className="form-card lg-form">
      <ConfigEditor config={draft} onChange={setDraft} minTotal={room.players.length} />
      <div className="form-actions">
        <button className="btn btn-ghost" onClick={() => { setEditing(false); setError(""); }}>Annuler</button>
        <button className="btn btn-primary" disabled={!validConfig(draft) || totalCards(draft) < room.players.length} onClick={save}>Enregistrer</button>
      </div>
    </section> : <section className="lobby-info lg-composition">
      <h3>Composition</h3>
      <p>{room.config.wolves} loup(s) · {room.config.villagers} villageois classique(s)</p>
      <p>{room.config.roles.map((role) => ROLE_INFO[role].name).join(" · ") || "Aucun rôle spécial"}</p>
      {room.config.captain && <p>Élection du capitaine activée</p>}
      {host && <button className="btn btn-secondary btn-inline" onClick={() => { setDraft(room.config); setEditing(true); }}>Modifier les cartes</button>}
    </section>}
    {error && <p className="error" role="alert">{error}</p>}
    {host ? <button className="btn btn-primary btn-large" disabled={!ready || editing} onClick={() => socket.emit("start_game")}>
      Lancer la partie
    </button> : <p className="waiting-text">En attente du lancement par l’hôte.</p>}
    {!ready && <p className="muted">Une carte est nécessaire pour chaque joueur connecté.</p>}
  </div>;
}
