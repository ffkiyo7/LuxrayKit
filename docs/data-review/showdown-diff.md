# 图鉴差异报告（本地 seed ↔ Showdown champions mod）

- Showdown 版本：[`75b873fd929d`](https://github.com/smogon/pokemon-showdown/tree/75b873fd929db7ebf13288ba446ed5acde2c80d4/data/mods/champions)
- 本地规则：Regulation Set M-C（数据版本 `v0.4.0-mc-seed`）
- 差异指纹：`084c11321d928460`
- 需要处理的差异：**0** 项

> 合法性以官方公告为准：「Showdown 可用但本地缺失」只是提示，不能直接加入参战名单。
> 复核后确定保留本地值的，把它写进 `scripts/dex-manual-locks.json`，下次不再提示、也不会被 `--apply` 改写。

## 1. 招式数值

_无_

> PP 按 Champions 换算表（5→8、10→12、15→16、其余→20）从 Showdown 值换算。

### 效果在 Champions 有改动、中文说明尚未核对的招式（核对后把 effectSummary 写进锁定清单）

_无_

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

_无_

## 5. 特性（效果在 Champions 有改动，核对中文说明与计算器）

_无_

## 6. 锁定清单

### ⚠️ 本地值与锁定值不一致（锁定后又被改动，请确认）

_无_

### 已锁定、与主源不同（保持本地值）

| 类型 | id | 字段 | 本地 | Showdown | 锁定理由 |
|---|---|---|---|---|---|
| move | frost-breath | accuracy | 100 | 90 | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| move | metal-sound | accuracy | 100 | 85 | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| move | rock-slide | accuracy | 95 | 90 | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| move | screech | accuracy | 100 | 85 | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| move | steel-wing | accuracy | 100 | 90 | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | mr-mime | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | mawile | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | musharna | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | annihilape | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | drampa | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | liepard | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | audino | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | cofagrigus | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | emolga | tailwind | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | hydreigon | roost | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | slurpuff | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | altaria | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | castform | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | absol | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | roserade | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | weavile | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | leafeon | play-rough | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | glaceon | play-rough | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | emboar | slack-off | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | beedrill | roost | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | alakazam | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | starmie | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | vaporeon | play-rough | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | jolteon | play-rough | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | flareon | play-rough | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | espeon | play-rough | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | umbreon | play-rough | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | umbreon | wonder-room | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | rotom | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | rotom-heat | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | rotom-wash | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | rotom-frost | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | rotom-fan | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |
| learnset | rotom-mow | psych-up | true | false | 官方 2026-12-02 平衡补丁（Showdown 尚未跟进） |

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
| move | toxic-thread | 改写说明：Champions 中速度降低 2 级（正作 1 级） |
| item | eject-button | 已核对：改动只涉及多只同时替换时的判定，说明无需修改 |
| ability | berserk | 已核对：改动只涉及连续攻击时的判定时机，说明无需修改 |
| ability | emergency-exit | 已核对：改动只涉及连续攻击时的判定时机，说明无需修改 |
| ability | healer | 改写说明：Champions 中治愈几率为 50%（正作 30%） |
| ability | natural-cure | 已核对：改动只是不再提示对手，效果不变 |
| ability | regenerator | 已核对：改动只是不再提示回复量，效果不变（回复 1/3） |
| ability | run-away | 改写说明：Champions 中逃跑特性可以无视束缚，总能替换 |
| ability | unseen-fist | 已核对：实现方式调整，接触招式无视守住的效果不变 |

## 7. 无法匹配的本地条目（需在锁定清单 idAliases 里补映射）

_无_
