import { useState } from "react";
import { socket } from "../../../shared/socket";
import logo from "../assets/loup-garou.svg";
import ConfigEditor from "../ConfigEditor";
import { DEFAULT_CONFIG, validConfig } from "../roles";

export default function Home({ gameId = "loup-garou", onJoined, onBackToHub }) {
  const [mode, setMode] = useState(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function submit(event) {
    event.preventDefault();
    if (submitting) return;
    if (!name.trim()) return setError("Entre ton pseudo.");
    if (mode === "join" && !code.trim()) return setError("Entre le code de la partie.");
    if (mode === "create" && !validConfig(config)) return setError("Vérifie la composition des cartes.");
    setError("");
    setSubmitting(true);
    if (!socket.connected) socket.connect();
    const eventName = mode === "create" ? "create_room" : "join_room";
    const payload = mode === "create" ? { name: name.trim(), gameId, config } :
      { name: name.trim(), code: code.trim().toUpperCase() };
    socket.timeout(5000).emit(eventName, payload, (err, res) => {
      setSubmitting(false);
      if (err || !res) return setError("Impossible de joindre le serveur. Réessaie dans un instant.");
      if (res.error) return setError(res.error);
      onJoined({ code: res.code, player: res.player, room: res.room });
    });
  }

  return (
    <div className={`screen lg-screen lg-home ${mode ? "lg-form-screen" : "home-screen"}`}>
      {onBackToHub && !mode && <div className="screen-actions screen-actions-left">
        <button type="button" className="btn btn-ghost btn-inline" onClick={onBackToHub}>Changer de jeu</button>
      </div>}
      <header className="home-header">
        <img className="home-logo lg-logo" src={logo} alt="" />
        <h1 className="home-title">Loup-Garou</h1>
        <p className="home-subtitle">Le village s’endort. Saurez-vous démasquer les loups ?</p>
      </header>
      {!mode ? <div className="home-buttons">
        <button className="btn btn-primary" onClick={() => setMode("create")}>Créer une partie</button>
        <button className="btn btn-secondary" onClick={() => setMode("join")}>Rejoindre une partie</button>
      </div> : <form className="form-card lg-form" onSubmit={submit}>
        <h2>{mode === "create" ? "Nouvelle partie" : "Rejoindre une partie"}</h2>
        <label htmlFor="lg-name">Ton pseudo</label>
        <input id="lg-name" className="input" placeholder="Ex. Camille" maxLength={30}
          value={name} onChange={(event) => { setName(event.target.value); setError(""); }} />
        {mode === "join" ? <>
          <label htmlFor="lg-code">Code de la partie</label>
          <input id="lg-code" className="input input-code" placeholder="AB3XY" maxLength={5}
            value={code} onChange={(event) => { setCode(event.target.value.toUpperCase()); setError(""); }} />
        </> : <ConfigEditor config={config} onChange={setConfig} />}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={() => { setMode(null); setError(""); }}>Retour</button>
          <button type="submit" className="btn btn-primary" disabled={submitting || (mode === "create" && !validConfig(config))}>
            {submitting ? "Connexion..." : mode === "create" ? "Créer" : "Rejoindre"}
          </button>
        </div>
      </form>}
    </div>
  );
}
