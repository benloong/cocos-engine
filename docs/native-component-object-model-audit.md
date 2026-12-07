# Native 组件对象模型收口审计

**历史归档。** 下文保留对应提交、配置、实现和实测结果。文中的未完成项和后续顺序均为对应检查点的记录。现行 Native 工作见[R7 退场清单](native-binding-convergence-plan.md#r7-c-与-jsb-过渡文件退场清单)及[R8 纯内置发布验收](native-binding-convergence-plan.md#r8-纯内置发布验收)。

**原始版本统一（2026-12-02）。** 本文及其后续实施、约束/越界对比统一以 `d0a2554f5` 为原始版本，遵守[总计划的对比口径](native-binding-convergence-plan.md#原始版本与对比口径2026-12-02-统一)。原文阶段、审计快照、实际被测与签收提交保留真实值，不作为其他原始版本；后续执行以总计划当前约束为准。

本计划仅对 `d0a2554f5` 后新增的 C++ 代码禁用 RTTI 和 C++ 异常，原始代码沿用既有实现与编译选项。各阶段按[新增代码的验收口径](native-binding-convergence-plan.md#新增代码的语言约束)核对差分。

2026-11-30 初始审计对象快照 `1a53408485`；表格含后续分批进展，2026-12-01 按 `3e8525a580` 补充绑定架构差距。执行覆盖率为零只说明已测路径没有引擎脚本，不能替代对象所有权和原生核心能力的验收。

后续顺序见[总计划](native-binding-convergence-plan.md)。R1 保留原始 se 与 Native 对象融合，已补齐生命周期调用结果合同。R2 已验收 Object/Node/Component 核心。R3 接续生成绑定和 se 调用链验收，后续阶段扩展实例图及整帧服务。[R2 验收](acceptance/native-r2-20261202/incremental-object-lifecycle.json)

R0 的[manual 调用图、脚本抽象缺口与工具链矩阵](native-r0-script-boundary-audit.md)已补齐任务范围内设计输入。当前 CMake 对非 V8 Director 的显式拒绝、通用 Value 的原值表达限制、具体后端的调用/异常/Proxy stub 和核心反向依赖 binding 均有源码证据；真实非 V8 工具链与运行验收尚未具备，不按宏或目录签收。

**现行目标模型。** Native 专用 JSB 复用 TS 加载与反序列化，编排未激活的 Scene 和 Prefab 实例图。Node 与 Component 的构造、强引用、拓扑提交、激活和逐帧行为归 C++。JSB 负责准备阶段失败后的清理与原始异常传播。以下源码记录仍描述各检查点的实际实现。 [Node／Component 对象模型](native-component-lifecycle-design.md#91-序列化prefab-实例化与场景提交)

## 当前源码证据

| 对象或入口 | 当前状态 | 尚未满足的最终要求 |
| --- | --- | --- |
| C++ 所有权与语言约束 | R2 已迁移 Node 槽位至 `IntrusivePtr<Component>`，已通过所有权合同、定向编译、普通 Windows Release 玩家验证。[增量语言检查](acceptance/native-r2-20261202/language-delta.json) | 后续阶段继续检查其新增代码。RefCounted 优先用 IntrusivePtr，不用 shared_ptr；非 RefCounted 可使用标准库智能指针。 |
| 脚本抽象与后端依赖 | 现有 se 抽象可复用；NativeNodeRuntime.h 等通用运行时接口仍暴露 v8 类型，并受 V8 专用宏控制。 | R1 分离任务契约、通用 se 适配与后端实现；R3 在 Windows Release 通过公开绑定验证生命周期，并逐项移除绑定中的具体 VM 依赖。 |
| [CCObject](../native/cocos/core/data/Object.cpp) | 原生对象已有标志、有效性、延迟销毁队列和提交；脚本 CCObject 仍保留 TS 类与适配路径。 | 区分原生对象、公开绑定和脚本属性清理；补齐真实核心及生成绑定，保持销毁顺序和包装/GC 边界，不据存在 C++ 基类认定所有入口已统一。 |
| [Component](../native/cocos/core/component/Component.h) 与[实现](../native/cocos/core/component/Component.cpp) | `b8d8d087a8` 在默认 Native API 构建中由基类构造函数分配身份，普通 C++ 构造与工厂实例共用 Node 强引用数组；不声明 isManagedComponent，也不编译旧借用列表。旧后端只留在 OFF 回退构建。 | 此构造与所有权子项已完成 Windows 功能验证；CMake PUBLIC 定义保持引擎及调用方布局一致。继续原生复制、Prefab、脚本引擎基类构造与实现隐藏；启动稳定性观察仍开放。 |
| [RichText::Segment](../native/cocos/2d/components/RichText.cpp) | `b7195e6caf` 已将段 UITransform、Label/Sprite 和私有测量 Label 纳入各自 Node 的组件数组，全部使用裸指针和成对引用。Segment 额外保有重入期间的物理生命周期引用，Node 负责挂载、激活和逻辑销毁。 | 此子项已验收；触摸与销毁适配已由 `d567457a17` 下沉。`b8d8d087a8` 移除了默认 Native 构建的实例模式判断，完整对象模型及整帧门禁仍须继续推进。 |
| [Label](../native/cocos/2d/components/Label.h) | `0419088271` 移除内嵌 Sprite，直接持有 RenderEntity、字形四边形和提交缓冲区；不再挂载隐藏 Sprite 或复制一套组件材质状态。 | Label 子项已验收；默认构造/挂载已由 `b8d8d087a8` 收口，旧绑定只留在 OFF 构建。继续原生复制和实现隐藏。 |
| [Mask](../native/cocos/2d/components/Mask.h) 与 [Graphics](../native/cocos/2d/components/Graphics.h) | `34263590d0` 移除 Mask 内嵌 Graphics，改为自持模板几何和私有 GraphicsMesh 提交存储；路径源仍是其自身 Node 持有的公开 Graphics 组件。 | 此渲染所有权子项已验收；GraphicsMesh 不继承 Component，也不生成脚本绑定。 |
| [Batcher2d::RootNodeEntry](../native/cocos/2d/renderer/Batcher2d.cpp)、[Widget::TargetLink](../native/cocos/2d/framework/Widget.h) 和 [Button::TargetLink](../native/cocos/2d/framework/Button.h) | `a2555f1335` 已改为私有 NodeLifetimeObserver；三种辅助对象不再继承 Component 或占用节点组件槽位，弱链接不保有 Node。 | 此观察关系子项已验收；保留根节点排序、物理失效与事件退订，没有新增脚本导出。`b8d8d087a8` 已统一默认构造/挂载并验证 OFF 回退。 |
| [Node::instantiate/onBatchCreated](../native/cocos/core/scene-graph/Node.cpp) | `43b094d8a0` 建立 C++ 图复制核心，`7b610ed0c7` 将公开 Node._instantiate 的新建路径接入该核心，实际用户构造返回的 ScriptComponent 直接进入目标 Node 数组；JSB 仅处理包装对象、用户值和序列化暂存引用。 | 此桥接子项已完成专项验收。Scene/SceneGlobals、Native Prefab、脚本引擎基类构造及剩余薄壳回调仍未完成，不能签收整个原生实例化目标。 |
| [Prefab](../native/cocos/core/assets/Prefab.h) 与[薄壳](../cocos/scene-graph/prefab/prefab.jsb.ts) | 已建立 C++ Prefab、图缓存/事务和 Native 公开绑定；后续检查点已接入实际脚本实例、嵌套/覆盖及普通工具调用，详见[迁移记录](native-prefab-runtime.md)。部分算法仍通过 manual 操作 V8 元数据，实例 targetMap/expanded 等尚未完全归属核心。 | 按 R5 收口完整图与状态权威，公开 API 经 SWIG，用户值/构造通过通用脚本任务适配；完成 Scene/SceneGlobals 联动和所选真实后端验证，JSB 继续负责序列化，Web 不改。 |
| [Component JSB](../cocos/scene-graph/component.jsb.ts) | `951686c7ea` 将公开 Component 默认构造、Native 状态及 uuid 读取交给 C++；`2c28a46703` 再接管 Node.addComponent 与默认激活入口。用户构造直接接收实际 ScriptComponent。 | 默认构造专项30个区间均无引擎脚本。添加组件专项仍有4/52个 requiring-frame.peek 诊断残留；旧 SDK、显式更换基类、其余 Component 方法及实现隐藏继续审计。内部 ScriptComponent 没有新增公开构造器。 |

这些是源码审计发现，不是新完成的功能。现有生命周期、API 和渲染验收继续按原范围保留。

同日已完成[构造失败基线](acceptance/native-2d-20261130/native-prefab-script-construction-baseline.json)：Native ON 的50 个区间全部执行引擎脚本，四种配置行为一致。该基线覆盖用户基类构造、类型检查、PrefabInfo、JIT 首次编译与缓存函数；不依赖私有计数/缓存作为公开合同。完整 Windows 队列和12 项核心测试已在 `1a53408485` 上验收，后续从下列第三项开始收口对象模型。

## 实施约束与依赖

以下 1–6 为原审计约束及历史推进顺序；当前由 R0–R8 统一安排。先完成脚本抽象与后端隔离，新增绑定优先 SWIG；每单元证明无 VM 核心、脚本合同、生成绑定及真实运行行为，不能以扩展 V8 分派器或改用 se 类型替代原生对象模型。

1. 先完成当前源码的完整 Windows 队列、普通 Release 回退、12 项无 VM 核心测试和查询身份验证。队列期间不改产品源码，保留失败队列和原始证据。
2. 建立 ScriptComponent/Prefab 实际构造基线：注册及匿名用户类、派生类、用户构造异常、Node 克隆、三种公开优化策略、引用重定向和 createNode 回调。私有缓存与计数只作诊断，不将它们固化为脚本公开接口。加载和反序列化单列，不能借此跳过运行时实例化的脚本执行。
3. 内部组件与默认对象所有权已分批收口。RichText 段/测量组件由 Node 持有，Label 内嵌 Sprite、Mask 内嵌 Graphics 已移除，Batcher/Widget/Button 辅助对象已迁为私有观察关系。`b8d8d087a8` 在 Native API ON 构建中统一普通构造、工厂、挂载、启停及销毁，移除实例模式判断与借用列表，没有新增同义状态位、NativeComponent 或 setBorrowedNode。OFF 编译边界保留旧后端，并独立验证。默认 Native 中保留的旧适配方法不再建立挂载关系；公开接口隐藏仍是后续门禁。下一步按第4项建立真正的原生复制核心。
4. `43b094d8a0` 已完成普通 Node/内置组件复制核心与无 VM 验证，`7b610ed0c7` 已接入公开 Node 克隆与真实脚本适配。继续关闭脚本引擎基类构造、Canvas 视图桥接与 Graphics/Mask 失败清理残留，再完成 Scene/SceneGlobals 和 C++ Prefab。保持挂载顺序、资产引用及未激活状态；复制不实现 C++ serialize/deserialize，也不将引擎默认组件的构造交给 JSB。
5. C++ Prefab 继承 Asset，以裸指针及成对引用管理模板 Node；缓存和实例化计划为 Native 私有实现。公开 data、策略、persistent、validate、createNode、compileCreateFunction 等入口按现有语义验证；序列化字段由 Prefab.jsb.ts 接入。原生缓存不通过新增脚本类、构造器、字段或管理服务导出。
6. `951686c7ea` 接管公开 Component 默认基类构造，`2c28a46703` 接管 Node.addComponent 的检查、依赖、挂载、通知与激活。保留注册身份、用户继承、newTarget、字段及原始异常；内置 Native 组件仍只能访问、不能从脚本继承。继续处理 requiring-frame/诊断、其余公开 Component 默认方法、显式更换基类及旧 SDK 兼容路径，复核 UI/Root/注册表的状态权威与内部导出。

## 必须提供的证据

- 无 VM 的组件数组生命周期权威、外部引用不延迟逻辑销毁、引用释放、克隆和 Prefab 实例化验证；内置组件复制不依赖脚本类型工厂。
- 真实 Native 播放器中的构造、克隆、重建、启停和销毁区间；用户构造体保持可观测，默认引擎构造与辅助函数没有脚本执行。
- 真实 RichText 文本/图片布局、字体和共享图集、点击、层级变更、重入与销毁，以及现有数值/像素回归。所有权调整不能仅以没有崩溃作为验收。
- 公开类及实例身份、序列化往返、GC 与 VM 重启，三配置及普通 Release 回退。Native 接口清单不得新增实现类或内部管理服务。
- 按当前源码重新验证完整 Windows 队列；DEBUG/Editor、真实平台输入与像素、其他平台保留各自门禁。全部通过前不签收整帧最终目标。

## RichText 内部组件所有权检查点

产品提交 `b7195e6caf`。段节点先设为未激活，再通过 Node::addComponent 创建 UITransform 与 Label/Sprite；首次挂载和启停复用 NodeActivator。私有未激活节点持有测量 Label，不新增脚本类型。原始指针批次在重入退出时清理尚未发布的段；外部包装对象保留后，组件仍按 Node 生命周期立即退休。旧 Director 路径保留所需的脚本节点清理；Node 的旧级联入口也明确销毁 C++ 组件数组，避免其只处理脚本数组。[验收记录](acceptance/native-2d-20261130/native-richtext-component-ownership-checkpoint.json)

JSB 仅建立 Native 颜色视图，并读取 C++ 绑定信息初始化缓存模式、Sprite 类型和渲染管理字段。初始化不再把 Native 已配置的颜色覆盖成白色。C++ 初始化 getter 位于 SWIG 排除区，未增加脚本导出。四个 JSB 文件有调整，Web/shared TS 产品实现未改；HTML5 SDK 哈希仍为 `44a29b49…72db`。

Native ON 与仅组件 Native 配置各完成两次 VM、32 个专项区间，覆盖首次查询身份、真实 Node 组件数组、文字样式、字体缓存、图片段类型、启停、池复用和退休。旧播放器配新 SDK 在标签身份检查失败，作为新增能力的正向对照；新播放器配旧 SDK 通过。两种核心配置各完成50 轮无 VM 的真实文本/图片绘制数据提交与引用释放；100 轮压力测试各保留12,800 个 Node/布局包装对象，含10 次 GC。12 项现有核心测试、完整旧路径 PoC、1,350 个零引擎脚本 API 回归区间、普通 Release ON → OFF → ON、47 项 Jest 和格式/栈检查均通过。

本专项的 Native ON 仍有8/32 个区间执行引擎脚本，来源为 `_onNativeTouchListening`、监听增删和 `_onPreDestroy`；未将它们豁免为零执行。下一步迁移 RichText 触摸监听和销毁薄壳，并继续 Label 后端、序列化缓存状态权威及实现隐藏。完整 Windows 队列仍只签收在 `1a53408485`，当前产品版本必须重跑。Prefab、原生复制、ScriptComponent 引擎基类构造及其他平台门禁继续开放。

复验命令：`node native/tests/2d-poc/verify-richtext-component-ownership.cjs`。原始播放器、配置、SDK、失败日志和逐区间结果保存在 `native/tests/2d-poc/build/native-director-stage3/richtext-component-ownership`。

## RichText 原生输入与销毁检查点

产品提交 `d567457a17`。RichText 在 C++ 注册/注销节点触摸监听，复用原生 PointerEventDispatcher、命中和事件传播。C++ 在用户回调前复制点击元数据及 Node 的组件数组，以成对引用保有重入期间的组件；私有绑定仅按需交付用户处理器、用户 getter/代理和原始异常，派发结束释放已暴露包装对象的临时根。没有新增面向脚本的内部类型或接口，未修改 TS 产品文件及 Web，实现中未增加智能指针。

RichText/Label 的 `_onPreDestroy` 适配和 finally 清理迁至 C++，同时接管实际调用链上的 Component/Node 层级激活 getter、UITransform 包围盒包装方法。异常测试覆盖 super 失败、清理失败、异常优先级和部分写入；新增测试曾发现枚举误入旧分发区间导致清理被跳过，修复后重新构建并复测，未以零脚本覆盖代替行为验收。

本批两次 VM 的输入64 个区间、所有权32 个区间和相关 API 1,350 个区间均无引擎脚本执行；旧播放器同输入夹具有62/64 个残留。8 个原生触摸包区间中，无处理器路径不执行脚本，有处理器时仅执行夹具用户函数。无 VM 输入核心在组件开关 ON/OFF 两种核心配置通过；14 项原生核心测试、50 轮所有权测试、两种配置各100 轮／12,800 个包装对象压力测试、完整旧路径 PoC、旧 SDK、普通 Release ON → OFF → ON、47 项 Jest、格式与栈检查通过。[验收记录](acceptance/native-2d-20261130/native-richtext-input-checkpoint.json) · [复验及限制](native-input-runtime.md#richtext-原生输入与销毁)

前节8/32 的结果保留为 `b7195e6caf` 的历史基线，本批对应区间已清零。仅组件 Native 配置仍保留 TS 输入路径，未宣称其整帧零脚本。完整 Windows 队列仍只签收于 `1a53408485`；Label 内嵌 Sprite、isManagedComponent、原生复制/Prefab、ScriptComponent 引擎基类构造、状态权威、实现隐藏和其他平台门禁继续开放。

## Label 自持渲染数据检查点

产品提交 `0419088271`。Label 不再包含 Sprite 组件，也不再向相同 Node 挂载第二个渲染组件。它直接持有 RenderEntity、帧/纹理观察引用和分块缓冲区，材质继续由其 UIRenderer 基类管理。TTF/CHAR 四边形与位图字体字形分块直接在 Label 生成；Sprite 中仅供 Label 使用的私有路径同步移除。替换或清空缓冲区前先清除 DrawInfo 的借用指针，逻辑销毁后外部保留的实体也不再访问旧缓冲区。

移除隐藏 Sprite 后，Node 的世界变换通知必须覆盖自持组件数组；本批接入该通知并在回调期间以裸指针成对引用保有组件快照。Label 的几何失效、颜色更新、材质、优先级及启停由自身处理，不新增脚本导出、TS 产品实现、智能指针或 C++ 序列化。

新增无 VM 核心在 ON/OFF 两种组件配置各完成50 轮，验证无隐藏 Sprite、真实提交、稳定后的世界变换、锚点、继承透明度、三种缓存切换、17,000 字形分块、着色、启停、实体保留后的销毁与资产引用释放。15 项原生核心、两种配置各50 轮 RichText 所有权、100 轮／12,800 包装对象压力测试及完整旧路径 PoC 通过；公开 API 1,350 区间和 RichText 输入/所有权96 区间继续保持零引擎脚本。旧 SDK、仅组件输入、Camera/Canvas、Widget、组合组件绘制、普通 Release 回退、47 项 Jest、格式与栈检查通过。[验收记录](acceptance/native-2d-20261130/native-label-render-ownership-checkpoint.json) · [复验与验证范围](native-input-runtime.md#label-自持渲染数据与-node-变换通知)

前节有关 Label 后端的待办保留为历史记录，本批已完成此子项。isManagedComponent、默认对象构造与挂载、原生复制/Prefab、ScriptComponent 引擎基类构造、状态权威和实现隐藏仍未签收。完整当前源码 Windows 队列、Debug/Editor、真实平台输入/像素和其他平台继续保留独立门禁。

## Mask 自持模板数据检查点

继续盘点 Component 借用路径时发现 Mask 仍内嵌 Graphics；此前的 Label 子项验收没有覆盖这项依赖。本批产品提交 `34263590d0` 移除该内嵌组件，以纯 C++ GraphicsMesh 存储网格、DrawInfo 和 RenderEntity。Graphics 和 Mask 共享提交算法，数据类不具备组件身份、生命周期、材质槽或 Node 组件登记，也不生成脚本绑定。

Mask 自己构建矩形、椭圆和圆角几何；自定义路径观察公开 Graphics 的几何与材质变化。观察关系在源组件逻辑销毁时立即解除，消费者释放旧提交材质和缓冲区。图片模板继续使用同一 Node 持有的 Sprite，公共路径源继续使用其独立 Node 持有的 Graphics。没有新增 TS 产品代码、智能指针或 C++ 序列化。

新核心在 ON/OFF 两种组件配置各50 轮无 VM 验证无隐藏 Graphics、真实形状提交、反转、启停、自定义路径与材质、跨16 位顶点限制的分块、源销毁和模式切换；16 项核心及完整旧路径 PoC 通过。原有1,446 个专项/API 区间及8 个原生触摸包区间继续无引擎脚本，前批 API 样本保持一致。旧 SDK、仅组件输入、普通 Release 回退、组合绘制、Camera/Canvas、Widget、47 项 Jest、格式和最终 ON 栈复验通过。[验收记录](acceptance/native-2d-20261130/native-mask-render-ownership-checkpoint.json) · [复验与范围](native-input-runtime.md#mask-自持模板数据与私有网格提交)

本批还确认了上表三种 Component 派生的生命周期辅助对象。下一批先将它们迁为纯 C++ 观察关系，再统一构造/挂载并移除 isManagedComponent。完整 Windows 队列仍只签收于 `1a53408485`，其他整帧门禁继续开放。

## 节点生命周期观察关系检查点

产品提交 `a2555f1335`。Batcher 根条目及 Widget/Button TargetLink 改用私有 C++ NodeLifetimeObserver；辅助数据没有组件身份，不参与激活，也不占用组件数组或旧 UI 槽位。Node 持有非拥有的双向原始链接，在回调前解除链接；回调可以重定向、删除自身或其他观察器。物理析构开始后拒绝新登记，并在释放事件处理器前完成观察通知，保证目标事件退订安全。保留外部引用的已逻辑销毁 Node 仍保有目标身份，未提前改变弱目标的既有语义。

新增核心在 ON/OFF 各100 轮无 VM 验证通知顺序、重入、栈 Node、目标先销毁、宿主先销毁、根排序与重复登记；17 项核心、完整旧路径 PoC、保留包装对象压力测试、1,570 个零引擎脚本区间、8 个原生触摸包区间、旧 SDK、仅组件配置、普通 Release ON → OFF → ON、组合绘制、Camera/Canvas、Widget 和47 项 Jest 通过。clang-format 12.0.1 及最终 ON 栈检查通过，生成绑定没有观察器、根条目或 TargetLink 导出。

这只关闭辅助对象误用 Component 的依赖，isManagedComponent、默认构造/挂载与旧绑定回退仍未签收。完整当前源码 Windows 队列、原生复制/Prefab、脚本引擎基类构造、状态权威、实现隐藏、性能和其他平台门禁继续开放。[检查点](acceptance/native-2d-20261130/native-node-lifetime-observers-checkpoint.json)

## 默认 Native 构造、挂载与生命周期检查点

产品提交 `b8d8d087a8`。`CC_NATIVE_COMPONENT_API=ON` 时，Component 基类构造函数为每个实例创建身份，工厂只负责完成构造并返回调用方的一份引用。普通 `new` 后保有引用的 C++ 对象也能进入同一个 Node 强引用数组；挂载需要调用方保有引用，未完成的构造不得挂载。存储与激活阶段仍分离，由 NodeActivator/ComponentScheduler 统一启停、调度和逻辑销毁。旧 setNode/addUIComponent 接口在默认 Native 中不能建立借用挂载，Node 的旧借用列表和 isManagedComponent 仅在 OFF 回退构建中编译。

这不是将判断改名或单纯隐藏方法：ON/OFF 的真实 C++ 核心各100 轮运行，普通构造、工厂和 ScriptComponent 混合数组、引用释放、重挂载、未挂载对象销毁及逻辑销毁后的回调释放均有断言。18 项 ON 核心、9 项 OFF 核心、完整旧路径 PoC、Native 模型集成/调度测试、RichText 原有布局断言及100 轮12,800 个保留包装对象压力测试通过。1,570 个专项/API 区间和8 个原生触摸包区间无引擎脚本，旧 SDK、普通 Release 回退、Camera/Canvas、Widget、组合绘制、47 项 Jest、格式及最终 ON 栈检查通过。

编译定义已改为 CMake PUBLIC。冻结 Ninja 清单覆盖引擎及实际链接引擎的所有 C++ 调用方；编译器预处理结果证明 ON 的 Component、Node 和绑定不含旧模式判断与借用列表，OFF 仍含旧路径。改变 ON/OFF 后必须完整重编译引擎及调用方，不能混用两种布局的旧对象或库。

仅组件配置保留一次状态 `0xc0000008`、空日志的启动退出。相同二进制重跑及随后三次串行复测、上一里程碑对照均通过，根因仍未确定，未将其作为已修复问题。当前子项的功能证据不关闭完整 Windows 稳定性、性能、真实平台输入/像素、Debug/Editor 或其他平台门禁。下一步为原生节点/内置组件复制，再接 C++ Prefab 和 ScriptComponent 引擎基类构造；序列化继续在 JSB 薄壳。[检查点](acceptance/native-2d-20261130/native-component-default-model-checkpoint.json)

## 公开 Node 克隆与真实脚本适配检查点

产品提交 `7b610ed0c7`。Native Node 的公开克隆入口已切换到 C++ 核心；实际用户构造返回的 ScriptComponent 就是最终挂载对象，不再预先创建第二个身份。JSB 负责用户值及序列化元数据的投影，C++ 保有源/目标图、复制内置配置、处理构造默认拓扑、引用重映射、挂载与失败退休。内置配置不依赖薄壳字段恢复；Sprite 的 Atlas 引用也由 C++ 显式持有和释放。实际继承类型、构造/字段复制的子节点先行顺序、共享/循环值、事件目标、异常及显式嵌套实例化都有专项断言。

本批源图投影只提交 JSB 已反序列化的引用，不增加 C++ 序列化器。组件恢复及 Native 层级变更与过期缓存之间的权威关系经过 Prefab 回归验证。新辅助函数及克隆钩子不导出到脚本；生成绑定的方法清单与上一批对照，不新增智能指针，不改 Web。

检查点与限制见 [Native Node 克隆与脚本适配](native-script-clone-bridge.md)。脚本引擎基类构造、注册用户 Node 的元数据函数、Canvas 视图回调和 Graphics/Mask 默认清理仍有引擎脚本；Scene/SceneGlobals、Native Prefab、构造/getter 跨阶段交错的完整兼容性及当前源码完整 Windows 队列继续设门禁。以下 C++ 核心记录保留为前一阶段历史范围。

## C++ 节点与内置组件复制核心检查点

产品提交 `43b094d8a0`。私有 NodeCloneContext 先收集节点、组件与必要的私有辅助图，再分配全部目标对象、复制原生配置、重映射引用并按原顺序挂载。Node 持有组件强引用；复制不触发 load/enable，结果向调用方转移一份引用。普通 Node 的 C++ instantiate/onBatchCreated 不再包含占位中止。新增服务及复制钩子不生成脚本类型或公开绑定，不实现 C++ 序列化，不新增智能指针，不改 Web。

已支持 UITransform、UIOpacity、UIRenderer、Sprite、Label、Graphics、Mask、RichText、Widget、Button、Toggle、ToggleContainer、Camera、RenderRoot2D 和 Canvas。资产沿用原身份并持有引用，图内 Node/Component 指向新对象；ID、激活状态、事件监听、材质实例、渲染缓存、相机后端和 Graphics 临时绘图命令不复制。RichText 依据真实段所有权剔除运行时子节点，首次激活重新生成；同名或带 DONT_SAVE 的作者子节点仍保留。Mask 的私有路径辅助图只复制一次并由新 Mask 保有。

ScriptComponent 先创建 C++ 身份，再通过显式私有适配点处理用户内容。当前专项只验证 C++ 适配协议，没有将实际用户脚本接入；缺少适配器或遇到不支持的原生派生类型时明确失败，不切片为基类。异常向外传播，部分图退休并平衡引用；用户适配中退休或卸载目标也不能发布为成功结果。

ON/OFF 各50轮无 VM 克隆及19项核心测试通过。Native 模型 PoC 与完整旧路径 PoC 保留原有 RichText 布局/材质断言及100轮、12,800个节点/布局包装对象、10次GC检查。Windows 原有输入、所有权、公开 API、根访问、Widget 和 Button 共1,570个区间无引擎脚本，另8个触摸包仅按需执行用户函数；旧 SDK、普通 Release ON、Camera/Canvas、Widget 和组合绘制、47项 Jest、clang-format 12.0.1 与最终 ON 栈72字节通过。GL 测试严格串行，开关切换时完整重编译引擎与调用方。

复验：`node native/tests/2d-poc/verify-node-clone-core.cjs`。[检查点](acceptance/native-2d-20261130/native-node-clone-core-checkpoint.json)冻结当前源码、核心及播放器二进制、编译清单、SDK、原始日志和生成绑定。此检查点只验收 C++ 复制核心及其回归：JSB 通用克隆仍是既有实现，下一步必须接入真实用户构造/字段并切换入口，再接 Scene/SceneGlobals、Prefab 和脚本引擎基类构造。完整当前源码 Windows 队列、启动稳定性、发布回退、性能、Debug/Editor、真实平台输入/像素及其他平台门禁仍开放。
