# 图鉴差异报告（本地 seed ↔ Showdown champions mod）

- Showdown 版本：[`68493ce87095`](https://github.com/smogon/pokemon-showdown/tree/68493ce87095983d7985cf9a52447b15b35e50ef/data/mods/champions)
- 本地规则：Regulation Set M-C（数据版本 `v0.4.0-mc-seed`）
- 差异指纹：`1f328cf806eb96b9`
- 需要处理的差异：**1** 项；本次已自动写回 1 处（见下方 ✅）

> 合法性以官方公告为准：「Showdown 可用但本地缺失」只是提示，不能直接加入参战名单。
> 复核后确定保留本地值的，把它写进 `scripts/dex-manual-locks.json`，下次不再提示、也不会被 `--apply` 改写。

## 1. 招式数值

_无_

> PP 按 Champions 换算表（5→8、10→12、15→16、其余→20）从 Showdown 值换算。

### 效果在 Champions 有改动、中文说明尚未核对的招式（核对后把 effectSummary 写进锁定清单）

_无_

## 2. 可学招式

| 宝可梦 | 新增（Showdown 有、本地无） | 移除（本地有、Showdown 无，只报告） |
|---|---|---|
| spiritomb | psych-up | — |

✅ 已把新增可学写回 1 个招式的 `learnableByPokemonIds`。

### 本地标为可用、Showdown 标为 Champions 中不存在的招式（`--prune` 会改为不可用）

_无_

### 本地招式表没有、但已有宝可梦可学的招式（需补中文后新增）

_无_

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
| Grumpig | grumpig |
| Flygon | flygon |
| Zangoose | zangoose |
| Seviper | seviper |
| Kecleon | kecleon |
| Regirock | regirock |
| Regice | regice |
| Registeel | registeel |
| Latias | latias |
| Latias-Mega | latiasmega |
| Latios | latios |
| Latios-Mega | latiosmega |
| Porygon-Z | porygonz |
| Heatran | heatran |
| Heatran-Mega | heatranmega |
| Regigigas | regigigas |
| Cryogonal | cryogonal |
| Cobalion | cobalion |
| Terrakion | terrakion |
| Virizion | virizion |
| Greninja-Bond | greninjabond |
| Regieleki | regieleki |
| Regidrago | regidrago |
| Squawkabilly-Blue | squawkabillyblue |
| Squawkabilly-White | squawkabillywhite |
| Grafaiai | grafaiai |
| Flamigo | flamigo |
| Dondozo | dondozo |
| Tatsugiri | tatsugiri |
| Tatsugiri-Droopy | tatsugiridroopy |
| Tatsugiri-Stretchy | tatsugiristretchy |

## 4. 道具

### 本地标为可用、Showdown 标为不可用

_无_

### Showdown 可用、本地缺失或标为不可用

| Showdown 名称 | 本地 id |
|---|---|
| Assault Vest | assault-vest |
| Adrenaline Orb | （无） |
| Choice Band | （无） |
| Choice Specs | （无） |
| Flame Orb | （无） |
| Heatranite | （无） |
| Latiasite | （无） |
| Latiosite | （无） |
| Mirror Herb | （无） |
| Tatsugirinite | （无） |
| Toxic Orb | （无） |
| Weakness Policy | （无） |

### 效果在 Champions 有改动的道具

_无_

## 5. 特性（效果在 Champions 有改动，核对中文说明与计算器）

_无_

## 6. 锁定清单

### ⚠️ 本地值与锁定值不一致（锁定后又被改动，请确认）

_无_

### 已锁定、与主源不同（保持本地值）

_无_

### Champions 效果改动：中文说明已核对

| 类型 | id | 核对结论 |
|---|---|---|
| move | curse | 已核对：Showdown 改动只涉及幽灵系诅咒的目标选择实现，说明无需修改 |
| move | dire-claw | 改写说明：Champions 中追加异常的几率为 30%（正作 50%） |
| move | fake-out | 已核对：改动只是把「非首回合失败」实现为「非首回合不可选」，说明无需修改 |
| move | first-impression | 已核对：同击掌奇袭的实现调整；威力 100 已在数值中体现，说明无需修改 |
| move | freeze-dry | 改写说明：Champions 中冷冻干燥没有冰冻追加效果 |
| move | iron-head | 改写说明：Champions 中畏缩几率为 20%（正作 30%） |
| move | last-resort | 已核对：改动只是把使用条件实现为「不满足时不可选」，说明无需修改 |
| move | make-it-rain | 改写说明：Champions 中自身特攻降低 2 级（正作 1 级），且无拿钱效果 |
| move | moonblast | 改写说明：Champions 中降特攻几率为 10%（正作 30%） |
| move | rock-slide | 改写说明：官方补丁后畏缩几率 20% |
| move | toxic-thread | 改写说明：Champions 中速度降低 2 级（正作 1 级） |
| item | eject-button | 已核对：改动只涉及多只同时替换时的判定，说明无需修改 |
| ability | berserk | 已核对：改动只涉及连续攻击时的判定时机，说明无需修改 |
| ability | emergency-exit | 已核对：改动只涉及连续攻击时的判定时机，说明无需修改 |
| ability | healer | 改写说明：Champions 中治愈几率为 50%（正作 30%） |
| ability | natural-cure | 已核对：改动只是不再提示对手，效果不变 |
| ability | regenerator | 已核对：改动只是不再提示回复量，效果不变（回复 1/3） |
| ability | run-away | 改写说明：Champions 中逃跑特性可以无视束缚，总能替换 |
| ability | stalwart | 改写说明：官方补丁后可无视目标替身 |
| ability | unseen-fist | 已核对：实现方式调整，接触招式无视守住的效果不变 |

## 7. 无法匹配的本地条目（需在锁定清单 idAliases 里补映射）

_无_
