# R0：基线差分关闭报告

**原始版本统一（2026-12-02）。** 本文及其后续实施、约束/越界对比统一以 `d0a2554f5` 为原始版本，遵守[总计划的对比口径](native-binding-convergence-plan.md#原始版本与对比口径2026-12-02-统一)。原文阶段、审计快照、实际被测与签收提交保留真实值，不作为其他原始版本；后续执行以总计划当前约束为准。

本计划仅对 `d0a2554f5` 后新增的 C++ 代码禁用 RTTI 和 C++ 异常，原始代码沿用既有实现与编译选项。各阶段按[新增代码的验收口径](native-binding-convergence-plan.md#新增代码的语言约束)核对差分。

2026-12-01。对[当前基线](native-r0-candidate-baseline-review.md)中与冻结旧队列的全部差分逐项归类，关闭"差分未解释"这一 R0 门禁。产品源码未改；新增归类工具 `native/tests/2d-poc/classify-r0-baseline-diffs.cjs` 和两份证据：[分类结果](acceptance/native-r0-20261201/baseline-diff-classification.json)、[容量日志对照实验](acceptance/native-r0-20261201/capacity-log-control.json)。

## 结论

371项引擎执行首差分、3项行为/嵌套覆盖首差分、27项懒创建位置变化及 Vec3 缓存回收观察已全部归类，**没有发现执行更多引擎 JS 的回归**，行为断言均通过。只有一项需要后续处理的成本变化：诊断日志经原生转发后，每条诊断多6次 JSB API 进入（见下）。

本报告只关闭"差分是否解释"，不改变其他 R0 门禁：真实非 V8 环境取证、完整 Windows 发布签收（仍为 `1a53408485`）、性能和其他平台均保持开放。

## 371项引擎执行首差分

| 类别 | 数量 | 判定 |
| --- | --- | --- |
| 未登记/未知 SDK 正校准（sdk、unknown） | 256 | 预期。识别不到的包按设计继续执行引擎 JS，是正校准，不是改善也不是回归；不扩指纹表。 |
| 旧侧有引擎 JS、当前侧无记录 | 96 | 减少。76项为 warn/error/log/formatString/getError 及对应 `*ID`，来自诊断转发移入原生；另20项（entry 16、scene 4）是旧侧的 `applyTargetOverrides`（Prefab 目标覆盖，5类场景操作各4项），现已在原生执行。 |
| 同一函数仅打包重命名（`warn`→`warn$1` 等） | 8 | 无行为差异。 |
| 函数调用次数减少（parent-components-only，各由2/4降为1/3） | 8 | 减少。 |
| 首个函数不同 | 3 | 见下表，均不增加引擎工作。 |
| 其他 | 0 | — |

首个函数不同的3项：

- `touch-source` 两项：旧侧 `log$1`（24次 `logID`），当前侧无该引擎调用，即 pointer-source 同一路径。
- `parent-OFF` 的 `portableConstruct`：回退配置中，旧侧执行1次 JS 的组件类型查找辅助函数（遍历 `node._components`，700字节），当前侧不再执行，改为多执行1次 70 字节的默认尺寸工厂 `() => new Size(100, 100)`，函数序号因此错位一位。引擎工作量不增加。

## 3项行为/嵌套覆盖首差分

| 项 | 旧→当前 | 结论 |
| --- | --- | --- |
| pointer-source `capacityAdapter` | 305→449 | 由诊断转发成本引起，见对照实验。 |
| touch-source `capacityAdapter` | 338→482 | 同一夹具，同为+144；未单独重做对照，沿用同一机制。 |
| camera-ON 嵌套布局 | 旧侧有 `get contentSize` 1次，当前侧无 | 减少引擎工作，数值与行为断言通过。 |

### 容量日志对照实验

夹具提交 N 个触点，容量为8，其余被拒绝并各发一条 `logID(2300)`。分别在冻结旧播放器和当前播放器上改 N 重跑（夹具已恢复）：

| 触点数 | 被拒数 | 旧 | 当前 |
| --- | --- | --- | --- |
| 32 | 24 | 305 | 449 |
| 16 | 8 | 145 | 193 |
| 9 | 1 | 75 | 81 |

旧侧每个被拒触点10次进入，当前16次；固定部分（冷启动和8个被接纳触点）两侧都是65，没有变化。差值144 = 24×6，与被拒数严格线性。原因是被拒日志从引擎 JS 的 `logID` 改走 [debug.jsb.ts](../cocos/core/platform/debug.jsb.ts) 的原生诊断转发。接纳、容量和清理计数未变。

限制：这是计数对照得到的归因，没有对原生转发器逐调用打点。每条诊断6次进入是否可接受，转入 R6 的诊断路径任务，不作为性能结论。

## 27项懒创建位置变化

sdk 10、unknown 11、OFF 2、components-only 4。变化形态均为同一组"6次"在相邻操作间移动（如 `fxaa-restored` 6→0 且 `kawase-black` 0→6）。OFF 和 components-only 两组净差为0，仅是懒创建发生的操作位置变化；sdk/unknown 两组净差分别为 -12 和 +6，但它们是正校准配置，执行引擎 JS 本就是预期。

## Vec3 缓存回收观察

沿用[基线复核](native-r0-candidate-baseline-review.md)的结论：interpolation 两次 VM 各有3个 `cache-lifetime` 布尔值 true→false，其余字段一致。该值在公开 signedAngle/slerp 被删除并逐步释放持有函数之后记录；"仍持有函数时缓存存活"断言通过。判定为所有权改善（无持有者时缓存可回收）。它依赖 GC 时机，不能当作完整所有权证明。

## R0 门禁状态

| 门禁 | 状态 |
| --- | --- |
| 基线差分已逐项归类 | **关闭** |
| 真实非 V8 环境取证 | 开放（本机无 OpenHarmony SDK/hdc/设备） |
| 完整 Windows 发布签收、其他平台、性能 | 开放，属 R8 |

R0 的剩余项只有真实非 V8 环境取证。按总计划，该项缺失不阻止 R1 的合同、通用接口和已有后端验证，R3 的非 V8 门禁仍须通过。

## 复跑

```powershell
node native/tests/2d-poc/classify-r0-baseline-diffs.cjs <cohort-verification.json> <输出.json>
```

输入为 `verify-r0-candidate-baseline.cjs` 产生的 cohort 核验报告（本轮路径见[当前基线报告](acceptance/native-r0-20261201/current-baseline.json)）。
