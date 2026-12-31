// ---------- Session and connection ----------
let ws = null;
let state = null;
let queue = []; // states waiting for the animations of earlier ones
let busy = false;
let waitingPrompt = null; // a question that belongs to a state still in the queue
let clickedCard = null; // where our own played card flies off from
let me = null; // { playerId, token, roomId }
let playPending = false; // a play was sent, waiting for the new state
let prompt = null; // question the server asked us
let guessTarget = null;
let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 5;

const $ = id => document.getElementById(id);
const nameOf = id => state.players.find(p => p.id === id)?.name ?? '';
const isHost = () => state?.hostId === me?.playerId;
const send = message => ws.send(JSON.stringify(message));

// Player names come from other people, so never put them in innerHTML unescaped
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function saveSession() {
    sessionStorage.setItem('gameSession', JSON.stringify(me));
}

function clearSession() {
    sessionStorage.removeItem('gameSession');
    me = state = prompt = waitingPrompt = guessTarget = null;
    queue = [];
    playPending = false;
}

function connect(onOpen) {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(`${protocol}//${location.host}`);
    ws = socket;
    socket.onopen = () => {
        reconnectAttempts = 0;
        onOpen();
    };
    socket.onmessage = event => {
        if (socket === ws) handleServerMessage(JSON.parse(event.data));
    };
    socket.onclose = () => {
        if (socket !== ws) return;
        if (!me) {
            if (!state) showScreen('lobby-screen');
        } else if (reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
            reconnectAttempts++;
            toast('Connection lost. Reconnecting\u2026');
            setTimeout(rejoin, 1500 * reconnectAttempts);
        } else {
            clearSession();
            showScreen('lobby-screen');
            toast('Could not reconnect. Join again with the table code.');
        }
    };
}

function rejoin() {
    if (me) connect(() => send({ type: 'rejoin-room', ...me }));
}

function handleServerMessage(message) {
    switch (message.type) {
        case 'room-created':
        case 'room-joined':
        case 'room-rejoined':
            me = { playerId: message.playerId, token: message.token, roomId: message.roomId };
            saveSession();
            break;
        case 'game-state':
            queue.push(message.state);
            work();
            break;
        case 'card-action-required':
        case 'protection-choice':
            // The matching state usually follows; after a rejected choice or a reconnect it came before
            waitingPrompt = message;
            if (!busy) askWaitingPrompt();
            break;
        case 'rejoin-failed':
            clearSession();
            ws.close();
            showScreen('lobby-screen');
            toast(message.message);
            break;
        case 'error':
            playPending = false;
            toast(message.message);
            if (state) render();
            break;
    }
}

function leave() {
    if (ws) {
        if (ws.readyState === WebSocket.OPEN) send({ type: 'leave-room' });
        ws.close();
    }
    clearSession();
    showScreen('lobby-screen');
}

// ---------- Playing back what happened ----------
async function work() {
    if (busy) return;
    busy = true;
    while (queue.length) {
        const next = queue.shift();
        const before = state;
        const sameTable = before && before.roomId === next.roomId;
        const events = sameTable ? newEvents(before, next) : [];
        // Skip the show when nobody is looking or we have fallen behind
        const show = sameTable && !document.hidden && !calm.matches && queue.length < 3;
        if (show) for (const e of events) await perform(() => animateBefore(e));
        if (!me) break; // left the table meanwhile

        state = next;
        playPending = false;
        clickedCard = null;
        if (!state.awaitingMe) prompt = guessTarget = null;
        askWaitingPrompt(false);
        render();
        if (show) await perform(() => animateAfter(before, events));
        if (me && state.phase !== 'lobby') renderResult();
    }
    busy = false;
    if (me) askWaitingPrompt();
}

// The show must never hold up the game
async function perform(animation) {
    try {
        await animation();
    } catch (error) {
        console.error(error);
        $('flights').replaceChildren();
        document.body.classList.remove('casting', 'shake');
    }
}

function askWaitingPrompt(draw = true) {
    if (!waitingPrompt || !state?.awaitingMe) return;
    prompt = waitingPrompt;
    waitingPrompt = guessTarget = null;

    // Only one wizard to choose: don't ask. Once per state, so a refused answer shows the question.
    const targets = legalTargets();
    if (targets.length === 1 && prompt.action === 'guess') {
        guessTarget = targets[0].id;
    } else if (targets.length === 1 && !state.autoAnswered) {
        state.autoAnswered = true;
        answer({ type: 'card-action', action: prompt.action, targetPlayerId: targets[0].id });
        return;
    }
    if (draw) render();
}

function newEvents(before, next) {
    const seen = before.logs.at(-1);
    const from = seen ? next.logs.findLastIndex(l => l.time === seen.time && l.message === seen.message) + 1 : 0;
    return next.logs.slice(from).map(l => l.event).filter(Boolean);
}

const centreOf = el => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};
const seatEl = id => document.querySelector(`[data-seat="${id}"]`);
const faceOf = id => centreOf(seatEl(id).querySelector('.who'));
const cardEl = id => (id === me.playerId ? document.querySelector('#my-hand .card') : seatEl(id)?.querySelector('.seat-card .card')) || seatEl(id);
const kindOf = id => castFor(state.players).get(id);

function flying(html, rect) {
    const el = document.createElement('div');
    el.className = 'flying';
    el.innerHTML = html;
    Object.assign(el.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    $('flights').append(el);
    return el;
}
const moveTo = (from, to) => `translate(${to.left + to.width / 2 - from.left - from.width / 2}px, ${to.top + to.height / 2 - from.top - from.height / 2}px) scale(${to.width / from.width})`;

// A face-down card travelling between two places on the table
async function flyBack(from, to, { delay = 0, duration = 460, lift = 90 } = {}) {
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    if (!a.width || !b.width) return;
    const el = flying(cardBack('fill'), a);
    el.animate([
        { transform: 'none', opacity: delay ? 0 : 1 },
        { transform: `translate(${(b.left + b.width / 2 - a.left - a.width / 2) / 2}px, ${(b.top + b.height / 2 - a.top - a.height / 2) / 2 - lift}px) rotate(160deg) scale(${(1 + b.width / a.width) / 2 * 1.2})`, opacity: 1 },
        { transform: `${moveTo(a, b)} rotate(360deg)`, opacity: 1 }
    ], { duration, delay, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'both' });
    await wait(delay + duration);
    el.remove();
}

// The big moment: the card turns over in mid-air, fills the stage, then drops on the pile
async function castCard(value, rect, hidden) {
    const { glow: color } = CARD_INFO[value];
    const h = Math.min(innerHeight * 0.66, innerWidth * 1.05, 600), w = h * 0.7;
    const stage = document.querySelector('#game-screen .stage').getBoundingClientRect();
    const box = { left: stage.left + stage.width / 2 - w / 2, top: innerHeight * 0.46 - h / 2, width: w, height: h };
    const from = moveTo(box, rect);
    document.body.classList.add('casting');
    document.body.style.setProperty('--cast', color);
    sound.play('card');
    const el = flying(`<span class="flipper">${cardFace(value, 'full')}${cardBack('fill')}</span>`, box);
    el.classList.add('spotlight');
    el.style.setProperty('--full', `${w}px`);
    el.animate([{ transform: from }, { transform: 'none' }], { duration: 430, easing: 'cubic-bezier(.2,.9,.25,1.12)', fill: 'both' });
    el.firstChild.animate([{ transform: `rotateY(${hidden ? 180 : 0}deg)` }, { transform: `rotateY(${hidden ? 360 : 360}deg)` }], { duration: 520, easing: 'ease-out', fill: 'both' });
    await wait(400);
    const at = { x: box.left + w / 2, y: box.top + h / 2 };
    sound.play('cast', value);
    fx.burst(at, color, 110, 760);
    fx.rise(box, color, 50);
    document.body.classList.add('shake');
    await wait(780);
    document.body.classList.remove('casting', 'shake');
    const pile = $('discard').getBoundingClientRect();
    const slot = { left: pile.left, top: pile.top, width: pile.width, height: pile.height };
    el.animate([{ transform: 'none' }, { transform: `${moveTo(box, slot)} rotate(${tilt($('discard').childElementCount)}deg)` }], { duration: 300, easing: 'cubic-bezier(.5,0,.8,.6)', fill: 'both' });
    await wait(290);
    sound.play('card');
    setTimeout(() => el.remove(), 60);
}

const big = (value, side) => `<div class="duellist ${side}">${value === null ? cardBack('full') : cardFace(value, 'full')}</div>`; // null: not ours to see

async function animateBefore(e) {
    if (e.by && !seatEl(e.by)) return;
    if (window.stage3d) return stage3d.before(e);
    switch (e.type) {
        case 'play': {
            const mine = e.by === me.playerId;
            await castCard(e.value, mine && clickedCard ? clickedCard : cardEl(e.by).getBoundingClientRect(), !mine);
            break;
        }
        case 'guess': {
            const from = faceOf(e.by), to = faceOf(e.target), target = seatEl(e.target);
            sound.play('guess');
            fx.beam(from, to, '#c79bff', 130);
            const r = target.querySelector('.who').getBoundingClientRect();
            const w = Math.max(78, r.width * 0.5);
            const el = flying(cardFace(e.value, 'fill'), { left: to.x - w / 2, top: to.y - w * 0.8, width: w, height: w * 1.4 });
            el.classList.add('thought');
            await wait(850);
            if (e.hit) {
                el.classList.add('hit');
                sound.play('bolt');
                fx.burst(to, '#ff6a4d', 120, 620);
                document.body.classList.add('shake');
                say(e.by, 'right', 0.8);
                await wait(520);
                document.body.classList.remove('shake');
            } else {
                el.classList.add('miss');
                sound.play('wrong');
                say(e.by, 'wrong', 0.5);
                await wait(480);
            }
            el.remove();
            break;
        }
        case 'duel': {
            document.body.classList.add('casting');
            document.body.style.setProperty('--cast', '#7cc4ff');
            say(e.by, 'duel', 0.6);
            const el = document.createElement('div');
            el.className = 'duel';
            el.innerHTML = big(e.values[0], 'left') + `<p><b>${escapeHtml(nameOf(e.by))}</b><i>against</i><b>${escapeHtml(nameOf(e.target))}</b></p>` + big(e.values[1], 'right');
            $('flights').append(el);
            sound.play('swap');
            await wait(620);
            const [a, b] = [...el.querySelectorAll('.card')].map(centreOf);
            sound.play('bolt');
            for (let i = 0; i < 4; i++) fx.bolt(a, b, i % 2 ? '#ff8a6a' : '#7cc4ff', 70);
            document.body.classList.add('shake');
            const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            fx.burst(mid, '#fff6e0', 90, 620);
            await wait(420);
            if (e.loser) {
                const loser = el.querySelector(e.loser === e.by ? '.left' : '.right');
                loser.classList.add('lost');
                fx.burst(centreOf(loser), '#ff6a4d', 110, 560);
            }
            await wait(720);
            document.body.classList.remove('casting', 'shake');
            el.remove();
            break;
        }
        case 'trade':
        case 'steal': {
            sound.play('swap');
            const a = cardEl(e.by), b = cardEl(e.target);
            fx.beam(faceOf(e.by), faceOf(e.target), e.type === 'steal' ? '#c79bff' : '#79f0e0', 90, -160);
            say(e.target, 'hit', 0.7);
            await Promise.all([flyBack(a, b, { duration: 720, lift: 130 }), flyBack(b, a, { duration: 720, lift: -40 })]);
            break;
        }
        case 'forced': {
            fx.beam(faceOf(e.by), faceOf(e.target), '#ff8fc7', 110);
            say(e.target, 'hit', 0.8);
            await wait(420);
            await castCard(e.value, cardEl(e.target).getBoundingClientRect(), e.target !== me.playerId);
            break;
        }
        case 'shuffle': {
            sound.play('swirl');
            const deck = $('deck-pile');
            fx.swirl(centreOf(deck), ['#ff9d4a', '#ff6a4d', '#ffd27a', '#c79bff'], 320, 90);
            document.body.classList.add('shake');
            await Promise.all(e.seats.filter(seatEl).map((id, i) => flyBack(cardEl(id), deck, { delay: i * 60, duration: 560 })));
            deck.classList.add('spin');
            await wait(420);
            await Promise.all(e.seats.filter(seatEl).map((id, i) => flyBack(deck, cardEl(id), { delay: i * 60, duration: 460 })));
            deck.classList.remove('spin');
            document.body.classList.remove('shake');
            break;
        }
        case 'reversal':
            fx.swirl(centreOf($('aside')), ['#ffd27a', '#fff6e0'], 90, 24);
            await Promise.all([flyBack(cardEl(e.by), $('aside').firstElementChild), flyBack($('aside').firstElementChild, cardEl(e.by))]);
            break;
        case 'peek':
            if (e.moved) {
                $('deck-pile').classList.add('dip');
                sound.play('card');
                await wait(480);
                $('deck-pile').classList.remove('dip');
            }
            break;
    }
}

async function animateAfter(before, events) {
    if (state.phase === 'lobby') return;
    if (!window.stage3d) for (const e of events) {
        if (e.type === 'start') {
            const seats = document.querySelectorAll('.seat .seat-card');
            seats.forEach((s, i) => { flyBack($('deck-pile'), s, { delay: i * 110, duration: 480 }); setTimeout(() => sound.play('card'), i * 110); });
        } else if (e.type === 'draw' && e.by !== me.playerId && seatEl(e.by)) {
            flyBack($('deck-pile'), seatEl(e.by).querySelector('.seat-card'), { duration: 420, lift: 40 });
            sound.play('card');
        } else if (e.type === 'ward' && seatEl(e.by)) {
            sound.play('ward');
            fx.burst(faceOf(e.by), '#8dffb0', 80, 380);
            say(e.by, 'ward', 0.6);
        }
    }
    const fallen = state.players.filter(p => p.eliminated && before.players.find(q => q.id === p.id && !q.eliminated));
    for (const p of fallen) {
        sound.play('out');
        if (!window.stage3d) fx.smoke(faceOf(p.id));
        say(p.id, 'out', 1);
    }
    window.stage3d?.after(events, state, fallen.map(p => p.id));
    const drawn = document.querySelector('#my-hand .drawn');
    if (drawn && !before.drawnCard && window.stage3d) sound.play('turn');
    else if (drawn && !before.drawnCard) {
        const a = $('deck-pile').getBoundingClientRect(), b = drawn.getBoundingClientRect();
        drawn.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) rotateY(180deg) scale(.45)`, opacity: 0.3 }, { transform: 'none', opacity: 1 }],
            { duration: 560, easing: 'cubic-bezier(.2,.8,.3,1)' });
        sound.play('turn');
    }
    if (state.phase !== 'playing' && before.phase === 'playing') {
        await wait(window.stage3d ? (fallen.length ? 2300 : 1800) : fallen.length ? 1300 : 800);
        if (!me) return;
        const winner = state.roundWinnerId;
        if (winner) say(winner, 'win', 1);
        sound.play(winner === me.playerId ? 'win' : 'lose');
        if (window.stage3d) {
            stage3d.celebrate(winner);
            await wait(1300);
        } else if (winner === me.playerId || state.phase === 'game-over') fx.fireworks();
    }
}

// Only bots chat, and not every time
function say(id, mood, chance = 1) {
    const player = state.players.find(p => p.id === id);
    if (!player?.isBot || Math.random() > chance) return;
    const text = line(kindOf(id), mood);
    const who = seatEl(id)?.querySelector('.who');
    if (!text || !who) return;
    who.querySelector('.bubble')?.remove();
    const el = document.createElement('span');
    el.className = 'bubble';
    el.textContent = text;
    who.append(el);
    window.stage3d?.talk(id);
    setTimeout(() => el.remove(), 2900);
}

let boredTimer;
function watchForBoredom(myTurn) {
    clearTimeout(boredTimer);
    if (!myTurn) return;
    boredTimer = setTimeout(() => {
        const bots = state?.players.filter(p => p.isBot && !p.eliminated) ?? [];
        if (bots.length) say(bots[Math.floor(Math.random() * bots.length)].id, 'bored');
    }, 16000);
}

// Everyone at the table watches a point: whoever is on turn, or our pointer when it is us
function lookAt(point) {
    if (window.stage3d) return;
    document.querySelectorAll('.stage .character').forEach(c => {
        const r = c.getBoundingClientRect();
        if (!r.width) return;
        const dx = point.x - r.left - r.width / 2, dy = point.y - r.top - r.height / 2, d = Math.hypot(dx, dy) || 1;
        const reach = Math.min(1, d / 120) * 4.5;
        c.style.setProperty('--look', `${(dx / d * reach).toFixed(1)}px, ${(dy / d * reach).toFixed(1)}px`);
    });
}

// ---------- Rendering ----------
let toastTimer;
function toast(text) {
    $('toast').textContent = text;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4000);
}

function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
    const changed = document.body.dataset.screen !== id;
    document.body.dataset.screen = id;
    if (changed) window.stage3d?.screen(id);
}

function render() {
    if (state.phase === 'lobby') {
        showScreen('waiting-screen');
        renderWaitingRoom();
    } else {
        showScreen('game-screen');
        renderTable();
    }
}

function renderWaitingRoom() {
    $('room-code-display').textContent = state.roomId;
    const cast = castFor(state.players);
    const seats = state.players.map(p => `<li class="guest"><span class="who">${character(cast.get(p.id))}</span>
        <span class="plate"><b>${escapeHtml(p.name)}</b>${p.isBot && isHost() ? `<button class="seat-remove" data-remove-bot="${p.id}" aria-label="Remove ${escapeHtml(p.name)}">&times;</button>` : ''}</span>
        <small>${[p.id === me.playerId && 'you', p.id === state.hostId && 'host', p.isBot && 'bot'].filter(Boolean).join(', ')}</small></li>`);
    while (seats.length < 6) seats.push(`<li class="guest free">${isHost() ? '<button data-add-bot><span>+</span>Add a bot</button>' : '<span class="stool">Empty seat</span>'}</li>`);
    const list = $('players-list');
    // Keep faces that are already there, so nobody pops back in
    const key = JSON.stringify([state.players.map(p => p.id), isHost()]);
    if (list.dataset.key !== key) {
        list.dataset.key = key;
        list.innerHTML = seats.join('');
    }

    window.stage3d?.waiting(state, cast);
    const enough = state.players.length >= 2;
    $('host-controls').hidden = !isHost();
    $('start-game-btn').disabled = !enough;
    $('waiting-hint').textContent = !isHost() ? `Waiting for ${nameOf(state.hostId)} to deal.`
        : enough ? '' : 'Add a bot, or wait for someone to join.';
}

const seals = p => `<span class="seals" role="img" aria-label="${p.tokens} of ${state.tokensNeeded} seals">${
    Array.from({ length: state.tokensNeeded }, (_, i) => `<i class="${i < p.tokens ? 'won' : ''}"></i>`).join('')}</span>`;
const playedRow = p => p.playedCards.map(c => cardFace(c.value, 'mini')).join('');

function seatStatus(player) {
    if (player.left) return 'Left the table';
    if (player.eliminated) return 'Out this round';
    if (state.phase !== 'playing') return '';
    if (state.waitingFor?.playerIds.includes(player.id)) return 'Deciding\u2026';
    if (state.players[state.currentPlayerIndex].id === player.id) return state.waitingFor ? 'Waiting for an answer' : 'Choosing a card';
    if (player.protected) return 'Warded';
    return '';
}

// Opponents we may pick for the card we just played
function legalTargets() {
    const targeted = ['guess', 'compare', 'trade-hands', 'force-play'];
    if (prompt?.type !== 'card-action-required' || !targeted.includes(prompt.action)) return [];
    return state.players.filter(p => p.id !== me.playerId && !p.eliminated &&
        (prompt.action === 'trade-hands' || !p.protected));
}

// Only touch what changed: replacing a character would restart its breathing and blinking
function put(el, html) {
    if (el.dataset.html !== html) {
        el.dataset.html = html;
        el.innerHTML = html;
    }
}

function seatShell(p, kind) {
    return `<div class="seat" data-seat="${p.id}" data-kind="${kind}"><span class="who">${character(kind)}${leftHat(kind)}<span class="ward"></span></span>
        <span class="plate"></span><small class="status"></small><span class="tray"><span class="seat-card"></span><span class="played"></span></span></div>`;
}

function updateSeat(p, targets) {
    const el = seatEl(p.id);
    const playing = state.phase === 'playing';
    const canTarget = targets.includes(p);
    const set = (name, on) => el.classList.toggle(name, Boolean(on));
    set('active', playing && p === state.players[state.currentPlayerIndex]);
    set('out', p.eliminated);
    set('warded', p.protected && !p.eliminated);
    set('target', canTarget);
    set('chosen', guessTarget === p.id);
    set('happy', !playing && p.id === state.roundWinnerId);
    if (canTarget) {
        el.dataset.target = p.id;
        el.tabIndex = 0;
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', `Choose ${p.name}`);
    } else {
        ['data-target', 'tabindex', 'role', 'aria-label'].forEach(a => el.removeAttribute(a));
    }
    put(el.querySelector('.plate'), `<b>${escapeHtml(p.name)}</b>${seals(p)}`);
    put(el.querySelector('.status'), seatStatus(p));
    put(el.querySelector('.played'), playedRow(p));
    const card = el.querySelector('.seat-card');
    if (card) put(card, p.hand ? cardFace(p.hand.value, 'mid') : p.hasCard ? cardBack('mid') : '');
}

function renderTable() {
    const mine = state.players[state.myIndex];
    const playing = state.phase === 'playing';
    const current = state.players[state.currentPlayerIndex];
    const myTurn = playing && (state.awaitingMe || (current.id === me.playerId && !state.waitingFor));

    // The server already counts the coming round once one has ended
    $('round-display').textContent = state.roundNumber - (state.phase === 'round-end' ? 1 : 0);
    $('tokens-needed').textContent = state.tokensNeeded;
    $('room-display').textContent = state.roomId;
    document.body.classList.toggle('my-turn', myTurn);

    // Opponents in turn order, starting with whoever plays after us
    const n = state.players.length;
    const others = Array.from({ length: n - 1 }, (_, i) => state.players[(state.myIndex + 1 + i) % n]);
    const cast = castFor(state.players);
    const row = $('opponents');
    const key = others.map(p => p.id + cast.get(p.id)).join();
    if (row.dataset.key !== key) {
        row.dataset.key = key;
        row.dataset.count = document.body.dataset.count = others.length;
        row.innerHTML = others.map(p => seatShell(p, cast.get(p.id))).join('');
        $('my-seat').innerHTML = seatShell(mine, cast.get(mine.id));
        $('my-seat').querySelector('.seat-card').remove();
    }
    const targets = legalTargets();
    others.forEach(p => updateSeat(p, targets));
    updateSeat(mine, []);

    renderCentre();
    renderHand(mine, playing && current.id === me.playerId);
    renderPrompt();
    renderNotes();
    if (playing) $('result').hidden = true;
    window.stage3d?.sync(state, cast, me.playerId, { targets, canPlay: $('my-hand').classList.contains('playable') });
    watchForBoredom(myTurn);
    requestAnimationFrame(() => { if (state && seatEl(current.id)) lookAt(faceOf(current.id)); });
}

const tilt = i => [-7, 5, -2, 11, -12, 3, 8, -5][i % 8];
// Log lines carry emoji for plain-text readers; the table has its own artwork
const plain = text => text.replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, '').replace(/\s+(?=[!)]|$)/g, '').replace(/\s{2,}/g, ' ').trim();


function renderCentre() {
    $('deck-size').textContent = state.deckSize;
    put($('deck-pile'), state.deckSize ? Array.from({ length: Math.min(8, Math.ceil(state.deckSize / 2)) }, () => cardBack('mid')).join('') : '<span class="card mid empty"></span>');

    // Everything cast this round, thrown on one untidy pile
    const events = state.logs.map(l => l.event);
    const cast = events.slice(events.findLastIndex(e => e?.type === 'start') + 1).filter(e => e?.type === 'play' || e?.type === 'forced');
    put($('discard'), cast.map((e, i) => `<span style="rotate:${tilt(i)}deg;translate:${tilt(i + 3) * 0.7}px ${tilt(i + 5) * 0.5}px">${cardFace(e.value, 'mid')}</span>`).slice(-9).join('') || '<span class="card mid empty"></span>');
    const last = cast.at(-1);
    $('discard-label').textContent = last ? CARD_INFO[last.value].name : 'No spells cast';

    put($('aside'), cardBack('mid') + state.removedFaceUp.map(c => cardFace(c.value, 'mid')).join(''));
    $('aside-label').textContent = state.removedFaceUp.length ? 'Out of this round' : 'Face-down card';

    const news = state.logs.map(l => l.message).filter(m => !m.endsWith(' drew a card') && !m.startsWith('==='));
    $('herald').textContent = plain(news.at(-1) ?? '');
}

function renderHand(mine, myTurn) {
    const cards = mine.eliminated ? [] : [state.myHand, state.drawnCard].filter(Boolean);
    const canPlay = myTurn && state.drawnCard && !playPending && !state.waitingFor;
    $('my-hand').classList.toggle('playable', Boolean(canPlay));
    put($('my-hand'), cards.map((c, i) => canPlay
        ? `<button class="hand-card ${i ? 'drawn' : ''}" data-play="${c.value}" style="--glow:${CARD_INFO[c.value].glow}" aria-label="Play ${c.value}, ${CARD_INFO[c.value].name}: ${CARD_INFO[c.value].rule}">${cardFace(c.value)}</button>`
        : `<span class="hand-card ${i ? 'drawn' : ''}">${cardFace(c.value)}</span>`).join(''));
    $('hand-hint').textContent = canPlay ? 'Cast one, keep the other' : mine.eliminated && state.phase === 'playing' ? 'You are out. Watch how it ends.' : '';
}

const PROMPTS = {
    'guess': 'Whose mind will you read?',
    'compare': 'Who will you duel?',
    'trade-hands': 'Who will you trade hands with?',
    'force-play': 'Whose card will you force out?'
};

function renderPrompt() {
    const box = $('prompt');
    box.hidden = !prompt || state.phase !== 'playing';
    if (box.hidden) return;

    const button = (label, answer, kind = '') =>
        `<button class="btn ${kind}" data-answer='${JSON.stringify(answer)}'>${label}</button>`;
    let title, text = '', options;

    if (prompt.type === 'protection-choice') {
        const from = escapeHtml(prompt.fromPlayer);
        const shuffle = prompt.action === 'reshuffle-all';
        title = shuffle ? `${from} cast Chaos Shuffle` : `${from} wants to trade hands`;
        text = 'Your ward lets you refuse.';
        options = button(shuffle ? 'Join the shuffle' : 'Trade hands', { type: 'protection-response', accepted: true }) +
            button('Keep my card', { type: 'protection-response', accepted: false }, 'primary');
    } else if (prompt.action === 'look-deck') {
        title = 'The top card of the deck';
        options = cardFace(prompt.topCard.value, 'mid') + '<span class="stackv">' +
            button('Leave it on top', { type: 'card-action', action: 'look-deck', placement: 'top' }, 'primary') +
            button('Send it to the bottom', { type: 'card-action', action: 'look-deck', placement: 'bottom' }) + '</span>';
    } else if (prompt.action === 'look-eliminated') {
        title = 'The face-down card';
        options = cardFace(prompt.eliminatedCard.value, 'mid') + '<span class="stackv">' +
            button('Take it, give up mine', { type: 'card-action', action: 'look-eliminated', swap: true }) +
            button('Keep my card', { type: 'card-action', action: 'look-eliminated', swap: false }, 'primary') + '</span>';
    } else if (guessTarget) {
        const unseen = unseenCounts();
        title = `What is ${escapeHtml(nameOf(guessTarget))} holding?`;
        text = 'Below each card: how many you have not seen yet.';
        options = '<span class="guesses">' + [0, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(v =>
            `<button class="guess ${unseen[v] ? '' : 'gone'}" aria-label="${v} ${CARD_INFO[v].name}, ${unseen[v]} unseen" data-answer='${JSON.stringify({ type: 'card-action', action: 'guess', targetPlayerId: guessTarget, value: v })}'>
                ${cardFace(v, 'mid')}<small>${unseen[v]} left</small></button>`).join('') + '</span>';
    } else {
        title = PROMPTS[prompt.action];
        text = 'Pick a wizard here or at the table.';
        options = legalTargets().map(p =>
            `<button class="btn" data-target="${p.id}">${escapeHtml(p.name)}${p.protected ? ' (warded)' : ''}</button>`).join('');
    }
    $('prompt-title').innerHTML = title;
    $('prompt-text').textContent = text;
    $('prompt-options').innerHTML = options;
}

// Copies of each card we cannot account for from where we sit
function unseenCounts() {
    const counts = Object.fromEntries(Object.entries(CARD_INFO).map(([v, c]) => [v, c.count]));
    const seen = [state.myHand, state.drawnCard, prompt?.topCard, prompt?.eliminatedCard,
        ...state.removedFaceUp, ...state.players.flatMap(p => p.playedCards),
        ...state.players.filter(p => p.id !== me.playerId).map(p => p.hand)].filter(Boolean);
    seen.forEach(c => { counts[c.value] = Math.max(0, counts[c.value] - 1); });
    return counts;
}

function renderNotes() {
    const unseen = unseenCounts();
    $('grimoire').innerHTML = Object.keys(CARD_INFO).map(Number).sort((a, b) => b - a).map(v => {
        const { name, count, ink, rule } = CARD_INFO[v];
        const pips = Array.from({ length: count }, (_, i) => `<i class="${i < unseen[v] ? 'left' : ''}"></i>`).join('');
        return `<li class="${unseen[v] ? '' : 'gone'}" style="--ink:${ink}" title="${rule}"><b>${v}</b><span>${name}</span>
            <span class="pips" role="img" aria-label="${unseen[v]} of ${count} unseen">${pips}</span></li>`;
    }).join('');

    const list = $('chronicle');
    list.innerHTML = state.logs.map(({ message }) => {
        const heading = message.match(/^=== (.*) ===$/);
        return heading ? `<li class="mark">${escapeHtml(heading[1])}</li>`
            : `<li class="${/ELIMINATED|WINS|wins/.test(message) ? 'loud' : ''}">${escapeHtml(plain(message))}</li>`;
    }).join('');
    list.scrollTop = list.scrollHeight;
}

function renderResult() {
    const over = state.phase === 'game-over';
    const box = $('result');
    const wasHidden = box.hidden;
    box.hidden = state.phase === 'playing';
    if (box.hidden) return;

    const winner = state.players.find(p => p.id === state.roundWinnerId);
    const mineWon = winner?.id === me.playerId;
    $('result-title').textContent = !winner ? 'Nobody wins the round'
        : over ? (mineWon ? 'You win the game' : `${winner.name} wins the game`)
        : mineWon ? 'You win the round' : `${winner.name} wins the round`;

    put($('result-face'), winner ? character(castFor(state.players).get(winner.id)) : '');
    const shown = state.players.filter(p => p.hand);
    const wildBeatsArchmage = winner?.hand?.value === 0;
    $('result-text').textContent = !winner ? 'The highest cards and the cards played both tied.'
        : wildBeatsArchmage ? 'Wild Magic beats the Archmage.'
        : shown.length ? 'The deck ran out. Highest card wins, ties go to the higher total played.'
        : 'Every other wizard is out.';
    $('result-hands').innerHTML = shown.map(p => `<figure class="${p === winner ? 'winner' : ''}">
        ${cardFace(p.hand.value, 'mid')}<figcaption>${escapeHtml(p.name)}</figcaption></figure>`).join('');
    $('result-standings').innerHTML = state.players.filter(p => !p.left).map(p =>
        `<li><span>${escapeHtml(p.name)}</span>${seals(p)}<small>${p.totalWins} ${p.totalWins === 1 ? 'game' : 'games'} won</small></li>`).join('');

    $('next-round-btn').hidden = over || !isHost();
    $('play-again-btn').hidden = !over;
    $('result-hint').textContent = over || isHost() ? '' : `Waiting for ${nameOf(state.hostId)} to deal the next round.`;
    if (wasHidden) box.querySelector('.actions button:not([hidden])')?.focus();
}

// ---------- Input ----------
function init() {
    if (!window.stage3d) {
        installArt();
        $('room').innerHTML = roomArt();
    }
    document.querySelectorAll('.candles').forEach(el => { el.innerHTML = candle(); });
    $('cover-cast').innerHTML = ['toad', 'cat', 'owl', 'fox', 'bat', 'hedgehog'].map(k => `<span class="who">${character(k)}</span>`).join('');
    if (!window.stage3d) fx.start();

    // Cards lean towards the pointer, and the table watches it on our turn
    let pointer = null;
    addEventListener('pointermove', e => {
        if (!pointer) requestAnimationFrame(() => {
            const p = pointer;
            pointer = null;
            if (!state || document.body.classList.contains('my-turn')) lookAt({ x: p.clientX, y: p.clientY });
            const card = p.target.closest?.('.hand-card');
            if (!card || calm.matches) return;
            const r = card.getBoundingClientRect();
            const x = (p.clientX - r.left) / r.width - 0.5, y = (p.clientY - r.top) / r.height - 0.5;
            card.style.setProperty('--rx', `${(-y * 18).toFixed(1)}deg`);
            card.style.setProperty('--ry', `${(x * 22).toFixed(1)}deg`);
            card.style.setProperty('--shine', `${(x * 100 + 50).toFixed(0)}%`);
        });
        pointer = e;
    });
    $('sound-btn').textContent = sound.muted ? 'Sound off' : 'Sound on';
    $('sound-btn').addEventListener('click', () => { $('sound-btn').textContent = sound.toggle() ? 'Sound off' : 'Sound on'; });
    $('game-screen').addEventListener('keydown', e => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.seat[data-target]')) {
            e.preventDefault();
            e.target.click();
        }
    });

    $('create-form').addEventListener('submit', e => {
        e.preventDefault();
        connect(() => send({ type: 'create-room', playerName: $('create-name').value }));
    });
    $('join-form').addEventListener('submit', e => {
        e.preventDefault();
        const roomId = $('room-code').value.trim().toUpperCase();
        if (!roomId) {
            toast('Enter the table code first.');
            $('room-code').focus();
            return;
        }
        connect(() => send({ type: 'join-room', roomId, playerName: $('join-name').value }));
    });
    $('copy-code-btn').addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(state.roomId);
            $('copy-hint').textContent = 'Copied';
        } catch {
            $('copy-hint').textContent = 'Select and copy it by hand';
        }
        setTimeout(() => { $('copy-hint').textContent = 'Click to copy'; }, 2000);
    });
    $('players-list').addEventListener('click', e => {
        const remove = e.target.closest('[data-remove-bot]');
        if (remove) send({ type: 'remove-bot', playerId: remove.dataset.removeBot });
        else if (e.target.closest('[data-add-bot]')) send({ type: 'add-bot' });
    });
    $('start-game-btn').addEventListener('click', () => send({ type: 'start-game' }));
    $('next-round-btn').addEventListener('click', () => send({ type: 'next-round' }));
    $('play-again-btn').addEventListener('click', () => send({ type: 'next-round' }));
    $('leave-room-btn').addEventListener('click', leave);
    $('leave-game-btn').addEventListener('click', leave);
    $('quit-game-btn').addEventListener('click', () => {
        if (confirm('Quit this game? You cannot come back to your seat.')) leave();
    });
    $('notes-btn').addEventListener('click', () => {
        const wide = innerWidth >= 1180;
        const open = $('notes').classList.toggle(wide ? 'closed' : 'open') !== wide;
        $('notes-btn').setAttribute('aria-expanded', open);
        window.stage3d?.resize();
    });

    // The table is redrawn on every update, so listen on containers that stay
    $('game-screen').addEventListener('click', e => {
        const el = e.target.closest('[data-play], [data-target], [data-answer]');
        if (!el) return;
        if (el.dataset.play) {
            playPending = true; // ignore a double click until the server answers
            clickedCard = el.getBoundingClientRect();
            send({ type: 'play-card', cardValue: Number(el.dataset.play) });
            el.classList.add('leaving');
            render();
        } else if (el.dataset.target && prompt?.action === 'guess') {
            guessTarget = el.dataset.target;
            render();
        } else if (el.dataset.target && prompt) {
            answer({ type: 'card-action', action: prompt.action, targetPlayerId: el.dataset.target });
        } else if (el.dataset.answer) {
            answer(JSON.parse(el.dataset.answer));
        }
    });

    const saved = sessionStorage.getItem('gameSession');
    if (saved) {
        me = JSON.parse(saved);
        rejoin();
    }
}

function answer(message) {
    prompt = guessTarget = null;
    send(message);
    render();
}

document.addEventListener('DOMContentLoaded', init);
