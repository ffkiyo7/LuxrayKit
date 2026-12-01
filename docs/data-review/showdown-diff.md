# 图鉴差异报告（本地 seed ↔ Showdown champions mod）

- Showdown 版本：[`52ccb7aed14c`](https://github.com/smogon/pokemon-showdown/tree/52ccb7aed14c8f7c79018f4169eac9c71fcda599/data/mods/champions)
- 本地规则：Regulation Set M-C（数据版本 `v0.4.0-mc-seed`）
- 差异指纹：`32eecf70ebf97f0b`
- 需要处理的差异：**10** 项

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

_无_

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
