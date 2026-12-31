// Card reference. The paintings are in art.js.
const CARD_INFO = {
    10: { name: 'Archmage Supreme', count: 1, ink: '#8c2626', glow: '#ff6a4d', rule: 'If this is ever played, you are out.' },
    9: { name: 'Spell Thief', count: 1, ink: '#4b3a5e', glow: '#c79bff', rule: 'Swap hands with whoever holds the Archmage.' },
    8: { name: 'Mind Swap', count: 1, ink: '#1d5c66', glow: '#79f0e0', rule: 'Trade hands with another wizard.' },
    7: { name: 'Chaos Shuffle', count: 1, ink: '#ad4f1b', glow: '#ff9d4a', rule: 'All hands go back in the deck. Everyone redraws.' },
    6: { name: 'Time Reversal', count: 1, ink: '#80651b', glow: '#ffd27a', rule: 'Look at the face-down card. You may swap it with yours.' },
    5: { name: 'Puppet Master', count: 2, ink: '#7b2f52', glow: '#ff8fc7', rule: 'Force a wizard to play their card, with no effect.' },
    4: { name: 'Magic Ward', count: 2, ink: '#2d6040', glow: '#8dffb0', rule: 'You are protected until your next turn.' },
    3: { name: 'Power Duel', count: 3, ink: '#3a4a5c', glow: '#7cc4ff', rule: 'Compare hands with a wizard. The lower card is out.' },
    2: { name: 'Mystic Vision', count: 3, ink: '#245a86', glow: '#7cc4ff', rule: 'Look at the top card. Leave it, or send it to the bottom.' },
    1: { name: 'Mind Reader', count: 5, ink: '#5a4a8a', glow: '#c79bff', rule: 'Name a wizard\u2019s card. If you are right, they are out.' },
    0: { name: 'Wild Magic', count: 1, ink: '#25221e', glow: '#fff6e0', rule: 'Lowest card, unless the Archmage is held at the end. Then it wins.' }
};

const scene = id => `<svg class="scene" viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><use href="#scene-${id}"/></svg>`;

// size: 'full' (hand, spotlight), 'mid' (table), 'mini' (played rows)
function cardFace(value, size = 'full') {
    const { name, ink, rule } = CARD_INFO[value];
    return `<span class="card ${size}" style="--ink:${ink}" ${size === 'full' ? '' : `role="img" aria-label="${value}, ${name}" title="${value} ${name}: ${rule}"`}>
        ${scene(value)}<b class="gem">${value}</b>${size === 'full' ? `<span class="card-text"><i>${name}</i><span>${rule}</span></span><span class="foil"></span>` : ''}</span>`;
}

const cardBack = (size = 'mid') => `<span class="card back ${size}" role="img" aria-label="Hidden card">${scene('back')}</span>`;
