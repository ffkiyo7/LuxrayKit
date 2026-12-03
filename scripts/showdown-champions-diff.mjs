#!/usr/bin/env node
/**
 * 图鉴差异比对：本地 seed（src/data/seed/regMA/）对照 Pokémon Showdown 的 `champions` mod。
 *
 * 主源只读、按固定 commit 拉取；默认只生成差异报告，不改任何数据文件。
 *
 *   node scripts/showdown-champions-diff.mjs [options]
 *
 *   --ref=<sha|branch>   Showdown 版本，默认 master（解析成 40 位 SHA 并写进报告，结果可复现）
 *   --report=<path>      中文 Markdown 报告输出路径（默认打印到 stdout）
 *   --json=<path>        机器可读的差异 JSON（含 fingerprint，工作流用来判断是否需要开 / 更新 PR）
 *   --apply              把「未锁定」的招式威力 / 命中 / 属性 / 分类差异和「新增可学」写回
 *                        move-catalog.ts（PP 按 Champions 换算表，见 championsPp）。删除可学、新增宝可梦 / 道具 / 招式、特性效果
 *                        一律只报告，需人工处理。
 *   --prune              在 --apply 基础上再执行删除：把 Showdown 没有的可学关系从
 *                        learnableByPokemonIds 移除；Champions 不存在的招式改为
 *                        legalInCurrentRule: false 并清空可学（行保留，旧队伍与环境审计仍能解析 id）。
 *                        锁定的字段 / 宝可梦（kind: 'learnset'）不动。定时工作流不加这个参数。
 *   --offline           只用 .npm-cache/showdown/<sha>/ 里已缓存的文件（必须同时给 40 位 --ref）
 *
 * 人工复核过的值写进 scripts/dex-manual-locks.json：锁定字段即使与主源不同也不会被 --apply
 * 改写，只在报告「已锁定」一节列出；本地值被别的脚本改掉（与锁定值不一致）时报告会单独标红。
 *
 * Showdown 的数据文件是 TypeScript 源码。这里只用 TypeScript 编译器 API 读取其中的字面量
 * （字符串 / 数字 / 布尔 / 数组 / 对象），从不执行上游代码；函数体只记为「有代码改动」。
 *
 * 合法性（参战名单、可用 Mega）仍以官方公告与官方 Eligible 页为准：报告里「Showdown 可用但
 * 本地缺失」的宝可梦只是提示，不能据此直接加入 allowlist。
 */
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import * as esbuild from 'esbuild';
import ts from 'typescript';
import { loadDexLocks } from './dex-locks.mjs';

const execFileAsync = promisify(execFile);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const SHOWDOWN_REPO = 'https://github.com/smogon/pokemon-showdown';
const rawUrl = (sha, path) => `https://raw.githubusercontent.com/smogon/pokemon-showdown/${sha}/${path}`;
const SHOWDOWN_FILES = {
  baseMoves: 'data/moves.ts',
  baseItems: 'data/items.ts',
  baseAbilities: 'data/abilities.ts',
  basePokedex: 'data/pokedex.ts',
  modMoves: 'data/mods/champions/moves.ts',
  modItems: 'data/mods/champions/items.ts',
  modAbilities: 'data/mods/champions/abilities.ts',
  modLearnsets: 'data/mods/champions/learnsets.ts',
  modFormatsData: 'data/mods/champions/formats-data.ts',
};

const MOVE_CATALOG_PATH = resolve(ROOT, 'src/data/seed/regMA/move-catalog.ts');
const BUNDLE_PATH = resolve(ROOT, '.npm-cache/showdown-diff-local-data.mjs');
const REPORT_ROW_LIMIT = 150;

const STAT_KEYS = {
  hp: 'hp',
  attack: 'atk',
  defense: 'def',
  specialAttack: 'spa',
  specialDefense: 'spd',
  speed: 'spe',
};
const STAT_LABELS = { hp: 'HP', attack: '攻击', defense: '防御', specialAttack: '特攻', specialDefense: '特防', speed: '速度' };
const MOVE_FIELD_LABELS = { power: '威力', accuracy: '命中', type: '属性', category: '分类', pp: 'PP' };
const APPLYABLE_MOVE_FIELDS = new Set(['power', 'accuracy', 'type', 'category', 'pp']);

/**
 * In-game Champions PP from Showdown's stored PP. Champions shows a fixed table instead of the
 * main-series PP: 5 → 8, 10 → 12, 15 → 16, anything else → 20. Showdown's champions mod keeps
 * the pre-table value and encodes Champions-only changes there (Protect 10 → 5, so it shows 8).
 * Checked 2026-12-01 against Protect 8 (Bulbapedia) and Serebii's Champions column for Crabhammer
 * 12, Make It Rain 8, Snipe Shot 16, Syrup Bomb 12, Beak Blast 8, Slash 20.
 */
export function championsPp(showdownPp) {
  if (typeof showdownPp !== 'number') return undefined;
  if (showdownPp <= 5) return 8;
  if (showdownPp <= 10) return 12;
  if (showdownPp <= 15) return 16;
  return 20;
}

// ---------------------------------------------------------------------------
// CLI

const args = process.argv.slice(2);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const flag = (name) => args.includes(`--${name}`);
const options = {
  ref: option('ref') ?? 'master',
  report: option('report'),
  json: option('json'),
  apply: flag('apply') || flag('prune'),
  prune: flag('prune'),
  offline: flag('offline'),
};

export const toID = (value) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');

// ---------------------------------------------------------------------------
// Showdown source loading (read-only, literal extraction only)

async function resolveSha(ref) {
  if (/^[0-9a-f]{40}$/.test(ref)) return ref;
  if (options.offline) throw new Error('--offline 需要 40 位的 --ref=<sha>');
  const { stdout } = await execFileAsync('git', ['ls-remote', SHOWDOWN_REPO, `refs/heads/${ref}`]);
  const sha = stdout.trim().split(/\s+/)[0];
  if (!/^[0-9a-f]{40}$/.test(sha ?? '')) throw new Error(`无法解析 Showdown 分支 ${ref}`);
  return sha;
}

async function loadShowdownFile(sha, path) {
  const cachePath = resolve(ROOT, '.npm-cache/showdown', sha, path);
  if (existsSync(cachePath)) return readFile(cachePath, 'utf8');
  if (options.offline) throw new Error(`离线模式下缺少缓存：${cachePath}`);
  const response = await fetch(rawUrl(sha, path), { headers: { 'user-agent': 'dex-diff-script' } });
  if (!response.ok) throw new Error(`拉取 ${path} 失败：HTTP ${response.status}`);
  const text = await response.text();
  await mkdir(dirname(cachePath), { recursive: true });
  await writeFile(cachePath, text);
  return text;
}

/** Marker for anything that is code rather than data (methods, arrow functions, calls…). */
export const CODE = Object.freeze({ __code: true });
export const isCode = (value) => value === CODE;

function propertyKey(name) {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  if (ts.isComputedPropertyName(name) && ts.isStringLiteral(name.expression)) return name.expression.text;
  return undefined;
}

function literalValue(node) {
  if (!node) return undefined;
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression?.(node)) {
    return literalValue(node.expression);
  }
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isIdentifier(node) && node.text === 'undefined') return undefined;
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
    const inner = literalValue(node.operand);
    return typeof inner === 'number' ? -inner : CODE;
  }
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(literalValue);
  if (ts.isObjectLiteralExpression(node)) {
    const out = {};
    for (const property of node.properties) {
      const key = property.name ? propertyKey(property.name) : undefined;
      if (key === undefined) continue;
      out[key] = ts.isPropertyAssignment(property) ? literalValue(property.initializer) : CODE;
    }
    return out;
  }
  return CODE;
}

/** Returns the object literal behind the first `export const X = {...}` of a Showdown data file. */
export function parseShowdownTable(source, fileName = 'table.ts') {
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
  for (const statement of sourceFile.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      const value = literalValue(declaration.initializer);
      if (value && typeof value === 'object' && !isCode(value)) return value;
    }
  }
  throw new Error(`${fileName} 中找不到导出的数据表`);
}

export function resolveModTable(base, mod) {
  const out = { ...base };
  for (const [id, entry] of Object.entries(mod)) {
    out[id] = entry?.inherit ? { ...(base[id] ?? {}), ...entry } : entry;
  }
  return out;
}

async function loadShowdown(sha) {
  const raw = {};
  for (const [key, path] of Object.entries(SHOWDOWN_FILES)) {
    raw[key] = parseShowdownTable(await loadShowdownFile(sha, path), path);
  }
  const moves = resolveModTable(raw.baseMoves, raw.modMoves);
  const items = resolveModTable(raw.baseItems, raw.modItems);
  const abilities = resolveModTable(raw.baseAbilities, raw.modAbilities);
  const pokedex = raw.basePokedex;
  const formatsData = raw.modFormatsData;
  const learnsets = raw.modLearnsets;

  const speciesLegal = (id) => {
    const entry = formatsData[id];
    return Boolean(entry) && !entry.isNonstandard && entry.tier !== 'Illegal';
  };
  const learnsetFor = (id) => {
    const direct = learnsets[id]?.learnset;
    if (direct) return direct;
    const species = pokedex[id];
    for (const parent of [species?.changesFrom, species?.baseSpecies]) {
      const fallback = parent ? learnsets[toID(parent)]?.learnset : undefined;
      if (fallback) return fallback;
    }
    return undefined;
  };
  const abilityEffectChanged = Object.entries(raw.modAbilities)
    .filter(([, entry]) => Object.entries(entry).some(([key, value]) => isCode(value) || ['desc', 'shortDesc'].includes(key)))
    .map(([id]) => id);
  const itemEffectChanged = Object.entries(raw.modItems)
    .filter(([, entry]) => Object.entries(entry).some(([key, value]) => isCode(value) || ['desc', 'shortDesc'].includes(key)))
    .map(([id]) => id);
  const moveEffectChanged = Object.entries(raw.modMoves)
    .filter(([, entry]) =>
      Object.entries(entry).some(([key, value]) => isCode(value) || ['desc', 'shortDesc', 'secondary', 'secondaries', 'self', 'boosts'].includes(key)),
    )
    .map(([id]) => id);

  return { moves, items, abilities, pokedex, speciesLegal, learnsetFor, abilityEffectChanged, itemEffectChanged, moveEffectChanged };
}

// ---------------------------------------------------------------------------
// Local seed loading

async function loadLocal() {
  await mkdir(dirname(BUNDLE_PATH), { recursive: true });
  await esbuild.build({
    stdin: {
      contents: `export { pokemon, items, abilities, moves, currentRuleSet, currentDataVersion } from '../src/data/seed/regMA';`,
      resolveDir: __dirname,
      sourcefile: 'showdown-diff-entry.ts',
      loader: 'ts',
    },
    outfile: BUNDLE_PATH,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    logLevel: 'silent',
  });
  return import(`${pathToFileURL(BUNDLE_PATH).href}?t=${Date.now()}`);
}

const loadLocks = loadDexLocks;

// ---------------------------------------------------------------------------
// Comparison

const sameValue = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const sortedIds = (values) => [...new Set(values.map(toID))].sort();

export function showdownMovePower(move) {
  return move.category === 'Status' || !move.basePower ? undefined : move.basePower;
}
export function showdownMoveAccuracy(move) {
  return move.accuracy === true ? undefined : move.accuracy;
}
/** Local rows store 0 (and 1 for 「复仇」-style variable power) where Showdown has no fixed value. */
const localNumber = (value) => (typeof value === 'number' && value > 1 ? value : undefined);
/** Showdown's「S」slot is an event-only ability (e.g. Battle Bond) that Champions rows never list. */
const showdownAbilityNames = (species) =>
  Object.entries(species.abilities ?? {})
    .filter(([slot]) => slot !== 'S')
    .map(([, name]) => name);

function megaShowdownId(form, parent, parentSdId) {
  const english = form.englishName ?? form.name ?? '';
  const suffix = english.replace(/^Mega\s+/i, '').replace(parent.englishName, '').trim();
  return `${parentSdId}mega${toID(suffix)}`;
}

export function compareDex({ local, showdown, locks, idAliases }) {
  const alias = (kind, id) => idAliases?.[kind]?.[id] ?? toID(id);
  const lockFor = (kind, id, field) => locks.find((lock) => lock.kind === kind && lock.id === id && lock.field === field);
  const result = {
    unmatched: { pokemon: [], move: [], item: [] },
    pokemon: { stats: [], types: [], abilities: [], missingLocally: [] },
    moves: { fields: [], missingLocally: [], notInShowdown: [], effectChanged: [] },
    learnsets: [],
    items: { missingLocally: [], notInShowdown: [], effectChanged: [] },
    abilities: { effectChanged: [] },
    locks: { held: [], drifted: [], reviewedEffects: [] },
  };

  // A Champions effect change counts as handled once its Chinese effectSummary is locked
  // (reviewed against the change) and the local text still matches that lock.
  const recordEffectChange = (bucket, kind, localRow, sdRow) => {
    const entry = { kind, id: localRow.id, name: sdRow.name, shortDesc: typeof sdRow.shortDesc === 'string' ? sdRow.shortDesc : '' };
    const lock = lockFor(kind, localRow.id, 'effectSummary');
    if (!lock) bucket.push(entry);
    else if (lock.value === localRow.effectSummary) result.locks.reviewedEffects.push({ ...entry, lock });
    else result.locks.drifted.push({ ...entry, field: 'effectSummary', local: localRow.effectSummary, showdown: entry.shortDesc, lock });
  };

  const recordFieldDiff = (bucket, entry) => {
    const lock = lockFor(entry.kind, entry.id, entry.field);
    if (!lock) {
      bucket.push(entry);
      return;
    }
    if (sameValue(lock.value, entry.local)) result.locks.held.push({ ...entry, lock });
    else result.locks.drifted.push({ ...entry, lock });
  };

  // --- Pokémon (base rows + their Mega forms) ---
  const localSdIds = new Map(); // showdown id -> local id
  const learnsetPokemon = [];
  const comparePokemonRow = (row, sdId) => {
    const species = showdown.pokedex[sdId];
    if (!species) {
      result.unmatched.pokemon.push({ id: row.id, tried: sdId });
      return;
    }
    localSdIds.set(sdId, row.id);
    for (const [localKey, sdKey] of Object.entries(STAT_KEYS)) {
      const localValue = row.baseStats?.[localKey];
      const sdValue = species.baseStats?.[sdKey];
      if (localValue !== sdValue) {
        recordFieldDiff(result.pokemon.stats, { kind: 'pokemon', id: row.id, field: `baseStats.${localKey}`, local: localValue, showdown: sdValue });
      }
    }
    if (!sameValue(row.types, species.types)) {
      recordFieldDiff(result.pokemon.types, { kind: 'pokemon', id: row.id, field: 'types', local: row.types, showdown: species.types });
    }
    const localAbilities = sortedIds((row.abilities ?? []).map((id) => alias('ability', id)));
    const sdAbilities = sortedIds(showdownAbilityNames(species));
    if (!sameValue(localAbilities, sdAbilities)) {
      recordFieldDiff(result.pokemon.abilities, {
        kind: 'pokemon',
        id: row.id,
        field: 'abilities',
        local: row.abilities,
        showdown: showdownAbilityNames(species),
      });
    }
  };

  for (const row of local.pokemon) {
    if (!row.legalInCurrentRule) continue;
    const sdId = alias('pokemon', row.id);
    comparePokemonRow(row, sdId);
    if (showdown.pokedex[sdId]) learnsetPokemon.push({ localId: row.id, sdId });
    for (const form of row.megaForms ?? []) {
      if (!form.legalInCurrentRule) continue;
      const formSdId = idAliases?.pokemon?.[form.id] ?? megaShowdownId(form, row, sdId);
      comparePokemonRow(form, formSdId);
    }
  }
  for (const [sdId, species] of Object.entries(showdown.pokedex)) {
    if (!showdown.speciesLegal(sdId) || localSdIds.has(sdId)) continue;
    if (species.battleOnly || species.isCosmeticForme) continue;
    result.pokemon.missingLocally.push({ showdownId: sdId, name: species.name });
  }

  // --- Moves ---
  const localMovesBySd = new Map();
  for (const move of local.moves) {
    const sdId = alias('move', move.id);
    const sdMove = showdown.moves[sdId];
    if (!sdMove) {
      result.unmatched.move.push({ id: move.id, tried: sdId });
      continue;
    }
    localMovesBySd.set(sdId, move);
    if (move.legalInCurrentRule && sdMove.isNonstandard) {
      const entry = { kind: 'move', id: move.id, field: 'legalInCurrentRule', local: true, showdown: false, name: sdMove.name, learners: (move.learnableByPokemonIds ?? []).length };
      const lock = lockFor('move', move.id, 'legalInCurrentRule');
      if (lock) result.locks.held.push({ ...entry, lock });
      else result.moves.notInShowdown.push(entry);
    }
    const sdValues = {
      power: showdownMovePower(sdMove),
      accuracy: showdownMoveAccuracy(sdMove),
      type: sdMove.type,
      category: sdMove.category,
      pp: championsPp(sdMove.pp),
    };
    const localValues = { ...move, power: localNumber(move.power), accuracy: localNumber(move.accuracy) };
    // A damaging move with basePower 0 upstream has variable power (computed in code): skip it.
    const variablePower = sdMove.category !== 'Status' && !sdMove.basePower;
    for (const field of Object.keys(MOVE_FIELD_LABELS)) {
      if (field === 'power' && variablePower) continue;
      if (!sameValue(localValues[field], sdValues[field])) {
        recordFieldDiff(result.moves.fields, { kind: 'move', id: move.id, field, local: move[field], showdown: sdValues[field] });
      }
    }
    if (showdown.moveEffectChanged.includes(sdId)) {
      recordEffectChange(result.moves.effectChanged, 'move', move, sdMove);
    }
  }

  // --- Learnsets (only for local legal Pokémon that matched) ---
  const localLearners = new Map(); // local pokemon id -> Set(sd move id)
  for (const move of local.moves) {
    for (const pokemonId of move.learnableByPokemonIds ?? []) {
      if (!localLearners.has(pokemonId)) localLearners.set(pokemonId, new Set());
      localLearners.get(pokemonId).add(alias('move', move.id));
    }
  }
  const missingMoveLearners = new Map();
  for (const { localId, sdId } of learnsetPokemon) {
    const learnset = showdown.learnsetFor(sdId);
    if (!learnset) continue;
    const sdMoves = new Set(Object.keys(learnset).filter((moveId) => showdown.moves[moveId] && !showdown.moves[moveId].isNonstandard));
    // Moves Champions does not have at all are reported once under moves.notInShowdown, not per Pokémon.
    const localMoves = new Set([...(localLearners.get(localId) ?? [])].filter((moveId) => !showdown.moves[moveId]?.isNonstandard));
    const added = [...sdMoves].filter((moveId) => !localMoves.has(moveId)).sort();
    // A single learnable move can be locked as `{ kind: 'learnset', id: <pokemon>, field: <move id>,
    // value: true }` (e.g. an official balance patch that Showdown has not caught up with yet).
    const removed = [];
    for (const moveId of [...localMoves].filter((id) => !sdMoves.has(id)).sort()) {
      const localMoveId = localMovesBySd.get(moveId)?.id ?? moveId;
      const lock = lockFor('learnset', localId, localMoveId);
      if (lock) result.locks.held.push({ kind: 'learnset', id: localId, field: localMoveId, local: true, showdown: false, lock });
      else removed.push(moveId);
    }
    const addedKnown = added.filter((moveId) => localMovesBySd.has(moveId));
    for (const moveId of added.filter((id) => !localMovesBySd.has(id))) {
      if (!missingMoveLearners.has(moveId)) missingMoveLearners.set(moveId, []);
      missingMoveLearners.get(moveId).push(localId);
    }
    if (addedKnown.length || removed.length) {
      const lock = lockFor('learnset', localId, 'moves');
      const entry = {
        kind: 'learnset',
        id: localId,
        added: addedKnown.map((moveId) => localMovesBySd.get(moveId).id),
        removed: removed.map((moveId) => localMovesBySd.get(moveId)?.id ?? moveId),
      };
      if (lock) result.locks.held.push({ ...entry, field: 'moves', lock });
      else result.learnsets.push(entry);
    }
  }
  for (const [moveId, learners] of [...missingMoveLearners].sort(([a], [b]) => a.localeCompare(b))) {
    result.moves.missingLocally.push({ showdownId: moveId, name: showdown.moves[moveId].name, learnedBy: learners });
  }

  // --- Items ---
  const localItemSd = new Set();
  for (const item of local.items) {
    const sdId = alias('item', item.id);
    const sdItem = showdown.items[sdId];
    if (!sdItem) {
      result.unmatched.item.push({ id: item.id, tried: sdId });
      continue;
    }
    localItemSd.add(sdId);
    const sdAvailable = !sdItem.isNonstandard;
    if (item.legalInCurrentRule && !sdAvailable) result.items.notInShowdown.push({ id: item.id, name: sdItem.name });
    if (!item.legalInCurrentRule && sdAvailable) result.items.missingLocally.push({ showdownId: sdId, name: sdItem.name, localId: item.id });
    if (showdown.itemEffectChanged.includes(sdId)) {
      recordEffectChange(result.items.effectChanged, 'item', item, sdItem);
    }
  }
  for (const [sdId, sdItem] of Object.entries(showdown.items)) {
    if (sdItem.isNonstandard || localItemSd.has(sdId)) continue;
    if (sdItem.isPokeball || sdId.endsWith('tr') && /^tr\d+$/.test(sdId)) continue;
    result.items.missingLocally.push({ showdownId: sdId, name: sdItem.name });
  }

  // --- Abilities with Champions-specific effect overrides ---
  const localAbilityIds = new Map(local.abilities.map((ability) => [alias('ability', ability.id), ability]));
  for (const sdId of showdown.abilityEffectChanged) {
    const ability = localAbilityIds.get(sdId);
    if (!ability) continue;
    const sdAbility = showdown.abilities[sdId];
    recordEffectChange(result.abilities.effectChanged, 'ability', ability, sdAbility ?? { name: sdId });
  }

  return result;
}

export function diffFingerprint(result) {
  return createHash('sha256').update(JSON.stringify(result)).digest('hex').slice(0, 16);
}

export function countActionable(result) {
  return (
    result.pokemon.stats.length +
    result.pokemon.types.length +
    result.pokemon.abilities.length +
    result.moves.fields.length +
    result.moves.missingLocally.length +
    result.moves.notInShowdown.length +
    result.moves.effectChanged.length +
    result.items.effectChanged.length +
    result.abilities.effectChanged.length +
    result.learnsets.length +
    result.items.notInShowdown.length +
    result.locks.drifted.length
  );
}

// ---------------------------------------------------------------------------
// --apply: patch move-catalog.ts in place (unlocked fields only)

const tsLiteral = (value) => (typeof value === 'string' ? `'${value}'` : String(value));

export function applyMovePatches(source, result, { prune = false } = {}) {
  let text = source;
  const applied = [];
  const rowRange = (id) => {
    const start = text.indexOf(`\n    id: '${id}',\n`);
    if (start === -1) return undefined;
    const end = text.indexOf('\n  },', start);
    return end === -1 ? undefined : [start, end];
  };
  const patchRow = (id, transform) => {
    const range = rowRange(id);
    if (!range) return false;
    const [start, end] = range;
    const before = text.slice(start, end);
    const after = transform(before);
    if (after === before) return false;
    text = text.slice(0, start) + after + text.slice(end);
    return true;
  };

  for (const diff of result.moves.fields) {
    if (!APPLYABLE_MOVE_FIELDS.has(diff.field)) continue;
    const ok = patchRow(diff.id, (row) => {
      const linePattern = new RegExp(`\\n    ${diff.field}: [^\\n]*,`);
      if (diff.showdown === undefined) return row.replace(linePattern, '');
      const line = `\n    ${diff.field}: ${tsLiteral(diff.showdown)},`;
      if (linePattern.test(row)) return row.replace(linePattern, line);
      // Field absent locally (e.g. never-miss accuracy): insert after the field it follows.
      const anchor = diff.field === 'accuracy' ? /\n    (power|category): [^\n]*,/ : /\n    category: [^\n]*,/;
      const match = diff.field === 'accuracy' ? row.match(/\n    power: [^\n]*,/) ?? row.match(anchor) : row.match(anchor);
      if (!match) return row;
      const at = match.index + match[0].length;
      return row.slice(0, at) + line + row.slice(at);
    });
    if (ok) applied.push({ ...diff, applied: true });
  }

  const additionsByMove = new Map();
  for (const entry of result.learnsets) {
    for (const moveId of entry.added) {
      if (!additionsByMove.has(moveId)) additionsByMove.set(moveId, []);
      additionsByMove.get(moveId).push(entry.id);
    }
  }
  for (const [moveId, pokemonIds] of additionsByMove) {
    const ok = patchRow(moveId, (row) =>
      row.replace(/\n    learnableByPokemonIds: \[([^\]]*)\],/, (whole, inner) => {
        const existing = inner.trim() ? inner.split(',').map((value) => value.trim().replace(/^'|'$/g, '')) : [];
        const merged = [...existing, ...pokemonIds.filter((id) => !existing.includes(id))];
        return `\n    learnableByPokemonIds: [${merged.map((id) => `'${id}'`).join(', ')}],`;
      }),
    );
    if (ok) applied.push({ kind: 'learnset-add', id: moveId, pokemonIds });
  }

  if (prune) {
    const removalsByMove = new Map();
    for (const entry of result.learnsets) {
      for (const moveId of entry.removed) {
        if (!removalsByMove.has(moveId)) removalsByMove.set(moveId, []);
        removalsByMove.get(moveId).push(entry.id);
      }
    }
    for (const [moveId, pokemonIds] of removalsByMove) {
      const ok = patchRow(moveId, (row) =>
        row.replace(/\n    learnableByPokemonIds: \[([^\]]*)\],/, (whole, inner) => {
          const kept = inner
            .split(',')
            .map((value) => value.trim().replace(/^'|'$/g, ''))
            .filter((id) => id && !pokemonIds.includes(id));
          return `\n    learnableByPokemonIds: [${kept.map((id) => `'${id}'`).join(', ')}],`;
        }),
      );
      if (ok) applied.push({ kind: 'learnset-remove', id: moveId, pokemonIds });
    }
    // Moves Champions does not have: keep the row (environment audit and saved teams still
    // resolve the id) but take it out of the current rule and every learnset.
    for (const entry of result.moves.notInShowdown) {
      const ok = patchRow(entry.id, (row) =>
        row
          .replace(/\n    legalInCurrentRule: true,/, '\n    legalInCurrentRule: false,')
          .replace(/\n    learnableByPokemonIds: \[[^\]]*\],/, '\n    learnableByPokemonIds: [],'),
      );
      if (ok) applied.push({ kind: 'move-retire', id: entry.id });
    }
  }
  return { text, applied };
}

// ---------------------------------------------------------------------------
// Report

const show = (value) => {
  if (value === undefined || value === null) return '—';
  if (Array.isArray(value)) return value.join(' / ');
  return String(value);
};

function table(headers, rows) {
  if (!rows.length) return '_无_\n';
  const limited = rows.slice(0, REPORT_ROW_LIMIT);
  const lines = [`| ${headers.join(' | ')} |`, `|${headers.map(() => '---').join('|')}|`, ...limited.map((row) => `| ${row.map((cell) => String(cell).replace(/\|/g, '\\|')).join(' | ')} |`)];
  if (rows.length > limited.length) lines.push(`\n…另有 ${rows.length - limited.length} 项，见 JSON。`);
  return `${lines.join('\n')}\n`;
}

export function renderReport({ result, sha, ruleSet, dataVersion, fingerprint, applied }) {
  const appliedKeys = new Set((applied ?? []).filter((entry) => entry.field).map((entry) => `${entry.id}:${entry.field}`));
  const appliedLearnsets = (applied ?? []).filter((entry) => entry.kind === 'learnset-add');
  const lines = [];
  lines.push('# 图鉴差异报告（本地 seed ↔ Showdown champions mod）', '');
  lines.push(`- Showdown 版本：[\`${sha.slice(0, 12)}\`](${SHOWDOWN_REPO}/tree/${sha}/data/mods/champions)`);
  lines.push(`- 本地规则：${ruleSet.name}（数据版本 \`${dataVersion.versionName}\`）`);
  lines.push(`- 差异指纹：\`${fingerprint}\``);
  lines.push(`- 需要处理的差异：**${countActionable(result)}** 项${applied?.length ? `；本次已自动写回 ${applied.length} 处（见下方 ✅）` : ''}`);
  lines.push('');
  lines.push('> 合法性以官方公告为准：「Showdown 可用但本地缺失」只是提示，不能直接加入参战名单。');
  lines.push('> 复核后确定保留本地值的，把它写进 `scripts/dex-manual-locks.json`，下次不再提示、也不会被 `--apply` 改写。');
  lines.push('');

  lines.push('## 1. 招式数值', '');
  lines.push(
    table(
      ['招式', '字段', '本地', 'Showdown', ''],
      result.moves.fields.map((diff) => [diff.id, MOVE_FIELD_LABELS[diff.field], show(diff.local), show(diff.showdown), appliedKeys.has(`${diff.id}:${diff.field}`) ? '✅ 已写回' : '']),
    ),
  );
  lines.push('> PP 按 Champions 换算表（5→8、10→12、15→16、其余→20）从 Showdown 值换算。', '');
  lines.push('### 效果在 Champions 有改动、中文说明尚未核对的招式（核对后把 effectSummary 写进锁定清单）', '');
  lines.push(table(['招式', 'Showdown 说明'], result.moves.effectChanged.map((entry) => [entry.id, entry.shortDesc || '（代码改动）'])));

  lines.push('## 2. 可学招式', '');
  lines.push(
    table(
      ['宝可梦', '新增（Showdown 有、本地无）', '移除（本地有、Showdown 无，只报告）'],
      result.learnsets.map((entry) => [entry.id, entry.added.join(', ') || '—', entry.removed.join(', ') || '—']),
    ),
  );
  if (appliedLearnsets.length) lines.push(`✅ 已把新增可学写回 ${appliedLearnsets.length} 个招式的 \`learnableByPokemonIds\`。`, '');
  lines.push('### 本地标为可用、Showdown 标为 Champions 中不存在的招式（`--prune` 会改为不可用）', '');
  lines.push(table(['招式', 'Showdown 名称', '本地可学数'], result.moves.notInShowdown.map((entry) => [entry.id, entry.name, entry.learners])));
  lines.push('### 本地招式表没有、但已有宝可梦可学的招式（需补中文后新增）', '');
  lines.push(table(['招式', '可学的本地宝可梦'], result.moves.missingLocally.map((entry) => [entry.name, entry.learnedBy.join(', ')])));

  lines.push('## 3. 宝可梦', '');
  lines.push('### 种族值', '');
  lines.push(table(['宝可梦', '项目', '本地', 'Showdown'], result.pokemon.stats.map((diff) => [diff.id, STAT_LABELS[diff.field.split('.')[1]], show(diff.local), show(diff.showdown)])));
  lines.push('### 属性', '');
  lines.push(table(['宝可梦', '本地', 'Showdown'], result.pokemon.types.map((diff) => [diff.id, show(diff.local), show(diff.showdown)])));
  lines.push('### 特性', '');
  lines.push(table(['宝可梦', '本地', 'Showdown'], result.pokemon.abilities.map((diff) => [diff.id, show(diff.local), show(diff.showdown)])));
  lines.push('### Showdown 标记为可用、本地没有的宝可梦（先对照官方名单）', '');
  lines.push(table(['Showdown 名称', 'id'], result.pokemon.missingLocally.map((entry) => [entry.name, entry.showdownId])));

  lines.push('## 4. 道具', '');
  lines.push('### 本地标为可用、Showdown 标为不可用', '');
  lines.push(table(['道具', 'Showdown 名称'], result.items.notInShowdown.map((entry) => [entry.id, entry.name])));
  lines.push('### Showdown 可用、本地缺失或标为不可用', '');
  lines.push(table(['Showdown 名称', '本地 id'], result.items.missingLocally.map((entry) => [entry.name, entry.localId ?? '（无）'])));
  lines.push('### 效果在 Champions 有改动的道具', '');
  lines.push(table(['道具', 'Showdown 说明'], result.items.effectChanged.map((entry) => [entry.id, entry.shortDesc || '（代码改动）'])));

  lines.push('## 5. 特性（效果在 Champions 有改动，核对中文说明与计算器）', '');
  lines.push(table(['特性', 'Showdown 说明'], result.abilities.effectChanged.map((entry) => [entry.id, entry.shortDesc || '（代码改动）'])));

  lines.push('## 6. 锁定清单', '');
  lines.push('### ⚠️ 本地值与锁定值不一致（锁定后又被改动，请确认）', '');
  lines.push(table(['类型', 'id', '字段', '本地', '锁定值', 'Showdown'], result.locks.drifted.map((entry) => [entry.kind, entry.id, entry.field, show(entry.local), show(entry.lock.value), show(entry.showdown)])));
  lines.push('### 已锁定、与主源不同（保持本地值）', '');
  lines.push(table(['类型', 'id', '字段', '本地', 'Showdown', '锁定理由'], result.locks.held.map((entry) => [entry.kind, entry.id, entry.field, show(entry.local), show(entry.showdown), entry.lock.reason ?? ''])));
  lines.push('### Champions 效果改动：中文说明已核对', '');
  lines.push(table(['类型', 'id', '核对结论'], result.locks.reviewedEffects.map((entry) => [entry.kind, entry.id, entry.lock.reason ?? ''])));

  lines.push('## 7. 无法匹配的本地条目（需在锁定清单 idAliases 里补映射）', '');
  lines.push(
    table(
      ['类型', '本地 id', '尝试的 Showdown id'],
      [...result.unmatched.pokemon.map((e) => ['宝可梦', e.id, e.tried]), ...result.unmatched.move.map((e) => ['招式', e.id, e.tried]), ...result.unmatched.item.map((e) => ['道具', e.id, e.tried])],
    ),
  );
  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
}

// ---------------------------------------------------------------------------

async function main() {
  const sha = await resolveSha(options.ref);
  const [showdown, local, { locks, idAliases }] = await Promise.all([loadShowdown(sha), loadLocal(), loadLocks()]);
  const result = compareDex({ local, showdown, locks, idAliases });
  const fingerprint = diffFingerprint(result);

  let applied = [];
  if (options.apply) {
    const source = await readFile(MOVE_CATALOG_PATH, 'utf8');
    const patched = applyMovePatches(source, result, { prune: options.prune });
    applied = patched.applied;
    if (patched.text !== source) await writeFile(MOVE_CATALOG_PATH, patched.text);
  }

  const report = renderReport({ result, sha, ruleSet: local.currentRuleSet, dataVersion: local.currentDataVersion, fingerprint, applied });
  if (options.report) {
    await mkdir(dirname(resolve(ROOT, options.report)), { recursive: true });
    await writeFile(resolve(ROOT, options.report), report);
  } else {
    process.stdout.write(report);
  }
  const summary = { showdownSha: sha, fingerprint, actionable: countActionable(result), applied: applied.length };
  if (options.json) {
    await mkdir(dirname(resolve(ROOT, options.json)), { recursive: true });
    await writeFile(resolve(ROOT, options.json), `${JSON.stringify({ ...summary, result, appliedChanges: applied }, null, 2)}\n`);
  }
  console.error(`[dex-diff] showdown=${sha.slice(0, 12)} fingerprint=${fingerprint} actionable=${summary.actionable} applied=${summary.applied}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`[dex-diff] ${error.stack ?? error}`);
    process.exitCode = 1;
  });
}
