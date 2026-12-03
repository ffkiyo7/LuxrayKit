import {
  calculate,
  Field,
  Generations,
  Move,
  Pokemon,
  Side,
  toID,
} from '@smogon/calc';
import {
  abilities,
  currentDataVersion,
  currentRuleNatureOptions,
  currentRuleSet,
  items,
  moves,
  pokemon,
} from '../data';
import { calculateBattleStats, defensiveMatchupMultiplier } from './calculations';
import { currentRuleMovesForPokemon, currentRuleSelectableItemsForPokemon } from './currentRuleCatalog';
import { findBattleForm, findMegaFormByItem, type BattleFormView } from './pokemonForms';
import type { Move as AppMove, PokemonType, TeamMember } from '../types';
import type { StatPoints } from '../types';
import { clampStatPointValue } from './statPoints';

// ── Calc Config types ──

export type CalcConfigSource = 'team-member' | 'temporary';

export type CalcSideConfig = {
  source: CalcConfigSource;
  sourceMemberId?: string;
  pokemonId?: string;
  formId?: string;
  abilityId?: string;
  itemId?: string;
  moveIds: string[];
  selectedMoveId?: string;
  nature: string;
  statPoints: StatPoints;
  statStages?: Partial<Record<keyof StatPoints, number>>;
  level: 50;
  notes?: string;
};

export type BattleTypeOption = 'singles' | 'doubles';

export const TERRAIN_OPTIONS = ['无场地', '电气场地', '青草场地', '精神场地', '薄雾场地'] as const;
export type TerrainOption = (typeof TERRAIN_OPTIONS)[number];

const TERRAIN_MAP: Record<TerrainOption, 'Electric' | 'Grassy' | 'Psychic' | 'Misty' | undefined> = {
  无场地: undefined, 电气场地: 'Electric', 青草场地: 'Grassy', 精神场地: 'Psychic', 薄雾场地: 'Misty',
};

/** The field a 「XX制造者」 ability lays on entry; the calculator starts from it. */
const SURGE_TERRAIN: Record<string, TerrainOption> = {
  'electric-surge': '电气场地',
  'grassy-surge': '青草场地',
  'psychic-surge': '精神场地',
  'misty-surge': '薄雾场地',
};

export function surgeTerrainFor(abilityId?: string): TerrainOption | undefined {
  return abilityId ? SURGE_TERRAIN[abilityId] : undefined;
}

/**
 * Moves whose power grows with a battle-history count the calculator cannot see (Champions
 * doubles brings 4, so at most 3 allies can be down; singles brings 3). @smogon/calc 0.11 does
 * not model either move, so the power goes in as a base-power override.
 */
export type MoveCounterSpec = {
  label: string;
  chipLabel: string;
  unit: string;
  max: (battleType: BattleTypeOption) => number;
  power: (count: number) => number;
};

export const MOVE_COUNTERS: Record<string, MoveCounterSpec> = {
  'last-respects': {
    label: '已倒下队友',
    chipLabel: '倒下',
    unit: '只',
    max: (battleType) => (battleType === 'doubles' ? 3 : 2),
    power: (count) => 50 + 50 * count,
  },
  'rage-fist': {
    label: '已被击中',
    chipLabel: '被击中',
    unit: '次',
    max: () => 6,
    power: (count) => Math.min(350, 50 + 50 * count),
  },
};

/**
 * Entry hazards on the defender's side, chipped off before the hit lands. Only the two that deal
 * damage and are legal in the current rule: 隐形岩 (Rock-effectiveness × 1/8) and 撒菱 1–3 层
 * (1/8 · 1/6 · 1/4, grounded only). 魔法防守 ignores both.
 */
export type EntryHazards = { stealthRock: boolean; spikesLayers: 0 | 1 | 2 | 3 };

export const NO_ENTRY_HAZARDS: EntryHazards = { stealthRock: false, spikesLayers: 0 };

const SPIKES_DIVISOR: Record<1 | 2 | 3, number> = { 1: 8, 2: 6, 3: 4 };

export function entryHazardDamage({
  hazards,
  maxHp,
  types,
  abilityId,
  itemId,
}: {
  hazards: EntryHazards;
  maxHp: number;
  types: PokemonType[];
  abilityId?: string;
  itemId?: string;
}): { damage: number; chips: string[] } {
  if (!hazards.stealthRock && hazards.spikesLayers === 0) return { damage: 0, chips: [] };
  if (abilityId === 'magic-guard') {
    const name = abilities.find((ability) => ability.id === abilityId)?.chineseName ?? abilityId;
    return { damage: 0, chips: [`${name} · 不受入场伤害`] };
  }
  let damage = 0;
  const chips: string[] = [];
  if (hazards.stealthRock) {
    const multiplier = defensiveMatchupMultiplier('Rock', types);
    const rock = Math.max(1, Math.floor((maxHp * multiplier) / 8));
    damage += rock;
    chips.push(`隐形岩 ×${multiplier} · 入场 -${rock}`);
  }
  const layers = hazards.spikesLayers;
  if (layers !== 0) {
    if (isGrounded(types, abilityId, itemId)) {
      const spikes = Math.max(1, Math.floor(maxHp / SPIKES_DIVISOR[layers]));
      damage += spikes;
      chips.push(`撒菱 ${layers} 层 · 入场 -${spikes}`);
    } else {
      chips.push('撒菱 · 未着地不受影响');
    }
  }
  return { damage, chips };
}

export function clampMoveCounter(moveId: string | undefined, count: number, battleType: BattleTypeOption): number {
  const spec = moveId ? MOVE_COUNTERS[moveId] : undefined;
  if (!spec) return 0;
  return Math.max(0, Math.min(spec.max(battleType), Math.floor(count)));
}

export type DamageAdapterInput = {
  attacker: CalcSideConfig;
  defender: CalcSideConfig;
  battleType: BattleTypeOption;
  weather: string;
  terrain?: TerrainOption;
  /** 扫墓's fainted allies / 愤怒之拳's hits taken; ignored by every other move. */
  moveCounter?: number;
  /** Hazards the defender switches into before the hit; KO odds count the chip. */
  hazards?: EntryHazards;
  isCritical?: boolean;
  attackStage: number;
  defenseStage?: number;
  specialAttackStage?: number;
  specialDefenseStage?: number;
};

export type DamageAdapterStatus = 'invalid-input' | 'blocked' | 'experimental-success';

export type AccuracyLevel = 'experimental-mainline-approximation';

export type DamageAdapterResult = {
  status: DamageAdapterStatus;
  accuracyLevel?: AccuracyLevel;
  warnings: string[];
  assumptions: string[];
  blockedReasons: string[];
  attacker?: BattleFormView;
  defender?: BattleFormView;
  attackerBattleForm?: BattleFormView;
  defenderBattleForm?: BattleFormView;
  attackerConfig?: CalcSideConfig;
  defenderConfig?: CalcSideConfig;
  move?: AppMove;
  derivedSpreadDamage: boolean;
  damageRolls?: number[];
  minDamage?: number;
  maxDamage?: number;
  minPercent?: number;
  maxPercent?: number;
  possibleHkoText?: string;
  oneHitKoChance?: number;
  twoHitKoChance?: number;
  abilityEffects?: DamageAbilityEffect[];
  itemEffects?: DamageItemEffect[];
  eventEffects?: DamageEventEffect[];
  defenderHp?: number;
  /** HP the defender loses to entry hazards before the hit; damage figures exclude it. */
  hazardDamage?: number;
  attackerStats?: ReturnType<typeof calculateBattleStats>;
  defenderStats?: ReturnType<typeof calculateBattleStats>;
  offensiveStatLabel?: string;
  offensiveStatValue?: number;
  defensiveStatLabel?: string;
  defensiveStatValue?: number;
  effectiveMoveType?: PokemonType;
  stabMultiplier?: number;
  typeEffectiveness?: number;
  typeEffectivenessText?: string;
  weatherMultiplier?: number;
  weatherText?: string;
  /** Terrain and counter chips for the result card, e.g. 「精神场地 ×1.3」「扫墓 · 倒下 2 只 · 威力 150」. */
  conditionEffects?: string[];
  /** Power after counters, terrain and weather — what the move row shows. */
  effectiveBasePower?: number;
  spreadMultiplier?: number;
  dataVersionId: string;
  ruleSetId: string;
};

export type DamageAbilityEffect = {
  side: 'attacker' | 'defender';
  abilityId: string;
  label: string;
  text: string;
  direction: 'boost' | 'reduction' | 'immunity' | 'changed';
};

export type DamageItemEffect = {
  side: 'attacker' | 'defender';
  itemId: string;
  label: string;
  text: string;
  direction: 'boost' | 'reduction';
};

export type DamageEventEffect = {
  side: 'attacker' | 'defender';
  abilityId: string;
  label: string;
  text: string;
  kind: 'status' | 'damage';
  chance?: number;
  damage?: number;
};

// ── SP validation ──

export const MAX_SP_PER_STAT = 32;
export const MAX_SP_TOTAL = 66;
export const ENABLE_EXPERIMENTAL_MAINLINE_DAMAGE = true;

export function validateStatPoints(sp: StatPoints): string[] {
  const issues: string[] = [];
  let total = 0;
  for (const [key, value] of Object.entries(sp)) {
    const raw = value ?? 0;
    if (raw > MAX_SP_PER_STAT) issues.push(`${key} SP ${raw} 超过单项上限 ${MAX_SP_PER_STAT}。`);
    total += raw;
  }
  if (total > MAX_SP_TOTAL) issues.push(`SP 总量 ${total} 超过上限 ${MAX_SP_TOTAL}。`);
  return issues;
}

export function totalStatPoints(sp: StatPoints): number {
  return Object.values(sp).reduce((sum, v) => sum + clampStatPointValue(v ?? 0), 0);
}

// ── Name mapping ──

const SPECIES_ID_MAP: Record<string, string> = {
  'raichu-alola': 'raichualola', 'ninetales-alola': 'ninetalesalola',
  'arcanine-hisui': 'arcaninehisui', 'slowbro-galar': 'slowbrogalar',
  'tauros-paldea-combat-breed': 'taurospaldeacombat',
  'tauros-paldea-blaze-breed': 'taurospaldeablaze',
  'tauros-paldea-aqua-breed': 'taurospaldeaaqua',
  'typhlosion-hisui': 'typhlosionhisui', 'slowking-galar': 'slowkinggalar',
  'rotom-heat': 'rotomheat', 'rotom-wash': 'rotomwash',
  'rotom-frost': 'rotomfrost', 'rotom-fan': 'rotomfan', 'rotom-mow': 'rotommow',
  'samurott-hisui': 'samurotthisui', 'zoroark-hisui': 'zoroarkhisui',
  'stunfisk-galar': 'stunfiskgalar', 'meowstic-male': 'meowstic',
  'meowstic-female': 'meowsticf', 'goodra-hisui': 'goodrahisui',
  'gourgeist-average': 'gourgeist', 'gourgeist-small': 'gourgeistsmall',
  'gourgeist-large': 'gourgeistlarge', 'gourgeist-super': 'gourgeistsuper',
  'avalugg-hisui': 'avalugghisui', 'decidueye-hisui': 'decidueyehisui',
  'lycanroc-midday': 'lycanroc', 'lycanroc-midnight': 'lycanrocmidnight',
  'lycanroc-dusk': 'lycanrocdusk',
  'basculegion-male': 'basculegion', 'basculegion-female': 'basculegionf',
  'mimikyu-disguised': 'mimikyu',
  'palafin-zero': 'palafin', 'morpeko-full-belly': 'morpeko',
  'maushold-family-of-four': 'mausholdfour',
  // Regulation M-C forms. Where @smogon/calc's Gen 9 dex carries a form only as the *base* species
  // (Amped Toxtricity, male Indeedee, Green-Plumage Squawkabilly), the base id is the right target;
  // base stats and types were checked against catalog-batch-007 row by row and match exactly.
  'toxtricity-amped': 'toxtricity',
  'indeedee-male': 'indeedee',
  'indeedee-female': 'indeedeef',
  'squawkabilly-green-plumage': 'squawkabilly',
  'squawkabilly-yellow-plumage': 'squawkabillyyellow',
  'mega-venusaur': 'venusaurmega', 'mega-charizard-x': 'charizardmegax',
  'mega-charizard-y': 'charizardmegay', 'mega-blastoise': 'blastoisemega',
  'mega-beedrill': 'beedrillmega', 'mega-pidgeot': 'pidgeotmega',
  'mega-alakazam': 'alakazammega', 'mega-slowbro': 'slowbromega',
  'mega-gengar': 'gengarmega', 'mega-kangaskhan': 'kangaskhanmega',
  'mega-pinsir': 'pinsirmega', 'mega-gyarados': 'gyaradosmega',
  'mega-aerodactyl': 'aerodactylmega', 'mega-ampharos': 'ampharosmega',
  'mega-steelix': 'steelixmega', 'mega-scizor': 'scizormega',
  'mega-heracross': 'heracrossmega', 'mega-houndoom': 'houndoommega',
  'mega-tyranitar': 'tyranitarmega', 'mega-gardevoir': 'gardevoirmega',
  'mega-sableye': 'sableyemega', 'mega-aggron': 'aggronmega',
  'mega-medicham': 'medichammega', 'mega-manectric': 'manectricmega',
  'mega-sharpedo': 'sharpedomega', 'mega-camerupt': 'cameruptmega',
  'mega-altaria': 'altariamega', 'mega-banette': 'banettemega',
  'mega-absol': 'absolmega', 'mega-glalie': 'glaliemega',
  'mega-lopunny': 'lopunnymega', 'mega-garchomp': 'garchompmega',
  'mega-lucario': 'lucariomega', 'mega-abomasnow': 'abomasnowmega',
  'mega-gallade': 'gallademega',
  'mega-skarmory': 'skarmory', 'mega-froslass': 'froslass',
  'mega-chimecho': 'chimecho', 'mega-emboar': 'emboar',
  'mega-excadrill': 'excadrill', 'mega-audino': 'audino',
  'mega-chandelure': 'chandelure', 'mega-golurk': 'golurk',
  'mega-chesnaught': 'chesnaught', 'mega-delphox': 'delphox',
  'mega-greninja': 'greninja', 'mega-floette': 'floette',
  'mega-meowstic': 'meowstic', 'mega-hawlucha': 'hawlucha',
  'mega-crabominable': 'crabominable', 'mega-drampa': 'drampa',
  'mega-scovillain': 'scovillain', 'mega-glimmora': 'glimmora',
  'mega-clefable': 'clefable', 'mega-victreebel': 'victreebel',
  'mega-starmie': 'starmie', 'mega-dragonite': 'dragonite',
  'mega-meganium': 'meganium', 'mega-feraligatr': 'feraligatr',
  'mega-raichu-x': 'raichu', 'mega-raichu-y': 'raichu',
  'mega-sceptile': 'sceptilemega', 'mega-blaziken': 'blazikenmega',
  'mega-swampert': 'swampertmega', 'mega-mawile': 'mawilemega',
  'mega-metagross': 'metagrossmega', 'mega-staraptor': 'staraptor',
  'mega-scolipede': 'scolipede', 'mega-scrafty': 'scrafty',
  'mega-eelektross': 'eelektross', 'mega-pyroar': 'pyroar',
  'mega-malamar': 'malamar', 'mega-barbaracle': 'barbaracle',
  'mega-dragalge': 'dragalge', 'mega-falinks': 'falinks',
  // Reg M-C. Unusually for Champions-added Megas, @smogon/calc's Gen 9 dex already carries all six
  // with matching types and base stats, so these map to their own species rather than falling back to
  // the base form. (`speciesOverrides` still supplies stats/types from the catalog either way.)
  'mega-absol-z': 'absolmegaz', 'mega-garchomp-z': 'garchompmegaz',
  'mega-lucario-z': 'lucariomegaz', 'mega-salamence': 'salamencemega',
  'mega-golisopod': 'golisopodmega', 'mega-baxcalibur': 'baxcaliburmega',
  // Reg M-D. @smogon/calc's Gen 9 dex carries every new form and Mega under its own species, with
  // types and base stats matching catalog-batch-008 / mega-catalog-md.ts.
  'greninja-battle-bond': 'greninjabond',
  'tatsugiri-curly': 'tatsugiri',
  'mega-latias': 'latiasmega', 'mega-latios': 'latiosmega', 'mega-heatran': 'heatranmega',
  'mega-tatsugiri-curly': 'tatsugiricurlymega', 'mega-tatsugiri-droopy': 'tatsugiridroopymega',
  'mega-tatsugiri-stretchy': 'tatsugiristretchymega',
};

export function calcSpeciesId(projectId: string): ReturnType<typeof toID> {
  return toID(SPECIES_ID_MAP[projectId] ?? projectId);
}
function calcMoveId(id: string): ReturnType<typeof toID> { return toID(id); }
function calcAbilityName(id: string): string {
  return abilities.find((ability) => ability.id === id)?.englishName ?? id;
}
function calcItemName(id: string): string {
  return items.find((item) => item.id === id)?.englishName ?? id;
}

const WEATHER_MAP: Record<string, string | undefined> = {
  '无天气': undefined, '晴天': 'Sun', '雨天': 'Rain', '沙暴': 'Sand', '雪天': 'Snow',
};
const NO_ABILITY = 'No Ability';
const TYPE_LABELS: Record<PokemonType, string> = {
  Normal: '一般',
  Fire: '火',
  Water: '水',
  Electric: '电',
  Grass: '草',
  Ice: '冰',
  Fighting: '格斗',
  Poison: '毒',
  Ground: '地面',
  Flying: '飞行',
  Psychic: '超能力',
  Bug: '虫',
  Rock: '岩石',
  Ghost: '幽灵',
  Dragon: '龙',
  Dark: '恶',
  Steel: '钢',
  Fairy: '妖精',
};
const MOLD_BREAKER_ABILITIES = new Set(['mold-breaker', 'teravolt', 'turboblaze']);

const TYPE_IMMUNITY_ABILITY_TEXT: Record<string, Partial<Record<PokemonType, string>>> = {
  'flash-fire': { Fire: '火属性招式无效' },
  'water-absorb': { Water: '水属性招式无效' },
  'storm-drain': { Water: '水属性招式无效' },
  'dry-skin': { Water: '水属性招式无效' },
  'volt-absorb': { Electric: '电属性招式无效' },
  'lightning-rod': { Electric: '电属性招式无效' },
  'motor-drive': { Electric: '电属性招式无效' },
  'sap-sipper': { Grass: '草属性招式无效' },
  levitate: { Ground: '地面属性招式无效' },
  'earth-eater': { Ground: '地面属性招式无效' },
  'well-baked-body': { Fire: '火属性招式无效' },
};

const SOUND_MOVE_IDS = new Set([
  'boomburst', 'bug-buzz', 'chatter', 'clangorous-soulblaze', 'clanging-scales',
  'disarming-voice', 'echoed-voice', 'hyper-voice', 'overdrive', 'round',
  'snarl', 'sparkling-aria', 'torch-song', 'uproar',
]);

const BULLET_BOMB_MOVE_IDS = new Set([
  'acid-spray', 'aura-sphere', 'barrage', 'beak-blast', 'bullet-seed', 'egg-bomb',
  'electro-ball', 'energy-ball', 'focus-blast', 'gyro-ball', 'ice-ball',
  'magnet-bomb', 'mist-ball', 'mud-bomb', 'octazooka', 'pollen-puff', 'pyro-ball',
  'rock-blast', 'searing-shot', 'seed-bomb', 'shadow-ball', 'sludge-bomb',
  'weather-ball', 'zap-cannon',
]);

const SPREAD_TARGET_SCOPES = ['对手全体', '全体邻近目标', '全体'];
function deriveSpreadDamage(move: AppMove, battleType: BattleTypeOption): boolean {
  if (battleType !== 'doubles') return false;
  return SPREAD_TARGET_SCOPES.some((scope) => move.targetScope.includes(scope));
}

function calcMoveTarget(move: AppMove): 'allAdjacentFoes' | 'allAdjacent' | undefined {
  if (move.targetScope.includes('对手全体')) return 'allAdjacentFoes';
  if (move.targetScope.includes('全体邻近') || move.targetScope.includes('全体') || move.targetScope.includes('全场')) return 'allAdjacent';
  return undefined;
}

function statPointsToEvs(statPoints: StatPoints) {
  return {
    hp: Math.min(252, clampStatPointValue(statPoints.hp ?? 0) * 8),
    atk: Math.min(252, clampStatPointValue(statPoints.attack ?? 0) * 8),
    def: Math.min(252, clampStatPointValue(statPoints.defense ?? 0) * 8),
    spa: Math.min(252, clampStatPointValue(statPoints.specialAttack ?? 0) * 8),
    spd: Math.min(252, clampStatPointValue(statPoints.specialDefense ?? 0) * 8),
    spe: Math.min(252, clampStatPointValue(statPoints.speed ?? 0) * 8),
  };
}

function statStagesToBoosts(statStages: CalcSideConfig['statStages'] | undefined) {
  return {
    atk: statStages?.attack ?? 0,
    def: statStages?.defense ?? 0,
    spa: statStages?.specialAttack ?? 0,
    spd: statStages?.specialDefense ?? 0,
    spe: statStages?.speed ?? 0,
  };
}

function speciesOverrides(form: BattleFormView) {
  return {
    baseStats: {
      hp: form.baseStats.hp,
      atk: form.baseStats.attack,
      def: form.baseStats.defense,
      spa: form.baseStats.specialAttack,
      spd: form.baseStats.specialDefense,
      spe: form.baseStats.speed,
    },
    types: form.types.slice(0, 2) as [PokemonType] | [PokemonType, PokemonType],
  };
}

function typeEffectivenessText(multiplier: number): string {
  if (multiplier === 0) return '没有效果';
  if (multiplier <= 0.25) return '效果相当不好';
  if (multiplier < 1) return '效果不好';
  if (multiplier >= 4) return '效果相当好';
  if (multiplier > 1) return '效果绝佳';
  return '效果一般';
}

function weatherImpact(moveType: PokemonType, weather: string): { multiplier: number; text: string } {
  if (weather === '晴天' && moveType === 'Fire') return { multiplier: 1.5, text: '晴天增强火属性' };
  if (weather === '晴天' && moveType === 'Water') return { multiplier: 0.5, text: '晴天削弱水属性' };
  if (weather === '雨天' && moveType === 'Water') return { multiplier: 1.5, text: '雨天增强水属性' };
  if (weather === '雨天' && moveType === 'Fire') return { multiplier: 0.5, text: '雨天削弱火属性' };
  return { multiplier: 1, text: weather === '无天气' ? '无天气影响' : `${weather} 无直接招式修正` };
}

function displayedTypeEffectiveness(
  moveType: PokemonType,
  defenderTypes: PokemonType[],
  attackerAbilityId?: string,
): number {
  if (attackerAbilityId === 'scrappy' && (moveType === 'Normal' || moveType === 'Fighting')) {
    return defensiveMatchupMultiplier(moveType, defenderTypes.filter((type) => type !== 'Ghost'));
  }
  return defensiveMatchupMultiplier(moveType, defenderTypes);
}

function effectiveWeatherForMove(weather: string, attackerAbilityId?: string): string {
  if (attackerAbilityId === 'mega-sol') return '晴天';
  return weather;
}

function weatherBallType(weather: string): PokemonType | undefined {
  if (weather === '晴天') return 'Fire';
  if (weather === '雨天') return 'Water';
  if (weather === '沙暴') return 'Rock';
  if (weather === '雪天') return 'Ice';
  return undefined;
}

const TERRAIN_BOOST_TYPE: Partial<Record<TerrainOption, PokemonType>> = {
  电气场地: 'Electric', 青草场地: 'Grass', 精神场地: 'Psychic',
};
const TERRAIN_PULSE_TYPE: Partial<Record<TerrainOption, PokemonType>> = {
  电气场地: 'Electric', 青草场地: 'Grass', 精神场地: 'Psychic', 薄雾场地: 'Fairy',
};
const GRASSY_HALVED_MOVE_IDS = new Set(['earthquake', 'bulldoze', 'magnitude']);

/** Terrain only touches Pokémon on the ground (no Gravity / Iron Ball in this calculator). */
function isGrounded(types: PokemonType[], abilityId?: string, itemId?: string): boolean {
  return !types.includes('Flying') && abilityId !== 'levitate' && itemId !== 'air-balloon';
}

function effectiveMoveType(
  move: AppMove,
  attackerAbilityId?: string,
  weather = '无天气',
  terrain: TerrainOption = '无场地',
  attackerGrounded = true,
): PokemonType {
  if (move.id === 'weather-ball') {
    const type = weatherBallType(weather);
    if (type) return type;
  }
  if (move.id === 'terrain-pulse' && attackerGrounded) {
    const type = TERRAIN_PULSE_TYPE[terrain];
    if (type) return type;
  }

  if (move.type === 'Normal') {
    if (attackerAbilityId === 'dragonize') return 'Dragon';
    if (attackerAbilityId === 'pixilate') return 'Fairy';
    if (attackerAbilityId === 'refrigerate') return 'Ice';
    if (attackerAbilityId === 'aerilate') return 'Flying';
    if (attackerAbilityId === 'galvanize') return 'Electric';
  }
  if (attackerAbilityId === 'liquid-voice' && SOUND_MOVE_IDS.has(move.id)) return 'Water';
  return move.type;
}

function projectMoveOverrides(move: AppMove, attackerAbilityId?: string, weather = '无天气', moveCounter = 0) {
  let type = move.type;
  let basePower = move.power;

  const counter = MOVE_COUNTERS[move.id];
  if (counter) basePower = counter.power(moveCounter);

  if (move.id === 'weather-ball') {
    const weatherType = weatherBallType(weather);
    if (weatherType) {
      type = weatherType;
      basePower = 100;
    }
  }

  if (type === 'Normal' && attackerAbilityId === 'dragonize') {
    type = 'Dragon';
    basePower = Math.max(1, Math.round((basePower ?? 1) * 1.2));
  }

  return {
    basePower,
    type,
    category: move.category,
    target: calcMoveTarget(move),
  };
}

function attackerTypesForStab(attackerTypes: PokemonType[], moveType: PokemonType, attackerAbilityId?: string): PokemonType[] {
  if (attackerAbilityId === 'protean' || attackerAbilityId === 'libero') return [moveType];
  return attackerTypes;
}

function percentText(chance: number): string {
  if (chance <= 0) return '0%';
  if (chance >= 100) return '100%';
  const rounded = Math.round(chance * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

function sameDamageRolls(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function normalizeDamageRolls(damageData: unknown): number[] {
  if (Array.isArray(damageData)) return damageData.flat().map(Number);
  if (typeof damageData === 'number') return [damageData];
  return [];
}

/**
 * 波导防护 (Aura Guard, Champions-only) halves contact damage. @smogon/calc does not know it, so
 * the halving is applied to the engine's rolls here, mirroring its Fluffy contact branch: the
 * engine's own contact flag (Punching Glove already cleared it), bypassed by Long Reach and by
 * Mold Breaker-family attackers. Halving the finished roll matches an in-chain ×0.5 final modifier
 * exactly when no other final modifier applies, and can drift by 1 HP alongside Life Orb etc.
 */
function auraGuardApplies(defenderAbilityId: string | undefined, attackerAbilityId: string | undefined, makesContact: boolean): boolean {
  return defenderAbilityId === 'aura-guard'
    && makesContact
    && attackerAbilityId !== 'long-reach'
    && !MOLD_BREAKER_ABILITIES.has(attackerAbilityId ?? '');
}

function halveDamageRolls(damages: number[]): number[] {
  return damages.map((damage) => (damage > 0 ? Math.max(1, Math.floor(damage / 2)) : damage));
}

function specificAbilityEffectText(abilityId: string, direction: DamageAbilityEffect['direction'], move: AppMove): string | undefined {
  const typeText = TYPE_IMMUNITY_ABILITY_TEXT[abilityId]?.[move.type];
  if (direction === 'immunity' && typeText) return typeText;
  if (direction === 'immunity' && abilityId === 'soundproof' && SOUND_MOVE_IDS.has(move.id)) return '声音招式无效';
  if (direction === 'immunity' && abilityId === 'bulletproof' && BULLET_BOMB_MOVE_IDS.has(move.id)) return '球和弹类招式无效';

  if (move.type === 'Normal' && abilityId === 'pixilate') return '一般招式变为妖精属性';
  if (move.type === 'Normal' && abilityId === 'refrigerate') return '一般招式变为冰属性';
  if (move.type === 'Normal' && abilityId === 'aerilate') return '一般招式变为飞行属性';
  if (move.type === 'Normal' && abilityId === 'galvanize') return '一般招式变为电属性';
  if (move.type === 'Normal' && abilityId === 'dragonize') return '一般招式变为龙属性，威力提高 20%';
  if (abilityId === 'liquid-voice' && SOUND_MOVE_IDS.has(move.id)) return '声音招式变为水属性';
  if (abilityId === 'protean' || abilityId === 'libero') return '属性随招式变化';
  if (abilityId === 'unaware' && direction !== 'immunity') return '无视能力阶级';

  if (direction === 'reduction') {
    if (abilityId === 'thick-fat' && (move.type === 'Fire' || move.type === 'Ice')) return `${TYPE_LABELS[move.type]}属性伤害减半`;
    if (abilityId === 'heatproof' && move.type === 'Fire') return '火属性伤害减半';
    if (abilityId === 'water-bubble' && move.type === 'Fire') return '火属性伤害减半';
    if (abilityId === 'purifying-salt' && move.type === 'Ghost') return '幽灵属性伤害减半';
    if (abilityId === 'solid-rock' || abilityId === 'filter' || abilityId === 'prism-armor') return '效果绝佳伤害减弱';
    if (abilityId === 'fur-coat' && move.category === 'Physical') return '物理招式伤害减半';
    if (abilityId === 'ice-scales' && move.category === 'Special') return '特殊招式伤害减半';
    if (abilityId === 'multiscale') return '满 HP 伤害减弱';
    if (abilityId === 'aura-guard') return '接触招式伤害减半';
  }

  if (direction === 'boost') {
    if (abilityId === 'dry-skin' && move.type === 'Fire') return '火属性伤害增加';
    if (abilityId === 'huge-power' || abilityId === 'pure-power') return '物理攻击提高';
    if (abilityId === 'water-bubble' && move.type === 'Water') return '水属性招式增强';
    if (abilityId === 'adaptability') return '本系招式增强';
    if (abilityId === 'technician') return '低威力招式增强';
    if (abilityId === 'fairy-aura') return '妖精属性招式增强';
    if (abilityId === 'mega-sol') return '自身招式按晴天处理';
    if (abilityId === 'tough-claws') return '接触招式增强';
    if (abilityId === 'iron-fist') return '拳类招式增强';
    if (abilityId === 'strong-jaw') return '啃咬类招式增强';
    if (abilityId === 'mega-launcher') return '波动类招式增强';
    if (abilityId === 'sharpness') return '切割类招式增强';
    if (abilityId === 'reckless') return '反作用力招式增强';
    if (abilityId === 'mold-breaker') return '无视防守特性影响';
    if (abilityId === 'sand-force') return '沙暴中招式增强';
    if (abilityId === 'solar-power') return '晴天特攻增强';
    if (abilityId === 'hustle') return '物理招式增强';
    if (abilityId === 'sheer-force') return '追加效果招式增强';
    if (abilityId === 'scrappy') return '一般和格斗招式可命中幽灵属性';
    if (abilityId === 'analytic') return '后手招式增强';
    if (abilityId === 'sniper') return '会心伤害增强';
  }

  return undefined;
}

function abilityEffectChip({
  side,
  abilityId,
  actual,
  without,
  move,
}: {
  side: 'attacker' | 'defender';
  abilityId?: string;
  actual: number[];
  without: number[];
  move: AppMove;
}): DamageAbilityEffect | undefined {
  if (!abilityId || sameDamageRolls(actual, without)) return undefined;
  const ability = abilities.find((candidate) => candidate.id === abilityId);
  if (!ability) return undefined;

  const actualMax = actual.length > 0 ? Math.max(...actual) : 0;
  const withoutMax = without.length > 0 ? Math.max(...without) : 0;
  const direction: DamageAbilityEffect['direction'] =
    actualMax === 0 && withoutMax > 0
      ? 'immunity'
      : actualMax > withoutMax
        ? 'boost'
        : actualMax < withoutMax
          ? 'reduction'
          : 'changed';
  const sideLabel = side === 'attacker' ? '进攻特性' : '防守特性';
  const text =
    specificAbilityEffectText(abilityId, direction, move)
      ?? (direction === 'immunity'
      ? '免疫'
      : direction === 'boost'
        ? '增强'
        : direction === 'reduction'
          ? '减伤'
          : '修正');

  return {
    side,
    abilityId,
    label: `${sideLabel}：${ability.chineseName}`,
    text,
    direction,
  };
}

function knownAbilityEffectChip({
  side,
  abilityId,
  move,
  actual,
  opposingAbilityId,
  typeEffectiveness,
}: {
  side: 'attacker' | 'defender';
  abilityId?: string;
  move: AppMove;
  actual: number[];
  opposingAbilityId?: string;
  typeEffectiveness?: number;
}): DamageAbilityEffect | undefined {
  if (!abilityId) return undefined;
  const ability = abilities.find((candidate) => candidate.id === abilityId);
  if (!ability) return undefined;
  const actualMax = actual.length > 0 ? Math.max(...actual) : 0;
  const sideLabel = side === 'attacker' ? '进攻特性' : '防守特性';

  if (side === 'defender' && MOLD_BREAKER_ABILITIES.has(opposingAbilityId ?? '')) return undefined;

  const typeImmunityText = TYPE_IMMUNITY_ABILITY_TEXT[abilityId]?.[move.type];
  if (side === 'defender' && typeImmunityText && actualMax === 0 && (typeEffectiveness ?? 1) > 0) {
    return {
      side,
      abilityId,
      label: `${sideLabel}：${ability.chineseName}`,
      text: typeImmunityText,
      direction: 'immunity',
    };
  }

  if (side === 'defender' && abilityId === 'soundproof' && SOUND_MOVE_IDS.has(move.id) && actualMax === 0) {
    return {
      side,
      abilityId,
      label: `${sideLabel}：${ability.chineseName}`,
      text: '声音招式无效',
      direction: 'immunity',
    };
  }

  if (side === 'defender' && abilityId === 'bulletproof' && BULLET_BOMB_MOVE_IDS.has(move.id) && actualMax === 0) {
    return {
      side,
      abilityId,
      label: `${sideLabel}：${ability.chineseName}`,
      text: '球和弹类招式无效',
      direction: 'immunity',
    };
  }

  return undefined;
}

function uniqueAbilityEffects(effects: Array<DamageAbilityEffect | undefined>): DamageAbilityEffect[] {
  const seen = new Set<string>();
  return effects.filter((effect): effect is DamageAbilityEffect => {
    if (!effect) return false;
    const key = `${effect.side}|${effect.abilityId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function damageEventEffects({
  defenderAbilityId,
  damages,
  defenderHp,
  attackerTypes,
}: {
  defenderAbilityId?: string;
  damages: number[];
  defenderHp: number;
  attackerTypes: PokemonType[];
}): DamageEventEffect[] {
  if (!defenderAbilityId) return [];
  const ability = abilities.find((candidate) => candidate.id === defenderAbilityId);
  if (!ability) return [];

  const label = `防守特性：${ability.chineseName}`;
  const maxDamage = damages.length > 0 ? Math.max(...damages) : 0;

  if (defenderAbilityId === 'spicy-spray' && maxDamage > 0 && !attackerTypes.includes('Fire')) {
    return [{
      side: 'attacker',
      abilityId: defenderAbilityId,
      label,
      text: '攻击方会陷入灼伤',
      kind: 'status',
    }];
  }

  if (defenderAbilityId === 'innards-out' && defenderHp > 0 && maxDamage >= defenderHp) {
    const koRolls = damages.filter((damage) => damage >= defenderHp).length;
    const chance = damages.length > 0 ? (koRolls / damages.length) * 100 : 0;
    return [{
      side: 'attacker',
      abilityId: defenderAbilityId,
      label,
      text: chance >= 100
        ? `防守方被击倒时，攻击方受到 ${defenderHp} 反伤`
        : `击倒防守方时，攻击方受到 ${defenderHp} 反伤（触发概率 ${percentText(chance)}）`,
      kind: 'damage',
      chance,
      damage: defenderHp,
    }];
  }

  return [];
}

function itemEffectChip({
  side,
  itemId,
  actual,
  without,
}: {
  side: 'attacker' | 'defender';
  itemId?: string;
  actual: number[];
  without: number[];
}): DamageItemEffect | undefined {
  if (!itemId || sameDamageRolls(actual, without)) return undefined;
  const item = items.find((candidate) => candidate.id === itemId);
  if (!item) return undefined;

  const actualMax = actual.length > 0 ? Math.max(...actual) : 0;
  const withoutMax = without.length > 0 ? Math.max(...without) : 0;
  if (actualMax === withoutMax) return undefined;

  return {
    side,
    itemId,
    label: `${side === 'attacker' ? '进攻道具' : '防守道具'}：${item.chineseName}`,
    text: item.effectSummary,
    direction: actualMax > withoutMax ? 'boost' : 'reduction',
  };
}

function uniqueItemEffects(effects: Array<DamageItemEffect | undefined>): DamageItemEffect[] {
  const seen = new Set<string>();
  return effects.filter((effect): effect is DamageItemEffect => {
    if (!effect) return false;
    const key = `${effect.side}|${effect.itemId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const BASE_STATS_DECLARATION = {
  ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
  evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
};

const STAT_STAGE_KEYS = ['attack', 'defense', 'specialAttack', 'specialDefense', 'speed'] as const;

// ── Config builders ──

/** Build a calc config by copying all relevant fields from a team member. */
export function buildCalcConfigFromTeamMember(member: TeamMember): CalcSideConfig {
  const selectedMoveId =
    member.moveIds
      .map((moveId) => moves.find((move) => move.id === moveId))
      .find((move) => move?.category !== 'Status')?.id ?? member.moveIds[0];
  return {
    source: 'team-member',
    sourceMemberId: member.id,
    pokemonId: member.pokemonId,
    formId: member.formId,
    abilityId: member.abilityId,
    itemId: member.itemId,
    moveIds: [...member.moveIds],
    selectedMoveId,
    nature: member.nature,
    statPoints: { ...member.statPoints },
    statStages: {},
    level: 50,
  };
}

export type CalcRole = 'attacker' | 'defender';
export type MoveCategoryHint = 'Physical' | 'Special' | 'Status' | 'unknown';

/**
 * Doubles attacks brought for the effect rather than the damage, passed over when a preset picks
 * the move to calculate. Only 击掌奇袭 so far: in the doubles top 60 it is the one such move that
 * ever tops a Pokémon's attacking list (炽焰咆哮虎). Singles keeps it — there it is free STAB chip
 * (Mega 长耳兔) — and damaging priority like 神速 / 突袭 stays in both formats.
 */
const DOUBLES_PRESET_SKIPPED_MOVE_IDS = new Set(['fake-out']);

/** One Pokémon's environment usage, each list in PokeDB's usage order (most-used first). */
export type CalcEnvironmentPreset = {
  moveIds?: string[];
  itemIds?: string[];
  abilityIds?: string[];
  natureIds?: string[];
};

/**
 * Build a temporary calc config without copying team SP or other persisted member tuning.
 *
 * With a `preset`, a fresh pick starts on what the environment runs — the most-used attacking
 * move, item, ability and nature that are legal for it (轰擂金刚猩: 青草滑梯 / 奇迹种子 /
 * 青草制造者 / 固执). A Mega Stone brings its Mega form and that form's ability, the same rule as
 * the editor's form picker. SP is never preset: spreads vary too much to guess.
 */
export function buildTemporaryCalcConfig(params: {
  pokemonId: string;
  role: CalcRole;
  moveCategory?: MoveCategoryHint;
  preset?: CalcEnvironmentPreset;
  /** The format the preset came from; decides which utility attacks the preset passes over. */
  battleType?: BattleTypeOption;
}): CalcSideConfig {
  const entry = pokemon.find((p) => p.id === params.pokemonId);
  const preset = params.preset ?? {};

  const attackingMoves = entry ? currentRuleMovesForPokemon(entry.id).filter((move) => move.category !== 'Status') : [];
  const usedAttackingMoveIds = (preset.moveIds ?? []).filter((id) => attackingMoves.some((move) => move.id === id));
  const skipped = params.battleType === 'doubles' ? DOUBLES_PRESET_SKIPPED_MOVE_IDS : new Set<string>();
  const selectedMoveId =
    usedAttackingMoveIds.find((id) => !skipped.has(id)) ?? usedAttackingMoveIds[0] ?? attackingMoves[0]?.id;
  const moveIds = selectedMoveId
    ? Array.from(new Set([selectedMoveId, ...usedAttackingMoveIds])).slice(0, 4)
    : entry
      ? [entry.learnableMoves[0] ?? 'protect']
      : [];

  const selectableItemIds = new Set(entry ? currentRuleSelectableItemsForPokemon(entry.id).map((item) => item.id) : []);
  const itemId = (preset.itemIds ?? []).find((id) => selectableItemIds.has(id));
  const megaForm = entry ? findMegaFormByItem(entry, itemId) : undefined;
  const abilityId = megaForm?.abilities[0] ?? (preset.abilityIds ?? []).find((id) => entry?.abilities.includes(id)) ?? entry?.abilities[0];

  const statPoints: StatPoints = {};
  let nature: string = currentRuleNatureOptions.find((option) => option.neutral)?.id ?? '认真';
  if (!currentRuleNatureOptions.some((option) => option.id === nature)) nature = currentRuleNatureOptions[0]?.id ?? '爽朗';
  nature = (preset.natureIds ?? []).find((id) => currentRuleNatureOptions.some((option) => option.id === id)) ?? nature;

  return {
    source: 'temporary',
    pokemonId: params.pokemonId,
    formId: megaForm?.id,
    abilityId,
    itemId,
    moveIds,
    selectedMoveId: moveIds[0],
    nature,
    statPoints,
    statStages: {},
    level: 50,
  };
}

// ── Main adapter ──

const gen = Generations.get(9);

export function computeDamage(input: DamageAdapterInput): DamageAdapterResult {
  const warnings: string[] = [];
  const assumptions: string[] = [];
  const blockedReasons: string[] = [];
  const makeBase = (): DamageAdapterResult => ({
    status: 'invalid-input', warnings, assumptions, blockedReasons,
    derivedSpreadDamage: false,
    dataVersionId: currentDataVersion.id, ruleSetId: currentRuleSet.id,
  });

  const attackerConfig = input.attacker;
  const defenderConfig = input.defender;

  // ── Validate SP ──
  const attackerSpIssues = validateStatPoints(attackerConfig.statPoints);
  const defenderSpIssues = validateStatPoints(defenderConfig.statPoints);
  if (attackerSpIssues.length > 0) {
    attackerSpIssues.forEach((r) => blockedReasons.push(`进攻方: ${r}`));
    return { ...makeBase(), status: 'blocked', attackerConfig, defenderConfig };
  }
  if (defenderSpIssues.length > 0) {
    defenderSpIssues.forEach((r) => blockedReasons.push(`防守方: ${r}`));
    return { ...makeBase(), status: 'blocked', attackerConfig, defenderConfig };
  }

  // ── Required fields ──
  if (!attackerConfig.pokemonId || !defenderConfig.pokemonId) {
    blockedReasons.push('未选择进攻方或防守方。');
    return { ...makeBase(), status: 'invalid-input', attackerConfig, defenderConfig };
  }
  if (!attackerConfig.selectedMoveId) {
    blockedReasons.push('未选择招式。');
    return { ...makeBase(), status: 'invalid-input', attackerConfig, defenderConfig };
  }

  // ── Resolve Pokémon ──
  const attackerEntry = pokemon.find((p) => p.id === attackerConfig.pokemonId);
  const defenderEntry = pokemon.find((p) => p.id === defenderConfig.pokemonId);
  if (!attackerEntry) {
    blockedReasons.push(`攻击方 Pokémon "${attackerConfig.pokemonId}" 不在图鉴中。`);
    return { ...makeBase(), status: 'invalid-input', attackerConfig, defenderConfig };
  }
  if (!defenderEntry) {
    blockedReasons.push(`防守方 Pokémon "${defenderConfig.pokemonId}" 不在图鉴中。`);
    return { ...makeBase(), status: 'invalid-input', attackerConfig, defenderConfig };
  }

  const attackerForm = findBattleForm(attackerEntry.id, attackerConfig.formId) ?? findBattleForm(attackerEntry.id, attackerEntry.id);
  const defenderForm = findBattleForm(defenderEntry.id, defenderConfig.formId) ?? findBattleForm(defenderEntry.id, defenderEntry.id);
  if (!attackerForm || !defenderForm) {
    blockedReasons.push('无法解析战斗形态。');
    return { ...makeBase(), status: 'blocked', attackerConfig, defenderConfig };
  }

  // ── Resolve move ──
  const projectMove = moves.find((m) => m.id === attackerConfig.selectedMoveId);
  if (!projectMove) {
    blockedReasons.push(`招式 "${attackerConfig.selectedMoveId}" 不在目录中。`);
    return { ...makeBase(), status: 'invalid-input', attackerConfig, defenderConfig };
  }
  if (!projectMove.learnableByPokemonIds.includes(attackerEntry.id)) {
    blockedReasons.push(`招式 "${projectMove.chineseName}" 不在 ${attackerForm.chineseName} 的当前规则可学会招式列表中。`);
    return { ...makeBase(), status: 'blocked', attackerConfig, defenderConfig, move: projectMove };
  }
  if (projectMove.category === 'Status') {
    blockedReasons.push(`"${projectMove.chineseName}" 是变化招式，不适用伤害计算。`);
    return { ...makeBase(), status: 'blocked', attackerConfig, defenderConfig, move: projectMove };
  }

  const spread = deriveSpreadDamage(projectMove, input.battleType);

  // ── Species lookup ──
  const attackerCalcName = calcSpeciesId(attackerForm.id);
  const defenderCalcName = calcSpeciesId(defenderForm.id);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const calcAttackerSpecies = (gen.species as any).get(attackerCalcName);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const calcDefenderSpecies = (gen.species as any).get(defenderCalcName);
  if (!calcAttackerSpecies) {
    blockedReasons.push(`计算引擎暂不识别攻击方 "${attackerForm.chineseName}"。`);
    return { ...makeBase(), status: 'blocked', attackerConfig, defenderConfig, attacker: attackerForm, attackerBattleForm: attackerForm };
  }
  if (!calcDefenderSpecies) {
    blockedReasons.push(`计算引擎暂不识别防守方 "${defenderForm.chineseName}"。`);
    return { ...makeBase(), status: 'blocked', attackerConfig, defenderConfig, defender: defenderForm, defenderBattleForm: defenderForm };
  }

  const calcMoveName = calcMoveId(projectMove.id);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const calcMove = (gen.moves as any).get(calcMoveName);
  if (!calcMove) {
    blockedReasons.push(`计算引擎暂不识别招式 "${projectMove.chineseName}"。`);
    return { ...makeBase(), status: 'blocked', attackerConfig, defenderConfig, move: projectMove };
  }

  // ── Battle stats ──
  const attackerStats = calculateBattleStats(attackerForm.baseStats, attackerConfig.statPoints, 50, attackerConfig.nature);
  const defenderStats = calculateBattleStats(defenderForm.baseStats, defenderConfig.statPoints, 50, defenderConfig.nature);
  const attackerBoosts = statStagesToBoosts(attackerConfig.statStages);
  const defenderBoosts = statStagesToBoosts(defenderConfig.statStages);
  const legacyAttackerBoosts = {
    ...attackerBoosts,
    atk: attackerBoosts.atk || input.attackStage || 0,
    spa: attackerBoosts.spa || input.specialAttackStage || input.attackStage || 0,
  };
  const legacyDefenderBoosts = {
    ...defenderBoosts,
    def: defenderBoosts.def || input.defenseStage || 0,
    spd: defenderBoosts.spd || input.specialDefenseStage || input.defenseStage || 0,
  };

  const terrain: TerrainOption = input.terrain ?? '无场地';
  const moveCounter = clampMoveCounter(projectMove.id, input.moveCounter ?? 0, input.battleType);
  const hazard = entryHazardDamage({
    hazards: input.hazards ?? NO_ENTRY_HAZARDS,
    maxHp: defenderStats.hp,
    types: defenderForm.types,
    abilityId: defenderConfig.abilityId,
    itemId: defenderConfig.itemId,
  });
  // The hit lands on what the hazards left, so 多重鳞片 and other full-HP effects drop out.
  const defenderCurrentHp = Math.max(1, defenderStats.hp - hazard.damage);

  try {
    const runCalculation = (mode: 'actual' | 'without-attacker-ability' | 'without-defender-ability' | 'without-attacker-item' | 'without-defender-item' | 'without-terrain') => {
      const activeAttackerAbilityId = mode === 'without-attacker-ability' ? undefined : attackerConfig.abilityId;
      const activeDefenderAbilityId = mode === 'without-defender-ability' ? undefined : defenderConfig.abilityId;
      const calcWeather = effectiveWeatherForMove(input.weather, activeAttackerAbilityId);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const field = new (Field as any)({
        gameType: input.battleType === 'doubles' ? 'Doubles' : 'Singles',
        weather: WEATHER_MAP[calcWeather],
        terrain: mode === 'without-terrain' ? undefined : TERRAIN_MAP[terrain],
        attackerSide: new Side(), defenderSide: new Side(),
      });
      const calcMoveObj = new Move(9, calcMove.name, {
        isCrit: input.isCritical,
        overrides: projectMoveOverrides(projectMove, activeAttackerAbilityId, calcWeather, moveCounter),
      });
      const attackerPoke = new Pokemon(9, calcAttackerSpecies.name, {
        level: 50,
        ability: activeAttackerAbilityId ? calcAbilityName(activeAttackerAbilityId) : NO_ABILITY,
        item: mode === 'without-attacker-item' ? undefined : attackerConfig.itemId ? calcItemName(attackerConfig.itemId) : undefined,
        nature: calcNatureName(attackerConfig.nature),
        curHP: attackerStats.hp,
        ivs: BASE_STATS_DECLARATION.ivs,
        evs: statPointsToEvs(attackerConfig.statPoints),
        boosts: legacyAttackerBoosts,
        overrides: speciesOverrides(attackerForm),
      });
      const defenderPoke = new Pokemon(9, calcDefenderSpecies.name, {
        level: 50,
        ability: activeDefenderAbilityId ? calcAbilityName(activeDefenderAbilityId) : NO_ABILITY,
        item: mode === 'without-defender-item' ? undefined : defenderConfig.itemId ? calcItemName(defenderConfig.itemId) : undefined,
        nature: calcNatureName(defenderConfig.nature),
        curHP: defenderCurrentHp,
        ivs: BASE_STATS_DECLARATION.ivs,
        evs: statPointsToEvs(defenderConfig.statPoints),
        boosts: legacyDefenderBoosts,
        overrides: speciesOverrides(defenderForm),
      });
      const calcResult = calculate(gen, attackerPoke, defenderPoke, calcMoveObj, field);
      const damageData = (calcResult as unknown as Record<string, unknown>)?.damage;
      const engineDamages = normalizeDamageRolls(damageData);
      const damages = auraGuardApplies(activeDefenderAbilityId, activeAttackerAbilityId, Boolean(calcResult.move.flags.contact))
        ? halveDamageRolls(engineDamages)
        : engineDamages;
      // The engine rewrites power (扫墓 via our override, 广域战力 / 大地波动 / 气象球 by field) and
      // turns 广域战力 into a spread move on Psychic Terrain; read both back rather than re-derive.
      const basePower = calcResult.rawDesc.moveBP ?? calcMoveObj.bp;
      const hitsAllFoes = calcResult.move.target === 'allAdjacentFoes' || calcResult.move.target === 'allAdjacent';
      return { attackerPoke, defenderPoke, damages, basePower, hitsAllFoes };
    };

    const actualCalc = runCalculation('actual');
    const damages = actualCalc.damages;
    const hp = defenderStats.hp;

    const minDmg = damages.length > 0 ? Math.min(...damages) : 0;
    const maxDmg = damages.length > 0 ? Math.max(...damages) : 0;
    const minPct = hp > 0 ? Math.round((minDmg / hp) * 1000) / 10 : 0;
    const maxPct = hp > 0 ? Math.round((maxDmg / hp) * 1000) / 10 : 0;

    // Damage and percentages stay the move's own; the KO odds run against the HP left after hazards.
    const hazardFainted = hazard.damage >= hp;
    const remainingHp = hp - hazard.damage;
    const oneHitKoChance = hazardFainted ? 100 : damages.length > 0 ? (damages.filter((damage) => damage >= remainingHp).length / damages.length) * 100 : 0;
    const twoHitKoCombos = damages.flatMap((first) => damages.map((second) => first + second));
    const twoHitKoChance = hazardFainted ? 100 : twoHitKoCombos.length > 0 ? (twoHitKoCombos.filter((damage) => damage >= remainingHp).length / twoHitKoCombos.length) * 100 : 0;

    let possibleHkoText: string | undefined;
    if (hazardFainted) possibleHkoText = '入场时即被击倒';
    else if (maxDmg <= 0) possibleHkoText = '无法造成伤害';
    else if (oneHitKoChance >= 100) possibleHkoText = '确定一击击杀';
    else if (oneHitKoChance > 0) possibleHkoText = `一击击杀概率 ${percentText(oneHitKoChance)}`;
    else if (twoHitKoChance >= 100) possibleHkoText = '确定两击击杀';
    else if (twoHitKoChance > 0) possibleHkoText = `两击击杀概率 ${percentText(twoHitKoChance)}`;
    else possibleHkoText = '通常需要三次以上攻击';
    if (hazard.damage > 0 && !hazardFainted && maxDmg > 0) possibleHkoText += '（含入场伤害）';

    const offensiveStatLabel = projectMove.category === 'Physical' ? '攻击' : '特攻';
    const defensiveStatLabel = projectMove.category === 'Physical' ? '防御' : '特防';
    const offensiveStatValue = projectMove.category === 'Physical' ? actualCalc.attackerPoke.rawStats.atk : actualCalc.attackerPoke.rawStats.spa;
    const defensiveStatValue = projectMove.category === 'Physical' ? actualCalc.defenderPoke.rawStats.def : actualCalc.defenderPoke.rawStats.spd;
    const displayedWeather = effectiveWeatherForMove(input.weather, attackerConfig.abilityId);
    const attackerGrounded = isGrounded(attackerForm.types, attackerConfig.abilityId, attackerConfig.itemId);
    const defenderGrounded = isGrounded(defenderForm.types, defenderConfig.abilityId, defenderConfig.itemId);
    const displayedMoveType = effectiveMoveType(projectMove, attackerConfig.abilityId, displayedWeather, terrain, attackerGrounded);
    const hitsAllFoes = spread || (input.battleType === 'doubles' && actualCalc.hitsAllFoes);

    const conditionEffects: string[] = [];
    const counter = MOVE_COUNTERS[projectMove.id];
    if (counter) {
      conditionEffects.push(`${projectMove.chineseName} · ${counter.chipLabel} ${moveCounter} ${counter.unit} · 威力 ${counter.power(moveCounter)}`);
    }
    if (terrain !== '无场地') {
      const withoutTerrain = runCalculation('without-terrain');
      if (!sameDamageRolls(damages, withoutTerrain.damages)) {
        if (attackerGrounded && TERRAIN_BOOST_TYPE[terrain] === displayedMoveType) conditionEffects.push(`${terrain} ×1.3`);
        if (defenderGrounded && terrain === '薄雾场地' && displayedMoveType === 'Dragon') conditionEffects.push(`${terrain} ×0.5`);
        if (defenderGrounded && terrain === '青草场地' && GRASSY_HALVED_MOVE_IDS.has(projectMove.id)) conditionEffects.push(`${terrain} · 伤害减半`);
        if (actualCalc.basePower !== withoutTerrain.basePower) {
          conditionEffects.push(`${projectMove.chineseName} · ${terrain}下威力 ${actualCalc.basePower}`);
        }
      }
    }
    conditionEffects.push(...hazard.chips);
    const attackerStabTypes = attackerTypesForStab(attackerForm.types, displayedMoveType, attackerConfig.abilityId);
    const typeEffectiveness = displayedTypeEffectiveness(displayedMoveType, defenderForm.types, attackerConfig.abilityId);
    const weather = weatherImpact(displayedMoveType, displayedWeather);
    const withoutAttackerAbility = runCalculation('without-attacker-ability').damages;
    const withoutDefenderAbility = runCalculation('without-defender-ability').damages;
    const withoutAttackerItem = runCalculation('without-attacker-item').damages;
    const withoutDefenderItem = runCalculation('without-defender-item').damages;
    const abilityEffects = uniqueAbilityEffects([
      knownAbilityEffectChip({
        side: 'attacker',
        abilityId: attackerConfig.abilityId,
        opposingAbilityId: defenderConfig.abilityId,
        move: projectMove,
        actual: damages,
        typeEffectiveness,
      }),
      knownAbilityEffectChip({
        side: 'defender',
        abilityId: defenderConfig.abilityId,
        opposingAbilityId: attackerConfig.abilityId,
        move: projectMove,
        actual: damages,
        typeEffectiveness,
      }),
      abilityEffectChip({ side: 'attacker', abilityId: attackerConfig.abilityId, actual: damages, without: withoutAttackerAbility, move: projectMove }),
      abilityEffectChip({ side: 'defender', abilityId: defenderConfig.abilityId, actual: damages, without: withoutDefenderAbility, move: projectMove }),
    ]);
    const itemEffects = uniqueItemEffects([
      itemEffectChip({ side: 'attacker', itemId: attackerConfig.itemId, actual: damages, without: withoutAttackerItem }),
      itemEffectChip({ side: 'defender', itemId: defenderConfig.itemId, actual: damages, without: withoutDefenderItem }),
    ]);
    const eventEffects = damageEventEffects({
      defenderAbilityId: defenderConfig.abilityId,
      damages,
      defenderHp: remainingHp,
      attackerTypes: attackerForm.types,
    });

    warnings.push('使用 @smogon/calc Gen9 伤害公式，并代入本项目采集的 Champions 招式参数与 SP 能力值。');
    assumptions.push(
      'Damage formula: @smogon/calc Gen9.',
      'Move parameters: project Champions move catalog power/type/category/targetScope.',
      'Stats: project Champions SP v1 stat formula at Lv.50.',
      `进攻方能力值: ${attackerStats.attack} Atk / ${attackerStats.specialAttack} SpA / ${attackerStats.speed} Spe`,
      `防守方 HP: ${defenderStats.hp}, Def: ${defenderStats.defense}, SpD: ${defenderStats.specialDefense}`,
    );
    if (input.isCritical) assumptions.push('Battle context: move is treated as a critical hit.');
    if (hazard.damage > 0) {
      assumptions.push(`Battle context: defender loses ${hazard.damage} HP to entry hazards before the hit.`);
    } else if (defenderConfig.abilityId === 'multiscale') {
      assumptions.push('Battle context: defender is treated as full HP for Multiscale.');
    }

    return {
      ...makeBase(),
      status: 'experimental-success',
      accuracyLevel: 'experimental-mainline-approximation',
      attacker: attackerForm, defender: defenderForm,
      attackerBattleForm: attackerForm, defenderBattleForm: defenderForm,
      attackerConfig, defenderConfig,
      move: projectMove, derivedSpreadDamage: hitsAllFoes,
      damageRolls: damages, minDamage: minDmg, maxDamage: maxDmg,
      minPercent: minPct, maxPercent: maxPct, possibleHkoText,
      oneHitKoChance,
      twoHitKoChance,
      abilityEffects,
      itemEffects,
      eventEffects,
      defenderHp: defenderStats.hp,
      hazardDamage: hazard.damage,
      attackerStats,
      defenderStats,
      offensiveStatLabel,
      offensiveStatValue,
      defensiveStatLabel,
      defensiveStatValue,
      effectiveMoveType: displayedMoveType,
      stabMultiplier: attackerStabTypes.includes(displayedMoveType) ? 1.5 : 1,
      typeEffectiveness,
      typeEffectivenessText: typeEffectivenessText(typeEffectiveness),
      weatherMultiplier: weather.multiplier,
      weatherText: weather.text,
      conditionEffects,
      effectiveBasePower: actualCalc.basePower,
      spreadMultiplier: hitsAllFoes ? 0.75 : 1,
    };
  } catch (error) {
    blockedReasons.push(`计算引擎内部错误: ${error instanceof Error ? error.message : String(error)}`);
    return { ...makeBase(), status: 'blocked', attackerConfig, defenderConfig, move: projectMove };
  }
}

// ── Helpers ──

function calcNatureName(uiNature: string): string {
  const option = currentRuleNatureOptions.find((candidate) => candidate.id === uiNature);
  if (!option) return 'Serious';
  return `${option.enName.slice(0, 1).toUpperCase()}${option.enName.slice(1)}`;
}

function overrideCalcStats(poke: unknown, stats: { hp: number; attack: number; defense: number; specialAttack: number; specialDefense: number; speed: number }): void {
  const s = poke as Record<string, unknown>;
  if (s.rawStats) {
    const rs = s.rawStats as Record<string, number>;
    rs.hp = stats.hp; rs.atk = stats.attack; rs.def = stats.defense;
    rs.spa = stats.specialAttack; rs.spd = stats.specialDefense; rs.spe = stats.speed;
  }
  if (s.stats) {
    const st = s.stats as Record<string, number>;
    st.hp = stats.hp; st.atk = stats.attack; st.def = stats.defense;
    st.spa = stats.specialAttack; st.spd = stats.specialDefense; st.spe = stats.speed;
  }
}

function overrideCalcTypes(poke: unknown, types: PokemonType[]): void {
  const s = poke as Record<string, unknown>;
  s.types = types.slice(0, 2);
}
