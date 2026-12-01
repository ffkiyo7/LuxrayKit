# 图鉴差异报告（本地 seed ↔ Showdown champions mod）

- Showdown 版本：[`52ccb7aed14c`](https://github.com/smogon/pokemon-showdown/tree/52ccb7aed14c8f7c79018f4169eac9c71fcda599/data/mods/champions)
- 本地规则：Regulation Set M-C（数据版本 `v0.4.0-mc-seed`）
- 差异指纹：`5b8ba7d8db5dad26`
- 需要处理的差异：**99** 项

> 合法性以官方公告为准：「Showdown 可用但本地缺失」只是提示，不能直接加入参战名单。
> 复核后确定保留本地值的，把它写进 `scripts/dex-manual-locks.json`，下次不再提示、也不会被 `--apply` 改写。

## 1. 招式数值

_无_

### PP（仅供参考，不自动写回）

| 招式 | 本地 | Showdown |
|---|---|---|
| baneful-bunker | 10 | 5 |
| beak-blast | 15 | 5 |
| kings-shield | 10 | 5 |
| night-slash | 15 | 20 |
| protect | 10 | 5 |
| sandstorm | 10 | 5 |
| snowscape | 10 | 5 |
| spiky-shield | 10 | 5 |
| strength-sap | 10 | 5 |
| wish | 10 | 5 |

### 效果在 Champions 有改动的招式（核对中文说明与计算器）

| 招式 | Showdown 说明 |
|---|---|
| curse | （代码改动） |
| dire-claw | （代码改动） |
| fake-out | （代码改动） |
| first-impression | （代码改动） |
| freeze-dry | （代码改动） |
| iron-head | （代码改动） |
| last-resort | （代码改动） |
| make-it-rain | （代码改动） |
| moonblast | （代码改动） |
| toxic-thread | （代码改动） |

## 2. 可学招式

| 宝可梦 | 新增（Showdown 有、本地无） | 移除（本地有、Showdown 无，只报告） |
|---|---|---|
| persian-alola | — | last-resort, pain-split |
| toxtricity-low-key | — | shift-gear, zap-cannon |
| indeedee-female | — | after-you, encore, expanding-force, extrasensory, gravity, last-resort, magic-room, power-split, power-swap, psychic-noise, tri-attack, wonder-room |
| archaludon | — | metal-burst, mirror-coat |
| goodra | — | ancient-power, flash-cannon, gyro-ball, heavy-slam, ice-spinner, iron-head, lash-out, rock-tomb, sandstorm, scary-face, shelter, steel-beam |
| avalugg | — | ancient-power, dig, hard-press, meteor-beam, mountain-gale, rock-blast, sandstorm, stealth-rock |
| decidueye | — | aura-sphere, brick-break, bulk-up, close-combat, coaching, focus-blast, focus-punch, reversal, rock-tomb, scary-face, taunt, triple-arrows, upper-hand |
| mimikyu-disguised | — | after-you, attract, charge-beam, covet, infestation, last-resort, swagger, toxic |
| morpeko-full-belly | — | attract |
| maushold-family-of-four | — | pound |
| samurott | — | ceaseless-edge, dark-pulse, lash-out, snarl, sucker-punch, throat-chop |
| zoroark | — | bitter-malice, comeuppance, curse, focus-punch, icy-wind, phantom-force, poltergeist, shadow-sneak, snowscape, will-o-wisp |
| stunfisk | — | bind, counter, crunch, flash-cannon, ice-fang, iron-defense, metal-sound, screech, snap-trap, steel-beam, terrain-pulse |
| aegislash-shield | — | after-you, double-team, magnet-rise, spite, swagger, toxic |
| ninetales | — | aurora-veil, avalanche, blizzard, chilling-water, dazzling-gleam, draining-kiss, freeze-dry, ice-beam, ice-shard, icicle-spear, icy-wind, misty-terrain, moonblast, play-rough, rain-dance, snowscape, triple-axel, wonder-room |
| arcanine | — | head-smash, power-gem, rock-blast, rock-slide, rock-tomb, sandstorm, smack-down, smart-strike, stealth-rock, stone-edge |
| slowbro | — | acid-spray, double-edge, gunk-shot, haze, ice-fang, poison-jab, power-gem, rock-blast, sandstorm, scary-face, shell-side-arm, sludge-bomb, sludge-wave, smack-down, toxic, toxic-spikes, venoshock |
| tauros | — | aqua-jet, body-press, bulk-up, chilling-water, drill-run, fire-spin, flame-charge, flare-blitz, hydro-pump, liquidation, overheat, temper-flare, water-pulse, wave-crash, will-o-wisp |
| typhlosion | — | calm-mind, confuse-ray, hex, infernal-parade, mystical-fire, night-shade, poltergeist, spite |
| ariados | — | psychic-fangs |
| slowking | — | acid-spray, eerie-spell, gunk-shot, hex, low-sweep, poison-jab, scary-face, sludge-bomb, sludge-wave, snarl, stomping-tantrum, taunt, toxic, toxic-spikes, venoshock |
| rotom | — | air-slash, blizzard, hydro-pump, leaf-storm, overheat |
| rotom-heat | — | defog, mud-slap, psych-up, sucker-punch, swagger, toxic |
| rotom-wash | — | defog, mud-slap, psych-up, sucker-punch, swagger, toxic |
| rotom-frost | — | defog, mud-slap, psych-up, sucker-punch, swagger, toxic |
| rotom-fan | — | defog, mud-slap, psych-up, sucker-punch, swagger, toxic |
| rotom-mow | — | defog, mud-slap, psych-up, sucker-punch, swagger |
| gourgeist-average | — | charge-beam, double-team, flame-charge, role-play, spite, swagger, synthesis, toxic |
| gourgeist-small | — | charge-beam, double-team, flame-charge, role-play, spite, swagger, synthesis, toxic |
| gourgeist-large | — | charge-beam, double-team, flame-charge, role-play, spite, swagger, synthesis, toxic |
| gourgeist-super | — | charge-beam, double-team, flame-charge, role-play, spite, swagger, synthesis, toxic |
| politoed | — | pound |

### 本地标为可用、Showdown 标为 Champions 中不存在的招式（只报告）

| 招式 | Showdown 名称 | 本地可学数 |
|---|---|---|
| arm-thrust | Arm Thrust | 1 |
| astonish | Astonish | 11 |
| autotomize | Autotomize | 1 |
| confide | Confide | 11 |
| cut | Cut | 1 |
| disarming-voice | Disarming Voice | 1 |
| dream-eater | Dream Eater | 10 |
| echoed-voice | Echoed Voice | 1 |
| embargo | Embargo | 1 |
| false-swipe | False Swipe | 1 |
| feint-attack | Feint Attack | 1 |
| flash | Flash | 9 |
| frustration | Frustration | 11 |
| fury-attack | Fury Attack | 2 |
| fury-cutter | Fury Cutter | 1 |
| growl | Growl | 3 |
| grudge | Grudge | 1 |
| hidden-power | Hidden Power | 11 |
| hone-claws | Hone Claws | 1 |
| incinerate | Incinerate | 4 |
| laser-focus | Laser Focus | 1 |
| leer | Leer | 1 |
| magic-coat | Magic Coat | 4 |
| metal-claw | Metal Claw | 1 |
| metronome | Metronome | 1 |
| mimic | Mimic | 3 |
| mist | Mist | 1 |
| natural-gift | Natural Gift | 5 |
| nature-power | Nature Power | 4 |
| nightmare | Nightmare | 1 |
| ominous-wind | Ominous Wind | 5 |
| peck | Peck | 2 |
| pursuit | Pursuit | 1 |
| razor-leaf | Razor Leaf | 4 |
| retaliate | Retaliate | 1 |
| return | Return | 11 |
| revenge | Revenge | 1 |
| rock-smash | Rock Smash | 5 |
| scratch | Scratch | 2 |
| secret-power | Secret Power | 10 |
| shock-wave | Shock Wave | 6 |
| signal-beam | Signal Beam | 5 |
| slam | Slam | 1 |
| snatch | Snatch | 6 |
| spark | Spark | 2 |
| splash | Splash | 1 |
| supersonic | Supersonic | 1 |
| swift | Swift | 9 |
| tackle | Tackle | 1 |
| tail-whip | Tail Whip | 1 |
| take-down | Take Down | 7 |
| telekinesis | Telekinesis | 10 |
| tera-blast | Tera Blast | 12 |
| thunder-shock | Thunder Shock | 7 |
| water-gun | Water Gun | 1 |
| work-up | Work Up | 1 |

### 本地招式表没有、但已有宝可梦可学的招式（需补中文后新增）

| 招式 | 可学的本地宝可梦 |
|---|---|
| Forest's Curse | trevenant |

## 3. 宝可梦

### 种族值

_无_

### 属性

_无_

### 特性

_无_

### Showdown 标记为可用、本地没有的宝可梦（先对照官方名单）

| Showdown 名称 | id |
|---|---|
| Squawkabilly-Blue | squawkabillyblue |
| Squawkabilly-White | squawkabillywhite |

## 4. 道具

### 本地标为可用、Showdown 标为不可用

_无_

### Showdown 可用、本地缺失或标为不可用

_无_

### 效果在 Champions 有改动的道具

| 道具 | Showdown 说明 |
|---|---|
| eject-button | （代码改动） |

## 5. 特性（效果在 Champions 有改动，核对中文说明与计算器）

| 特性 | Showdown 说明 |
|---|---|
| berserk | （代码改动） |
| emergency-exit | （代码改动） |
| healer | （代码改动） |
| natural-cure | （代码改动） |
| regenerator | （代码改动） |
| run-away | （代码改动） |
| unseen-fist | （代码改动） |

## 6. 锁定清单

### ⚠️ 本地值与锁定值不一致（锁定后又被改动，请确认）

_无_

### 已锁定、与主源不同（保持本地值）

_无_

## 7. 无法匹配的本地条目（需在锁定清单 idAliases 里补映射）

_无_
