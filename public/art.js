// All artwork is drawn here as SVG: the room, the cast, and a painted scene per spell.
// Scenes are <symbol>s placed once in the page and reused, so a card costs one <use>.

// ---------- Small drawing helpers ----------
function seeded(seed) {
    return () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    };
}
const linear = (id, stops, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${
    stops.map(([at, color, opacity = 1]) => `<stop offset="${at}" stop-color="${color}" stop-opacity="${opacity}"/>`).join('')}</linearGradient>`;
const GLOWS = { gold: '#ffd27a', white: '#fff6e0', red: '#ff6a4d', blue: '#7cc4ff', green: '#8dffb0', violet: '#c79bff', orange: '#ff9d4a', teal: '#79f0e0', pink: '#ff8fc7' };
const glow = (x, y, r, color, opacity = 1) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#glow-${color})" opacity="${opacity}"/>`;
const starfield = (seed, n, w, h, color = '#fff') => {
    const rnd = seeded(seed);
    return `<g fill="${color}">${Array.from({ length: n }, () =>
        `<circle cx="${(rnd() * w).toFixed(1)}" cy="${(rnd() * h).toFixed(1)}" r="${(0.3 + rnd() * rnd() * 1.5).toFixed(2)}" opacity="${(0.35 + rnd() * 0.65).toFixed(2)}"/>`).join('')}</g>`;
};
const spark = (x, y, r, color = '#fff') => {
    const k = r * 0.16;
    return `<path fill="${color}" d="M${x} ${y - r}Q${x + k} ${y - k} ${x + r} ${y}Q${x + k} ${y + k} ${x} ${y + r}Q${x - k} ${y + k} ${x - r} ${y}Q${x - k} ${y - k} ${x} ${y - r}Z"/>`;
};
const ridge = (seed, y, height, color, w = 200, bottom = 280, step = 16) => {
    const rnd = seeded(seed);
    let d = `M-5 ${bottom}L-5 ${y}`;
    for (let x = 0; x <= w + step; x += step) d += `L${(x + rnd() * step * 0.5).toFixed(1)} ${(y - rnd() * height).toFixed(1)}`;
    return `<path fill="${color}" d="${d}L${w + 5} ${bottom}Z"/>`;
};
const pines = (seed, y, n, size, color, from = 0, to = 200) => {
    const rnd = seeded(seed);
    return `<g fill="${color}">${Array.from({ length: n }, (_, i) => {
        const x = from + (to - from) * (i + rnd() * 0.8) / n, h = size * (0.6 + rnd() * 0.8), w = h * 0.24;
        return `<path d="M${x} ${y - h}L${x + w * 0.6} ${y - h * 0.62}L${x + w * 0.35} ${y - h * 0.62}L${x + w * 0.85} ${y - h * 0.3}L${x + w * 0.5} ${y - h * 0.3}L${x + w} ${y + 3}H${x - w}L${x - w * 0.5} ${y - h * 0.3}L${x - w * 0.85} ${y - h * 0.3}L${x - w * 0.35} ${y - h * 0.62}L${x - w * 0.6} ${y - h * 0.62}Z"/>`;
    }).join('')}</g>`;
};
// A robed figure seen from afar, feet at x,y, about 112 units tall before scaling
const mage = (x, y, s, robe, rim, orb, flip = 1) => `<g transform="translate(${x} ${y})scale(${s * flip} ${s})">
    <path fill="${robe}" d="M-26 0C-22-26-18-46-10-62C-4-66 4-66 10-62C18-46 22-26 27 0C10 4-10 4-26 0Z"/>
    <path fill="${rim}" opacity=".55" d="M10-62C18-46 22-26 27 0L20 1C17-24 13-44 6-62Z"/>
    <path fill="${robe}" d="M6-58C14-60 22-62 29-58L28-50C20-48 14-46 8-44Z"/>
    <path fill="#e9dcc0" d="M-6-70C-7-56-3-46 1-42C5-46 8-56 7-70Z"/><circle cx="1" cy="-71" r="7" fill="#d9b08a"/>
    <path fill="${robe}" d="M-21-73C-8-79 10-79 22-73C10-69-8-69-21-73Z"/>
    <path fill="${robe}" d="M-12-74C-9-92-8-100-16-112C-4-110 9-96 13-74Z"/><path fill="${rim}" opacity=".6" d="M-16-112C-4-110 9-96 13-74L8-74C5-94-4-106-16-112Z"/>
    <path stroke="#5b3a22" stroke-width="3" stroke-linecap="round" d="M29 2L29-92"/>
    ${orb ? `<circle cx="29" cy="-98" r="20" fill="url(#glow-${orb})"/><circle cx="29" cy="-98" r="5.5" fill="#fff"/>` : ''}</g>`;

// ---------- Card scenes, 200 x 280 ----------
const SCENES = {
    // The Archmage before a dying sun
    10: () => `<rect width="200" height="280" fill="url(#sky-10)"/>${glow(100, 112, 130, 'gold')}
        <circle cx="100" cy="112" r="56" fill="#ffe9b0"/><circle cx="100" cy="112" r="56" fill="url(#sun)"/>
        <g stroke="#ffdf95" stroke-width="1.3" fill="none" opacity=".75"><circle cx="100" cy="112" r="70"/><circle cx="100" cy="112" r="76" stroke-dasharray="2 7"/>
        ${Array.from({ length: 24 }, (_, i) => `<path transform="rotate(${i * 15} 100 112)" d="M100 ${i % 2 ? 31 : 22}V14"/>`).join('')}</g>
        <g fill="#5e1420"><path d="M16 96L42 90L50 100L36 120L24 116Z"/><path d="M160 66L184 62L190 74L176 90L166 82Z"/><path d="M24 172L38 168L42 176L32 186Z"/></g>
        <g fill="#ff9a5a" opacity=".5"><path d="M16 96L42 90L50 100L30 100Z"/><path d="M160 66L184 62L190 74L172 72Z"/></g>
        ${ridge(5, 226, 34, '#5b1522')}${ridge(9, 250, 26, '#350b17')}
        <path fill="#1d060d" d="M40 280C62 250 78 240 100 238C122 240 138 250 160 280Z"/>
        <path fill="#3a0a18" d="M62 246C52 210 66 150 82 130L118 130C134 150 148 210 138 246C112 256 88 256 62 246Z"/>
        <path fill="#7d1a28" d="M82 130C76 170 76 214 82 250L118 250C124 214 124 170 118 130Z"/>
        <path fill="#d9a544" d="M80 134L74 247L79 249L85 134ZM120 134L126 247L121 249L115 134Z"/>
        <path fill="#3a0a18" d="M82 134C60 138 44 128 34 112L40 106C54 118 70 122 88 122ZM118 134C140 138 156 128 166 112L160 106C146 118 130 122 112 122Z"/>
        <path fill="#f4ead4" d="M86 104C82 138 90 168 100 188C110 168 118 138 114 104Z"/><path fill="#cdbb98" d="M100 188C96 160 97 130 100 116C103 130 104 160 100 188Z"/>
        <ellipse cx="100" cy="102" rx="13" ry="11" fill="#c98f68"/><path fill="#2a0711" d="M62 98C82 86 118 86 138 98C118 105 82 105 62 98Z"/>
        <path fill="#2a0711" d="M78 94C84 70 84 48 104 30C104 52 118 72 122 94Z"/><path fill="#d9a544" d="M79 90C92 95 108 95 121 90L122 95C108 100 92 100 78 95Z"/>
        ${spark(101, 74, 7, '#ffd27a')}<g fill="#fff3c4"><ellipse cx="94" cy="103" rx="2.6" ry="1.6"/><ellipse cx="106" cy="103" rx="2.6" ry="1.6"/></g>
        ${glow(33, 106, 26, 'red')}${spark(33, 106, 11)}${glow(167, 106, 26, 'red')}${spark(167, 106, 11)}`,
    // A thief on the rooftops with a stolen star
    9: () => `<rect width="200" height="280" fill="url(#sky-9)"/>${starfield(3, 60, 200, 170)}${glow(132, 84, 100, 'violet', 0.8)}
        <circle cx="132" cy="84" r="50" fill="#f0e2ff"/><g fill="#cdb4e8" opacity=".7"><circle cx="116" cy="70" r="9"/><circle cx="148" cy="96" r="13"/><circle cx="142" cy="60" r="5"/><circle cx="118" cy="104" r="6"/></g>
        <g fill="#4b2f73"><path d="M0 190H22V160L34 142L46 160V190H70V172H96V280H0Z"/><path d="M150 184L170 158L190 184V280H150Z"/></g>
        <g fill="#ffc766"><path d="M29 166h9v11h-9zM78 184h7v9h-7zM166 190h8v11h-8z"/></g>
        <path fill="#1f1235" d="M0 232L66 196L132 232V280H0ZM118 280V236L160 212L205 238V280Z"/><path fill="#36225a" d="M0 232L66 196L132 232L128 238L66 204L0 240Z"/>
        <path stroke="#36225a" stroke-width="1.4" d="M12 250H120M4 264H128M30 238v12M58 250v14M88 238v12M40 264v16M100 250v14"/>
        <path fill="#150b26" d="M60 200C44 192 30 200 14 190C30 180 40 150 62 130C66 116 82 112 90 124C100 130 104 142 100 154L122 150L124 158L100 170C102 184 96 196 90 202Z"/>
        <path fill="#6c3fa0" opacity=".8" d="M14 190C30 180 40 150 62 130C56 156 48 180 32 193C26 194 20 193 14 190Z"/>
        <path fill="#0c0617" d="M66 140C64 122 78 110 90 120C96 128 94 140 88 146C78 150 70 148 66 140Z"/><path fill="#ffe08a" d="M80 131l7-2-1 4zM89 129l5 0-3 4z"/>
        ${glow(132, 152, 34, 'gold')}${spark(132, 152, 17, '#fff4cc')}<path stroke="#ffe08a" stroke-width="1" stroke-dasharray="1 5" fill="none" d="M136 140C150 110 140 96 132 84"/>`,
    // Two minds trading places
    8: () => `<rect width="200" height="280" fill="url(#sky-8)"/>${starfield(8, 40, 200, 280, '#bff')}
        ${glow(100, 130, 100, 'teal', 0.8)}
        <path fill="#07343d" d="M0 280V212C14 206 22 200 20 184C6 168-2 132 14 104C28 80 62 76 76 100C82 112 78 122 82 132L92 150C92 156 86 156 82 158C84 164 82 168 80 172C82 184 74 190 58 188C54 200 66 222 88 236L92 280Z"/>
        <path fill="#b9582c" d="M200 280V212C186 206 178 200 180 184C194 168 202 132 186 104C172 80 138 76 124 100C118 112 122 122 118 132L108 150C108 156 114 156 118 158C116 164 118 168 120 172C118 184 126 190 142 188C146 200 134 222 112 236L108 280Z"/>
        <path fill="#0f6673" d="M14 104C28 80 62 76 76 100C60 90 34 94 24 118C16 138 18 160 26 178C8 164 0 132 14 104Z"/>
        <path fill="#f09a55" d="M186 104C172 80 138 76 124 100C140 90 166 94 176 118C184 138 182 160 174 178C192 164 200 132 186 104Z"/>
        <path stroke="#ffcf9a" stroke-width="2" fill="none" d="M66 130q-6-4-12 0"/><path stroke="#5c2208" stroke-width="2" fill="none" d="M134 130q6-4 12 0"/>
        ${glow(46, 124, 30, 'orange')}${glow(154, 124, 30, 'teal')}${spark(46, 122, 12, '#ffe2bd')}${spark(154, 122, 12, '#d8fffa')}
        <g fill="none" stroke-linecap="round"><path stroke="#ffb877" stroke-width="5" d="M50 96C70 36 130 36 150 88"/><path stroke="#fff" stroke-width="1.5" d="M50 96C70 36 130 36 150 88"/>
        <path stroke="#79f0e0" stroke-width="5" d="M150 78C128 16 72 16 50 84" opacity=".9"/><path stroke="#fff" stroke-width="1.5" d="M150 78C128 16 72 16 50 84"/></g>
        ${spark(100, 50, 9)}${spark(98, 32, 6)}${spark(78, 58, 4)}${spark(124, 30, 4)}`,
    // Every hand torn into the storm
    7: () => {
        const rnd = seeded(77);
        const arms = Array.from({ length: 5 }, (_, k) => {
            let d = '';
            for (let i = 0; i <= 60; i++) {
                const a = k * 1.2566 + i * 0.13, r = 6 + i * 2.7;
                d += `${i ? 'L' : 'M'}${(100 + r * Math.cos(a)).toFixed(1)} ${(132 + r * Math.sin(a) * 0.8).toFixed(1)}`;
            }
            return `<path d="${d}" stroke="${['#ff7a3c', '#ffb95c', '#d9367a', '#ff945a', '#8b2a8e'][k]}" stroke-width="${10 + k * 2}" opacity=".55"/><path d="${d}" stroke="#ffe7b8" stroke-width="1.2" opacity=".7"/>`;
        }).join('');
        const cards = Array.from({ length: 11 }, (_, i) => {
            const a = i * 2.399, r = 34 + i * 9, s = 0.45 + i * 0.075;
            return `<g transform="translate(${(100 + r * Math.cos(a)).toFixed(1)} ${(134 + r * Math.sin(a) * 0.95).toFixed(1)})rotate(${(rnd() * 360).toFixed(0)})scale(${s.toFixed(2)})">
                <rect x="-13" y="-18" width="26" height="36" rx="3" fill="${i % 3 ? '#f6e8c6' : '#7c1f2b'}" stroke="#2b0b18" stroke-width="1.5"/>${spark(0, 0, 9, i % 3 ? ['#b3541e', '#245a86', '#5a4a8a', '#2d6040'][i % 4] : '#e8b65c')}</g>`;
        }).join('');
        return `<rect width="200" height="280" fill="url(#sky-7)"/><g fill="none" stroke-linecap="round">${arms}</g>${glow(100, 132, 62, 'white')}${cards}
            ${ridge(4, 262, 18, '#24081d')}${mage(100, 278, 0.42, '#160412', '#ff945a', '')}`;
    },
    // A glass the size of a mountain, running backwards
    6: () => `<rect width="200" height="280" fill="url(#sky-6)"/>${starfield(12, 70, 200, 130)}${glow(100, 140, 120, 'gold', 0.7)}
        <path fill="#9c6320" d="M0 214C40 196 70 208 110 200C150 192 176 204 200 196V280H0Z"/><path fill="#6d3f14" d="M0 240C50 222 90 244 130 230C160 220 186 230 200 226V280H0Z"/>
        <path fill="#fff" opacity=".12" d="M60 62C60 110 92 122 92 142C92 162 60 176 60 224H140C140 176 108 162 108 142C108 122 140 110 140 62Z"/>
        <path fill="#ffd27a" d="M68 84C86 78 112 90 132 82C128 108 104 118 101 138C98 118 72 108 68 84Z"/><path fill="#fff1c2" opacity=".7" d="M68 84C86 78 112 90 132 82L131 88C112 96 88 84 69 90Z"/>
        <path fill="#e2a23f" d="M66 222C74 196 90 188 100 186C110 188 126 196 134 222Z"/>
        <path stroke="#fff1c2" stroke-width="2.5" stroke-dasharray="2 5" d="M100 186V140"/>
        <g fill="none" stroke="#fff3d2" stroke-width="2.5"><path d="M60 62C60 110 92 122 92 142C92 162 60 176 60 224"/><path d="M140 62C140 110 108 122 108 142C108 162 140 176 140 224"/></g>
        <path stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none" opacity=".7" d="M69 70C70 92 80 106 88 116"/>
        <g fill="#5a3010"><rect x="46" y="48" width="108" height="14" rx="4"/><rect x="46" y="224" width="108" height="14" rx="4"/></g><g fill="#c98a35"><rect x="46" y="48" width="108" height="5" rx="2.5"/><rect x="46" y="224" width="108" height="5" rx="2.5"/><path d="M50 62h6v162h-6zM144 62h6v162h-6z"/></g>
        <g fill="none" stroke="#ffe3a3" stroke-width="1.6" opacity=".85"><path d="M176 190C196 140 188 80 150 40M150 40l14 2M150 40l1 14"/><path d="M24 90C6 140 12 196 46 236M46 236l-13-4M46 236l1-14"/></g>
        ${mage(28, 262, 0.36, '#2d1607', '#ffca6e', '')}`,
    // Strings from above
    5: () => `<rect width="200" height="280" fill="url(#sky-5)"/>
        <path fill="url(#beam)" d="M78 0L122 0L178 262H22Z"/>
        <g fill="#4b1330"><path d="M0 0H200V22C180 40 160 40 150 24C140 42 118 42 108 26C98 42 74 42 64 26C52 42 32 40 26 24C18 36 8 38 0 32Z"/><path d="M0 20C18 90 20 180 8 280H0ZM200 20C182 90 180 180 192 280H200Z"/></g>
        <g fill="#8e2a55"><path d="M0 0H200V14C180 30 160 30 150 16C140 32 118 32 108 18C98 32 74 32 64 18C52 32 32 30 26 16C18 28 8 28 0 24Z"/></g>
        <g fill="#1c0a16"><path d="M10 40C30 30 58 36 74 52C82 60 78 68 70 64L56 58C64 70 62 80 56 78C52 76 50 66 44 62C48 74 44 84 39 82C34 80 36 66 30 62C32 72 28 78 24 76C18 72 20 58 10 56Z"/><path d="M190 40C170 30 142 36 126 52C118 60 122 68 130 64L144 58C136 70 138 80 144 78C148 76 150 66 156 62C152 74 156 84 161 82C166 80 164 66 170 62C168 72 172 78 176 76C182 72 180 58 190 56Z"/></g>
        <g fill="#7a3a5c" opacity=".7"><path d="M10 40C30 30 58 36 74 52C56 42 34 40 10 46ZM190 40C170 30 142 36 126 52C144 42 166 40 190 46Z"/></g>
        <g stroke="#ffd9ec" stroke-width="1" opacity=".9"><path d="M57 78L62 176M40 82L84 214M72 64L94 128M128 64L106 128M143 78L142 156M160 82L118 214"/></g>
        <ellipse cx="100" cy="254" rx="76" ry="14" fill="#2b0d1e"/><ellipse cx="100" cy="250" rx="70" ry="11" fill="#c98a6a" opacity=".55"/>
        <path fill="#6d2a86" d="M80 162H120L130 216C112 222 88 222 70 216Z"/><path fill="#8f43ab" d="M80 162H94L90 219C82 219 76 218 70 216Z"/>
        <g stroke="#d9a878" stroke-width="7" stroke-linecap="round" fill="none"><path d="M82 168L64 178M118 168L142 158M88 218L84 246M112 218L118 246"/></g>
        <g fill="#8a5a33"><circle cx="62" cy="178" r="6"/><circle cx="143" cy="157" r="6"/><path d="M74 244h16v7H74zM110 244h16v7h-16z"/></g>
        <circle cx="100" cy="144" r="19" fill="#e6bd8c"/><path fill="#c48f5c" d="M100 163a19 19 0 0 1-19-19c6 10 28 14 38 0a19 19 0 0 1-19 19Z" opacity=".5"/>
        <g fill="#2b0d1e"><circle cx="93" cy="143" r="3"/><circle cx="107" cy="143" r="3"/></g><path stroke="#2b0d1e" stroke-width="1.6" fill="none" d="M92 153q8 5 16 0M92 153v5M108 153v5"/><circle cx="100" cy="148" r="2.6" fill="#c4452f"/>
        <path fill="#4a1b60" d="M72 134C88 126 112 126 128 134C112 140 88 140 72 134Z"/><path fill="#4a1b60" d="M83 131C88 112 90 104 106 92C106 106 114 118 117 131Z"/>${spark(101, 120, 5, '#ffd27a')}`,
    // One small light the forest cannot reach
    4: () => `<rect width="200" height="280" fill="url(#sky-4)"/>${starfield(21, 40, 200, 110, '#dfffe9')}
        ${pines(3, 170, 12, 92, '#0d3a2c')}${pines(6, 204, 9, 110, '#08281f')}${glow(100, 188, 120, 'green', 0.75)}
        <g fill="#ff5a3c">${[[22, 186], [31, 187], [170, 176], [178, 178], [12, 132], [19, 133], [182, 132], [188, 131]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="2.4" ry="1.6"/>`).join('')}</g>
        <path fill="#0a2419" d="M0 236C50 222 150 222 200 236V280H0Z"/><ellipse cx="100" cy="240" rx="72" ry="13" fill="#2f8a57" opacity=".65"/>
        ${mage(94, 244, 0.86, '#14523a', '#b5ffd0', 'green')}
        <path fill="url(#dome)" d="M28 240A72 88 0 0 1 172 240A72 13 0 0 1 28 240Z"/>
        <g fill="none" stroke="#c9ffdb"><path stroke-width="2.5" d="M28 240A72 88 0 0 1 172 240"/><path stroke-width=".9" opacity=".7" d="M52 246A48 92 0 0 1 100 152A48 92 0 0 1 148 246M34 206C70 216 130 216 166 206M52 176C80 184 120 184 148 176"/></g>
        <g fill="none" stroke="#eafff1" stroke-width="1.7" stroke-linecap="round"><path d="M40 210l5-8 5 8M43 207h5M66 178v9M62 180l8 5M130 178l6 8M136 178l-6 8M152 204v10M148 206l8 6M96 160h8M100 156v9"/></g>
        <path stroke="#eafff1" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7" d="M44 190C52 172 62 164 72 158"/>`,
    // Beams meeting over the gorge
    3: () => `<rect width="200" height="280" fill="url(#sky-3)"/>${starfield(14, 45, 200, 140)}
        <g fill="#26344f" opacity=".9"><ellipse cx="40" cy="42" rx="60" ry="17"/><ellipse cx="150" cy="30" rx="66" ry="19"/><ellipse cx="100" cy="54" rx="50" ry="12"/></g>
        ${ridge(31, 176, 46, '#22324e')}${ridge(17, 206, 34, '#182339')}${glow(100, 132, 86, 'white', 0.9)}
        <path fill="#0b1120" d="M0 280V206C18 200 44 200 62 206C66 226 58 250 66 280ZM200 280V206C182 200 156 200 138 206C134 226 142 250 134 280Z"/>
        <path fill="#34507d" d="M0 206C18 200 44 200 62 206L61 212C42 206 18 206 0 212Z"/><path fill="#7d3b34" d="M200 206C182 200 156 200 138 206L139 212C158 206 182 206 200 212Z"/>
        ${mage(26, 206, 0.8, '#17305c', '#8fd0ff', 'blue')}${mage(174, 206, 0.8, '#5c1c17', '#ffb08a', 'red', -1)}
        <g fill="none" stroke-linecap="round" stroke-linejoin="round"><path stroke="#4aa8ff" stroke-width="9" opacity=".55" d="M50 128L68 120L78 138L100 131"/><path stroke="#d6efff" stroke-width="3" d="M50 128L68 120L78 138L100 131"/>
        <path stroke="#ff5a3c" stroke-width="9" opacity=".55" d="M150 128L134 141L120 121L100 131"/><path stroke="#ffe3d6" stroke-width="3" d="M150 128L134 141L120 121L100 131"/>
        <path stroke="#fff" stroke-width="1.3" d="M100 131L92 98L100 84M100 131L112 166L106 188M100 131L82 158M100 131L120 100"/></g>
        ${spark(100, 131, 32)}${glow(100, 131, 30, 'gold')}`,
    // An eye opening in the sky over the lake
    2: () => `<rect width="200" height="280" fill="url(#sky-2)"/>${starfield(41, 90, 200, 180)}${glow(100, 98, 118, 'blue', 0.85)}
        <g stroke="#bfe6ff" stroke-width="1.6" stroke-linecap="round" opacity=".85">${Array.from({ length: 15 }, (_, i) => `<path transform="rotate(${-77 + i * 11} 100 118)" d="M100 ${i % 2 ? 44 : 50}V${i % 2 ? 22 : 38}"/>`).join('')}</g>
        <path fill="#eaf6ff" d="M14 100C44 52 156 52 186 100C156 146 44 146 14 100Z"/><path fill="#9fc6e6" d="M14 100C44 52 156 52 186 100C156 70 44 70 14 100Z"/>
        <circle cx="100" cy="99" r="34" fill="#164a8c"/><circle cx="100" cy="99" r="34" fill="url(#iris)"/>
        <g stroke="#bfe6ff" stroke-width="1" opacity=".7">${Array.from({ length: 28 }, (_, i) => `<path transform="rotate(${i * 12.86} 100 99)" d="M100 83V69"/>`).join('')}</g>
        <circle cx="100" cy="99" r="15" fill="#041229"/>${spark(100, 99, 13, '#fff3c9')}<circle cx="112" cy="84" r="5" fill="#fff"/>
        <path fill="none" stroke="#0d2b55" stroke-width="3.5" d="M14 100C44 52 156 52 186 100"/><path fill="none" stroke="#0d2b55" stroke-width="1.5" d="M26 84C56 42 144 42 174 84"/>
        ${ridge(23, 204, 44, '#0f2f58')}${ridge(29, 214, 24, '#0a2141')}
        <path fill="#143f70" d="M0 212H200V280H0Z"/><g fill="#cfeaff"><ellipse cx="100" cy="226" rx="34" ry="2.4" opacity=".9"/><ellipse cx="102" cy="236" rx="24" ry="2" opacity=".7"/><ellipse cx="98" cy="246" rx="15" ry="1.8" opacity=".55"/><ellipse cx="101" cy="257" rx="8" ry="1.5" opacity=".4"/></g>
        <path fill="#04101f" d="M0 280V252C24 246 44 252 58 262C62 270 60 276 62 280Z"/>${mage(28, 258, 0.42, '#04101f', '#7cc4ff', 'gold')}`,
    // Hands around a crystal ball
    1: () => `<rect width="200" height="280" fill="url(#sky-1)"/>
        <g fill="none" stroke="#a884e8" opacity=".35" stroke-width="12" stroke-linecap="round"><path d="M-10 60C40 30 70 80 120 50S190 40 214 70"/><path d="M-10 110C30 92 60 130 100 100"/></g>
        ${glow(100, 130, 118, 'violet')}<circle cx="100" cy="126" r="62" fill="#24104a"/><circle cx="100" cy="126" r="62" fill="url(#ball)"/>
        <g fill="none" stroke-linecap="round"><path stroke="#e9c9ff" stroke-width="8" opacity=".4" d="M56 146C76 120 92 166 114 138S140 116 150 130"/><path stroke="#ff9ed8" stroke-width="5" opacity=".45" d="M62 110C80 96 98 122 120 102"/></g>
        <path fill="#fff" d="M66 126C82 104 118 104 134 126C118 146 82 146 66 126Z"/><circle cx="100" cy="125" r="13" fill="#7a3fd0"/><circle cx="100" cy="125" r="6" fill="#16072e"/><circle cx="105" cy="120" r="2.6" fill="#fff"/>
        <path fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".75" d="M56 102C62 84 76 74 88 71"/><circle cx="52" cy="114" r="2.6" fill="#fff" opacity=".8"/>
        <path fill="#7a4d1c" d="M58 186C80 196 120 196 142 186L154 220H46Z"/><path fill="#d9a544" d="M58 186C80 196 120 196 142 186L144 193C120 204 80 204 56 193Z"/><path fill="#d9a544" d="M46 214H154V221H46Z"/>
        <g fill="#8d6bb5"><path d="M-4 280C-4 236 6 208 24 190C30 170 30 152 38 140C44 134 50 140 48 150L45 168C52 156 58 150 64 154C68 158 62 166 58 174C66 166 72 168 72 174C72 180 62 186 58 194C66 190 70 194 68 200C62 212 50 218 44 230C40 250 40 266 42 280Z"/><path d="M204 280C204 236 194 208 176 190C170 170 170 152 162 140C156 134 150 140 152 150L155 168C148 156 142 150 136 154C132 158 138 166 142 174C134 166 128 168 128 174C128 180 138 186 142 194C134 190 130 194 132 200C138 212 150 218 156 230C160 250 160 266 158 280Z"/></g>
        <g fill="#2f1658"><path d="M-4 280V228C12 224 34 232 46 246L48 280ZM204 280V228C188 224 166 232 154 246L152 280Z"/></g><g stroke="#d9a544" stroke-width="3" fill="none"><path d="M-4 230C12 226 34 234 46 248M204 230C188 226 166 234 154 248"/></g>
        ${spark(30, 50, 9, '#f3dcff')}${spark(168, 38, 12, '#f3dcff')}${spark(150, 66, 5)}${spark(52, 30, 5)}`,
    // Something let out of a book
    0: () => {
        const hues = ['#ff5f6d', '#ffa34d', '#ffe66d', '#6dffa0', '#5fd0ff', '#b57aff'];
        return `<rect width="200" height="280" fill="url(#sky-0)"/>${starfield(55, 80, 200, 220)}
            <g fill="none" stroke-linecap="round">${hues.map((c, i) => `<path stroke="${c}" stroke-width="8" opacity=".85" d="M${88 + i * 5} 206C${40 + i * 24} 160 ${150 - i * 22} 130 ${22 + i * 32} ${44 + Math.abs(i - 2.5) * 9}"/>
                <path stroke="#fff" stroke-width="1.4" opacity=".8" d="M${88 + i * 5} 206C${40 + i * 24} 160 ${150 - i * 22} 130 ${22 + i * 32} ${44 + Math.abs(i - 2.5) * 9}"/>`).join('')}</g>
            ${glow(100, 200, 84, 'white')}${hues.map((c, i) => spark(22 + i * 32, 40 + Math.abs(i - 2.5) * 9, 15, c) + spark(22 + i * 32, 40 + Math.abs(i - 2.5) * 9, 7)).join('')}
            <path fill="#3a2340" d="M14 224C46 208 80 212 100 226C120 212 154 208 186 224L192 262C156 248 122 252 100 266C78 252 44 248 8 262Z"/>
            <path fill="#fff3d6" d="M20 218C50 204 82 208 100 222V256C82 242 48 240 16 252Z"/><path fill="#e6d3ac" d="M180 218C150 204 118 208 100 222V256C118 242 152 240 184 252Z"/>
            <g stroke="#9b7f5a" stroke-width="1.4" fill="none"><path d="M30 224C50 216 74 218 90 228M28 232C50 224 74 226 90 236M26 240C50 232 74 234 90 244M170 224C150 216 126 218 110 228M172 232C150 224 126 226 110 236M174 240C150 232 126 234 110 244"/></g>
            ${spark(100, 206, 26)}${spark(60, 120, 6)}${spark(142, 104, 7)}${spark(108, 84, 5)}${spark(38, 158, 5)}${spark(168, 150, 5)}`;
    }
};
const SKIES = {
    10: ['#3a0820', '#a3222a', '#f08a3c', '#5b1522'], 9: ['#140a2e', '#3b2266', '#8a5bb5', '#241340'], 8: ['#041d2b', '#0c5462', '#1f8d8f', '#062430'],
    7: ['#2a0a35', '#8e1f55', '#e0602e', '#2a0a20'], 6: ['#1c1238', '#7a3a4a', '#e8a24a', '#7a4a18'], 5: ['#1a0714', '#5a1b3c', '#8e3a5a', '#1f0a18'],
    4: ['#04140f', '#0d3b30', '#1f6a4c', '#06180f'], 3: ['#0a1022', '#1e2d4d', '#5a6f9a', '#0b1120'], 2: ['#050f26', '#12386e', '#3f86c4', '#0a2141'],
    1: ['#130726', '#3b1c72', '#6a3aa8', '#1a0a33'], 0: ['#05030d', '#171030', '#33204f', '#0a0616']
};

// ---------- The cast, 200 x 220. The table hides everything below the chest. ----------
const eye = (x, y, r, iris, pupil = 'round') => `<g class="eye" style="transform-origin:${x}px ${y}px"><circle cx="${x}" cy="${y}" r="${r}" fill="${iris}" stroke="#1a1118" stroke-width="2.5"/>
    <g class="pupil">${pupil === 'slit' ? `<ellipse cx="${x}" cy="${y}" rx="${r * 0.28}" ry="${r * 0.8}" fill="#120a12"/>` : pupil === 'bar' ? `<rect x="${x - r * 0.62}" y="${y - r * 0.3}" width="${r * 1.24}" height="${r * 0.6}" rx="${r * 0.3}" fill="#120a12"/>` : `<circle cx="${x}" cy="${y}" r="${r * 0.58}" fill="#120a12"/>`}
    <circle cx="${x + r * 0.28}" cy="${y - r * 0.34}" r="${r * 0.22}" fill="#fff"/></g></g>`;
const robe = (color, dark, trim) => `<path fill="${color}" d="M22 226C26 178 56 160 100 160C144 160 174 178 178 226Z"/><path fill="${dark}" d="M22 226C26 190 44 172 66 165C52 184 48 204 50 226ZM178 226C174 190 156 172 134 165C148 184 152 204 150 226Z"/>
    <path fill="${trim}" d="M74 162L100 206L126 162L134 165L100 222L66 165Z"/><circle cx="100" cy="206" r="7" fill="#ffe08a" stroke="#6b4312" stroke-width="2"/>`;
// Pointed hat whose brim centre is x,y
const hat = (x, y, s, color, dark, band, charm, tip = 1) => `<g transform="translate(${x} ${y})scale(${s * tip} ${s})">
    <path fill="${color}" stroke="#1a1118" stroke-width="2.5" stroke-linejoin="round" d="M-40 0C-30-26-24-50 4-70C14-77 30-76 40-66C28-66 22-58 24-48C28-32 34-16 41 0Z"/>
    <path fill="${dark}" d="M16-60C22-68 32-70 40-66C28-66 22-58 24-48C28-32 34-16 41 0L22 0C20-20 12-40 16-60Z"/>
    <path fill="${band}" d="M-39-3C-14 6 16 6 40-3L36-15C16-7-12-7-34-15Z"/>
    <ellipse cx="0" cy="2" rx="66" ry="11" fill="${color}" stroke="#1a1118" stroke-width="2.5"/><path fill="${dark}" d="M-64 3C-40 15 40 15 64 3C50 12 20 13 0 13C-20 13-50 12-64 3Z"/>${charm}</g>`;
const CAST = {
    cat: {
        hat: s => hat(100, 78, s, '#5b2f8f', '#3b1c63', '#e0b04a', '<path fill="#ffe08a" d="M-4-46a13 13 0 1 0 12 18a10 10 0 1 1-12-18Z"/>'),
        body: `${robe('#4a2a78', '#2e1850', '#e0b04a')}<g stroke="#1a1118" stroke-width="2.5" stroke-linejoin="round"><path fill="#35324a" d="M50 104L38 46L82 76ZM150 104L162 46L118 76Z"/><path fill="#c77f98" stroke="none" d="M52 92L46 60L70 78ZM148 92L154 60L130 78Z"/>
            <path fill="#35324a" d="M46 116C46 88 68 74 100 74C132 74 154 88 154 116C154 146 132 164 100 164C68 164 46 146 46 116Z"/></g><path fill="#4b4766" d="M72 138C72 124 86 122 100 130C114 122 128 124 128 138C128 152 114 158 100 158C86 158 72 152 72 138Z"/>`,
        face: `${eye(76, 116, 14, '#ffc53d', 'slit')}${eye(124, 116, 14, '#ffc53d', 'slit')}<path fill="#e88aa0" d="M93 130H107L100 138Z"/><path class="mouth" stroke="#1a1118" stroke-width="2.5" fill="none" stroke-linecap="round" d="M100 138V142M100 142C96 150 86 149 84 144M100 142C104 150 114 149 116 144"/>
            <g stroke="#cfc8e6" stroke-width="1.6" stroke-linecap="round"><path d="M66 136L34 130M66 141L34 144M134 136L166 130M134 141L166 144"/></g>`
    },
    toad: {
        hat: s => hat(100, 74, s * 0.72, '#7a5a2a', '#573d18', '#9fd05a', '<path fill="#7fbf3f" stroke="#2f5a1a" stroke-width="2" d="M-6-12C-24-20-30-34-22-46C-8-40-2-28-6-12ZM-6-12C2-26 16-30 26-26C22-14 10-8-6-12Z"/>'),
        body: `${robe('#6a4b22', '#473014', '#9fd05a')}<g stroke="#1a1118" stroke-width="2.5"><circle cx="58" cy="90" r="25" fill="#6f9f45"/><circle cx="142" cy="90" r="25" fill="#6f9f45"/>
            <path fill="#7fb04e" d="M30 128C30 98 62 84 100 84C138 84 170 98 170 128C170 156 138 170 100 170C62 170 30 156 30 128Z"/></g><path fill="#d4dd94" d="M44 140C60 152 140 152 156 140C150 160 126 168 100 168C74 168 50 160 44 140Z"/>
            <g fill="#557f30"><circle cx="44" cy="122" r="5"/><circle cx="54" cy="112" r="3.5"/><circle cx="158" cy="120" r="5"/><circle cx="148" cy="110" r="3"/><circle cx="108" cy="102" r="4"/><circle cx="90" cy="98" r="3"/></g>`,
        face: `${eye(58, 88, 17, '#f2c14e', 'bar')}${eye(142, 88, 17, '#f2c14e', 'bar')}<path class="mouth" stroke="#1a1118" stroke-width="3" fill="none" stroke-linecap="round" d="M44 136C70 150 130 150 156 136"/><g fill="#1a1118"><circle cx="93" cy="118" r="2"/><circle cx="107" cy="118" r="2"/></g>`
    },
    fox: {
        hat: s => hat(100, 80, s, '#1f7a78', '#0f5150', '#f2e2b8', '<path fill="#e2553a" stroke="#7d2415" stroke-width="1.5" d="M20-8C40-20 58-46 52-72C34-60 18-36 20-8Z"/><path stroke="#7d2415" stroke-width="1.5" d="M22-10C34-30 44-48 51-68"/>', -1),
        body: `${robe('#1b6362', '#0d4140', '#f2e2b8')}<g stroke="#1a1118" stroke-width="2.5" stroke-linejoin="round"><path fill="#d9692b" d="M48 106L30 34L84 78ZM152 106L170 34L116 78Z"/><path fill="#3a1d18" stroke="none" d="M48 88L38 52L66 76ZM152 88L162 52L134 76Z"/>
            <path fill="#e67a33" d="M40 112C44 84 70 74 100 74C130 74 156 84 160 112C156 134 124 166 100 172C76 166 44 134 40 112Z"/></g><path fill="#fff1dc" d="M42 118C60 116 78 124 88 140L100 146L112 140C122 124 140 116 158 118C150 138 122 164 100 170C78 164 50 138 42 118Z"/>`,
        face: `${eye(74, 110, 12, '#a5e06a', 'slit')}${eye(126, 110, 12, '#a5e06a', 'slit')}<g stroke="#7a3410" stroke-width="4" stroke-linecap="round"><path d="M60 94L84 98M140 94L116 98"/></g><ellipse cx="100" cy="146" rx="9" ry="6.5" fill="#1a1118"/><ellipse cx="97" cy="144" rx="3" ry="1.6" fill="#fff" opacity=".7"/>
            <path class="mouth" stroke="#1a1118" stroke-width="2.5" fill="none" stroke-linecap="round" d="M100 152C104 160 116 158 124 148"/>`
    },
    owl: {
        hat: s => hat(100, 72, s, '#26407f', '#152756', '#dfe6f5', `${spark(-14, -26, 8, '#ffe08a')}${spark(6, -44, 6, '#ffe08a')}${spark(12, -22, 5, '#ffe08a')}`),
        body: `${robe('#2a3f78', '#182650', '#dfe6f5')}<g stroke="#1a1118" stroke-width="2.5" stroke-linejoin="round"><path fill="#7a5433" d="M44 100L30 58L74 76ZM156 100L170 58L126 76Z"/><path fill="#936a42" d="M40 118C40 86 64 72 100 72C136 72 160 86 160 118C160 150 134 168 100 168C66 168 40 150 40 118Z"/></g>
            <g fill="#e9d2a4"><circle cx="72" cy="112" r="29"/><circle cx="128" cy="112" r="29"/></g><g fill="none" stroke="#b08a58" stroke-width="2"><path d="M80 152q6 6 12 0M94 156q6 6 12 0M108 152q6 6 12 0M66 146q6 5 12 1M122 147q6 4 12-1"/></g>`,
        face: `${eye(72, 112, 19, '#ffb52e')}${eye(128, 112, 19, '#ffb52e')}<g fill="none" stroke="#d9b25a" stroke-width="3.5"><circle cx="72" cy="112" r="25"/><circle cx="128" cy="112" r="25"/><path d="M96 106q4-4 8 0"/></g><path fill="#e08a2c" stroke="#1a1118" stroke-width="2" stroke-linejoin="round" d="M91 122H109L100 146Z"/>
            <g stroke="#5a3a1e" stroke-width="5" stroke-linecap="round"><path d="M48 86L88 96M152 86L112 96"/></g>`
    },
    bat: {
        hat: s => hat(100, 82, s, '#2b2233', '#150f1b', '#b04a6a', '<path fill="#e8e4f5" d="M-2-48a14 14 0 1 0 14 19a11 11 0 1 1-14-19Z"/>', -1),
        body: `<path fill="#1c1322" stroke="#1a1118" stroke-width="2" d="M6 226L18 132L52 168H148L182 132L194 226Z"/><path fill="#7a2648" d="M16 214L24 150L56 176L62 226ZM184 214L176 150L144 176L138 226Z"/>${robe('#31233d', '#1e1427', '#b04a6a')}
            <g stroke="#1a1118" stroke-width="2.5" stroke-linejoin="round"><path fill="#6d5470" d="M52 112C30 84 14 46 22 24C46 34 74 56 84 84ZM148 112C170 84 186 46 178 24C154 34 126 56 116 84Z"/><path fill="#c98aa5" stroke="none" d="M52 96C38 76 28 54 30 38C46 46 64 62 72 82ZM148 96C162 76 172 54 170 38C154 46 136 62 128 82Z"/>
            <path fill="#836788" d="M50 118C50 92 70 78 100 78C130 78 150 92 150 118C150 146 130 164 100 164C70 164 50 146 50 118Z"/></g><path fill="#a98bab" d="M78 140C78 128 90 126 100 126C110 126 122 128 122 140C122 152 112 158 100 158C88 158 78 152 78 140Z"/>`,
        face: `${eye(77, 114, 13, '#ff8fb0')}${eye(123, 114, 13, '#ff8fb0')}<path fill="#4a2f45" d="M91 134C94 128 98 131 100 133C102 131 106 128 109 134C108 140 104 140 100 138C96 140 92 140 91 134Z"/><path class="mouth" stroke="#1a1118" stroke-width="2.5" fill="none" stroke-linecap="round" d="M84 146C92 152 108 152 116 146"/><path fill="#fff" stroke="#1a1118" stroke-width="1" d="M89 148L92 157L95 150ZM111 148L108 157L105 150Z"/>
            <g stroke="#2b1c2e" stroke-width="3" stroke-linecap="round"><path d="M62 101L66 96M138 101L134 96M66 98L72 94M134 98L128 94"/></g>`
    },
    hedgehog: {
        hat: s => hat(100, 76, s * 0.82, '#b5342a', '#7d1c17', '#f3e4bd', '<path fill="#8f5fc4" stroke="#4d2f75" stroke-width="1.5" d="M-22-10C-34-14-36-28-30-34L-24-29L-19-37L-14-29L-8-33C-4-24-10-12-22-10Z"/><path fill="#5f9a3f" d="M-26-9C-24-2-14-2-12-9Z"/>'),
        body: `${robe('#8c2f27', '#5e1a16', '#f3e4bd')}<g stroke="#1a1118" stroke-width="2" stroke-linejoin="round"><path fill="#5d4330" d="M30 150L12 142L28 130L8 116L28 108L12 90L32 88L22 66L44 70L42 48L60 60L66 40L80 56H120L134 40L140 60L158 48L156 70L178 66L168 88L188 90L172 108L192 116L172 130L188 142L170 150L160 168H40Z"/>
            <path fill="#8a6848" stroke="none" d="M42 146L28 138L42 128L28 114L46 106L34 92L52 90L50 72L70 78H130L150 72L148 90L166 92L154 106L172 114L158 128L172 138L158 146L148 164H52Z"/>
            <path fill="#f2dcb6" d="M52 122C52 96 72 82 100 82C128 82 148 96 148 122C148 148 128 166 100 166C72 166 52 148 52 122Z"/></g><g fill="#eeb39a" opacity=".8"><circle cx="66" cy="136" r="9"/><circle cx="134" cy="136" r="9"/></g>`,
        face: `${eye(78, 116, 10, '#5a3418')}${eye(122, 116, 10, '#5a3418')}<g fill="none" stroke="#8a8f9c" stroke-width="3"><circle cx="78" cy="116" r="15"/><circle cx="122" cy="116" r="15"/><path d="M93 113q7-5 14 0"/></g><circle cx="100" cy="134" r="8" fill="#1a1118"/><circle cx="97" cy="131" r="2.4" fill="#fff"/>
            <path class="mouth" fill="none" stroke="#1a1118" stroke-width="2.5" stroke-linecap="round" d="M88 150Q100 159 112 150"/><g fill="#fff" stroke="#b9a582" stroke-width="1.5"><path d="M98 144C88 140 74 144 68 154C80 158 94 154 98 144ZM102 144C112 140 126 144 132 154C120 158 106 154 102 144Z"/></g>`
    },
    hare: {
        hat: s => hat(100, 80, s, '#3c6ea8', '#234a7a', '#ffd98a', `${spark(-10, -30, 9, '#fff3c9')}`),
        body: `${robe('#35608f', '#1f3e63', '#ffd98a')}<g stroke="#1a1118" stroke-width="2.5"><path fill="#c9a27a" d="M54 100C30 70 20 26 36 4C58 20 74 60 78 88ZM146 100C170 70 180 26 164 4C142 20 126 60 122 88Z"/><path fill="#e8b7a5" stroke="none" d="M54 84C40 60 34 34 40 20C54 34 64 60 68 82ZM146 84C160 60 166 34 160 20C146 34 136 60 132 82Z"/>
            <path fill="#d8b48c" d="M50 118C50 90 70 76 100 76C130 76 150 90 150 118C150 150 128 166 100 166C72 166 50 150 50 118Z"/></g><path fill="#fff3e0" d="M74 142C74 130 88 128 100 134C112 128 126 130 126 142C126 156 112 162 100 162C88 162 74 156 74 142Z"/>`,
        face: `${eye(75, 114, 13, '#7a4a26')}${eye(125, 114, 13, '#7a4a26')}<path fill="#e88a8a" d="M93 132H107L100 140Z"/><path class="mouth" stroke="#1a1118" stroke-width="2.5" fill="none" stroke-linecap="round" d="M100 140V146M100 146C94 151 88 150 86 146M100 146C106 151 112 150 114 146"/><path fill="#fff" stroke="#1a1118" stroke-width="1.5" d="M95 149H105V158H95ZM100 149V158"/>`
    },
    badger: {
        hat: s => hat(100, 78, s, '#3f7a3f', '#245224', '#c98a35', '<rect x="-12" y="-16" width="18" height="15" rx="2" fill="none" stroke="#ffe08a" stroke-width="4"/>', -1),
        body: `${robe('#3b6a39', '#224321', '#c98a35')}<g stroke="#1a1118" stroke-width="2.5"><circle cx="50" cy="86" r="16" fill="#2a2730"/><circle cx="150" cy="86" r="16" fill="#2a2730"/><path fill="#f1ede2" d="M46 118C46 90 68 74 100 74C132 74 154 90 154 118C154 142 124 168 100 172C76 168 46 142 46 118Z"/></g>
            <path fill="#2a2730" d="M62 82C74 78 86 78 90 84C94 104 90 128 84 146C70 140 56 130 52 116C52 102 54 90 62 82ZM138 82C126 78 114 78 110 84C106 104 110 128 116 146C130 140 144 130 148 116C148 102 146 90 138 82Z"/>`,
        face: `${eye(76, 114, 11, '#d9c9a0')}${eye(124, 114, 11, '#d9c9a0')}<ellipse cx="100" cy="148" rx="11" ry="8" fill="#1a1118"/><ellipse cx="96" cy="145" rx="3.5" ry="2" fill="#fff" opacity=".7"/><path class="mouth" stroke="#1a1118" stroke-width="2.5" fill="none" stroke-linecap="round" d="M88 160C94 165 106 165 112 160"/>`
    }
};
const character = kind => `<svg class="character" viewBox="0 0 200 220" aria-hidden="true"><g class="breathe">${CAST[kind].body}<g class="face">${CAST[kind].face}</g>${CAST[kind].hat(1)}</g></svg>`;
const leftHat = kind => `<svg class="left-hat" viewBox="20 0 160 100" aria-hidden="true">${CAST[kind].hat(0.95)}</svg>`;

// Bots have a fixed face; people get the others first
const BOT_FACES = { Grimalkin: 'cat', 'Old Nettle': 'toad', Hexley: 'fox', Quillon: 'owl', Vesper: 'bat', Thistlewick: 'hedgehog' };
function castFor(players) {
    const taken = new Map(players.filter(p => p.isBot).map(p => [p.id, BOT_FACES[p.name] ?? 'owl']));
    const free = ['hare', 'badger', ...Object.values(BOT_FACES)].filter(k => ![...taken.values()].includes(k));
    players.filter(p => !p.isBot).forEach(p => taken.set(p.id, free.shift()));
    return taken;
}

// ---------- The room ----------
function roomArt() {
    const rnd = seeded(2024);
    const spines = ['#7a2b2b', '#2f5570', '#4d6b3a', '#8a6a2c', '#5a3a6e', '#93532a', '#33404f', '#6e2f4a'];
    const books = (x, y, width) => {
        let out = '', at = x;
        while (at < x + width - 14) {
            const w = 9 + rnd() * 14, h = 48 + rnd() * 30, c = spines[Math.floor(rnd() * spines.length)], lean = rnd() < 0.12 ? 9 : 0;
            out += `<g transform="rotate(${lean} ${at} ${y})"><rect x="${at.toFixed(1)}" y="${(y - h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${c}"/><rect x="${at.toFixed(1)}" y="${(y - h).toFixed(1)}" width="2.5" height="${h.toFixed(1)}" fill="#fff" opacity=".12"/><path stroke="#e0b862" stroke-width="1.6" opacity=".7" d="M${at + 2} ${y - h + 9}h${w - 4}M${at + 2} ${y - 11}h${w - 4}"/></g>`;
            at += w + 1 + (lean ? 12 : 0) + (rnd() < 0.08 ? 16 : 0);
        }
        return out;
    };
    const flask = (x, y, s, color) => `<g transform="translate(${x} ${y})scale(${s})"><circle cy="-20" r="46" fill="url(#glow-${color})" opacity=".55"/><path fill="#cfe6e6" opacity=".25" d="M-7-62H7V-40C22-34 24-4 14 0H-14C-24-4-22-34-7-40Z"/><path fill="${GLOWS[color]}" opacity=".85" d="M-18-24C-6-20 8-28 18-23C20-10 18-2 13-1H-13C-18-2-20-10-18-24Z"/><rect x="-6" y="-70" width="12" height="11" rx="2" fill="#8a5a30"/><path stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".6" d="M-13-28C-15-20-14-10-12-6"/></g>`;
    const shelf = (x, y, w) => `<rect x="${x}" y="${y}" width="${w}" height="12" fill="#5e3a20"/><rect x="${x}" y="${y}" width="${w}" height="3" fill="#9a6836"/><path fill="#3a2112" d="M${x + 24} ${y + 12}h12l-12 22zM${x + w - 24} ${y + 12}h-12l12 22z"/>`;
    const stones = Array.from({ length: 120 }, () => {
        const x = Math.floor(rnd() * 27) * 62 - 20, y = Math.floor(rnd() * 13) * 44;
        return `<rect x="${x + (y / 44 % 2) * 31}" y="${y}" width="58" height="40" rx="5" fill="${rnd() < 0.5 ? '#fff' : '#000'}" opacity="${(0.02 + rnd() * 0.05).toFixed(3)}"/>`;
    }).join('');
    return `<svg class="room-art" viewBox="0 0 1600 560" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
        <rect width="1600" height="560" fill="url(#wall)"/>${stones}
        <circle cx="800" cy="230" r="560" fill="url(#glow-blue)" opacity=".22"/>
        <path fill="#1c1218" d="M566 560V220C566 90 670 8 800 8S1034 90 1034 220V560Z"/><path fill="#6a4a3a" d="M566 560V220C566 90 670 8 800 8S1034 90 1034 220V560H1014V222C1014 104 920 28 800 28S586 104 586 222V560Z"/>
        <g><path fill="url(#night)" d="M590 560V222C590 108 684 32 800 32S1010 108 1010 222V560Z"/>
            <svg x="590" y="32" width="420" height="528" viewBox="0 0 420 528">${starfield(91, 150, 420, 330)}<circle cx="292" cy="112" r="170" fill="url(#glow-white)" opacity=".55"/><circle cx="292" cy="112" r="50" fill="#fdf3d8"/><g fill="#e0cfa6" opacity=".7"><circle cx="276" cy="98" r="9"/><circle cx="306" cy="122" r="13"/><circle cx="304" cy="88" r="6"/><circle cx="276" cy="132" r="6"/></g>
            <g class="clouds" fill="#5a6ea8" opacity=".45"><path d="M-60 170q20-26 50-14q16-26 48-10q34-12 44 16q24 0 26 16H-60zM240 210q18-22 44-12q18-20 42-6q30-8 38 14q18 0 20 12H236z"/></g>
            ${ridge(61, 330, 90, '#1b2a52', 420, 528, 40)}<g fill="#0f1a38"><path d="M60 330V250L74 226L88 250V280H104V262H122V220L138 190L154 220V262H172V280H188V244L200 224L212 244V360H60Z"/></g><g fill="#ffcf6b"><path d="M134 232h8v13h-8zM70 262h7v10h-7zM197 256h6v9h-6zM110 288h6v9h-6z"/></g>${ridge(71, 372, 40, '#0b1430', 420, 528, 30)}</svg></g>
        <g stroke="#3a261c" stroke-width="9" fill="none"><path d="M800 30V560M590 214H1010M590 392H1010"/></g>
        ${shelf(40, 150, 420)}${books(56, 150, 210)}${flask(304, 150, 1, 'green')}${flask(362, 150, 0.8, 'pink')}${flask(418, 150, 1.05, 'blue')}
        ${shelf(20, 306, 440)}${flask(62, 306, 1.05, 'orange')}${books(108, 306, 180)}<g transform="translate(340 306)"><path fill="#e8dcc0" d="M-26-22C-26-46-12-56 4-56S34-46 34-24C34-14 28-12 26-2H-10C-12-12-26-10-26-22Z"/><path fill="#2a1a1c" d="M-14-30a8 9 0 1 0 .1 0M12-30a8 9 0 1 0 .1 0M0-16l-4 8h8z"/><path stroke="#2a1a1c" stroke-width="2" d="M0-2v-6M8-2v-6M16-2v-6"/></g>${books(388, 306, 66)}
        ${shelf(1140, 150, 420)}${flask(1180, 150, 1, 'violet')}${books(1216, 150, 200)}${flask(1452, 150, 0.85, 'teal')}${flask(1514, 150, 1.05, 'red')}
        ${shelf(1140, 306, 440)}${books(1156, 306, 130)}<g transform="translate(1346 306)"><path fill="#7a4d1c" d="M-22 0H22L14-14H-14Z"/><circle cy="-42" r="32" fill="url(#ball)"/><circle cy="-42" r="32" fill="#7cc4ff" opacity=".18"/><path stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none" opacity=".7" d="M-20-50C-17-60-9-66-2-67"/></g>${books(1402, 306, 170)}
        <g stroke="#5a4326" stroke-width="2"><path d="M500 0V84M1100 0V84"/></g>${[500, 1100].map(x => `<g transform="translate(${x} 84)"><circle cy="34" r="150" fill="url(#glow-orange)" class="flicker"/><path fill="#3a2a18" d="M-20 8L0-8L20 8L24 14H-24ZM-22 62H22V70H-22Z"/><path fill="#ffce6b" opacity=".85" d="M-18 14H18V62H-18Z"/><path fill="#fff4cf" class="flame" d="M0 24C10 38 8 54 0 56C-8 54-10 38 0 24Z"/><path stroke="#3a2a18" stroke-width="3" d="M-18 14V62M18 14V62M0 14V24"/></g>`).join('')}
        <rect width="1600" height="560" fill="url(#room-shade)"/></svg>`;
}
const candle = () => `<svg class="candle" viewBox="0 0 80 150" aria-hidden="true"><circle class="flicker" cx="40" cy="36" r="40" fill="url(#glow-orange)"/><path fill="#f2e3bf" d="M26 62C30 58 50 58 54 62V128H26Z"/><path fill="#d8c18f" d="M44 60C50 60 53 61 54 62V128H44Z"/><path fill="#fff6dc" d="M26 62C30 58 50 58 54 62C54 78 50 70 48 84C46 74 42 76 40 70C36 82 32 74 30 92C28 84 26 80 26 62Z"/><path stroke="#3a261c" stroke-width="2.5" d="M40 60V50"/><path class="flame" fill="#ffb03c" d="M40 14C54 34 51 52 40 54C29 52 26 34 40 14Z"/><path class="flame" fill="#fff6cf" d="M40 30C46 40 45 51 40 52C35 51 34 40 40 30Z"/><path fill="#a8772f" d="M12 126H68L60 142H20Z"/><path fill="#e0b862" d="M12 126H68L66 131H14Z"/></svg>`;

const backArt = `<rect width="200" height="280" fill="url(#back)"/><g fill="none" stroke="#e8b65c"><rect x="14" y="14" width="172" height="252" rx="8" stroke-width="2.5"/><rect x="20" y="20" width="160" height="240" rx="5" stroke-width="1"/>
    <circle cx="100" cy="140" r="58" stroke-width="2"/><circle cx="100" cy="140" r="50" stroke-width="1"/><circle cx="100" cy="140" r="30" stroke-width="1.5"/>${Array.from({ length: 16 }, (_, i) => `<path transform="rotate(${i * 22.5} 100 140)" d="M100 90V${i % 2 ? 100 : 108}"/>`).join('')}
    <path stroke-width="1.5" d="M20 58C44 58 58 44 58 20M180 58C156 58 142 44 142 20M20 222C44 222 58 236 58 260M180 222C156 222 142 236 142 260"/></g>${glow(100, 140, 40, 'gold', 0.6)}${spark(100, 140, 27, '#ffe08a')}
    <path fill="#ffe08a" d="M100 38a13 13 0 1 0 11 19a10 10 0 1 1-11-19ZM100 242a13 13 0 1 1 11-19a10 10 0 1 0-11 19Z"/>${[[36, 36], [164, 36], [36, 244], [164, 244]].map(([x, y]) => spark(x, y, 9, '#ffe08a')).join('')}`;

function installArt() {
    const defs = document.createElement('div');
    defs.className = 'art-defs';
    defs.innerHTML = `<svg width="0" height="0" aria-hidden="true"><defs>
        ${Object.entries(GLOWS).map(([id, c]) => `<radialGradient id="glow-${id}"><stop offset="0" stop-color="${c}"/><stop offset=".35" stop-color="${c}" stop-opacity=".5"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('')}
        ${Object.entries(SKIES).map(([v, [a, b, c, d]]) => linear(`sky-${v}`, [[0, a], [0.4, b], [0.72, c], [1, d]])).join('')}
        <radialGradient id="sun"><stop offset="0" stop-color="#fff9e0"/><stop offset=".7" stop-color="#ffd27a"/><stop offset="1" stop-color="#ff9d4a"/></radialGradient>
        <radialGradient id="iris"><stop offset=".3" stop-color="#0a2a5a"/><stop offset=".75" stop-color="#3fa0ea"/><stop offset="1" stop-color="#0d3b75"/></radialGradient>
        <radialGradient id="ball" cx=".4" cy=".35"><stop offset="0" stop-color="#e6c9ff" stop-opacity=".9"/><stop offset=".5" stop-color="#8a4fd8" stop-opacity=".75"/><stop offset="1" stop-color="#2a1058"/></radialGradient>
        <radialGradient id="dome" cy=".9" r=".9"><stop offset=".3" stop-color="#8dffb0" stop-opacity=".05"/><stop offset="1" stop-color="#8dffb0" stop-opacity=".5"/></radialGradient>
        ${linear('beam', [[0, '#ffe7c4', 0.75], [1, '#ffd9b0', 0.12]])}${linear('back', [[0, '#8a2333'], [0.5, '#5c1428'], [1, '#3a0c1e']])}
        ${linear('wall', [[0, '#2c1e2c'], [0.6, '#4a2f2c'], [1, '#3a221e']])}${linear('night', [[0, '#0a1233'], [0.6, '#27407e'], [1, '#5a6fa8']])}
        <radialGradient id="room-shade" cx=".5" cy=".6" r=".75"><stop offset=".35" stop-color="#120a10" stop-opacity="0"/><stop offset="1" stop-color="#120a10" stop-opacity=".85"/></radialGradient>
        ${Object.entries(SCENES).map(([v, draw]) => `<symbol id="scene-${v}" viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">${draw()}</symbol>`).join('')}
        <symbol id="scene-back" viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">${backArt}</symbol></defs></svg>`;
    document.body.prepend(defs);
}
