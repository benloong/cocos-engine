# R1：生命周期调用结果合同与原有 se 融合

**验收归属。** R1 的调用结果合同继续适用于现有公开 API、加载边界和内置对象。文中用户组件钩子、纯脚本和混合场景只记录当时的验证，退出当前发布矩阵。现行组件专用路径的处置见[R7 退场清单](native-binding-convergence-plan.md#r7-c-与-jsb-过渡文件退场清单)。

**R1 已完成（2026-12-02）。** 已按既有计划的通用合同、可用真实后端与差分基线退出门禁收口，详见[逐项验收](acceptance/native-r1-20261202/r1-closeout.json)。当前 Windows Release/V8 的72项全部退出0：58同/11异/3双方入口不可用；公开类型8项全部相同。完成的是 R1 阶段，整个对象系统的 Web 行为、R3 生成绑定及最终整帧/发布没有因此签收。以下同日节点保留其提交当时状态，最终阶段结论以本节及下述收口表为准。

**原始版本统一（2026-12-02）。** 本文及其后续实施、约束/越界对比统一以 `d0a2554f5` 为原始版本，遵守[总计划的对比口径](native-binding-convergence-plan.md#原始版本与对比口径2026-12-02-统一)。原文阶段、审计快照、实际被测与签收提交保留真实值，不作为其他原始版本；后续执行以总计划当前约束为准。

本计划仅对 `d0a2554f5` 后新增的 C++ 代码禁用 RTTI 和 C++ 异常，原始代码沿用既有实现与编译选项。各阶段按[新增代码的验收口径](native-binding-convergence-plan.md#新增代码的语言约束)核对差分。

2026-12-02 当前范围：保留 614987ee62 的生命周期调用结果合同，撤回 b0fb946ac3 的整个核心隔离节点。se 与 Native C++ 对象保持原有融合；不改原有共享缓冲区，不迁出 actor，不拆 ArrayBuffer/TypedArray，不改 CCObject 的 se 身份，不再实施包含边清零或无 VM SDK/库隔离。历史隔离审计改作诊断，新增 C++ 代码的 RTTI/Exception 检查和行为门禁保留。R0 的真实非 V8 环境取证按[总计划](native-binding-convergence-plan.md)继续跟踪。

2026-12-02 补充 CCObject 全对象系统的 Web 运行时实测基线、Native ON/OFF 对照及无 VM C++ 基类探针，见下节。基线采集完成不等于生命周期已对齐，也不关闭 R1 的调用结果合同、R2 的行为或真实非 V8 门禁；该基线采集节点仅新增测试与证据，运行时未改。

## R1 退出门禁与收口结论（2026-12-02）

实现检查点 51be273aba943ee0bb10b39efea98aa3e1939d9a；[逐门禁证据](acceptance/native-r1-20261202/r1-closeout.json)、[72项 Native 原报告](acceptance/native-r1-20261202/ccobject-native-r1-closeout.json)、[完整差分](acceptance/native-r1-20261202/ccobject-r1-closeout-comparison.json)、[公开类型补采](acceptance/native-r1-20261202/ccobject-public-types-r1-closeout-comparison.json)、[原日志](acceptance/native-r1-20261202/r1-closeout-logs.json.gz)。沿用总计划既有 R1 退出条件与“无可用非 V8 工具链时，通用合同及可用后端验证完成可推进 R2”的规则，未删除门禁或挪动新任务来收口。

| 原 R1 条件 | 结果与证据 |
| --- | --- |
| 查询/调用/取消/清理结果可传播 | 完成。查询 bool+mask、帧/激活/阶段 bool、批次4种结果、取消 bool+entered、清理/提交/宿主 bool 与显式安装结果均有核心和真实 se 用例。 |
| 失败不继续显式脚本调用、轮询或回放 | 完成。失败位置、原始 Error/Symbol、队列保留、无后续 getter/同阶段对象、无 poll/replay、无完成标志、显式恢复及失败父引用释放有记录。保留原 VM 微任务策略，不将其误称为新增异常隔离。 |
| RefCounted 不由 shared_ptr 管理 | R1 范围完成。沿用既有 owning 引用，新增保活使用 IntrusivePtr，脚本函数以 se::Value 保活；Node 主数组的 IntrusivePtr 迁移仍按原 R2 实施。 |
| 无新增 C++ RTTI/Exception | 完成增量门禁。64个核心翻译单元维持26/36个诊断及1个既有 Curve 错误；这些历史计数仅作诊断，R2 按基准复核新增 C++ 代码并验证原配置玩家。 |
| 原始 se 融合、共享缓冲区、包装身份 | 完成。se 无扩展，原 ValueArray 调用、actor/布局/身份保持；10条包含边仅诊断。Web/Platform/jswrapper 无本轮改动。 |
| 可用真实后端执行合同，缺口可追踪 | 完成。实际 MSVC x64 Release/V8 的通用路径与 Director ON、实际生产薄壳、两次新进程和同进程两轮 VM/GC 均有证据；未把 Mock 或 V8兼容层算作真实非 V8。 |
| 整个 CCObject 系统的 Web 基线及 Native 差异输入 | 完成输入交付。68个声明清单、原72项 Web/ON/OFF及复跑、公开8项补采均落档。当前72项全部退出0、executionFailed=false，58同/11异/3双方入口不可用；8项全部相同，无新增差异。逐类行为实现不是本阶段已签收项。 |

安装合同已闭合，不再把可选属性的缺失/失败混为一谈。现代激活 (callback, protocol, tracking) 和帧 (callback, batch|null) 返回注册 bool；无效元数据拒绝且不改旧回调，JS 求值抛错在 Native 进入前停止，旧单参数形式不查属性。回调的 Object::call bool 与注册返回 bool 是不同层级：前者失败立即返回并保留后端挂起异常，后者 false 表示注册请求被拒绝，不伪装成功继续原型适配。用户 update 返回 false 本身不等于调用失败。

### 核心合同与职责

| 接口 | 成功/未进入 | 失败责任 |
| --- | --- | --- |
| getFrameHooks(bool + 输出mask) | true+0 是成功且无hook；仅成功可消费mask | false 停止查询、注册、同阶段后续项。 |
| invokeActivation/invokeFrame/Director阶段 | true 包含 Web 已报告并继续的边界；VM 已解除时按已声明规则 no-op | false 沿原调用链退出，不制造或保存 JS 错误。 |
| ScriptBatch invoke | UNAVAILABLE 仅未进入可退单项；COMPLETED 不回放；CANCELLED 沿同步游标继续 | FAILED 不查进度、不回放；取消失败不能被外层 COMPLETED 掩盖。 |
| interrupt(bool + entered) | 成功0项与失败不同；只消费成功的 entered | false 停止队列变更、失效及替换，保留原异常。 |
| deferred/CCObject/Node/Component提交 | true 才提交 Destroyed/释放已完成项，原 Native 引用随队列移动 | false 保留失败项及后续FIFO、不继续后续脚本；逐阶段已发生的业务副作用由 R2 对齐。 |
| VM清理/包装 | 无适配器的已声明未进入路径允许 Native 结束引用释放 | 不把失效接收者伪造为已执行成功；原始 se 身份不改为opaque owner。 |

### 后续阶段仍需完成的工作

11项实测差异保留：嵌套提交、Component前置/移除阶段、激活诊断栈、Node字段/子树变更由 R2（绑定部分协同R3）关闭；Scene销毁/替换由 R2基础与R5场景交接验证；Material和Mask由R4关闭。两项activation-enable目前仅TS taskDepth诊断字段不同，仍不伪造TS栈或据此推断Native栈。

原 R2 仍须迁移Node主组件数组为IntrusivePtr、完成显式类型、新增 C++ 代码的 RTTI/Exception 增量核验、原配置构建和全对象生命周期对齐；R3 仍须 SWIG 纵向闭环与 se 依赖核验；R4–R6模块、场景和整帧服务按原依赖推进。R7负责过渡协议/SDK指纹业务选择移除，R8负责完整平台/Debug/Release及发布矩阵。本轮 SDK 编译已完成、原指纹检查仍退出1，未加白名单，因此只作生命周期功能诊断，不作整帧/发布验收。

R1输入与合同已可供R2使用，下一阶段是原计划的R2；当前工作不继续实现R2。历史验收、失败记录与旧SDK哈希均保持原值，不重标通过。

## 历史审计工具与当前用途

[check-core-isolation.cjs](../native/tests/2d-poc/check-core-isolation.cjs) 用已配置 build.ninja 中的真实 DEFINES/INCLUDES 编译 `native/cocos/core/**/*.cpp` 全部64个翻译单元，但关闭 RTTI 和 C++ 异常：

- `/GR- /EHs-c- /D_HAS_EXCEPTIONS=0`，并把 C4541（多态类型上的 `typeid`/`dynamic_cast`）和 C4530（`try/catch/throw`）升为错误。包含头文件和模板实例化里的使用也会被计入，不只是业务 cpp。
- 用 `/showIncludes` 取包含闭包，记录核心源码到 `bindings/`、V8/JSVM/NAPI/SM 头的包含边。
- `--baseline` 仅对 RTTI/Exception 计数和编译失败执行只降不升的棘轮；包含边保留在报告中作为诊断，不参与失败判定。此前“新包含边即失败”的门禁已取消，报告明确标记 vmIncludeEdgesDiagnosticOnly。

基线在 [core-isolation-baseline.json](acceptance/native-r1-20261201/core-isolation-baseline.json)。复跑：

```powershell
node native/tests/2d-poc/check-core-isolation.cjs <已配置的 2d-poc 构建目录> <输出.json> --baseline docs/acceptance/native-r1-20261201/core-isolation-baseline.json
```

构建目录只提供 DEFINES/INCLUDES/generated 头，不需要链接。本机约28秒。MSVC 路径可用 `CC_VCVARS64` 覆盖。该历史工具只覆盖 MSVC；其全核心诊断计数不能直接判定增量是否合规。

## 历史基线（包含边仅诊断）

| 项 | 数量 | 分布 |
| --- | --- | --- |
| RTTI 使用（C4541） | 26 | scene-graph 12、Root.cpp 7、assets 3、component 1、input 1、Director 1、BasePlatform.h 1 |
| 异常使用（C4530） | 41 | scene-graph 9、input 8、Root.cpp 8、assets 7、RootObjectPool.h 3、component 3、event 2、data 1 |
| 核心到绑定/VM 的包含边（诊断） | 10 | 原有融合，不是待消除项；见下 |
| 独立编译失败的翻译单元 | 1 | `core/geometry/Curve.cpp`（`Curve.h` 缺 `ccstd` 声明，既有问题，已记入基线） |

包含边：`Node.h → bindings/utils/BindingUtils.h`；`Root.h → bindings/event/EventDispatcher.h`；`ArrayBuffer.h`、`TypedArray.h → bindings/jswrapper/Object.h`；`Director.cpp → bindings/manual/NativeFrameTasks.h`；`cocos.h → EventDispatcher.h、SeApi.h、jsb_classtype.h、jsb_global.h、jsb_module_register.h`。与[脚本边界审计](native-r0-script-boundary-audit.md)的人工清单一致，现在可机器复核。该清单还列了 `scene/Pass.cpp` 包含 SeApi，它不在 `core/` 下，未计入本批范围。

两点限制：

- C4541 只对多态类型报告，对非多态类型的 `typeid` 以及 `static_cast` 误用不报告；`dynamic_cast` 的替代方案仍须按 R2 的显式类型元数据设计，不能用 `static_cast` 机械替换。
- 现有 `catch(...)` 里不少是对未被抛出的异常的防御（核心回调不抛 C++ 异常，绑定侧 JS 异常以 `bool` 返回）。删除前要逐处确认没有丢掉回滚或引用释放；这属于 R2，此处只计数。

## CCObject 全对象系统的 Web 实测基线与 Native 差异（2026-12-02）

本轮先覆盖整个对象系统的基本路径，并列出逐子类尚缺的专项；不是只测试 onDestroy，也不声称穷尽所有路径。[源码清单](acceptance/native-r1-20261202/ccobject-inventory.json)枚举当前 core/data、scene-graph、asset/assets、2d、ui 及 Renderer/Camera/MaterialInstance 依赖中的 68 个 TS 类声明（含内部类和同名声明），记录 Native 对应类、薄壳、用例、排除项和待补项；另列未映射的 Native 类型。未找到 C++ 类不自动表示缺少功能，仍须核对别名、继承与内部实现。

同一份 [fixture](../native/tests/2d-poc/ccobject-lifecycle-baseline-fixture.js) 分别运行在新编译的 HTML5 Release 和 Windows MSVC x64/V8 Release Native ON/OFF。每个用例独立浏览器文档或播放器进程，避免失败队列与任务栈污染后续用例。Web 使用 BUILD/HTML5、DEBUG=false 的真实播放器构建，没有 Jest/TEST/NODEJS 的替代运行环境。Native 复用 R0 构建产物，已核对运行时源码相对被测提交无差异；构建命令、源码树、播放器/SDK/fixture 哈希见[溯源记录](acceptance/native-r1-20261202/ccobject-provenance.json)。Native 产物带既有诊断插桩，本轮不作性能比较。

| 采集/对照 | 实测结果 |
| --- | --- |
| Web Release | 72 项：69 项取得轨迹，3 项所选根命名空间构造入口未找到；[原始结果](acceptance/native-r1-20261202/ccobject-web-release.json) |
| Web 全量复跑 | 72 项结果逐项相同；[复跑结果](acceptance/native-r1-20261202/ccobject-web-repeat.json) |
| Native ON | 72 项进程均正常退出；52 项与 Web 相同、17 项不同、3 项未覆盖构造入口；[结果](acceptance/native-r1-20261202/ccobject-native-release.json)、[完整字段差分](acceptance/native-r1-20261202/ccobject-comparison.json) |
| Native OFF | 63 项相同、6 项不同、3 项未覆盖构造入口；[结果](acceptance/native-r1-20261202/ccobject-native-off.json)、[完整差分](acceptance/native-r1-20261202/ccobject-comparison-off.json)。OFF 仅用于归因，不代替 Web 基准 |
| C++ 基类探针 | 真实引擎链接、未启动 VM，4 条记录；[结果](acceptance/native-r1-20261202/ccobject-core.json)。不是无 VM 编译隔离，也没有签收禁用 RTTI/Exception |
| 公开类型入口补采 | 8 项 Web/Native ON 全部相同：renderer.MaterialInstance、TextureBase/SimpleTexture 在真实 Texture2D 上的继承调用、Widget/Button/Toggle/ToggleContainer、保留脚本引用后的 CCObject.name；[Web](acceptance/native-r1-20261202/ccobject-public-types-web.json)、[Native](acceptance/native-r1-20261202/ccobject-public-types-native.json)、[差分](acceptance/native-r1-20261202/ccobject-public-types-comparison.json) |

已采集构造/挂载、初始/待销毁/已销毁状态、普通/严格有效性、立即/延迟销毁、固定批次与嵌套提交、字段与资源清理、激活启停、执行排序、帧内新增、定时器、节点树、Scene 替换、克隆/Prefab、共享资源、Asset 子类和十个直接绑定内置组件。记录包含实际错误身份、回调中状态、失败后再次操作与队列重试。逐项结果相同只覆盖该场景，不代表该类的全部生命周期已签收。

首轮差异清单（历史实测；后续节点另记结果，不覆盖旧记录）：

| 项 | 实测事实与处理位置 |
| --- | --- |
| C++ CCObject 请求返回值 | 无 VM 探针：重复 destroy、提交后再次 destroy 都返回 true；Web 均为 false。R2 先修基类契约，不据公开薄壳的返回值正确认定 C++ 已正确。 |
| C++ 基类失败/清理协议 | onPreDestroy 返回 false 仍设 Destroyed，destroyImmediate 不调用覆写的 destruct，保留外部引用时 _name 未清空；公开入口补采中 Web 和 Native 脚本 CCObject 的 name 都已清空。薄壳正确不能替代 C++ 基类验收。R1/R2 定义失败和逻辑清理合同，物理析构仍由 IntrusivePtr 决定，不能混为同一步。 |
| 对象前置/字段清理异常 | object-pre-error-retry、object-destruct-error-retry：Web 中止提交、保留失败项和后续项，下一次重试；ON 上报后继续并标为销毁。R1 结果合同、R2 队列。 |
| 嵌套延迟提交 | object-nested-flush：Web 再进入同一待销毁项；ON 直接阻止嵌套 flush。R2 按有界重入实测对齐，不能默认全局 guard 等价。 |
| Component 的销毁与扩展清理 | onDestroy、覆写 _onPreDestroy、COMPONENT_REMOVED 抛出后的清理、数组、标志和重试与 Web 不同；覆写前置钩子的调用顺序也不同。R2 对齐完整事务，不只改 dispatch。 |
| 销毁期间 onDisable | destroy 请求及立即销毁中的失败被 ON 忽略，Web 向调用方传播；完成标志和后续 onDestroy 也随之不同。R1/R2 修正结果传播。 |
| 批量 onEnable | activation-enable-batch-error、activation-enable-error-recovery：Web 的 active 写入抛出原 sentinel，ON 仅上报并返回；推翻此前“返回 false 并向上返回”的一致意图判断。JS 激活栈深度也记录了 1/0 的差异，但 ON 的 TS 栈不是 C++ 栈，不能据此认定原生栈状态。 |
| Node 销毁事件与子树变更 | NODE_DESTROYED 抛出时 ON 继续；事件中移走子节点时，两端后续子树销毁轨迹和状态不同。R2 稳定保活不能擅自改变 Web 的遍历边界和异常行为。 |
| 已销毁 Node/Scene 的读取 | active/activeInHierarchy 的返回/抛出、getComponents 的错误/空数组不同。ON/OFF 都存在；R2/R5 明确对齐，不能归为本轮新增问题。 |
| Material 重复销毁 | 提交后 Web 抛出清理字段错误，ON/OFF 返回 false。R4 保留实际 Web 基准，不在迁移中静默修复 Web。 |
| Mask 的依赖组件清理 | 销毁 Mask 后 Web 保留的 Graphics 与 ON/OFF 剩余组件不同。R4 核对依赖组件的归属和清理时点。 |

17 个差异场景中，6 个在 OFF 也有差异，11 个只在 ON 出现；同一场景中还可能同时存在共性与 ON 额外差异，完整字段记录不折叠。基类探针属于另一条证据路径，不混入 72 项公开入口的相同/不同计数。

首轮 3 项构造入口未覆盖分别是 TextureBase、SimpleTexture 和 MaterialInstance。随后使用[补采夹具](../native/tests/2d-poc/ccobject-lifecycle-public-types-fixture.js)验证前两者在真实 Texture2D 上的继承调用，并从 renderer 命名空间取得真实 MaterialInstance；这三类入口缺口已补采，保留首轮原始记录，不把它们记为引擎不支持该类型，也不为内部基类新增脚本导出。Widget、Button、Toggle、ToggleContainer 同时补采通过。其他无独立场景的 UI 控件、内部字体/图集资源、逐子类异常、资源管理器自动释放、跨语言 GC/循环、reset/purge/VM 重启、Debug 与真实非 V8 继续开放。历史证据仍有效，但不能补记成本轮实测。

复现入口为 [runner](../native/tests/2d-poc/run-ccobject-lifecycle-baseline.cjs)，所有输出使用新目录，防止覆盖证据：

~~~powershell
node native/tests/2d-poc/run-ccobject-lifecycle-baseline.cjs build-web native/tests/2d-poc/build/<新目录>/web-sdk
node native/tests/2d-poc/run-ccobject-lifecycle-baseline.cjs web native/tests/2d-poc/build/<新目录>/web <web-sdk/engine/cc.js>
node native/tests/2d-poc/run-ccobject-lifecycle-baseline.cjs native native/tests/2d-poc/build/<新目录>/native <player.exe> <data目录>
node native/tests/2d-poc/verify-ccobject-lifecycle-baseline.cjs <web/results.json> <native/results.json> <差分.json>
node --test native/tests/2d-poc/test-ccobject-baseline-report.cjs
~~~

补采使用相同 runner，在上述 web/native 命令末尾加 --extension=ccobject-lifecycle-public-types-fixture.js；比较命令末尾加 --public-types。扩展夹具与主夹具分别保留哈希，不覆盖 72 项主基线。

比较工具允许报告真实差异，但拒绝缺项、夹具错误、异常退出与 fixture 不一致。5 项报告门禁/负校准测试通过；未改变正常路径来让已有差异通过。原始浏览器和播放器日志按配置压缩保存为本目录 ccobject-*-logs.json.gz；构建、首次浏览器启动失败、深路径编译失败及修复后的记录保存在 ccobject-build-and-infrastructure-logs.json.gz。C++ 探针目标 cc2d_object_baseline 在现有 PoC native/CMakeLists.txt 注册，clang-format 12.0.1 已执行。主基线及清单节点提交为 63b9d86920；本段补采只补测试与证据，不修改运行时。

## 生命周期调用结果合同：首个实现节点（2026-12-02）

本节点已实现，不表示整个 R1/R2 签收。[结果与源码哈希](acceptance/native-r1-20261202/callback-result-contract.json)、[原始日志](acceptance/native-r1-20261202/callback-result-contract-logs.json.gz)。原始版本仍为 d0a2554f5，未新增 se API，未改 Web、Platform 或六个待处置后端文件。

- Component/ScriptComponent 的帧回调从 void 改为 bool；start/update/lateUpdate 阶段返回真实结果，Director 与现有 _componentFramePhase 入口遇到 false 立即返回。适配仍调用原始 se 的 ValueArray 版本，不把 JS 错误存进 C++。
- 脚本批次在核心内部区分 UNAVAILABLE、COMPLETED、CANCELLED、FAILED；只有未进入回调的 UNAVAILABLE 可回退到单项。失败后不再调用 JS interrupt 查询已执行数量，也不回放单项；重入取消保留原先的游标同步机制。此枚举属于 Native 私有合同，不是 se 新类型或玩家 API。
- 激活 callback 仍用 bool：true 可表示 Web 批量 preload/onLoad 已上报后继续，false 表示当前边界失败，核心不能猜测是否存在 JS 异常。批量 onEnable、直接启停和销毁没有因此获得吞错许可。5 组无 VM 激活合同验证失败不补完成位、不继续同阶段后续对象。
- 无 VM 帧合同验证失败、正常完成、未进入时回退、重入取消、失败后恢复及 start 标志。真实 V8 验证批次/单项失败将原 Error 交给外层 JS，且没有额外查询、回放，下一次调用可正常执行；原有混合帧调度、组件模型及 Director 集成通过。

该节点历史复查为 26 处 RTTI、41 处 C++ Exception、10 条绑定/VM 包含边和1个既有 Curve 翻译单元错误，见[记录](acceptance/native-r1-20261202/core-isolation-after-contract.json)。RTTI/Exception 与编译问题仍待处理；10 条包含边保留为原有融合的诊断信息，不再要求消除。其余生命周期业务偏差保留原实测，不因本节点修改而重标通过。帧 hook 查询仍用字节掩码、销毁清理仍用 void，这两处失败表达缺口分别在后续合同和 R2 销毁事务中处理。

复跑：构建 PoC 的 cc2d_callback_contract、cc2d_component_model、cc2d_director_state、cc2d_native_poc；前三个直接运行。真实 VM 使用 cc2d_native_poc --component-activation-protocol native/tests/2d-poc/component-result-contract-probe.js；原有集成为 cc2d_native_poc --component-object-model。

## 核心隔离节点已撤回（2026-12-02）

b0fb946ac3 的产品代码、专用投影测试和该节点新增验收文件均已撤回；原提交仍留在 Git 历史中，不把其中“10 → 2 条包含边”视为当前进度。Native 产品源码精确恢复到其父提交 614987ee62；该父提交的结果合同和既有 Web 生命周期基线保留。后续 R1 聚焦 hook 查询、调用、取消、清理及失败后续的结果表达；R2 对齐整个 CCObject 对象系统的 Web 生命周期。原有 se/Native 融合不是未关闭缺陷。

恢复后重新构建 Windows MSVC x64 Release 的五个 PoC 目标，四个无 VM 执行检查、真实 V8 结果合同及组件模型/RichText GC 集成通过；产品源码与 614987ee62 逐字节一致。语言检查在包含边基线为空时接受现有 10 条边；将 Director RTTI 允许计数从 1 收紧为 0 仍以退出码 1 拒绝，证明只撤销隔离门禁。26/41 个语言诊断和既有 Curve 编译问题仍保持开放。[恢复与复验记录](acceptance/native-r1-20261202/restore-se-native-fusion.json)、[原始日志](acceptance/native-r1-20261202/restore-se-native-fusion-logs.json.gz)。

## hook 查询结果合同节点（2026-12-02）

本节点保留 e631546b5a 的 se/Native 融合修订，未改共享缓冲区、Web、Platform 或脚本后端。[源码与配置/结果](acceptance/native-r1-20261202/hook-query-result.json)、[原始日志](acceptance/native-r1-20261202/hook-query-result-logs.json.gz)。

- Component/ScriptComponent 的 getFrameHooks 改为 bool + 输出掩码：true 且掩码为 0 表示成功但没有 hook；false 时掩码不可用，立即停止调用链。此为 Native 内部合同，不新增 se API 或玩家接口。
- registerHooks、enable 和 NodeActivator::schedule 传递真实结果；延迟查询失败不继续查询后续组件或调用 start。参照原始 Web _deferredSchedule 仅在所有查询完成后清空数组，保留失败批次的 owning 条目及查询中新增的请求；查询已 reset 整个调度代次时不恢复旧条目。部分注册后的逐项重试语义仍属 R2 的完整 Web 对齐范围，不在本节点宣称全部相同。
- 保留现有报告后继续的适配边界：报告成功可以返回空掩码；报告回调自身失败则返回 false 并传播原始报告异常，不再吞掉。没有新建 VM 抽象、隔离缓存或共享内存 owner。
- 无 VM 合同新增4组查询检查，原激活5组/帧7组及组件模型通过；真实 V8 验证原始 Error、无后续查询、空结果、延迟队列保留及恢复。Director ON 的两次独立播放器进程各验证报告成功/失败两个快路径场景；正常 SceneRuntime 另在同进程两轮 VM 中通过。原混合组件/RichText 的100轮、12800个包装和10个 GC 检查点复测通过。

首次将裸绑定合同探针与旧场景夹具放在同一 VM，探针通过但后续 nodeBatchReal 失败；失败日志保留。run-component-result-probe.cjs 现将裸适配合同放在独立播放器进程，正常场景用原 runner 单独验证，未改产品逻辑以适配测试。两类 VM 证据分别记录，独立进程不记作同进程 VM 重启。

复跑：cc2d_callback_contract；cc2d_native_poc --component-activation-protocol native/tests/2d-poc/component-hook-result-probe.js；Director ON 使用 node native/tests/2d-poc/run-component-result-probe.cjs <player.exe> <data目录> <新报告.json> component-hook-result-probe.js。原结果合同、组件模型和 run-scene-runtime.cjs 继续复跑。clang-format 12.0.1 按改动范围通过。

本节点仅签收 hook 查询；清理结果进展见后续节点，仍不代替整个 R1/R2 或真实非 V8 签收。

## 清理结果合同：Native 提交节点（2026-12-02）

接续 hook 查询提交 ce2ea60f01。[结果/源码及 SDK 门禁记录](acceptance/native-r1-20261202/cleanup-result-contract.json)、[原始日志（含失败与修正）](acceptance/native-r1-20261202/cleanup-result-contract-logs.json.gz)。本节点补齐清理回调到 Native 提交边界的结果；Director 至宿主 RAF 队列的终端返回另补节点，不宣称全 R1 签收。

- deferred::Callbacks 的 component/nodeEvent/releaseNode、脚本提交函数、flush、CCObject/Component/Node::destroyImmediate、CCObject::deferredDestroy 及 Root::frameMove 传递 bool 完成状态。false 时不设置 Destroyed、不继续后续脚本；Director 的现有阶段/场景入口立即退出。失败批次保留失败项及后续项，排在该批新请求之前，既有 owning 引用随队列移动，成功项不回放。
- Node 的旧 onPreDestroy bool 是 destroyByParent 载荷，不能当成功标志。内部完成状态入口 onPreDestroyResult 分开表达完成状态，保留旧载荷语义且不导出到脚本。子树/组件局部快照用 IntrusivePtr 保活，错误退出也正常释放；Node 组件主数组尚未迁移，仍是 R2 任务。
- Native 绑定和现有快路径返回真实清理结果；不再把错误上报后伪装完成。Node 输入处理的“未接管”与“已进入但失败”也分别表达，失败不走兼容回放。成功前不移除组件包装保活或释放 Node 壳缓存。薄壳仅撤掉清理分派的吞错 catch，保留原来的 finally 顺序；实际业务仍在 Native。
- 不再忽略销毁期间 onDisable/onDestroy 的 false；当时保留了用户 onDestroy 的报告后继续规则；该规则在后续公开对照中确认不符合 Web，已在下述适配边界节点纠正。VM 适配已解除表示没有脚本工作进入，Native 引用继续清理，不把缺少适配器误作失败而滞留队列。
- CMake/SWIG 再生绑定的 out 规则保留脚本 void API，Native false 直接交给绑定错误返回；未手改生成文件。原始 se/对象融合、共享缓冲区 getter/actor/布局、CCObject 的 se 身份和原有包含边均保留。没有新增 se API，未改 Web、Platform 或脚本后端。

无 VM 合同覆盖 Object、5类 Component 失败边界、3类 Node/子树失败、FIFO 新请求/重试、解除适配后的引用释放，并验证 Root 在清理失败后不进入未初始化的渲染路径。真实 V8 在 Director OFF 和 ON 验证原始异常、停止、完成位、重试、FIFO 与 void API；ON 的裸适配探针各两次新进程。正常 SceneRuntime、NodeTouchState、ObjectCommit 各两轮同进程 VM 通过；原组件/RichText GC 集成也通过。ObjectCommit 首轮因旧断言期待“报告后继续”失败，按已有 Web 异常中止/重试证据增强为原始 Symbol、未完成位及显式重试检查，保留旧非 ON 分支和失败日志。

语言棘轮为 64个翻译单元、RTTI 26、Exception 37（原41）、既有 Curve 错误1；10条原有 se/绑定包含边仅诊断。尚未签收禁用 RTTI/Exception 的完整构建。无 VM 基类复测已确认 onPreDestroy=false 不提交 Destroyed；重复 destroy 返回值及字段 destruct/name 清理仍属 R2，不重标历史72项对照。

新 node.jsb.ts 的 Native SDK 已完成编译产出，但原指纹门禁以未登记 length=2621856/hash=0x67cbd064ef4bc85a 拒绝。未扩指纹表、未放宽校验；当前完整应用回归使用原已登记 SDK，新 SDK 不记作整帧或发布通过。后续需独立记录新薄壳实际公开行为及指纹机制的既定处置，不能借本节点签收整帧。Native onDetach/releaseResources、复制回滚和每阶段资源/对象图重试继续由 R2/R4 按 Web 对齐。

复跑：cc2d_cleanup_contract、cc2d_callback_contract、cc2d_component_model、cc2d_director_state；cc2d_native_poc --component-activation-protocol native/tests/2d-poc/component-cleanup-result-probe.js。Director ON 使用 run-component-result-probe.cjs；应用回归用原 run-scene-runtime/run-node-touch-state/run-object-commit.cjs，各配置/SDK 哈希分开记录。clang-format 12.0.1 与生成绑定检查通过。

## 宿主结果终端传播节点（2026-12-02）

接续清理提交 43e6263115。[源码/配置/结果](acceptance/native-r1-20261202/lifecycle-host-result.json)、[原始日志](acceptance/native-r1-20261202/lifecycle-host-result-logs.json.gz)。Director::tick/tickFromEngine 返回实际 bool，NativeFrameTasks 的 nativeFrame 任务不再固定返回 true；原有 drain/pump 的失败停止规则因此适用于 Native 帧。EventDispatcher 在 legacy tick 或 pump 失败时直接返回，不继续其显式派发；保留原有 VM 微任务作用域和帧驱动接线，不增加隔离接口。

无 VM 检查验证清理失败不进入 systemsPostUpdate、不提交帧数，恢复后可到达下一阶段并保留该阶段的失败结果，停止的 Director 为成功 no-op。真实 V8/Director ON 的两次新进程直接运行现有宿主队列：原始 Error 到达外层 JS、失败的 Native 帧不调用排在后面的用户 RAF、不增长完成帧数；显式重试清理及取消后续 Native 帧后，原 RAF 保留且只执行一次。Director.tick 的生成绑定继续返回 undefined；测试 pump 仅在诊断应用注册，不导出到引擎玩家 API。

原清理/帧/查询合同和组件/Director 模型复测通过；SceneRuntime 与增强后的 ObjectCommit 在原已登记 SDK 下各两轮 VM 通过。语言棘轮仍为 RTTI 26、Exception 37、既有 Curve 错误1，10条融合包含边仅诊断。未改共享缓冲区、Web、Platform 或脚本后端，clang-format 12.0.1 改动范围与生成绑定检查通过。

本轮 hook 查询、清理适配/提交和宿主结果链已补齐；整个 R1、完整 Web 生命周期、真实非 V8、新 SDK 指纹及整帧/发布验收仍按各自门禁跟踪。公开差分不得用旧17项计数冒充本轮复测结果。

## 激活与清理适配边界复核节点（2026-12-02）

接续 0717177704。[源码、合同和回归结果](acceptance/native-r1-20261202/activation-cleanup-results.json)、[日志（含首次薄壳测试失败及修正）](acceptance/native-r1-20261202/activation-cleanup-results-logs.json.gz)。公开72项补采发现此前将用户 onDestroy 视为“报告后继续”的判断错误：原始 Web 向调用方传播异常，阻止销毁提交并允许重试。旧验收文件保留其当时源码与结论，不再将该结论视为 Web 合同。

实际 component.jsb.ts 薄壳与原有 Native 快路径均只保留 preload/onLoad 批量调用的报告并继续规则；onEnable/onDisable/onDestroy 失败沿用既有 caller 信封或挂起异常，返回失败，不增加 se API、异常存储或隔离接口。Node 在激活返回失败时停止自己的后续激活通知，用 IntrusivePtr 保活代替该入口的 C++ try/catch；未修改共享缓冲区、actor 或脚本身份。

新增测试直接抽取并转译生产薄壳 dispatcher，在真实 V8 的原有 se 通用路径验证清理4种组合（onDisable/onDestroy × 有无 caller），保留原 Symbol、停止后续回调与完成标志、显式重试成功；批量 preload/onLoad 仍报告并继续。公开 ObjectCommit 的两轮 VM 通过实际快路径验证原 Symbol、失败队列重试及 onEnable 后续事件停止。SceneRuntime 两轮 VM、宿主队列两次新进程回归通过。语言扫描为64个翻译单元、RTTI 26、Exception 36、既有 Curve 编译错误1；10条包含边仅诊断。

新 SDK 编译产物为2621783字节、指纹 0x8a49812fe1d3a81e，现有指纹检查退出1，未登记或绕过。公开差分将在干净源码检查点以该产物补采，仅作为功能诊断，不等于整帧/发布验收。R2/R4 的对象图、资源、字段及阶段重试语义，真实非 V8 和其余 R1 门禁继续保持未关。

## Native 清理事件结果边界节点（2026-12-02）

接续 78a9315252。[源码/公开回归](acceptance/native-r1-20261202/node-cleanup-event-result.json)、[日志](acceptance/native-r1-20261202/node-cleanup-event-result-logs.json.gz)。干净源码的完整72项中间复测分别为54同/15异/3双方入口不可用（0717177704），57同/12异/3双方入口不可用（78a9315252），原报告与日志分别保存为 ccobject-native-cleanup-intermediate、ccobject-native-adapter-intermediate 及 ccobject-r1-intermediate-logs。尚不能将这些计数当作本次修正后的结果。

后者的 Node 销毁事件仍有结果传播缺口：核心返回失败、对象保持未完成，但脚本监听器桥在没有 event caller 时转为上报，调用提交者未收到原异常。本节点在原有监听器桥中，没有 caller 时保留挂起原异常并立即返回 false；有 caller 时沿用原信封协议，不改 se、原有对象融合或共享缓冲区，不增加新的 scope、接口或脚本导出。

公开 ObjectCommit 两轮 VM 验证 NODE_DESTROYED 抛出原 Symbol、后续监听器不执行、销毁未完成；显式移除失败监听器后重试完成。此恢复步骤不声称事件处理器清理的阶段重试已与 Web 全部对齐。NodeEventsAPI、事件桥和触摸状态各两轮 VM 回归通过；上一节点源码的无 VM 激活/帧/查询/清理/组件/Director 模型全部通过。新播放器将继续补采原72项，不扩展 SDK 指纹表；本节点不签收整个 R1 或整帧发布。

## 本轮最终复核：查询、清理与失败后续（2026-12-02）

产品源码检查点为 02a02d8f28fb948138208ff6dd79561dca7b1276。[最终验证清单](acceptance/native-r1-20261202/r1-query-cleanup-verification.json)、[Native 原报告](acceptance/native-r1-20261202/ccobject-native-r1-results-final.json)、[逐字段对照](acceptance/native-r1-20261202/ccobject-r1-results-comparison.json)、[72个进程原始日志](acceptance/native-r1-20261202/ccobject-r1-results-final-logs.json.gz)。沿用原冻结 Web 报告、同一个72项夹具与校验器；全部 Native 进程退出0，源码干净、无缺项或夹具错误。此次 Windows MSVC x64 Release/V8/Director ON 结果为 **58项一致、11项不同、3项双方入口不可用**；原52同/17异/3不可用基线保留，未出现新的差异。

本轮完整关闭的6项为 `object-pre-error-retry`、`object-destruct-error-retry`、`component-destroy-error-retry`、`component-disable-error-request`、`component-disable-error-immediate`、`node-destroy-event-error`。hook 查询成功零掩码与失败已分离；清理失败沿实际 bool 终止提交和宿主后续，保留失败项与后续队列；onEnable/onDisable/onDestroy 和 Node 销毁事件的原异常沿原协议传给调用方，不增加 se 句柄、隔离层或共享缓冲区改造。原有报告并继续路径按既有 Web 边界保留。

剩余11项仍是差异：`object-nested-flush`、`component-pre-error-retry`、`component-removed-error`、`activation-enable-batch-error`、`activation-enable-error-recovery`、`node-destroy-order`、`node-destroy-mutates-children`、`scene-destroy`、`scene-replace`、`asset-Material`、`builtin-Mask`。其中两项 activation-enable 用例的公开错误/回调已相同，仅 TS taskDepth 诊断字段不同；不能伪造 TS 栈，也不能据此推断 Native 栈状态，留待 R2 查实。其余包括嵌套提交、Component 前置/移除清理阶段、Node/Scene 字段与子树变更、Material 重复销毁和 Mask 依赖组件，按原 R2/R4 顺序继续；不因当前错误传播通过而整体重标。

SDK 使用本轮实际 JSB 产物（SHA256 e07404506510420722bcee4dbe8860651033c0f1f97fb219821e99e3e8536113），现有指纹检查仍因未登记退出1。本次加载该产物只做公开行为诊断；未增加指纹白名单，不签收 Native 整帧或发布。原已登记 SDK 的应用回归另行记录，不能代替新 SDK 门禁。3个双方不可用的直接构造入口继续引用原8项公开类型补采，不为跑夹具新增导出。

约束复核仍以 d0a2554f5 为原始版本；相对本轮入口 e631546b5a，Web/Platform/jswrapper/共享缓冲区与 actor/包装身份没有新增改动，保留原 se/Native 融合和10条包含边。当前64个翻译单元的诊断为 RTTI 26、Exception 36、既有 Curve 错误1，真实非 V8、Debug、完整无 RTTI/Exception 构建及整个 R1/R2 仍未签收。每个代码节点连同验证单独提交，最终对照另提交文档节点。

复跑：先构建当前 Windows Release 播放器及对应 Native SDK，保留指纹失败原日志；在干净产品源码上运行 run-ccobject-lifecycle-baseline.cjs native <新输出目录> <player> <含该SDK的数据目录>，再用 verify-ccobject-lifecycle-baseline.cjs 对照本目录冻结 ccobject-web-release.json。未知指纹数据只用于本节诊断。

## 批次取消结果合同节点（2026-12-02）

接续 8e6b984f02。[合同/源码/结果](acceptance/native-r1-20261202/interruption-result-contract.json)、[日志（含修复前失败）](acceptance/native-r1-20261202/interruption-result-contract-logs.json.gz)。原 interruptScriptBatch 将 se::Object::call 失败折算为0项，导致 reentrant reset/remove/enable/替换继续提交。本节点改为 bool + entered 输出；成功0项与失败分开。失败不推进游标，不运行后续 invalidateReceivers、不回放，也不提交本次调度器变更。

每次批次调用的 Native 栈状态保留失败位：取消入口先解除活动游标，错误沿正常返回传播；即使外层适配错误返回 COMPLETED，仍将该阶段视作 FAILED。没有 JS 错误值存储、se 扩展或新的隔离层。reset/remove/setScriptBatch/阶段入口、Component 销毁、NodeActivator 调度及 Node 卸载传递实际结果；卸载失败不继续移除数组/包装。替换回调先完成旧批次取消，取消失败保留原 frame callback 与查询元数据。没有改共享缓冲区、actor、身份或 Web/JSB TS。

无 VM 新增12组（update/lateUpdate × reset/remove/enable/替换/start/update 重入）；失败输出即使写入99也不可提交，队列 owning 引用保留，显式恢复后按 AB 执行。真实原 se/V8 通用路径与 Director ON 的两次新进程各跑10组（update/lateUpdate × reset/start/卸载/替换/销毁），验证原 Symbol、没有额外轮询/回放、原回调保留与恢复。父版本播放器在同探针第一组 reset 恢复断言失败，日志先记录业务断言，再因夹具中止出现30秒 runner 超时；保留该失败，不记作产品崩溃。

原合同/组件/Director 模型、真实 VM 组件与 RichText 100轮/12800包装/10个GC检查点通过；SceneRuntime、ObjectCommit 各两轮 VM 通过。语言扫描仍为 RTTI 26、Exception 36、既有 Curve 错误1、10条仅诊断包含边。当前源码72项在提交后另采，不将上一轮58/11/3直接标作本节点通过。

本轮另确认原始 se 的可选属性缺口：V8 getProperty 对“缺失”和“查询失败”均返回 false，JSVM 对 undefined 也返回 false。现有 activation/frame 安装入口的可选 getter 因而不能用原 API 直接判断失败；该缺口保持开放，不通过新增 se API、后台异常句柄或 V8 特化查询来补洞。后续须明确安装元数据的受支持合同；物理释放、逐阶段对象状态及完整回滚继续由 R2 验证。R1 尚未签收。

## 失败 Node 的父引用与进程退出门禁（2026-12-02）

接续 2948627b72。[修正/源码/诊断与验证](acceptance/native-r1-20261202/failed-node-parent-lifetime.json)、[全部原始日志](acceptance/native-r1-20261202/failed-node-parent-lifetime-logs.json.gz)、[未通过的72项原报告](acceptance/native-r1-20261202/ccobject-native-interruption-failed.json)。该轮虽收集到全部轨迹，node-destroy-event-error 在输出正确结果后以3221225477退出，严格校验拒绝；不得按业务轨迹齐全记作通过，也不使用它更新差异计数。

正常 Release 启动可复现；调试启动8次、启动后附加6次未复现。仅在诊断应用按 CC_POC_FAULT_LOG 启用异常地址捕获，不改变堆/调试模式，捕获 RIP 对应 Node::onPreDestroyBase+0xe3。地址/栈候选不是完整符号栈。根因是前置清理已移除父 children 中的 owning 条目，事件失败保留了队列 Node 和可观察 _parent，却未保活父对象；VM/引擎退出重试清理时可读到悬空父指针。历史父版本单次正常退出不证明该路径过去绝无缺陷。

Native 在实际从父数组移除时用私有 IntrusivePtr 保留有引用计数的直接父对象，完成清理/destruct 或实际重新挂载时释放；父级递归销毁不额外增加反向 owning 引用，stack/internal 父对象仍由调用方管理。成员追加在 Node 现有字段尾部，共享缓冲区字段文本/顺序/布局及 actor 保持原样，不导出新脚本接口。此处只保证重试读取的直接父引用安全，不签收祖先/Scene 整体图语义、阶段回滚或 R2 生命周期。

无 VM 两组验证失败后丢弃原父 owning 引用仍可重试、提交后释放，以及显式重新挂载不会形成父子强引用环。实际 Release 原用例连续12个独立进程退出0，所有轨迹与冻结 Web 相同；原取消合同、组件/Director 模型、真实取消探针及组件/RichText GC 回归通过，ObjectCommit/SceneRuntime 各两轮 VM 通过。语言棘轮仍为26/36/10条仅诊断边/1个既有错误。

采集 runner 现在即使已收到 observed 轨迹，只要子进程退出非0也登记 executionFailed 并退出1；报告校验器的6项测试包含该拒绝用例。原 fixture 未改，Web/JSB TS、Platform、se 后端和共享缓冲区未改。修正提交后重跑完整72项，再提交验收记录；R1 整体仍未签收。

## 批次取消公开复核（2026-12-02）

产品检查点 1f6941540044fa374e7ee58f1ca61f5239e84934（包含失败 Node 父引用修正）。[验证清单](acceptance/native-r1-20261202/interruption-public-verification.json)、[Native 原报告](acceptance/native-r1-20261202/ccobject-native-interruption.json)、[逐字段对照](acceptance/native-r1-20261202/ccobject-interruption-comparison.json)、[原始日志](acceptance/native-r1-20261202/ccobject-interruption-logs.json.gz)。同一冻结 Web、72项夹具与校验器复采为 **58同/11异/3双方入口不可用**，与上一轮每项状态相同，全部进程退出0、executionFailed=false，无缺项、夹具错误或新增差异。此前退出访问异常的报告单独保留为拒绝结果，不能与本次正常退出混用。业务差分仍按上一轮清单跟踪，不因取消合同和退出修正通过而重标为整体兼容。

本轮仅 Native C++ 与测试/文档变更，Native SDK 的 TS 产物未变（SHA256 e07404506510420722bcee4dbe8860651033c0f1f97fb219821e99e3e8536113）；该 SDK 指纹仍未登记，公开72项是功能诊断，原已登记 SDK 的应用回归单列，不签收整帧发布。沿用 d0a2554f5 原始版本、se/Native 融合与原有共享缓冲区，Web/JSB TS/Platform/jswrapper 均无新增改动；语言棘轮26/36/10边/1既有错误保持不变。

[实际退出门禁反证](acceptance/native-r1-20261202/interruption-process-exit-gate.json)使用保留的修复前播放器（其源码为2948627b72加诊断应用捕获，不是报告中当前 checkout 的产品基线）。两次独立采集的第一次正常退出；第二次已经输出 observed 轨迹，随后退出3221225477，runner 明确记录 executionFailed=true 并退出1。[原日志](acceptance/native-r1-20261202/interruption-process-exit-gate-logs.json.gz)保留；未通过替换退出码、改夹具或忽略进程状态来获得通过。

本节点关闭取消失败与0项混淆的结果缺口；安装可选属性的受支持合同、真实非 V8/Debug 及 R2/R4 全对象生命周期门禁继续开放。代码/合同提交与本次公开复核分别提交，整个 R1 尚未签收。

## 安装元数据与原始 se 调用合同实现（2026-12-02）

接续 12e4594012。[源码/结果/SDK 溯源](acceptance/native-r1-20261202/registration-result-contract.json)、[原始日志](acceptance/native-r1-20261202/registration-result-contract-logs.json.gz)。Native 不再读取函数的可选 metadata 属性；现代激活安装为 (callback, 0|1, tracking:boolean)，帧安装为 (callback, batchCallback|null)，显式返回安装 bool。类型/参数数目拒绝在写入回调和取消队列之前发生，返回 false；旧单参数激活发送字符串事件且不启用 timer tracking，保留旧能力返回值，旧单参数帧安装走逐个调用。两种形式均不查询函数标记。

薄壳只传递已经确定的值和检查注册结果，不新增调度或查询业务；拒绝注册时立即中止后续原型适配。已挂起的原异常会先从 Native 调用传播，不被该检查替换。保留旧单参数形式不等于承诺新薄壳与所有历史 Native 二进制混用，SDK 与 Native 仍须配套。

删除 V8 重复的 prototype/reporter 查询及将异常转为 se::Value 的路径，统一使用原本已存在的查询 dispatcher。实际生产 dispatcher 的源码提取测试验证 getter 抛出 Symbol 时原值上报、上报器抛出另一个 Symbol 时原值向上传播，且不进入后续 getter；实际 update/lateUpdate 批次接收者正确。JSB 未增加原有 dispatcher 之外的业务。生命周期/场景/兄弟排序的 Object::call 残留借用参数形式全部回到 d0a2554f5 已有的 ValueArray 调用。

18类真实注册场景验证拒绝后旧回调保留、原始 Symbol、getter 顺序、活动批次不被无效元数据取消、可选属性读取0次及旧形式。143项实际薄壳片段 Mock 检查同时验证注册拒绝后不继续适配；此前旧测试还期待 onDestroy 报告并继续，已按冻结 Web 与既有实现修正为原异常断言，未放宽错误检查。四个无 VM 核心合同/模型、6类真实 se 探针、生产帧/激活 dispatcher、Director ON 两次新进程、真实组件/RichText GC 及新 SDK 的 SceneRuntime/ObjectCommit/触摸各两轮 VM 通过；旧 SDK 单参数场景也通过。

原有 se/Native 融合、原始共享缓冲区/actor/身份、Web、Platform 和 jswrapper 未改；语言棘轮仍为 RTTI26、Exception36、10条诊断包含边和1个既有 Curve 错误。最终 SDK 为2621748字节、0x841fc86ceca79ef9，已完成编译而原指纹检查退出1；未登记白名单、不作整帧/发布签收。最终干净源码72项补采和 R1 原退出门禁复核另提交，不预先签收。

## 约束：沿用原始 se，不新增功能

所有 R1 之后的新实现只使用 `d0a2554f5` 中原始 `se` 已有的基础功能，见[总计划不变约束12](native-binding-convergence-plan.md)。本文先前把"补异常句柄、newTarget 构造、Symbol"列为 `se` 扩展，现撤销；它们改记为 `se` 的既有限制。

## 原始代码的异常处理（`d0a2554f5`）

- **V8 靠引擎挂起异常。** `se::Object::call` 没有 `TryCatch`：`CallAsFunction` 失败时打一条 `Invoking function failed`、调用 `clearException()`（V8 版为空实现）并返回 `false`，异常仍挂在 isolate 上，随绑定回调返回继续传播，外层 JS 的 `try/catch` 拿到原值。
- **绑定包装器只记日志。** `jsbFunctionWrapper`、`jsbConstructorWrapper`、getter/setter/finalize 在 `func(state)` 返回 `false` 时打 `[ERROR] Failed to invoke xxx`，不吞也不转换异常。
- **未捕获异常集中上报。** `AddMessageListener(onMessageCallback)` 走 `reportException`，转成 location/message/stack 字符串，依次调用原生/JS 异常回调和全局 `__errorHandler`；未处理的 Promise 拒绝走 `handlePromiseExceptions` 到同一出口。`TryCatch` 只出现在 `evalString`、`runScript` 和 CC_DEBUG 下的 `callFunction`（后者会 `ReThrow`）。
- **C++ 侧不用 C++ 异常。** 原始 `core/`、`scene/`、`bindings/manual/` 没有 `try/catch`；`native/cocos` 里的 C++ `catch` 只出现在第三方 JSVM 绑定、OpenHarmony napi 头和渲染管线序列化。因此 `core` 基线中的 41 处异常使用基本是改造新增，不是历史包袱。
- **其他后端不一致。** V8、NAPI、JSVM 的 `clearException()` 是空实现；SpiderMonkey 的会取出并清除挂起异常，转成字符串上报，且 `assert(exceptionValue.isObject())`。JSVM 的 `logJsException` 用 `GetAndClearLastException` 记录后清除。

## 在该约束下的缺口与处理

| 项 | 源码事实 | 处理 |
| --- | --- | --- |
| 异常值保存 | `se` 无保存或重抛接口，异常只在引擎里挂起并以字符串上报 | 沿用协议：返回 `false` 后立即向上返回。不新增句柄。需要 `v8::TryCatch` 才能表达的既有绑定保持原状，按 R7 删除，不迁入 `se`。 |
| Symbol 值 | `se::Value::Type` 无 Symbol | 不作为 se 参数/返回值扩展。V8 挂起异常的原 Symbol 已验证可直接传播，但不能由此推断其他后端或 Symbol 值转换已支持。 |
| 带 newTarget 构造 | 只有 `createObjectWithConstructor` | 登记为限制；用户子类构造需要的 newTarget 保持由现有 V8 适配承担，换后端时标记不支持。 |
| 属性定义带后端类型 | V8 的 `defineProperty`/`defineFunction` 签名含 `v8::FunctionCallback` | 通用代码不直接调用；沿用现有 `se::Class` 和 `SE_BIND_*` 宏注册，宏按后端展开。无法这样表达的登记为限制。 |
| 任务结果只有 `bool` | 激活 bool 保留；invokeFrame/帧阶段已改为 bool，ScriptBatch 已有内部结果枚举；hook 查询及清理提交的 bool 结果已补齐；宿主终端返回已在后续节点补齐 | 保持 `bool` 约定，不增 `se` 类型。`false` 的含义写入合同："引擎正挂起异常，或接收者已失效，调用方立即返回并保持清理顺序"。是否在核心内用枚举区分失败与取消，留待审查，它不触及 `se`。 |
| 其他后端异常行为不一致 | NAPI/JSVM/SM 的 `clearException` 行为各异 | 不改后端，记入各后端支持状态；R3 验证公开接口的异常合同和绑定的 se 调用链。 |

## 实现顺序

前置行为输入改为[生命周期设计 §6.0 的整个 CCObject 对象系统 Web 基线](native-component-lifecycle-design.md#60-全对象系统的行为基准)，不局限于 onDestroy。R1 交付：逐入口、逐受支持子类的正常/重复/重入/异常场景、Web 实测期望和 Native 差异。后续各批先补对应差分用例，再改实现；当前源码中的失败回滚、恢复激活栈、销毁期容错都须重新对照 Web，不能作为默认正确合同保留。

R1 收口：第1、3、4项已按本阶段范围完成；第2项的审计与结果分类已交付，原文明确按R2替换，实际语言整改继续由R2验收，不将36处旧诊断标作已清除。

1. **合同文本。** 把 `false` 返回的含义、调用方责任（立即返回、保持清理顺序、不继续调用引擎）和各后端的实际差异写入核心的接口注释与合同用例。
2. **清理 C++ 异常。** 先对照 `d0a2554f5` 核实 41 处历史候选，对新增用法区分纯防御、行为规则或回滚，再按 R2 替换；包括 `NodeActivator` 销毁期间忽略 `onDisable` 失败的路径。只有 Web 实测需要的业务状态和继续/中止规则才保留，不能机械保留现有 Native 行为。
3. **保持原有融合。** 不再消除原有 se/绑定包含边；保留 Node、RenderDrawInfo/RenderEntity 的共享缓冲区及 actor、ArrayBuffer/TypedArray、CCObject 的 se 身份和既有帧驱动接线。结果合同按实际调用路径修正，不为隔离新增适配器、缓存或不透明 owner。
4. **合同用例。** 同一套用例在 V8 和 Mock 上运行；R3 验证生成绑定及其实际 se 调用链。

## 越界改动清单

按最新要求，唯一原始版本为 `d0a2554f5`，本轮被审计快照为 `e44e940d96`。对不变约束12（不新增 se 功能）和14（不改 Platform/脚本后端）的判断，使用两提交的直接差分，不再相对25026f9edd。后续实现仍只改 Native C++ 和 JSB 薄壳；已有增量的处置待用户决定，不能据本次更换基准自动获准继续扩展。

[可复核记录](acceptance/native-r1-20261202/original-baseline-d0a2554f5.json)显示：Platform 为零差异；jswrapper 仅下列6个 V8 文件有增量，共 +292/-3 行。分组如下：

| 文件（相对 native/cocos） | 相对原始版本的实际增量 | 与约束的关系 | 后续处置 |
| --- | --- | --- | --- |
| bindings/jswrapper/v8/Object.h、Object.cpp | .h +4；.cpp +20/-2。新增借用参数 call(const Value*, size_t, ...) 重载；weak finalize 中增加 GC 状态保护，并增加调用观测 | 重载属于原始版本之后新增 se API；其余也是后端实现改动，仍受12/14约束 | 窄调用适配回到允许层；GC 行为与引用清理先验证等价，不能机械回退；处置待定 |
| bindings/jswrapper/v8/HelperMacros.cpp | +51。加入直接 Native 组件的构造/拒绝继承规则、原生类表及 Model 构造适配入口 | 构造业务进入后端，违反14；不再误记为单纯计数宏变动 | R1/R3 将规则放到 SWIG/必要绑定钩子与 Native 核心，后端保持原始实现；处置待定 |
| bindings/jswrapper/v8/ScriptEngine.cpp | +104/-1。新增帧观测、Promise/coverage 接线及 NativeNodeRuntime 依赖 | 后端增量，违反14 | 观测能力与业务接线分别迁移/删除；原始 se 无法表达的能力登记限制，不能补后端；处置待定 |
| bindings/jswrapper/v8/FrameCoverage.h、FrameTrace.h | 新增 +102/+11 | 后端新增文件，违反14 | 测试观测与产品依赖分开处理；不以诊断名义自动豁免；处置待定 |

以下为原始版本已存在且当前未变的内容，移出本次新增越界清单：

- Object::invalidateBorrowedObject() 在 d0a2554f5 的 MappingUtils.cpp 已实现，V8/JSVM/NAPI/SM 均已有声明；可作为原始 se 能力使用。仅借用参数 call 重载属于此后新增。
- MappingUtils.cpp、jsvm/napi/sm 的 Object.h、v8/HelperMacros.h 相对原始版本没有差异。RECORD_JSB_INVOKING 使用构建定义的方式已经存在，不再追溯为本轮新增。
- DirectWriteFont.cpp/.h、Canvas 字体/上下文接口与 Windows delegate、FileUtils 的 MoveFileExW 重命名覆盖已包含在 d0a2554f5 中，整个 native/cocos/platform 目录当前无增量。它们作为原始平台实现保留，不要求因旧口径的越界判断回退，也不允许继续修改 Platform。

bindings/event/EventDispatcher.*、必要 manual 与 Native CMake/build 配置仍按各自职责审查，不因位于 bindings 目录就全部归为禁止修改的脚本后端。跨层业务仍须迁入实际 Native 核心；更换原始版本不豁免职责、新增代码无 RTTI/Exception、IntrusivePtr、SWIG 或 Web 生命周期对齐门禁。

可选处置仍为：(a) 仅还原原始提交之后的对应增量，在允许层提供等价行为；(b) 经明确批准后逐项登记例外；(c) 随对应阶段处理。不得将基准已有的字体/Canvas/借用对象失效能力一起删除。历史验收仍保留真实源码和产物哈希，本轮不把旧结果重标为 d0a2554f5 的实际运行证据。
