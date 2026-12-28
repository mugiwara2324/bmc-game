const { LOUP_GAROU_GAME_ID } = require("../gameIds");
function shuffle(cards) {
  const result = [...cards];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

const SPECIAL_ROLES = ["voyante", "chasseur", "sorciere", "cupidon", "voleur"];
const MIN_PLAYERS = 4;
const MAX_PLAYERS = 18;
const DEFAULT_CONFIG = { wolves: 2, villagers: 5, roles: ["voyante"], captain: false };

function validateConfig(config = DEFAULT_CONFIG) {
  if (!config || !Number.isInteger(config.wolves) || !Number.isInteger(config.villagers) ||
      config.wolves < 1 || config.villagers < 0 || !Array.isArray(config.roles) ||
      config.roles.some((role) => !SPECIAL_ROLES.includes(role)) ||
      new Set(config.roles).size !== config.roles.length ||
      (config.captain !== undefined && typeof config.captain !== "boolean")) {
    return { error: "Configuration des cartes invalide." };
  }
  const total = totalCards(config);
  if (total < MIN_PLAYERS || total > MAX_PLAYERS || config.wolves >= total) {
    return { error: "Prévois de 4 à 18 cartes, dont au moins une pour le village." };
  }
  return { config: {
    wolves: config.wolves, villagers: config.villagers,
    roles: [...config.roles], captain: Boolean(config.captain),
  } };
}

function totalCards(config) {
  return config.wolves + config.villagers + config.roles.length;
}

function createPlayer(name, socketId) {
  return { name, socketId, connected: true, disconnectedAt: null, score: 0 };
}

function createRoom({ code, playerId, name, socketId, config }) {
  const validated = validateConfig(config);
  if (validated.error) throw new Error(validated.error);
  return {
    code, gameId: LOUP_GAROU_GAME_ID, host: playerId, phase: "lobby",
    players: { [playerId]: createPlayer(name, socketId) },
    config: validated.config, state: null, winnerName: null, finalResults: null,
  };
}

function configure(room, config) {
  if (room.phase !== "lobby") return { error: "La partie a déjà commencé." };
  const validated = validateConfig(config);
  if (validated.error) return validated;
  if (Object.keys(room.players).length > totalCards(validated.config)) {
    return { error: "Il y a déjà plus de joueurs que de cartes." };
  }
  room.config = validated.config;
  return { ok: true };
}

function isWolf(state, id) { return state.roles[id] === "loup"; }
function isAlive(state, id) { return state.alive.includes(id); }
function connected(room, id) { return Boolean(room.players[id]?.connected); }
function livingConnected(room) { return room.state.alive.filter((id) => connected(room, id)); }
function roleActor(room, role) {
  return room.state.alive.find((id) => room.state.roles[id] === role && connected(room, id));
}
function startGame(room) {
  if (room.phase !== "lobby") return { error: "La partie a déjà commencé." };
  const ids = Object.keys(room.players);
  if (ids.length !== totalCards(room.config) || ids.some((id) => !connected(room, id))) {
    return { error: "Il faut un joueur connecté par carte." };
  }
  const deck = [
    ...Array(room.config.wolves).fill("loup"),
    ...Array(room.config.villagers).fill("villageois"),
    ...room.config.roles,
  ];
  let reserve = [];
  let dealt;
  if (deck.includes("voleur")) {
    // Guarantee the thief a seat; draw the two reserve cards from the rest.
    const others = shuffle([...deck.filter((role) => role !== "voleur"), "villageois", "villageois"]);
    reserve = others.splice(0, 2);
    dealt = shuffle(["voleur", ...others]);
  } else {
    dealt = shuffle(deck);
  }
  const roles = Object.fromEntries(ids.map((id, index) => [id, dealt[index]]));
  room.state = {
    roles, alive: [...ids], names: Object.fromEntries(ids.map((id) => [id, room.players[id].name])),
    night: 1, step: null, actions: {}, reserve, lovers: [], captainId: null,
    captainElected: false, witch: { heal: true, poison: true },
    wolfTarget: null, visions: {}, revelations: {}, eventSequence: {}, acknowledgedRoles: {}, wolfChat: [], chatSequence: 0, eliminations: [],
    resolution: null, voteRound: 0, voteCandidates: [], votes: {}, winner: null,
    healed: false, poisonTarget: null,
  };
  for (const id of ids) enqueue(room, id, { type: "role", role: roles[id],
    partners: roles[id] === "loup" ? ids.filter((other) => other !== id && roles[other] === "loup").map((other) => room.state.names[other]) : [] });
  startNight(room);
  return { ok: true };
}

function enqueue(room, id, event) {
  const state = room.state;
  const sequence = (state.eventSequence[id] || 0) + 1;
  state.eventSequence[id] = sequence;
  (state.revelations[id] ||= []).push({ ...event, id: String(sequence) });
}

function announce(room, event) {
  for (const id of Object.keys(room.players)) enqueue(room, id, { type: "announcement", ...event });
}

function maybeFinishDistribution(room) {
  const actors = livingConnected(room);
  if (actors.length && actors.every((id) => room.state.acknowledgedRoles[id])) advanceNight(room);
}

function nightActors(room) {
  const state = room.state;
  if (state.step === "loups") return livingConnected(room).filter((id) => isWolf(state, id));
  const actor = roleActor(room, state.step);
  return actor ? [actor] : [];
}

function startNight(room) {
  const state = room.state;
  room.phase = "night";
  state.step = null;
  state.actions = {};
  state.wolfTarget = null;
  state.wolfChat = [];
  state.visions = {};
  state.eliminations = [];
  if (state.night === 1) {
    state.step = "distribution";
    return;
  }
  advanceNight(room);
}

function advanceNight(room) {
  const state = room.state;
  const steps = ["voleur", "cupidon", "voyante", "loups", "sorciere"];
  const start = state.step === null ? 0 : steps.indexOf(state.step) + 1;
  for (let index = start; index < steps.length; index++) {
    const step = steps[index];
    if ((step === "voleur" || step === "cupidon") && state.night !== 1) continue;
    if (step === "sorciere" && !state.witch.heal && !state.witch.poison) continue;
    state.step = step;
    state.actions = {};
    if (nightActors(room).length) return;
  }
  state.step = null;
  const deaths = [];
  if (state.wolfTarget && !state.healed) deaths.push({ id: state.wolfTarget, cause: "loups" });
  if (state.poisonTarget) deaths.push({ id: state.poisonTarget, cause: "sorciere" });
  state.healed = false;
  state.poisonTarget = null;
  beginResolution(room, deaths, "day");
}

function mostVoted(votes, weight = () => 1) {
  const counts = {};
  for (const [voter, target] of Object.entries(votes)) {
    if (target) counts[target] = (counts[target] || 0) + weight(voter);
  }
  const high = Math.max(0, ...Object.values(counts));
  return Object.keys(counts).filter((id) => counts[id] === high);
}

function finishNightStep(room) {
  const state = room.state;
  if (state.step === "loups") {
    const validVotes = Object.fromEntries(Object.entries(state.actions).filter(([id, target]) =>
      isAlive(state, id) && isWolf(state, id) && (!target || (isAlive(state, target) && !isWolf(state, target)))));
    const winners = mostVoted(validVotes);
    state.wolfTarget = winners.length === 1 ? winners[0] : null;
    for (const id of state.alive.filter((candidate) => isWolf(state, candidate))) {
      enqueue(room, id, { type: "pack", target: state.wolfTarget ? state.names[state.wolfTarget] : null });
    }
  }
  advanceNight(room);
}

function validTarget(state, id) { return typeof id === "string" && isAlive(state, id); }

function nightAction(room, id, action) {
  const state = room.state;
  if (!nightActors(room).includes(id) ||
      (state.step !== "loups" && Object.hasOwn(state.actions, id)) || action.type !== state.step) {
    return { error: "Cette action n’est pas disponible." };
  }
  const target = action.targetId;
  if (state.step === "voleur") {
    const choice = action.index;
    const forced = state.reserve.every((role) => role === "loup");
    if (choice === null && !forced) {
      // Keep the thief card.
    } else if (Number.isInteger(choice) && choice >= 0 && choice < 2) {
      state.roles[id] = state.reserve[choice];
      const role = state.roles[id];
      enqueue(room, id, { type: "role", role,
        partners: role === "loup" ? state.alive.filter((other) => other !== id && isWolf(state, other)).map((other) => state.names[other]) : [] });
    } else return { error: "Choisis une carte disponible." };
    if (choice === null) enqueue(room, id, { type: "confirmation", title: "Carte conservée", text: "Tu restes le Voleur." });
  } else if (state.step === "cupidon") {
    const pair = action.pair;
    if (!Array.isArray(pair) || pair.length !== 2 || pair[0] === pair[1] ||
        pair.some((candidate) => !validTarget(state, candidate))) {
      return { error: "Choisis deux joueurs différents." };
    }
    state.lovers = [...pair];
    enqueue(room, id, { type: "confirmation", title: "Lien créé", text: state.names[pair[0]] + " et " + state.names[pair[1]] + " sont liés." });
    for (const lover of pair) {
      const partner = pair.find((candidate) => candidate !== lover);
      enqueue(room, lover, { type: "confirmation", title: "Tu es amoureux", text: "Ton partenaire est " + state.names[partner] + "." });
    }
  } else if (state.step === "voyante") {
    if (!validTarget(state, target) || target === id) return { error: "Choisis un autre joueur." };
    state.visions[id] = { targetId: target, role: state.roles[target] };
    enqueue(room, id, { type: "vision", name: state.names[target], role: state.roles[target] });
  } else if (state.step === "loups") {
    if (target !== null && (!validTarget(state, target) || isWolf(state, target))) {
      return { error: "Choisis un joueur du village ou abstiens-toi." };
    }
    state.actions[id] = target;
  } else if (state.step === "sorciere") {
    const healAvailable = Boolean(state.witch.heal && state.wolfTarget);
    const poisonAvailable = state.witch.poison;
    if (action.heal && (!state.witch.heal || !state.wolfTarget)) return { error: "Guérison indisponible." };
    if (action.poisonTarget && (!state.witch.poison || !validTarget(state, action.poisonTarget))) {
      return { error: "Potion indisponible ou cible invalide." };
    }
    if (action.heal) { state.witch.heal = false; state.healed = true; }
    if (action.poisonTarget) { state.witch.poison = false; state.poisonTarget = action.poisonTarget; }
    enqueue(room, id, { type: "potions", healed: action.heal ? state.names[state.wolfTarget] : null,
      poisoned: action.poisonTarget ? state.names[action.poisonTarget] : null, healAvailable, poisonAvailable });
  }
  if (state.step !== "loups") state.actions[id] = true;
  if (nightActors(room).every((actor) => Object.hasOwn(state.actions, actor))) finishNightStep(room);
  return { ok: true };
}

function sendWolfChat(room, id, text) {
  const state = room.state;
  if (room.phase !== "night" || state.step === "distribution" || !isAlive(state, id) || !isWolf(state, id)) {
    return { error: "Le chat de la meute est fermé." };
  }
  if (typeof text !== "string" || !text.trim() || text.trim().length > 300) {
    return { error: "Écris un message de 1 à 300 caractères." };
  }
  state.wolfChat.push({ id: ++state.chatSequence, name: state.names[id], text: text.trim() });
  if (state.wolfChat.length > 50) state.wolfChat.shift();
  return { ok: true };
}

function beginResolution(room, deaths, next) {
  room.phase = "resolution";
  room.state.resolution = {
    queue: deaths.map((death) => ({ type: "death", ...death })),
    current: null, next,
  };
  room.state.eliminations = [];
  processResolution(room);
}

function processResolution(room) {
  const state = room.state;
  const resolution = state.resolution;
  resolution.current = null;
  while (resolution.queue.length) {
    const item = resolution.queue.shift();
    if (item.type !== "death") {
      if (item.type === "captain" && !connected(room, item.actor)) {
        state.captainId = state.alive[0] || null;
        continue;
      }
      if (!connected(room, item.actor) || !state.alive.length) continue;
      resolution.current = item;
      return;
    }
    if (!isAlive(state, item.id)) continue;
    state.alive = state.alive.filter((id) => id !== item.id);
    state.eliminations.push({ id: item.id, name: state.names[item.id], role: state.roles[item.id], cause: item.cause });
    const extra = [];
    if (state.roles[item.id] === "chasseur") extra.push({ type: "hunter", actor: item.id });
    if (state.captainId === item.id) extra.push({ type: "captain", actor: item.id });
    const lover = state.lovers.includes(item.id) && state.lovers.find((id) => id !== item.id);
    if (lover && isAlive(state, lover)) extra.push({ type: "death", id: lover, cause: "amour" });
    resolution.queue.unshift(...extra);
  }
  const next = resolution.next;
  state.resolution = null;
  if (state.eliminations.length) {
    announce(room, { title: next === "day" ? "Morts de la nuit" : "Résultat du vote",
      text: next === "day" ? "Au réveil, le village découvre les décès suivants." : "Voici les décès après le vote et ses conséquences.",
      entries: state.eliminations.map(({ name, role, cause }) => ({ name, role, cause })) });
  } else if (next === "night") {
    announce(room, { title: "Vote sans élimination", text: "Personne n’a été éliminé par le village." });
  }
  if (checkVictory(room)) return;
  if (next === "day") {
    if (room.config.captain && !state.captainElected && livingConnected(room).length >= 2) {
      startElection(room);
    } else {
      openVote(room);
    }
  } else {
    state.night++;
    startNight(room);
  }
}

function resolutionAction(room, id, action) {
  const state = room.state;
  const current = state.resolution?.current;
  if (!current || current.actor !== id || action.type !== current.type ||
      !validTarget(state, action.targetId)) return { error: "Choix indisponible." };
  if (current.type === "hunter") {
    state.resolution.queue.unshift({ type: "death", id: action.targetId, cause: "chasseur" });
    enqueue(room, id, { type: "confirmation", title: "Dernier choix du Chasseur", text: state.names[action.targetId] + " a été désigné." });
  } else {
    state.captainId = action.targetId;
    enqueue(room, id, { type: "confirmation", title: "Titre transmis", text: state.names[action.targetId] + " devient capitaine." });
  }
  processResolution(room);
  return { ok: true };
}

function checkVictory(room) {
  const state = room.state;
  const wolves = state.alive.filter((id) => isWolf(state, id));
  const village = state.alive.filter((id) => !isWolf(state, id));
  let winner = null;
  if (state.alive.length === 2 && state.lovers.length === 2 &&
      state.lovers.every((id) => state.alive.includes(id)) &&
      isWolf(state, state.lovers[0]) !== isWolf(state, state.lovers[1])) {
    winner = "amoureux";
  } else if (!wolves.length && village.length) winner = "village";
  else if (wolves.length && wolves.length >= village.length) winner = "loups";
  else if (!state.alive.length) winner = "personne";
  if (!winner) return false;
  state.winner = winner;
  room.phase = "scores";
  room.winnerName = { amoureux: "Les amoureux", village: "Le village", loups: "Les loups-garous", personne: "Personne" }[winner];
  room.finalResults = Object.keys(state.roles).map((id) => ({
    id, name: state.names[id], role: state.roles[id], alive: isAlive(state, id),
    won: winner === "amoureux" ? state.lovers.includes(id) :
      winner === "village" ? !isWolf(state, id) : winner === "loups" ? isWolf(state, id) : false,
  }));
  return true;
}

function startElection(room) {
  const state = room.state;
  room.phase = "election";
  state.voteRound = 0;
  state.voteCandidates = [...state.alive];
  state.votes = {};
}

function openVote(room) {
  room.phase = "vote";
  room.state.voteRound = 0;
  room.state.voteCandidates = [...room.state.alive];
  room.state.votes = {};
}

function finishVote(room) {
  const state = room.state;
  const election = room.phase === "election";
  const votes = Object.fromEntries(Object.entries(state.votes).filter(([id, target]) =>
    isAlive(state, id) && isAlive(state, target)));
  let leaders = mostVoted(votes, (id) => !election && id === state.captainId ? 2 : 1);
  if (!election && leaders.length > 1 && leaders.includes(votes[state.captainId])) {
    leaders = [votes[state.captainId]];
  }
  if (leaders.length > 1 && state.voteRound === 0) {
    state.voteRound = 1;
    state.voteCandidates = leaders;
    state.votes = {};
    return;
  }
  if (election) {
    state.captainElected = true;
    state.captainId = leaders.length === 1 ? leaders[0] : null;
    announce(room, { title: "Résultat de l’élection", text: state.captainId ?
      state.names[state.captainId] + " devient capitaine." : "Aucun capitaine n’a été élu." });
    openVote(room);
  } else {
    beginResolution(room, leaders.length === 1 ? [{ id: leaders[0], cause: "vote" }] : [], "night");
  }
}

function castVote(room, id, target) {
  const state = room.state;
  if (!["vote", "election"].includes(room.phase) || !isAlive(state, id) ||
      !state.voteCandidates.includes(target) || Object.hasOwn(state.votes, id) ||
      (room.phase === "vote" && id === target)) return { error: "Vote indisponible." };
  state.votes[id] = target;
  enqueue(room, id, { type: "confirmation", title: room.phase === "election" ? "Vote du capitaine enregistré" : "Vote enregistré",
    text: "Ton choix : " + state.names[target] + "." });
  if (livingConnected(room).every((actor) => Object.hasOwn(state.votes, actor))) finishVote(room);
  return { ok: true };
}

function act(room, id, action = {}) {
  if (!room.state || !connected(room, id) || !action || typeof action !== "object") return { error: "Action indisponible." };
  if (action.type === "acknowledgeEvent") {
    const queue = room.state.revelations[id];
    const index = queue?.findIndex((event) => event.id === action.id) ?? -1;
    if (index < 0) return { error: "Annonce indisponible." };
    const [event] = queue.splice(index, 1);
    if (event.type === "role" && room.phase === "night" && room.state.step === "distribution") {
      room.state.acknowledgedRoles[id] = true;
      maybeFinishDistribution(room);
    }
    return { ok: true };
  }
  if (action.type === "wolfChat") return sendWolfChat(room, id, action.text);
  if (room.phase === "night") return nightAction(room, id, action);
  if (room.phase === "resolution") return resolutionAction(room, id, action);
  if (["vote", "election"].includes(room.phase) && action.type === "vote") return castVote(room, id, action.targetId);
  return { error: "Action indisponible." };
}

function onPresenceChange(room) {
  const state = room.state;
  if (!state || room.phase === "scores") return;
  if (room.phase === "night") {
    if (state.step === "distribution") return maybeFinishDistribution(room);
    const actors = nightActors(room);
    if (actors.every((id) => Object.hasOwn(state.actions, id))) finishNightStep(room);
  } else if (room.phase === "resolution") {
    if (state.resolution?.current && !connected(room, state.resolution.current.actor)) {
      if (state.resolution.current.type === "captain") state.captainId = state.alive[0] || null;
      processResolution(room);
    }
  } else if (["vote", "election"].includes(room.phase)) {
    const actors = livingConnected(room);
    if (actors.length && actors.every((id) => Object.hasOwn(state.votes, id))) finishVote(room);
  }
}

function removePlayer(room, id) {
  const state = room.state;
  if (!state || room.phase === "scores") return;
  state.alive = state.alive.filter((candidate) => candidate !== id);
  if (state.captainId === id) state.captainId = null;
  if (room.phase === "resolution") return onPresenceChange(room);
  if (checkVictory(room)) return;
  onPresenceChange(room);
}

function getPrivate(room, id) {
  const state = room.state;
  if (!state || !state.roles[id]) return null;
  const role = state.roles[id];
  const options = (ids) => ids.filter((candidate) => room.players[candidate])
    .map((candidate) => ({ id: candidate, name: state.names[candidate] }));
  const personal = {
    role, alive: isAlive(state, id), lovers: state.lovers.includes(id) ?
      options(state.lovers.filter((candidate) => candidate !== id)) : [],
    wolves: role === "loup" ? options(state.alive.filter((candidate) => isWolf(state, candidate))) : [],
    vision: state.visions[id] ? { name: state.names[state.visions[id].targetId], role: state.visions[id].role } : null,
    revelation: state.revelations[id]?.[0] || null,
    revelations: [...(state.revelations[id] || [])],
    wolfChat: room.phase === "night" && state.step !== "distribution" && role === "loup" && isAlive(state, id) ? state.wolfChat : null,
    action: null,
  };
  if (room.phase === "night") {
    if (nightActors(room).includes(id) && (state.step === "loups" || !Object.hasOwn(state.actions, id))) {
      const targets = state.alive.filter((candidate) => {
        if (state.step === "loups") return !isWolf(state, candidate);
        if (state.step === "voyante") return candidate !== id;
        return true;
      });
      personal.action = {
        type: state.step, targets: options(targets),
        ...(state.step === "voleur" ? { reserve: [...state.reserve] } : {}),
        ...(state.step === "loups" ? {
          submitted: Object.hasOwn(state.actions, id),
          targetId: state.actions[id] || null,
          choices: Object.entries(state.actions).filter(([wolf]) => isAlive(state, wolf) && isWolf(state, wolf))
            .map(([wolf, target]) => ({ name: state.names[wolf], target: target ? state.names[target] : null })),
        } : {}),
        ...(state.step === "sorciere" ? {
          heal: state.witch.heal && state.wolfTarget ? state.names[state.wolfTarget] : null,
          poison: state.witch.poison,
        } : {}),
      };
    }
  }
  if (room.phase === "resolution" && state.resolution?.current?.actor === id) {
    personal.action = { type: state.resolution.current.type, targets: options(state.alive) };
  }
  if (["vote", "election"].includes(room.phase) && personal.alive && !Object.hasOwn(state.votes, id)) {
    personal.action = { type: "vote", targets: options(state.voteCandidates.filter((candidate) =>
      room.phase === "election" || candidate !== id)) };
  }
  return personal;
}

function sanitizeRoom(room, requesterId) {
  const state = room.state;
  const canReveal = (id) => state && (!isAlive(state, id) || room.phase === "scores");
  return {
    code: room.code, gameId: room.gameId, host: room.host, phase: room.phase,
    config: room.config, totalCards: totalCards(room.config),
    players: Object.entries(room.players).map(([id, player]) => ({
      id, name: player.name, connected: player.connected,
      alive: state ? isAlive(state, id) : null,
      role: canReveal(id) ? state.roles[id] : null,
    })),
    night: state?.night || 0, captainId: state?.captainId || null,
    narrationStage: room.phase === "night" ? state?.step :
      room.phase === "resolution" ? state?.resolution?.current?.type : room.phase,
    eliminations: room.phase === "night" ? [] : (state?.eliminations || []),
    voteRound: state?.voteRound || 0,
    voteProgress: ["vote", "election"].includes(room.phase) ?
      { cast: Object.keys(state.votes).length, total: livingConnected(room).length } : null,
    private: getPrivate(room, requesterId),
    winnerName: room.winnerName, finalResults: room.finalResults,
  };
}

function resetToLobby(room) {
  room.phase = "lobby";
  room.state = null;
  room.winnerName = null;
  room.finalResults = null;
}

module.exports = {
  MIN_PLAYERS, MAX_PLAYERS, SPECIAL_ROLES, DEFAULT_CONFIG,
  validateConfig, totalCards, createPlayer, createRoom, configure, startGame,
  act, onPresenceChange, removePlayer, sanitizeRoom, resetToLobby,
};
