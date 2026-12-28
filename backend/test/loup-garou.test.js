const test = require("node:test");
const assert = require("node:assert/strict");
const game = require("../src/games/loupGarou/engine");

function setup(config) {
  const count = game.totalCards(config);
  const room = game.createRoom({ code: "TEST", playerId: "p0", name: "Joueur 0", socketId: "s0", config });
  for (let i = 1; i < count; i++) room.players["p" + i] = game.createPlayer("Joueur " + i, "s" + i);
  assert.equal(game.startGame(room).ok, true);
  for (const id of Object.keys(room.players)) {
    const event = game.sanitizeRoom(room, id).private.revelation;
    assert.equal(event.type, "role");
    assert.equal(game.act(room, id, { type: "acknowledgeEvent", id: event.id }).ok, true);
  }
  return room;
}
function role(room, name) {
  return Object.keys(room.state.roles).find((id) => room.state.roles[id] === name);
}
function act(room, id, action) {
  const result = game.act(room, id, action);
  assert.equal(result.ok, true, JSON.stringify(result));
}
function privateFor(room, id) { return game.sanitizeRoom(room, id).private; }
function finishWolves(room, targetId) {
  const wolves = room.state.alive.filter((id) => room.state.roles[id] === "loup");
  for (const id of wolves) act(room, id, { type: "loups", targetId });
}

test("validates composition and requires a connected player per card", () => {
  assert.ok(game.validateConfig({ wolves: 0, villagers: 5, roles: [] }).error);
  assert.ok(game.validateConfig({ wolves: 1, villagers: 3, roles: ["voyante", "voyante"] }).error);
  assert.ok(game.validateConfig({ wolves: 1, villagers: 19, roles: [] }).error);
  assert.ok(game.validateConfig({ wolves: 4, villagers: 0, roles: [] }).error);
  assert.ok(game.validateConfig({ wolves: 1, villagers: 3, roles: ["inconnu"] }).error);
  const room = game.createRoom({ code: "T", playerId: "a", name: "A", socketId: "s" });
  assert.ok(game.startGame(room).error);
  assert.equal(game.configure(room, { wolves: 1, villagers: 3, roles: [], captain: true }).ok, true);
});

test("roles remain private and the seer and witch can use their powers", () => {
  const room = setup({ wolves: 1, villagers: 3, roles: ["voyante", "sorciere"] });
  const wolf = role(room, "loup"), seer = role(room, "voyante"), witch = role(room, "sorciere");
  const victim = role(room, "villageois");
  const view = game.sanitizeRoom(room, seer);
  assert.equal(view.private.role, "voyante");
  assert.ok(view.players.every((player) => player.role === null));
  assert.equal(view.state, undefined);
  assert.equal(view.private.wolves.length, 0);
  assert.equal(game.act(room, victim, { type: "voyante", targetId: wolf }).error !== undefined, true);
  act(room, seer, { type: "voyante", targetId: wolf });
  assert.equal(privateFor(room, seer).vision.role, "loup");
  finishWolves(room, victim);
  assert.equal(privateFor(room, witch).action.heal, room.state.names[victim]);
  act(room, witch, { type: "sorciere", heal: true, poisonTarget: null });
  assert.equal(room.phase, "vote");
  assert.equal(room.state.alive.includes(victim), true);
  assert.equal(room.state.witch.heal, false);
  assert.equal(room.state.witch.poison, true);
});

test("hunter resolves an elimination before victory", () => {
  const room = setup({ wolves: 1, villagers: 3, roles: ["chasseur"] });
  const hunter = role(room, "chasseur"), wolf = role(room, "loup");
  finishWolves(room, hunter);
  assert.equal(room.phase, "resolution");
  assert.equal(privateFor(room, hunter).action.type, "hunter");
  act(room, hunter, { type: "hunter", targetId: wolf });
  assert.equal(room.phase, "scores");
  assert.equal(room.winnerName, "Le village");
  assert.equal(room.finalResults.find((player) => player.id === wolf).alive, false);
});

test("mixed lovers win when they are the last two", () => {
  const room = setup({ wolves: 1, villagers: 2, roles: ["cupidon"] });
  const wolf = role(room, "loup"), cupid = role(room, "cupidon");
  const villagers = Object.keys(room.state.roles).filter((id) => room.state.roles[id] === "villageois");
  act(room, cupid, { type: "cupidon", pair: [wolf, villagers[0]] });
  assert.equal(privateFor(room, wolf).lovers[0].id, villagers[0]);
  finishWolves(room, villagers[1]);
  assert.equal(room.phase, "vote");
  act(room, wolf, { type: "vote", targetId: cupid });
  act(room, villagers[0], { type: "vote", targetId: cupid });
  act(room, cupid, { type: "vote", targetId: wolf });
  assert.equal(room.phase, "scores");
  assert.equal(room.winnerName, "Les amoureux");
  assert.equal(room.finalResults.filter((player) => player.won).length, 2);
});

test("captain election and weighted village vote", () => {
  const room = setup({ wolves: 1, villagers: 4, roles: [], captain: true });
  const wolf = role(room, "loup");
  const villagers = Object.keys(room.state.roles).filter((id) => room.state.roles[id] === "villageois");
  finishWolves(room, villagers[0]);
  assert.equal(room.phase, "election");
  for (const id of room.state.alive) act(room, id, { type: "vote", targetId: villagers[1] });
  assert.equal(room.state.captainId, villagers[1]);
  assert.equal(room.phase, "vote");
  act(room, villagers[1], { type: "vote", targetId: wolf });
  act(room, wolf, { type: "vote", targetId: villagers[2] });
  act(room, villagers[2], { type: "vote", targetId: villagers[3] });
  act(room, villagers[3], { type: "vote", targetId: wolf });
  assert.equal(room.phase, "scores");
  assert.equal(room.winnerName, "Le village");
});

test("the wolf chat is private and closes after the pack acts", () => {
  const room = setup({ wolves: 2, villagers: 4, roles: [] });
  const wolves = Object.keys(room.state.roles).filter((id) => room.state.roles[id] === "loup");
  const villager = role(room, "villageois");
  assert.equal(game.act(room, wolves[0], { type: "wolfChat", text: "Choisissons ensemble" }).ok, true);
  assert.equal(privateFor(room, wolves[1]).wolfChat[0].text, "Choisissons ensemble");
  assert.equal(privateFor(room, villager).wolfChat, null);
  assert.ok(game.act(room, villager, { type: "wolfChat", text: "Bonjour" }).error);
  assert.ok(game.act(room, wolves[0], { type: "wolfChat", text: " " }).error);
  finishWolves(room, villager);
  assert.equal(privateFor(room, wolves[0]).wolfChat, null);
  assert.ok(game.act(room, wolves[0], { type: "wolfChat", text: "Trop tard" }).error);
});

test("thief can exchange a reserve card and must take a wolf if both are wolves", () => {
  const room = setup({ wolves: 2, villagers: 2, roles: ["voleur"] });
  const thief = role(room, "voleur");
  assert.equal(privateFor(room, thief).action.reserve.length, 2);
  room.state.reserve = ["loup", "loup"];
  assert.ok(game.act(room, thief, { type: "voleur", index: null }).error);
  act(room, thief, { type: "voleur", index: 0 });
  assert.equal(room.state.roles[thief], "loup");
});

test("a disconnected night actor does not block the party and replay clears roles", () => {
  const room = setup({ wolves: 1, villagers: 3, roles: ["voyante"] });
  const seer = role(room, "voyante");
  room.players[seer].connected = false;
  game.onPresenceChange(room);
  assert.equal(room.state.step, "loups");
  finishWolves(room, role(room, "villageois"));
  assert.equal(room.phase, "vote");
  game.resetToLobby(room);
  assert.equal(room.phase, "lobby");
  assert.equal(game.sanitizeRoom(room, seer).private, null);
});

test("witch can use both potions in the same night only once", () => {
  const room = setup({ wolves: 1, villagers: 4, roles: ["sorciere"] });
  const witch = role(room, "sorciere");
  const villagers = Object.keys(room.state.roles).filter((id) => room.state.roles[id] === "villageois");
  finishWolves(room, villagers[0]);
  act(room, witch, { type: "sorciere", heal: true, poisonTarget: villagers[1] });
  assert.equal(room.state.alive.includes(villagers[0]), true);
  assert.equal(room.state.alive.includes(villagers[1]), false);
  assert.deepEqual(room.state.witch, { heal: false, poison: false });
});

test("a captain transfers the title after elimination", () => {
  const room = setup({ wolves: 1, villagers: 4, roles: [], captain: true });
  const wolf = role(room, "loup");
  const villagers = Object.keys(room.state.roles).filter((id) => room.state.roles[id] === "villageois");
  finishWolves(room, villagers[0]);
  for (const id of room.state.alive) act(room, id, { type: "vote", targetId: villagers[1] });
  for (const id of [...room.state.alive]) act(room, id, { type: "vote", targetId: id === villagers[1] ? wolf : villagers[1] });
  assert.equal(room.phase, "resolution");
  assert.equal(privateFor(room, villagers[1]).action.type, "captain");
  act(room, villagers[1], { type: "captain", targetId: villagers[2] });
  assert.equal(room.state.captainId, villagers[2]);
  assert.equal(room.phase, "night");
});

test("the seer's private revelation stays available until acknowledged", () => {
  const room = setup({ wolves: 1, villagers: 3, roles: ["voyante"] });
  const seer = role(room, "voyante"), wolf = role(room, "loup");
  const villagers = Object.keys(room.state.roles).filter((id) => room.state.roles[id] === "villageois");
  assert.equal(game.sanitizeRoom(room, seer).narrationStage, "voyante");
  act(room, seer, { type: "voyante", targetId: wolf });
  const first = privateFor(room, seer).revelation;
  assert.equal(first.type, "vision");
  assert.equal(first.role, "loup");
  assert.equal(privateFor(room, wolf).revelation, null);
  assert.ok(game.act(room, wolf, { type: "acknowledgeEvent", id: first.id }).error);
  assert.equal(game.sanitizeRoom(room, wolf).narrationStage, "loups");
  finishWolves(room, null);
  const votes = { [wolf]: villagers[0], [seer]: villagers[1],
    [villagers[0]]: villagers[1], [villagers[1]]: villagers[2], [villagers[2]]: villagers[1] };
  for (const [id, targetId] of Object.entries(votes)) act(room, id, { type: "vote", targetId });
  assert.equal(room.state.night, 2);
  assert.equal(privateFor(room, seer).revelation.id, first.id);
  act(room, seer, { type: "voyante", targetId: wolf });
  act(room, seer, { type: "acknowledgeEvent", id: first.id });
  assert.equal(privateFor(room, seer).revelation.type, "confirmation");
  act(room, seer, { type: "acknowledgeEvent", id: privateFor(room, seer).revelation.id });
  assert.equal(privateFor(room, seer).revelation.type, "announcement");
  act(room, seer, { type: "acknowledgeEvent", id: privateFor(room, seer).revelation.id });
  assert.equal(privateFor(room, seer).revelation.type, "vision");
});

test("the first night waits for each connected player to see their role", () => {
  const room = game.createRoom({ code: "T", playerId: "a", name: "A", socketId: "s",
    config: { wolves: 1, villagers: 3, roles: [] } });
  for (const id of ["b", "c", "d"]) room.players[id] = game.createPlayer(id, id);
  game.startGame(room);
  assert.equal(game.sanitizeRoom(room, "a").narrationStage, "distribution");
  for (const id of ["a", "b", "c"]) act(room, id, { type: "acknowledgeEvent", id: privateFor(room, id).revelation.id });
  assert.equal(room.state.step, "distribution");
  act(room, "d", { type: "acknowledgeEvent", id: privateFor(room, "d").revelation.id });
  assert.equal(room.state.step, "loups");
});

test("wolves see and can revise their choices while the pack is deciding", () => {
  const room = setup({ wolves: 2, villagers: 4, roles: [] });
  const wolves = Object.keys(room.state.roles).filter((id) => room.state.roles[id] === "loup");
  const villagers = Object.keys(room.state.roles).filter((id) => room.state.roles[id] === "villageois");
  act(room, wolves[0], { type: "loups", targetId: villagers[0] });
  assert.equal(privateFor(room, wolves[1]).action.choices[0].target, room.state.names[villagers[0]]);
  assert.equal(privateFor(room, wolves[0]).action.submitted, true);
  assert.equal(privateFor(room, villagers[0]).action, null);
  act(room, wolves[0], { type: "loups", targetId: villagers[1] });
  act(room, wolves[1], { type: "loups", targetId: villagers[1] });
  assert.equal(room.phase, "vote");
  assert.equal(room.state.alive.includes(villagers[1]), false);
});

test("wolves win at parity after night effects are resolved", () => {
  const room = setup({ wolves: 2, villagers: 3, roles: [] });
  const victim = role(room, "villageois");
  finishWolves(room, victim);
  assert.equal(room.phase, "scores");
  assert.equal(room.winnerName, "Les loups-garous");
  const announcement = privateFor(room, victim).revelations.find((event) => event.type === "announcement");
  assert.equal(announcement.title, "Morts de la nuit");
  assert.equal(announcement.entries[0].cause, "loups");
});

test("hunter acts before wolf parity is checked", () => {
  const room = setup({ wolves: 1, villagers: 2, roles: ["chasseur"] });
  const wolf = role(room, "loup"), hunter = role(room, "chasseur"), victim = role(room, "villageois");
  finishWolves(room, victim);
  assert.equal(room.phase, "vote");
  for (const id of [...room.state.alive]) act(room, id, { type: "vote", targetId: id === hunter ? wolf : hunter });
  assert.equal(room.phase, "resolution");
  act(room, hunter, { type: "hunter", targetId: wolf });
  assert.equal(room.winnerName, "Le village");
});

test("inline notices can be dismissed independently of a private vision", () => {
  const room = setup({ wolves: 1, villagers: 3, roles: ["voyante"] });
  const seer = role(room, "voyante"), wolf = role(room, "loup");
  act(room, seer, { type: "voyante", targetId: wolf });
  const vision = privateFor(room, seer).revelations.find((event) => event.type === "vision");
  finishWolves(room, role(room, "villageois"));
  const notice = privateFor(room, seer).revelations.find((event) => event.type === "announcement");
  act(room, seer, { type: "acknowledgeEvent", id: notice.id });
  assert.equal(privateFor(room, seer).revelations[0].id, vision.id);
});

test("the village vote opens automatically and closes after the last vote", () => {
  const room = setup({ wolves: 1, villagers: 3, roles: [] });
  const wolf = role(room, "loup");
  finishWolves(room, role(room, "villageois"));
  assert.equal(room.phase, "vote");
  const voters = [...room.state.alive];
  const other = voters.find((id) => id !== wolf);
  for (const id of voters.slice(0, -1)) act(room, id, { type: "vote", targetId: id === wolf ? other : wolf });
  assert.equal(room.phase, "vote");
  const last = voters.at(-1);
  act(room, last, { type: "vote", targetId: last === wolf ? other : wolf });
  assert.equal(room.phase, "scores");
  assert.equal(room.winnerName, "Le village");
});
