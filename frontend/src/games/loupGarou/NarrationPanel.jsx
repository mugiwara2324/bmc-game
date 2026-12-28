const STORIES = {
  distribution: {
    title: "Les cartes sont distribuées",
    text: "La nuit approche. Découvre ta carte secrète et confirme quand tu es prêt. Le village attend que chacun connaisse son rôle.",
    icon: "◇", tone: "night",
  },
  voleur: {
    title: "Le Voleur se réveille",
    text: "La première nuit commence. Le Voleur découvre les deux cartes de réserve et peut échanger la sienne.",
    icon: "◇", tone: "night",
  },
  cupidon: {
    title: "Cupidon se réveille",
    text: "Le village s’endort. Cupidon choisit deux joueurs qui partageront le même sort.",
    icon: "♥", tone: "love",
  },
  voyante: {
    title: "La Voyante se réveille",
    text: "La nuit tombe sur le village. La Voyante peut choisir la carte d’un joueur pour découvrir son rôle.",
    icon: "◉", tone: "night",
  },
  loups: {
    title: "Au tour des loups-garous",
    text: "Les loups-garous ouvrent les yeux et se reconnaissent. Ils doivent se mettre d’accord pour éliminer un joueur. La meute peut échanger dans son chat privé.",
    icon: "☾", tone: "night",
  },
  sorciere: {
    title: "La Sorcière se réveille",
    text: "La Sorcière prend connaissance du choix des loups. Elle peut utiliser ses potions si elle le souhaite.",
    icon: "✦", tone: "night",
  },
  day: {
    title: "Le village se réveille",
    text: "Le jour se lève. Les survivants ouvrent les yeux, découvrent les événements de la nuit et débattent avant de voter.",
    icon: "☀", tone: "day",
  },
  election: {
    title: "Élection du capitaine",
    text: "Le village doit élire son capitaine. Chaque joueur en vie choisit la personne qu’il souhaite voir porter le titre.",
    icon: "♜", tone: "day",
  },
  vote: {
    title: "Débat et vote du village",
    text: "Le village se réveille et peut débattre. Le vote est ouvert. Chaque joueur en vie choisit son suspect quand il est prêt.",
    icon: "✓", tone: "day",
  },
  hunter: {
    title: "Le Chasseur réagit",
    text: "Le Chasseur a été éliminé. Avant de quitter la partie, il doit choisir un autre joueur à éliminer.",
    icon: "◎", tone: "event",
  },
  captain: {
    title: "Le capitaine transmet son titre",
    text: "Le capitaine a été éliminé. Il doit désigner son successeur parmi les joueurs en vie.",
    icon: "♜", tone: "event",
  },
};

export default function NarrationPanel({ room, canAct }) {
  const story = room.voteRound && ["vote", "election"].includes(room.phase)
    ? { title: "Second tour du vote", text: "Le premier vote a donné une égalité. Choisissez parmi les candidats restants.", icon: "✓", tone: "day" }
    : STORIES[room.narrationStage] || STORIES[room.phase] || STORIES.day;
  return <section className={`lg-narration-panel lg-narration-${story.tone}`} aria-label="Narration de la partie">
      <div className="lg-narration-story" role="status" aria-live="polite" aria-atomic="true">
        <span className="lg-narration-icon" aria-hidden="true">{story.icon}</span>
        <div className="lg-narration-meta">
          <span>Tour {room.night}</span>
          <span className={canAct ? "lg-turn-badge active" : "lg-turn-badge"}>{canAct ? "À toi de jouer" : "En cours"}</span>
        </div>
        <h1>{story.title}</h1>
        <p>{story.text}</p>
      </div>
  </section>;
}
