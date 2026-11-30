/**
 * Data contract for rendering a rank card.
 *
 * This single shape is shared by three surfaces so they can never drift:
 *  - the live <RankCard> preview rendered in the browser (Card Studio)
 *  - the Azure SWA `render-card` function (Satori -> PNG, the canonical image)
 *  - the bot, which builds this payload and POSTs it to the function
 *
 * Keep every field primitive/JSON-serializable.
 */
export interface RankCardData {
  /** Discord username (used for profile links elsewhere; not drawn). */
  username: string;
  /** Name drawn large on the card — global_name or name. */
  displayName: string;
  /**
   * Avatar image source. In the browser this is the Discord CDN URL; the
   * render function pre-fetches it and substitutes a base64 data URI before
   * handing the data to Satori (Satori needs image bytes, not a bare URL).
   */
  avatarUrl: string;
  /** Guild the card is shown for — drawn as "in {guildName}". */
  guildName: string;
  /** Rank position within the guild. */
  rank: number;
  /** Guild level. */
  level: number;
  /** Global (cross-server) level, drawn small top-right. */
  globalLevel: number;
  /** Total guild XP, drawn in the XP label. */
  currentExp: number;
  /** XP earned within the current level. */
  expProgress: number;
  /** XP needed to advance from the current level to the next. */
  expNeeded: number;
  /**
   * Optional cosmetic loadout — resolved CSS values from the user's equipped
   * cosmetics. Any field that is absent falls back to the card's hardcoded
   * default, so the card renders identically with no loadout at all.
   *
   *  - accentColor: level text + XP-bar fill (default cyan)
   *  - background:  root background — a hex color or a CSS gradient string
   *                 (default #18191c)
   *  - backgroundImageUrl: immutable owner-uploaded 800×250 artwork
   *  - layoutPreset: 'artwork' shortens only the XP track to half length
   *  - ringColor:   avatar border + subtle glow (default black)
   */
  loadout?: {
    accentColor?: string;
    background?: string;
    backgroundImageUrl?: string;
    layoutPreset?: 'standard' | 'artwork';
    ringColor?: string;
    /**
     * Key of the equipped background cosmetic, when it's a special one whose
     * card carries extra ornamentation (e.g. 'og_member' → gold filigree frame
     * + embossed OG monogram). Absent for ordinary backgrounds.
     */
    backgroundKey?: string;
  };
  /**
   * Website-only overrides (the bot never sets these, so the Discord/Satori
   * card is unaffected). They let the same component render a "global" variant
   * on the profile:
   *  - topLeftLabel: replaces the "in {guildName}" label verbatim (no "in").
   *  - hideGlobalLevel: hides the top-right "Global Lvl N" (redundant when the
   *    main LVL already shows the global level).
   */
  topLeftLabel?: string;
  hideGlobalLevel?: boolean;
}

/**
 * Data contract for rendering a weather card.
 *
 * Shares the `render-card` function with {@link RankCardData}; `card: 'weather'`
 * selects this component. Every temperature arrives as a **pre-formatted display
 * string** already converted to the requested unit by the bot, so the component
 * holds no conversion logic and the °C/°F toggle cannot disagree with the text
 * reply beside it.
 */
export interface WeatherCardData {
  /** Discriminator that routes the payload to <WeatherCard>. */
  card: 'weather';
  /** Canonical place label, e.g. "Houston, TX, US". */
  location: string;
  /** Current temperature with its degree sign, e.g. "91°F". */
  temperature: string;
  /** Human condition text, e.g. "Scattered clouds". */
  condition: string;
  /** Secondary line, e.g. "H:92°F  L:87°F · Feels 104°F". */
  detail: string;
  /**
   * OpenWeatherMap icon id for the current conditions ("01d".."50n"). Drives
   * both the hero glyph and the sky gradient; the trailing d/n selects day or
   * night styling.
   */
  iconCode: string;
  /** Up to five forecast columns, today first. */
  days: WeatherCardDay[];
}

export interface WeatherCardDay {
  /** Column heading — "TODAY" for the first entry, otherwise "Mon". */
  label: string;
  /** OpenWeatherMap icon id for the day's dominant condition. */
  iconCode: string;
  /** Formatted high, e.g. "96°F". */
  high: string;
  /** Formatted low, e.g. "88°F". */
  low: string;
}

/** JSON contract for the public `/ai status` telemetry card. */
export interface AIStatusCardData {
  /** Selects <AIStatusCard> in the shared render function. */
  card: 'ai-status';
  guildName: string;
  status: 'enabled' | 'server-disabled' | 'globally-disabled' | 'not-configured';
  statusLabel: string;
  statusDetail: string;
  tierName: string;
  monthlyReset: string;
  accessLabel: string;
  accessTerm: string;
  usage: AIStatusUsage[];
  guildCreditImages: number;
  personalCreditImages: number;
  serverCredits: number;
  ambientAvailable: boolean;
  ambientRepliesEnabled: boolean;
  ambientImagesEnabled: boolean;
  personalityName: string;
  personalityTraits: string;
  personalityTemporary: boolean;
  customPersonalityLocked: boolean;
}

export interface AIStatusUsage {
  key:
    | 'chat-daily'
    | 'chat-monthly'
    | 'images'
    | 'analysis'
    | 'image-search'
    | 'summary';
  label: string;
  used: number;
  limit: number;
  detail: string;
  locked: boolean;
}

/** JSON contract for the rendered World of Warcraft profile overview. */
export interface WowProfileCardData {
  /** Selects <WowProfileCard> in the shared render function. */
  card: 'wow-profile';
  characterName: string;
  realmName: string;
  region: string;
  versionLabel: string;
  /** WoW Forever's PvP/PvE ruleset; empty or absent for other versions. Never a realm. */
  ruleset?: string;
  level: number;
  race: string;
  characterClass: string;
  faction: string;
  guildName: string;
  itemLevel: number;
  /** Retail uses its active specialization; Classic uses tree-point totals. */
  isRetail: boolean;
  activeSpec: string;
  /** Blizzard's HTTPS `main-raw` render; inlined by the server before Satori. */
  characterImageUrl: string;
  stats: WowProfileStat[];
  talents: WowProfileTalent[];
  footer: string;
}

/** Blizzard equipment slot types the gear card lays out. */
export type WowGearSlot =
  | 'HEAD' | 'NECK' | 'SHOULDER' | 'BACK' | 'CHEST' | 'SHIRT' | 'TABARD' | 'WRIST'
  | 'HANDS' | 'WAIST' | 'LEGS' | 'FEET' | 'FINGER_1' | 'FINGER_2' | 'TRINKET_1' | 'TRINKET_2'
  | 'MAIN_HAND' | 'OFF_HAND' | 'RANGED';

export interface WowGearItem {
  slot: WowGearSlot;
  name: string;
  /** Blizzard quality type, e.g. UNCOMMON, RARE, EPIC. */
  quality: string;
  itemLevel: number;
  /** Blizzard's 56px icon on render.worldofwarcraft.com; inlined server-side. '' draws a blank tile. */
  iconUrl: string;
}

export interface WowGearCardData {
  /** Selects <WowGearCard> in the shared render function. */
  card: 'wow-gear';
  /** In-game display name: "Txn Lr" for WoW Forever, otherwise the character name. */
  characterName: string;
  /** Realm display name; empty for realmless WoW Forever. */
  realmName: string;
  region: string;
  versionLabel: string;
  level: number;
  race: string;
  characterClass: string;
  faction: string;
  guildName: string;
  /** WoW Forever ruleset (e.g. "PvP"); empty elsewhere. */
  ruleset: string;
  itemLevel: number;
  /** Classic-era products keep a ranged/relic slot beside the two hands. */
  showRangedSlot: boolean;
  /** Blizzard's HTTPS `main-raw` render, or '' to leave the center empty. */
  characterImageUrl: string;
  items: WowGearItem[];
  footer: string;
}

/** Identity block shared by the gear-page family of WoW cards. */
export interface WowCardIdentity {
  characterName: string;
  realmName: string;
  region: string;
  versionLabel: string;
  level: number;
  race: string;
  characterClass: string;
  faction: string;
  footer: string;
}

export interface WowTalentEntry {
  name: string;
  rank: number;
  /** Blizzard 56px spell icon, or '' (Classic products expose no spell media). */
  iconUrl: string;
}

export interface WowTalentSection {
  /** Talent tree (Classic) or Retail group: spec, hero tree, or class. */
  title: string;
  points: number;
  talents: WowTalentEntry[];
}

/** One talent at its Blizzard grid position in a classic-style tree. */
export interface WowTalentTreeNode {
  /** 1-based grid row and column within the tree. */
  row: number;
  column: number;
  /** Ranks learned (0 = not learned) out of maxRank. */
  rank: number;
  maxRank: number;
  name: string;
  /** Blizzard 56px spell icon, or '' to draw a lettered tile. */
  iconUrl: string;
  /** Indexes of prerequisite nodes in the same tree, drawn as arrows. */
  requires: number[];
}

export interface WowTalentTree {
  title: string;
  points: number;
  /** Specialization icon, or ''. */
  iconUrl: string;
  nodes: WowTalentTreeNode[];
}

export interface WowTalentsCardData extends WowCardIdentity {
  card: 'wow-talents';
  specName: string;
  specIconUrl: string;
  pointsSpent: number;
  /** Retail hero talent tree name, or ''. */
  heroTree: string;
  sections: WowTalentSection[];
  /**
   * Classic-style tree grids (WoW Forever, where Blizzard publishes the
   * layout). When present the card draws the trees side by side instead of
   * the ranked list in `sections`.
   */
  trees?: WowTalentTree[];
}

export interface WowProfessionEntry {
  name: string;
  /** Retail expansion tier such as "Khaz Algar Mining", or ''. */
  tier: string;
  skill: number;
  maxSkill: number;
  iconUrl: string;
}

export interface WowProfessionsCardData extends WowCardIdentity {
  card: 'wow-professions';
  primaries: WowProfessionEntry[];
  secondaries: WowProfessionEntry[];
}

export interface WowProfileStat {
  label: string;
  value: string;
}

export interface WowProfileTalent {
  name: string;
  points: number;
}

/**
 * League cards deliberately carry identifiers rather than image URLs. The
 * render function owns every Data Dragon URL, so callers cannot turn a card
 * request into an arbitrary network request.
 */
export type LolCardKind =
  | 'lol-profile'
  | 'lol-history'
  | 'lol-match'
  | 'lol-player'
  | 'lol-timeline';

export type LolResult = 'victory' | 'defeat' | 'remake' | 'unknown';
export type LolRole = 'top' | 'jungle' | 'middle' | 'bottom' | 'support' | 'unknown';
export type LolTimelineEventType =
  | 'champion-kill'
  | 'tower'
  | 'inhibitor'
  | 'dragon'
  | 'herald'
  | 'baron'
  | 'unknown';

export interface LolCardBase {
  card: LolCardKind;
  /** Public Riot ID only; raw PUUID, encrypted ID, and full match ID never belong here. */
  riotId: string;
  platform: string;
  /** A reviewed Data Dragon release, or null/absent when static assets are unavailable. */
  dataDragonVersion?: string | null;
  /** A factual degradation message supplied only for an optional unavailable section. */
  notice?: string;
}

export type LolRankedEntry =
  | {
      status: 'ranked';
      tier: string;
      division: string;
      leaguePoints: number;
      wins: number;
      losses: number;
    }
  | { status: 'unranked' | 'unavailable'; detail?: string };

export interface LolMasteryEntry {
  championId: number;
  championName: string;
  level: number;
  points: number;
  lastPlayed?: string;
}

export interface LolProfileCardData extends LolCardBase {
  card: 'lol-profile';
  level: number;
  profileIconId?: number;
  soloDuo: LolRankedEntry;
  flex: LolRankedEntry;
  mastery: LolMasteryEntry[];
}

export interface LolHistoryMatch {
  result: LolResult;
  relativeTime: string;
  durationSeconds: number;
  queueLabel: string;
  championId?: number;
  championName: string;
  role: LolRole;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  /** Derived and explicitly presented as such in the card. */
  csPerMin?: number;
}

export interface LolHistoryCardData extends LolCardBase {
  card: 'lol-history';
  matches: LolHistoryMatch[];
  unavailableCount?: number;
}

export interface LolItemSlot {
  /** Data Dragon item ID; null means the slot was empty or unavailable. */
  itemId: number | null;
  /** Text fallback that keeps the item field factual if its icon is unavailable. */
  itemName: string | null;
}

export interface LolParticipant {
  riotId: string;
  teamSide: 'blue' | 'red';
  championId?: number;
  championName: string;
  role: LolRole;
  level: number;
  /** Numeric Match-V5 spell IDs; the renderer resolves canonical Data Dragon asset names. */
  summonerSpellIds: number[];
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  gold: number;
  damage: number;
  items: LolItemSlot[];
}

export interface LolTeam {
  side: 'blue' | 'red';
  result: LolResult;
  /** All following totals are derived from the displayed participant facts. */
  kills: number;
  deaths: number;
  assists: number;
  gold: number;
  towers: number;
  dragons: number;
  heralds: number;
  barons: number;
  inhibitors: number;
}

export interface LolMatchCardData extends LolCardBase {
  card: 'lol-match';
  matchSuffix: string;
  queueLabel: string;
  durationSeconds: number;
  patch: string;
  teams: LolTeam[];
  participants: LolParticipant[];
}

export interface LolPlayerDerivedMetrics {
  /** All values in this object are computed from public match facts. */
  killParticipation?: number;
  csPerMin?: number;
  goldPerMin?: number;
  teamDamageShare?: number;
}

export interface LolPlayerCardData extends LolCardBase {
  card: 'lol-player';
  matchSuffix: string;
  queueLabel: string;
  durationSeconds: number;
  patch: string;
  result: LolResult;
  player: LolParticipant & {
    damageTaken: number;
    visionScore: number;
    /** Numeric Match-V5 rune IDs; no caller supplies a rune image path. */
    runeIds: number[];
  };
  derived: LolPlayerDerivedMetrics;
  /** Timeline-only reconstruction; absent until the user explicitly requests it. */
  purchaseOrder?: number[];
}

export interface LolTimelineLeadFrame {
  minute: number;
  blueGold: number;
  redGold: number;
}

export interface LolTimelineEvent {
  timestampSeconds: number;
  type: LolTimelineEventType;
  side: 'blue' | 'red' | 'neutral';
  summary: string;
}

export interface LolTimelineCardData extends LolCardBase {
  card: 'lol-timeline';
  matchSuffix: string;
  queueLabel: string;
  durationSeconds: number;
  status: 'available' | 'unavailable';
  unavailableReason?: string;
  /** Maximum 31 minute frames and 40 event summaries are accepted by the renderer. */
  leadFrames: LolTimelineLeadFrame[];
  events: LolTimelineEvent[];
}

export type LolCardData =
  | LolProfileCardData
  | LolHistoryCardData
  | LolMatchCardData
  | LolPlayerCardData
  | LolTimelineCardData;

/**
 * Event Horizon flight card: one scored Daily Challenge flight, or a server
 * score/combo record from an ordinary flight. Posted by the API to the launch
 * channel. A Daily flight that also sets a record carries the record flags.
 */
export interface EventHorizonFlightCardData {
  card: 'event-horizon-flight';
  mode: 'daily' | 'record';
  playerName: string;
  /** Discord CDN avatar, or '' for the initial placeholder. */
  avatarUrl: string;
  score: number;
  survivalSeconds: number;
  maxCombo: number;
  nearMisses: number;
  shards: number;
  serverRecord: boolean;
  comboRecord: boolean;
  previousServerRecord: number | null;
  previousComboRecord: number | null;
  /** Daily only: YYYY-MM-DD UTC challenge day. */
  challengeDate?: string;
  dailyRank?: number | null;
  dailyPilots?: number | null;
  /** Set by the renderer from a bundled asset; never accepted from callers. */
  backgroundImageUrl?: string;
}

export interface EventHorizonDailyResultsEntry {
  place: number;
  name: string;
  avatarUrl: string;
  score: number;
  survivalSeconds: number;
  maxCombo: number;
  /** Acosmicoins paid for this place; 0 outside the paid places. */
  amount: number;
}

/** End-of-day Daily Challenge top 10 with prizes, posted by the bot. */
export interface EventHorizonDailyResultsCardData {
  card: 'event-horizon-daily-results';
  challengeDate: string;
  pilots: number;
  fullPilots: number;
  totalPaid: number;
  /** Best first, at most ten. */
  entries: EventHorizonDailyResultsEntry[];
  backgroundImageUrl?: string;
}
