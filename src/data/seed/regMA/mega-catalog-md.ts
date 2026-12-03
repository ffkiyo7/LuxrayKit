// M-D Mega form catalog
// Hand-authored on 2026-12-03 for the four Mega Evolutions the official M-D announcement
// (https://news.pokemon-home.com/en/page/878.html) names as newly allowed: Mega Latias, Mega Latios,
// Mega Heatran and Mega Tatsugiri. The announcement gives no stats, so types, base stats and
// abilities come from the Pokémon Showdown champions data (data/pokedex.ts at commit 3d2b7c4d040a,
// `Latias-Mega` / `Latios-Mega` / `Heatran-Mega` / `Tatsugiri-{Curly,Droopy,Stretchy}-Mega`).
//
// - mega-latias / mega-latios   The original Gen 6 Megas; stats and Levitate match the Gen 6 data.
// - mega-heatran                New in Champions. Showdown: Fire/Steel, Water Compaction.
// - mega-tatsugiri-*            New in Champions. "Mega Tatsugiri" covers all three forms, which
//                               share Tatsugirinite, stats and Special Order; they differ only in
//                               artwork, so each form keeps its own row to stay attached to its
//                               parent catalog row.
//
// Re-check the Heatran and Tatsugiri abilities against PokeDB once season M-9 detail pages exist,
// as was done for the M-C Megas.
import type { PokemonForm } from '../../../types';

const mdMegaRefs = ['reg-md-official-mega-list', 'showdown-champions-mod', 'manual-seed-review'];
const artwork = (id: string) => `/assets/pokemon/thumbs/${id}.png`;

const mdMega = (
  id: string,
  pokemonId: string,
  englishName: string,
  chineseName: string,
  japaneseName: string,
  requiredItemId: string,
  types: PokemonForm['types'],
  baseStats: PokemonForm['baseStats'],
  abilities: string[],
): PokemonForm => ({
  id,
  pokemonId,
  name: englishName,
  chineseName,
  englishName,
  japaneseName,
  iconRef: artwork(id),
  isMega: true,
  requiredItemId,
  types,
  baseStats,
  abilities,
  legalInCurrentRule: true,
  sourceRefs: mdMegaRefs,
});

const tatsugiriMegaStats = { hp: 68, attack: 65, defense: 90, specialAttack: 135, specialDefense: 125, speed: 92 };

export const mdMegaFormsByParentId: Record<string, PokemonForm[]> = {
  'latias': [
    mdMega('mega-latias', 'latias', 'Mega Latias', '超级拉帝亚斯', 'メガラティアス', 'latiasite', ['Dragon', 'Psychic'], { hp: 80, attack: 100, defense: 120, specialAttack: 140, specialDefense: 150, speed: 110 }, ['levitate']),
  ],
  'latios': [
    mdMega('mega-latios', 'latios', 'Mega Latios', '超级拉帝欧斯', 'メガラティオス', 'latiosite', ['Dragon', 'Psychic'], { hp: 80, attack: 130, defense: 100, specialAttack: 160, specialDefense: 120, speed: 110 }, ['levitate']),
  ],
  'heatran': [
    mdMega('mega-heatran', 'heatran', 'Mega Heatran', '超级席多蓝恩', 'メガヒードラン', 'heatranite', ['Fire', 'Steel'], { hp: 91, attack: 120, defense: 106, specialAttack: 175, specialDefense: 141, speed: 67 }, ['water-compaction']),
  ],
  'tatsugiri-curly': [
    mdMega('mega-tatsugiri-curly', 'tatsugiri-curly', 'Mega Tatsugiri', '超级米立龙（上弓姿势）', 'メガシャリタツ（そったすがた）', 'tatsugirinite', ['Dragon', 'Water'], tatsugiriMegaStats, ['special-order']),
  ],
  'tatsugiri-droopy': [
    mdMega('mega-tatsugiri-droopy', 'tatsugiri-droopy', 'Mega Tatsugiri', '超级米立龙（下垂姿势）', 'メガシャリタツ（たれたすがた）', 'tatsugirinite', ['Dragon', 'Water'], tatsugiriMegaStats, ['special-order']),
  ],
  'tatsugiri-stretchy': [
    mdMega('mega-tatsugiri-stretchy', 'tatsugiri-stretchy', 'Mega Tatsugiri', '超级米立龙（平挺姿势）', 'メガシャリタツ（のびたすがた）', 'tatsugirinite', ['Dragon', 'Water'], tatsugiriMegaStats, ['special-order']),
  ],
};

// Tatsugirinite fits all three Tatsugiri forms, so it is deliberately NOT in this one-parent map:
// its parents are listed on its megaStoneRows entry in catalog.ts instead.
export const mdMegaStoneParentMap: Record<string, string> = {
  'heatranite': 'heatran',
  'latiasite': 'latias',
  'latiosite': 'latios',
};

export const mdMegaCapableBaseIds = new Set(Object.keys(mdMegaFormsByParentId));
