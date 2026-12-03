# R0：SDK 指纹、Vec3 候选补丁与当前基线复核

**原始版本统一（2026-12-02）。** 本文及其后续实施、约束/越界对比统一以 `d0a2554f5` 为原始版本，遵守[总计划的对比口径](native-binding-convergence-plan.md#原始版本与对比口径2026-12-02-统一)。原文阶段、审计快照、实际被测与签收提交保留真实值，不作为其他原始版本；后续执行以总计划当前约束为准。

本计划仅对 `d0a2554f5` 后新增的 C++ 代码禁用 RTTI 和 C++ 异常，原始代码沿用既有实现与编译选项。各阶段按[新增代码的验收口径](native-binding-convergence-plan.md#新增代码的语言约束)核对差分。

2026-12-01。复核候选 `bc6ce7775a9f0b3a428b230fc41a222db2f56821`，本轮验证从 `468abec5d0fad8179b2d8480e978c2a3cdce5132` 开始；两者在 native/cocos、cocos、exports、pal、cc.config.json 的产品源码差异为空，Native 源码树为 `a45b4c8efdad11727e0b65cf4e9dd8a977859cb3`。后续文档提交不改变被测产品源码。

结论：保留候选作为可追溯的 Windows/V8 过渡基线；其中可复用的几何算法、类型/方法身份和包装语义必须迁移，源码/整包指纹决定默认业务实现的机制必须删除。本轮7组构建、178项原队列、8项候选专项和22项核心/集成均通过各自断言；与旧基线的差分和一项缓存回收观察变化仍开放，不能据此签收完整发布。沿用[总计划](native-binding-convergence-plan.md)、[C++ 约束](native-r0-cpp-constraints-audit.md)和[脚本边界审计](native-r0-script-boundary-audit.md)。不修改 Web、JSB 或运行时实现；新增复跑/核验工具，并修正旧审计工具的基线路径解析。

## 候选补丁的实际作用

### SDK 登记

NativeNodeRuntime::observe_native_pipeline_script 原先分别以19个长度和19个 FNV-1a64 值组成筛选条件。候选将其改为21组**长度/哈希配对**；原19组按序保留，增加本轮 Native JIT/非 JIT 包的两组值。配对比原来的两组 OR 条件更严格，但整包身份仍被用于登记 geometryScripts，继而影响 installGeometry、installReflectionMath 等是否安装替代实现。

新增两组为：

| 包 | 字节数 | FNV-1a64 |
| --- | --- | --- |
| Native SUPPORT_JIT=ON | 2,622,042 | 0x962070b1fcace62b |
| Native SUPPORT_JIT=OFF | 2,622,390 | 0x1fd36f6383bcdaed |

FNV 是当前实现识别条件，不能作为安全认证或完整依赖合同；验收另保存 SHA256、工具/锁文件、资源及实际播放器。包中无关代码变化也可能阻止替代安装。追加注释、同长字节变化和未知模块都需作为正校准保留，不能通过登记新指纹使测试“变绿”。

`verify-native-sdk-fingerprint.cjs` 从 C++ 表读取配对，build-prefab-create-engine 和 stage-frame-runtime-cohort 在构建/暂存时调用它。它现在检查“包是否被旧运行时识别”，并不证明包符合后端无关运行时合同；其错误消息要求登记整包，是过渡工具行为，**不构成继续扩展白名单的实施指令**。

### Vec3 共存适配

候选在 vector3Runtime 中只保存四项：原声明 type、公开 publicType、已安装 nativeDot 和原声明 declaredDot，并在 VM 清理时释放。geometryVectorType 把公开绑定类型对应到用于检查声明的类型；geometryVectorMethod 对已安装的 dot 使用原声明进行既有校验。installGeometry 使用 retained 标记跳过已存在 Native 方法的二次安装；installReflectionMath 也区分声明与公开构造身份。

这次修改没有重新实现 Vec3 数学公式；它解决的是较新的 Vec3 包装和原几何安装器不能共存的问题。实际存在 V8 Proxy 构造适配、静态方法替代及词法声明；“Native Vec3 身份保持”不等于所有 Vec3 实例都是独立 C++ 对象，也不等于已通过其他后端。最终只保留所承诺的公开类型、方法/包装身份与用户覆写行为，不保留依靠源码比对辨认它们的机制。

## 保留、迁移与删除方案

| 项目 | R0 处置 | 目标位置与替代 | 删除条件与验证 |
| --- | --- | --- | --- |
| 21组 GEOMETRY_SCRIPTS、geometryScripts、脚本观察接线 | 冻结为过渡基线，不再新增登记，不据此推广配置 | R4/R6 默认几何、裁剪、反射/后处理算法直接调用 Native；公开用户函数通过生成绑定/通用适配 | 相应算法的核心、行为/像素、用户覆写与后端验证闭合后删除对应识别路径；不等待 R7 一次性整块搬家 |
| 原19组历史登记和冻结 SDK | 保留历史兼容/校准证据，不能写成新支持承诺 | 旧显式回退配置继续按已声明范围验证；资源/SDK SHA256 用于溯源 | 对应旧协议失去调用方且回退兼容门禁闭合才删运行时条目；历史证据不删除 |
| geometryMethod/functionSource、原函数标记和默认方法拦截 | 当前保持行为以便复核，标为架构删除项 | 默认工作在 C++ 类/服务中直接调用；实际用户覆写经 R1 任务合同交付 | 不以 SDK/脚本函数名、行列、源码文本决定默认业务；保留 getter/Proxy/非函数/异常语义测试 |
| vector3Runtime 四字段及 geometryVectorType/Method | 暂留为有边界的共存修复，不扩为第二份类型注册 | R1/R3 的通用类型/方法/构造及原值句柄合同；几何内部直接用 Native 数学类型 | 新绑定在同一包装身份、构造/newTarget、公开 dot 身份、原型/覆写、VM 清理和真实后端通过后，删除该私有别名表及 retained 特例 |
| Vec3 算法、几何/反射配置与缓存 | 保留经审查算法与数值行为，不因去 V8 而重写一套 | R4/R6 Native 数学/geometry/renderer；必要包装/用户值转换留 bindings，JSB 不承接算法 | C++ 直接调用、无 VM 核心、实际渲染/像素及用户扩展行为分别验证；仅将 v8::Value 换成 se::Value 不算迁移 |
| verify-native-sdk-fingerprint 与构建/暂存调用 | 本轮作为明确的过渡前置检查；不修改未知包，不拓展表 | 构建/暂存最终检查显式产物清单、版本/ABI/配置、源码树和 SHA256，而非业务白名单 | 运行时不再依赖识别表，所有受测包经新构建合同接通后移除读 C++ 表的验证器；仍保留产物溯源检查 |
| run-geometry-sdk-identity | 保留测试意图与本轮证据 | R1/R3 以正式用户 API/共享绑定验证类型和方法身份，不依赖热补丁形状 | 迁移测试夹具时保留等价断言、失败证据；不删身份/覆写用例来通过门禁 |
| verify-geometry-sdk-registration | 保留未完成历史工具，禁止伪造其旧清单或将局部结果套入旧终态 | 新 R0 验证独立记录当前源码、构建、输入和每项结果；历史工具硬编码3e8525a580、旧计数/场景，不能代表本轮全部证据 | 对应过渡机制退休后归档其使用范围，不把历史未完成状态改写为已通过 |

所有新增任务合同/服务仍是内部实现，只有玩家 API 所需类型导出；不新增 NativeComponent、借用挂载状态或脚本可继承的具体 Native 组件。Node 数组迁为 IntrusivePtr、对新增 C++ 代码禁用 RTTI/Exception 是 R1/R2 的后续实现门禁，本轮保留现有源码以建立迁移前对照。

## 本轮基线构建与输入

构建前检查 C 盘约584 GiB 可用，没有为本轮删除旧 PoC 或验收证据。使用新的 `native/tests/2d-poc/build/native-director-stage3/r0-candidate-baseline-20261201` 输出目录；构建缓存可复用，但重新执行 configure/build 并保留真实退出码和起止时间，不用复制旧 build-result 冒充重建。

| 配置 | Component／Director | 探针 | 本轮构建 |
| --- | --- | --- | --- |
| signed-ON | ON／ON | RECORD_JSB_INVOKING | 通过 |
| signed-OFF | OFF／OFF | RECORD_JSB_INVOKING | 通过 |
| signed-components-only | ON／OFF | RECORD_JSB_INVOKING | 通过 |
| release-ON | ON／ON | 无 | 通过 |
| release-OFF | OFF／OFF | 无 | 通过 |
| core-ON | ON／OFF | 原核心测试目标 | 21个目标构建通过 |
| core-OFF | OFF／OFF | 原集成目标 | 构建通过 |

工具链为既有 Windows x64/MSVC Release、Ninja 和 V8。配置仍含 `/GR /EHsc`；核心测试仍链接引擎/VM 库，20个不启动 VM 的运行用例不能证明编译隔离或 RTTI/Exception 禁用。普通 Release 无执行探针，只签收其可观测行为/回退，不能宣称未测量的零脚本。

Native SDK 以本轮源码重新构建 JIT/非 JIT 两份，原构建器返回成功且分别匹配上述两组指纹。静态复核保留原19组登记，并比较旧 graphics-public-api 包与本轮两份包的12个选定辅助声明 AST：clamp、nextPow2、transform_extent_m4、vec3Dot、aabbPlane、spherePlane、mathAbs 及编译后同名别名。AST 去掉位置/注释等元数据，保留字面值；三个包的选定声明一致。

这个比较只覆盖列明的声明，不证明完整词法依赖、模块绑定或整包语义。真正业务等价仍取决于帧、几何、渲染、覆写和异常用例，不能从12项一致推导所有函数安全。

### 可复跑命令与前置材料

在仓库根目录使用 PowerShell；`<新目录>` 必须是 `native/tests/2d-poc/build/native-director-stage3/` 下不存在的直接子目录。运行器按原断言执行，失败项保留失败状态，继续收集其他用例；不会修改产品源码或自动登记新 SDK。采集器成功退出仅表示采集结束，须审查报告的逐命令结果和门禁，不能当成发布测试成功。

```powershell
& native/tests/2d-poc/build-r0-candidate-baseline.ps1 -OutputDirectory '<新目录>'
node native/tests/2d-poc/build-prefab-create-engine.cjs '<新目录>/engine' ON
node native/tests/2d-poc/build-prefab-create-engine.cjs '<新目录>/no-jit-engine' OFF
node native/tests/2d-poc/review-r0-candidate-patches.cjs '<新目录>'
node native/tests/2d-poc/run-r0-candidate-baseline.cjs '<新目录>'
node native/tests/2d-poc/verify-r0-candidate-baseline.cjs '<新目录>' '<新报告.json>'
```

前置包括已有 graphics-gpu-project 导出工程、pool-runtime-cohort 的冻结资源/历史播放器、graphics-public-api 旧包、5类 Vec3 冻结报告及其快照、Native external v4.0.0-10 对应文件、Node 依赖及 Windows SDK/MSVC。报告保留配置命令、资源清单、依赖锁文件/工具版本和播放器哈希；这些材料都不能由 git checkout 自动生成。必须保留对应快照或按原导出流程重建并复核哈希。本轮是**有前置材料的可复跑基线**，不是从空磁盘/空缓存重建的认证；也不把父仓库 git HEAD 误报成 external/PAL 独立仓库版本。

## 本轮执行结果

[当前基线完整报告](acceptance/native-r0-20261201/current-baseline.json)保存构建命令/退出码、5组播放器及 DLL/缓存/构建图哈希、两份 SDK、资源清单、178个任务的参数/输出/runner 哈希、原始日志位置与哈希、全部差分及核心测试结果。原始大型报告/资源/日志保存在报告所列 PoC 目录，未删除；这不是把旧中断产物重命名成本轮结果。

| 验证 | 本轮结果 | 限制 |
| --- | --- | --- |
| SDK 重建与静态复核 | JIT/非 JIT 构建成功；SHA256分别为 `1657324fba0314f77f9bfa83b795597d7d9b67de67c2deaa230625ea9deb0891`、`9ac82f8ebd2c962b85c045511a4cf90d2bc851d5e730b7950e73223fad6ca70e`；原19组保留、12项选定声明AST一致 | 非整包语义证明，不追加登记 |
| SDK 负校准 | 追加字节、同长修改均被门禁拒绝 | 只验证当前过渡门禁 |
| 原队列 | 178/178任务退出成功，包含177项工况及普通 Release ON→OFF→ON 回退；原 runner 终态 `FRAME_RUNTIME_COHORT_OK configurations=177` | 不等于与旧签收样本无差异 |
| 阴影/反射/后处理正常及 loader | 各2次 VM、400区间，实际引擎JS区间均0；几何/渲染断言通过 | 仅声明所测区间 |
| JIT关闭／Vec3身份 | 各2次 VM、400区间，引擎JS区间0；公开 Vec3 类型与 dot 身份保持 | V8 配置，不外推其他后端 |
| 旧 SDK | 2次 VM、400区间，仍有2个引擎JS区间 | 不把兼容路径签为零脚本 |
| 未登记SDK／未知模块 | 各400区间中388个执行引擎JS，正校准保持 | 当前机制仍依赖识别/替代，非最终架构 |
| OFF阴影 | 200区间中194个执行引擎JS | 如实记录，不套用旧工具硬编码200个引擎区间 |
| Vec3五类专项 | constructor/static/values/interpolation/cache-owner 均通过、各2次 VM；前四类分别68/416/248/298区间且引擎JS为0 | cache-owner 的记录数为0，不能据此宣称其零脚本 |
| 核心/集成 | 22/22退出0，其中20个不启动VM、ON/OFF集成各1个启动VM | 全部仍链接引擎/VM；非无VM编译隔离 |
| 格式 | clang-format12.0.1 对候选 C++ 改动范围检查通过 | 沙箱中旧格式工具启动失败，沙箱外相同只读检查成功；无 C++ 源码格式改写 |

### 审计工具路径修复与终态

初次 cohort-audit/cohort-verifier 各退出1，原因是硬编码 `dirname(result)/pool-runtime-cohort`，本轮结果目录嵌套后该路径不存在。修改仅让两个工具优先读取 resources.json 已记录的 baseline 字符串；旧记录没有该字段时仍用原路径。旧比较、计数、归一化及断言均未修改。

修复后两工具重新运行均退出0，partial 核验记录177项工况完整、无缺失，但 `complete=false`。初次失败日志、命令状态和重新检查的日志/退出码同时保存在当前报告中，不把采集器退出0当作所有命令首次成功。测试生成的根目录 native-sprite-quad.json 已另存本轮产物并恢复原跟踪文件，没有混入产品提交。

### 与冻结旧队列的差分

对照是原比较器使用的 pool-runtime-cohort 及其签收清单；完整发布基线 `1a53408485` 的签收范围不变。原比较器每项返回首个差分，下列数目不是所有变化调用或缺陷的总数。

- 3项行为/嵌套覆盖首差分：pointer-source 的 `capacityAdapter` 进入计数305→449、touch-source 的338→482；两项均增加144。两个 VM 结果一致，容量仍接纳8个触点，admitted 列表和清理断言保持。首个执行差分涉及旧 logID 日志调用；尚未逐项证明额外进入的来源，不豁免、不作为性能通过。
- camera-ON 的嵌套布局覆盖首差分中，旧 `get contentSize` 引擎调用在当前记录中消失。该场景数值/行为断言通过，执行变化仍保留审查项。
- 371项引擎执行首差分，分布于28个工况；其中 sdk/unknown 正校准各128项，其余涉及诊断、加载、入口、视图、场景和事件。96项首差分的当前侧条目缺失，275项双方都有值但函数/来源/计数变化；不能统一当成改善或回归。
- 66项原始覆盖结构差分也完整保存，不以 offset/计数变化直接断定行为等价。没有增加新的白名单、容差或将引擎代码改归用户脚本。

这些是跨多批产品改动、不同SDK与冻结旧队列的比较，不能把全部变化归因于73行候选补丁；也不能用“各夹具断言通过”消除它们。完整 Windows 发布签收保持开放，本轮建立的是可追溯的当前源码对照。

### Vec3 旧样本比较与回收观察

构造、静态、值运算和缓存所有权的样本与各自冻结旧报告一致；比较只将快照文件路径转为 basename，其余字段未归一化。interpolation 的两次 VM 各有3个 `cache-lifetime` 布尔值从 true 变 false，共6个字段差异；数值、调用轨迹及其余字段一致。本轮与暂停前 geometry-sdk-registration 候选产物同样记录 false，不是这轮复测新引入的源码变化。

该记录发生在删除公开 signedAngle/slerp 并逐步释放持有函数之后；fixture 的“仍持有函数时缓存存活”和“独立持有 signedAngle 时缓存存活”断言均通过。变化与缩小私有元数据保活范围、允许已无持有者的缓存被回收相符，作为所有权改善候选保留；不能把 WeakRef 观察扩大为完整所有权证明或无条件样本等价。它也说明原 verify-geometry-sdk-registration 的逐样本硬编码相等前提未满足，不能补一份伪造旧清单宣布该历史工具完成。

## R0 与后续门禁

基线差分已由[基线差分关闭报告](native-r0-baseline-diff-closure.md)逐项归类。候选的保留/迁移/删除方案在本轮明确。Windows/V8 当前源码的运行结果、已知差异和失败必须与旧完整发布签收分开；未通过的完整队列不能改为通过。真实非 V8 环境取证、R1 任务合同、R2 新增代码的 RTTI/Exception 差分核验与原配置 Native 构建、R3 生成绑定、整帧/发布/性能/其他平台继续保留各自门禁。
