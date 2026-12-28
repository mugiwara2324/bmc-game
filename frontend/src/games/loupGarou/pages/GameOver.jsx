import { socket } from "../../../shared/socket";
import logo from "../assets/loup-garou.svg";
import { roleName } from "../roles";

export default function GameOver({ winner, results, room, myId, onQuit }) {
  return <div className="screen gameover-screen lg-screen">
    <header className="gameover-header">
      <img className="home-logo lg-logo" src={logo} alt="" />
      <h1>{(() => {
        const team = winner || room?.winnerName;
        if (team === "Personne") return "Personne ne gagne";
        return team === "Le village" ? "Le village remporte la partie !" : team + " remportent la partie !";
      })()}</h1>
      <p className="subtitle">La partie est terminée.</p>
    </header>
    <div className="final-scores">
      {(results || room?.finalResults || []).map((player) => <div key={player.id} className={`final-row ${player.won ? "rank-1" : ""}`}>
        <span className="final-name">{player.name}</span><span>{roleName(player.role)}</span>
        {player.won && <span className="badge">Victoire</span>}
      </div>)}
    </div>
    <div className="gameover-actions">
      {room?.host === myId ? <button className="btn btn-primary btn-large" onClick={() => socket.emit("replay_game")}>Rejouer</button> :
        <p className="muted">En attente du prochain départ.</p>}
      <button className="btn btn-ghost btn-large" onClick={onQuit}>Quitter</button>
    </div>
  </div>;
}
