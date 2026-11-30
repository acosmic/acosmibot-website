const test = require('node:test');
const assert = require('node:assert/strict');
const { inflateSync } = require('node:zlib');

process.env.RENDER_SHARED_SECRET = 'render-card-test-secret';

const {
  run,
  isAllowedDataDragonAssetUrl,
  LOL_RENDER_LIMITS,
  compactLolText,
  isAllowedWowIconUrl,
  wowIconFallbackUrl,
} = require('./index.js');

function aiStatusPayload(overrides = {}) {
  return {
    card: 'ai-status',
    guildName: 'Acosmibot',
    status: 'enabled',
    statusLabel: 'Operational',
    statusDetail: 'AI is ready for this server.',
    tierName: 'Max',
    monthlyReset: 'Sep 1, 2026',
    accessLabel: 'Complimentary',
    accessTerm: 'Permanent',
    usage: [
      { key: 'chat-daily', label: 'Chat Today', used: 2, limit: 200, detail: 'used today', locked: false },
      { key: 'chat-monthly', label: 'Chat This Month', used: 1312, limit: 3000, detail: 'this month', locked: false },
      { key: 'images', label: 'Images Generated', used: 98, limit: 100, detail: 'generated', locked: false },
      { key: 'analysis', label: 'Image Analysis', used: 121, limit: 200, detail: 'analyses', locked: false },
      { key: 'image-search', label: 'Image Search', used: 16, limit: 100, detail: 'searches', locked: false },
      { key: 'summary', label: 'Channel Summary', used: 2, limit: 300, detail: 'summaries', locked: false },
    ],
    guildCreditImages: 0,
    personalCreditImages: 0,
    serverCredits: 0,
    ambientAvailable: true,
    ambientRepliesEnabled: true,
    ambientImagesEnabled: true,
    personalityName: 'Acosmibot',
    personalityTraits: '',
    personalityTemporary: false,
    customPersonalityLocked: false,
    ...overrides,
  };
}

async function render(payload) {
  const context = { log: { error() {} } };
  await run(context, {
    headers: { 'x-render-key': process.env.RENDER_SHARED_SECRET },
    body: JSON.stringify(payload),
  });
  return context.res;
}

function pngDimensions(buffer) {
  assert.ok(Buffer.isBuffer(buffer));
  assert.equal(buffer.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

function rgbaPixels(buffer) {
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  const bitDepth = buffer[24];
  const colorType = buffer[25];
  assert.equal(bitDepth, 8, 'expected an 8-bit PNG');
  assert.equal(colorType, 6, 'expected RGBA output');

  const chunks = [];
  let offset = 8;
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    if (type === 'IDAT') chunks.push(buffer.subarray(offset + 8, offset + 8 + length));
    offset += length + 12;
  }

  const source = inflateSync(Buffer.concat(chunks));
  const stride = width * 4;
  const pixels = Buffer.alloc(stride * height);
  let sourceOffset = 0;

  const paeth = (left, up, upperLeft) => {
    const estimate = left + up - upperLeft;
    const leftDistance = Math.abs(estimate - left);
    const upDistance = Math.abs(estimate - up);
    const upperLeftDistance = Math.abs(estimate - upperLeft);
    if (leftDistance <= upDistance && leftDistance <= upperLeftDistance) return left;
    return upDistance <= upperLeftDistance ? up : upperLeft;
  };

  for (let y = 0; y < height; y += 1) {
    const filter = source[sourceOffset];
    sourceOffset += 1;
    const rowOffset = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const raw = source[sourceOffset + x];
      const left = x >= 4 ? pixels[rowOffset + x - 4] : 0;
      const up = y > 0 ? pixels[rowOffset - stride + x] : 0;
      const upperLeft = y > 0 && x >= 4 ? pixels[rowOffset - stride + x - 4] : 0;
      const predictor =
        filter === 0 ? 0
          : filter === 1 ? left
            : filter === 2 ? up
              : filter === 3 ? Math.floor((left + up) / 2)
                : filter === 4 ? paeth(left, up, upperLeft)
                  : assert.fail(`unsupported PNG filter ${filter}`);
      pixels[rowOffset + x] = (raw + predictor) & 0xff;
    }
    sourceOffset += stride;
  }

  return {
    alphaAt(x, y) {
      return pixels[y * stride + x * 4 + 3];
    },
  };
}

test('renders the portrait AI status ledger with bundled assets', async () => {
  const response = await render(aiStatusPayload());

  assert.equal(response.status, 200);
  assert.equal(response.headers['Content-Type'], 'image/png');
  assert.equal(response.isRaw, true);
  assert.deepEqual(pngDimensions(response.body), { width: 1086, height: 1448 });
  const pixels = rgbaPixels(response.body);
  assert.equal(pixels.alphaAt(0, 0), 0, 'the exterior corner should be transparent');
  assert.equal(pixels.alphaAt(0, 724), 0, 'the exterior side should be transparent');
  assert.equal(pixels.alphaAt(543, 724), 255, 'the card interior should stay opaque');
});

test('renders not-configured and locked states without changing the canvas', async () => {
  const response = await render(
    aiStatusPayload({
      guildName: 'A Server Name Long Enough To Exercise Truncation',
      status: 'not-configured',
      statusLabel: 'Setup Required',
      statusDetail: 'A server manager can configure AI from the Acosmibot dashboard.',
      usage: aiStatusPayload().usage.map((item) => ({ ...item, locked: true })),
      serverCredits: 123456789012,
      ambientAvailable: false,
      personalityName: 'A Very Long Custom Personality Name',
    }),
  );

  assert.equal(response.status, 200);
  assert.deepEqual(pngDimensions(response.body), { width: 1086, height: 1448 });
});

function lolParticipant(index, overrides = {}) {
  const blue = index < 5;
  return {
    riotId: `Pilot ${index + 1}#NA${index + 1}`,
    teamSide: blue ? 'blue' : 'red',
    championId: 100 + index,
    championName: `Champion ${index + 1}`,
    role: ['top', 'jungle', 'middle', 'bottom', 'support'][index % 5],
    level: 18 - (index % 4),
    summonerSpellIds: [4, 14],
    kills: index + 1,
    deaths: index % 5,
    assists: index + 3,
    cs: 120 + index * 9,
    gold: 8000 + index * 900,
    damage: 10000 + index * 1300,
    items: Array.from({ length: 7 }, (_, slot) => ({
      itemId: 1000 + index * 7 + slot,
      itemName: `Item ${index + 1}-${slot + 1}`,
    })),
    ...overrides,
  };
}

function lolBase(card, overrides = {}) {
  return {
    card,
    riotId: 'Orbit Ledger#NA1',
    platform: 'NA1',
    dataDragonVersion: '16.18.1',
    ...overrides,
  };
}

function lolMatchPayload(overrides = {}) {
  return lolBase('lol-match', {
    matchSuffix: 'A1B2C3D4',
    queueLabel: 'Ranked Solo/Duo',
    durationSeconds: 1872,
    patch: '16.18',
    teams: [
      { side: 'blue', result: 'victory', kills: 26, deaths: 18, assists: 57, gold: 62400, towers: 8, dragons: 3, heralds: 1, barons: 1, inhibitors: 1 },
      { side: 'red', result: 'defeat', kills: 18, deaths: 26, assists: 32, gold: 55300, towers: 2, dragons: 1, heralds: 0, barons: 0, inhibitors: 0 },
    ],
    participants: Array.from({ length: 10 }, (_, index) => lolParticipant(index)),
    ...overrides,
  });
}

function lolCardFixtures() {
  const player = lolParticipant(0, { damageTaken: 12345, visionScore: 39, summonerSpellIds: [], runeIds: [] });
  return [
    lolBase('lol-profile', {
      level: 212,
      soloDuo: { status: 'ranked', tier: 'GOLD', division: 'II', leaguePoints: 64, wins: 22, losses: 17 },
      flex: { status: 'unranked' },
      mastery: [],
    }),
    lolBase('lol-history', {
      matches: [{ result: 'victory', relativeTime: '18 minutes ago', durationSeconds: 1872, queueLabel: 'Ranked Solo/Duo', championName: 'Aurora', role: 'middle', kills: 8, deaths: 2, assists: 11, cs: 208, csPerMin: 6.7 }],
    }),
    lolMatchPayload({ participants: Array.from({ length: 10 }, (_, index) => lolParticipant(index, { championId: undefined, summonerSpellIds: [], items: [] })) }),
    lolBase('lol-player', {
      matchSuffix: 'A1B2C3D4', queueLabel: 'Ranked Solo/Duo', durationSeconds: 1872, patch: '16.18', result: 'victory',
      player,
      derived: { killParticipation: 0.73, csPerMin: 6.7, goldPerMin: 421.4, teamDamageShare: 0.29 },
    }),
    lolBase('lol-timeline', {
      matchSuffix: 'A1B2C3D4', queueLabel: 'Ranked Solo/Duo', durationSeconds: 1872, status: 'available',
      leadFrames: [{ minute: 0, blueGold: 2500, redGold: 2500 }, { minute: 15, blueGold: 26000, redGold: 24200 }],
      events: [{ timestampSeconds: 641, type: 'dragon', side: 'blue', summary: 'Blue team secured the first dragon.' }],
    }),
  ];
}

test('renders every League field-report family at 1200x675 without remote assets', async () => {
  for (const fixture of lolCardFixtures()) {
    const response = await render(fixture);
    assert.equal(response.status, 200, fixture.card);
    assert.equal(response.headers['Content-Type'], 'image/png');
    assert.deepEqual(pngDimensions(response.body), { width: 1200, height: 675 });
    const pixels = rgbaPixels(response.body);
    assert.equal(pixels.alphaAt(10, 10), 255, `${fixture.card} header is opaque`);
    assert.equal(pixels.alphaAt(600, 660), 255, `${fixture.card} footer is opaque`);
  }
});

test('renders complete factual fields with explicit placeholders when static assets are unavailable', async () => {
  const response = await render(lolMatchPayload({
    dataDragonVersion: null,
    participants: Array.from({ length: 10 }, (_, index) => lolParticipant(index)),
  }));
  assert.equal(response.status, 200);
  assert.deepEqual(pngDimensions(response.body), { width: 1200, height: 675 });
});

test('keeps Unicode truncation and named-or-descriptive raster fallbacks safe', async () => {
  assert.equal(compactLolText('123456789012345😀', 15), '12345678901234…', 'must not retain a split surrogate');
  assert.equal(compactLolText('Signal🚀#NA1', 32), 'Signal🚀#NA1');

  const originalFetch = global.fetch;
  global.fetch = async (url) => {
    const path = String(url);
    if (path.endsWith('/champion.json')) {
      return new Response(JSON.stringify({ data: { Ahri: { key: '103', id: 'Ahri', name: 'Ahri' } } }), { headers: { 'content-type': 'application/json' } });
    }
    if (path.endsWith('/summoner.json')) {
      return new Response(JSON.stringify({ data: { Flash: { key: '4', name: 'Flash', image: { full: 'SummonerFlash.png' } } } }), { headers: { 'content-type': 'application/json' } });
    }
    if (path.endsWith('/runesReforged.json')) {
      return new Response(JSON.stringify([{ slots: [{ runes: [{ id: 8005, name: 'Press the Attack', icon: 'perk-images/Styles/Precision/PressTheAttack/PressTheAttack.png' }] }] }]), { headers: { 'content-type': 'application/json' } });
    }
    return new Response('', { status: 404, headers: { 'content-type': 'text/plain' } });
  };
  try {
    const player = lolParticipant(0, {
      championId: 103,
      championName: 'Ahri',
      summonerSpellIds: [4],
      runeIds: [8005],
      damageTaken: 12345,
      visionScore: 39,
      items: [{ itemId: 1001, itemName: 'Boots of Speed' }],
    });
    const response = await render(lolBase('lol-player', {
      dataDragonVersion: '16.19.0',
      matchSuffix: 'A1B2C3D4', queueLabel: 'Ranked Solo/Duo', durationSeconds: 1872, patch: '16.18', result: 'victory',
      player,
      derived: {},
    }));
    assert.equal(response.status, 200, 'catalog display names remain usable when image fetches fail');
    assert.deepEqual(pngDimensions(response.body), { width: 1200, height: 675 });
  } finally {
    global.fetch = originalFetch;
  }
});

test('rejects malformed League discriminators, hostile identifiers, and bounded-shape violations', async () => {
  const invalids = [
    lolBase('lol-unknown'),
    lolBase('lol-profile', { level: 1, profileIconId: 0, soloDuo: { status: 'unranked' }, flex: { status: 'unranked' }, mastery: [] }),
    lolBase('lol-profile', { level: 1, soloDuo: { status: 'unranked' }, flex: { status: 'unranked' }, mastery: [{ championId: '../secret', championName: 'Nope', level: 1, points: 2 }] }),
    lolMatchPayload({ participants: [lolParticipant(0, { summonerSpellIds: [0] })] }),
    lolBase('lol-history', { matches: Array.from({ length: 11 }, () => ({})) }),
    lolMatchPayload({ participants: Array.from({ length: 11 }, (_, index) => lolParticipant(index)) }),
    lolBase('lol-timeline', { matchSuffix: 'A1B2C3D4', queueLabel: 'Ranked', durationSeconds: 12, status: 'available', leadFrames: [], events: [{ timestampSeconds: Infinity, type: 'dragon', side: 'blue', summary: 'No.' }] }),
  ];
  for (const payload of invalids) {
    const response = await render(payload);
    assert.equal(response.status, 400);
    assert.equal(response.body, 'Invalid League card payload');
  }
});

test('accepts Core-compatible Riot IDs and only exact Data Dragon asset URLs', async () => {
  const coreCompatible = lolBase('lol-profile', {
    riotId: 'Lumen/Signal!#éβ3',
    level: 1,
    soloDuo: { status: 'unranked' },
    flex: { status: 'unranked' },
    mastery: [],
  });
  const response = await render(coreCompatible);
  assert.equal(response.status, 200, 'Core game names are not limited to a punctuation whitelist');

  assert.equal(isAllowedDataDragonAssetUrl('https://ddragon.leagueoflegends.com/cdn/16.18.1/img/champion/Ahri.png'), true);
  [
    'http://ddragon.leagueoflegends.com/cdn/16.18.1/img/champion/Ahri.png',
    'https://ddragon.leagueoflegends.com.evil.test/cdn/16.18.1/img/champion/Ahri.png',
    'https://attacker@ddragon.leagueoflegends.com/cdn/16.18.1/img/champion/Ahri.png',
    'https://ddragon.leagueoflegends.com:443/cdn/16.18.1/img/champion/Ahri.png',
    'https://ddragon.leagueoflegends.com/cdn/16.18.1/img/champion/Ahri.png?target=internal',
    'https://ddragon.leagueoflegends.com/cdn/16.18.1/img/champion/%2e%2e.png',
  ].forEach((url) => assert.equal(isAllowedDataDragonAssetUrl(url), false, url));
  assert.equal(LOL_RENDER_LIMITS.assetConcurrency, 6);
  assert.equal(LOL_RENDER_LIMITS.maxCatalogBytes, 768 * 1024);
});

test('full scoreboard spike deduplicates bounded Data Dragon assets and stays within six concurrent fetches', async () => {
  const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL5eAAAAABJRU5ErkJggg==', 'base64');
  const originalFetch = global.fetch;
  let active = 0;
  let maxActive = 0;
  let requests = 0;
  global.fetch = async (url) => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    requests += 1;
    await new Promise(resolve => setTimeout(resolve, 3));
    active -= 1;
    const path = String(url);
    if (path.endsWith('/champion.json')) {
      return new Response(JSON.stringify({ data: Object.fromEntries(Array.from({ length: 10 }, (_, index) => [
        `Champion${index + 1}`, { key: String(100 + index), id: `Champion${index + 1}` },
      ])) }), { headers: { 'content-type': 'application/json' } });
    }
    if (path.endsWith('/summoner.json')) {
      return new Response(JSON.stringify({ data: {
        Flash: { key: '4', image: { full: 'SummonerFlash.png' } },
        Ignite: { key: '14', image: { full: 'SummonerDot.png' } },
      } }), { headers: { 'content-type': 'application/json' } });
    }
    if (path.endsWith('/runesReforged.json')) return new Response('[]', { headers: { 'content-type': 'application/json' } });
    return new Response(tinyPng, { headers: { 'content-type': 'image/png', 'content-length': String(tinyPng.length) } });
  };
  try {
    const startedAt = performance.now();
    const response = await render(lolMatchPayload());
    const elapsedMs = performance.now() - startedAt;
    assert.equal(response.status, 200);
    assert.deepEqual(pngDimensions(response.body), { width: 1200, height: 675 });
    assert.ok(maxActive <= 6, `saw ${maxActive} concurrent Data Dragon fetches`);
    assert.ok(requests <= 86, `expected deduplicated workload, got ${requests} requests`);
    assert.ok(elapsedMs < 2500, `full fixture took ${elapsedMs.toFixed(1)}ms`);
  } finally {
    global.fetch = originalFetch;
  }
});

test('asset catalog and image failures preserve factual card output through explicit visual fallback', async () => {
  const originalFetch = global.fetch;
  global.fetch = async (url) => {
    const path = String(url);
    if (path.endsWith('/summoner.json') || path.endsWith('/runesReforged.json')) {
      return new Response('not an image', { headers: { 'content-type': 'text/plain' } });
    }
    return { ok: true, redirected: true, headers: new Headers({ 'content-type': 'image/png' }), arrayBuffer: async () => new ArrayBuffer(0) };
  };
  try {
    const response = await render(lolMatchPayload({ dataDragonVersion: '16.18.2', participants: [lolParticipant(0)] }));
    assert.equal(response.status, 200);
    assert.deepEqual(pngDimensions(response.body), { width: 1200, height: 675 });
  } finally {
    global.fetch = originalFetch;
  }
});

test('caps catalog streams even when Content-Length lies and never calls arrayBuffer', async () => {
  const originalFetch = global.fetch;
  let streamReads = 0;
  global.fetch = async () => ({
    ok: true,
    redirected: false,
    headers: new Headers({ 'content-type': 'application/json', 'content-length': '1' }),
    body: new ReadableStream({
      start(controller) {
        streamReads += 1;
        controller.enqueue(new Uint8Array(800 * 1024));
      },
    }),
    arrayBuffer: async () => assert.fail('bounded catalog reads must use the response stream'),
  });
  try {
    const response = await render(lolMatchPayload({ dataDragonVersion: '16.18.3', participants: [lolParticipant(0)] }));
    assert.equal(response.status, 200);
    assert.ok(streamReads >= 1, 'catalog stream was attempted');
  } finally {
    global.fetch = originalFetch;
  }
});

test('counts warm cached images against the per-render aggregate byte cap', async () => {
  const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL5eAAAAABJRU5ErkJggg==', 'base64');
  const paddedPng = Buffer.concat([tinyPng, Buffer.alloc(350 * 1024 - tinyPng.length)]);
  const originalFetch = global.fetch;
  let assetRequests = 0;
  const cacheFixture = lolMatchPayload({
    dataDragonVersion: '16.19.7',
    participants: [
      lolParticipant(0, { championId: undefined, summonerSpellIds: [], items: Array.from({ length: 7 }, (_, index) => ({ itemId: 7000 + index, itemName: `Cache item ${index}` })) }),
      lolParticipant(1, { championId: undefined, summonerSpellIds: [], items: Array.from({ length: 2 }, (_, index) => ({ itemId: 7100 + index, itemName: `Cache item ${index}` })) }),
    ],
  });
  global.fetch = async () => {
    assetRequests += 1;
    return new Response(paddedPng, { headers: { 'content-type': 'image/png', 'content-length': String(paddedPng.length) } });
  };
  try {
    await render(cacheFixture);
    await render(cacheFixture);
    const afterSecondRender = assetRequests;
    await render(cacheFixture);
    assert.equal(afterSecondRender, 10, 'only the ninth image remains uncached after the warm-cache render');
    assert.equal(assetRequests, 11, 'the warm cache cannot bypass the 3 MiB per-render cap');
  } finally {
    global.fetch = originalFetch;
  }
});

const TINY_JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==',
  'base64',
);

function wowGearPayload(overrides = {}) {
  return {
    card: 'wow-gear',
    characterName: 'Txn Lr',
    realmName: '',
    region: 'EU',
    versionLabel: 'WoW Forever',
    level: 31,
    race: 'Orc',
    characterClass: 'Warlock',
    faction: 'Horde',
    guildName: 'Happy Cafeteria',
    ruleset: 'PvP',
    itemLevel: 26,
    showRangedSlot: true,
    characterImageUrl: '',
    items: [
      { slot: 'HEAD', name: 'Shadow Goggles', quality: 'UNCOMMON', itemLevel: 24, iconUrl: 'https://render.worldofwarcraft.com/forever-eu/icons/56/133149.jpg' },
      { slot: 'RANGED', name: 'Gravestone Scepter', quality: 'RARE', itemLevel: 29, iconUrl: 'https://render.worldofwarcraft.com/forever-eu/icons/56/135466.jpg' },
      { slot: 'CHEST', name: 'Dreadweave Robe', quality: 'EPIC', itemLevel: 115, iconUrl: 'https://render.worldofwarcraft.com/classicann-eu/icons/56/inv_chest_cloth_43.jpg' },
    ],
    footer: 'Blizzard profile data · updates after logout',
    ...overrides,
  };
}

test('WoW icon URLs must be Blizzard 56px icon paths', () => {
  assert.ok(isAllowedWowIconUrl('https://render.worldofwarcraft.com/forever-eu/icons/56/133149.jpg'));
  assert.ok(isAllowedWowIconUrl('https://render.worldofwarcraft.com/classicann-eu/icons/56/inv_helmet_30.jpg'));
  for (const url of [
    'http://render.worldofwarcraft.com/us/icons/56/1.jpg',
    'https://evil.example.com/us/icons/56/1.jpg',
    'https://render.worldofwarcraft.com/us/character/147/1-main-raw.png',
    'https://render.worldofwarcraft.com/us/icons/56/1.jpg?x=1',
    'https://render.worldofwarcraft.com:8443/us/icons/56/1.jpg',
    'https://render.worldofwarcraft.com/us/icons/56/../../x.jpg',
  ]) {
    assert.equal(isAllowedWowIconUrl(url), false, url);
  }
});

test('a product icon folder falls back to the same region Retail folder', () => {
  assert.equal(
    wowIconFallbackUrl('https://render.worldofwarcraft.com/forever-eu/icons/56/135466.jpg'),
    'https://render.worldofwarcraft.com/eu/icons/56/135466.jpg',
  );
  assert.equal(wowIconFallbackUrl('https://render.worldofwarcraft.com/us/icons/56/1.jpg'), '');
});

test('WoW gear card rejects untrusted icons and unknown slots', async () => {
  const badIcon = wowGearPayload({
    items: [{ slot: 'HEAD', name: 'x', quality: 'RARE', itemLevel: 1, iconUrl: 'https://169.254.169.254/us/icons/56/1.jpg' }],
  });
  assert.equal((await render(badIcon)).status, 400);
  const badSlot = wowGearPayload({
    items: [{ slot: 'BAG_1', name: 'x', quality: 'RARE', itemLevel: 1, iconUrl: '' }],
  });
  assert.equal((await render(badSlot)).status, 400);
  const badCharacter = wowGearPayload({ characterImageUrl: 'https://example.com/x.png' });
  assert.equal((await render(badCharacter)).status, 400);
});

test('WoW gear card renders at 1200x820 and retries a missing product icon once', async () => {
  const originalFetch = global.fetch;
  const requested = [];
  global.fetch = async (url) => {
    requested.push(String(url));
    if (String(url).includes('/forever-eu/icons/56/135466.jpg')) {
      return new Response('denied', { status: 403, headers: { 'content-type': 'application/xml' } });
    }
    return new Response(TINY_JPEG, { headers: { 'content-type': 'image/jpeg' } });
  };
  try {
    const res = await render(wowGearPayload());
    assert.equal(res.status, 200);
    assert.deepEqual(pngDimensions(res.body), { width: 1200, height: 820 });
    assert.ok(requested.includes('https://render.worldofwarcraft.com/eu/icons/56/135466.jpg'));
    assert.equal(requested.length, 4);
  } finally {
    global.fetch = originalFetch;
  }
});

function wowIdentity() {
  return {
    characterName: 'Txn Lr',
    realmName: '',
    region: 'EU',
    versionLabel: 'WoW Forever',
    level: 31,
    race: 'Orc',
    characterClass: 'Warlock',
    faction: 'Horde',
    footer: 'Blizzard profile data · updates after logout',
  };
}

function wowTalentsPayload(overrides = {}) {
  return {
    card: 'wow-talents',
    ...wowIdentity(),
    specName: 'Affliction',
    specIconUrl: 'https://render.worldofwarcraft.com/forever-eu/icons/56/136145.jpg',
    pointsSpent: 17,
    heroTree: '',
    sections: [
      {
        title: 'Affliction',
        points: 17,
        talents: [
          { name: 'Suppression', rank: 2, iconUrl: 'https://render.worldofwarcraft.com/forever-eu/icons/56/136230.jpg' },
          { name: 'Improved Corruption', rank: 5, iconUrl: '' },
        ],
      },
    ],
    ...overrides,
  };
}

function wowProfessionsPayload(overrides = {}) {
  return {
    card: 'wow-professions',
    ...wowIdentity(),
    primaries: [
      { name: 'Mining', tier: '', skill: 130, maxSkill: 225, iconUrl: 'https://render.worldofwarcraft.com/forever-eu/icons/56/136248.jpg' },
    ],
    secondaries: [
      { name: 'Cooking', tier: '', skill: 134, maxSkill: 150, iconUrl: '' },
    ],
    ...overrides,
  };
}

async function withJpegFetch(fn) {
  const originalFetch = global.fetch;
  const requested = [];
  global.fetch = async (url) => {
    requested.push(String(url));
    return new Response(TINY_JPEG, { headers: { 'content-type': 'image/jpeg' } });
  };
  try {
    return await fn(requested);
  } finally {
    global.fetch = originalFetch;
  }
}

test('WoW talents card renders at least 1200x675 and grows with many talents', async () => {
  await withJpegFetch(async (requested) => {
    const small = await render(wowTalentsPayload());
    assert.equal(small.status, 200);
    assert.deepEqual(pngDimensions(small.body), { width: 1200, height: 675 });
    assert.equal(requested.length, 2, 'spec icon plus one talent icon; blank icons are not fetched');

    const many = Array.from({ length: 80 }, (_, index) => ({ name: `Talent ${index}`, rank: 1, iconUrl: '' }));
    const large = await render(wowTalentsPayload({
      sections: [
        { title: 'Unholy', points: 30, talents: many.slice(0, 30) },
        { title: "San'layn", points: 14, talents: many.slice(30, 44) },
        { title: 'Death Knight', points: 36, talents: many.slice(44) },
      ],
    }));
    assert.equal(large.status, 200);
    const { width, height } = pngDimensions(large.body);
    assert.equal(width, 1200);
    assert.ok(height > 675 && height <= 2000, `height ${height}`);
  });
});

test('WoW talents card rejects untrusted icons and oversized builds', async () => {
  assert.equal((await render(wowTalentsPayload({ specIconUrl: 'https://example.com/a.jpg' }))).status, 400);
  const tooMany = Array.from({ length: 91 }, (_, index) => ({ name: `T${index}`, rank: 1, iconUrl: '' }));
  assert.equal(
    (await render(wowTalentsPayload({ sections: [{ title: 'X', points: 1, talents: tooMany }] }))).status,
    400,
  );
});

function wowTalentTrees(overrides = {}) {
  const node = (row, column, rank, maxRank, requires = []) => ({
    row, column, rank, maxRank, name: `Talent ${row}-${column}`,
    iconUrl: 'https://render.worldofwarcraft.com/forever-us/icons/56/132366.jpg', requires,
  });
  return [
    { title: 'Assassination', points: 0, iconUrl: '', nodes: [node(1, 1, 0, 3), node(2, 1, 0, 2, [0])] },
    { title: 'Combat', points: 21, iconUrl: '', nodes: [node(1, 2, 5, 5), node(3, 2, 1, 1, [0]), node(3, 4, 0, 2)] },
    { title: 'Subtlety', points: 10, iconUrl: '', nodes: [node(1, 3, 2, 3), node(7, 2, 0, 1)], ...overrides },
  ];
}

test('WoW talents card draws classic-style tree grids when trees are sent', async () => {
  await withJpegFetch(async (requested) => {
    const res = await render(wowTalentsPayload({ trees: wowTalentTrees() }));
    assert.equal(res.status, 200);
    const { width, height } = pngDimensions(res.body);
    assert.equal(width, 1200);
    assert.ok(height > 675 && height <= 2000, `height ${height}`);
    assert.equal(
      new Set(requested).size,
      2,
      'spec icon plus the one shared tree icon; the hidden list icons are not fetched',
    );
  });
});

test('WoW talents card rejects malformed trees', async () => {
  const bad = [
    wowTalentTrees({ iconUrl: 'https://example.com/a.jpg' }),
    wowTalentTrees({ nodes: [{ row: 0, column: 1, rank: 0, maxRank: 1, name: 'X', iconUrl: '', requires: [] }] }),
    wowTalentTrees({ nodes: [{ row: 1, column: 7, rank: 0, maxRank: 1, name: 'X', iconUrl: '', requires: [] }] }),
    wowTalentTrees({ nodes: [{ row: 1, column: 1, rank: 0, maxRank: 1, name: 'X', iconUrl: '', requires: [3] }] }),
    wowTalentTrees({
      nodes: Array.from({ length: 41 }, () => ({ row: 1, column: 1, rank: 0, maxRank: 1, name: 'X', iconUrl: '', requires: [] })),
    }),
    [...wowTalentTrees(), ...wowTalentTrees()],
  ];
  for (const trees of bad) {
    assert.equal((await render(wowTalentsPayload({ trees }))).status, 400);
  }
});

test('WoW professions card renders and validates its lists', async () => {
  await withJpegFetch(async () => {
    const res = await render(wowProfessionsPayload());
    assert.equal(res.status, 200);
    const { width, height } = pngDimensions(res.body);
    assert.equal(width, 1200);
    assert.ok(height >= 420 && height < 675, `height ${height}`);
  });
  assert.equal(
    (await render(wowProfessionsPayload({
      primaries: [{ name: 'Mining', tier: '', skill: 1, maxSkill: 2, iconUrl: 'https://evil.example.com/x.jpg' }],
    }))).status,
    400,
  );
  assert.equal((await render(wowProfessionsPayload({ secondaries: 'nope' }))).status, 400);
});


function wowPayload(overrides = {}) {
  return {
    card: 'wow-profile',
    characterName: 'Ana',
    realmName: 'Forever',
    region: 'US',
    versionLabel: 'WoW Forever',
    ruleset: 'PvP',
    level: 60,
    race: 'Night Elf',
    characterClass: 'Druid',
    faction: 'Alliance',
    guildName: '',
    itemLevel: 0,
    isRetail: false,
    activeSpec: '',
    characterImageUrl: 'https://render.worldofwarcraft.com/us/character/ana-main-raw.png',
    stats: [{ label: 'Health', value: '2,965' }],
    talents: [{ name: 'Balance', points: 31 }],
    footer: 'Blizzard profile data · updates after logout',
    ...overrides,
  };
}

test('WoW Forever card accepts an optional ruleset and rejects a malformed one', async () => {
  const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL5eAAAAABJRU5ErkJggg==', 'base64');
  const originalFetch = global.fetch;
  global.fetch = async () => new Response(tinyPng, { headers: { 'content-type': 'image/png' } });
  try {
    for (const payload of [wowPayload(), wowPayload({ ruleset: undefined })]) {
      const response = await render(payload);
      assert.equal(response.status, 200);
      assert.deepEqual(pngDimensions(response.body), { width: 1200, height: 675 });
    }
    const invalid = await render(wowPayload({ ruleset: 7 }));
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body, 'Invalid WoW profile card payload');
  } finally {
    global.fetch = originalFetch;
  }
});

// ---- Event Horizon flight and Daily results cards ----
function flightPayload(overrides = {}) {
  return {
    card: 'event-horizon-flight', mode: 'daily', playerName: 'Pilot', avatarUrl: '', score: 103338, survivalSeconds: 207,
    maxCombo: 16, nearMisses: 56, shards: 271, serverRecord: false, comboRecord: false, previousServerRecord: null,
    previousComboRecord: null, challengeDate: '2026-11-30', dailyRank: 2, dailyPilots: 5, ...overrides,
  };
}

function resultsPayload(count = 10, overrides = {}) {
  return {
    card: 'event-horizon-daily-results', challengeDate: '2026-11-30', pilots: count, fullPilots: 5, totalPaid: 600000,
    entries: Array.from({ length: count }, (_, i) => ({ place: i + 1, name: `Pilot ${i + 1}`, avatarUrl: '', score: 9000 - i,
      survivalSeconds: 120, maxCombo: 10, amount: [250000, 150000, 100000, 60000, 40000][i] || 0 })),
    ...overrides,
  };
}

test('Event Horizon Daily and record flight cards render at 1200x675', async () => {
  for (const payload of [flightPayload(), flightPayload({ serverRecord: true, comboRecord: true, previousServerRecord: 149644, previousComboRecord: 49 }),
    flightPayload({ mode: 'record', challengeDate: undefined, dailyRank: undefined, dailyPilots: undefined, serverRecord: true, previousServerRecord: 9 })]) {
    const res = await render(payload);
    assert.equal(res.status, 200);
    assert.deepEqual(pngDimensions(res.body), { width: 1200, height: 675 });
  }
});

test('Event Horizon results card grows with the number of pilots, up to ten', async () => {
  const short = await render(resultsPayload(3));
  const full = await render(resultsPayload(10));
  assert.equal(short.status, 200);
  assert.equal(full.status, 200);
  assert.equal(pngDimensions(short.body).width, 1200);
  assert.ok(pngDimensions(full.body).height > pngDimensions(short.body).height);
});

test('Event Horizon cards reject untrusted images, caller artwork and malformed facts', async () => {
  for (const payload of [
    flightPayload({ avatarUrl: 'https://evil.example/a.png' }),
    flightPayload({ avatarUrl: 'http://cdn.discordapp.com/a.png' }),
    flightPayload({ backgroundImageUrl: 'data:image/png;base64,AAAA' }),
    flightPayload({ score: -1 }),
    flightPayload({ score: 1.5 }),
    flightPayload({ playerName: '' }),
    flightPayload({ playerName: 'x'.repeat(65) }),
    flightPayload({ mode: 'weekly' }),
    flightPayload({ challengeDate: 'today' }),
    flightPayload({ mode: 'record' }),
    resultsPayload(0),
    resultsPayload(11),
    resultsPayload(3, { entries: resultsPayload(3).entries.map((e, i) => ({ ...e, place: i === 1 ? 5 : e.place })) }),
    resultsPayload(2, { entries: resultsPayload(2).entries.map((e) => ({ ...e, avatarUrl: 'https://169.254.169.254/x.png' })) }),
    resultsPayload(2, { fullPilots: 0 }),
  ]) {
    const res = await render(payload);
    assert.equal(res.status, 400, JSON.stringify(payload).slice(0, 120));
  }
});
