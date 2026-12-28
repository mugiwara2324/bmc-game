import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { socket } from "../../../shared/socket";

const classicImages = require.context(
  "../assets/uno-classic-cards",
  false,
  /\.png$/,
);
const flipLightImages = require.context(
  "../assets/uno-flip-cards-light",
  false,
  /\.png$/,
);
const flipDarkImages = require.context(
  "../assets/uno-flip-cards-dark",
  false,
  /\.png$/,
);

function getImage(loader, name) {
  try {
    return loader(`./${name}`);
  } catch (e) {
    return loader("./back.png");
  }
}

function getCardImage(card, room) {
  const isFlip = room?.variant === "flip";
  const side = card?.side || room?.side || "light";
  const loader = isFlip
    ? side === "dark"
      ? flipDarkImages
      : flipLightImages
    : classicImages;

  if (!card) return getImage(loader, "back.png");

  if (card.type === "wild") return getImage(loader, "wild.png");
  if (card.type === "wild4") return getImage(loader, "wild4.png");
  if (card.type === "wild2") return getImage(loader, "wild2.png");
  if (card.type === "wildDraw") return getImage(loader, "wildDraw.png");

  if (card.type === "number") {
    return getImage(loader, `${card.color}_${card.value}.png`);
  }

  if (card.type === "reverse") {
    return getImage(loader, `${card.color}_reverse.png`);
  }

  if (card.type === "skip") {
    return getImage(loader, `${card.color}_skip.png`);
  }

  if (card.type === "draw2") {
    return getImage(loader, `${card.color}_draw2.png`);
  }

  if (card.type === "draw1") {
    return getImage(loader, `${card.color}_draw1.png`);
  }

  if (card.type === "draw5") {
    return getImage(loader, `${card.color}_draw5.png`);
  }

  if (card.type === "flip") {
    return getImage(loader, `${card.color}_flip.png`);
  }

  if (card.type === "replay") {
    return getImage(loader, `${card.color}_replay.png`);
  }

  return getImage(loader, "back.png");
}

const COLORS = [
  { id: "red", label: "Rouge" },
  { id: "yellow", label: "Jaune" },
  { id: "green", label: "Vert" },
  { id: "blue", label: "Bleu" },
];
const FLIP_COLORS = {
  light: COLORS,
  dark: [
    { id: "pink", label: "Rose" },
    { id: "cyan", label: "Turquoise" },
    { id: "orange", label: "Orange" },
    { id: "purple", label: "Violet" },
  ],
};

const COLOR_LABEL_BY_ID = Object.fromEntries(
  [...COLORS, ...FLIP_COLORS.dark].map((color) => [color.id, color.label]),
);

const COLOR_SORT_ORDER = {
  red: 0,
  yellow: 1,
  green: 2,
  blue: 3,
  pink: 0,
  cyan: 1,
  orange: 2,
  purple: 3,
};

function cardSortKey(card) {
  if (
    card.type === "wild" ||
    card.type === "wild4" ||
    card.type === "wild2" ||
    card.type === "wildDraw"
  ) {
    return [4, card.type, 0];
  }
  const colorRank = COLOR_SORT_ORDER[card.color] ?? 5;
  const typeRank = card.type === "number" ? 0 : 1;
  const valueRank = card.type === "number" ? card.value : 99;
  return [colorRank, typeRank, valueRank];
}

function sortHand(cards) {
  return [...cards].sort((a, b) => {
    const ka = cardSortKey(a);
    const kb = cardSortKey(b);
    for (let i = 0; i < ka.length; i++) {
      if (ka[i] !== kb[i]) return ka[i] - kb[i];
    }
    return 0;
  });
}

/* =========================
   UNO CARD COMPONENT
========================= */

function UnoCard({
  card,
  room,
  selected,
  disabled,
  unplayable,
  playable,
  onClick,
  compact,
  orderBadge,
}) {
  const Component = onClick && !disabled ? "button" : "div";

  return (
    <Component
      {...(Component === "button" ? { type: "button" } : {})}
      className={`uno-card uno-card-img ${
        selected ? "is-selected" : ""
      } ${unplayable ? "is-unplayable" : ""} ${playable ? "is-playable" : ""} ${compact ? "is-compact" : ""}`}
      onClick={onClick && !disabled ? onClick : undefined}
      aria-pressed={Component === "button" ? selected : undefined}
      aria-label={
        card
          ? `${COLOR_LABEL_BY_ID[card.color] || "Joker"} ${card.type === "number" ? card.value : card.type}`
          : "Carte UNO"
      }
    >
      <img
        src={getCardImage(card, room)}
        alt=""
        draggable={false}
        className="uno-card-image"
      />
      {orderBadge ? (
        <span className="uno-order-badge">{orderBadge}</span>
      ) : null}
    </Component>
  );
}

function UnoHand({ cards, renderCard }) {
  const viewportRef = useRef(null);
  const trackRef = useRef(null);
  const motionRef = useRef({ center: 0, cards: new Map(), config: null, frame: null, time: 0 });
  const dragRef = useRef(null);
  const suppressClick = useRef(false);
  const snapTimer = useRef(null);
  const [width, setWidth] = useState(0);
  const [bounds, setBounds] = useState({ previous: false, next: false });
  const [dragging, setDragging] = useState(false);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;
    const measure = () => setWidth(viewport.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  const geometry = useMemo(() => {
    const cardWidth = Math.round(Math.min(100, Math.max(52, width * .20)));
    const height = cardWidth / .65;
    const gaps = Math.max(0, cards.length - 1);
    // Keep a shallow arc, with closely overlapped cards like a mobile card hand.
    const radius = Math.max(cardWidth * 5.5, Math.min(width * 2.8, Math.max(1, gaps) * cardWidth * 1.1));
    const available = Math.max(0, width / 2 - 8);
    let low = 0;
    let high = .65;
    for (let i = 0; i < 18; i += 1) {
      const angle = (low + high) / 2;
      const extent = (radius + height) * Math.sin(angle) + cardWidth / 2 * Math.cos(angle);
      if (extent <= available) low = angle;
      else high = angle;
    }
    const limit = Math.max(.001, low);
    const maxDistance = radius * limit;
    const overflow = gaps * cardWidth * .36 / 2 > maxDistance;
    const spacing = overflow
      ? cardWidth * .44
      : gaps ? Math.min(cardWidth * .54, maxDistance / (gaps / 2)) : 0;
    const step = spacing / radius;
    const firstCenter = overflow ? Math.floor(maxDistance / spacing) : gaps / 2;
    const lastCenter = overflow ? gaps - firstCenter : gaps / 2;
    const edgeAngle = overflow ? limit + cardWidth / radius : gaps * step / 2;
    const depth = radius * (1 - Math.cos(edgeAngle));
    return { cardWidth, height, radius, limit, step, gaps, overflow, firstCenter, lastCenter,
      trackHeight: Math.ceil(height + depth + 38), bottom: Math.ceil(depth + 13) };
  }, [width, cards.length]);

  const updateBounds = useCallback(() => {
    const motion = motionRef.current;
    const config = motion.config;
    const previous = Boolean(config?.overflow && motion.center > config.firstCenter + .01);
    const next = Boolean(config?.overflow && motion.center < config.lastCenter - .01);
    setBounds(old => old.previous === previous && old.next === next ? old : { previous, next });
  }, []);

  const animate = useCallback(() => {
    const motion = motionRef.current;
    const tick = (time) => {
      const config = motion.config;
      const track = trackRef.current;
      if (!config || !track) { motion.frame = null; return; }
      const dt = motion.time ? Math.min(.032, (time - motion.time) / 1000) : 1 / 60;
      motion.time = time;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let moving = false;
      for (let i = 0; i < track.children.length; i += 1) {
        const element = track.children[i];
        const state = motion.cards.get(element.dataset.cardKey);
        if (!state) continue;
        const goal = i - motion.center;
        if (reduced || Math.abs(state.phase - goal) > 5) {
          state.phase = goal;
          state.velocity = 0;
        } else {
          // Each card has its own spring. Cards farther from the center settle a little later.
          const distance = Math.min(1, Math.abs(goal * config.step) / config.limit);
          const stiffness = 230 - 65 * distance;
          const damping = 2 * Math.sqrt(stiffness) * .94;
          state.velocity += ((goal - state.phase) * stiffness - state.velocity * damping) * dt;
          state.phase += state.velocity * dt;
          if (Math.abs(goal - state.phase) < .001 && Math.abs(state.velocity) < .01) {
            state.phase = goal;
            state.velocity = 0;
          } else moving = true;
        }
        const rawAngle = state.phase * config.step;
        // Cards outside the window remain opaque and move beyond its clipped edges.
        const angle = Math.max(-.9, Math.min(.9, rawAngle));
        const x = config.radius * Math.sin(angle);
        const y = config.radius * (1 - Math.cos(angle));
        element.style.transform = "translate3d(" + (x - config.cardWidth / 2).toFixed(2) + "px," + y.toFixed(2) + "px,0) rotate(" + angle.toFixed(4) + "rad)";
        element.style.setProperty("--fan-counter-angle", (-angle * 180 / Math.PI).toFixed(2) + "deg");
      }
      motion.frame = moving ? requestAnimationFrame(tick) : null;
      if (!moving) motion.time = 0;
    };
    if (motion.frame === null) {
      motion.time = 0;
      motion.frame = requestAnimationFrame(tick);
    }
  }, []);

  useLayoutEffect(() => {
    if (!width) return undefined;
    const motion = motionRef.current;
    const previous = motion.config;
    motion.config = geometry;
    if (!geometry.overflow) motion.center = geometry.gaps / 2;
    else if (!previous?.overflow) motion.center = geometry.firstCenter;
    else motion.center = Math.max(geometry.firstCenter, Math.min(geometry.lastCenter, motion.center));
    const updated = new Map();
    cards.forEach((card, index) => {
      const key = String(card.id);
      const old = motion.cards.get(key);
      updated.set(key, old
        ? { phase: old.phase + index - old.index, velocity: old.velocity, index }
        : { phase: index - motion.center, velocity: 0, index });
    });
    motion.cards = updated;
    updateBounds();
    animate();
    return undefined;
  }, [width, geometry, cards, animate, updateBounds]);

  useEffect(() => () => {
    const motion = motionRef.current;
    if (motion.frame !== null) cancelAnimationFrame(motion.frame);
    clearTimeout(snapTimer.current);
  }, []);

  const setCenter = useCallback((value) => {
    const motion = motionRef.current;
    if (!motion.config?.overflow) return;
    const center = Math.max(motion.config.firstCenter, Math.min(motion.config.lastCenter, value));
    if (center === motion.center) return;
    motion.center = center;
    updateBounds();
    animate();
  }, [animate, updateBounds]);

  const move = useCallback((direction) => {
    clearTimeout(snapTimer.current);
    setCenter(Math.round(motionRef.current.center) + direction);
  }, [setCenter]);

  const snap = useCallback(() => {
    clearTimeout(snapTimer.current);
    snapTimer.current = setTimeout(() => setCenter(Math.round(motionRef.current.center)), 120);
  }, [setCenter]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;
    const onWheel = (event) => {
      const motion = motionRef.current;
      const config = motion.config;
      if (!config?.overflow || event.ctrlKey) return;
      const raw = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      const delta = raw * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientWidth : 1);
      if (!delta || (delta < 0 && motion.center <= config.firstCenter) || (delta > 0 && motion.center >= config.lastCenter)) return;
      event.preventDefault();
      setCenter(motion.center + delta / (config.cardWidth * .65));
      snap();
    };
    viewport.addEventListener("wheel", onWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", onWheel);
  }, [setCenter, snap]);

  const endDrag = () => {
    if (dragRef.current?.active) {
      setDragging(false);
      snap();
    }
    dragRef.current = null;
  };

  return (
    <section className="uno-hand" aria-label="Ma main">
      <header className="uno-hand-header">
        <div className="uno-hand-heading">
          <span className="uno-hand-eyebrow">Cartes en main</span>
          <h2>Ma main <span className="uno-hand-count">{cards.length}</span></h2>
        </div>
        {geometry.overflow && (
          <nav className="uno-hand-nav" aria-label="Parcourir les cartes">
            <button type="button" onClick={() => move(-1)} disabled={!bounds.previous} aria-label="Cartes précédentes">‹</button>
            <button type="button" onClick={() => move(1)} disabled={!bounds.next} aria-label="Cartes suivantes">›</button>
          </nav>
        )}
      </header>
      <div
        ref={viewportRef}
        className={"uno-hand-viewport " + (geometry.overflow ? "is-scrollable " : "") + (dragging ? "is-dragging" : "")}
        role="region"
        aria-label="Cartes de ma main"
        tabIndex={geometry.overflow ? 0 : undefined}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            move(event.key === "ArrowLeft" ? -1 : 1);
          }
        }}
        onFocusCapture={(event) => {
          const card = event.target.closest(".uno-hand-card");
          if (card && geometry.overflow && event.target.matches(":focus-visible")) {
            const index = Number(card.dataset.index);
            const center = motionRef.current.center;
            const visibleRadius = Math.max(0, geometry.limit / geometry.step - .5);
            if (Math.abs(index - center) > visibleRadius) {
              clearTimeout(snapTimer.current);
              setCenter(index - Math.sign(index - center) * visibleRadius);
            }
          }
        }}
        onPointerDown={(event) => {
          suppressClick.current = false;
          if (!geometry.overflow || event.button !== 0) return;
          clearTimeout(snapTimer.current);
          dragRef.current = { x: event.clientX, center: motionRef.current.center, active: false };
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag) return;
          const delta = event.clientX - drag.x;
          if (!drag.active && Math.abs(delta) < 6) return;
          if (!drag.active) {
            drag.active = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            setDragging(true);
            suppressClick.current = true;
          }
          setCenter(drag.center - delta / (geometry.cardWidth * .65));
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onPointerLeave={() => { if (!dragRef.current?.active) dragRef.current = null; }}
        onClickCapture={(event) => {
          if (!suppressClick.current) return;
          event.preventDefault();
          event.stopPropagation();
          suppressClick.current = false;
        }}
      >
        <div ref={trackRef} className="uno-hand-track" style={{
          "--hand-card-width": geometry.cardWidth + "px",
          "--hand-height": geometry.trackHeight + "px",
          "--hand-bottom": geometry.bottom + "px",
        }}>
          {cards.map((card, index) => (
            <div key={card.id} className="uno-hand-card" data-card-key={String(card.id)}
              data-index={index} style={{ "--fan-layer": index + 1 }}>
              <div className="uno-fan-card-face">{renderCard(card)}</div>
            </div>
          ))}
        </div>
      </div>
      {geometry.overflow && <p className="uno-hand-hint">Glisse les cartes horizontalement pour parcourir ta main.</p>}
    </section>
  );
}

/* =========================
   HELPERS (logique de jouabilite)
========================= */

// Une carte peut demarrer une selection si elle correspond a ce qui est
// reellement jouable a l'instant T : carte piochee imposee, pioche forcee
// en cours (+2/+4), ou pile normale.
function canStartSelection(card, room) {
  if (!card) return false;

  if (room.drawnPlayableCardId) {
    return card.id === room.drawnPlayableCardId;
  }

  if (room.pendingWildDrawColor) return false;

  if (room.pendingDraw > 0) {
    return (
      (room.pendingDrawType === "draw2" && card.type === "draw2") ||
      (room.pendingDrawType === "wild4" && card.type === "wild4") ||
      (room.pendingDrawType === "draw1" && card.type === "draw1") ||
      (room.pendingDrawType === "draw5" && card.type === "draw5") ||
      (room.pendingDrawType === "wild2" && card.type === "wild2")
    );
  }

  if (
    card.type === "wild" ||
    card.type === "wild4" ||
    card.type === "wild2" ||
    card.type === "wildDraw"
  )
    return true;

  if (!room.discardTop) return true;

  return (
    card.color === room.currentColor ||
    card.stackKey === room.discardTop.stackKey
  );
}

function needsColor(cards) {
  return cards.some(
    (card) =>
      card.type === "wild" ||
      card.type === "wild4" ||
      card.type === "wild2" ||
      card.type === "wildDraw",
  );
}

function canFinishWith(cards) {
  return cards.every((card) => card.type === "number");
}

/* =========================
   MAIN GAME
========================= */

export default function Game({ room, myId, onLeave }) {
  const [selectedIds, setSelectedIds] = useState([]);
  const [chosenColor, setChosenColor] = useState("");
  const [showTurnOverlay, setShowTurnOverlay] = useState(false);

  const players = room?.players || [];
  const me = players.find((p) => p.id === myId);
  const currentPlayer = players.find((p) => p.id === room.currentPlayerId);

  const myHand = useMemo(() => me?.hand || [], [me?.hand]);
  const sortedHand = useMemo(() => sortHand(myHand), [myHand]);

  const isMyTurn = room.currentPlayerId === myId;

  const selectedCards = useMemo(
    () =>
      selectedIds.map((id) => myHand.find((c) => c.id === id)).filter(Boolean),
    [myHand, selectedIds],
  );

  const selectedStackKey = selectedCards[0]?.stackKey || null;
  const lastSelectedCard = selectedCards[selectedCards.length - 1] || null;
  const requiresColorChoice = needsColor(selectedCards);

  const mustPlayDrawnCard = Boolean(room.drawnPlayableCardId);

  const canSubmit =
    isMyTurn &&
    selectedCards.length > 0 &&
    (selectedCards.length !== myHand.length || canFinishWith(selectedCards)) &&
    (!requiresColorChoice || Boolean(chosenColor));

  const canDraw =
    isMyTurn && selectedCards.length === 0 && !room.drawnPlayableCardId;

  const activeColors =
    room.variant === "flip" ? FLIP_COLORS[room.side || "light"] : COLORS;
  const pendingLabelByType = {
    draw1: "+1",
    draw2: "+2",
    draw5: "+5",
    wild2: "+2",
    wild4: "+4",
  };
  const pendingLabel = pendingLabelByType[room.pendingDrawType] || "+";
  const currentColorLabel = room.currentColor
    ? COLOR_LABEL_BY_ID[room.currentColor] || room.currentColor
    : null;

  const statusMainText = isMyTurn
    ? room.pendingDraw > 0
      ? `Tu dois repondre au ${pendingLabel} (${room.pendingDraw} carte${room.pendingDraw > 1 ? "s" : ""}) ou piocher.`
      : room.pendingWildDrawColor
        ? `Tu dois piocher jusqu'a tomber sur ${COLOR_LABEL_BY_ID[room.pendingWildDrawColor] || room.pendingWildDrawColor}.`
        : mustPlayDrawnCard
          ? "Carte piochee jouable : joue-la ou passe."
          : "A toi de jouer : pose une carte ou pioche."
    : currentPlayer
      ? `Tour de ${currentPlayer.name}...`
      : "En attente...";

  const statusSubParts = [];
  if (room.variant === "flip") {
    statusSubParts.push(`Face ${room.side === "dark" ? "sombre" : "claire"}`);
  }
  if (currentColorLabel)
    statusSubParts.push(`Couleur en cours : ${currentColorLabel}`);
  if (!isMyTurn && room.pendingDraw > 0) {
    statusSubParts.push(
      `${currentPlayer?.name || "Le joueur"} devra repondre au ${pendingLabel} ou piocher ${room.pendingDraw} carte${room.pendingDraw > 1 ? "s" : ""}.`,
    );
  }
  if (!isMyTurn && room.pendingWildDrawColor) {
    statusSubParts.push(
      `${currentPlayer?.name || "Le joueur"} devra piocher jusqu'a ${COLOR_LABEL_BY_ID[room.pendingWildDrawColor] || room.pendingWildDrawColor}.`,
    );
  }
  const statusSubText = statusSubParts.join(" · ");

  const handleSelectCard = (card) => {
    if (!isMyTurn) return;

    const alreadySelected = selectedIds.includes(card.id);

    if (!alreadySelected) {
      if (!selectedStackKey) {
        // canStartSelection gere deja le cas "carte piochee imposee" : seule
        // room.drawnPlayableCardId peut demarrer le coup dans ce cas.
        if (!canStartSelection(card, room)) return;
        setSelectedIds([card.id]);
        setChosenColor("");
        return;
      }

      if (card.stackKey !== selectedStackKey) return;
      setSelectedIds((current) => [...current, card.id]);
      return;
    }

    // La carte de depart (position 0) a ete validee comme jouable sur la
    // pile reelle : elle doit rester en tete du coup pour que le serveur
    // valide la pose. On ne peut la retirer qu'en annulant tout le coup.
    if (card.id === selectedIds[0] && selectedIds.length > 1) return;

    setSelectedIds((current) => current.filter((id) => id !== card.id));
  };

  // Deplace une carte selectionnee dans l'ordre de pose, pour choisir quelle
  // carte finit visible sur la pile (et donc quelle couleur s'applique).
  // La carte de depart (index 0) est verrouillee : c'est la seule dont le
  // serveur verifie la validite contre la pile reelle.
  const moveSelected = (cardId, direction) => {
    setSelectedIds((current) => {
      const idx = current.indexOf(cardId);
      if (idx <= 0) return current;
      const newIdx = idx + direction;
      if (newIdx <= 0 || newIdx >= current.length) return current;
      const copy = [...current];
      [copy[idx], copy[newIdx]] = [copy[newIdx], copy[idx]];
      return copy;
    });
  };

  const playCards = () => {
    if (!canSubmit) return;
    socket.emit("uno_play_cards", {
      cardIds: selectedIds,
      chosenColor,
    });
  };

  const drawCard = () => {
    if (!canDraw) return;
    socket.emit("uno_draw");
  };

  const passAfterDraw = () => {
    if (!isMyTurn || !room.drawnPlayableCardId) return;
    socket.emit("uno_pass_after_draw");
  };

  const cancelSelection = () => {
    setSelectedIds([]);
    setChosenColor("");
  };

  useEffect(() => {
    setSelectedIds([]);
    setChosenColor("");
  }, [room.currentPlayerId, room.discardTop?.id, room.pendingDraw]);

  useEffect(() => {
    if (!isMyTurn) {
      setShowTurnOverlay(false);
      return;
    }

    setShowTurnOverlay(true);
    const timer = setTimeout(() => setShowTurnOverlay(false), 1400);
    return () => clearTimeout(timer);
  }, [isMyTurn, room.currentPlayerId]);

  return (
    <div className="screen uno-game-screen">
      {showTurnOverlay && (
        <div className="skyjo-turn-overlay">
          <div className="skyjo-turn-overlay-card">
            <strong>A toi de jouer !</strong>
            <span>Pose ou pioche</span>
          </div>
        </div>
      )}

      <div className="screen-actions screen-actions-left">
        <button className="btn btn-ghost" onClick={onLeave}>
          Quitter la partie
        </button>
      </div>

      <div className="uno-table">
        <div className="uno-table-status">
          <span className={`uno-color-dot ${room.currentColor || "wild"}`} />
          <p>{statusMainText}</p>
          <small>{statusSubText}</small>
        </div>

        <div className="uno-piles">
          <button
            className={`uno-pile ${canDraw ? "clickable" : ""}`}
            onClick={drawCard}
            disabled={!canDraw}
          >
            <span>Pioche</span>
            <UnoCard card={null} room={room} compact />
          </button>

          <div className="uno-pile">
            <span>Pile</span>
            <UnoCard
              key={`${room.discardTop?.id || "empty"}-${room.side || "light"}`}
              card={room.discardTop}
              room={room}
              compact
            />
          </div>
        </div>

        {selectedCards.length > 1 && (
          <div className="uno-played-stack">
            <span>Ordre du coup (la derniere carte finira sur la pile)</span>

            <div className="uno-played-stack-cards">
              {selectedCards.map((card, i) => {
                const isLast = i === selectedCards.length - 1;
                const isLocked = i === 0;
                return (
                  <div key={`${card.id}-${i}`} className="uno-stack-item">
                    <UnoCard
                      card={card}
                      room={room}
                      compact
                      orderBadge={i + 1}
                    />
                    {isLocked ? (
                      <span className="uno-stack-final-hint">
                        Carte de depart
                      </span>
                    ) : (
                      <div className="uno-stack-controls">
                        <button
                          type="button"
                          className="uno-stack-move-btn"
                          onClick={() => moveSelected(card.id, -1)}
                          disabled={i <= 1}
                          aria-label="Deplacer plus tot"
                        >
                          ‹
                        </button>
                        <button
                          type="button"
                          className="uno-stack-move-btn"
                          onClick={() => moveSelected(card.id, 1)}
                          disabled={i === selectedCards.length - 1}
                          aria-label="Deplacer plus tard"
                        >
                          ›
                        </button>
                      </div>
                    )}
                    {isLast && !isLocked && (
                      <span className="uno-stack-final-hint">Carte finale</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {requiresColorChoice && (
          <div className="uno-played-stack">
            <div className="uno-color-picker">
              {activeColors.map((color) => (
                <button
                  key={color.id}
                  type="button"
                  className={`uno-color-choice ${color.id} ${
                    chosenColor === color.id ? "is-selected" : ""
                  }`}
                  onClick={() => setChosenColor(color.id)}
                  aria-label={color.label}
                  title={color.label}
                />
              ))}
            </div>
            {lastSelectedCard && (
              <p className="muted">
                Choisis la couleur pour ta carte{" "}
                {lastSelectedCard.type === "wild4" ||
                lastSelectedCard.type === "wild2"
                  ? "+2/+4"
                  : "joker"}
                .
              </p>
            )}
          </div>
        )}
      </div>

      <UnoHand
        cards={sortedHand}
        renderCard={(card) => {
          const selected = selectedIds.includes(card.id);
          const orderIndex = selectedIds.indexOf(card.id);

          const canSelect =
            isMyTurn &&
            (!selectedStackKey
              ? canStartSelection(card, room)
              : card.stackKey === selectedStackKey);

          const showPlayability = isMyTurn && !requiresColorChoice;
          const unplayable = showPlayability && !canSelect;
          const playable = showPlayability && canSelect && !selected;

          return (
            <UnoCard
              card={card}
              room={room}
              selected={selected}
              disabled={!isMyTurn || !canSelect}
              unplayable={unplayable}
              playable={playable}
              onClick={() => handleSelectCard(card)}
              orderBadge={
                selected && selectedIds.length > 1 ? orderIndex + 1 : null
              }
            />
          );
        }}
      />

      {isMyTurn && (
        <div className="uno-actions">
          <button
            className="btn btn-secondary"
            onClick={
              mustPlayDrawnCard && !selectedIds.length
                ? passAfterDraw
                : cancelSelection
            }
          >
            {mustPlayDrawnCard && !selectedIds.length ? "Passer" : "Annuler"}
          </button>

          <button
            className="btn btn-primary"
            onClick={playCards}
            disabled={!canSubmit}
          >
            Poser {selectedIds.length || ""}
          </button>
        </div>
      )}
    </div>
  );
}
