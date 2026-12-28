export const ROLE_INFO = {
  loup: { name: "Loup-garou", symbol: "☾", description: "Chaque nuit, les loups choisissent une victime ensemble." },
  villageois: { name: "Villageois", symbol: "⌂", description: "Débat et vote pour démasquer les loups." },
  voyante: { name: "Voyante", symbol: "◉", description: "Chaque nuit, découvre le rôle d’un autre joueur." },
  chasseur: { name: "Chasseur", symbol: "◎", description: "À son élimination, choisit un autre joueur à éliminer." },
  sorciere: { name: "Sorcière", symbol: "✦", description: "Dispose d’une guérison et d’une élimination, utilisables une fois chacune." },
  cupidon: { name: "Cupidon", symbol: "♥", description: "La première nuit, lie deux joueurs qui partagent le même sort." },
  voleur: { name: "Voleur", symbol: "◇", description: "La première nuit, peut échanger sa carte contre une des deux cartes de réserve." },
};

export const SPECIAL_ROLES = ["voyante", "chasseur", "sorciere", "cupidon", "voleur"];
export const DEFAULT_CONFIG = { wolves: 2, villagers: 5, roles: ["voyante"], captain: false };
export const totalCards = (config) => config.wolves + config.villagers + config.roles.length;
export const validConfig = (config) => config.wolves >= 1 && totalCards(config) >= 4 &&
  totalCards(config) <= 18 && config.wolves < totalCards(config);
export const roleName = (role) => ROLE_INFO[role]?.name || "Villageois";
