const test = require("node:test");
const assert = require("node:assert/strict");
const { playCards } = require("../src/games/uno/engine");

function playStack({ playerCount = 2, skipCount = 0, direction = 1 } = {}) {
  const turnOrder = Array.from({ length: playerCount }, (_, index) => "p" + index);
  const skips = Array.from({ length: skipCount }, (_, index) => ({
    id: "skip" + index, type: "skip", color: "red", stackKey: "skip",
  }));
  const played = skips.length ? skips : [{
    id: "number", type: "number", color: "red", value: 3, stackKey: "number:3",
  }];
  const spare = { id: "spare", type: "number", color: "blue", value: 1, stackKey: "number:1" };
  const room = {
    phase: "uno_playing",
    variant: "classic",
    turnOrder,
    currentPlayerId: "p0",
    direction,
    players: Object.fromEntries(turnOrder.map(id => [id, {
      name: id, hand: id === "p0" ? [...played, spare] : [],
    }])),
    discardPile: [{ id: "top", type: "number", color: "red", value: 2, stackKey: "number:2" }],
    pendingDraw: 0,
  };
  const context = { emitRoomUpdate() {} };
  assert.equal(playCards(room, "p0", played.map(card => card.id), null, context), true);
  assert.deepEqual(room.players.p0.hand, [spare]);
  return room.currentPlayerId;
}

for (const direction of [1, -1]) {
  for (const skipCount of [1, 2, 3, 4]) {
    test(`two players, ${skipCount} skips, direction ${direction}`, () => {
      assert.equal(playStack({ skipCount, direction }), "p0");
    });
  }
  test(`two players, no skip, direction ${direction}`, () => {
    assert.equal(playStack({ direction }), "p1");
  });
}

test("three players, one skip", () => {
  assert.equal(playStack({ playerCount: 3, skipCount: 1 }), "p2");
});
test("three players, two skips", () => {
  assert.equal(playStack({ playerCount: 3, skipCount: 2 }), "p0");
});
test("four players, two skips in reverse direction", () => {
  assert.equal(playStack({ playerCount: 4, skipCount: 2, direction: -1 }), "p1");
});

function makeTwoPlayerRoom() {
  const skip = id => ({ id, type: "skip", color: "red", stackKey: "skip" });
  const number = id => ({ id, type: "number", color: "red", value: 3, stackKey: "number:3" });
  return {
    phase: "uno_playing", variant: "classic", direction: 1,
    turnOrder: ["a", "b"], currentPlayerId: "a",
    players: {
      a: { name: "A", hand: [skip("s1"), skip("s2"), skip("s3"), number("n1"), number("n2"), number("n3")] },
      b: { name: "B", hand: [] },
    },
    discardPile: [{ id: "top", type: "number", color: "red", value: 2, stackKey: "number:2" }],
    deck: [{ id: "drawn", type: "number", color: "blue", value: 5, stackKey: "number:5" }],
    pendingDraw: 0,
  };
}

test("two stacked skips make the opponent miss two turns", () => {
  const room = makeTwoPlayerRoom();
  const context = { emitRoomUpdate() {} };
  assert.equal(playCards(room, "a", ["s1", "s2"], null, context), true);
  assert.equal(room.currentPlayerId, "a");
  assert.equal(room.pendingSkipPlayerId, "b");
  assert.equal(room.pendingSkipTurns, 1);
  assert.equal(playCards(room, "a", ["n1"], null, context), true);
  assert.equal(room.currentPlayerId, "a");
  assert.equal(room.pendingSkipTurns, 0);
  assert.equal(playCards(room, "a", ["n2"], null, context), true);
  assert.equal(room.currentPlayerId, "b");
});

test("additional skips accumulate on the opponent", () => {
  const room = makeTwoPlayerRoom();
  const context = { emitRoomUpdate() {} };
  assert.equal(playCards(room, "a", ["s1", "s2"], null, context), true);
  assert.equal(playCards(room, "a", ["s3"], null, context), true);
  assert.equal(room.currentPlayerId, "a");
  assert.equal(room.pendingSkipPlayerId, "b");
  assert.equal(room.pendingSkipTurns, 1);
  assert.equal(playCards(room, "a", ["n1"], null, context), true);
  assert.equal(room.currentPlayerId, "a");
  assert.equal(playCards(room, "a", ["n2"], null, context), true);
  assert.equal(room.currentPlayerId, "b");
});

test("drawing on a retained turn also consumes the opponent's next skip", () => {
  const { drawForTurn } = require("../src/games/uno/engine");
  const room = makeTwoPlayerRoom();
  const context = { emitRoomUpdate() {} };
  assert.equal(playCards(room, "a", ["s1", "s2"], null, context), true);
  assert.equal(drawForTurn(room, "a", context), true);
  assert.equal(room.currentPlayerId, "a");
  assert.equal(room.pendingSkipTurns, 0);
  assert.equal(playCards(room, "a", ["n1"], null, context), true);
  assert.equal(room.currentPlayerId, "b");
});
