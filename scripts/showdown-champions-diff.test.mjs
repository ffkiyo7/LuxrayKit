import { describe, expect, it } from 'vitest';
import { applyMovePatches, championsPp, compareDex, isCode, parseShowdownTable, resolveModTable } from './showdown-champions-diff.mjs';

describe('championsPp', () => {
  it('maps Showdown PP onto the Champions PP table', () => {
    expect([5, 10, 15, 20, 30, 35, 40].map(championsPp)).toEqual([8, 12, 16, 20, 20, 20, 20]);
  });
});

const moveRow = (id, fields) => `  {
    id: '${id}',
    chineseName: '测试',
    englishName: 'Test',
    type: 'Normal',
    category: '${fields.category ?? 'Physical'}',
${fields.power === undefined ? '' : `    power: ${fields.power},\n`}${fields.accuracy === undefined ? '' : `    accuracy: ${fields.accuracy},\n`}    pp: 10,
    legalInCurrentRule: true,
    learnableByPokemonIds: [${(fields.learners ?? []).map((id) => `'${id}'`).join(', ')}],
    sourceRefs: moveSourceRefs,
  },`;

const fakeShowdown = (overrides = {}) => ({
  moves: {
    rockslide: { name: 'Rock Slide', type: 'Rock', category: 'Physical', basePower: 75, accuracy: 95, pp: 10 },
    protect: { name: 'Protect', type: 'Normal', category: 'Status', basePower: 0, accuracy: true, pp: 5 },
    tackle: { name: 'Tackle', type: 'Normal', category: 'Physical', basePower: 40, accuracy: 100, pp: 35, isNonstandard: 'Past' },
    ...overrides.moves,
  },
  items: {},
  abilities: {},
  pokedex: { garchomp: { name: 'Garchomp', types: ['Dragon', 'Ground'], baseStats: { hp: 108, atk: 130, def: 95, spa: 80, spd: 85, spe: 102 }, abilities: { 0: 'Sand Veil', H: 'Rough Skin' } } },
  speciesLegal: (id) => id === 'garchomp',
  learnsetFor: () => ({ rockslide: ['9M'], protect: ['9M'] }),
  abilityEffectChanged: [],
  itemEffectChanged: [],
  moveEffectChanged: [],
});

const fakeLocal = (moves) => ({
  pokemon: [
    {
      id: 'garchomp',
      englishName: 'Garchomp',
      legalInCurrentRule: true,
      types: ['Dragon', 'Ground'],
      baseStats: { hp: 108, attack: 130, defense: 95, specialAttack: 80, specialDefense: 85, speed: 102 },
      abilities: ['sand-veil', 'rough-skin'],
      megaForms: [],
    },
  ],
  items: [],
  abilities: [],
  moves,
});

describe('Showdown literal parser', () => {
  it('reads data literals and marks code without executing it', () => {
    const table = parseShowdownTable(`
      export const Moves: import('x').T = {
        rockslide: { inherit: true, accuracy: 95, secondary: { chance: 20, volatileStatus: 'flinch' }, flags: { protect: 1 } },
        "king's": { basePower: -1, onHit(target) { target.faint(); }, onTry: () => false, desc: \`text\` },
      };
    `);
    expect(table.rockslide).toEqual({ inherit: true, accuracy: 95, secondary: { chance: 20, volatileStatus: 'flinch' }, flags: { protect: 1 } });
    expect(table["king's"].basePower).toBe(-1);
    expect(isCode(table["king's"].onHit)).toBe(true);
    expect(isCode(table["king's"].onTry)).toBe(true);
    expect(table["king's"].desc).toBe('text');
  });

  it('merges inherit entries over the base table and replaces the rest', () => {
    const merged = resolveModTable({ a: { basePower: 90, pp: 10 }, b: { basePower: 1 } }, { a: { inherit: true, basePower: 80 }, b: { basePower: 2 } });
    expect(merged.a).toEqual({ basePower: 80, pp: 10, inherit: true });
    expect(merged.b).toEqual({ basePower: 2 });
  });
});

describe('compareDex', () => {
  const moves = [
    // PP is compared on the Champions table: Showdown 10 → 12, 5 → 8, 35 → 20.
    { id: 'rock-slide', type: 'Rock', category: 'Physical', power: 75, accuracy: 90, pp: 12, legalInCurrentRule: true, learnableByPokemonIds: [] },
    { id: 'protect', type: 'Normal', category: 'Status', power: 0, pp: 10, legalInCurrentRule: true, learnableByPokemonIds: ['garchomp'] },
    { id: 'tackle', type: 'Normal', category: 'Physical', power: 40, accuracy: 100, pp: 20, legalInCurrentRule: true, learnableByPokemonIds: ['garchomp'] },
  ];

  it('reports field, learnset and availability differences', () => {
    const result = compareDex({ local: fakeLocal(moves), showdown: fakeShowdown(), locks: [], idAliases: {} });
    expect(result.moves.fields).toEqual([
      { kind: 'move', id: 'rock-slide', field: 'accuracy', local: 90, showdown: 95 },
      { kind: 'move', id: 'protect', field: 'pp', local: 10, showdown: 8 },
    ]);
    expect(result.learnsets).toEqual([{ kind: 'learnset', id: 'garchomp', added: ['rock-slide'], removed: [] }]);
    expect(result.moves.notInShowdown.map((entry) => entry.id)).toEqual(['tackle']);
    expect(result.pokemon.stats).toEqual([]);
    expect(result.pokemon.abilities).toEqual([]);
  });

  it('keeps locked fields out of the actionable list and flags drift', () => {
    const locks = [
      { kind: 'move', id: 'rock-slide', field: 'accuracy', value: 90, reason: '官方公告' },
      { kind: 'move', id: 'protect', field: 'pp', value: 6, reason: '实机确认' },
    ];
    const result = compareDex({ local: fakeLocal(moves), showdown: fakeShowdown(), locks, idAliases: {} });
    expect(result.moves.fields).toEqual([]);
    expect(result.locks.held.map((entry) => entry.id)).toEqual(['rock-slide']);
    expect(result.locks.drifted.map((entry) => entry.id)).toEqual(['protect']);
  });

  it('keeps a single locked learnable move that Showdown does not list yet', () => {
    const withExtra = [...moves, { id: 'roost', type: 'Flying', category: 'Status', pp: 12, legalInCurrentRule: true, learnableByPokemonIds: ['garchomp'] }];
    const showdown = fakeShowdown({ moves: { roost: { name: 'Roost', type: 'Flying', category: 'Status', basePower: 0, accuracy: true, pp: 5 } } });
    const locks = [{ kind: 'learnset', id: 'garchomp', field: 'roost', value: true, reason: '官方补丁' }];
    const result = compareDex({ local: fakeLocal(withExtra), showdown, locks, idAliases: {} });
    expect(result.learnsets).toEqual([{ kind: 'learnset', id: 'garchomp', added: ['rock-slide'], removed: [] }]);
    expect(result.locks.held.map((entry) => `${entry.id}:${entry.field}`)).toEqual(['garchomp:roost']);
  });
});

describe('applyMovePatches', () => {
  it('rewrites unlocked numbers, inserts missing fields and appends learners', () => {
    const source = ['export const championsMoves = [', moveRow('rock-slide', { power: 75, accuracy: 90 }), moveRow('swift', { power: 60 }), '];', ''].join('\n');
    const result = {
      moves: {
        fields: [
          { kind: 'move', id: 'rock-slide', field: 'accuracy', local: 90, showdown: 95 },
          { kind: 'move', id: 'rock-slide', field: 'pp', local: 10, showdown: 12 },
          { kind: 'move', id: 'swift', field: 'accuracy', local: undefined, showdown: 100 },
        ],
      },
      learnsets: [{ kind: 'learnset', id: 'garchomp', added: ['rock-slide'], removed: [] }],
    };
    const { text, applied } = applyMovePatches(source, result);
    expect(text).toContain("id: 'rock-slide',\n    chineseName: '测试',\n    englishName: 'Test',\n    type: 'Normal',\n    category: 'Physical',\n    power: 75,\n    accuracy: 95,\n    pp: 12,");
    expect(text).toContain("    power: 60,\n    accuracy: 100,\n    pp: 10,");
    expect(text).toContain("learnableByPokemonIds: ['garchomp'],");
    expect(applied.map((entry) => entry.field ?? entry.kind)).toEqual(['accuracy', 'pp', 'accuracy', 'learnset-add']);
  });

  it('only removes learners and retires moves with prune', () => {
    const source = ['export const championsMoves = [', moveRow('rock-slide', { power: 75, accuracy: 90, learners: ['garchomp', 'ninetales'] }), moveRow('tera-blast', { power: 80, learners: ['garchomp'] }), '];', ''].join('\n');
    const result = {
      moves: { fields: [], notInShowdown: [{ kind: 'move', id: 'tera-blast', field: 'legalInCurrentRule' }] },
      learnsets: [{ kind: 'learnset', id: 'ninetales', added: [], removed: ['rock-slide'] }],
    };
    expect(applyMovePatches(source, result).text).toBe(source);
    const { text, applied } = applyMovePatches(source, result, { prune: true });
    expect(text).toContain("learnableByPokemonIds: ['garchomp'],\n    sourceRefs: moveSourceRefs,\n  },\n  {\n    id: 'tera-blast',");
    expect(text).toContain("legalInCurrentRule: false,\n    learnableByPokemonIds: [],");
    expect(applied.map((entry) => entry.kind)).toEqual(['learnset-remove', 'move-retire']);
  });
});
