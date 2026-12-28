import { useEffect, useRef, useState } from "react";
import { socket } from "../../../shared/socket";
import { ROLE_INFO, roleName } from "../roles";
import NarrationPanel from "../NarrationPanel";
import GameNotices, { criticalEvent } from "../GameNotices";
import AlertPopup from "../AlertPopup";

function SecretCard({ personal }) {
  const [visible, setVisible] = useState(false);
  if (!personal) return null;
  const info = ROLE_INFO[personal.role];
  return <section className="lg-secret">
    <div className="lg-section-heading">
      <h2>Ta carte secrète</h2>
      <button className="btn btn-ghost btn-inline" onClick={() => setVisible(!visible)} aria-expanded={visible}>
        {visible ? "Masquer" : "Afficher"}
      </button>
    </div>
    {visible ? <div className="lg-secret-content">
      <span className="lg-secret-symbol" aria-hidden="true">{info?.symbol}</span>
      <div><h3>{roleName(personal.role)}</h3><p>{info?.description}</p></div>
    </div> : <p className="muted">Vérifie que personne ne regarde ton écran.</p>}
    {visible && personal.wolves?.length > 0 && <p>Meute en vie · {personal.wolves.map((wolf) => wolf.name).join(", ")}</p>}
    {visible && personal.lovers?.length > 0 && <p>Ton partenaire amoureux · {personal.lovers[0].name}</p>}
    {visible && personal.vision && <p>Dernière vision · {personal.vision.name} est {roleName(personal.vision.role)}.</p>}
  </section>;
}

function TargetCards({ targets, values, onSelect, label }) {
  return <div className="lg-target-field">
    <strong>{label}</strong>
    <div className="lg-target-grid" role="group" aria-label={label}>
      {targets.map((target) => <button key={target.id} type="button"
        className={`lg-target-card ${values.includes(target.id) ? "selected" : ""}`}
        aria-pressed={values.includes(target.id)} onClick={() => onSelect(target.id)}>
        <span className="lg-target-back" aria-hidden="true">☾</span>
        <span>{target.name}</span>
      </button>)}
    </div>
  </div>;
}

function WolfChat({ messages, send, busy }) {
  const [text, setText] = useState("");
  const list = useRef(null);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages]);
  return <section className="lg-wolf-chat">
    <div className="lg-section-heading"><h3>Chat de la meute</h3><span className="badge">Privé · nuit</span></div>
    <div className="lg-chat-messages" ref={list} role="log" aria-live="polite">
      {messages.length ? messages.map((message) => <p key={message.id}><strong>{message.name}</strong> {message.text}</p>) :
        <p className="muted">Échangez ici pour choisir votre victime.</p>}
    </div>
    <form className="lg-chat-form" onSubmit={(event) => {
      event.preventDefault();
      if (text.trim()) send({ type: "wolfChat", text: text.trim() }, () => setText(""));
    }}>
      <input className="input" aria-label="Message à la meute" placeholder="Message à la meute..."
        maxLength={300} value={text} onChange={(event) => setText(event.target.value)} />
      <button className="btn btn-primary" disabled={busy || !text.trim()}>Envoyer</button>
    </form>
  </section>;
}

function ActionPanel({ action, send, busy, wolfChat }) {
  const [target, setTarget] = useState(action?.targetId || "");
  const [pair, setPair] = useState([]);
  const [heal, setHeal] = useState(false);
  const [reserve, setReserve] = useState(null);
  if (!action) return null;
  const type = action.type;
  const select = (id) => setTarget((previous) => previous === id ? "" : id);
  const selectPair = (id) => setPair((previous) => previous.includes(id) ? previous.filter((item) => item !== id) :
    previous.length < 2 ? [...previous, id] : [previous[0], id]);
  const labels = {
    voleur: ["Choisis ta carte", "Confirmer la carte"],
    voyante: ["Choisis une carte à révéler", "Découvrir ce rôle"],
    loups: ["Choisis la victime de la meute", "Valider mon choix"],
    sorciere: ["Choisis tes potions", "Valider les potions"],
    cupidon: ["Choisis les deux amoureux", "Créer le lien"],
    hunter: ["Choisis ton dernier joueur", "Confirmer l’élimination"],
    captain: ["Choisis ton successeur", "Nommer le capitaine"],
    vote: ["Choisis ton vote", "Confirmer mon vote"],
  };
  const [title, button] = labels[type] || ["Action", "Valider"];
  const optional = ["loups", "sorciere"].includes(type);
  const ready = type === "cupidon" ? pair.length === 2 : type === "voleur" ? reserve !== null : optional || Boolean(target);
  const submit = (event) => {
    event.preventDefault();
    if (!ready || busy) return;
    if (type === "voleur") return send({ type, index: reserve === "keep" ? null : reserve });
    if (type === "cupidon") return send({ type, pair });
    if (type === "sorciere") return send({ type, heal, poisonTarget: target || null });
    return send({ type, targetId: target || null });
  };
  const forcedWolf = type === "voleur" && action.reserve.every((role) => role === "loup");
  return <section className="lg-action">
    <h2>{title}</h2>
    {type === "loups" && wolfChat && <WolfChat messages={wolfChat} send={send} busy={busy} />}
    {type === "loups" && action.choices?.length > 0 && <div className="lg-wolf-choices">
      <strong>Choix de la meute</strong>
      {action.choices.map((choice, index) => <p key={index}>{choice.name} · {choice.target || "Abstention"}</p>)}
    </div>}
    <form className="lg-action-form" onSubmit={submit}>
      {type === "voleur" ? <div className="lg-reserve-grid">
        {action.reserve.map((role, index) => <button key={index} type="button"
          className={`lg-reserve-card ${reserve === index ? "selected" : ""}`} aria-pressed={reserve === index}
          onClick={() => setReserve(index)}>
          <span aria-hidden="true">{ROLE_INFO[role]?.symbol}</span><strong>{roleName(role)}</strong>
        </button>)}
        {!forcedWolf && <button type="button" className={`lg-reserve-card ${reserve === "keep" ? "selected" : ""}`}
          aria-pressed={reserve === "keep"} onClick={() => setReserve("keep")}>Garder Voleur</button>}
      </div> : type === "cupidon" ?
        <TargetCards targets={action.targets} values={pair} onSelect={selectPair} label="Sélectionne deux cartes" /> :
        type === "sorciere" ? <>
          {action.heal && <label className="lg-potion-choice">
            <input type="checkbox" checked={heal} onChange={(event) => setHeal(event.target.checked)} />
            <span><strong>Guérison</strong> Sauver {action.heal}</span>
          </label>}
          {!action.heal && <p className="muted">Aucune guérison disponible cette nuit.</p>}
          {action.poison && <TargetCards targets={action.targets} values={target ? [target] : []}
            onSelect={select} label="Potion d’élimination facultative" />}
          {!action.poison && <p className="muted">La potion d’élimination a déjà été utilisée.</p>}
        </> : <TargetCards targets={action.targets} values={target ? [target] : []} onSelect={select}
          label={type === "loups" ? "Victime facultative" : "Sélectionne une carte"} />}
      <button className="btn btn-primary" type="submit" disabled={busy || !ready}>
        {type === "loups" && action.submitted ? "Mettre à jour mon choix" : button}
      </button>
    </form>
  </section>;
}

function Rules({ room }) {
  return <details className="lg-rules">
    <summary>Règles de la partie</summary>
    <p>La nuit, les rôles agissent à tour de rôle. Le jour, le village débat puis vote pour éliminer un suspect.</p>
    <p>Le village gagne quand tous les loups sont éliminés. Après les effets de fin de tour, les loups gagnent s’ils sont au moins aussi nombreux que les villageois. Un couple mixte gagne s’il reste seul en vie.</p>
    <p>En cas d’égalité au vote, un second tour départage les candidats. Une nouvelle égalité laisse tout le monde en jeu.</p>
    <ul>{["loup", "villageois", ...room.config.roles].map((role) =>
      <li key={role}><strong>{ROLE_INFO[role].name}</strong> · {ROLE_INFO[role].description}</li>)}</ul>
    {room.config.captain && <p>Le capitaine est élu par le village. Sa voix compte double et il choisit son successeur s’il est éliminé.</p>}
  </details>;
}

export default function Game({ room, myId, onLeave }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!room) return <div className="screen"><p>Chargement...</p></div>;
  const personal = room.private;
  const canAct = Boolean(personal?.action && !personal.action.submitted);
  const send = (action, onSuccess) => {
    setError("");
    setBusy(true);
    socket.timeout(5000).emit("loup_garou_action", action, (err, res) => {
      setBusy(false);
      if (err || res?.error) setError(res?.error || "Le serveur ne répond pas. Réessaie.");
      else onSuccess?.();
    });
  };
  const critical = criticalEvent(personal);
  return <div className="screen lg-screen lg-game">
    <div className="screen-actions screen-actions-left">
      <button className="btn btn-ghost btn-inline" onClick={onLeave}>Quitter la partie</button>
    </div>
    <NarrationPanel room={room} canAct={canAct} />
    <GameNotices personal={personal} />
    {["vote", "election"].includes(room.phase) && !room.eliminations.length &&
      <p className="lg-narration-events">Aucun décès cette nuit.</p>}
    {personal?.action && <ActionPanel key={room.night + ":" + personal.action.type + ":" + room.voteRound}
      action={personal.action} send={send} busy={busy} wolfChat={personal.wolfChat} />}
    {personal?.wolfChat && personal.action?.type !== "loups" &&
      <WolfChat messages={personal.wolfChat} send={send} busy={busy} />}
    {room.voteProgress && <p className="muted">{room.voteProgress.cast}/{room.voteProgress.total} votes enregistrés</p>}
    {!personal?.action && <p className="lg-waiting">
      {personal?.alive && ["vote", "election"].includes(room.phase) ? "Vote enregistré. En attente des autres joueurs." :
        personal?.alive ? "En attente de la suite de cette étape." : "Tu observes la suite de la partie."}
    </p>}
    {error && <p className="error" role="alert">{error}</p>}
    <section className="players-list">
      <h3>Joueurs</h3>
      {room.players.map((player) => <div key={player.id} className={`player-row ${player.alive ? "" : "lg-out"}`}>
        <span className="player-avatar">{player.name[0]?.toUpperCase()}</span>
        <span className="player-name">{player.name}</span>
        {player.id === myId && <span className="badge badge-me">Moi</span>}
        {player.id === room.captainId && <span className="badge">Capitaine</span>}
        {!player.alive && <span className="badge">Décédé · {roleName(player.role)}</span>}
        {!player.connected && <span className="badge">Déconnecté</span>}
      </div>)}
    </section>
    <details className="lg-rules"><summary>Ma carte secrète</summary>
      <SecretCard key={personal?.role} personal={personal} />
    </details>
    <Rules room={room} />
    {critical && <AlertPopup key={critical.id} event={critical} />}
  </div>;
}
