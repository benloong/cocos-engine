# Native 对象系统、脚本抽象与 SWIG 实施计划

2026-12-08 修订。脚本层 Director 负责 Native 平台帧循环，见[现行分层](#最终目标与当前基线)和[帧循环设计](native-frame-runtime-plan.md#现行帧循环设计2026-12-08)。当前按 R0–R8 实施，组件 P0–P7 与整帧阶段 0–6 保留各自的验收范围。R0 已提交[所有权与语言约束](native-r0-cpp-constraints-audit.md)、[manual/脚本能力/工具链](native-r0-script-boundary-audit.md)、[候选补丁复核](native-r0-candidate-baseline-review.md)和[基线差分归属](native-r0-baseline-diff-closure.md)。R1 已完成[生命周期调用结果合同与原有 se 融合](native-r1-script-contract.md)。R2 已验收 Object/Node/Component 核心。R3 保留生成绑定与 se 适配的阶段证据。[三条调用链的直接依赖与替换点](#r3-调用链中的直接-v8-依赖)。关联[整帧总计划](native-frame-runtime-plan.md)、[组件生命周期设计](native-component-lifecycle-design.md)和[对象模型审计](native-component-object-model-audit.md)。

## 新增代码的语言约束

自 2026-12-03 起，R0–R8 及关联计划以 `d0a2554f5` 为原始版本，仅对其后新增的 C++ 实现禁用 RTTI 和 C++ 异常。新增文件、新增到原文件的实现，以及本次在宏、模板、SWIG 规则中引入并生成的 C++ 逻辑均按此口径检查。修改原文件时按代码差分归属，移动、重命名或重新生成的等价原始实现按来源识别。原始源码、原有接口及其内部实现、编译选项和 ABI 保持原样。

| 验收对象 | 执行方式 |
| --- | --- |
| 新增 C++ 实现 | 用 `git diff --find-renames d0a2554f5 <验收提交>` 确定范围，逐项核实新增代码、宏展开、模板实例与生成差分是否引入 RTTI 或以 C++ 异常处理失败。对可单独编译的新增实现使用定向禁用配置。混合翻译单元结合实际编译命令、调用点及基准源码判定，不能仅比较诊断总数。 |
| 原始代码与完整玩家 | 保持原构建配置编译、链接并执行阶段回归。全玩家强制关闭 RTTI/异常的历史结果仅供定位。原始实现或既有依赖产生的诊断记录其来源，不能据此要求修改原始代码、调整 Platform 接口或扩大阶段范围。 |
| 既有迁移提交 | 对曾仅为全量严格编译而修改原始实现的差分，登记提交、对应基准和修改理由，区分生命周期或所有权所需变更与仅为消除原始诊断的变更。后者按节点恢复基准行为并复验。 |

### R2 核心验收（2026-12-03）

验收源码为 `1dfb4460b6`。Node 的挂载数组用 `ccstd::vector<IntrusivePtr<Component>>` 持有组件。已验证失败回滚、嵌套挂载、脚本异常原值、激活栈恢复、帧内修改、克隆和延迟销毁，以及外部仍持有包装对象时的清理结果。两个编译配置各通过 10 项无 VM 的 C++ 合同。对照 R1 收口源码，Node 原有共享缓冲区字段及 getter 保持一致，脚本产品变更限于 Native 的 JSB 文件。[合同、生成绑定与构建证据](acceptance/native-r2-20261202/incremental-object-lifecycle.json)

| Windows x64 / V8 / Release 配置 | 正常退出 | 72 项主表（相同 / 有差异 / 双方入口不可用） | 专项 |
| --- | ---: | --- | --- |
| Native Component 与 Director，记录 JSB 调用 | 99 | 65 / 4 / 3 | 27 项一致 |
| 仅启用 Native Component，记录 JSB 调用 | 99 | 62 / 7 / 3 | 25 项一致，两个纹理基类入口归 R4 |
| Native Component 与 Director，普通发布编译参数 | 72 | 65 / 4 / 3 | 复核主表 |

主表两项激活失败用例的差异字段来自 TS 私有 `_activatingStack`。直接读取实际激活器后，嵌套、批次失败及 purge 的三个专项在两种路径均与 Web 一致。Material 重复销毁、Mask 内部 Graphics 的清理归 R4。仅组件配置另有 Texture2D、TextureCube、RenderTexture 三项主表差异，以及 TextureBase、SimpleTexture 两项继承入口差异。三项双方均无法公开构造的用例单列。首轮有六个进程以 `0xC0000008` 退出，整组复跑两份主表及三项预销毁专项后均正常退出。每套结果、原始失败和复测摘要见[玩家验收记录](acceptance/native-r2-20261202/incremental-object-lifecycle.json)。

| 节点 | 已验证的变更 |
| --- | --- |
| `14754fdb71`、`07100b1609` | 恢复仅为全玩家严格编译而改写的原始诊断、哈希与类型查询。按原配置构建玩家，保留生命周期所需的所有权变更。 |
| `4a897936e6`、`b531fbaead` | 在仅组件配置下，对齐已销毁 Node 的组件数组及可写生命周期标志，复测默认清理、用户覆盖、克隆和 Prefab 实例化。 |
| `7c2620a4ee`、`1dfb4460b6` | 对齐激活器清理、跳过基类清理后的组件查询，以及 C++ 添加组件时现有脚本监听器的顺序、重入和异常。 |

**增量语言检查。** 旧全量严格构建的 45 处诊断中，27 处映射到 `d0a2554f5` 的相同源码行，18 处落在基准后的绑定、2D 或 Root 实现。当前原生源码差分中有 76 个词法候选，包含移动或保留的原始表达式、测试和其他阶段代码。Object、Node、Component 所在的三个核心目录新增行中无命中。六个新增核心翻译单元在 MSVC 禁用 RTTI 与 C++ 异常的定向配置下编译通过。另查五个混合单元，唯一诊断为 `Node.cpp:457`，该查询与原始 `Node.cpp:167` 完全一致。整个玩家使用原编译选项。后续绑定、2D、Prefab、Root 和验证代码的新增候选随对应阶段逐项审查。[源码行映射与候选清单](acceptance/native-r2-20261202/language-delta.json)

在包含验收工具的工作树根目录，执行以下命令可审计当前提交。原始报告记录的产品提交为 `1dfb4460b6`，文档提交复跑时报告会记录新的 HEAD。玩家复跑使用 `native/tests/2d-poc/run-ccobject-lifecycle-baseline.cjs`，按验收记录每组的 `command`、夹具及对应 SDK 执行。SDK 指纹 `0xceeccdbd549194bb` 仅用于识别此次功能样本，发布登记仍开放。R3 接续验证生成绑定的脚本依赖与实际生命周期。

```powershell
node native/tests/2d-poc/audit-r0-cpp-constraints.cjs native/tests/2d-poc/build/r2-incremental-inventory.json
node native/tests/2d-poc/audit-r2-language-delta.cjs native/tests/2d-poc/build/r2-incremental-inventory.json native/tests/2d-poc/build/r2-language-recheck.json
```

以下节点按当时被测提交保留。

**R2 首个代码节点（2026-12-02）**　提交 `87931b3b80` 修正 CCObject 延迟销毁的嵌套调用。每次清理固定本轮长度，按索引读取当前队列；回调期间持有当前请求，嵌套清空队列后仍能安全返回。无 VM 合同验证重入、回调中新入队的对象、失败重试和队列引用释放。沿用 R1 的 SDK 与冻结 Web 夹具，Windows Release 玩家 72 个进程均正常退出。7 个基类用例全部一致；全表 59 同、10 异、3 个双方构造入口不可用。与 R1 收口逐字段相比，仅 `object-nested-flush` 转为一致。[Native 原始结果](acceptance/native-r2-20261202/ccobject-native.json) · [逐项对比](acceptance/native-r2-20261202/ccobject-comparison.json)

**R2 基类及组件所有权（2026-12-02）**

- `55f7e81b9f` 对齐纯 Native 的重复请求、立即销毁和基类字段清理。直接请求首次返回 true，重复和完成后返回 false。预清理失败保留字段；成功后清理一次，再提交 Destroyed。旧 JSB 先置 ToDestroy 的入口继续由脚本请求负责排队。
- `f2219b2883` 对齐两个对象均被嵌套清理时的外层索引错误。在同一夹具上，Web 和 Windows 玩家执行相同的回调，两个对象都已销毁，随后外层抛出相同类型和消息的 TypeError。使用既有销毁适配器与 se 调用。见[修复前玩家记录](acceptance/native-r2-20261202/nested-peer-before.json)、[Web 记录](acceptance/native-r2-20261202/nested-peer-web.json)及[最终玩家记录](acceptance/native-r2-20261202/ownership-nested-peer.json)。
- `c886b62c7a` 将 Node 组件主数组改为 `vector<IntrusivePtr<Component>>`。挂载取得一份数组引用，工厂返回的引用单独移交；销毁、克隆、输入与 JSB 枚举按各自回调需要保活。复制数组会延长组件物理寿命，移除立即解除挂载。
- `d8ee1db26e` 对齐激活队列、过渡回调、层级快照和卸载保活。进入失活回调前取得局部引用，返回后重新查找槽位。取消待执行项释放对应引用，排序与游标沿用原实现。无 VM 核心验证覆盖回调中断、清理失败、克隆、Prefab、RichText 输入和对象寿命；ON/OFF 组件模型各 100 轮。[核心结果](acceptance/native-r2-20261202/ownership-core.json)

Windows Release 在最终源码上复跑 72 个主用例、8 个公开类型和 1 个多项嵌套清理用例，81 个玩家进程均正常退出。主表维持 59 同、10 异、3 个双方构造入口不可用，差异字段与上一节点相同；公开类型 8 项全同。使用 R1 同一 SDK。见[主表逐项对比](acceptance/native-r2-20261202/ownership-comparison.json)及[公开类型对比](acceptance/native-r2-20261202/ownership-public-comparison.json)。

R2 继续推进帧调度注册与回调的所有权、显式类型元数据、组件预销毁和 Node 对象图差异。禁用 RTTI/Exception 的 64 个核心翻译单元仍有 26 项 RTTI、35 项 Exception 诊断和 1 个有其他编译错误的翻译单元。10 条 se/VM include 边仅作记录。真实非 V8、完整生命周期与发布验收仍开放。[语言约束实测](acceptance/native-r2-20261202/core-language-ownership.json)

**R2 帧调度与移除事件（2026-12-02，运行时提交 `a773cb7c74`）**

- `2aef9398b9` 将帧队列、延期注册和单次调用的强引用迁入 IntrusivePtr。连续脚本批次按当前顺序投影最多 256 个借用指针，通过已有回调结果传播失败。真实 VM 混合批次与无 VM 回调合同通过。`9c14be9343` 修正旧集成断言，显式嵌套 flush 会在内层提交新入队的组件，并将两者引用计数均还原到外部持有的一份。
- `9542d5441f` 由构造函数确定 ScriptComponent 类别，挂载、查询和克隆按该类别识别用户组件。Node 的父节点变更和兄弟排序使用作用域引用覆盖重入。ON/OFF 组件模型各 100 轮，节点寿命、克隆、Prefab、清理及真实 VM 的组件对象模型通过。
- `95e6606df7` 按实时子节点列表执行销毁，子节点在父销毁事件中解除父引用后仍遵循 Web 的回调顺序。该用例的差异字段从 16 减至 6，剩余字段涉及销毁后的激活状态和组件查询。
- `23fb2cf0e6`、`a773cb7c74` 在组件移除监听器抛错时停止字段清理；数组已删除该组件，脚本包装继续持有可观察的 Node，成功重试后清理。该用例的状态、事件、原始错误和重试顺序全部与 Web 一致。

对应 Windows Release 主表为 60 同、9 异、3 个双方入口不可用，72 个进程退出码均为零。公开类型 8 项全同。Native SDK 生成 2621840 字节，指纹 `0xd4a78c61485612f1`，指纹检查返回 1，按功能诊断记录。核心 64 个翻译单元仍报告 21 项 RTTI、32 项 Exception 诊断和既有 Curve 编译错误。R2 继续实施。[主表](acceptance/native-r2-20261202/scheduler-comparison.json) · [公开类型](acceptance/native-r2-20261202/scheduler-public-comparison.json) · [编译诊断](acceptance/native-r2-20261202/core-language-scheduler.json)

**R2 销毁后仍被脚本持有的 Node 和 Scene（2026-12-02）**

- `802f513608` 让薄壳的 `active`、`activeInHierarchy` 读取 Native 状态，后者通过 scene.i 生成绑定。`582a264fa6` 让默认字段清理结束后的组件列表与 Web 一致。销毁请求后仍能读到已挂载的组件；提交后公开属性 `components` 为 null，单个与批量查询都抛出 TypeError。[专项 Web](acceptance/native-r2-20261202/node-view-retained-web.json) · [专项 Native](acceptance/native-r2-20261202/node-view-retained-native.json)
- Windows Release 玩家与对应 Windows SDK 的 72 项主表为 **64 同、5 异、3 个双方入口不可用**，所有进程正常退出。此次转为一致的用例为 `node-destroy-order`、`node-destroy-mutates-children`、`scene-destroy` 和 `scene-replace`。另测的 8 个公开入口全部一致。[主表](acceptance/native-r2-20261202/node-view-comparison.json) · [玩家记录](acceptance/native-r2-20261202/node-view-native.json) · [公开类型](acceptance/native-r2-20261202/node-view-public-comparison.json)
- SDK 由 `build-prefab-create-engine.cjs` 生成，2621951 字节，指纹 `0x448983bd88c188f`；指纹检查返回 1，功能结果取自实际玩家。原始表和扩展夹具均以 `run-ccobject-lifecycle-baseline.cjs` 运行，原始报告内有完整参数及哈希。相同播放器搭配 R0 存档旧 SDK 运行 `node-destroy-order` 可正常退出，但父子节点销毁后的四个激活状态字段仍抛错。[旧 SDK 对照](acceptance/native-r2-20261202/node-view-legacy-sdk.json)
- 剩余 5 项分别是组件预销毁钩子的失败重试、两项 onEnable 失败后的激活栈诊断、Material 与 Mask。R2 的核心语言构建与所有权合同继续单独验收。

**R2 克隆回滚、场景类别与组件预销毁基准（2026-12-02）**

- `e0f2636caa` 以 IntrusivePtr 持有克隆源、目标和拓扑遍历中的节点。组件列表替换失败时按原顺序卸载新后缀并恢复旧后缀，临时适配器退出作用域时恢复。无 VM 测试覆盖 50 轮克隆、50 轮组件拓扑替换、回调返回失败及既有注入异常的回滚。MSVC 64 个核心翻译单元的 Exception 诊断由 32 减至 28。[编译诊断](acceptance/native-r2-20261202/core-language-clone.json)
- `716e79ea0e` 由构造过程确定 Scene 身份，Node 激活通过 UIRenderer 的原生类型查询更新渲染数据。未加载的当前 Scene、另一个 Scene 和普通父节点分别验证常驻注册成功、3802、3801。SWIG 生成文件未导出这两个内部查询。Component ON/OFF 各运行 `cc2d_director_state`、`cc2d_component_model`、`cc2d_callback_contract`、`cc2d_node_clone_core`、`cc2d_prefab_core` 和 `cc2d_native_poc --component-object-model`，退出码均为 0。Windows Release 72 项主表仍为 64 同、5 异、3 项双方入口不可用；RTTI 诊断由 21 减至 18，Exception 诊断 28，仍有原有 Curve 编译错误。[主表](acceptance/native-r2-20261202/scene-kind-comparison.json) · [编译诊断](acceptance/native-r2-20261202/core-language-scene.json)
- 用 `ccobject-script-pre-destroy-fixture.js` 补测三种用户覆盖。Web 在 super 前抛错时保留定时器、挂载与 owner；在 super 后抛错时已经取消定时器并移除挂载，仍可访问 owner，重试不会重复发送移除事件；省略 super 时默认字段清理清空 owner，Node 数组和定时器仍保留。该节点 Native 三项均有差异。[冻结 Web](acceptance/native-r2-20261202/pre-super-web.json) · [改动前玩家](acceptance/native-r2-20261202/pre-super-before-native.json)

**R2 用户预销毁、激活失败与真实构建（2026-12-02）**

- `d3379d73ca` 经 SWIG 绑定现有脚本方法 `Component.prototype._onPreDestroy`。ScriptComponent 将控制交给用户覆盖；用户调用 super 时 C++ 才取消定时器、调用 onDestroy、解除挂载并通知监听器。用户方法成功返回后再处理字段。旧 SDK 的单参数安装路径仍可运行。[旧 SDK 普通销毁](acceptance/native-r2-20261202/pre-destroy-legacy-sdk.json)
- `c6dd786ccd` 覆盖省略 super 的所有权。组件逻辑销毁后 Node 仍持有其槽位；Node 自身销毁提交后，外部持有的组件引用计数由 2 降至 1。无 VM 清理合同直接检查两步引用变化。三种用户覆盖逐字段符合 Web，72 个 Release 玩家进程全部正常退出，主表提升到 **65 同、4 异、3 个双方入口不可用**；8 个补充公开类型全部一致。[三种覆盖](acceptance/native-r2-20261202/pre-super-native.json) · [主表](acceptance/native-r2-20261202/pre-destroy-comparison.json) · [公开类型](acceptance/native-r2-20261202/pre-destroy-public-comparison.json)
- `922e30761c` 将未完成的激活任务及队列留在 Native。无 VM 合同实测批量 onEnable 失败后栈深为 1，停用再激活后仍为 1，reset 后为 0，保留的组件引用也已释放；回调内 reset 后当前批次的另一个组件仍执行。完整玩家重复上项 83 个用例。剩余 4 项中，两项仅是夹具读取的私有 TS 激活栈深度，另两项为 R4 的 Material 和 Mask；私有 TS 数组未反映 C++ 栈，不将这两项填成一致。[原始主表](acceptance/native-r2-20261202/activation-stack-native.json) · [比较](acceptance/native-r2-20261202/activation-stack-comparison.json)
- 本组行为实测使用 MSVC Release、Windows V8、Component/Director ON，已有玩家缓存的 Release 编译参数含 `RECORD_JSB_INVOKING`。SDK 为 2622569 字节，指纹 `0x8c9001b2e79224f7`，现有指纹检查返回 1。另建 Ninja Release 工作目录，直接以 `/GR- /EHs-c- /D_HAS_EXCEPTIONS=0 /we4530 /we4541` 构建完整 `native-2d-m6-gpu`。编译在 base/Scheduler.cpp、core/event/EventTarget.h 和 platform/BasePlatform.h 报错，尚未链接。BasePlatform.h 与原始提交一致。完整玩家语言门禁仍开放。[实际目标、编译选项和首批诊断](acceptance/native-r2-20261202/strict-player-build.json)

**R2 事件清理与构建复核（2026-12-02，运行时 `5b3753f31b`）**

- EventTarget 的派发退出时统一提交监听列表修改。RuntimeEventTarget 在派发期间持有当前 listener 的 IntrusivePtr，失败时保留既有中断顺序。事件、节点输入、清理合同、回调合同及真实 VM 组件模型通过。64 个核心翻译单元的 MSVC 诊断为 18 处 RTTI、26 处 Exception 和原有 Curve 编译错误。[核心诊断](acceptance/native-r2-20261202/core-language-event.json)
- 在真实严格玩家构建图中单独编译 Object、NodeActivator、ComponentScheduler、NodeCloneTopology、RuntimeEventTarget，5 个目标文件均生成。对同一目标执行 `cmake --build ... --target native-2d-m6-gpu -- -k 0`，72 个翻译单元失败，372 条错误按文件、行号、错误代码去重后为 131 处。对象系统仍有 Component/Node 克隆、泛型组件查询和克隆结果类型校验等 RTTI；原始 Platform 的两个 getInterface 模板也会实例化 RTTI。完整玩家未链接。[实际编译目标、失败位置和对象文件哈希](acceptance/native-r2-20261202/strict-player-all-diagnostics.json)
- 普通 Windows Release 玩家再次运行全部 83 个用例，退出码均为 0。主表 65 同、4 异、3 个双方入口不可用，公开类型 8/8、用户覆盖预销毁 3/3 一致。当前仍按原计划保留完整语言门禁；上述局部成功和私有 TS 激活栈的观测差异分别记录。[主表](acceptance/native-r2-20261202/event-comparison.json) · [公开类型](acceptance/native-r2-20261202/event-public-comparison.json) · [预销毁](acceptance/native-r2-20261202/event-pre-super-native.json)

**R2 激活优先级分组的引用寿命（2026-12-02）**

`8d4534ac53` 对齐 Web 的 OneOffInvoker。onLoad 和 onEnable 分别按负、零、正执行顺序分组；一组返回就释放该组的引用。正顺序组中途失败时，该组已访问及待访问的组件仍被激活任务持有。后续失活会取消待执行项，reset 释放最后的任务引用。ON/OFF 回调合同对两种 hook 分别验证调用顺序和各步引用计数。严格玩家构建图中的 NodeActivator 重新编译成功。普通 Windows Release 重跑 83 个进程，全部正常退出；主表逐字段差异与上一节点相同（65 同、4 异、3 个双方入口不可用），补充公开入口 8/8、用户预销毁 3/3 一致。[构建、运行命令及哈希](acceptance/native-r2-20261202/activation-order-groups.json)

**R2 组件继承查询（2026-12-02）**

- `816e5f6f29` 将 `Node::getComponent<T>()` 改为按挂载顺序遍历，沿每个组件声明的 C++ 父类查找。Component、ScriptComponent 和 15 个内置组件有独立类型描述。回归覆盖 Toggle → Button、Sprite → UIRenderer、const 查询、原生扩展的多级继承、移除首个匹配项及返回相同 UI 编号的无关类型。ON/OFF 组件模型各 100 轮，克隆和 Prefab 基础用例各 50 轮，真实 VM 组件模型通过。
- C++ 扩展以自身类型作为 `getComponent<T>()` 的查询目标时，在类的 protected 段写 `CC_DECLARE_COMPONENT_CLASS(MyComponent)`，在一个实现文件写 `CC_DEFINE_COMPONENT_CLASS(MyComponent, Base)`。父类参数对应实际的已登记父类。仅通过父类查询的派生实例可以沿用父类描述；按尚未声明的扩展类型查询会在编译时报错。用户脚本沿用现有 ScriptComponent 身份。SWIG 不导出类型描述。
- 严格 Windows 玩家构建中，Canvas、UIRenderer、Mask 三个先前失败的目标文件编译成功。失败翻译单元从 72 降至 69，编译诊断从 372 降至 360。64 个核心翻译单元仍有 17 处 RTTI、26 处异常诊断及既有 Curve 编译错误。普通玩家 83 个进程正常退出，主表与上一节点逐字段相同，8 个公开入口和 3 种预销毁覆盖全部一致。克隆仍有独立的精确类型检查；未知派生类即使能按基类查询，也不能据此按基类复制。[运行与编译记录](acceptance/native-r2-20261202/component-class-query.json)

- `48d382f0f8` 将 RenderRoot2D 注销和既有绑定中已取得 Component 的类型转换接入同一 C++ 查询。空接收者及类型不符均返回空指针。SWIG 生成物继续隐藏这些类型描述与查询接口。ON/OFF 各跑实际 VM 组件模型；同一 SDK 上另行启动的 83 个 Windows 玩家进程均正常退出，主表逐字段差异保持一致。RenderRoot2D 也通过严格编译。完整严格玩家还余 68 个失败翻译单元、336 条编译诊断、107 个独立位置，尚未链接。[最终玩家记录、严格诊断及四个目标文件哈希](acceptance/native-r2-20261202/component-class-callers.json)

**R2 精确克隆身份与失败重试（2026-12-02）**

- `bd4502ce2b` 移除 Node、Component 与 NodeCloneContext 克隆路径中的 C++ RTTI。普通 Node 可通过基类指针克隆；注册的派生 Node 只接受同一精确类型的工厂结果。普通 Node 数据仍可重定向至派生根，带有派生类型的数据要求重定向根精确匹配。未知子类、错误工厂返回与错误重定向均在复制状态前被拒绝。Component 的继承查询和精确克隆校验独立。
- 原生扩展的构造合同适用于直接构造和工厂构造。可克隆的 Node 子类为本类定义单一的静态 CloneClass 描述，并由构造函数初始化虚基类 `ExactObjectClass(CLASS)`；每个实际参与克隆的具体 Node 类都执行这一步。Component 子类使用上节的类型声明，final 类的声明即可证明精确类型，可克隆的非 final 类还需初始化同一虚基类。最派生构造函数负责虚基类初始化，未声明的下一级无法自动沿用父类的克隆身份。仅挂载或按父类查找的扩展可以继续沿用原有构造方式。
- MSVC x64 实测相对 `48d382f0f8`，Node 从 464 增至 472 字节，Scene 从 488 增至 496，Component 从 136 增至 152，ScriptComponent 从 176 增至 192。Node 的共享区起点在对象内后移 8 字节，脚本视图仍从 `_eventMask` 开始，36 字节共享区的字段相对偏移一致。原有共享 actor 与缓冲区实现保留。链接已有 Native 二进制扩展的使用者需用匹配的头文件重新编译。
- ON/OFF 各运行 50 轮克隆与 Prefab 核心测试，覆盖错误工厂、未知子类、正确与错误的根重定向、引用平衡。当前普通 Windows Release 玩家 83 个用例全部正常退出，主表仍为 65 同、4 异、3 个双方入口不可用。前后两个玩家的克隆桥专项各 36 条观测，重启前后及两版本的输出均一致。完整严格玩家降至 65 个失败翻译单元、327 条诊断、102 个独立位置；Node、Component 和 NodeCloneContext 的实际目标文件均已生成。核心 64 个翻译单元剩 12 处 RTTI、26 处 Exception 及既有 Curve 编译错误。[构建、布局及玩家实测](acceptance/native-r2-20261202/exact-clone.json)
- 历史薄壳异常专项要求字段清理报错后立即置 Destroyed。前后两个玩家在该旧断言均失败。专项增加显式 `ON --retry-cleanup` 口径，原历史口径保留。两个玩家均观测到首次失败时 flags=128、对象有效，修复后重试得到 flags=129、对象失效；上报器自身抛出的错误按原值传播。完整重试专项各 58 条观测，经过 VM 重启，前后样本相同。该 `destruct` getter 属于 JSB 入口，Web 的字段清理行为另按冻结主表对照。

**R2 对象类型查询与 Prefab 缓存所有权（2026-12-02）**

- `24f904a54b` 将组件祖先查询扩展至 CCObject，覆盖 Node、Scene、Component、Asset 和 Prefab。缓存字段、克隆桥、GC 包装保活和 Widget 父节点事件均从已有对象引用查询实际类型。未知扩展仍可按已登记的父类查找。SWIG 忽略类型描述和查询模板。此次变更涉及 CCObject 虚方法表，Native 二进制扩展需配套重编。
- Prefab 的执行中缓存引用、快照上下文与元数据随作用域释放。ON/OFF 各完成 100 轮组件模型、50 轮克隆、50 轮 Prefab 及 1152 组 Widget 数值用例，覆盖回调失败、重入、栈对象和销毁。Windows Release 玩家主表为 65 同、4 异、3 个双方入口不可用，公开类型 8/8 和用户预销毁 3/3 一致。克隆桥每次 18 条、薄壳错误重试每次 29 条观测，各在 VM 重启前后得到相同结果。
- 严格玩家已生成 Prefab.cpp 目标文件。完整目标仍有 64 个失败翻译单元、306 条诊断、81 个独立位置。核心 64 个翻译单元剩 9 处 RTTI、19 处 Exception，以及原有 Curve 独立编译错误。原始 Platform 的接口查询仍在完整目标中实例化。[构建与行为实测](acceptance/native-r2-20261202/object-family.json)

**R2 Root 池引用与普通 Node 查询（2026-12-02）**

- `1b68d0ad0a` 将 Root 对象池槽位及收缩回调中的保活引用改为 IntrusivePtr。旧槽位在成员关系更新通知返回后释放。构造中断、收缩失败重试、回调内销毁 Root 和引用计数均通过 ON/OFF 核心测试。真实玩家的池状态专项两次各完成 13 项。普通玩家生命周期主表初跑时 TTFFont 进程超时，无输出；用相同 SHA-256 的玩家、SDK 和夹具单独重试通过。计入这次重试后为 65 同、4 异、3 个双方入口不可用，公开类型 8/8、用户预销毁 3/3 一致。[池状态、GC 与逐项重试证据](acceptance/native-r2-20261202/pool-ownership.json)
- GC 专项在上述提交前后的同一 SDK 上都观测到 Root 包装已回收，但维护数组还保留退役池视图。新增第三个用户池后，三个用户池的索引为 `[0,2,3]`，预期为 `[0,1,2]`。此项仍失败，属于 Root 帧维护与脚本视图的清理路径，需在原计划 R6 的维护环节复验。
- `4a707cc3cb` 让 `Node::isNode` 对 CCObject 系对象使用 Native 类型信息，支持 const 指针，排除 Scene、其他对象族和空值。来自非 CCObject 静态类型的外部 C++ 多态接口沿用原有跨类型查询，仍依赖 RTTI。类型查询通过 Native 可见的对象族判断；克隆仍按单独的精确构造身份判断。
- 当前源码的普通 Windows Release 玩家 83 个进程全部正常退出。主表仍为 65 同、4 异、3 个双方入口不可用，8 个公开类型和 3 个用户预销毁用例均一致。按严格玩家 Node.cpp 的实际编译参数单独编译含模板调用的测试，MSVC 生成目标文件。完整严格玩家有 64 个失败翻译单元，290 条诊断归并为 77 个位置；最近一次 64 个核心翻译单元检查仍有 9 处 RTTI、15 处 Exception 和原有 Curve 独立编译错误。[源码、玩家和严格目标文件证据](acceptance/native-r2-20261202/node-predicate.json)
- 禁用 RTTI/Exception 的完整玩家仍未链接。以 `d0a2554f5` 为基准，Platform 目录无改动。UniversalPlatform.cpp 自身在第 34 行实例化 `BasePlatform::getInterface<ISystem>() const`，其中的 `dynamic_cast` 触发 C4541。即使其余调用点全部迁移，该原始平台目标文件仍会在相同参数下失败。原计划的范围约束和完整玩家门禁均继续有效。

**R2 输入回调的对象寿命（2026-12-02）**

- `761abaa4c9` 让输入注册表直接持有 Native 节点处理器的 IntrusivePtr，移除、路由切换和正在执行的回调各自取得所需引用。节点路由身份由处理器构造时确定；独立处理器与适配的节点处理器继续使用原有注册顺序。触摸和鼠标按实际 UITransform 类型命中，坐标读取期间的卸载与销毁由局部强引用覆盖。
- Component ON/OFF 各运行节点指针、输入注册表、Button、RichText、指针输入和组件对象模型 6 项。补齐坐标读取器的触发断言，实测回调内卸载 UITransform 后命中失败，数字类型 ID 相同的其他组件也不会参与命中。真实玩家在 VM 重启前后各验证 14 组注册表行为和 19 项 Button 输入操作。生命周期 83 个进程全部正常退出，主表 65 同、4 异、3 个双方入口不可用。
- 完整严格玩家中的 PointerEventDispatcher.cpp 已生成目标文件；仍有 63 个失败翻译单元、283 条诊断、70 个独立位置。核心检查剩 8 处 RTTI、9 处 Exception 及原有 Curve 单独编译错误。其中 NodePointerProcessor 有两处涉及交付失败时的触摸结束和认领清理。[输入与生命周期验收](acceptance/native-r2-20261202/input-ownership.json)

**R2 Root 池注册、索引和重入销毁（2026-12-02）**

- `46dbc954be` 让按注册顺序排列的数组持有池的 IntrusivePtr，类型和脚本键索引借用该引用。发布失败按池实例撤销索引。注册回调、池工厂、初始化和回收期间各有明确的局部所有者，回调移除原池后创建操作返回空指针。重新注册已有视图时，回调可以销毁 Root；已移除的后续项不会收到注册通知。视图暂时不可用时继续保留原有重试语义。
- ON/OFF 均覆盖原生模型、灯光和脚本池注册时销毁 Root，模型初始化中销毁 Root，以及回收新模型时由视图回调销毁 Root。真实玩家的两次池状态样本各 13 项，与此前样本一致。83 个生命周期进程均正常退出，主表维持 65 同、4 异、3 个双方入口不可用。Root 池 GC 仍得到三个用户池索引 `[0,2,3]`，继续跟踪 R6 的维护视图退役。[构建、生命周期与 GC 实测](acceptance/native-r2-20261202/root-registration.json)
- 当前严格玩家有 60 个失败翻译单元，271 条诊断归并为 61 个位置。核心 64 个翻译单元剩 8 处 RTTI 和 2 处 Exception，另有 Curve 单独编译错误。RTTI 位于 Root 动态类型查询和原始 Platform 模板，两个 Exception 位置均在 NodePointerProcessor 的触摸失败清理路径。R2 仍待验收。
- `9ca09061c8` 在原生模型和灯光分配、初始化回调返回后，按原类型键核对池实例，避免每次分配遍历全部脚本池。ON/OFF 回归覆盖初始化中销毁原池并以相同类型键重建，新池可查询，外层创建返回空。最终玩家的 83 个生命周期用例、两组池状态样本和完整严格构建均已复测，结果见同一记录的 `typedIndexFollowup`。

**R2 管线类型查询与对象系统复验（2026-12-02，代码 `f857c14e1f`）**

- Root 依据 Native 工厂的具体返回类型识别自定义管线，旧管线通过 Asset 继承元数据识别 Deferred 子类。RenderWindow 销毁离屏附件时沿用该类型信息。玩家实测 `root.pipeline`、`root.customPipeline` 和渲染工厂返回同一包装，脚本无法访问具体类型查询。XR 沿用首次进入时缓存的分类，本轮未实测 XR 设备。
- 旧管线激活返回 false 时，已安装的运行时桥仍可调用。桥持有一个 IntrusivePtr，替换时解除旧 Asset 的反向指针。隐藏窗口测试覆盖普通管线及 Deferred 派生类的失败、替换后外部引用计数回落、调用方释放最后一个外部引用、Root 销毁和重复销毁。
- Windows Release 的 Component API ON、OFF 两个 C++ 配置各通过 10 个可执行测试，包括对象、激活与帧回调、失败清理、Node/Component 所有权、克隆、Prefab、事件、池及管线。两者的 Director 开关均为 OFF。另在 Component/Director ON 的真实玩家执行原 83 项生命周期用例和 1 项管线身份用例，84 个进程均正常退出。主表仍为 65 同、4 异、3 个双方入口不可用，公开类型 8/8、用户预销毁覆盖 3/3 一致。
- 严格玩家构建图中，RefCounted、CCObject、Component/ScriptComponent、激活器、调度器、Node、克隆、Scene、Asset、Prefab、事件与 Director 共 15 个实际目标文件通过增量构建，逐文件复核了编译选项和产物哈希。64 个核心翻译单元的语言检查剩 5 处 RTTI（Root 池 4、原始 Platform 1）和 2 处触摸异常清理，另有未纳入玩家构建图的 Curve 单独编译错误。完整严格玩家仍有 60 个失败翻译单元，267 条诊断归并为 57 处。R2 退出门禁继续开放。[构建、合同、玩家与逐项对比证据](acceptance/native-r2-20261202/root-pipeline.json)

### R2 触摸派发失败与对象清理（2026-12-03）

- `46caa5de39` 将 Node 触摸监听与触点恢复的失败通过 `bool` 传回，移除了该路径的两处 C++ 异常清理。监听器和恢复 `_hitTestWorldPoint` 的 setter 先后抛出 JS 异常时，真实输入宿主向调用方传递后一个异常对象，清空触点认领，随后可以重新派发。修正了测试中绕开输入宿主的错误调用；修正后的夹具在变更前后、VM 重启前后均得到相同观测。C++ 回调通过返回 `false` 报告失败。
- Windows Release 下 3 个 Native 合同在 ON/OFF 各通过一次，83 个生命周期玩家进程均正常退出。原主表 65 同、4 异、3 个双方入口不可用；公开类型 8/8、预销毁 3/3 一致。64 个核心翻译单元的扫描检出 5 处 RTTI、0 处 C++ Exception；Curve 仍有独立编译错误。完整严格玩家已编译 `NodePointerProcessor.cpp`，仍有 59 个翻译单元失败，265 条诊断归并为 55 处。R2 完整构建门禁待通过。[合同、构建与玩家实测](acceptance/native-r2-20261202/touch-dispatch-result.json)

### R2 激活失败后的实际运行时状态（2026-12-03）

- `3b17d830aa` 在 PoC 玩家内读取 `cc::NodeActivator` 的实际任务深度，Web 端直接读取其活动激活器。两端各在独立 Release 实例运行直接挂载、批量激活和嵌套激活。三个用例中，回调顺序、脚本抛出对象的身份检查、组件启用状态和各次栈深观测全部一致。直接挂载失败后深度为 0，批量失败后为 1，嵌套失败后为 2。停用再激活后分别恢复到 0、1、2，调用 `purgeDirector()` 后均为 0。[逐回调记录与复现命令](acceptance/native-r2-20261202/activation-depth.json)
- 原主表中的 `activation-enable-batch-error` 和 `activation-enable-error-recovery` 都在失败与恢复后读取 JS 私有数组。该字段在 Native 玩家中不记录 C++ 激活任务，原始比较仍保留两项差异。本次补测直接核实了两端实际持有的激活任务深度。产品导出接口与原主表夹具均沿用原版本。

### R2 组件挂载回滚（2026-12-03）

- `6056ffb340` 将绑定的待提交挂载交给作用域保护。Node 成功挂载后，包装持有关系登记失败会沿用 `removeComponent` 清理；登记完成后保留挂载。该路径已消除 C++ `catch`。变更前后的 Windows Release 玩家各在 VM 重启前后执行 11 项所有权、39 项公开 API 和 38 项组件恢复观测，结果相同，包括脚本回调失败、多节点回滚和嵌套提交。测试覆盖可达的恢复失败，未注入内存分配失败。
- 当前提交复测 86 个生命周期玩家进程，全部正常退出。原主表 65 同、4 异、3 个双方入口不可用，公开类型 8/8、用户预销毁 3/3、实际激活栈 3/3 一致。完整严格玩家仍有 59 个失败翻译单元，264 条诊断归并为 54 处；挂载处的 C4530 已消失，绑定翻译单元仍受公共类型查询的 RTTI 诊断阻塞。原始 Platform 的接口查询也仍阻止完整链接。[挂载、回滚与严格玩家证据](acceptance/native-r2-20261202/component-mount.json)

### R2 克隆事务的失败返回与缓存持有（2026-12-03）

- `b0df783274` 将 Node 克隆状态恢复、Prefab 缓存执行和安装时的临时引用改为作用域清理。缓存执行结束时先释放临时引用，再检查脚本错误。四处 C++ 异常诊断已从完整严格玩家中消失，`NativePrefabPlan.cpp` 已生成目标文件。整个玩家仍有 58 个翻译单元失败，260 条诊断归并为 50 处，尚未链接。
- `14d6a05022` 用用户数据复制回调返回 `false` 注入核心失败，验证 `COPY_FAILED`、源组件的 Node 归属与引用计数。Node 克隆测试翻译单元在组件 API ON/OFF 各以严格参数编译通过，两种普通 Release 可执行文件各运行 50 轮。三组真实玩家专项（节点克隆、对象图、Prefab 缓存所有权）在代码变更前后与 VM 重启前后逐项相同。86 个原生命周期与激活玩家均正常退出；原主表仍为 65 同、4 异、3 项双方入口不可用。
- 新增真实脚本双重失败观测。仅恢复 `game._isCloning` 的 setter 抛错时，两端都交付该异常；用户 Asset 的 `_instantiate` 先抛错时，两端都交付克隆主体抛出的原始 Symbol。此时 Native 按既有事务合同尝试恢复，Web 直接退出，故用户设置的 setter 在 Native 多收到一次写入。该顺序在变更前后的 Native 相同。将这一可观察差异保留在资源实例化的 R4/R5 核对项。将夹具的标志还原到原输入后，两端都能重试成功。[逐步轨迹、源码、构建参数与玩家验收](acceptance/native-r2-20261202/clone-transaction.json)

### R2 核心合同的严格编译（2026-12-03）

- `39d6034532` 将 Prefab 核心夹具中的 C++ 异常注入改为适配器返回失败，节点分类使用既有对象类型元数据。用例校验首个失败操作之前的回调顺序、首个或后续组件挂载失败后的回滚、缓存引用平衡、旧缓存保留、重定向根的存活，以及失败后丢弃新建的图。真正的脚本异常原值由上一节点的玩家用例验证。
- 使用独立 Ninja Release 配置，组件 API ON/OFF、Director OFF。对象基线、回调合同、清理合同、组件模型、Node 寿命与克隆、Prefab、运行时事件、Director、指针派发和节点指针处理共 11 个测试翻译单元，在两个配置的真实 CMake 构建图中均以 `/GR- /EHs-c- /D_HAS_EXCEPTIONS=0 /we4530 /we4541` 生成目标文件。另在普通 Release 下链接并运行同一组合同，22 次进程退出码均为 0；两端对象基线输出逐项匹配已有记录。[配置、逐文件证据与运行结果](acceptance/native-r2-20261202/strict-core-contracts.json)
- 完整严格玩家最近一次构建仍有 50 个不同诊断位置：2D 模块 18、渲染管线 20、Root 4、base/Scheduler 3、manual 绑定 3、原始 Platform 接口查询 2。本节点仅改测试，产品源码树与该次构建相同。完整链接和 R2 最终验收仍待通过。[完整构建明细](acceptance/native-r2-20261202/clone-transaction.json)

### R2 从 C++ 直接添加组件时的失败返回（2026-12-03）

- `299a824494` 修复了活跃 Node 的直接添加入口。组件挂载后，若 `__preload`、`onLoad` 或 `onEnable` 失败，调用方收到空指针，Node 继续持有原组件。合同覆盖三个失败点的引用数、标志、激活栈和重新激活时的回调顺序。修复前同一合同在返回值断言上失败。
- Windows Release 下五个 C++ 合同在 ON/OFF 各通过一次。86 个玩家用例全部正常退出。冻结主表为 65 同、4 异、3 个双方入口不可用，公开类型 8/8、预销毁 3/3、实际激活栈 3/3 一致。完整严格构建重新编译了 Node，仍有 58 个翻译单元失败，260 条编译诊断涉及 50 处源码位置。[本节点验收记录](acceptance/native-r2-20261202/direct-mount-activation.json)

### R2 挂载通知与 Canvas 依赖顺序（2026-12-03）

- `4cee85ecf8` 使 C++ 直接添加的组件在可由 Node 查询后、激活前发出 `component-added`。监听器失败会中止激活，监听器移除组件时返回空指针。重入添加先完成内层组件的激活。Canvas 薄壳保留原声明继承的依赖元数据，C++ 直接添加 Canvas 或 RenderRoot2D 也先处理 UITransform。Canvas 内部组合的根保持静默。
- 修改前，两个 Canvas 用例偏离 Web。修改后，Windows Release 与冻结 Web 的六组公开调用轨迹逐项相等。UITransform 监听器抛出同一异常值后，UITransform 留在节点上，Canvas 尚未挂入。第七项从原生 C++ 添加 UITransform，脚本监听器取得的类型、所属节点及包装身份都与 Web 对照一致。
- 十次 ON/OFF 核心合同及更新后的两个严格合同目标文件通过。新 SDK 的 86 项生命周期回归与上个节点逐项一致。SDK 已生成并用于功能验证，发布指纹未登记。完整严格玩家仍有 58 个翻译单元失败，涉及 50 处源码位置。[前后轨迹、SDK 与构建记录](acceptance/native-r2-20261202/component-added.json)

### R2 渲染组件引用的 CCObject 类型与剩余门禁（2026-12-03）

- `96df7e25f1` 在既有 CCObject 类型链中登记 FontAsset、BitmapFontAsset、TTFFont、TextureBase 和 RenderTexture。Sprite 用该链识别渲染贴图，Label 用它选择位图字体、TTF 字族和着色方式。LabelAtlas 可按 BitmapFontAsset 查询，普通 Texture2D 可按 TextureBase 查询。类型描述仅供 C++ 使用。
- Windows Release 下组件模型、回调、清理、Prefab、Node 克隆、Label 和 RichText 合同在 ON/OFF 各通过一次。两种严格配置也编译了更新后的组件模型合同。完整严格玩家的 Sprite 翻译单元编译成功。上个节点的五处 RTTI 诊断均已消失，Label 仍受字号解析的 C++ 异常诊断阻挡。
- 该提交的 93 个 Windows Release 玩家进程均正常退出。冻结主表仍为 65 同、4 异、3 个双方入口不可用。公开类型 8 项、脚本预销毁 3 项、实际激活栈 3 项、组件添加事件 7 项与各自的 Web 对照逐项一致。本次复用上节点通过功能验证的 SDK。
- **历史全量严格构建。** 完整严格玩家剩余 57 个失败翻译单元，255 条诊断来自 45 处源码位置，其中 2D 有 13 处、自定义渲染管线 20 处、Root 池 4 处、基础 Scheduler 3 处、manual 绑定 3 处、原始 Platform 2 处。对照 R0 审计，绑定、2D 和帧服务分别涉及 R3、R4、R6 的工作。原始 `UniversalPlatform::getOSType()` 自身实例化了依赖 RTTI 的 `getInterface<ISystem>()`；单改调用它的引擎业务代码仍无法生成完整玩家。按现行增量口径，仅将经基准核实的新增违规归入对应阶段。原始 Platform 查询沿用基准实现。[源码位置、目标文件及验收证据](acceptance/native-r2-20261202/renderer-asset-types.json)

### R2 引用计数与生命周期日志的诊断配置（2026-12-03）

- `7cb5202fe3` 修复了 Release 默认关闭的 RefCounted 泄漏检测。开启检测后，旧实现严格编译在两处 `typeid(*ref)` 上报告 C4541。新实现输出已登记的 C++ 类型名、地址和引用数。普通 Windows 引擎实测中，同一 ScriptComponent 在 Node 挂载时有两份引用，移除后剩调用方的一份，最后释放后从报告消失。两次报告中 Node 地址相同，离开作用域后也从报告消失。其余四个既存的 RefCounted 一直存活。
- `2c497d35f5` 将 `logID`、`warnID`、`errorID` 和 `assertID` 接到类型化格式化入口。旧 `printLog` 可接收已装箱的参数，直接传入 any 的调用也已验证。支持的占位符、数值格式、追加参数及遇到不支持类型时的中止位置均有运行断言。错误消息给出原格式和参数序号。类型检查不需要 C++ RTTI。
- MSVC 使用 `/GR- /EHs-c- /D_HAS_EXCEPTIONS=0 /we4530 /we4541` 链接并执行四个诊断专项，覆盖 Boost.Any、std::any 和真实 CMake Debug 配置。Debug 下还编译了 Object、Node、Component 的引擎目标文件。普通 Release 下分别验证开启与关闭诊断的引擎合同。93 个玩家进程正常退出，主表及专项结果与上一节点逐项相同。完整严格玩家仍有 57 个失败翻译单元，45 处源码诊断与上一节点一致。[类型名、引用寿命、构建与双端回归记录](acceptance/native-r2-20261202/object-diagnostics.json)

### R2 转换诊断与基础哈希复核（2026-12-03）

- `01748ca8bd` 将通用 JSB 转换失败日志中的静态类型信息改为取自编译器函数签名。严格配置实际编译了转换模板。普通 Windows Release 玩家使用同配置引擎和真实脚本 VM 验证了两种失败路径：缺失转换返回 `false`，数组内三个元素的转换失败按索引 0、1、2 报告，外层数组沿用原有的返回值和长度。
- 基础哈希头在关闭 RTTI 时只引入所需的浮点哈希依赖。MSVC 的头文件跟踪确认严格配置不再传递引入 `typeindex`，普通配置仍支持 `ccstd::hash<std::type_index>`。同一组输入在两种配置下得到相同结果 `106904767`。
- 该提交构建的普通 Release 玩家完成 93 个进程用例。72 项主表中 65 项相同、4 项有差异、3 项双方均不可观测，另 21 项专项与冻结的 Web 样本一致。完整严格玩家仍在 57 个翻译单元编译失败，255 条诊断对应的 45 处源码位置与上一节点逐项相同。R2 保持待验收。[探针源码、编译参数、玩家样本与严格构建记录](acceptance/native-r2-20261202/diagnostic-type-dependencies.json)

## 原始版本与对比口径（2026-12-02 统一）

所有计划统一以提交 `d0a2554f5`（完整 SHA：`d0a2554f5c7bf049d234e2905e4048cd3154c01e`，Windows M0–M6 签收节点）为唯一原始版本。R0–R8、生命周期、整帧、2D、Prefab、输入及 Widget 的后续实施与约束审计均适用；此前使用其他提交作为“原始引擎/原始 se”的比较口径由此替代。

- **约束与越界比较：** 直接比较 `git diff d0a2554f5 <被审计提交> -- <范围>`。原始提交已包含的接口与平台实现作为既有能力保留，不列为本次迁移新增越界；原始提交之后的差异仍须按当前架构与改动范围审查。不得把较晚检查点当作原始版本来掩盖增量。
- **se 边界。** 以 `d0a2554f5` 的接口为原始基线，继续沿用其中仍使用的能力，例如 `ValueArray` 调用。原版的 `invalidateBorrowedObject()` 已按 R7 退场清单删除。借用参数的 `call` 重载是基线之后的历史变更。
- **Web 生命周期：** 以该提交 Web 运行时 TS 实现为原始行为依据；当前相同源码的实测可复用，存在变化的入口须重新核对原始实现，不自动把当前行为替换为新基准。已核对本轮生命周期涉及的 93 个 Web 源文件与原始提交一致。
- **证据溯源：** 原始版本、被审计源码、实际被测源码、SDK/播放器和发布验收提交分别记录。历史日志、哈希、候选与签收提交保留真实值；它们不再表示唯一原始版本，也不重标为 d0a2554f5 的运行证据。

[本轮对比证据](acceptance/native-r1-20261202/original-baseline-d0a2554f5.json)记录原始提交与被审计 HEAD：Platform 增量为 0，jswrapper 后端增量为 6 个 V8 文件；逐项处置见 [R1 越界清单](native-r1-script-contract.md#越界改动清单)。旧口径列出的字体/Canvas/重命名、MappingUtils、非 V8 Object 声明和借用对象失效 API 已在原始版本内，不再计作本次新增越界。该基准统一节点未回退运行时代码，不重写历史验收；本次隔离撤回按下述融合修订执行。

**se 与 Native 对象融合修订（2026-12-02）。** 撤回 b0fb946ac3 的整个核心隔离节点，保留 614987ee62 的生命周期调用结果合同。se 层与 Native C++ 对象层保持原始代码的融合：不修改原始代码的共享缓冲区实现，不迁出 Node、RenderDrawInfo、RenderEntity 的共享内存 actor，不拆分 ArrayBuffer/TypedArray，不将 CCObject 的既有 se::Object 身份改为不透明指针。Director/NativeFrameTasks、Root、EffectAsset 等本节点改动一并恢复。原始版本仍为 d0a2554f5；本次恢复精确撤回 b0fb946ac3，不连带回退此前实现。取消“核心不依赖 se”和不含 VM SDK/不链接 VM 库的强制门禁；原有 se/绑定包含边仅作诊断。继续遵守不改 Web/Platform/脚本后端、不新增 se API、禁止新增 C++ RTTI/Exception、IntrusivePtr 所有权、SWIG 公开绑定及整个 CCObject 生命周期对齐 Web 的约束。Native 执行与零引擎 JS 按实际运行行为验收，不以 C++ 是否引用 se 类型判断。

## 最终目标与当前基线

**现行分层（2026-12-08）。** Native 平台采用脚本层 Director 驱动帧循环。当前 Native 构建复用 `cocos/game/director.ts`。平台经现有 Tick／Pacer 链提供帧节拍，`Game` 调用 `Director.tick(dt)`，由 Director 安排输入、组件阶段、系统和脚本 Scheduler、延迟销毁、绘制与帧末维护。脚本 Director 按原接口创建、初始化并持有 Native Root，在绘制阶段通过 `root.jsb.ts` 调用 C++ `Root::frameMove()`。C++ 持有原生对象和资源，执行已经迁移的内置组件业务、渲染与底层操作。

脚本侧的 `AssetManager`／`Bundle` 编排资源加载，JSB／TS 负责 Scene／Prefab 的反序列化、实例化和组装。脚本 Director 负责场景切换、常驻节点交接与激活编排。普通脚本可通过现有 API 操作公开的内置对象。Director、Root 和 Scheduler 以 `dae6729132` 恢复后的实现为现行源码起点，原始对比基线仍为 `d0a2554f5`。带日期的 Native Director、内部登记与整帧零入口记录仅代表当时的实现和被测产物。

所有获准对脚本公开的 Native 对象均由 SWIG 生成绑定，每类通过一个对应的 `XXX.jsb.ts` 薄壳提供脚本 API。薄壳接入原型、序列化及 API 参数，C++ 持有对象并执行业务。注册、队列、排序、引用计数和状态写入归 C++。脚本回调和值转换复用现有 se、SWIG typemap 或生成入口调用的 Native 服务。内部类和实现接口留在 C++。

**现行发布合同（2026-12-07）。** Native 播放器直接加载当前 Native 导出链生成的无用户自定义脚本包。包内包含引擎启动代码、受支持的内置组件及其资源数据，场景和 Prefab 可引用这些内置类型。包内用户脚本模块、自定义组件和指向用户脚本的事件绑定超出支持范围。发布采用一套对应的播放器、引擎绑定和打包流程。旧包、旧 SDK 安装协议和 Native 回退实现退出支持与验收范围，其入口列入 R7 删除清单。Web 沿用原有行为。带日期的迁移检查点和既有验收只记录当时的范围。

**唯一加载链。** 导出时根据内置类清单检查包内容，报告用户脚本模块、自定义组件及其绑定。播放器使用正式启动入口打开导出的 Bundle。JSB 使用现有 TS 序列化器和类型薄壳保存及恢复字段，解析类 ID 与共享、循环引用，经 SWIG 创建实际 Native 对象并组装未激活的 Scene 或 Prefab。C++ 管理对象身份、引用计数和拓扑变更。Prefab 实例化返回未挂载的实例根。Scene 准备完成后由脚本 Director 通过现有入口切换和激活。加载失败时按现有入口核对原始错误、当前场景和临时引用。C++ 不实现 `serialize`／`deserialize`。

实现需要同时满足原生对象模型、通用绑定仅依赖现有 se、公开 Native API 由 SWIG 生成，以及从正式导出包直接启动的验收。加载链不依赖 PoC 注入、删改启动脚本、源码识别或旧协议分派。

| 项目 | 当前事实 | 对后续的约束 |
| --- | --- | --- |
| Native 对象与业务 | Component、NodeActivator、ComponentScheduler、Node 组件数组及部分图复制、输入/事件等已有 C++ 实现 | 保留通过审查的核心，补齐职责和测试，不重新实现一套。 |
| 绑定层迁移 | `3e8525a580` 等检查点记录了当时的零入口区间。后续删除了新增 manual 文件及相应接线 | 按恢复后的实际调用方核对现有 se、SWIG 和公开面。 |
| 脚本抽象 | 仓库已有 `se::ScriptEngine/Value/Object` 等接口，SeApi.h 按后端选择实现 | 优先复用现有抽象；不再为业务逐项直接调用 V8。**不新增 se 功能**，见不变约束12。 |
| 后端源码 | 当前 jswrapper 有 v8、jsvm、jsvm-v8-backend、napi、sm 等目录 | 目录、宏或包含分支不等于可构建/已支持；JSVM 的 V8 兼容实现也不能证明真实非 V8 验收。 |
| 生成绑定 | CMake 已通过 `native/tools/swig-config/*.i` 生成绑定 | 普通公开 API、继承和转换优先生成；旧 tojs/bindings-generator 不作为新增默认路径。 |
| 候选复核 | `bc6ce7775a` 已完成 R0 源码复核及当前配置复跑；178项队列、8项候选专项、22项核心/集成断言通过，旧样本差分与缓存回收观察变化保留 | 按[保留/迁移/删除方案](native-r0-candidate-baseline-review.md)冻结过渡机制；不视为架构交付，不扩指纹表，不伪造原历史工具终态。 |
| 完整发布基线 | `1a53408485` 的 Windows 队列保存为历史基线 | 当前源码的正式导出包直接加载、完整队列、启动稳定性和目标平台仍需按现行合同验收。 |

## 整体架构

下图按职责展示 Native 运行时；se 与 Native 对象保留原有融合，分组不表示编译或对象存储必须隔离：

```mermaid
flowchart TB
    subgraph U["用户脚本层（TS/JS）"]

        UA["公开 API 调用方<br/>显式访问公开的 Native 对象"]
    end

    subgraph J["引擎脚本层（TS 与 JSB 薄壳）"]
        JS1["原型与公开 API 适配<br/>类 ID、装饰器、序列化元数据"]
        JS2["TS 加载与反序列化<br/>JSB 组装未激活的 Scene / Prefab 图"]
        PACER["现有 Tick 桥 · Pacer · Game"]
        DIRECTOR["脚本 Director.tick(dt)<br/>输入 · 组件阶段 · 系统 · 延迟销毁 · 绘制 · 帧末"]
        SCENE["脚本 Director 场景切换<br/>常驻节点 · 销毁旧场景 · 激活新场景"]
        ROOT["root.jsb.ts<br/>调用 Root.frameMove(dt)"]
    end

    subgraph N["Native C++"]
        subgraph B["绑定层"]
            GB["SWIG 生成绑定<br/>公开类、继承、转换"]
            MA["窄 manual 适配<br/>参数转换、显式调用、包装身份"]
            SE["se::ScriptEngine / Value / Object<br/>（沿用原始 se，不新增功能）"]
        end
        subgraph C["Native 对象与业务（保留原有 se 融合）"]
            OBJ["Scene / Node / Component<br/>父节点与组件数组持有运行时图"]
            LIFE["C++ 对象生命周期与组件子系统<br/>执行已接入的原生阶段"]
            BUILTIN["内置组件<br/>UITransform · Sprite · Label · Button ..."]

            R["渲染：Batcher · RenderEntity · Root"]
        end
    end

    subgraph P["Platform"]
        PW["窗口 · 平台输入 · 文件 · 网络"]
        PG["GFX 后端（GLES / Vulkan / Metal 等）"]
        VM["脚本引擎后端（V8 等）"]
    end

    PKG["当前 Native 导出的无用户自定义脚本包"] --> JS2
    UA -->|"显式调用公开 API"| JS1
    JS1 -->|"绑定类型即导出类型"| GB
    JS2 -->|"创建、挂载"| GB
    JS2 --> SCENE
    PW -->|"帧节拍"| PACER
    PACER --> DIRECTOR
    DIRECTOR -->|"约定时点切换"| SCENE
    SCENE -->|"操作 Scene 与 Node"| GB
    DIRECTOR -->|"经现有阶段入口"| LIFE
    DIRECTOR --> ROOT
    ROOT --> GB
    OBJ ---|"原有包装身份与共享缓冲区融合"| SE
    GB --> OBJ
    GB --> R
    MA --> OBJ
    GB -.-> SE
    MA -.-> SE
    SE -.-> VM

    OBJ --> BUILTIN
    LIFE --> BUILTIN

    BUILTIN --> R
    R -->|"绘制命令"| PG
```

要点：

- **改动范围。** 只在 Native C++ 层和 `*.jsb.ts` 薄壳层改动，Platform 层（含脚本引擎后端）不改，见不变约束14。
- **原有融合。** 用户脚本通过公开绑定访问同一个 Native 对象。对象层保留原有 se 类型、包装身份和共享缓冲区协作；不为移除头文件依赖增加回调、缓存、类型擦除或 actor 迁移。新增脚本调用沿用原始 se，不扩展具体 VM 业务分派。
- **JSB 加载边界。** 类薄壳适配原型、公开 API 与序列化元数据。Native 专用 JSB 加载入口复用 TS 加载和反序列化，编排 Scene 与 Prefab 的未激活对象图组装。C++ 工厂分配对象并维护其拓扑和生命周期。脚本 Director 编排场景切换和帧阶段。 [对象模型合同](native-component-lifecycle-design.md#91-序列化prefab-实例化与场景提交)
- **帧循环。** 平台产生节拍，脚本 Director 通过现有入口推进一帧，并通过 Root 薄壳进入 Native 绘制。沿用现有 Pacer 和 Root 帧入口。整帧及帧间的脚本和 VM 入口计数用于归因，原整帧零入口门禁退场。
- **普通脚本边界。** 脚本通过公开绑定操作内置对象。输入、窗口变化和事件按各现有入口交付，Director 负责每帧输入处理阶段。既有独立定时器、Promise、自定义渲染与其显式回调按各自公开合同单独验收。
- **异常。** 沿用原始 se 协议。调用返回 `false` 表示操作失败，挂起的 JS 异常由引擎传播。
- **序列化。** 保存和恢复由 TS 序列化器经 `*.jsb.ts` 完成；Native 只接收运行时值和挂载操作，不实现 serialize/deserialize。

## 五层职责与依赖方向

| 层次 | 承担的职责 | 允许的依赖及边界 |
| --- | --- | --- |
| Native 对象与业务 | 对象、引用、状态、工厂、生命周期、队列、算法、图事务、渲染决策 | 保留原有 se 类型、包装身份及共享缓冲区融合；不按是否包含 se 头判断职责。默认业务直接执行 C++，不调用引擎脚本算法。 |
| 脚本调用结果契约 | 公开 API、加载恢复、显式扩展、任务取消和句柄释放 | 沿用现有 se 调用结果、异常传播、清理顺序和包装身份。 |
| 通用绑定与脚本适配 | SWIG 公开 API、已登记类型、原型与身份、脚本原值、异常及 VM 清理 | 依赖现有 se 和共用转换，manual 保留职责明确的窄适配。 |
| 脚本后端 | `se::*` 所需的调用、构造、属性与句柄、异常和清理能力 | 后端实现内部可以依赖对应 VM API；这些类型和条件编译不向通用绑定或核心泄露。 |
| Native 平台的引擎脚本层 | 脚本 Director 与 Scheduler、类薄壳、TS 序列化、资源加载、Scene 和 Prefab 组装 | Director 编排帧和场景切换，在各阶段经现有入口调用 C++。Native 持有对象并执行已接入的组件业务和渲染。 |

Native 默认业务直接调用 C++ 对象。普通脚本通过生成绑定访问同一对象，加载和既有公开扩展按各自调用边界执行。

生命周期状态、组件数组、目标映射、缓存、队列等属于核心。脚本适配可以保存包装映射、用户回调和值的句柄，这些是跨语言引用，不成为业务状态权威。

## 不变约束

1. Web 的 TS 源实现、API、继承及序列化行为不改；Native 差异通过专用模块和构建配置接入。
2. Node 按挂载顺序使用 `ccstd::vector<cc::IntrusivePtr<Component>>` 持有组件，数组元素管理强引用；Component 到 Node 的反向指针为非 owning 裸指针。RefCounted 子类优先使用引擎 IntrusivePtr 管理引用计数，不使用 shared_ptr。已取消标准库智能指针的全面禁令；非 RefCounted 对象按实际独占、共享和弱引用关系选择。禁止引入借用挂载状态或 `setBorrowedNode`。
3. UIRenderer 直接继承 Component，Sprite、Label、Mask、Graphics 继承 UIRenderer。组件数组只接受已支持的 C++ 内置组件，各组件直接沿用实际 C++ 继承链，不引入 NativeComponent 中间基类。
4. Native 薄壳公开内置组件的查询、属性和方法。在组件构造、注册、挂载及恢复边界拒绝脚本派生和未支持的类型。
5. 一个 Native 对象、一份状态权威、一套调度/销毁提交；包装、克隆和工厂构造不能产生第二个组件接收结果。
6. 场景与预制包数据的序列化、反序列化、实例化、图组装和准备回滚归 JSB。C++ 提供对象创建、字段写入、挂载、缓存持有和场景提交等底层操作。
   Native 发布只验收当前导出的无用户自定义脚本包。删除用于旧 SDK、旧包及 OFF 回退的兼容入口和业务选择器。
7. 保持既定 2D 清单及其 Asset 依赖，包含 Camera、RenderRoot2D、Canvas。废弃、兼容、实验组件排除，SpriteRenderer、ModelRenderer 暂缓。
8. 只有玩家 API 需要的类型才导出。内部激活器、调度器、监听列表、缓存池、复制事务和管理服务保持 Native 私有。逐类薄壳按 Asset、Node、Component 及公开子类的既定范围建设，不扩展到所有 C++ 类。
9. C++ 遵守相邻 Cocos Native 风格及 `native/.clang-format`，使用既定 clang-format 12.0.1 检查改动范围。
10. 基准之后新增的 C++ 代码禁用 RTTI：不使用 `dynamic_cast`、`typeid` 或依赖它们产生的类型标识。通过显式 Native 类型 ID、继承元数据、虚函数/工厂及经过验证的类型转换完成查询和克隆；公开类型通过类 ID 与 Native 类型元数据解析。
11. 基准之后新增的 C++ 代码禁用 C++ Exception：不使用 C++ `throw/try/catch` 或以异常展开作为清理路径。可恢复失败使用显式结果/错误码与正常返回时的清理，保持既定回调顺序和主错误优先级。JS 异常沿用原始 se 协议：引擎持有挂起异常，调用返回 `false` 后调用方立即向上返回，由引擎继续传播；不保存、重抛或转换异常值。
12. 沿用原始 se（以 d0a2554f5 为准）：新实现只使用 `native/cocos/bindings/jswrapper` 原有的基础功能（`Value`/`Object` 现有类型与调用、`ScriptEngine` 的 `bool` 返回加引擎挂起异常、现有的异常回调与 `__errorHandler`），不新增 se 类型、句柄或接口。se 不支持的语义（Symbol 值、带 newTarget 的构造、保存异常值等）不扩展 se，登记为受支持范围的限制。
13. 当前阶段不考虑性能收益：性能不是本计划任何阶段的目标或门禁，也不据性能结果取舍设计。已有的性能数据只作历史记录，不据此签收或否决。需要性能结论时另行立项。
14. 改动范围只在 Native C++ 层和 `*.jsb.ts` 薄壳层。不侵入 Platform 层，包括 `native/cocos/platform/**` 和脚本引擎后端（`native/cocos/bindings/jswrapper/**` 下的 v8、jsvm、napi、sm 等实现）。需要后端或平台提供的能力，用现有接口在 Native C++ 或薄壳层实现，实现不了的登记为限制，不改后端或平台。分支上已有的越界改动见 [R1 文档](native-r1-script-contract.md#越界改动清单)，按其处置。
15. 整个 C++ CCObject 对象系统的生命周期以 d0a2554f5 的 Web 运行时 TS 实现为原始行为基准，覆盖基类及受支持的 Node、Scene、Component、Asset 等子类；不局限于 `onDestroy` 或异常路径。构造/恢复交接、状态与有效性、激活启停、帧调度、立即/延迟销毁、字段/资源清理、重入及失败后的状态和后续行为均须对齐。先建立 Web 实测基线和 Native 差分用例，再改实现；不能将 Native OFF、历史 P0–P7 验收或“更安全”的 Native 行为视为豁免。GC 与引用计数的物理回收机制、编辑器专属行为分别说明，不能改变运行时逻辑语义。逐入口对照范围与证据要求见[生命周期设计 §6.0](native-component-lifecycle-design.md#60-全对象系统的行为基准)。

16. 保持原始 se 层与 Native C++ 对象层的融合；原始共享缓冲区的存储、actor 归属、视图创建与清理实现均保持原样，不拆分 ArrayBuffer/TypedArray，不将现有 se 身份缓存类型擦除。原有 se/绑定包含边不作为待清零项，不要求无 VM SDK/库链接；生命周期、Native 执行、引用计数及真实后端行为继续独立验收。

## 所有权、类型和错误处理的新增收口

上述语言约束适用于核心、通用适配和生成绑定相对原始版本新增的 C++ 逻辑。原始版本已有用法保留其实现和编译配置。第三方库/VM 内部的既有机制单独审计，不在本轮未经分析改变其 ABI，也不据此豁免引擎业务路径。

- **组件数组。** 插入、复制、移出和清空由 IntrusivePtr 管理数组持有的引用，去掉同一份所有权对应的手工 addRef/release，防止双重释放或多保留一次引用。工厂返回引用、事务临时引用和包装引用分别说明；不能将调用者仍拥有的引用误作数组转移引用。
- **遍历与退休。** 回调期间可能增删组件时使用持有 IntrusivePtr 的稳定快照或等价的明确保活；逻辑销毁仍在原阶段完成，外部引用只延长物理寿命。弱索引/查询可返回借用裸指针，不能成为第二份 owning 组件集合。数组只接收符合引擎引用计数生命周期的对象，不挂入栈组件。
- **类型识别。** 审计核心、转换器、SWIG 配置/模板和生成代码中的 RTTI。具体类型与基类关系由明确元数据/工厂表达，不用未检查的 static_cast 替代 dynamic_cast。Native 类型 ID 与脚本类 ID 分开维护。
- **失败与 JS 异常。** 迁移新增代码中 `try/catch` 保护的引用、临时挂载、克隆状态和清理错误优先级改为显式结果及正常返回清理；哪些业务动作停止、继续或保留部分状态须逐入口对齐 Web，不能一律回滚。沿用原始 se 的引擎挂起异常与 `false` 返回协议，不新增异常句柄；Web 捕获上报或向上传播的边界分别验证。不可恢复分配失败沿引擎的平台策略处理。
- **智能指针选择。** RefCounted 对象的 owning 关系优先使用 IntrusivePtr，不使用 shared_ptr 或 shared_ptr 自定义 deleter 再包一层计数。非 RefCounted 的独占对象可用 unique_ptr，共享对象可用 shared_ptr/weak_ptr；不因其为标准库类型而要求替换。`shared_ptr<vector<IntrusivePtr<Pass>>>` 共享的是非 RefCounted 容器，不等于 `shared_ptr<Pass>`。弱关系仍不得为方便查询升级为强引用。
- **检查门禁。** 按[增量口径](#新增代码的语言约束)核对新增 C++ 实现。定向验证可使用 Clang/GCC `-fno-rtti -fno-exceptions` 或相应 MSVC 选项，记录实际命令。完整玩家使用原构建配置。配合源码/AST 检查生成代码、宏和模板展开，不能只搜索业务 cpp；对 shared_ptr 的别名、工厂和包装解析实际 pointee 类型，禁止其管理 RefCounted 子类，不禁止合适的非 RefCounted 用途。

R0 审计时 Node 使用 `Component *` 数组。R2 的 `c886b62c7a` 将挂载槽位改为 `IntrusivePtr<Component>`，激活、调度、卸载及克隆的引用寿命已有回归测试。`816e5f6f29` 迁移泛型组件查询，`bd4502ce2b` 迁移精确克隆校验，`24f904a54b` 迁移 CCObject 对象族查询及 Prefab 缓存回滚。Root、输入与其他模块的新增逻辑随所属阶段检查，原始 Platform 诊断作为基准记录。[严格构建](acceptance/native-r2-20261202/object-family.json)

## 脚本边界先定义的合同

2026-12-02 已建立首轮 CCObject 全对象系统 [Web 实测基线与 Native 差异清单](native-r1-script-contract.md)：同夹具 72 项、Web 完整复跑、Native ON/OFF 与无 VM C++ 基类探针；ON 有 17 项差异，仍未对齐。逐子类专项及未测配置保持开放，R1 合同实现和生命周期行为门禁不因基线采集完成而关闭。

下列是 R1 的待审计任务合同，不宣称现有 se 接口已全部满足，也不预先新增一套公开 ScriptRuntime 类。每项须列出现有 API、实际缺口、目标实现位置及后端测试。

| 合同 | 必须保持的行为 |
| --- | --- |
| 内置类型与构造 | 按已支持的构造器、类 ID 及 C++ 类型关系创建和查询。非法构造及未知类 ID 在发布图之前失败。 |
| 显式脚本调用 | 公开 API 和仍支持的扩展保留接收者、参数、返回值、异常原值及次序，内置组件生命周期直接由 C++ 执行。 |
| 用户值与字段 | 必要的属性读写、共享/循环用户引用、内部/外部对象映射、字段复制与恢复；保持可观测顺序及受支持的 Number/BigInt/Symbol 等语义，不经字符串或 JSON 损失原值。 |
| 异常交付 | 沿用原始 se 协议。`call` 等返回 `false` 表示操作失败，失败时可能有挂起的 JS 异常，由引擎沿调用栈传播。C++ 根据结果处理状态和队列，保持原有清理顺序及主错误优先级。不新增异常接口或句柄。 |
| 包装身份和所有权 | 同一 Native 实例复用同一包装，区分 Node 所有权、脚本保活和临时回调引用；解除关联及循环回收不改变逻辑销毁时机。 |
| VM 生命周期 | 清理前停止交付、释放句柄与回调；重启后旧标识失效，不跨 VM 复用句柄。Native 对象/资源的销毁顺序可独立验证。 |
| 用户异步任务 | 现有公开独立定时器、异步完成和微任务在约定阶段交付；原生任务推进与队列归属不交给脚本后端。 |

核心对错误只处理合同规定的状态及取消/清理规则，不检查具体 JS 异常对象。脚本句柄按现有 se 规则显式保活/释放，现有接口的能力缺口按第 12 条约束登记。

激活、帧钩子查询及已发布对象的运行时恢复沿用原有 se 的结果合同。C++ 根据结果处理状态、待办项及重试。对未激活加载图，JSB 发起创建和挂载、记录已完成操作，捕获原始脚本异常并按 Web 实测合同编排回滚。Native 入口交付挂载与撤销结果，保留当前脚本栈的异常传播。挂起异常时避免再次进入脚本。报告异常后继续执行的入口仍单独核对上报及后续回调顺序。

抽象补充必须服务真实跨语言任务。不能把现有 V8 分派器的每个动态操作换成 se 调用后，继续在绑定层运行节点遍历、生命周期状态机或默认渲染算法。

## 实施顺序与阶段门禁

下表规定纯内置 Native 的 R0–R8 顺序。R1 为脚本调用边界前置，R3–R7 按受支持的内置对象验收。R8 依赖 R0–R7 的适用证据，可提前准备正式导出物、冷启动和加载夹具。各阶段沿用[新增代码约束](#新增代码的语言约束)。

| 阶段 | 前置 | 主要交付 | 退出门禁 |
| --- | --- | --- | --- |
| R0 审计、合同与基线 | 审计输入、环境清单及基线差分已交付 | manual/核心/生成绑定调用图；公开 API/状态表；IntrusivePtr 迁移、RTTI/Exception 清单及智能指针所有权分类；后端工具链矩阵；候选补丁及失败基线 | 每单元有 Native 宿主、脚本任务、公开绑定及删除项；所有权有交接方案，语言候选按基准归属，仅为新增违规制定替代方案；记录工具链现状和脚本抽象缺口。 |
| R1 生命周期调用结果合同与原有 se 融合（已完成，2026-12-02） | R0 输入已具备 | 沿用原始 se 现有功能和对象融合，不新增 se API、不改原有共享缓冲区；查询/调用/取消/清理、显式注册、失败后续及 CCObject Web 基线/差异已交付，见[收口记录](native-r1-script-contract.md) | 结果可传播，失败时不继续调用脚本或回放；RefCounted 不由 shared_ptr 管理；无新增 C++ RTTI/Exception；原有共享缓冲区实现保持原样，包装身份保留原有融合；可用真实后端执行合同测试，缺口可追踪。 本阶段逐项通过，见[证据](acceptance/native-r1-20261202/r1-closeout.json)；R2/R3/R7/R8门禁保持开放。 |
| R2 Object/Node/Component 核心闭环（已完成，2026-12-03） | R1 | 先完成 CCObject 基类状态/有效性、请求、立即/延迟销毁和清理，再迁 Node 组件数组为 IntrusivePtr；构造、挂载、激活、帧调度、对象图销毁及失败路径全部对齐 Web；使用显式类型元数据 | 本阶段新增 C++ 代码未引入 RTTI/Exception，原配置 Native 玩家构建及运行通过（保留原有 se 融合与 SDK/库依赖）；正常、重复调用、重入、帧内增删、失败后的状态/重试及外部引用验证通过；对应 Web/Native 生命周期差异归零，无双重计数或核心算法对 V8 的依赖。[阶段验收](acceptance/native-r2-20261202/incremental-object-lifecycle.json)。 |
| R3 纯内置 Native（已完成，2026-12-04） | R1、R2 | Node 与选定 Native 内置组件的 SWIG、原型与对象身份；为 R5 提供已验证的创建、挂载、撤销与临时引用交接合同 | CMake 再生的八份绑定与构建产物逐字节一致。当前及旧 SDK 的组件挂载、恢复和类选择沿用原有 se，相关旧分派已退出。39 项主表有 36 项与冻结 Web 基线一致，3 项两端均无测试入口。Windows Release 非空纯内置场景的 274 个稳态帧和校准后 10 帧，帧内及帧间的引擎 JS 和 VM API 入口均为零。[退出验收](acceptance/native-r3-20261203/component-snapshot-and-cleanup-se.json) |
| R4 2D 与 Asset 扩展（已完成，2026-12-05） | 对应 R3 纯内置 Native 单元通过 | 按资源依赖复核既定 2D 组件与 Asset。对齐销毁请求、共享引用和清理顺序，复测 Camera、RenderRoot2D、Canvas 的组合路径 | Windows Release 纯内置主表 36 项一致、3 项两端无入口。8 项补充入口一致。23 张 GPU 图像逐字节一致，两次 VM 均通过包装回收。独立再生 10 份 SWIG 产物逐字节一致。非空场景的 276 个稳态帧和校准后 10 帧均为零引擎 JS、零 VM API 入口。[R4 退出验收](acceptance/native-r4-20261204/r4-closeout.json) |
| R5 Prefab 与 Scene 状态收口 | R2、对应 R3 纯内置单元及 R4 资源依赖 | JSB／TS 负责反序列化、实例化、嵌套及覆盖。脚本 Director 完成 Scene 切换与激活。 | 分别验证装配与切换，覆盖共享引用、重入、常驻节点、失败和销毁重建。[原实现验收归档](acceptance/native-r5-20261205/r5-closeout.json) |
| R6 Director、输入、渲染与维护 | R4、R5 的对应单元 | 脚本 Director 单独驱动帧，C++ Root 在约定阶段绘制。沿用现有 Scheduler、输入、窗口和帧末接线。 | 核对自动帧、暂停、恢复、手动 step 的帧数与阶段顺序。验证实际输入、实窗与渲染变化，并检查重复调度或销毁。[原实现验收归档](acceptance/native-r6-20261205/r6-closeout.json) |
| R7 直接加载、删除兼容协议和公开面收口 | 对应 R3–R6 原生单元通过 | 当前导出包经 SWIG 和 JSB 正式加载。删除旧安装、标签、分派、TS 源码／坐标／SDK 指纹选择及回退入口。退出用户组件专用路径，清除 Native 类下划线内部 API 的脚本导出与调用 | 当前正式导出包直接启动、组装并渲染。通用绑定仅依赖现有 se，内部类和内部 API 均留在 Native，生成文件可复现。按[脚本导出门禁](#r7-native-内部-api-脚本导出门禁)验收。 |
| R8 纯内置发布矩阵 | 适用的 R0–R7 门禁通过 | 复跑正式导出包冷启动、Bundle、Scene 和 Prefab、序列化往返、纯内置主表、实窗、渲染、公开 API 及稳定性 | 按有证据的配置签收。CCObject 生命周期对齐冻结 Web。在非空纯内置场景验证脚本 Director 单独驱动每帧及各阶段的行为。 |

Windows Release 的纯内置主表包含 7 项基础 CCObject、21 项 Asset、10 项内置组件和 1 项 Sprite 共享资源。基础对象的 JS 覆写作为测试探针。在有可见绘制的非空纯内置场景验证脚本 Director 的完整帧，并按阶段归因脚本和 VM 入口。以下 R3–R7 的逐批零入口数据归档为当时帧驱动版本的证据。用户组件和混合场景结果保留为历史证据。Web 沿用原实现和冻结基线。

39 项主表首轮复测全部正常退出。对照冻结 Web，34 项一致，3 项在两端均无可用公开入口。首轮另记录 Material 提交销毁后的再次销毁、Mask 销毁后的内部 Graphics 成员关系两项差异。[纯内置线主表首轮复测](acceptance/native-r3-20261203/builtin-lifecycle-main.json)

非空对照场景挂载原生 Camera、RenderRoot2D、UITransform 和 Graphics。关闭帧内观测回调后，中心像素在测量前后从红色变为绿色，背景保持黑色。Windows Release 的 90 个连续稳态帧及其帧间均没有脚本函数体执行或 Promise reaction，正校准后另有 10 帧同样通过。非空场景逐帧记录 96 次 VM API 入口，空 Scene 对照为零。API 入口计数单列，不能作为脚本函数体执行次数。[非空纯内置帧执行验收](acceptance/native-r3-20261203/builtin-nonempty-frame-execution.json)

Material 与 Mask 修复后复跑同一份 39 项主表，36 项有公开入口并与冻结 Web 一致，其余 3 项两端均无可用入口。Material 在销毁提交后再次调用脚本 API 时交付同一 TypeError。Mask 仅解除模板关联，Graphics 随所属 Node 的生命周期释放。矩形、椭圆和自定义模板均通过成员关系专项，自定义模板在销毁前后分别验证了裁剪与恢复绘制。非空场景复测覆盖 95 个连续稳态帧及其帧间、正校准后 10 帧，脚本函数体执行和 Promise reaction 均为零，每帧仍有 96 次 VM API 入口。新 Native SDK 通过运行验收，发布指纹未登记。[两处差异修复后的主表与整帧复测](acceptance/native-r3-20261203/builtin-material-mask-regression.json)

调用栈采样将 96 次入口全部归到 `Root::frameMoveEnd → NativePipeline::render → buildRenderPipeline → jsb.buildRenderPipeline`。相机配置和准备占 40 次，简单渲染图的 pass、队列和 viewport 等操作占 41 次，外围调度占 15 次。相机尺寸和简单渲染图的默认尺寸、viewport 数值计算改由 C++ 完成，保留 Math 覆盖、getter 顺序和对象数值转换。复测每帧 82 次，按同一口径分为 36、31、15 次。非空场景连续 87 帧及帧间和正校准后 10 帧均无脚本函数体或 Promise reaction，中心像素红转绿，39 项主表继续与冻结 Web 一致。

剩余入口涉及相机配置对象写入、Native 对象的生成绑定转换、渲染图搭建以及相机迭代、resize 和公共渲染事件分派。默认内置建图和参数应由 Native 渲染管线持有，自定义构建器和已注册的脚本事件订阅继续从脚本边界进入。上述实测关闭了本批数值迁移的验证，旧建图分派和仅依赖 se 的退出门禁仍开放。[逐帧调用栈归因和复测数据](acceptance/native-r3-20261203/builtin-frame-api-attribution.json)

默认 2D 相机的 pass、颜色与深度模板附件、viewport 和队列现由 `NativePipeline::buildBuiltin2D` 使用 Native 对象直接构建。本帧的相机配置不再写入脚本配置对象，viewport 和 clear color 不再经生成绑定往返。相机事件有订阅时沿用原配置和事件分派，自定义构建器、显式相机设置、编辑器预览和完整 3D 路径也沿用原入口。专项验证了自定义构建器与默认路径的部分 viewport 像素一致，`RENDER_CAMERA_BEGIN` 内注册的 `RENDER_CAMERA_END` 回调在同一相机建图后执行。

同一非空场景每帧 VM API 入口由 82 次降到 15 次。移除临时探针后的 Windows Release 覆盖 93 个连续稳态帧及其帧间和正校准后 10 帧，脚本函数体和 Promise reaction 均为零，像素读回仍为红转绿。39 项主表仍为 36 项一致、3 项两端无入口。其余 15 次归属帧入口、构建器选择、相机列表包装、resize 和迭代，以及 `beginSetup`/`endSetup`。构建器选择与 resize 仍从原兼容链进入，R3 旧分派及 se 门禁保持开放。[NativePipeline 建图与剩余入口验收](acceptance/native-r3-20261203/builtin-native-2d-render-graph.json)

本次在帧内解析到原生成方法时，`beginSetup`/`endSetup` 直接调用当前 `NativePipeline`，窗口状态查询和标记 resize 已处理直接调用 `RenderWindow`。脚本覆盖保留 getter、原接收者和调用顺序。验证中，同一非空场景由每帧 15 次降到 12 次，106 个连续稳态帧及其帧间和正校准后 10 帧均无脚本函数体或 Promise reaction。39 项主表复跑维持 36 项一致、3 项两端无可用入口。依据上一轮堆栈和本轮消除的三个调用，剩余入口归属相机与 resize 迭代、建图回桥、构建器查找、相机列表包装和 resize 状态写入。[建图与窗口状态直调验收](acceptance/native-r3-20261203/builtin-pipeline-setup-resize.json)

默认相机列表由 `NativePipeline` 先验证整批相机，再按原顺序构建。窗口均未请求 resize 且待处理列表为空时跳过遍历。检测到自定义迭代器、相机设置或渲染事件订阅时使用原有迭代和回调顺序。Windows Release 同场景入口从每帧 12 次降到 3 次。正式运行覆盖 78 个连续稳态帧及帧间和正校准后 10 帧，脚本函数体和 Promise reaction 均为零，移除临时探针后重建的 92 帧复测仍为 3 次。第 110 帧堆栈定位到建图回桥、`Root.cameraList` 数组投影及构建器查找。39 项主表维持 36 项一致、3 项两端无入口，8 项公开类型生命周期专项也与冻结 Web 一致。独立重生成 scene、2d、assets、render 共八个 SWIG 文件，与 CMake 产物逐字节一致，生成文件无直接 VM 引用。[相机列表与空 resize 验收](acceptance/native-r3-20261203/builtin-native-camera-iteration.json)

默认 2D 场景由 `NativePipeline` 使用 Root 的原生相机列表直接开启、构建和结束渲染图。只在识别出原构建器、生成访问器及空闲 resize 状态时进入，继续读实际注册表，直接替换注册项、覆盖获取方法、自定义相机迭代及渲染事件仍走原路径。同一 Windows Release 非空场景的剩余 3 次稳态 VM API 入口降到 0。早期候选在弱包装回收后偶见单帧 9 次入口，堆栈显示当帧经过原建图回桥及空 resize 遍历。确认重建包装无需执行脚本构造器时，直接核对原型上的方法。最终 90 个稳态帧及帧间，以及帧末显式 GC 后的 10 帧，VM API、引擎 JS 函数体和 Promise 回调均为零。

Prefab 包装的常规 C++ 引用增减通过既有引用观察器同步调整根。纯内置 Prefab 的分配触发 GC 专项验证引用保留时包装和字段身份一致，释放后可回收，同进程重建 VM 后复测通过。原播放器在同步调整根的断言失败。Node 图内引用、终结器期间的补偿以及 Prefab 编译计划的所有权仍沿用 GC 开始通知。

上述 Prefab 包装保活是历史验收。当前包装合同由下文的 se 直接管理方案取代。原生建图入口前的身份及描述符校验仍在后端适配中。现有 se 调用结果只交付成功状态及正常返回值，旧 SDK 的恢复事务仍由原有后端适配保存整段异常。[历史零入口整帧与 Prefab 验收](acceptance/native-r3-20261203/builtin-native-frame-and-prefab-root.json)

全生命周期对齐纳入上述 R1–R8，各阶段按[生命周期设计 §6.0](native-component-lifecycle-design.md#60-全对象系统的行为基准)的同一份清单验收：R1 建立完整清单与 Web 基准，R2/R3 完成基类和 Node/Component，R4 核对 Asset 子类，R5 核对 Prefab/Scene 交接，R6 核对脚本 Director 的场景切换、帧阶段与 reset/purge，R7/R8 在移除旧路径后完成持续回归与配置矩阵。某一组件或某一钩子通过不能代替 CCObject 对象系统整体签收。

当前 R0 已落档对象/状态与依赖映射、manual 迁移/删除清单、se 能力缺口、后端/工具链矩阵和最小闭环输入。候选源码复核、7组重建和当前队列采集也已完成；当前基线保留3项行为/嵌套覆盖、371项引擎执行首差分和 Vec3 缓存释放后的观察变化，[已逐项归类](native-r0-baseline-diff-closure.md)：无执行更多引擎 JS 的回归，诊断转发的 API 进入成本变化已由对照实验归因；完整发布比较仍开放。环境矩阵保留审计时的实测范围。

### R3、R5 和 R6 的组装与提交交接

沿用上表阶段编号，每个节点独立验证并提交代码和证据。验收对象限于受支持的内置类型。

| 节点 | 实施内容 | 独立验收 |
| --- | --- | --- |
| R3 生成绑定与 Native 引用交接 | 核对 Node／Component 工厂、挂载、卸载与临时所有权。未激活的组装图由 Native 持有，拓扑变更写入同一套运行时数组。通过生成绑定交付可判定的结果及现有异常传播。 | 构造失败、挂载失败、摘下和重挂载后引用配对正确；组装期间组件不启停；内部类及事务状态不进入玩家公开面。现有已发布节点的组件恢复兼容用例单独保留。 |
| R5 Prefab 实例化 | JSB 负责实例化、字段与引用解析、嵌套展开和覆盖，经生成绑定创建并挂载 Native 对象。缓存工厂在 JSB 执行，C++ 持有缓存。同步返回未挂载根，调用方挂载后由 Native 依据层级状态激活。 | 用冻结 Web 对照对象身份、字段、共享资源、嵌套与覆盖、顺序、构造异常和部分组装失败。失败后释放临时图；挂载前零组件回调，挂载后按原顺序触发。 |
| R5 Scene 加载准备 | JSB／TS 通过 Bundle 和反序列化取得 Scene，准备对象图后由脚本 Director 处理切换请求。 | 分别核对只加载资源、同步切换及帧末切换。按 Web 基线记录加载失败后的当前场景、错误和临时引用。 |
| R5／R6 脚本场景切换与帧驱动 | 脚本 Director 在原有同步或帧末入口推进场景切换，编排常驻节点交接、销毁、激活与事件。正常帧和手动 step 共用 `tick(dt)`。 | 核对切换与重入、销毁顺序、帧阶段和绘制结果。加载、实例化和切换区间单独记录。 |
| R7 退出被替代入口 | 对照实际调用方，移除已被 JSB 加载编排和脚本 Director 现有入口取代的默认运行时安装、分派及身份选择。 | 默认加载入口无需 V8 专用事务分派，外部覆盖按公开合同运行。已发布对象仍使用的恢复、GC 与异常边界按各自门禁继续验收。 |

这次调整把加载期回滚的实现放到 R5。R3 继续负责现有 Native 对象、绑定、运行时恢复与包装保活的门禁，纯内置帧已通过的证据继续有效。严格非持有的 JSB 引用和未挂载对象长期持有策略仍是讨论稿；本计划要求先明确加载事务和待提交场景的临时持有者。

2026-12-04，R3 已验证未激活图可以复用现有 SWIG 挂载、摘除和读取入口。专项覆盖创建、拒绝重复或跨节点挂载、摘除、GC 后重挂载，以及 Canvas、Camera 和显式 RenderRoot2D 的引用交接。替换 Canvas 自动创建的 RenderRoot2D 时，C++ 检查旧组件的销毁结果，失败则撤销本次新组件插入，并沿现有绑定传递原始异常。本批保留旧组件已经执行的清理和事件语义。整图准备回滚仍由 R5 实现，已发布节点的组件恢复仍有独立门禁。[组装绑定和回归验收](acceptance/native-r3-20261203/builtin-assembly-bindings.json)

Node 的 `IntrusivePtr<Component>` 数组保留 C++ 组件。生成绑定以原有 se 映射逐项返回包装对象。移除 R3 为图的 Native 引用计数和挂载关系增加的包装强根、私有双向 WeakMap 与 GC 开始回调。挂载、摘除和查询均使用现有绑定机制，无需调用 `registerNativeRef/unregisterNativeRef`。同一个活包装能反复取回。GC 回收后，仍存活的 Native 组件可重新获取包装，Native 字段保持可用。包装上的临时 JS 字段随旧包装回收。Prefab 编译计划与独立脚本回调各自的状态语义按所属阶段验收。

默认 2D 建图允许相机包装按 se 规则回收。当类已有可确认的默认构造路径时，通过已有原型检查和实际 Native 相机继续建图。Windows Release 的新旧长样本各测 196 个稳态帧，自定义脚本执行数为零，各有一帧的 1 次 VM API 入口来自定期容器收缩。保活改动后的 3 次默认建图回退入口在相机路径修复后的采样中未再出现。全帧零 VM 入口门禁继续覆盖容器收缩。[se 包装与长帧复测](acceptance/native-r3-20261203/se-component-wrappers.json)

R3 默认非空长帧复测覆盖了 5 秒收缩间隔。余下的 1 次入口来自旧批处理模块加载时注册的 `recordedRendererInfoPool`。该池没有被 Native 批处理使用，容量已在初始下限 128，维护过程仍将长度写回 128。C++ 维护跳过普通可写数组的同值长度写入，实际截断、代理赋值和用户回调沿用已有路径。Windows Release 对照中，旧播放器有一帧进入 VM 一次，新播放器 184 个稳态帧及校准后 10 帧的帧内和帧间均为零。R3 纯内置默认场景的整帧观测门禁通过。已发布节点的异常恢复、旧分派和现有 se 依赖仍分别验收，容器实际收缩和完整维护覆盖归 R6。[容器收缩与整帧复测](acceptance/native-r3-20261203/builtin-frame-minimum-capacity.json)

已发布组件列表恢复确认使用生成的摘除方法后，原生内置组件直接进入 `Node::removeComponent`。普通替换和失败回滚共用该路径，脚本覆盖仍收到原接收者和原参数。恢复和材质的 `IteratorClose` 改用已有 se 调用边界，由私有脚本函数仅负责保留任意原始抛出值，C++ 继续决定访问和关闭顺序。专项覆盖 `next` 抛出、访问异常优先于 `return` 异常、关闭期间嵌套恢复以及原成员关系和顺序。额外脚本仅在这些显式列表操作期间运行。恢复作用域和单节点事务自身的异常保存、回滚及重抛仍经过原有后端适配。[已发布组件列表恢复验收](acceptance/native-r3-20261203/published-component-restore-se.json)

后续将当前 SDK 的单节点替换和跨节点恢复作用域接入同一个 se 调用边界。失败记录保留原始脚本值，由 C++ 执行回滚、恢复作用域和 `_isCloning`，再按既有优先级交付异常。专项验证回滚自身抛错优先、`throw undefined`、嵌套恢复与迭代器关闭、后续节点失败撤销先前提交。旧 SDK 的兼容恢复分派与诊断构造的原始值抛出仍由 NativeNodeRuntime 适配。R3 的纯内置默认帧观测和当前 SDK 的已发布恢复回归均通过，旧分派、诊断边界及默认渲染选择的 se 依赖仍开放。[发布恢复事务与作用域验收](acceptance/native-r3-20261203/published-component-rollback-se.json)

无效列表和挂载失败的诊断现在复用 se 的原值槽。普通 Node 对象的恢复在缺少类操作元数据时也走共用路径，删除旧恢复作用域分派。已对照带元数据的 SDK 和去除该元数据的上一版 SDK，验证同一 `Error` 返回对象、名称转换及访问顺序、跨节点回滚、构造调用，以及缓存中 `Symbol` 版本与返回值。借用内部恢复方法时传入原始值、缺少整组恢复元数据的兼容入口，以及默认渲染选择的后端描述符检查仍待收口。[旧 SDK 组件恢复与整帧验收](acceptance/native-r3-20261203/legacy-component-restore-se.json)

同一节点的 39 项主表与冻结 Web 基线复核为 36 同、3 项两端均无公开入口。场景、2D、资源和渲染的 8 个 SWIG 生成文件用 CMake 参数独立再生，结果逐字节一致。

默认 2D 建图由 Native 渲染器先检查相机类型、窗口 resize、附件资源及 viewport，准备整个相机列表后再提交渲染图。强制 resize 的状态由渲染器持有。绑定只对默认候选检查脚本兼容条件，构建器方法、默认设置和事件订阅按帧共用一次检查。专项对照保留自定义构建器、渲染事件、方法覆盖和第二台相机的显式设置。绑定仍直接读取这些可变脚本对象的描述符。现有 se 的普通属性读取可能执行 getter，不能等价替换此处的无副作用检查。长帧通过与 se 依赖门禁分别验收。[默认渲染选择](../native/cocos/bindings/manual/NativeNodeRuntime.cpp#L5477) · [渲染器前置检查与验收](acceptance/native-r3-20261203/native-render-preflight.json)

默认 resize 状态的内部访问器经现有 se 读写。脚本直接写入时在传入 se 前按 JavaScript 规则转换布尔值，包括 Symbol 和宽 BigInt。C++ 在匹配原访问器时直接更新渲染器状态，显式的 setter 覆盖继续接收原参数和接收者。内置渲染专项、39 项主表和非空整帧复测通过。旧 SDK 的 resize 标记、默认路径的无副作用描述符检查以及旧组件恢复仍待收口。[resize 访问器验收](acceptance/native-r3-20261203/render-resize-se.json)

旧 SDK 缺少组件恢复元数据时，对象接收者的 `_components` 快照也经原有 se。仍按原顺序读取待恢复状态、序列化节点和克隆状态，再选择旧 getter 或缓存读取。对照覆盖 Symbol 与宽 BigInt 的版本和结果、缓存命中、暂存结果，以及版本 getter 的原始异常。原始值接收者仍进入原兼容边界。[旧组件快照验收](acceptance/native-r3-20261203/legacy-component-snapshot-se.json)

旧 resize 请求回调由现有 se 建立，保持名称、参数个数和构造调用行为。恢复挂载使用同一 C++ 实现处理对象接收者和借用的原始值，传给实际 getter 和回调的 Symbol、宽 BigInt 及异常均保持原值。39 项主表与非空整帧再次通过。旧 resize 注册标记、借用原始值的列表快照和状态写入仍保留兼容路径。[旧 resize 回调与借用挂载验收](acceptance/native-r3-20261203/legacy-resize-and-mount-se.json)

默认渲染通过正式 API 接收变更。Native 平台在构建器注册、管线选择、相机配置及渲染事件订阅时更新运行时状态。默认帧依据该状态选择 Native 2D 建图。保留通过公开 API 注册的自定义构建器、显式相机配置和渲染事件回调。直接改写默认构建器的内部方法、替换原型描述符或修改私有容器，不作为默认帧的切换协议。显式调用和旧 SDK 兼容按各自入口验收。此决策沿用现有 se，保持执行门禁中的零引擎 JS 和零 VM 入口要求。

管线选择已接入 `CUSTOM_PIPELINE_NAME` 写入和现有构建器注册表。Native 帧通过 se 读取 Map 的实际条目，仍支持注册或替换构建器和回退到 Forward。逐帧选择不再调用替换后的 Map 查找方法，显式调用 `getCustomPipeline()` 沿用原查找语义。此节点复用现有 SDK 元数据。相机设置、渲染事件和其他默认帧条件仍需从描述符探测改为正式状态入口。[管线选择验收](acceptance/native-r3-20261203/render-api-selection.json)

默认构建器的初始化和渲染事件订阅已改为记录状态。正式事件 API 增删监听器时更新 Native 判断，空槽及已取消的监听不再延长兼容分派。一次性相机渲染事件在校准帧送达，之后恢复放行纯内置帧。[渲染事件状态验收](acceptance/native-r3-20261203/render-event-state.json)

`Camera.pipelineSettings` 由 SWIG 生成公开访问器。脚本设置通过现有 se 的 WeakMap 随原包装存放，Native Camera 只记录是否显式配置。无配置时由 Native 状态直接选择路径。显式配置继续提供原对象，清除配置或旧包装回收后可回到默认路径。[相机配置验收](acceptance/native-r3-20261203/render-camera-settings.json)

默认 2D 帧按 Native 相机、窗口及待完成的 resize、构建器注册条目、初始化状态和渲染事件订阅决定是否直接建图。此路径已经移除对 Director、Root、构建器和相机描述符的逐帧探测，并在读取脚本回调前尝试 Native 建图。显式 resize、相机定制、渲染事件和自定义构建器继续进入相应的兼容路径。当前 SDK 的非空默认帧门禁通过。R3 的旧组件恢复兼容分派仍须单列验收。[默认 Native 帧验收](acceptance/native-r3-20261203/render-official-frame.json)

旧 SDK resize 标记通过现有 se 的 WeakMap 识别，标记身份在初始化时解析到对应请求状态。删除旧标记的后端私有分派。专项覆盖已注册标记、未知标记以及构造和回调行为，归还默认帧后的执行门禁仍通过。[旧 resize 标记验收](acceptance/native-r3-20261203/render-resize-marker-se.json)

组件列表读取与登记在对象和借用原始值接收者之间共用 se 实现。读取专项验证 Symbol 与宽 BigInt 接收者、原始缓存版本、更新及命中、getter 原始异常。旧 SDK 借用接收者的完整快照、替换和回滚仍进入兼容分派。[借用组件列表验收](acceptance/native-r3-20261203/borrowed-component-list-se.json)

完整组件快照、替换事务及恢复作用域回滚现已共用原有 se，借用原始值接收者也沿用该路径。C++ 拓扑事务仍决定前缀保留、后缀挂载、失败撤回和旧列表恢复。旧 SDK 缺少类操作元数据时，可写组件视图复用同一实现。恢复入口由 se 安装，保留原函数的原型构造关系、实际 `newTarget` 和原始返回值。删除对应的直接后端业务分派。[恢复事务、入口与可写视图验收](acceptance/native-r3-20261203/component-restore-entry-se.json)

Node 的 `_components` 访问器由原有 se 安装，旧 SDK 缺少类操作元数据时也复用同一读写路径。缺少清理元数据时，内置组件销毁沿用 se 的调用结果传递嵌套异常，失败后保持 Node 成员关系并允许重试。Sprite 清理复用恢复异常槽，父级清理失败后仍尝试解绑填充中心，解绑失败按原顺序优先交付。上述异常保护用于显式脚本兼容调用。Windows Release 的渲染恢复专项在两次 VM 生命周期中共验证 202 个区间，行为与迁移前一致。四个 SWIG 模块独立再生的八份产物与构建产物一致。[组件快照与清理验收](acceptance/native-r3-20261203/component-snapshot-and-cleanup-se.json)

公开挂载从构造结果到事务提交和通知均使用 se。旧 SDK 缺少类操作或构造校验元数据时，复用同一套准入、`instanceof` 和挂载分派。借用 Symbol 和宽 BigInt 接收者时，原值在依赖检查、挂载和事件通知之间按原顺序传递。直接工厂返回宽 BigInt 的专项验证保留了挂载参数和事件参数。两次 VM 生命周期的行为与迁移前一致，执行跟踪的差异限于显式挂载进入 se 的异常槽与语言运算助手。删除 `legacyNodeAddition` 及它的后端诊断和通知分派。[公开挂载校验验收](acceptance/native-r3-20261203/component-snapshot-and-cleanup-se.json)

组件类准入和直接类型选择改用原有 se 代理，保留函数名、参数数量和显式 `newTarget` 的原型。两次 VM 生命周期中的 156 个区间与旧入口一致。Sprite 缺少 Atlas 时的 Release 警告保留原始文本和接收者，缺少 Math 时保留 `ReferenceError`；两次 VM 生命周期的 160 个区间行为一致。[类选择器与 Sprite 诊断验收](acceptance/native-r3-20261203/component-snapshot-and-cleanup-se.json)

最后一次源码复核确认，早期的 VM 入口探针未覆盖 `se::Object::getMapElement`。默认帧原来还会经该接口读取 `Builtin` 注册项。现在由 `setCustomPipeline` 注册时读取并同步 Native 状态，帧内按该状态直接建图。正式 API 可以替换同名构建器、恢复默认构建器并触发 resize。显式 `getCustomPipeline()` 继续读取注册表。默认 Native 帧按正式 API 接收注册变更，直接修改脚本 Map 不触发 Native 帧状态更新。自定义构建器、相机设置和正式渲染事件仍使用各自的脚本入口。[R3 纯内置退出验收](acceptance/native-r3-20261203/component-snapshot-and-cleanup-se.json)

### R4 2D Asset 生命周期验收

首批从 Asset 基类和 SpriteFrame、Texture2D 的共享引用开始。当前 JSB 通过 SWIG 生成的 `Asset.addRef` 增加 C++ 引用，`refCount` 读同一份 C++ 状态。`decRef` 沿用生成的减引用方法，再按现有参数规则提交资源管理器释放请求。原先的手写引用分派已移除。旧包及借用构造器保留 `_ref` 字段的初始化，当前 JSB 的实际资源实例统一读取 C++ 计数。专项覆盖两次加引用、显式禁止自动释放、零引用释放请求、持引用显式销毁及重复销毁，并验证两个内置 Sprite 的先后销毁不影响共享帧和纹理的有效性。[R4 Asset 引用与纹理基线](acceptance/native-r4-20261204/asset-references-and-texture-baseline.json)

纹理专项用实际 GPU 资源验证 Texture2D、TextureCube 和 RenderTexture。Web 在首次 destroy 已清理 GPU 资源并登记销毁请求后调用描述符缓存清理一次。修复前 Native 会在首次和重复 destroy 时各调用一次脚本侧缓存清理。

纹理批次已把缓存清理迁到 `TextureBase`。C++ 在释放纹理视图、纹理或离屏窗口前保存 Batcher2d 的原缓存键，首次请求成功后清除对应项。GPU 清理中的重入被拒绝，原销毁仍在队列中时再次进入生成绑定也不会清除另一份缓存。JSB 使用现有 CCObject 销毁协议和 SWIG 生成的 `_destroy`。Windows Release 的新播放器配旧 SDK 也进入同一路径，回退到旧播放器时保留原 JSB 清理行为。专项对照了公开销毁返回值与有效性，并在 Native 缓存中检查真实 GPU 键在清理回调期间存在、请求成功后消失。[纹理缓存清理验收](acceptance/native-r4-20261204/texture-descriptor-cleanup.json)

ImageAsset 以数据分配为单位保留所有权。解码持有者释放、源图像重置或进入延迟销毁提交后，仍在使用的 mipmap 继续持有原字节。无 mipmap 表时返回原图像，带表时按 Web 的缓冲区起点、偏移和尺寸生成视图。脚本提供的 TypedArray 继续共享原 ArrayBuffer。Native 解码的视图在 C++ 内共享原分配，显式读取这些视图的脚本接口返回字节副本。Texture2D 和 TextureCube 在 GPU 清理前同步清除脚本和 Native 的 mipmap 引用。立即销毁也释放 Native mipmap 引用，立方纹理的图集引用随销毁提交释放。专项对照了两个 Texture2D 和一个 TextureCube 共享图像的销毁顺序，并覆盖源图像重置、视图单独销毁、立即销毁和越界 mipmap 范围。[ImageAsset 与 mipmap 验收](acceptance/native-r4-20261204/image-mipmap-ownership.json)

SpriteFrame 的公开销毁入口先调用现有动态图集管理器，再提交 Asset 销毁请求。空图集释放前会恢复其中仍登记的共享帧，正在销毁的帧保留当前和原始纹理引用直至 C++ 提交。SpriteAtlas 持有各命名槽位的帧引用，销毁待提交时继续读写原帧表，提交时释放自身持有的帧。其他图集、帧和纹理各自保留自己的引用。两个资源的 C++ 清理由现有 SWIG 绑定进入虚函数 `destruct`，原有手写预销毁分派已移除。原生默认渲染仍关闭动态合图，专项通过现有管理器显式构建真实图集，验证解绑与共享恢复。[SpriteFrame 与 SpriteAtlas 验收](acceptance/native-r4-20261204/sprite-frame-atlas-lifecycle.json)

三项资源专项与冻结 Web 轨迹逐项一致。纯内置主表 36 项一致，3 项两端均无测试入口。Windows Release 非空场景的 210 个稳态帧及校准后的 10 帧均为零引擎 JS、零 VM API 入口。独立重生成的两组 SWIG 绑定与构建产物逐字节一致。

BitmapFont、LabelAtlas 和 TTFFont 保留载荷到销毁提交。BitmapFont 和 LabelAtlas 的脚本图集视图沿用 Web 的纹理引用合同，最后一个显式解绑者释放纹理。C++ 仍持有实际绘制使用的帧、字形和字体数据。两个 TTF 实例加载同一个文件，先销毁其中一个后另一个仍持有字体字节。两个内置 Label 的共享字体、换字体和首个节点销毁后的三张图像与 Web 逐字节一致。旧 BitmapFont 手写预清理分派已移除。[字体资源生命周期验收](acceptance/native-r4-20261204/font-assets-lifecycle.json)

Material 的绘制 pass 在请求阶段清理，共享 EffectAsset 引用随提交释放，另一材质的 pass 保持可用。Renderer 取得的 MaterialInstance 沿用清理 pass、不入 Asset 销毁队列的约定，同名 EffectAsset 注册替换及销毁顺序与 Web 一致。EffectAsset 在提交时释放自身 shader、technique 和组合数据。BufferAsset、SceneAsset 在提交时释放自身对缓冲区和场景的引用，外部持有者继续访问原对象。TextAsset 和 JsonAsset 的载荷通过同一专项复核。[渲染资产与 R4 整体验收](acceptance/native-r4-20261204/r4-closeout.json)

R5 接续 Prefab 与 Scene 的对象图组装、失败回滚、挂载和场景切换。

### R5 Prefab 与 Scene 交接验收

首批将 `SceneAsset.scene` 交给 SWIG 生成的访问器。脚本和 C++ 共用同一个场景引用，移除 JSB 缓存及对应手写 V8 读写分派。保留旧播放器的生成 `getScene`、`setScene` 适配。场景资源可以通过直接赋值或 TS 反序列化准备未激活的根，发布后由 Director 持有运行中的 Scene。销毁 SceneAsset 只释放资源自身的引用，保留当前场景和已激活的节点。[SceneAsset 交接验收](acceptance/native-r5-20261205/scene-asset-handoff.json)

第二批在 Native 平台的 JSB 加载阶段统一提交 Prefab 嵌套展开、挂载、属性覆盖和跨实例引用写入。Native 继续创建、复制并持有对象，加载编排复用现有生成绑定。当前 SDK 在装载时声明采用此路径，旧 SDK 沿用原有安装流程。加载失败时先撤销已完成的组装操作，恢复未激活占位根及目标表，释放临时克隆，再原样抛出异常。纯内置专项覆盖属性和引用写入失败、跨兄弟实例回滚、重试、共享 SpriteFrame 及挂载后激活。冻结 Web 的成功结果与 Native 一致，其失败后的临时对象保留行为作为差异记录。任意外部副作用和已激活根的回滚不在本批验收内。[Prefab 组装回滚验收](acceptance/native-r5-20261205/prefab-assembly-rollback.json)

第三批由 JSB 解析 SceneAsset、加载并组装未激活的场景，再经 SWIG 生成入口交给 Native Director。Director 按 Web 实测顺序迁移常驻根、请求旧场景销毁、调用资产释放服务并提交销毁，随后发出启动前事件、发布和激活新场景，再调用完成回调与启动后事件。迁移使用登记列表的快照，每次通知返回后读取该节点的当前登记；迁移或启动失败在该阶段停止，保留已发生的 Web 可观察变更及原始异常。重入验收分别观察卸载回调和启动完成回调中的当前场景，帧末排队验收检查在下一帧消费重入提交。加载失败和提交失败单列，纯内置场景切换完成后继续测量稳态执行和实际绘制。[场景切换与重入验收](acceptance/native-r5-20261205/scene-transition.json)

第四批补齐 Prefab、Scene 与 SceneGlobals 的动态 JSON 往返。夹具从实际对象读取序列化元数据及字段，生成引用表和 UUID 依赖，再由公开反序列化入口恢复。覆盖 PrefabInfo 与资源及根节点的循环、SceneAsset 与场景和组件的归属、多个场景共享全局配置，以及环境贴图与漫反射贴图共享立方体纹理。销毁后用原数据重建，验证 Prefab 可再次实例化、场景可再次激活、共享配置在旧场景销毁时仍能供另一个所有者使用。Native 动态读取的 JIT 与非 JIT 路径依据薄壳标注，通过现有 SWIG setter 提交 Fog 和 Shadows 的颜色值。测试写入端采用夹具的动态 JSON 格式，资产 UUID 通过现有反序列化结果回填。[序列化往返与重建验收](acceptance/native-r5-20261205/serialization-roundtrip.json)

**2026-12-05 纯内置收口。** Windows Release 复跑 39 项主表和 19 项已有 R5 专项，补齐以下检查。冻结 Web 以 `d0a2554f5` 为行为来源。Prefab 和场景准备失败后，Native 按本计划撤销临时图。冻结 Web 保留部分挂载及克隆标记的历史状态单独记录。

| 门禁 | R5 实测结果 |
| --- | --- |
| Prefab 实例化与临时引用 | 128 层纯内置图通过默认克隆、编译缓存复用、挂载激活及销毁。克隆同步和 JSB 批次初始化采用迭代遍历。注入构造失败及移除组件后失败，验证原始异常、临时克隆和组件销毁、目标表恢复及重试。 |
| Scene 加载、取消与异常 | Bundle 使用夹具传输场景 JSON，经现有预加载、加载与反序列化入口恢复未激活图，随后显式提交。补测真实 Prefab 组装中断后旧场景保持发布、取消帧末请求后包装可回收，以及旧场景停用监听器抛错时停止提交并重试。 |
| 生命周期、生成绑定与 VM | 复核 SceneAsset、SceneGlobals 与 Director 提交的 SWIG 生成入口。复跑动态 JSON 往返、共享引用与循环引用，纯内置图在 VM 重建前后均完成创建、激活并销毁。 |
| 执行与绘制 | 分别记录加载、实例化和切换区间的 VM 入口与引擎 JS 调用，切换后对非空纯内置场景采集帧内及帧间数据并复核实际像素。R6 继续使用整帧驱动和维护的独立验收门禁。 |

[R5 纯内置收口记录](acceptance/native-r5-20261205/r5-closeout.json)

### R6 Native Director 帧驱动与维护验收

首批在 Windows Release 验收非空纯内置场景的自动帧、RAF 与 Promise 顺序、定时器取消、暂停与恢复，以及手动单步。自动帧由 Native Director 推进，暂停帧仍按绘制、维护、帧结束的顺序运行。单独复测维护时钟严格边界、长帧限一次收缩、重入、析构顺序和原始异常。脚本兼容池的截断和可观察回调沿用原合同，其 VM API 记录与纯内置整帧窗口分别保存。

Root 退役池在 GC 期间停止参与维护，并在下一安全维护或登记边界从容器列表移除。三个相邻用户池的索引恢复为 `[0,1,2]`。Native 池在收缩时直接执行 SWIG 默认销毁方法对应的 C++ 实现，仍按当前配置调用显式覆盖。以私有数据属性维护池中包装引用后，实际收缩帧的 VM API 入口由 24 降为零。Camera、Graphics、RenderRoot2D 和 UITransform 非空场景测得 40 个观测模型中有 24 个在自动帧维护中退出池，像素由红变绿。272 个稳态帧及对应帧间的引擎 JS 调用与 VM API 入口均为零。[R6 帧驱动与维护验收](acceptance/native-r6-20261205/director-frame-maintenance.json)

### R6 Native 输入、窗口变化与事件派发验收

R6 的平台输入、窗口变化、Node 传播及 Director 运行时事件只交付 C++ 处理器。内置控件、布局和默认渲染对这些事件的响应也在 C++ 完成。当前仓库直接接管默认 resize，沿用已安装适配器的公开投影边界，实施不依赖 `@cocos/engine-platforms` 源码。实窗严格验收覆盖整个调整区间，检查系统窗口、渲染窗口、画布及 UI 实际尺寸，并确认帧内、帧间均零引擎 JS、零 VM API 入口。透过 JSB 主动读取尺寸的检查在计量区间外执行。

Windows Release 通过播放器自身的 Win32 窗口投递鼠标移动、按下和松开，并用 `SetWindowPos` 改变实际客户区，事件经过 SDL 和正常平台循环。SDL 在释放捕获时可能提供窗口 ID 0。Windows 平台为该鼠标键保留按下窗口，在缺失松开窗口时完成原手势，避免无效 ID 使输入队列反复失败。测试中的 Native Button 和 Sprite 按下变色、松开复原。窗口从 800×600 变为 644×461 后，屏幕、相机渲染窗口与 Widget 布局同步更新。另在独立诊断进程复跑指针接入、窗口通知与 VM 重启。覆盖范围为自动生成的桌面鼠标消息与窗口操作，物理触屏和混合场景另行验收。

两次交互样本在操作结束后的 140 个帧及对应帧间均为零引擎 JS、零 VM API 入口。另一次非空 Graphics 场景有 206 个稳态帧及正校准后 10 个帧，帧内与帧间同为零，GPU 像素读回由红变绿。39 项纯内置主表对比冻结 Web 基线，36 项一致，3 项双方均无可用入口。操作发生时，移动和按下合计有 12 次帧内 VM API 入口，松开有 2 次，引擎 JS 调用均为零。窗口变化有 86 次帧内、136 次帧间 VM API 入口，帧间的 `onResize` 兼容路径执行了 12 次 JS 函数。窗口变化过程的兼容回桥仍待在 R6 收口。[Windows 输入、窗口和整帧验收](acceptance/native-r6-20261205/input-window-dispatch.json)

普通 2D 窗口的已登记附件和渲染资源随默认建图一起在 NativePipeline 更新。尺寸变化帧的 VM API 入口由 86 次降为零。显式强制调整、自定义构建器、相机定制和已注册渲染回调继续走相应路径。真实离屏 RenderTexture 从 32×32 改为 48×24，中心像素从红变绿，257 帧及校准后 10 帧的帧内、帧间均为零引擎 JS、零 VM API 入口。另用纯内置图与冻结 Web 逐项核对 `purgeDirector`、帧末 `end` 与 `reset`。三项的定时器取消、常驻节点、Asset 缓存、延迟销毁、回调顺序和重启结果一致。[默认 2D 窗口资源与 Director 销毁验收](acceptance/native-r6-20261205/render-resize-and-director-teardown.json)

Native 指针派发和清理直接使用 Node 包装上与登记身份匹配的处理器数据。遇到属性 getter、视图替换或身份不匹配时，保留原有查询和异常传递。无额外包装保活。Windows 实窗鼠标移动、按下、松开，以及冷节点的原生触点取消、清理均验证为零 VM 入口。鼠标异常夹具通过正常 Native Input 宿主检查原始抛出对象及下一次派发，触摸夹具覆盖已登记处理器的显式清理覆盖。

窗口事件的数值字段更新、设备像素比和标准数学运算改用现有 Native 实现后，实窗调整的帧间入口从 136 次降为 38 次。该检查点仍执行 `@cocos/engine-platforms` 预打包 `jsb-adapter/web-adapter.js` 中窗口状态投影及 DOM 通知的 12 次 JS 函数。[输入清理和窗口回桥复验](acceptance/native-r6-20261205/input-cleanup-and-window-projection.json)

后续堆栈复核定位到 `Size` 与 `Rect` 的 16 次首次数值字段写入。新建的普通对象使用现有 se 数据属性入口，继承 setter、代理及可替换构造路径按原规则写入。`View` 解析到原 SWIG `Root.resize` 方法、标准 Native 接收者及无须转换的尺寸参数时，直接调用 C++。Windows Release 复验把尺寸变化帧间的 VM API 入口从 38 次降至 20 次。真实按下、松开、尺寸变化帧内和调整后的稳态均为零。迁移前的历史提交 `49402ea88a` 提供可读的 Window 与 EventTarget 源码，用于核对窗口及画布状态写入先于 DOM 通知的顺序。验收播放器加载 `@cocos/engine-platforms@1.0.6` 的实际产物，该包在尺寸变化期间仍执行 12 次适配器 JS 函数。R6 的实窗零入口门禁仍开放。[窗口字段堆栈与回归](acceptance/native-r6-20261205/window-layout-projection.json)

实窗验收 `--native-desktop-input` 检查完整交互区间，尺寸变化帧间仍有 VM API 或引擎 JS 时，`zeroResizeGapVM` 失败。`--native-desktop-input-diagnostic` 保留观测数据以便继续定位。最新的 39 项纯内置主表与冻结 Web 基线对比，36 项轨迹和状态一致，3 项两端均无可用入口。Graphics 样本的模型池从 40 收缩为 16，像素由红变绿，256 个稳态帧及校准后 10 帧的帧内、帧间均为零引擎 JS、零 VM API 入口。

实窗严格用例另覆盖 `jsb.window` 的 inner、outer 和 client 尺寸，以及画布和 `screen` 的尺寸投影。当前包的全局 `window.innerWidth/innerHeight` 与 `jsb.window` 读值存在差异，作为适配器兼容基线记录。旧路径的 `--native-desktop-resize-notify` 结果保留为用户事件阶段的对照证据。[窗口状态与通知记录](acceptance/native-r6-20261205/window-layout-projection.json)

**2026-12-05 纯内置收口。** Native Director 接管系统 resize，按窗口 ID 更新渲染窗口，执行内置分辨率策略，更新 Widget 与 Canvas。现有 se 只同步已公开的尺寸数据。Native 路径不调用 `jsb.onResize`，适配器产物与原安装包逐字节一致。Windows Release 实窗从 800×600 变为 644×461，渲染窗口、画布和 `screen` 随之更新，Widget 横坐标从 410.67 变为 431.03。真实鼠标按下、松开、调整尺寸和各自稳态区间的帧内、帧间均为零引擎 JS、零 VM API 入口。39 项主表与冻结 Web 基线对比，36 项一致，3 项两端无入口。Director `purgeDirector`、`end`、`reset` 三项一致。实测模型池从 40 收缩为 16，离屏目标调整为 48×24，两组 GPU 读回均由红变绿。[最终复验与命令](acceptance/native-r6-20261205/r6-closeout.json)

下列日期批次记录当时采用的迁移方案。任何旧包支持、兼容分派或回退验收描述均为历史，现行清理和发布要求见 [R7 退场清单](#r7-c-与-jsb-过渡文件退场清单)。

### R7 安装入口与公开面首批复核

`_TouchClaimsView` 只为触摸声明数组代理保留 Native 终结器，安装在 se 的私有对象中。当前 SDK 完成指针初始化后退出 `_installPointerDispatcher` 和 `_installInputPointerRoute` 两个默认登记入口。标准路由直接通过 C++ 交接，旧 SDK 的函数参数协议和显式替换仍可使用原入口。`_installPointerSources`、`_installPointerCaches` 和 `_installNativeTouchManager` 已由各自的初始化流程退役。其余仍有初始化、序列化、旧 SDK 或 VM 重建调用方的入口，按调用链继续核对。

| 脚本可见范围 | 首批复核结论 |
| --- | --- |
| `Asset`、`Node`、`Component` 及适用的公开子类 | 保留公开查询、构造或工厂、属性和序列化入口。资源和 2D 类型沿用[范围清单](native-2d-class-scope.md)，已有外部 API 如 `director`、`Touch` 按原入口提供。 |
| C++ 对象与运行时服务 | 旧脚本组件入口仅保留为历史验收记录。原生 `NodeActivator`、`ComponentScheduler`、`RuntimeEventTarget`、`ViewResize` 和触摸声明控制器均不公开为绑定类。现有 `cc.NodeActivator` 是 TS 导出的兼容面，R7 首批保留。 |

scene、2d、assets、render 的八份 SWIG 产物独立重生成后与 CMake 构建产物逐字节一致。对应 `.i` 和生成产物无直接脚本后端引用。手写层的 `NativeNodeRuntime`、`NativeScreenAdapter`、输入及事件适配等仍有直接 V8 依赖，源码和 SDK 指纹分派也仍有存量调用。R7 整体后端无关门禁继续开放。[首批审计与 Windows 复验](acceptance/native-r7-20261205/installer-and-public-surface.json)

### R7 窗口投影与内置输入 se 迁移

窗口尺寸投影和内置 View 策略登记交给 `NativeScreenProjection`。该编译单元只处理现有 se 值和 C++ 布局。`NativeScreenAdapter` 继续负责历史 JSB 描述符检查和严格调用兼容，再将已选择的数据交给投影层。鼠标和触摸缓存的标准数值字段、缓存接收者身份及平台数据包字段写入已经改用 se。有副作用的访问器、代理、扩展字段和已暴露的实时缓存视图仍走原有兼容路径。

此批未修改 SWIG 配置或新增 se API，八份生成文件的哈希与 R7 首批一致。Windows Release 39 项纯内置主表中 36 项与冻结 Web 一致，3 项两端无测试入口。真实鼠标按下、松开及实窗调整全程零引擎 JS、零 VM API 入口。两项 View 专项和三项指针专项通过。当前 se 在各后端的自有数据属性写入和对象身份能力仍有差异，投影保留原配置门控。`NativeScreenAdapter` 的描述符校验和脚本覆盖回退，以及输入边界的描述符读取、异常和微任务处理仍待收敛。[批次复验](acceptance/native-r7-20261205/screen-and-input-se.json)

### R7 平台鼠标与触摸直接派发

Native Director 驱动的播放器把平台鼠标、触摸和鼠标进出窗口事件直接写入 C++ 指针队列。默认批次在 Director 输入阶段按鼠标先于触摸、同类事件先进先出处理。复用既有命中优先级、节点捕获／目标／冒泡、触摸领取与取消及 `preventSwallow` 规则。已挂载的内置处理器负责派发，脚本兼容处理器和监听器不参与该批次，`once` 登记也不会被提前消费。平台事件入口和该批次的派发均不调用 JSB adapter 或 se。显式旧脚本数据包及其他输入类别继续由已有兼容路径消费。

Windows Release 使用真实 Win32 鼠标消息和实窗尺寸变化，并在同一纯内置场景从 C++ 平台事件总线注入触摸开始、移动、结束、重新开始和取消。每个操作的过渡和稳态均通过帧内及帧间零引擎 JS、零 VM API 入口检查。C++ 指针派发、运行时事件、指针数据包及 Button 输入四个专项通过。39 项纯内置主表中 36 项与冻结 Web 基线一致，3 项两端无入口。触摸验收覆盖引擎的平台事件入口，下层触摸硬件驱动另验。[批次复验](acceptance/native-r7-20261205/platform-pointer-native.json)

### R7 指针直派后的 JSB 清理

删除平台事件桥中无调用方的 `accessCacheArgObj`。当前 SDK 成功安装公开 `Touch` 构造后移除 `_installNativeTouch`。Node、变换和触摸元数据交给当前指针门面后，分别移除 `_installNodePointerMethods`、`_installPointerTransformMethods` 和 `_installPointerTouchMethods`。`_installPointerDispatcher` 和 `_installInputPointerRoute` 沿用初始化后退役的时点，清理仅匹配原生登记的函数，并保留脚本替换的描述符。元数据登记和退役在 VM 重建后重新运行。

旧版两参数 Touch 初始化和函数参数形式的指针登记仍保留原入口。显式脚本数据包、缓存视图、输入帧兼容入口及鼠标和触摸状态绑定仍有调用方。沿用现有 se 和 SWIG，生成绑定、Web 实现和纯内置平台事件直派规则均保持原样。

Windows Release 39 项纯内置主表中 36 项与冻结 Web 基线一致，3 项两端无测试入口。真实鼠标、实窗调整及从 C++ 平台事件总线注入的触摸在过渡和稳态均通过帧内、帧间零引擎 JS 和零 VM API 入口检查。非空 Graphics 场景的 Native 池从 40 收缩到 16，采样区间同样通过零入口检查。四项指针专项通过。另用当前资源束的副本切到旧初始化分支，验证两参数 Touch、旧指针登记和实窗门禁。[批次复验](acceptance/native-r7-20261206/pointer-adapter-retirement.json)

### R7 窗口和输入兼容边界

Screen、View 和 Widget 兼容安装器通过现有 `se::Object::defineOwnProperty` 替换匹配的数据方法，保留原属性标志。标准 `Root.resize` 由现有生成绑定标识方法和接收者后直接调用 C++，自定义方法和需要强制转换的参数沿用兼容调用。输入帧清空队列和指针缓存长度时，已确认的可写数据属性通过 se 更新，代理、访问器、只读处理及事件顺序沿用原路径。

现有 se 的 V8 实现先执行 `Has` 再执行 `Get`，直接替换兼容代码的 `Get` 会多执行代理陷阱。se 没有等价的无副作用自有描述符和绑定函数目标查询，也无法替代兼容路径的访问器安装、原异常对象捕获与重抛、外层队列微任务检查点，以及任意接收者的调用。上述直接后端调用仍有调用方，保留在各自的兼容边界。R7 后端无关门禁继续开放。沿用现有 se 和 SWIG，纯内置平台指针派发仍直接走 C++。

Windows Release 复跑 39 项纯内置主表，36 项与冻结 Web 基线一致，3 项两端无测试入口。实窗鼠标、调整窗口和平台事件总线注入触摸的 8 个操作，以及非空 Graphics 场景容器收缩，均通过帧内和帧间零引擎 JS、零 VM API 入口检查。View 与输入的六项兼容专项通过。八份 SWIG 产物哈希一致。[批次复验](acceptance/native-r7-20261206/screen-and-input-compatibility-boundary.json)

### R7 默认 2D 构建器登记

内置构建器在 JSB 构造时向 Native 登记实例和两种相机渲染事件，材质初始化成功后再报告就绪。C++ 仅在正式构建器表的当前条目仍为该实例、材质已就绪且相机、显式 resize 和回调状态允许时直接构图。用 `setCustomPipeline` 替换同名构建器后继续使用其自己的实现，恢复原实例后可以重新进入 C++ 路径。相机渲染回调仍在兼容构图路径按原顺序触发。登记通过既有 se 对象和内部 JSB 入口交接，公开 API 和 SWIG 接口保持原样。

脚本 ID、源码指纹与行列坐标已退出默认 2D Native 帧的准入条件。未带登记协议的旧资源束继续走原有安装与渲染兼容路径。该路径及几何适配仍有源码观察调用方，R7 整体后端无关门禁继续开放。

Windows Release 使用带显式登记的 Native 资源副本，特意改变内置模块的字节和行号。39 项纯内置主表中，36 项与冻结 Web 基线一致，3 项两端无测试入口。实窗 8 项操作及非空 Graphics 场景的 260 个采样帧和校准后 10 帧，帧内及帧间均为零引擎 JS、零 VM API 入口。新旧资源的渲染专项分别通过初次 VM 和重建 VM，覆盖自定义与同名替换构建器、相机回调顺序及 viewport 像素。8 份 SWIG 产物哈希一致。运行验证使用导出资源副本，资产源文件另外通过 TypeScript 转译。[批次复验](acceptance/native-r7-20261206/builtin-2d-registration.json)

### R7 几何适配显式登记

Native 几何扩展安装缓存和共享缓冲区访问器后，登记 Native 原型、属性名和视图类别。C++ 复用已登记的原型和字段布局安装对应适配，无需解析函数体或调用探针寻找闭包内的缓存键。Native 渲染模块另外登记 Sphere、AABB、Vec3、Mat3 的构造器及相交查询对象，在已知对象上安装计算适配。启动时保存的 `Math.abs`、`Math.sqrt` 身份用于判断原有调用合同是否成立。安装期间遇到用户 getter 或替换的数学函数时保留计算方法原有实现。原始共享缓冲区布局及 Web 路径保持原样。

显式登记的几何适配不再依赖构建器安装时识别 SDK。缺少登记的旧包沿用原来的安装路径。旧渲染辅助、容器等路径仍使用其原有 SDK 识别，通用绑定后端无关门禁继续开放。

Windows Release 的四组几何专项均通过初次 VM 和重建 VM。显式登记覆盖 16 个几何方法或访问器及 28 个共享视图入口。Math getter 在安装时未被调用，运行时回退仍可见。沿用旧指纹的资源包继续安装兼容几何适配，未知指纹的旧包继续使用原方法。39 项纯内置主表与冻结 Web 基线逐项比对，36 项一致，3 项两端无入口。实窗 8 项操作和非空 Graphics 场景的 259 个采样帧及校准后 10 帧均通过帧内、帧间零引擎 JS 和零 VM API 入口检查。8 份 SWIG 产物哈希一致。新登记在 Native 导出副本上实测，两处 TS 源文件另外通过转译。[批次复验](acceptance/native-r7-20261206/geometry-registration.json)

### R7 容器维护显式登记

Native Pool 模块显式登记构造器、父类、管理器和阈值计算函数。C++ 在该次登记安装 Pool 的分配、回收、收缩和销毁入口。Native Director 登记管理器与 Pool、RecyclePool、CachedArray 的默认 `tryShrink` 函数身份，并通过现有事件桥能力选择回调调用方式。显式登记的管理器直接安装增删及帧维护入口。容器收缩期间仍按原顺序读取实际方法和存储，保留用户覆盖、代理赋值、析构和异常交付行为。

显式登记免除构造器、容器方法和回调适配器的指纹及源码检查。已发布资源包仍可使用 `_installFrameMaintenance` 和原 Pool 安装协议。两条路径共用 C++ 维护时钟与收缩行为。Web 实现、se API 和 SWIG 接口保持原样。

Windows Release 的新旧登记专项在首次 VM 和重建 VM 中均通过，共同用例的行为和 VM 计数一致。专项覆盖三类容器的实际收缩、析构回调、代理、异常及重入。非空 Graphics 场景的 Native 池从 40 收缩到 16，264 个采样帧和校准后 10 帧均通过帧内、帧间零引擎 JS 和零 VM API 入口检查。真实鼠标、实窗调整和平台事件总线注入的触摸共 8 项，同样通过零入口检查。39 项纯内置主表中 36 项与冻结 Web 基线一致，3 项两端无测试入口。8 份 SWIG 产物哈希一致。显式登记在 Native 导出资源副本上实测，两处 TS 源文件另行通过转译。[批次复验](acceptance/native-r7-20261206/container-registration.json)

### R7 Native 窗口 Canvas 尺寸登记

标准 Native adapter 的打包流程在初始化后登记 `HTMLCanvasElement` 构造器、原型及 `width`、`height` 的默认 getter。Root 安装时只替换当前描述符仍指向登记函数的 getter，保持 setter 和属性标志，并独立处理宽高两项。已经替换的 getter、替换的构造器及其他 Canvas 实现继续按实际描述符运行。登记沿用现有 se，VM 重建时重新登记。Native 实窗 resize 继续通过 C++ 更新尺寸。

缺少登记的已发布资源包继续使用原来的来源和源码检查。当前登记路径无需该检查，也无需 `@cocos/engine-platforms` 源码。打包只给标准 Native adapter 的两个输出追加登记，Web 和其他 adapter 产物保持原样。

Windows Release 五组 Canvas 专项均通过首次 VM 与重建 VM，覆盖改写 getter 并移动脚本文件、单独覆盖 width、同时覆盖宽高及两种旧资源包路径。真实鼠标、实窗调整和从 C++ 平台事件总线注入的触摸共 8 项操作，另有非空 Graphics 场景 265 个采样帧及校准后 10 帧，均通过帧内、帧间零引擎 JS 和零 VM API 入口检查。39 项纯内置主表中 36 项与冻结 Web 基线一致，3 项两端无测试入口。打包实测 40 个其他产物逐字节一致，8 份 SWIG 生成文件哈希一致。运行使用装入实测打包产物的 Native 导出副本。[批次复验](acceptance/native-r7-20261206/canvas-dimensions-registration.json)

### R7 Root 模型工厂与 Model 构造登记

Native Model 壳显式登记生成绑定的构造器、默认 `_ctor` 和设备管理器。Root 模型工厂用生成构造器及实际构造钩子的身份选择 C++ 池。设备 getter 若被覆盖，则通过现有脚本构造路径读取实际值。直接构造和自定义派生类型共用原有生成绑定和包装缓存，只有匹配登记身份的默认 `_ctor` 交给 Native 初始化设备引用。项目的构造器及覆盖方法仍按原顺序运行，原有构造缓存、池归属和复用规则保持原样。

显式登记路径无需 SDK 指纹和函数源码。缺少登记的旧资源包继续使用原有构造识别及兼容分派。Web、se API 和 SWIG 接口保持原样。

Windows Release 五组 Root 工厂专项均通过首次 VM 与重建 VM，覆盖默认直接构造、项目覆盖模型构造、设备 getter 和构造缓存、自定义子类与异常重试、旧资源包。356 个专项观测区间均无引擎 JS。39 项纯内置主表中 36 项与冻结 Web 基线一致，3 项两端无测试入口。实窗 8 项操作和非空场景 252 个采样帧及校准后 10 帧，均通过帧内、帧间零引擎 JS 和零 VM API 入口检查。8 份 SWIG 生成文件哈希一致。运行使用改写默认构造函数体并显式登记的 Native 导出副本，Model 壳源码另通过 TypeScript 转译。[批次复验](acceptance/native-r7-20261206/model-factory-registration.json)

### R7 渲染管线转发登记

Native Root 薄壳将它定义的 `jsb.buildRenderPipeline` 默认函数和属性描述符一并登记。安装时核对登记函数、描述符快照和当前属性的身份，保留项目替换的转发函数。转发仍读取实际 Director 及其 `buildRenderPipeline`，保留接收者、回调顺序和原异常。Native 默认 2D 构图、自定义构建器及正式渲染回调沿用原有路径。

显式登记路径无需比较函数源码。不含登记信息的已发布资源包继续使用原识别入口。登记读取沿用 NativeNodeRuntime 安装阶段的 V8 自有属性描述符操作，避免触发访问器及 Proxy trap。现有 se 和 SWIG 接口保持原样，Web 实现保持原样。

Windows x64 Release 复跑五组渲染专项，每组覆盖首次启动和 VM 重建。用例覆盖等价函数体改写、项目自定义转发及构建器、旧包回退、相机渲染回调顺序和原异常透传。39 项纯内置主表逐项对照冻结 Web 基线，36 项可观测结果一致，三个资产类型在两端均不可用。实窗八项操作覆盖鼠标、触摸和尺寸变化，其中触摸从 C++ 平台事件入口注入。非空场景采样覆盖 256 帧及校准后 10 帧。两组采样的帧内和帧间均为零引擎 JS、零 VM API 入口。八个 SWIG 生成文件与上批逐字节一致。当前包夹具基于已有 Native 导出的副本，另对 Root 薄壳源码执行 TypeScript 转译。[批次复验](acceptance/native-r7-20261206/pipeline-forwarder-registration.json)

### R7 RenderScene 主光源登记及剩余入口复核

`RenderScene.mainLight` 由 Native 薄壳登记默认 getter。安装时匹配登记身份、描述符快照和原型当前属性；项目自定义 getter 即使源码相同也保留。默认 getter 继续以实际接收者动态调用 `getMainLight()`，保留描述符、返回原值及异常。本节点沿用 SWIG 的 `getMainLight`，当前包无需函数源码识别。无登记的已发布包继续使用旧检查，登记读取沿用现有 V8 自有属性描述符操作。

| 剩余入口 | 真实调用方及处置 |
| --- | --- |
| SDK 和项目内置管线模块指纹 | [V8 脚本编译](../native/cocos/bindings/jswrapper/v8/ScriptEngine.cpp#L821)仍通知 NativeNodeRuntime 记下匹配的 script ID。`setCustomPipeline` 注册名为 `Builtin` 的构建器时，已登记默认 2D 与旧包兼容安装分开。旧版 Forward、反射、Bloom、后处理及几何缓存仍有指纹、源码或 script ID 调用。保留旧包入口，未扩展名单。 |
| 管线布局解码 | `PIPELINE_INIT` 处理压缩布局时，当前包显式登记 Inflate 构造器和 decompress。旧包仍可走源码识别。两条路径均检查内建 TypedArray、Symbol species 和属性布局，未匹配时执行原用户可覆盖的路径。 |
| Prefab 和诊断函数 | `configurePrefabExpansion` 检查组装工具的源码及 script ID，涵盖目标表、覆盖及 JIT/非 JIT 创建。渲染诊断断言和格式化仍识别 SDK 实现及其内建依赖。后续可给引擎自有闭包显式登记，分别保留可覆盖路径。Prefab 的加载、组装和序列化职责仍在 JSB。 |
| 现有兼容登记 | Root 转发、Model、Canvas 尺寸、容器与已登记的几何路径仍留缺少登记的旧包入口。旧帧回调经 `jsb_frame_maintenance` 调用 `is_native_frame_callback_bridge` 识别旧桥；新包已显式交付。 |
| 直接 V8 手写边界 | `NativeNodeRuntime` 的描述符、函数身份与异常处理仍直接使用 V8，`NativeScreenAdapter` 保留窗口与 View 兼容分派，`NativeCallbackStorage` 仍在识别 Array.push 内建项，输入、事件与 Prefab 兼容模块仍有原始值及异常边界。现有 se 缺少被动自有描述符查询，无法直接代换后维持 getter、Proxy 和失败合同。R7 后端无关整体验收继续开放。 |

Windows x64 Release 的登记、项目覆盖及旧包专项各通过两个 VM。验证实际 RenderScene、借用 getter、动态方法读取、原异常以及渲染和相机回调顺序。39 项纯内置主表中 36 项与冻结 Web 基线一致，三个资产类型在两端均不可用。八项实窗操作与非空场景 260 帧及校准后 10 帧的帧内、帧间均为零引擎 JS、零 VM API 入口，触摸由 C++ 平台事件入口注入。八份 SWIG 生成文件逐字节一致。当前包使用已有 Native 导出的副本，另对 RenderScene 薄壳做了 TypeScript 转译。[验收记录](acceptance/native-r7-20261206/render-scene-main-light-registration.json)

### R7 管线布局解码登记

Native 渲染薄壳在已有的 `renderPipelineServices` 安装包中交付默认 Inflate 构造器和 decompress。C++ 在安装时保存这对引用，解码前核对实际构造器及方法的身份。保留对内建类型、继承字段、访问器和 Proxy 的原有保护。缺少登记的旧包继续使用原源码识别，登记不完整的当前包走原脚本解压。自定义解压保留返回缓冲区、取值顺序及原异常，Native 解码拒绝的输入仍由原解压器给出错误。

Windows x64 Release 的显式登记、Factory 访问器及旧包配置各验证两个 VM。每个 VM 的 514 个布局样本中，473 个有效样本的字节摘要与缓冲容量一致，覆盖未观察到引擎 JS。41 个损坏样本的原错误一致。专项也覆盖自定义 decompress、构造器 Proxy、TypedArray 及继承访问器、登记快照和 Factory 取值顺序。登记读取与内建类型检查仍沿用现有 V8 安装及解码边界，se 与 SWIG 接口未改。

39 项纯内置主表中 36 项与冻结 Web 基线一致，其余三个资产类型在两端均不可用。八项实窗操作与非空场景的 192 帧及校准后 10 帧均保持帧内、帧间零引擎 JS 和零 VM API 入口，触摸由 C++ 平台事件入口注入。八份 SWIG 生成文件逐字节一致。当前夹具基于已有 Native 导出的副本，并单独转译了渲染薄壳。[验收记录](acceptance/native-r7-20261207/layout-codec-registration.json)

### R7 C++ 与 JSB 过渡文件退场清单

以当前 Native 导出包为唯一运行输入。旧 SDK、旧整包、旧资源读取分支和 OFF 脚本运行时均退出发布范围。下表中的旧入口是待删除的源码，不形成独立的加载路径或验收义务。前述及下述有日期的验收保留当时结果。

**加载、组装与运行的分层边界。** 脚本侧沿用 `AssetManager` 和 `Bundle` 解析资源请求、调度文件与网络读取、处理依赖。Native 提供底层 I/O、下载和解码能力。JSB 使用现有 TS 序列化器处理包中的 Scene／Prefab，负责反序列化、实例化、共享及循环引用恢复、嵌套展开、覆盖和组装回滚。JSB 经 SWIG 创建未激活的 Native 对象、写入字段和提交挂载关系。Native 持有对象和缓存并维护运行时关系。C++ 不负责场景组装或包内 Prefab 的 `instantiate`，现有纯 C++ 图复制及缓存原语继续作为内部能力并独立验收。

JSB／TS 准备 Scene 后，脚本 Director 负责切换、常驻节点交接、激活和 `tick`。Prefab 同步返回未挂载的实例根，后续按挂载后的层级状态激活。正式包验收分别记录加载与组装、场景切换和激活后的帧阶段。

**迁移顺序**

1. **建立正式导出和直接加载。** 通过现有 Native 导出入口产出无用户自定义脚本的包。播放器按实际入口启动，由脚本侧编排 Bundle 加载，由 JSB 反序列化、实例化并组装未激活的 Scene 或 Prefab。Scene 准备完成后由脚本 Director 切换和激活。覆盖完整导出物，夹具只用于观察，不替换启动脚本或补装私有入口。
2. **收口当前 SDK。** 按模块核对从 `*.jsb.ts` 到生成绑定和 Native 宿主的调用链。内部调用迁回 C++ 宿主，脚本需要的既有公开操作接到生成绑定和现有 se。依赖缺口记录到对应门禁。
3. **删除兼容入口。** 随替代单元删除旧 SDK 和 OFF 兼容入口、旧计划、编译条件与注册项。清理 `_install*`、方法标签、描述符接管、旧数值分派及源码、坐标和整包指纹选择。已有用户组件入口和回桥的移除结果继续验收，残余构建引用一并删除。
4. **分节点验收和提交。** 每批检查正式导出包加载、对应专项、SWIG 可复现性、纯内置主表和相关实窗或非空场景帧行为。核对 Native 以外的源码差分与公开面，再分别提交实现和验收。

**当前包接线门禁。** 对外公开的 Native 类型使用 SWIG 生成绑定，各目标类型沿用一个对应的 `.jsb.ts` 薄壳。通过移除对应旧入口验证当前 SDK 的实际调用链。普通参数、序列化元数据及包装适配留在薄壳或现有 se 边界。脚本 Director 编排帧阶段，Native 执行已接入的组件、对象及渲染业务。

**兼容入口退场门禁。** 最终产物删除旧包和回退路径的注册名、分派实现和构建项。仅迁移文件或增加生成转发器仍未删除对应路径。正式导出物须独立完成启动、加载、激活、绘制与 VM 重建。

#### R7 Native 内部 API 脚本导出门禁

适用于所有 Native 实现的类，包括 Node、Sprite、Label、RichText、Scene、Director、Scheduler、Root 及其基类和子类。以 `_` 开头的 Native 方法、属性、静态成员和绑定辅助方法一律归内部 API。SWIG 只为确认属于用户公开 API 的成员生成脚本入口。对会被自动遍历到的内部 C++ 成员用 `%ignore` 排除，删除面向脚本的内部 `%extend` 声明、转发和手写注册。组装和序列化仍由 JSB 负责。序列化字段名与类元数据按数据合同处理，带下划线的序列化键本身不产生 Native 脚本访问器。

内部接口在 C++ 宿主之间直接调用。JSB 薄壳和用户脚本都不得调用这类接口，包括动态属性访问。发布后的 `jsb` 命名空间、构造器、实例及其原型链上均不可见。启动时短暂注册后再删除、改名导出、放入内部命名空间或设置为不可枚举均不满足门禁。

下表记录历史 `scene.i` Director 扩展的退场过程。恢复基线后，场景切换、系统登记和 Scheduler 使用脚本 Director 的原有入口，Root 由脚本 Director 按现有绑定接入。

| 历史内部入口 | 当时的迁移结果 |
| --- | --- |
| `_commitPreparedScene` | 已退场。JSB 通过公开的 `runSceneImmediate` 完成组装后调用 SWIG 生成绑定。Native Director 执行场景提交、常驻节点交接和激活。 |
| `_registerSystems`、`_addSystem`、`_unregisterSystem`、`_getSystems`、`_registerScheduler`、`_bindScheduler` | 已退场。系统登记、移除和 Scheduler 替换经公开 SWIG 入口交给 Native Director。JSB 保留公开对象身份和排序后的查询视图，帧中的队列、顺序和默认调度由 C++ 管理。 |
| `_registerRenderPipeline`、`_selectBuiltinPipeline`、`_getRenderRoot`、`_trySetRenderRoot` | 源码已移除。NativePipeline 使用已选中的内置构建器，Root 初始化时由 Native 登记当前 Director 的 Root。脚本构建沿用现行渲染回调。 |
| `_enableNativeUIQueue`、`_addUIRenderer`、`_removeUIRenderer`、`_markUIRendererDirty`、`_flushUIRenderers` | 源码已移除。Native UI 渲染器和队列管理器直接完成登记、脏标记、移除与提交。 |

**验收。** 逐类核对 `.i` 声明、可复现的 SWIG 产物和手写注册，检查实例、静态成员、继承链及 `jsb` 运行时公开面。扫描所有 `*.jsb.ts`、启动代码和生成包中的对应调用及动态访问。确认内部 API 没有脚本绑定记录，也没有 SDK 内部调用残留。复验公开 API 和正式导出包的冷启动、Scene／Prefab 组装及场景切换，复跑纯内置主表和稳态帧驱动验收。Web 保持原实现。

#### C++ 与 JSB 清理对象

| 文件或模块 | 接入点与退出条件 |
| --- | --- |
| `NativeNodeRuntime.*`、`jsb_node_shell.*`、`node.jsb.ts` | 核对 Node 包装、组件视图、编译观察、模块注册和重建。让现有 se 管包装，SWIG 管公开 API，JSB 交付序列化字段。移除通用旧安装、描述符接管、标签、分派和编译观察挂钩。 |
| `NativePrefabPlan.*`、`prefab.jsb.ts`、`scene.jsb.ts`、`scene-globals.jsb.ts` | JSB 负责反序列化、实例化和组装。C++ 提供对象工厂、字段与挂载操作、缓存持有和场景提交。删除旧计划、旧 clone 分派及旧资源读入分支。 |
| `jsb_scene_manual.*`、`jsb_pipeline_manual.*`、`root.jsb.ts`、RenderScene 与 Model 薄壳 | 核查 Root 池包装表、`destroy` 读取和当前管线设置。现有 se 可表达的公开及加载操作接到生成绑定。删除旧 Root、Model、管线转发别名和身份选择。仍有当前调用的底层适配列入后端无关门禁。 |
| `NativePipelineInflater.*`、`rendering/custom/*.jsb.ts` | 维持 Native 默认布局解码和构图。使用正式登记处理仍对外开放的扩展。删除旧 Inflate 识别、源码与坐标识别及回退入口。 |
| `NativeScreenAdapter.*`、`NativeScreenProjection.*`、`bindings/event/EventDispatcher.*` | 默认调整、输入和事件留在 Native。核对窗口、应用状态、键盘和控制器等实际调用。删除旧转送和兼容描述符，仅保留现行平台入口所需的适配。 |
| `jsb_input_frame.*`、`jsb_input_dispatch.*`、`jsb_pointer_*`、`NativePointer*`、`jsb_node_events.*`、`input/*.jsb.ts` | 默认数据包由 C++ 入队、消费及派发。清理旧数据包协议、源安装、缓存投影与 Node 原型接管。保留公开的输入值及其正式绑定。 |
| `NativeCallbackStorage.*`、`NativeCallbackTarget.*`、`NativeEventScope.*`、`core/event/native-event-bridge.jsb.ts` | 区分现行公开 API 的回调合同与旧安装、组件专用回桥。前者限于现有 se 和正式生成入口，后者清理。 |
| `NativeFrameTasks.*`、`jsb_frame_maintenance.*`、`NativeFrameMaintenanceCompatibility.*` | 保留 C++ 帧任务和容器维护，退出现行包仍用的旧登记后删除安装、身份识别与脚本默认分派。复验真实容器收缩、时钟及重入。 |
| `jsb_scheduler.*`、`NativeSchedulerCompatibility.*`、`jsb_systems.*`、`director.jsb.ts`、`scheduler.jsb.ts` | 保留已有公开系统与计时 API。系统登记、调度绑定及队列操作由 Native 执行。删除旧数字路由、安装入口及现行生成绑定中仍暴露的下划线内部成员。Scene 加载和组装留在 JSB。 |
| 组件与 Asset 的现行 `.jsb.ts`、2D 薄壳辅助模块 | 保留类 ID、序列化元数据和公开绑定。清除旧组件构造、启停、帧和事件回桥，以及已被实际 C++ 继承与生成属性取代的辅助入口。 |

#### NativeNodeRuntime.h 与 NativeNodeRuntime.cpp 退场门禁

1. **生产调用归零。** 核对头文件、符号、注册、私有入口、JSB 安装包、脚本编译观察和 VM 重建引用。当前包依赖接到对应 C++ 宿主和生成绑定，旧协议的独立调用直接删除。
2. **正式包路径取代旧协议。** 从未修改的无用户自定义脚本导出包冷启动并加载场景和 Prefab；覆盖 VM 重建、包装回收、取消、重入和失败原值。该验收使用发布时的入口和资源。
3. **绑定与执行通过。** 生成产物可复现，公开类型符合清单，内部类型隐藏，通用绑定只依赖现有 se。复跑专项、39 项纯内置主表、非空场景及实窗的帧内与帧间零入口。
4. **构建与诊断引用清零。** 删除文件、CMake 源码和编译项，改用当前活动夹具并通过实际编译链接。历史夹具和证据保留当时的源码与配置。

#### 历史退场清单与顺序

以下清单以当时的产品提交 `e0323f7834` 为准。`NativeNodeRuntime.cpp` 共 11,865 行。`cocos`、`exports`、`pal` 的 TS／JS 源码中，`_installNativeShell` 有 127 处文本命中，同一文件的探测和调用各计一次。按实际注册和调用链验收。统一入口拆成多个安装器、改名或把分派复制到另一个文件均不计为退场。

| 顺序 | 当时的待移除入口或分派 | 当时的迁移与验证 |
|---|---|---|
| 1 | `_installNativeUIQueue`、`_uiRendererQueue`、Director 备用 Scene 方法分派 | UI 队列使用现有 SWIG 命名方法。Scene 加载和 Prefab 组装使用现行 JSB 路径。验证实际绘制及 Scene 重入和失败恢复。 |
| 2 | `_installScheduler`、`_installSystems`、`schedulerRuntime`、`directorScheduler` | 使用现有 SWIG Scheduler／System 方法。JSB 负责公开回调适配和场景加载状态。验证计时、优先级、原始异常和 VM 重建。 |
| 3 | `_installNativeTouch*`、`_installPointer*`、`_installNodePointerMethods`、`_installInput*`、`_installEventPrototype`、`_installUITransformSignals`、`_installNativeEventContext` | 默认输入、窗口和渲染信号交由 C++ 直接处理。普通脚本显式调用公开 API 的语义按现行设计复验。 |
| 4 | `_installFrameStages`、`_installFrameMaintenance`、`_installNativeWidgets`、`_installUISiblingOrder` | 调度、容器、Widget 和 UI 排序使用 Native 宿主和 SWIG。验证真实实窗和容器收缩。 |
| 5 | `_installComponentActivation`、`_installComponentFrames`、`_installDestruction`、`_installSceneAdapter`、`_installNativeShell` | 先拆解仍活跃的 Node／Component 恢复、对象销毁、Prefab 构造和缓存、Asset、内置组件及渲染登记。将对象行为交给 C++，JSB 保留序列化、包加载、图组装和公开 API 适配。保留错误原值、重试及事务回滚。 |
| 6 | `NativeNodeRuntime.h/.cpp` 已退场 | 已删除通用分派与源码及构建引用，见本节最终验收。 |

每个节点使用现行导出链产生的无用户自定义脚本包验证，沿用现有 se 和 SWIG，不改 Web。源码变更、专项结果、39 项主表和实窗帧行为分别记录，验证后按功能提交。

**本轮已退场。** `f379fa7404` 删除旧 UI 队列安装和数字分派，删除 Director 的备用 Scene 绑定文件，加载状态由 JSB 持有。`327518ab61` 删除 `_installScheduler`、`_installSystems`、Scheduler `_dispatch` 以及对应的兼容文件和描述符接线。Scheduler、System 与内置 UIOpacity 定时器的启停、销毁专项通过。`c236e63e04` 删除 `directorEvents` 安装包和相关分派，现行公开事件调用、渲染回调及 VM 重建专项通过。

**正式导出验证。** `c236e63e04` 的 Windows Release 玩家直接启动 CLI 导出的纯内置 Scene 与 Sprite Prefab。27 个资源文件原样交给播放器，资源整树 SHA-256 为 `9b4b658d3790fd92fcb74d08216d21fb361934a827c57745dead327db619ea49`，玩家 SHA-256 为 `0663260fbf05eee584a6ce8b37effeb03d22b30f574358547ab9bd10b11e9e6e`。第 150 至 284 帧包含 135 个帧内区间及 134 个帧间区间，全部为零引擎 JS、零 VM API 入口。日志位于 `native/tests/2d-poc/build/r7-remove-director-events-direct`。

三批代码节点均复验了 39 项纯内置主表和实窗输入。主表 36 项与冻结 Web 基线一致，TextureBase、SimpleTexture、MaterialInstance 在两端均无测试构造入口。最新节点的 11 项场景切换专项通过。Windows 鼠标、触摸、窗口调整和 UI 响应通过，调整窗口期间帧内和帧间均为零 VM API 入口。复跑记录位于 `native/tests/2d-poc/build/r7-remove-director-events-*`。

**生产安装入口已清零。** `2ed29f4bf9` 删除最后的 Node 壳安装调用和 C++ 注册。 `8510db230d` 删除处理器代理、私有方法标签和原始值分派。 `1c14184e56` 删除 SWIG 中只为旧组件添加、激活和查询安装协议服务的三个分派入口。生产 TypeScript、C++、SWIG 配置、八份生成绑定、打包前引擎脚本及正式包引擎脚本扫描均为零命中。Native 运行时的 `jsb` 和 `n2d` 导出表也通过检查。

Windows Release 复跑 39 项主表。36 项与冻结 Web 基线一致，3 项资产在两端均无测试入口。Scene／Prefab、VM 重建、拒绝用户组件及回滚、Prefab 默认值、RichText 分段、事件传播及真实窗口均通过。27 文件正式纯内置包加载并渲染非空场景，209 帧及 208 个帧间区间均为零引擎 JS、零 VM API 入口。[最终验收记录](acceptance/native-r7-20261207/installer-closeout.json)

#### `_installNativeShell` 逐包退场进度

| 提交 | 已删调用及接替方式 |
|---|---|
| `6ba165dd6a` | SpriteFrame、SpriteAtlas、EffectAsset 使用既有薄壳构造，Native 资源仍由生成绑定创建。RenderScene 的 `mainLight` 由 SWIG 读取。System 和 IDGenerator 使用共享类型。 |
| `256ad501f5` | Scene 的组装、包装访问器由现有 JSB 配合生成绑定，删除 Native Scene 构造代理、读取投影及其安装分支。Material 的薄壳初始化和 Pass 缓存同步使用既有方法。 |
| `7fed583eb2` | 删除 Widget 引导、动态图集引导、自定义渲染导入导出和 `isValid` 的安装包。共享模块沿用现有 Native 条件和公开接口。 |
| `44d7e04ef5` | 删除备用查询的 SWIG `_installNativeShell` 和 C++ 实现。查询适配直接使用现有生成入口。已验证带组件 API 和基础两种备用选项的 SWIG 产物，Windows Release 运行验收使用默认 Native Director。 |

`44d7e04ef5` 使用 CLI 真实导出的 Scene 与 Sprite Prefab 冷启动，27 个资源文件逐一保持原字节。整树 SHA-256 为 `be960a8400ae412c53053806531d8beccde6920a8dc9f8c2fabacd18238a4989`，玩家 SHA-256 为 `55c4b4264f074f6d7872221f2f10ee93522ba535aa77a73099d8e47819c212a7`。第 150 至 352 帧包含 203 个帧内区间和 202 个帧间区间，均为零引擎 JS、零 VM API 入口。日志位于 `native/tests/2d-poc/build/r7-shell-query-direct`。

该节点的组件查询、SceneAsset 与 Prefab 组装专项通过。39 项纯内置主表中 36 项与冻结 Web 基线一致，三个资产类型在两端均无测试构造入口。Windows 实窗鼠标、触摸、窗口调整和 UI 响应通过，调整窗口期间帧内与帧间均为零 VM API 入口。复跑结果位于 `native/tests/2d-poc/build/r7-shell-query-*`。

同一文本扫描范围内，`_installNativeShell` 由 50 个文件、118 处命中下降到 38 个文件、93 处。SWIG 备用实现已退场。现行 `jsb_node_shell.cpp` 注册的主入口仍处理 Node 视图和组件恢复，并转交 Prefab、渲染及 Asset 的活跃登记包。删除主入口的门禁是逐项迁完这些实际消费者，以及复验构造、克隆、销毁、VM 重建和零入口场景。

`ad915fd662` 删除 `Director._installPointerCaches` 的脚本注册和旧双参数输入启动分支。指针缓存由 C++ 输入启动路径初始化，当前 SDK 仍调用 `_installPointerSources`。输入启动与 VM 重建、39 项纯内置主表、Windows 实窗输入和正式包零入口已复验。[验收记录](acceptance/native-r7-20261207/pointer-cache-installer-retirement.json)

本轮删除了 `_installFrameStages`、`_installComponentFrames`、`_installFrameMaintenance`、`_installSceneAdapter`、`_installUISiblingOrder`、`_installInputPointerRoute` 和 `_installUITransformSignals`。Director 帧驱动、组件帧调度、Scene 所有权接线、UI 排序与布局信号由 Native 初始化。容器沿用已有的登记入口。Scene 与 Prefab 仍由 JSB 组装，序列化类查询直接读取 JSB 的类注册表，移除了 `_installNativeShell` 的 `classQueryExports` 安装包。[实现与验收记录](acceptance/native-r7-20261207/native-installers-retirement.json)

`fb20a35cf9` 删除 `_installComponentActivation` 的 SWIG 声明、JSB 调用和回调协议。Native 初始化组件激活器，已挂载 Sprite 启停和父节点激活继续同步原生计时器状态。Windows Release 的 39 项纯内置主表、Scene 切换、实窗与正式包已复验。[验收记录](acceptance/native-r7-20261207/component-activation-installer-retirement.json)

`3b89157cc9` 删除 `_installDestruction` 的 SWIG 声明、JSB 调用和按阶段字符串分派的安装回调。Native 启动时接管延迟销毁，已投递对象仍按原顺序提交。内置 Sprite 的销毁专项覆盖首次失败时的异常身份、挂载保留及第二次提交。

`af2bf8d2e4` 删除 `_installPointerTouchMethods` 和旧 NodeEventProcessor 启动分支。触摸默认方法与 Vec2 原型由 C++ 直接取得，已登记的事件方法身份仍用于判定显式覆写。两个批次均复跑 39 项纯内置主表和实窗验收。[销毁与触摸接线验收](acceptance/native-r7-20261207/destruction-touch-installer-retirement.json)

`dcf4b8fbc8` 删除 `_installInputFrame` 的手写导出和 Director 薄壳中的方法表。C++ 在输入源初始化后直接接入已有帧泵，保留显式覆写、队列顺序与异常恢复。[输入帧验收](acceptance/native-r7-20261207/input-frame-installer-retirement.json)

`3e23314a88` 删除 `_installPointerTransformMethods`。SWIG 生成 UITransform 已有的 `hitTest` 与 `cameraPriority` 公共接口，薄壳沿用公开成员描述符。指针分派在 Native 注册时识别生成函数，仍按现有规则调用显式脚本覆写。[命中测试与指针分派验收](acceptance/native-r7-20261207/pointer-transform-installer-retirement.json)

`87125a1cec` 删除 `_installNodePointerMethods`。Native 在创建 Node 运行时视图时读取已经发布的默认指针方法，并在绑定注册时提供鼠标状态访问器。

`dfaf93f3a2` 删除 `_installEventPrototype` 和仅为该入口存在的 Node 事件 JSB 模块。Native 事件构造器和 Node 运行时视图分别接入自身创建的事件原型和事件处理器。

`2bb8b45a32` 删除 `_installNativeTouch` 及 Director 的 `_Touch` 临时别名。Native 在现有 Vec2 初始化时完成触点坐标包装，Touch JSB 模块只提供公开类型的映射。后续移除 Vec2 的临时注册时，触点坐标接线也随 Vec2 包装迁移。[Node 指针、事件原型和 Touch 验收](acceptance/native-r7-20261207/node-pointer-event-installer-retirement.json)

`357df10999` 删除 `_installNativeWidgets` 和 Director 的 `_widgetManager` 字符串分派。Native Director 在自身初始化时登记 Widget 布局，Native View 应用设计分辨率时直接更新布局尺寸，实窗调整沿用 C++ 路径。Widget 的公开对齐接口沿用生成绑定，Native 模块移除已标记为引擎私有的 `widgetManager` 导出。[Widget 验收](acceptance/native-r7-20261207/widget-installer-retirement.json)

`2960fbb8a7` 删除 `_installNativeTouchManager`、Director 的数字分派和用于同步脚本 Map 的桥。公开的 `input.getTouch`、`input.getAllTouches` 与 `input.getTouchCount` 由 SWIG 转发到 Native 活动触点，沿用 se 已有的 Touch 包装。实窗设备输入继续由 C++ 处理。`d4a481ab0d` 恢复现行指针源初始化对本地触点服务的依赖，后续随 `_installPointerSources` 收口。[触点查询验收](acceptance/native-r7-20261207/touch-manager-installer-retirement.json)

`cdb277f906` 删除 `_installPointerDispatcher`、Director 的 `_pointerDispatcher` 分派和私有脚本派发器的描述符替换。Node 事件绑定直接登记 C++ 指针处理器，C++ Input 在原 UI 优先级处理显式输入，并保留传播、原始异常和失败恢复。真实设备输入沿用 Native Director。[指针派发验收](acceptance/native-r7-20261207/pointer-dispatcher-installer-retirement.json)

`737faaead7` 删除 `_installPointerSources` 的鼠标、触摸描述符和输入源参数协议，并移除 JSB 队列镜像。鼠标、触摸和窗口边界由 C++ 入队，Native Director 每帧派发。现有 Input 单例接入仍负责非指针队列。坐标视图的默认方法由现行 View 初始化发布。[指针源验收](acceptance/native-r7-20261207/pointer-source-ingress-retirement.json)

`73187e99f1` 删除 `CallbacksInvoker`、`Eventify` 及 View 事件原型的安装参数。Native Eventify 直接构造标准方法，并保留基类定义的事件方法。引擎内部的 CallbacksInvoker 沿用既有 TS 类型。`00b361f29c` 让 Asset 直接复用 Native EventTarget 方法。[Eventify 与 Asset 事件验收](acceptance/native-r7-20261207/eventify-pointer-source-retirement.json)

`3880eb6e2a` 删除 Screen 门面的描述符安装及 C++ 分派。现有 Screen 公开 API 通过平台适配器转发，默认实窗调整继续由 C++ 执行。[Screen 门面验收](acceptance/native-r7-20261207/screen-facade-retirement.json)

`bb91cbeec8` 删除 Screen Adapter 的独立 Native 覆盖、描述符安装和 C++ 方法分派。显式屏幕查询沿用仓库中的 Native PAL，默认实窗调整继续由 C++ 执行。[Screen Adapter 验收](acceptance/native-r7-20261207/screen-adapter-retirement.json)

`e8df13e8c6` 删除 View 初始化中分辨率策略、可见区域和旧 Director 根对象 getter 的描述符接线。显式策略操作沿用原公开方法，实窗调整使用 C++ 内置策略。[View 策略验收](acceptance/native-r7-20261207/view-policy-retirement.json)

`b4decc6dc7` 删除 `_installPointerSources` 的最后一个调用方和 C++ 注册，同时删除 Screen/View 手写方法分派。View 通过 SWIG 生成的 `setDesignResolutionSize` 将数值策略交给 Native 布局。Native 帧接管时，se 获取已有的窗口和布局对象以更新脚本公开字段。[View 入口退场验收](acceptance/native-r7-20261207/view-installer-retirement.json)

`d898ca91c5` 删除 Input 的旧包回退、双重安装、数字命令 `_inputTarget` 和 `_dispatchInput`。现行 Input 初始化仍由 `_installInputDispatch` 接线。公开 Input API 和实窗输入复验通过。历史显式派发、SystemEvent 转发两项诊断在迁移前后均复现相同失败，继续随剩余输入接线核对。[Input 旧协议验收](acceptance/native-r7-20261207/input-fallback-retirement.json)

`4c7b95ad4b` 将平台键盘事件直接复制进 Native 队列。C++ 保留按下、连按、松开的顺序，在输入阶段派发给 Native 监听方。`f484092475` 保留没有输入适配器时的原 Director 阶段回调。尚有显式脚本输入及其他设备的队列由现有入口接入。[键盘验收](acceptance/native-r7-20261207/keyboard-ingress.json)

`3b8ec5ff75` 删除 `_installNativeShell` 的渲染工厂角色及内置构图的旧源码识别、替换和分派。公开 `createCustomPipeline()` 直接调用生成绑定的 `Factory.createPipeline()`。默认构图仍由 C++ 执行，自定义构图和布局解压沿现有接口执行。[渲染工厂验收](acceptance/native-r7-20261207/render-factory-retirement.json)

`2bf79afe8f` 删除 `_installNativeShell` 的渲染命名空间角色，以及几何、Root 模型构造和容器的旧 SDK 指纹识别。几何沿用显式登记，专项验证运算、描述符及 VM 重建，并修复上一批清理遗漏的几何分派。纯内置主表 36 项轨迹与 Web 一致、3 项两端均不可用，正式包和实窗通过零入口检查。[几何登记与渲染命名空间验收](acceptance/native-r7-20261207/geometry-namespace-retirement.json)

`fba83aa38e` 删除 Director 构造代理、`directorBootstrap`、`directorConstructor` 和 `directorServices` 角色。JSB 创建供公开 API 使用的 Director 门面，并通过现有绑定提交 JSB 已组装的场景。C++ 继续激活场景和驱动帧。专项检查单例、调度器、场景提交顺序和帧计数，纯内置主表、正式包和实窗均已复验。[Director 构造协议验收](acceptance/native-r7-20261207/director-bootstrap-retirement.json)

`9d42211f3b` 删除 Root 构图回调的旧描述符替换与源码识别，构图沿 Director 的现行入口。布局解码仅按明确登记的 Inflate 构造器和 `decompress` 身份选择 C++ 路径，自定义解压继续走原有调用。布局解码、构图、Root、纯内置主表、正式包和实窗均已复验。[构图与布局解码验收](acceptance/native-r7-20261207/render-source-fallback-retirement.json)

`194d3e9930` 删除 `poolConstructor` 安装角色、V8 构造代理和对 `Pool` 原型的替换。脚本显式调用沿用公共 `Pool` 类型，默认帧收缩仍由 C++ 执行。专项确认原始析构异常、重试顺序及实际池容量由 40 缩至 16，纯内置主表、正式包和实窗均已复验。[Pool 安装协议验收](acceptance/native-r7-20261207/pool-installer-retirement.json)

`4a3f315fcf` 删除 `Color` 和 `Rect` 的构造代理及工厂包装。Native 侧公开值类型沿用原始构造器，专项验证了类注册、工厂、属性读写及 VM 重建，纯内置主表、正式包和实窗均已复验。[Color 和 Rect 构造协议验收](acceptance/native-r7-20261207/color-rect-installer-retirement.json)

`4a39d4455e` 删除 `_installInputDispatch`、`_inputForward` 和 `jsb_input_frame.*`、`jsb_input_dispatch.*`。默认鼠标、触摸和键盘沿 Native 队列与 C++ 帧阶段派发，保留公开触点查询。Windows Release 专项验证键盘阶段顺序、失败中断、暂停和关闭清理，并通过绑定快照、实窗和纯内置正式包零入口验收。该轮未实测实体控制器或 XR 设备。该提交的生产扫描仍命中 `_installNativeEventContext` 与 `_installNativeShell`。[Input 派发协议验收](acceptance/native-r7-20261207/input-dispatch-retirement.json)

`b503c77ebc` 删除 `vector3` 角色、构造代理和旧数学方法分派，公开 `Vec3` 沿用原始值类型，几何继续通过显式登记。专项验证构造和类注册、数学结果、Node 变换以及几何属性和 VM 重建，纯内置主表、正式包和实窗均已复验。[Vec3 安装协议验收](acceptance/native-r7-20261207/vec3-installer-retirement.json)

`a7546cb23d` 删除 `rootAssetView` 和 Root 工厂、构图、设置视图的旧方法分派。窗口尺寸 getter 由现有显式登记直接接入，移除按源码识别的路径。Root 生成绑定、自定义模型工厂、构图、39 项主表、正式包和实窗均已复验。Canvas 销毁专项与前版的 52 条操作覆盖一致，历史 `graphics-release` 的脚本入口仍存在。[Root 资源视图验收](acceptance/native-r7-20261207/root-asset-view-retirement.json)

`1fac1ba683`、`58e905811e` 删除 ImageAsset、TextureBase、SimpleTexture、Texture2D、Material 和 MaterialInstance 的运行时安装角色。JSB 保留数据传递与序列化，资源销毁沿用 Native 实现。复验时修复了共用缓存查询被误删和 MaterialInstance 销毁分派失效，R4 七项专项轨迹恢复与既有基线一致。`aa427dd839` 删除 Camera 坐标和公开方法的安装角色，公开坐标转换继续沿既有 JSB 与 Native 接口，复验两次 VM 的 124 条操作。39 项主表、实窗与正式包均已用修正后的播放器复验。[资源与 Camera 验收](acceptance/native-r7-20261207/asset-shell-retirement.json)

`aa44b79779` 和 `4534844176` 删除 Canvas 的 `canvasView` 安装角色。默认 Canvas 预加载和每次启用均由 Native 对齐 Widget 并设置相机正交高度。Canvas 专项和 39 项主表通过。正式包 27 个构建产物逐字节一致，227 个非空帧和 226 个帧间区间均为零引擎 JS、零 VM API 入口，实窗验收通过。[Canvas 验收](acceptance/native-r7-20261207/canvas-view-retirement.json)

`37ddbf2380` 删除 Widget 与 Camera 属性的安装角色。纯内置 Widget 专项覆盖 `target`、`left`、`setDirty()` 和 `updateAlignment()`，子节点横坐标由 -78 更新为 -66。Camera 属性与坐标专项均通过两次 VM，39 项主表与冻结 Web 基线一致。实窗通过，正式包的 202 个非空帧和 201 个帧间区间均为零引擎 JS、零 VM API 入口。[Widget 和 Camera 验收](acceptance/native-r7-20261207/widget-camera-view-retirement.json)

`dafca305a6` 删除 EventHandler 构造代理，以及 Button、Toggle 和 ToggleContainer 从 Native 向 JSB 派发的组件事件。JSB 继续序列化 `cc.ClickEvent`，普通脚本仍可显式调用 `EventHandler.emit()` 或 `emitEvents()`。Toggle 专项验证 Native 状态切换和显式脚本调用，39 项主表、实窗及正式包通过。实窗夹具改为分段输出以解决 Windows 日志截断。正式包的 222 个非空帧和 221 个帧间区间均为零引擎 JS、零 VM API 入口。[控件事件验收](acceptance/native-r7-20261207/control-event-retirement.json)

`0d86251a12` 删除诊断状态、方法标记和导出安装。脚本显式调用日志与断言时复用原有公共模块，Sprite 和 Graphics 的公开操作仍按原格式报告警告。诊断专项校验 16377 和 4500，并复验 39 项主表、实窗和正式包。正式包的 231 个非空帧和 230 个帧间区间均为零引擎 JS、零 VM API 入口。[诊断验收](acceptance/native-r7-20261207/diagnostics-retirement.json)

`c47b2b8989` 删除 Vec2 构造代理和 setter 替换。Touch 的公开查询需要向量时沿用 se 取公开 Vec2 类型，平台输入仍由 Native 处理。通过 Touch 包装、公开 setter 覆写、两次 VM 几何对照、39 项主表与实窗复验。历史脚本手动派发 Touch 的原始 ID 用例在前后版本同样失败。正式包的 210 个非空帧和 209 个帧间区间均为零引擎 JS、零 VM API 入口。[Vec2 和 Touch 验收](acceptance/native-r7-20261207/vec2-touch-retirement.json)

`3a6e81bbd8` 删除 `assetManagement` 安装角色及其资源缓存、依赖和释放方法替换。Native Director 在原有切换、常驻节点交接和清理时点使用资产管理器，沿用现有原始异常传播边界。11 项场景切换、2 项 SceneAsset 交接、4 项共享渲染资源与既有基线一致，39 项主表与实窗通过。正式包 211 个非空帧和 210 个帧间区间均为零引擎 JS、零 VM API 入口。[场景资源安装清理验收](acceptance/native-r7-20261207/asset-manager-retirement.json)

`a936fc9ea0` 删除公开材质 API 的描述符替换及其 C++ 数组代理。脚本显式访问材质数组时沿用 JSB 视图，存储、槽位同步及资源销毁仍由 Native 持有和执行。材质专项覆盖数组身份、槽位写入、MaterialInstance 归属和清理，4 项渲染资源、39 项主表与实窗通过。正式包 212 个非空帧和 211 个帧间区间均为零引擎 JS、零 VM API 入口。[材质 API 验收](acceptance/native-r7-20261207/material-api-retirement.json)

`e8cb9ae824` 和 `6b8c459af3` 删除窗口尺寸状态、刷新函数和渲染框架的安装角色。刷新请求经 `render.Factory.forceResizeAllWindows()` 的 SWIG 生成绑定进入 C++，Native 窗口消费各自的刷新标志。自定义 `windowResize` 顺序和参数通过专项，39 项主表与实窗通过。正式包 232 个非空帧和 231 个帧间区间均为零引擎 JS、零 VM API 入口。历史渲染夹具的实现签名检查在前后版本均失败。[渲染窗口验收](acceptance/native-r7-20261207/render-resize-retirement.json)

`fe1118cd23` 删除 `mathViews` 安装角色及重复的数学值访问器和 setter 分派，复用原有 Native 数学视图与共享缓冲区。Mat4 缓冲区双向写入、Vec3、Node 世界坐标、两次 VM 几何对照、3 项 Prefab 组装、39 项主表和实窗通过。正式包 217 个非空帧、216 个帧间区间均为零引擎 JS、零 VM API 入口。[数学视图验收](acceptance/native-r7-20261207/math-views-retirement.json)

`83d00b1851` 删除 UITransform 和 Node UI 属性的两个安装角色。销毁后保留的 UITransform 向量视图、布局信号、命中测试、3 项 Prefab、39 项主表和实窗通过。正式包 149 个非空帧与 148 个帧间区间均为零引擎 JS、零 VM API 入口。[UITransform 验收](acceptance/native-r7-20261207/ui-transform-retirement.json)

`667b10bc88` 删除 `renderPipelineServices` 安装协议及八个标签分派。默认构图身份由 Native 管线持有，压缩布局经 SWIG 进入 C++ 解码。514 条语料中 473 条与原解码器逐字节相同，41 条沿用脚本解码。自定义构图选择、窗口刷新、39 项主表和实窗通过。正式包 149 个非空帧和 148 个帧间区间均为零引擎 JS、零 VM API 入口。[渲染管线验收](acceptance/native-r7-20261207/render-services-retirement.json)

`5cdfb2c9c9` 删除 `colorView` 安装角色及重复的 Native TypedArray 代理分派。脚本查询颜色时按需取得视图，C++ 持有渲染颜色。Sprite、Label、Graphics 的颜色身份、单通道和批量写入、销毁后视图和 RichText 的两次 VM 对照均通过，39 项主表和实窗通过。正式包 151 个非空帧及 150 个帧间区间均为零引擎 JS、零 VM API 入口。[颜色视图验收](acceptance/native-r7-20261207/renderer-color-retirement.json)

`fbba35e4d1` 删除 `colorOwner` 安装角色。C++ 销毁阶段将保留的颜色视图与 Native 组件解绑，基础 UIRenderer 的材质视图同步释放。组件颜色与材质、RichText 两次 VM、3 项 Prefab、39 项主表和实窗通过。正式包 148 个非空帧和 147 个帧间区间均为零引擎 JS、零 VM API 入口。[UIRenderer 销毁验收](acceptance/native-r7-20261207/renderer-owner-retirement.json)

`c9713cfe6f` 删除 `spriteCleanup` 安装角色。C++ 销毁阶段释放 Sprite 材质视图并解绑填充中心视图，沿用既有清理失败传播顺序。Sprite 克隆与保留视图、RichText 两次 VM、3 项 Prefab、39 项主表和实窗通过。正式包采样 154 个非空帧和 154 个帧间区间，均为零引擎 JS、零 VM API 入口。[Sprite 销毁验收](acceptance/native-r7-20261207/sprite-cleanup-retirement.json)

`4bb2559de2` 删除 Node 的 `cloneDefaults` 安装接线。Prefab 准备阶段直接读取原有序列化默认值，并调用实际数学值构造器和比较方法。默认值与覆盖的两次 VM 共 34 次操作与前一版一致，3 项 Prefab 组装、39 项主表和实窗通过。正式包 220 个非空帧与 219 个帧间区间均为零引擎 JS、零 VM API 入口。[Prefab 默认值验收](acceptance/native-r7-20261207/prefab-defaults-retirement.json)

`890049ffe3` 删除 Sprite 的 `backendFacade` 安装角色及重复的调用转发。现有薄壳直接调用 SWIG 生成方法。Sprite 帧与填充中心、材质槽、3 项 Prefab、39 项主表和实窗通过。正式包 222 个非空帧与 221 个帧间区间均为零引擎 JS、零 VM API 入口。旧 Sprite 诊断夹具仍依赖一组私有描述符，前后两个版本在同一断言位置失败。[Sprite 转发验收](acceptance/native-r7-20261207/sprite-backend-retirement.json)

`b308a9205e` 删除 PrefabInfo 与 CompPrefabInfo 的构造器快照和 CompPrefabInfo 的 SDK 源码指纹。实际构造器负责字段默认值。两次 VM 的 34 个默认值及覆盖操作、3 项 Prefab、39 项主表与实窗通过。正式包 160 个非空帧与 160 个帧间区间均为零引擎 JS、零 VM API 入口。[Prefab 记录验收](acceptance/native-r7-20261207/prefab-records-retirement.json)

`dd3051b69c` 删除 `materialSlots` 安装角色和三个间接调用，`fcf91ade00` 修正 Native Sprite 绑定翻译单元的编译开关。实窗、39 项主表、3 项 Prefab 和材质公开 API 通过。新专项覆盖材质实例别名迁移、销毁解绑与保留视图，前后版本逐项一致。旧夹具除 16 个已删安装入口的探针外，其余两次 VM 每次 116 个操作一致。正式包 209 个非空帧和 208 个帧间区间均为零引擎 JS、零 VM API 入口。[材质槽验收](acceptance/native-r7-20261207/material-slot-retirement.json)

`fcf80f5a9f` 将 UITransform、UIOpacity、Widget、RenderRoot2D 和 Canvas 从构造安装协议中移除。SWIG 生成对象，薄壳建立序列化所需的值视图。布局信号、销毁后保留的视图、Widget 对齐、Canvas 窗口视图、3 项 Prefab、39 项主表与实窗通过。正式包 222 个非空帧和 222 个帧间区间均为零引擎 JS、零 VM API 入口。[内置组件构造验收](acceptance/native-r7-20261207/ui-constructors-retirement.json)

`4d4a2fbbab` 移除 `_installNativeEventContext`。显式调用在各自的错误作用域传递原始值，Native 用现有 se 写入和恢复作用域。嵌套事件、一次监听、Scheduler 的 Symbol，以及 BigInt 和 `undefined` 原值均通过。Node 事件、Root 自定义工厂、11 项场景切换、39 项主表和实窗通过。正式包 224 个非空帧与 223 个帧间区间均为零引擎 JS、零 VM API 入口。旧 Scheduler 源码签名检查在前后版本均失败。[事件上下文验收](acceptance/native-r7-20261207/event-context-retirement.json)

`e487af0edd` 删除 `componentClasses` 安装角色和返回的注册表查询代理。脚本薄壳使用内置类注册表，Native 从生成绑定解析内置组件并沿用恢复操作。内置类型判定、名称与基类查询、用户派生类拒绝、激活和停用、3 项 Prefab、39 项主表和实窗通过。正式包 220 个非空帧及 219 个帧间区间均为零引擎 JS、零 VM API 入口。[内置组件类验收](acceptance/native-r7-20261207/component-classes-retirement.json)

`f0c8af9fe2` 将 Node 包装的 JSB 字段初始化移回 Node 的薄壳，移除构造代理与 `nodeCtor`、`runtimeScene` 安装字段，场景查询使用 SWIG 生成方法。VM 重建、11 项场景切换、3 项 Prefab、39 项主表与实窗通过。正式包 200 个非空帧与 199 个帧间区间均为零引擎 JS、零 VM API 入口。[Node 构造验收](acceptance/native-r7-20261207/node-constructor-retirement.json)

`b19df5947f` 将 Prefab 的默认模板组装、实例化选择和静态属性迁回薄壳，删除对应的 Native 标签分派。默认模板、原始 Symbol 异常、失败后模板保留和缓存重复实例化专项在前后版本一致。模板默认值、3 项 Prefab、39 项主表及实窗通过。正式包 225 个非空帧与 224 个帧间区间均为零引擎 JS、零 VM API 入口。[Prefab 组装验收](acceptance/native-r7-20261207/prefab-assembly-shell.json)

`7f86600987` 删除 Prefab 安装角色及其 C++ 描述符、构造和原值分派。薄壳调用现有生成属性和 SWIG 生成的 `compileCreateFunction`，原有 Native 缓存写入仍生效。Prefab 默认值前后两次 VM 共 34 次操作一致，运行时重建、3 项 Prefab、39 项主表和实窗通过。正式包 222 个非空帧与 222 个帧间区间均为零引擎 JS、零 VM API 入口。历史夹具通过内置 API 段，在用户组件注册处按当前限制终止。[Prefab 安装入口退场验收](acceptance/native-r7-20261207/prefab-installer-retirement.json)

`c42a78eec4` 删除 CCObject 销毁安装角色及重复的请求、立即提交和字段清理分派。Native 对象仍由 C++ 提交销毁，脚本 CCObject 沿用已有的包装字段清理。销毁失败重试、VM 重建、3 项 Prefab、39 项主表与实窗通过。正式包 208 个非空帧与 207 个帧间区间均为零引擎 JS、零 VM API 入口。[对象销毁验收](acceptance/native-r7-20261207/object-destruction-retirement.json)

`8f796bb6bb` 删除 `fieldCleanup` 安装角色和包装字段销毁器副本。C++ 保留 Native 对象的生命周期与资源清理，Prefab 缓存准备读取已有的序列化属性。字段销毁重试、两次 VM 的 34 个默认值操作、3 项 Prefab、39 项主表、VM 重建和实窗通过。正式包 226 个非空帧与 226 个帧间区间均为零引擎 JS、零 VM API 入口。[字段清理验收](acceptance/native-r7-20261207/field-cleanup-retirement.json)

`e6e07af018` 删除 Sprite 安装角色及 `_dispatchSpriteShell` 生成入口。薄壳使用原有构造与公开 API，SpriteAtlas 走 SWIG 生成属性。验证序列化字段与公开属性引用一致、克隆共享图集、销毁解除引用，以及填充中心、材质和 RichText 分段。Prefab 默认值、3 项组装、39 项主表和实窗通过。正式包 222 个非空帧与 221 个帧间区间均为零引擎 JS、零 VM API 入口。[Sprite 安装入口退场验收](acceptance/native-r7-20261207/sprite-installer-retirement.json)

`aa1f08992e` 删除 Button、Toggle、ToggleContainer 的安装接线和描述符分派。颜色视图使用原有共享缓冲区，公开 setter 走 SWIG 生成属性，Native 输入与状态切换仍由 C++ 执行。视图、克隆和显式事件在前后版本一致，3 项 Prefab、39 项主表与实窗通过。正式包 228 个非空帧与 227 个帧间区间均为零引擎 JS、零 VM API 入口。[控件薄壳验收](acceptance/native-r7-20261207/control-shell-retirement.json)

`718cc6b7cd` 删除剩余 `uiComponent` 安装角色、重复的渲染器公开 API 分派和组件默认值的脚本来源识别。薄壳沿用生成绑定，Prefab 缓存读取实际默认值工厂。颜色与矩形、渲染器视图、布局信号、RichText 分段、VM 重建、3 项 Prefab、39 项主表和实窗通过。正式包 224 个非空帧与 224 个帧间区间均为零引擎 JS、零 VM API 入口。历史 RichText 输入夹具在用户组件注册处按当前限制终止。[内置 UI 安装入口退场验收](acceptance/native-r7-20261207/ui-shell-retirement.json)

`e5c5aab164` 和 `584a0d9407` 删除 `instantiateRuntime` 安装角色和函数代理。公开 `instantiate` 由薄壳协调，克隆通过 SWIG 生成的 `Node.instantiate`。该工具链生成自由函数但未注册，最终通过实际登记的 Node 方法验证原始 Symbol、临时引用清理和重入。Prefab 默认值、共享引用、VM 重建、3 项 Prefab、39 项主表和实窗通过。正式包 229 个非空帧与 228 个帧间区间均为零引擎 JS、零 VM API 入口。[通用实例化验收](acceptance/native-r7-20261207/instantiation-binding-retirement.json)

`9dbbd06144` 移除 Node 公开事件方法的启动安装和描述符替换。显式事件走 Node JSB 的公开方法，真实输入仍由 C++ 处理。显式事件对照覆盖 BigInt、once、目标解绑和原始异常。正式包 227 帧及 226 个帧间区间均无引擎 JS 或 VM API 入口。[Node 事件验收](acceptance/native-r7-20261207/node-event-shell-retirement.json)

`824f45ae34` 移除 Node 组件恢复、挂载、组件列表和序列化阶段的安装数据接线。JSB 负责阶段提交，Native Node 继续持有已挂载的 Component。通过 VM 重建，3 项 Prefab，11 项 Scene 切换，39 项主表和实窗。正式包 220 帧及 219 个帧间区间均无引擎 JS 或 VM API 入口。[Node 组件组装验收](acceptance/native-r7-20261207/node-component-assembly.json)

`c075e8b82a` 移除 Node 世界坐标、组件列表、包装字段和旧批量场景回调的重复描述符。相关访问继续通过已有 JSB 属性和原有 Native 共享缓冲区。39 项主表、3 项 Prefab、11 项 Scene、VM 重建与实窗均完成复验。正式包 223 帧及 222 个帧间区间均无引擎 JS 或 VM API 入口。[Node 视图验收](acceptance/native-r7-20261207/node-view-reduction.json)

`ad21c6db08` 移除 Component 状态和清理安装角色。JSB 维护反序列化引用和公开属性，Native 执行生命周期与包装清理。 复验 39 项主表、3 项 Prefab、11 项 Scene、VM 重建及实窗。正式包 204 帧与 203 个帧间区间均无引擎 JS 或 VM API 入口。[验收记录](acceptance/native-r7-20261207/component-state-retirement.json)

`2371141eeb` 移除 Node 层级、组件查询和激活描述符安装。显式操作保留原始异常，查询直接使用现有 SWIG 入口。 复验 39 项主表、3 项 Prefab、11 项 Scene、VM 重建及实窗。正式包 209 帧与 208 个帧间区间均无引擎 JS 或 VM API 入口。[验收记录](acceptance/native-r7-20261207/node-hierarchy-retirement.json)

`11e615e161` 删除 Prefab 标量写入的 Native 描述符标签。现有 JSB 属性保留覆盖语义，Native 仅在原访问器和实际共享缓冲区匹配时执行缓存写入。 复验 39 项主表、3 项 Prefab、11 项 Scene、VM 重建及实窗。正式包 208 帧与 207 个帧间区间均无引擎 JS 或 VM API 入口。[验收记录](acceptance/native-r7-20261207/prefab-scalar-retirement.json)

`b35a704c5b` 删除 Node 包装的 getter 和清理回调数据包。包装清理由已有 Native 对象与 JSB 普通 hook 执行。 复验 39 项主表、3 项 Prefab、11 项 Scene、VM 重建及实窗。正式包 210 帧与 209 个帧间区间均无引擎 JS 或 VM API 入口。[验收记录](acceptance/native-r7-20261207/node-wrapper-cleanup-retirement.json)

#### 通用运行时移除进度

以 `e383c2358b` 核对本轮起点的生产调用。CMake 主源码和定向编译仍引用该文件，`scene.i` 通过它取得实例化入口。下表作为退场验收依据。

| 调用方 | 现行依赖及最终归属 |
|---|---|
| Node 包装、视图、RichText 输入及通用事件适配 | 共享视图按实际 Node 包装创建。删除通用方法标签及其快路径。沿用现有 se 及组件自身的 Native 输入和生命周期。 |
| Director 场景提交和资源交接 | C++ 保有场景提交和持久节点引用。资源释放、资源组装及 JSB 显式通知走 Director 薄壳，保留原始异常。 |
| 容器维护 | 删除默认管理器的方法替换。维护时钟和 Native Pool 回收继续由 C++ 执行。 |
| 几何、Canvas 尺寸、Root 模型与渲染管线 | 保持原有 Native 几何对象、尺寸、池和构图。删掉描述符标签、构造观察和通用分派，公开接口通过生成绑定与薄壳。 |
| Prefab 与实例化 | JSB 组装资源图。Native 缓存和节点克隆归属 Prefab 和 Node。检查引用、重入、失败恢复与真实缓存使用。 |

`99febc29da` 删去 Node 视图的通用分派和 V8 方法标签。共享缓冲区视图使用现有 se 创建，保留 Prefab 的直接标量写入和对象销毁后的视图。 39 项主表、Scene／Prefab、VM 重建、默认值和实窗已复验。正式包 217 帧以及 216 个帧间区间均为零引擎 JS、零 VM API 入口。[验收记录](acceptance/native-r7-20261207/runtime-node-views.json)

`8e695fb00a` 移除 Director 资源交接的原始值操作分派。C++ 提交场景并持有持久 Node，薄壳完成资源释放与显式通知。 39 项主表、Scene／Prefab、VM 重建、默认值和实窗已复验。正式包 221 帧以及 221 个帧间区间均为零引擎 JS、零 VM API 入口。[验收记录](acceptance/native-r7-20261207/runtime-director-assets.json)

`1efdda89fe` 移除 Native 窗口适配器的 Canvas 尺寸注册与描述符分派。默认视图尺寸继续由 Native 更新，脚本访问保留原适配器行为。 39 项主表、Scene／Prefab、VM 重建、默认值和实窗已复验。正式包 224 帧以及 223 个帧间区间均为零引擎 JS、零 VM API 入口。[验收记录](acceptance/native-r7-20261207/runtime-canvas.json)

`4e26829049` 删除管理器方法替换和容器维护数字分派。保留 C++ 时钟、容器收缩、显式回调及异常顺序。 39 项主表、Scene／Prefab、VM 重建、默认值和实窗已复验。正式包 226 帧以及 225 个帧间区间均为零引擎 JS、零 VM API 入口。[验收记录](acceptance/native-r7-20261207/runtime-frame-maintenance.json)

`eaf8b37240` 删除几何安装入口、通用方法标签和数字分派。几何保留既有公开 API 和原有原生缓冲区。 39 项主表、Scene／Prefab、VM 重建、默认值和实窗已复验。正式包 219 帧以及 219 个帧间区间均为零引擎 JS、零 VM API 入口。[验收记录](acceptance/native-r7-20261207/runtime-geometry.json)

`72bfce7e1e` 删除 `NativeNodeRuntime.h/.cpp`、旧 Scene／Prefab 通用接口文件及 CMake 编译项。Node、Director 资源交接、容器维护、几何和渲染登记均无来自该运行时的依赖。Prefab 绑定使用已有 Native 克隆和缓存实现，公开入口由 SWIG 生成并通过 se 接入，JSB 继续组装场景与资源。保留 Prefab 缓存边界使用的原始值和异常处理。方法标签、数字路由、通用分派和启动后删除均已退出。源码、生成绑定、构建清单与正式包扫描均为零命中。

同一份 Windows Release 玩家通过 39 项主表与实窗。正式包 27 个文件逐一与导出目录一致，220 帧与 219 个帧间区间均为零引擎 JS、零 VM API 入口。实际缩池从 40 缩到 16，277 个采样帧及帧间均为零入口。中间版本在实际缩池帧观测到 48 次 VM API 入口。最终修正保留了 Root 对显式销毁覆盖的读取顺序和默认 C++ 销毁路径。[最终验收记录](acceptance/native-r7-20261207/runtime-removal.json)

#### Prefab 克隆和缓存的 se 迁移

`51befb2103` 和 `605f3360e8` 将缓存写入前的访问器、原型和 TypedArray 视图核验迁到现有 se。内建查询函数在 VM 注册阶段捕获，普通脚本替换全局函数时不会介入缓存判定。仍按访问器身份与共享缓冲区、偏移和长度判断是否可由 C++ 写入。自定义访问器沿用原有调用路径。新增纯内置用例覆盖宽 BigInt 原始异常、失败后的状态恢复与重试、复用 Native 缓存和模板引用。

`3a5c647959` 将 SWIG 克隆入口的 Node 身份判断和暂存子节点数组读取迁到 se。这是过渡实现。`prepareNativeCloneSource` 仍会从 JSB 读取暂存子节点、导入父子拓扑并触发组件恢复。沿用现有 SWIG 生成绑定，未新增导出。

**职责与退场门禁。** Prefab 薄壳负责编排整个组装事务，包括字段与引用恢复、父子和组件关系、嵌套 Prefab、覆盖、根重定向及失败回滚。薄壳经 SWIG 提交每项对象操作，并在交给 Native 复制或缓存能力前完成源模板组装。Native 持有实际对象和已提交关系，提供创建、挂载、复制及缓存执行。若缓存包含组装决策、待恢复的脚本引用或反序列化暂存状态，由 JSB 持有并执行这些步骤。缓存命中与普通实例化遵守同一边界。Prefab 的解析、遍历待提交图及回滚编排都属于 JSB。验收需确认直接实例化和缓存命中均不会由 Native 克隆入口反向读取待组装子节点或触发待恢复组件。

`df8b449317` 将 JSB 发起的 Node 克隆和 Prefab 缓存编译所用源模板的暂存子节点及组件提交移到薄壳。JSB 迭代遍历源图，经现有 SWIG 绑定逐节点提交关系。SWIG 的 Node 克隆入口直接使用已提交的拓扑，删除该入口对 `prepareNativeCloneSource` 的调用。Native 直接发起的 Prefab 克隆和缓存结果投影仍调用原导入路径，继续列入 `jsb_prefab.cpp` 的退场门禁。本批复用现有 Node 壳状态及 SWIG 导出。

新版通过 Prefab 专项、39 项主表和实窗输入及调整检查。正式包确认 Native 缓存写入，151 帧、150 个帧间区间均为零引擎 JS、零 VM API 入口。生产源码、生成绑定和正式包均无 `_install*` 安装方法。[源模板组装验收](acceptance/native-r7-20261207/prefab-jsb-source-assembly.json)

**Prefab 组装迁移完成。** `714c24c096` 删除 `prepareNativeCloneSource` 和 Native 的暂存拓扑导入。Native 发起直接克隆或编译缓存时，由 `prefab.jsb.ts` 提交源模板；缓存创建的结果也交给同一薄壳提交暂存子节点和组件。C++ 提供复制、缓存指令执行、对象持有及生命周期。此次未新增 SWIG 或手写导出。

`aba1732910` 在调用薄壳组装缓存结果前将临时根登记进 Native 回滚范围。薄壳抛出原始异常时，Native 清理临时图并维持实例计数，下一次调用可继续使用同一缓存。此后保留的原始值桥、缓存捕获与执行及 GC 持有仍按下表收口。

`f4f594204f` 在 `prefab.jsb.ts` 为加载和新的缓存实例统一提交暂存关系。缓存创建的根由薄壳事务持有，组装失败会清理临时根。重定向的占位根继续由当前 JSB 外层事务处理嵌套实例和覆盖。

最终 Windows Release 验收覆盖 JSB 和 Native 发起的克隆、缓存命中、原始异常、回滚、重试、场景及实窗。39 项主表中 36 项与冻结 Web 基线一致，3 项两端均无夹具入口。正式包命中 Native 缓存，151 帧和 150 个帧间区间均为零引擎 JS、零 VM API 入口。[Prefab 组装收口验收](acceptance/native-r7-20261207/prefab-jsb-assembly-closeout.json)

`479ca72893` 删除 `jsb_prefab.cpp` 和两处 CMake 引用。通用脚本对象复制迁到 JSB，Native 图复制适配和缓存注册收归 `NativePrefabPlan.cpp`。该节点生成的类型化 Node 克隆入口属于过渡实现。

`6742d81f29` 和 `89c2779ccb` 将直接实例化的对象创建、字段复制和引用解析留在 `instantiate.jsb.ts`，在薄壳提交关系。`prefab.jsb.ts` 负责缓存命中时的对象创建、字段与引用赋值以及组装事务。删除 SWIG 的 `Node::instantiate` 导出、手写转发及 C++ 脚本缓存执行器。经 C++ 发起的脚本 Prefab 缓存实例化调用同一个 JSB 工厂。Native 提供对象创建、挂载、图持有和缓存持有。纯 C++ 对象图复制和缓存继续由 C++ 执行。

最终 Windows Release 通过实例化、缓存命中、原始异常、回滚重试和实窗专项。39 项主表中 36 项与冻结 Web 一致，3 项两端均无夹具入口。正式包加载采用 JSB 工厂，稳态 150 帧和 149 个帧间区间均为零引擎 JS、零 VM API 入口。Scene 的 SWIG 文件独立重生成一致，生成代码无 Node 克隆导出。[手写文件退场验收](acceptance/native-r7-20261207/prefab-binding-retirement.json)

历史投影验收记录了当时仍依赖 V8 的计划捕获、原始异常传递和缓存 GC 边界。[历史验收记录](acceptance/native-r7-20261207/prefab-se-projection.json)

| Prefab 路径 | 最终实现 |
|---|---|
| 脚本缓存计划与组装 | [Prefab 薄壳](../cocos/scene-graph/prefab/prefab.jsb.ts)捕获序列化字段、默认值和图内引用，创建并运行脚本工厂，经现有 SWIG 绑定提交实例关系。纯 C++ 图仍可走原有复制和缓存。 |
| Native 缓存持有与回收 | [NativePrefabPlan](../native/cocos/bindings/manual/NativePrefabPlan.cpp)通过 se 管理缓存声明。JSB 用 WeakMap 关联工厂与内部持有对象；Native 独立引用数发生变化时，经 se 同步更新工厂根。释放最后一份独立引用后，VM 可回收工厂和模板循环。 |
| 原始异常与重入 | 异常值保留在脚本错误记录中。C++ 经 se 读取结果状态，恢复克隆状态和执行回滚，再转交调用方按原值抛出。 |

`57ba9a6bf9` 移除 `NativePrefabPlan.cpp` 的直接 V8 依赖。Windows Release 复验缓存引用与 GC、原始异常与重入、两次 VM 的 34 次默认值操作、Scene／Prefab 专项及实窗 14 项检查。39 项主表中 36 项与冻结 Web 基线一致，另三项在两端均无夹具入口。正式包 27 个文件逐一核对一致，142 个非空帧及 141 个帧间区间均为零引擎 JS、零 VM API 入口。历史独立 C++ 夹具仍引用 `714c24c096` 移除的拓扑导入接口，维持既有编译失败。[验收记录](acceptance/native-r7-20261207/prefab-se-runtime.json)

独立 C++ 夹具已移除废弃的子节点拓扑导入用例，保留现行组件列表事务及其回滚。Windows Release 的 Native 启用和回退配置均完成纯 C++ 图复制与三种 Native 缓存策略共 150 轮验收，两端均未创建脚本 VM。历史脚本适配夹具只在回退配置运行。Prefab 的脚本实例化和组装仍由 JSB 负责。[独立夹具验收](acceptance/native-r7-20261207/prefab-core-fixture.json)

`3bc99ac639` 收口正式包的 Scene／Prefab 调用链。Scene 仍经 JSB 组装后交给 Native Director 提交。Prefab 的缓存编译现在直接在 `prefab.jsb.ts` 捕获模板并创建工厂，现有 `compileCreateFunction` 的 SWIG 入口只接收成品工厂并登记 Native 缓存持有。移除了 `NativePrefabPlan` 发起的脚本克隆、工厂执行及组装回调。`Prefab::instantiate` 仅保留 C++ 图复制路径，JSB 持有的缓存工厂不会从该路径执行。

Windows Release 复验 Scene／Prefab 加载、重入、原始异常、缓存持有与回收、VM 重建及实窗 14 项检查。独立 C++ 夹具覆盖 3 种 Native 缓存策略共 150 轮，未创建脚本 VM。39 项主表中 36 项与冻结 Web 基线一致，3 项两端均缺夹具入口。正式包的 102 个非空帧及 101 个帧间区间均为零引擎 JS、零 VM API 入口。Asset SWIG 生成文件独立重生成后逐字节一致。[分层收口验收](acceptance/native-r7-20261207/prefab-jsb-boundary.json)

**Scene 组装与提交收口。** `6b8db982ed` 删除 `Scene::load`、Scene 自己的 `onBatchCreated` 和对应生成导出，移除 `_commitPreparedScene` 与被薄壳覆盖的 Native `_activate` 导出。Scene 薄壳继续处理嵌套展开、覆盖和未激活图的遍历。Native 在 Scene 创建时初始化根的场景归属，写入单组子节点时同步直接子节点的归属。公开 `runSceneImmediate` 在 JSB 完成组装后经 SWIG 提交。Native Director 保留常驻节点交接、激活、`tick` 和 Native `SceneLoad` 通知，该通知在提交入口处理。

Windows Release 通过 11 项场景切换、7 项加载与恢复、嵌套组装及公开入口专项，纯 Native 指针夹具在无 VM 时通过。39 项主表中 36 项与冻结 Web 基线一致，3 项两端均缺夹具入口。实窗 14 项通过，正式包 166 个非空帧和 165 个帧间区间均为零引擎 JS、零 VM API 入口。Scene 的 SWIG 文件独立重生成一致。另试跑的历史 Director 状态夹具仍引用此前删除的加载状态接口，未能编译。[Scene 分层验收](acceptance/native-r7-20261207/scene-jsb-boundary.json)

`18a0d81fd8` 清理独立 C++ Director 夹具对已退场加载状态接口的断言。夹具验证当前场景的强引用、替换与清空、常驻节点登记与移除、Root 引用及单例交接。加载状态继续由脚本侧持有。Windows Release 独立夹具、Director 公开入口、11 项场景切换、7 项加载与恢复、VM 重建和实窗 14 项检查均通过，实窗调整的帧内及帧间均为零入口。[Director 夹具验收](acceptance/native-r7-20261207/director-state-fixture.json)

**Director 系统与 Scheduler 导出收口。** `00e6a906fc` 删除上述六个内部导出。公开 `registerSystem`、`unregisterSystem` 和 `setScheduler` 沿用现有 se 和 SWIG。原生系统队列仍负责优先级、重复登记及帧内重入，JSB 在登记完成时接收查询快照。JSB 首次公开登记时提供默认方法身份，原先为此使用的启动注册入口退出。现有显式脚本回调的动态属性读取、原值上报及定时器回调存储仍有直接 V8 接点。

Windows Release 的 Director、System 和 Scheduler 专项通过，包括 Scheduler 替换时的重入登记、内置组件计时器暂停和清理、原始异常及包装回收。11 项场景切换、VM 重建、实窗 14 项和 39 项主表复验通过，主表有 36 项与冻结 Web 一致，3 项在两端均缺夹具入口。正式包 203 个非空帧及 202 个帧间区间均为零引擎 JS、零 VM API 入口。Scene SWIG 产物独立重生成一致。[Director 与 Scheduler 验收](acceptance/native-r7-20261207/director-scheduler-exports.json)

#### R7 后续源码清理状态

基于 `d0a2554f5` 的后续清理移除了 49 个新增的 manual C++ 文件及依赖这些适配的 JSB 入口，同时撤回对应的 CMake、SWIG 和启动接线。当前播放器使用脚本 Director、Scheduler 和输入路径。资源与独立 2D 薄壳保留，Scene 和 Prefab 继续由 JSB 组装。Prefab 工厂由 JSB 持有。Director、Root 和 Scheduler 已由 `dae6729132` 恢复到基线接线，Prefab、Scene 和 SceneAsset 也已分别恢复。现行运行链按本文开头的分层复核。以下批次段落记录回退前的实现和当时的待办。

本批移除 Director 手写事件导出、UI 兄弟节点排序入口、容器维护数字分派、Root 模型池和 Batcher 转发别名，以及已经没有分派调用方的 `NativeLegacyBinding`。现有公开事件、Root 初始化和池操作接入 SWIG 生成绑定。构建、测试和运行验收本批未执行。

公开 Scheduler 由 SWIG 生成一个对象，Director 和脚本使用同一个实例。私有控制器、旧计时包装入口和 Scheduler 自己的 V8 回调表已移除。回调存储经现有 se 跟随包装生命周期，计时和队列维护继续由 C++ 执行。显式系统覆写的动态方法检查仍在 `jsb_systems.cpp`。

Node 视图读取直接查询 Native 包装的释放状态。鼠标和触摸兼容状态在 Native 创建处理器视图时接入，移除了原先由 JSB 调用的两个绑定入口。反序列化恢复作用域由 JSB 模块直接调用，从 Node 构造器去掉恢复方法。清除了已无调用方的 C++ 恢复代理、快照分派及用户组件构造桩。

内置渲染包通过现有 `setCustomPipeline` 交付内置构建器和渲染事件信息，移除了手写 `_registerBuiltin2D`。NativePipeline 在启动阶段读取就绪状态，默认稳态构图继续在 C++ 完成。Root 池包装表改用现有 se，Node 处理器视图沿用包装表直接读取，去掉了额外的 VM 私有身份查询。

仍需收口的现行入口包括 Node 的组件快照及挂载、解除挂载和视图登记，以及 Node 事件与指针的兼容描述符和回调适配。Root 池销毁方法读取、显式系统覆写、帧维护与原始异常处理仍含直接 V8 调用。源码清理和后端无关门禁尚未收口。

#### R7 历史检查点

以下日期段记录此前批次的做法和证据。提及的旧包入口、兼容分派和旧播放器验证均不进入现行发布合同。
#### 2026-12-07 Native 用户组件入口关闭

Native 拒绝用户组件的构造、类注册与 Node 挂载。保留旧包探测用的两个私有 SWIG 工厂签名，调用时返回明确错误，且不分配组件。JSB 在加载旧 Scene／Prefab 时报告无法解析或不受支持的组件类型。失败后保留当前场景和原有层级，恢复克隆状态，后续纯内置资源可正常加载及实例化。保留内置对象的序列化、组装、公开 API 和普通类注册。

Windows Release 的拒绝与恢复专项三项通过。内置 Prefab、Scene、SceneGlobals 的往返与 Prefab 组装专项共六项，结果与 R5 Native 基线一致。39 项主表中 36 项与冻结 Web 基线一致，三个资产类型仍在两端不可用。八项实窗及 Native 触摸操作、非空场景 175 帧和校准后 10 帧的帧内及帧间均为零引擎 JS、零 VM API 入口。使用当前源码重建 Native 脚本包，旧项目导出的 Scene 保留原字节，拒绝用 Prefab 采用旧序列化格式夹具。[验收记录](acceptance/native-r7-20261207/native-user-component-entrypoints.json)

#### 2026-12-07 Native 用户组件回桥退场

产品提交 `eede70e28c` 移除 ScriptComponent 的生命周期查询与调用、帧批处理和接收者缓存、未挂载销毁请求的额外包装保活、激活事件分派及旧构造和克隆适配。Native Node 继续持有内置组件。JSB 保留内置组件的序列化、组装、恢复与公开 API，以及旧包仍调用的私有签名。历史 C++ 回调契约探针限于组件 API OFF 的独立测试配置。

Windows Release 复验旧 Scene／Prefab 拒绝和回滚，增加内置组件启停和销毁期间零脚本 hook 读取的检查。内置资源往返与组装共六项与 R5 Native 基线一致。39 项主表中 36 项与冻结 Web 基线一致，其余三个资产类型在两端均不可用。八项实窗和 Native 触摸操作、非空场景 231 帧及校准后 10 帧的帧内和帧间均为零引擎 JS、零 VM API 入口。八份 SWIG 生成文件与上一批逐字节一致。[验收记录](acceptance/native-r7-20261207/native-user-component-bridge-retirement.json)

#### 2026-12-07 闲置 se 借用包装接口退场

产品提交 `45c80cc578` 删除共用实现和 V8、JSVM、NAPI、SM 的声明。Windows Release 重建后，44 份 SWIG 生成文件与删除前逐字节一致，播放器导出名称一致。复用当前 SDK 和 R5 旧 SDK，分别在首次 VM 和重建 VM 验证 RichText 文本与图片分段、复用、销毁后包装失效及 GC，专项结果与删除前一致。非 Windows 后端核对源码声明。[验收记录](acceptance/native-r7-20261207/borrowed-object-invalidation-removal.json)

39 项纯内置主表复验中，36 项与冻结 Web 基线一致，`TextureBase`、`SimpleTexture`、`MaterialInstance` 在两端均无可用测试入口。八项实窗和 Native 触摸操作、非空场景 179 帧及校准后 10 帧的帧内和帧间均为零引擎 JS、零 VM API 入口。

#### 2026-12-07 Node 包装与 Scene 组装接线迁移

产品提交 `da2099df72` 将脚本构造 Node 时的壳初始化接线、`_ctor` 和 `_children` 描述符安装，以及处理器兼容路径的数据读取交给 `jsb_node_shell.cpp`。原有 se 负责描述符和原型查询，包装身份继续由 se 管理。Scene 壳构造和视图登记交给 `jsb_scene_manual.cpp`。当前包继续在 JSB 完成 Scene／Prefab 组装，再由生成的 `_commitPreparedScene` 提交给 Native Director。旧 `scene.loading` 元数据继续接入原有 V8 兼容分派。Node 视图分派的工厂和 Prefab 旧计划仍有调用方，本批保留。

Windows Release 的 Node 包装专项覆盖当前包、原型 getter 覆写和 R5 旧 SDK，各在首次及重建 VM 对照 126 个观测区间。17 项 Scene 切换、资源往返和 Prefab 组装结果与 R5 基线一致。旧 Scene 安装包另外验证了原始异常、重试、父子与 SceneGlobals 身份。39 项纯内置主表中 36 项与冻结 Web 基线一致，三个资产类型仍在两端不可用。八项实窗及 Native 触摸操作、非空场景 186 帧及校准后 10 帧的帧内和帧间均为零引擎 JS、零 VM API 入口。

本次按产品提交的头文件符号、函数指针注册和 CMake 源文件表复核。下表覆盖仍依赖 `NativeNodeRuntime.h` 的生产翻译单元。

| 当前调用方 | 仍使用的接线及退场条件 |
| --- | --- |
| `jsb_node_shell.cpp` | 生产安装入口及回调数据包已删除。Native 包装在需要时创建视图，现有 se 管理包装映射。后续收敛仍在使用的共享视图与包装清理。 |
| `jsb_scene_manual.cpp` | Scene 旧加载、常驻节点资产交接、组件清理、Canvas 视图、显式 Director 事件和几组模块登记仍在用。当前包使用的接线归各宿主绑定，支持中的旧包保留参数、返回和原始异常。 |
| `jsb_node_events.cpp`、`jsb_pointer_dispatcher.cpp`、`jsb_pointer_touch_state.cpp` | 冷视图读取、方法身份登记和兼容调用仍在。逐项迁入各自的输入或 Node 事件适配，验证可覆写方法、旧数据包和 VM 重建后，移除通用分派。 |
| `NativeCallbackTarget.cpp`、`NativePointerMethods.cpp`、`NativePointerSourceMethods.cpp`、`NativeRichTextInput.cpp` | 仍使用原型方法调用、Vec2 构造重定向及组件层级 getter 身份。由各值类型和回调适配接续，逐项验收接收者、覆写及原始异常。 |
| `jsb_scheduler.cpp`、`jsb_frame_maintenance.cpp` | Scheduler 方法登记、旧帧桥身份和容器维护仍在用。现行帧任务与容器维护交还 C++ 宿主，旧包登记路径通过相同配置复验后才能退场。 |
| `jsb_geometry_manual.cpp`、`jsb_module_register.cpp`、V8 `HelperMacros.cpp` 和 `ScriptEngine.cpp` | 几何视图、渲染帧注册回调、Model 构造和旧包编译观察仍引用该模块。把现行登记交还几何和渲染模块，把仍需脚本来源信息的旧入口留在明确的后端边界。 |

`native/CMakeLists.txt` 的源文件列表和编译定义仍引用这对文件。栈分析工具及按旧源码哈希核对的历史验证器仍记录原路径。整对文件退场前按上文门禁迁移活动工具，历史证据保持对应版本。[验收记录](acceptance/native-r7-20261207/node-scene-shell-migration.json)

#### 2026-12-07 Node 运行时视图工厂迁移

产品提交 `0cd61b8901` 将惰性 Node 视图、处理器构造、`_children` 访问器及 Node 和 Widget 共用的坐标与向量访问器工厂迁入 `jsb_node_views.cpp`。每次 VM 初始化和清理视图工厂状态，Node 壳通过原有登记协议接入工厂。处理器对象、共享缓冲区视图和包装沿用既有 se；旧包访问器所需的原始值、覆盖方法和迭代异常继续通过现有 V8 兼容操作交付。

`NativeNodeRuntime` 保留兼容方法标记和通用属性、调用、迭代适配，并保存渲染与旧 Prefab 调用方仍使用的类型身份。旧 Scene 加载、渲染和其他生产调用方沿用上一节点的退场条件。Node 视图工厂不再由该运行时分派实现持有。[验收记录](acceptance/native-r7-20261207/node-view-factory-migration.json)

Windows Release 在当前包、getter 覆写及 R5 旧 SDK 的首次和重建 VM 中各比较 126 个 Node 观测区间。共用向量访问器的 Widget 专项比较 338 个区间。17 项 Scene／Prefab 回归与 R5 基线一致，旧 Scene 加载包的异常原值和重试顺序与上一节点一致。39 项纯内置主表中 36 项与冻结 Web 基线一致，三个资产类型在两端均无可用测试入口。八项实窗及 Native 触摸操作、非空场景 172 帧及校准后 10 帧均保持帧内及帧间零引擎 JS、零 VM API 入口。44 份 SWIG 生成文件逐字节一致。

#### 2026-12-07 Scene 加载与 Prefab 旧计划接线迁移

产品提交 `60a1fe805d` 将旧 Scene 的 `_load`、批量创建、Director 加载状态及 bundle 回调交给 `jsb_scene_loading.cpp`。Prefab 类登记、旧组装辅助函数、原生缓存与计划回调的注册及 VM 清理交给 `jsb_prefab.cpp`。旧包沿用原有识别条件和异常作用域。当前包的 Scene／Prefab 组装与回滚仍在 JSB，Scene 通过 SWIG 的 `_commitPreparedScene` 提交给 Native Director。

`NativeNodeRuntime` 继续提供仍被调用的原始值、描述符、异常作用域与克隆服务。旧加载和计划函数的识别、状态及调度分别由 Scene 和 Prefab 绑定持有。整对运行时文件的退场仍按上文门禁核对其他生产入口。[验收记录](acceptance/native-r7-20261207/scene-prefab-binding-migration.json)

Windows Release 复验 17 项 R5 Scene／Prefab 用例和三项旧 SDK 专项。旧包分别覆盖 Scene 组装失败后重试、bundle 加载错误后重试，以及 Prefab 原生缓存、Symbol 原值和重试。Node VM 重建的 126 个观测区间与上一节点一致。39 项纯内置主表中 36 项与冻结 Web 基线一致，其余三个资产类型在两端均无可用测试入口。八项实窗及 Native 触摸操作、非空场景 163 帧及校准后 10 帧均保持帧内及帧间零引擎 JS、零 VM API 入口。44 份 SWIG 生成文件逐字节一致。

#### 2026-12-07 Node 事件与指针兼容接线迁移

产品提交 `313494d67c` 将旧包的 Node 输入状态及 UITransform 信号登记交给 `jsb_node_events.cpp`，鼠标和触摸状态分别由 `jsb_pointer_dispatcher.cpp` 与 `jsb_pointer_touch_state.cpp` 登记。Node 事件绑定读取旧包的自有访问器，再按原顺序处理自定义 getter、事件和指针调用。默认平台输入由 C++ 入队和派发。

`NativeLegacyBinding` 保存已登记函数的 se 包装，在 VM 清理前释放引用。兼容调用保留函数身份、接收者检查和异常原值，继续使用既有的原始值适配。旧 Node 壳、Scheduler 等仍用到通用登记，事件和指针仍需读取旧运行时的方法标签。等这些调用方迁出后再移除相应桥接。Scene 和 Prefab 继续通过各自的绑定使用 `NativeSceneAssetCompatibility.h` 中的兼容服务，退场条件包括旧包加载、异常传递及克隆服务完成迁移。

Windows Release 对照 288 个专项观测区间，覆盖 Node 事件、getter 覆写、指针门面及当前和旧包的指针输入，每个专项均包含 VM 重建。历史 `node-touch-state` 探针在两版播放器上均停在旧脚本分派的触点领取断言，当前 Native 触点领取、移动、结束和取消由实窗专项覆盖。八项实窗及 Native 触摸操作、非空场景 278 帧及校准后 10 帧均保持帧内及帧间零引擎 JS、零 VM API 入口。39 项纯内置主表中 36 项与冻结 Web 基线一致，三个资产类型在两端均无可用测试入口。44 份 SWIG 生成文件逐字节一致。[验收记录](acceptance/native-r7-20261207/node-event-pointer-binding-migration.json)

#### 2026-12-07 帧维护兼容接线迁移

产品提交 `d917f710d5` 将旧帧回调识别、管理器增删和 Pool 的构造、分配、回收、收缩及析构适配迁到 `NativeFrameMaintenanceCompatibility.cpp`，由 `jsb_frame_maintenance.cpp` 接入。显式 `_registerFrameMaintenance` 和旧包 `_installFrameMaintenance` 共用原有 C++ 时钟和 Native 容器维护。两条路径继续按原顺序读取覆盖方法、访问器和存储，收缩时使用实时容器列表，保留原始异常和重入顺序。

仍受支持的旧包通过现有后端的脚本来源识别、描述符安装、原始值处理和方法标签交付。模块登记中的渲染帧方法身份缓存属于渲染路径。它与上述通用兼容服务分别按原计划的调用方门禁退场。

Windows Release 的显式登记和旧包各在首次及重建 VM 对照 32 个观测区间，专项覆盖三类容器的实际收缩、析构、代理赋值、原始异常和重入。非空纯内置场景的 Native 池从 40 收缩到 16，254 个采样帧和校准后 10 帧均通过帧内、帧间零引擎 JS 和零 VM API 入口检查。八项实窗及 Native 触摸操作均通过同一检查。39 项纯内置主表中 36 项与冻结 Web 基线一致，三个资产类型两端均无测试入口。44 份 SWIG 生成文件逐字节一致。[验收记录](acceptance/native-r7-20261207/frame-maintenance-binding-migration.json)

#### 2026-12-07 Scheduler 兼容接线迁移

产品提交 `d9d100f89e` 将 Scheduler 公开方法、构造代理、目标身份、旧计时器登记、Director 的 Scheduler 视图及替换接线迁到 `NativeSchedulerCompatibility.cpp`。内部控制器由 `jsb_scheduler.cpp` 登记，VM 清理时释放兼容包装和状态。C++ Scheduler 继续控制定时器与更新队列。普通脚本和旧包沿用原方法入口，保留目标属性读取、优先级、回调与重入顺序及原始异常。无返回值的方法和对非 Scheduler 的控制器查询沿用 JS `undefined` 返回语义。

Scheduler 兼容绑定仍复用共享后端的描述符、构造和原始值分派。System 专属的安装、Director 系统登记及渲染接线继续按各自的退场条件处理。

Windows Release 在当前包、getter 覆写和旧包的首次及重建 VM 对照 300 个 Scheduler API 与构造观测区间。计时器专项对照优先级、延迟与重复、取消、System 覆写、回调异常和 update getter 的异常原值。非空场景的 Native 池从 40 收缩到 16，188 个采样帧和校准后 10 帧，以及八项实窗和 Native 触摸操作，均达到帧内、帧间零引擎 JS、零 VM API 入口。39 项纯内置主表中 36 项与冻结 Web 基线一致，三个资产类型在两端均无测试入口。44 份 SWIG 生成文件逐字节一致。[验收记录](acceptance/native-r7-20261207/scheduler-binding-migration.json)

#### 2026-12-07 System 安装与 Director 系统登记迁移

产品提交 `f2c7ee0fe4` 将 System 的公开方法安装、优先级比较适配和 Director 的 `registerSystem`、`unregisterSystem`、`getSystem` 及 `_systems` 视图迁到 `jsb_systems.cpp`。Scheduler 安装仍按原顺序交接 System 元数据。C++ SystemScheduler 继续维护系统列表、优先级与 update／postUpdate 顺序，兼容绑定保留属性访问、重入和原始异常交付。旧包使用共享的描述符、方法标签和调用适配，待相应调用方迁出后再移除桥接。

测试提交 `5332de0f15` 将 System 帧探针故意触发的两次 `Director.tick` 错误日志限定在各自的异常用例内。两个用例继续断言异常原值，其余错误诊断仍由运行器检查。

Windows Release 在当前包、getter 覆写和旧包的首次及重建 VM 对照 162 个 System 观测区间。帧专项覆盖同优先级顺序、update／postUpdate、重复登记、运行中增删和回调／getter 异常。八项实窗及 Native 触摸操作、非空场景 199 个采样帧及校准后 10 帧，均达到帧内、帧间零引擎 JS、零 VM API 入口。39 项纯内置主表中 36 项与冻结 Web 基线一致，三个资产类型在两端均无测试入口。44 份 SWIG 生成文件逐字节一致。[验收记录](acceptance/native-r7-20261207/system-binding-migration.json)

#### 2026-12-07 当前 SDK 改用生成的 System 登记

产品提交 `79b68bd64f` 在 `scene.i` 声明四个内部入口。`_registerSystems`、`_addSystem`、`_unregisterSystem` 和 `_getSystems` 由 SWIG 生成，直接调用处理 `se::State` 的 System 绑定。当前 SDK 使用原有 TS System 构造及公开属性，省去 Node 壳构造代理、System 方法安装和 Director 系统登记的标签分派。Director 的公开查找读生成绑定提供的列表。旧包继续使用其原安装协议，System 兼容方法及共享分派仍受该协议约束。

从当前源码重新构建 Windows Native SDK。专项在首次及重建 VM 主动拒绝旧 System 安装、旧登记及 System 元数据，且对照了原优先级、回调顺序和原始异常。旧包、System 和 Scheduler 帧专项均通过。39 项纯内置主表中 36 项与冻结 Web 基线一致，三个资产类型两端均无测试入口。实窗八项及非空场景 278 帧和校准后 10 帧均通过帧内、帧间零入口。变动的生成文件为 `jsb_scene_auto.cpp` 及生成中间副本，其余 42 份一致。[验收记录](acceptance/native-r7-20261207/system-generated-registration.json)

#### 2026-12-07 当前 SDK 的 Director 与 Scheduler 直连接入

产品提交 `39bdad976e` 通过 SWIG 的 `_registerScheduler` 和 `_bindScheduler` 注册 C++ Scheduler，并把它交给 Director。当前包省去 Scheduler 构造代理、目标身份、组件计时器和 Director 事件的旧安装元数据。Director 的 tick、Scheduler 替换、场景状态、暂停状态、常驻节点和控制方法使用其薄壳已有的生成入口。Scheduler 的回调、优先级和定时队列继续在 C++ 执行。

这一步完成了当前包的登记和替换直连。Scheduler 的 `_Scheduler` 手写控制器及操作绑定仍需换成生成入口，Director 的构图和 Root 就绪接线仍依赖旧运行时，`director-export.jsb.ts` 仍需随初始化依赖收口并入唯一薄壳。旧包使用的标签和描述符适配继续登记为待退场入口，按上文门禁逐个替换后删除。

Windows Release 使用从源码重新构建的 SDK。专项在首次及重建 VM 拒绝旧 Scheduler 安装、替换和相关元数据，对照定时器、系统顺序和原始异常。旧包 System 专项继续通过。39 项纯内置主表中 36 项与冻结 Web 基线一致，三个资产类型两端均无入口。八项实窗及 Native 触摸操作、非空场景 277 帧及校准后 10 帧保持帧内和帧间零引擎 JS、零 VM API 入口。[验收记录](acceptance/native-r7-20261207/director-scheduler-generated-registration.json)

#### 2026-12-07 Scheduler 控制器与操作改用生成绑定

产品提交 `8540c0c4e8` 将 `_Scheduler` 的构造、包装和操作交给 `scene.i` 生成，移除手写类注册和手写 `_dispatch` 挂载。当前 `scheduler.jsb.ts` 直接调用生成的计时、更新、取消、暂停、时间缩放和步进方法。回调参数仍使用现有 se 适配，C++ Scheduler 继续持有队列、优先级和回调顺序。生成包装沿用 IntrusivePtr，包装回收时清理计时器和脚本目标。仍调用旧协议的 SDK 通过生成的 `_dispatch` 进入同一套 C++ 操作。

当前包通过主动禁用 `_dispatch` 的测试。旧包的行为对照覆盖首次及重建 VM。Scheduler 和 System 帧专项覆盖计时顺序、取消、原始异常及 GC，结果与前一批一致。Windows Release 的八项实窗操作及非空场景 206 帧和校准后 10 帧保持帧内、帧间零引擎 JS、零 VM API 入口。39 项纯内置主表中 36 项与冻结 Web 基线一致，其余三项在两端均无测试入口。生成变更限于 `jsb_scene_auto.h/.cpp` 及其生成中间副本。[验收记录](acceptance/native-r7-20261207/scheduler-controller-generated-binding.json)

旧版 `_installScheduler`、`_setScheduler` 及对应标签仍有旧包调用方。

#### 2026-12-07 Director 构图与 Root 交接改用生成绑定

产品提交 `601c419558` 将当前 Native SDK 的 Director 入口合到 `game/director.jsb.ts`。SWIG 生成 `_registerRenderPipeline`、`_selectBuiltinPipeline`、`_getRenderRoot` 和 `_trySetRenderRoot`。Director 继续持有 Root 并沿用现有 se 包装。NativePipeline 根据正式的管线选择与登记状态执行默认 C++ 构图，遇到自定义构建器或显式渲染回调时使用已登记的脚本边界。

当前 SDK 退出 `directorScheduler.initialization` 的渲染安装与 `rootAssetView` 的转发安装。旧整包仍使用 Root 访问器、构图与管线名称的标签分派，旧初始化与转发标签随旧整包协议退场。Root 自身的构造和模型池继续按退场清单核对。Web 的 Director 与渲染实现不变。

Windows Release 专项覆盖 VM 重建、Root 包装身份、无效赋值、回调的原始异常、视口像素、自定义构建器及显式渲染回调。受支持旧包的渲染专项与原记录一致。39 项纯内置主表中 36 项与冻结 Web 基线一致，三项资产在两端均无测试入口。八项实窗操作、非空场景的 280 个采样帧及校准后 10 帧均为零引擎 JS、零 VM API 入口。[验收记录](acceptance/native-r7-20261207/director-render-generated-binding.json)

#### 2026-12-07 Root 初始化与对象池改用生成绑定

产品提交 `04276d875d` 通过 `scene.i` 生成 Root 构造、初始化、监听登记和模型／灯光池的取还入口。`root.jsb.ts` 保留数据池和纹理布局的脚本接线、自定义工厂及公开 API，C++ 负责池的持有、复用和收缩。Model 的默认构造钩子改走生成登记。旧包仍可使用原有构造、初始化和工厂标签。当前包退出对应的描述符安装。

Windows 上沿用原有 Root 池包装表与销毁方法读取。这两项数据访问在收缩时仍调用现有 V8 适配，归入 R7 后端无关门禁的剩余项。试用通用 se 属性读取时，收缩 24 个对象的同一帧出现 48 次 VM 入口。复用原有数据访问保留了任意 `destroy` 覆盖、原始异常与重试顺序，se 接口维持原样。

Windows Release 的十组 Root 专项覆盖构造和初始化、自定义工厂、包装身份、引用回收、收缩、重入与原始异常。另验证旧包的工厂路径。39 项纯内置主表中 36 项与冻结 Web 基线一致，三项资产在两端均无测试入口。八项实窗操作与非空场景 193 个采样帧、校准后 10 帧均通过零引擎 JS、零 VM API 入口检查，模型池从 40 收缩至 16。[验收记录](acceptance/native-r7-20261207/root-generated-binding.json)

#### 2026-12-07 Root 管线与 Batcher2D 借用接线

产品提交 `159669e098` 通过 SWIG 生成 Batcher2D 借用入口，复用现有 se 包装与 C++ 销毁失效回调。`root.jsb.ts` 用弱键表把借用包装关联到其 Root，并直接使用原有生成绑定设置管线和通知状态变化。当前包退出 `batcher2D`、`_createBatcher2D`、管线设置及全局状态变化的方法标签安装。旧包的 Root 借用入口也改由 SWIG 注册，保留原有的包装关联与安装协议。

当前包和旧包的管线专项均覆盖首次与重建 VM，验证自定义构建器、渲染回调、原始异常及访问顺序。维护专项覆盖借用包装在 Native 销毁后的失效；实际渲染专项覆盖视口像素。39 项纯内置主表中 36 项与冻结 Web 基线一致，三项资产在两端均无测试入口。实窗八项、非空场景 209 个采样帧及校准后 10 帧均通过零引擎 JS、零 VM API 入口。这批收口限于 Root 的管线和 Batcher2D 借用；Root 缩池包装表与销毁方法读取仍按后端无关门禁复核。[验收记录](acceptance/native-r7-20261207/root-pipeline-batcher-generated.json)

#### 2026-12-07 Director UI 渲染队列改用生成绑定

产品提交 `9b49364c9b` 由 SWIG 生成 UI 渲染队列的启用、登记、移除、标记和刷新入口。当前 SDK 的 Director 薄壳直接使用分开的生成方法，Node 按新入口识别 Native UIRenderer 声明。调度与更新继续由 C++ 执行。旧 SDK 的 `_installNativeUIQueue` 和 `_uiRendererQueue` 也由 SWIG 注册，保留旧参数和分派；旧手写注册已移除。

Windows Release 的当前包在首次与重建 VM 均禁用旧队列入口，验证基类 UIRenderer 注册、Sprite 操作和实际绘制。旧 SDK 的渲染结果与上批一致。39 项纯内置主表中 36 项与冻结 Web 基线一致，三项资产在两端均无测试入口。八项实窗操作、非空场景 208 个采样帧和校准后 10 帧均为零引擎 JS、零 VM API 入口。独立运行 SWIG 生成的 scene 头文件和实现文件与构建产物逐字节一致。[验收记录](acceptance/native-r7-20261207/ui-renderer-queue-generated.json)

### R8 纯内置发布验收

Windows Release 的直接加载及稳态抽样对应当时的 Native Director 实现。脚本 Director 方案按以下条件复验。[当前 Native 对象清单及直接加载记录](native-2d-class-scope.md#windows-release-直接加载验收)

- 复跑 39 项纯内置主表及资源、场景、窗口、输入、渲染和维护专项。核对受支持对象的生命周期、顺序和像素。历史三项两端无入口的资产继续记录，有测试入口后补证据。
- 用非空场景核对平台节拍只驱动一次脚本 Director，暂停、恢复、手动 step 和各阶段顺序符合原有合同。加载、实例化、切换及普通脚本创建、查询和修改内置对象另行验收。
- 使用当前导出链产出的完整无用户自定义脚本包冷启动。沿正式 Bundle 入口加载启动场景和另一个场景，实例化嵌套 Prefab，核对共享／循环引用、覆盖、实际绘制与销毁重建。保留导出物和播放器的来源、哈希与启动日志。
- 单列非法挂载、未知类 ID、用户脚本模块或脚本绑定的拒绝诊断及回滚。核对 VM 重建、资源释放、公开面、SWIG 再生和删除兼容入口后的实际运行。原 72 项中的 33 项用户组件和混合用例保留为历史记录。

## 按职责拆解现有 manual

每个单元登记“旧入口/当前状态 → Native 宿主 → 脚本任务合同 → SWIG 公开面 → 所选后端 → 验证 → 删除项”。先保留既有正确核心，再迁移绑定层业务。

| 职责 | 核心归属 | 边界适配 |
| --- | --- | --- |
| Object 有效性、退休与销毁队列 | CCObject、销毁协调器 | 公开绑定；用户字段清理与包装释放。单独审计脚本 CCObject 构造，不据存在 C++ 基类认定全入口已统一。 |
| Node/Component 生命周期与数组 | Node、Component、NodeActivator、ComponentScheduler | 公开内置类型解析、Native 工厂、包装身份及失败结果。 |
| 克隆、Prefab 与 Scene | 既有图复制核心、Prefab、私有实例状态、Scene/SceneGlobals | JSB 解析字段、引用和加载输入。C++ 持有运行图，负责对象创建、适用的核心复制与提交。 |
| 系统、输入、事件和维护 | Director、Scheduler、Native 事件／指针服务及池 | 默认派发在 C++，保留的独立公开脚本调用单列。 |
| 2D、Root 与内置渲染 | 各组件、Root、现有 renderer/pipeline 及必要私有服务 | 保留用户公开渲染 API 和用户扩展回调；默认构造、几何、后处理和提交直接操作 C++ 对象。 |

单个单元必须完整经过“纯核心/契约 → 生成绑定/通用适配 → 所选后端验证 → 移除旧业务分支”。不把全部删除工作留到 R7，也不在移除 V8 代码时将默认引擎算法搬回 `.jsb.ts`。

### R3 调用链中的直接 V8 依赖

以下为 R3 的源码审计与迁移记录。其中的旧 SDK、历史回退和用户组件路径只用于定位待删除代码，发布范围和删除条件见现行 R7 与 R8。

以下调用图和专项保留各检查点的实测范围。用户组件的构造和回调记录用于识别退场入口，当前验收以[纯内置发布矩阵](#r8-纯内置发布验收)为准。

下表保存各迁移节点的调用链审计。最新的纯内置状态与退出条件见上文的组件快照与清理验收及公开挂载的兼容分派。Node 查询的直接 V8 分派已复核至 `a5110b1b07`，包括当前 SDK、旧 SDK 和关闭组件 API 时的回退。Sprite 挂载与注册的继承准入核对到 `a55ade576d`。壳初始化继续沿用 `f447f206ff` 的逐调用点审计。

| 路径 | 当前源码和直接依赖 | 替换位置与验收 |
| --- | --- | --- |
| Sprite 原生分配 | `2d.i` 包含真实类型，生成的 `js_new_cc_Sprite` 调用 `new cc::Sprite()`，用 `JSB_MAKE_PRIVATE_OBJECT_WITH_INSTANCE` 和 `se::Object::setPrivateObject` 绑定同一实例。当前 SDK 不调用旧 `_createSpriteComponent`，后者暂供旧 SDK 使用。 | 已通过生成物检查和阻断旧工厂的负向对照。构造、查询与重复获取须保持同一包装。 |
| Sprite 添加、壳初始化与继承拒绝 | [addNodeComponent](../native/cocos/bindings/manual/NativeComponentMount.cpp#L804) 用原有 `se::Object::createObjectWithConstructor` 调用选定的 Sprite 或用户构造器。当前 SDK 在得到对象后通过 [validateConstructedComponent](../native/cocos/bindings/manual/NativeComponentQuery.cpp#L137) 执行脚本类型校验，保留自定义 `Symbol.hasInstance` 和原始异常。 | Director 与当前 SDK 配合时，[挂载和类注册的继承准入](../native/cocos/bindings/manual/NativeComponentQuery.cpp#L73) 通过 se 检查。当前 SDK 的[类名查表与父类遍历](../native/cocos/bindings/manual/NativeComponentMount.cpp#L236)经 se 完成。当前 SDK 的内置构造器身份与能力检测也已迁入 se。公开 addComponent 的常规运行时路径通过 se 保留原始名称和依赖参数，并调用内置工厂或脚本构造器。当前玩家的挂载诊断通过 se 读取和格式化，调试分支的 JavaScript 加法及原始异常抛出仍经 NativeNodeRuntime。Editor 挂载与玩家共用 se 路径，待恢复组件事务仍由 NativeNodeRuntime 接入。Sprite 的 [`_ctor` 安装](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L1320) 和对象接收者的构造分派使用 se。缺少操作包的旧 SDK 使用相同的[壳字段及 Vec2 初始化](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L717)。[借用构造方法](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L831)也通过 se 保留原始接收者和参数，旧原始值分派已移除。Sprite 的 [RenderEntity 创建](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L655) 经 se 调用原有共享缓冲区初始化；颜色视图的[通道同步](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L1396)、RGBA 发布和整色赋值由 se 执行。视图创建、读写陷阱、字节方法包装和解绑均通过 se。Sprite 构造直接安装该视图。共享渲染器继承的 [`_color` 和 `color` 属性](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L1964)也由 se 安装和分派。Sprite 构造结束时直接把对象包装交给 se 的 Component 状态安装。`_atlas`、`_spriteFrame` 实例访问器均由 se 创建。前者直接读写 C++ Sprite，后者通过 se 选择并调用当前 `_native` 方法。[填充中心的绑定和解绑](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L1311)及坐标访问器也由 se 处理。Sprite 默认后端转接由 [configureSpriteBackendFacade](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L542) 安装，并经 se 调用生成方法。`UI_BACKEND_CALL` 仍适配其他组件。Sprite 的普通公开属性、填充属性及帧属性经 se 绑定。[按名称换帧](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L1085)和[材质刷新](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L1109)也使用 se。前者仍动态调用 SpriteAtlas 的公开查找方法，后者调用当前后端。Release 告警和只读或不可调用错误继续复用 NativeNodeRuntime 的诊断适配。Sprite 的材质属性和 `_syncMaterial` 也由 se 分派。Sprite 的恢复入口、颜色和帧恢复及继承优先级读写均由 se 分派。Sprite 与 UIRenderer 的销毁逻辑和共享材质绑定、同步、释放也由 se 分派。材质释放的迭代及关闭由 se 执行，保留[原始异常的后端适配](../native/cocos/bindings/manual/NativeNodeRuntime.cpp#L2012)。Sprite 的直接构造由 [registerSpriteConstructor](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp) 在公开生成类时安装 se 构造检查。其余尚未迁移的内置组件仍在 `jsbConstructorWrapper` 中检查原型。旧 SDK 缺少校验元数据时仍使用原有构造后 `InstanceOf`。直接 new、派生 new、挂载和脚本重试分别验收。 |
| Node 查询 | 四个公开查询与旧 SDK 查询使用 [scene SWIG 入口](../native/tools/swig-config/scene.i#L823)和 [NativeComponentQuery](../native/cocos/bindings/manual/NativeComponentQuery.cpp)。可见数组遍历、子树递归和回退查询使用原有 se。内部子树入口以 VM 数组传递原始值，保留 Symbol 和宽 BigInt。 | Director 的八个旧 V8 分支和仅组件配置的 `NativeLegacyNodeQueries` 注册均已删除。仅组件 API 启用和全部关闭的配置经生成的 `_installNativeShell` 装配旧查询。真实 Node 或 Scene 的封闭 Sprite 首项查询通过 [findOwnedSprite](../native/cocos/bindings/manual/NativeComponentQuery.cpp#L91) 读取 Node 组件数组，并检查脚本可见包装、索引描述符和数组版本。见[回退查询](acceptance/native-r3-20261203/generated-rollback-node-query.json)和[子树查询原值验收](acceptance/native-r3-20261203/generated-child-query-raw-arguments.json)。 |
| 挂载与返回对象的保活 | SWIG 生成 [Node._mountComponent、_unmountComponent 与 _readComponents](../native/tools/swig-config/scene.i#L773)。快照先持有 Node 的 IntrusivePtr 数组副本，再转换包装。卸载通过 se 识别包装类型，并交给 [Node::removeComponent](../native/cocos/core/scene-graph/Node.cpp#L687) 处理重入与删除。Director 路径使用 se 原有映射复用和创建包装，组件数组只保存 Native 持有关系。 | 当前 Director SDK 的挂载及脚本复制通过 [readComponentMountHooks](../native/cocos/bindings/manual/NativeComponentMount.cpp) 按顺序读取八个 hook。挂载检查实际选中的方法；若为生成的原方法，直接调用与 SWIG 共用的 C++ 挂载实现，用户覆盖经 se 调用。挂载成功后清除临时 owner。公开挂载入口和对象的属性恢复、hook 选择均通过 se。单个 Node 的替换和回滚由 se 投影调用 C++ 拓扑逻辑。跨 Node 的恢复作用域由 se 安装、分派、遍历及编排，访问失败时暂存及重抛原始异常仍由 NativeNodeRuntime 处理。当前 SDK 的可写组件视图和编辑回调由 se 安装及分派，覆盖普通调用、构造和原始值借用。恢复及可写视图迭代和关闭通过 se，异常捕获重抛仍经 NativeNodeRuntime。查询与遍历复用 Node 数组和原有包装映射。按当前包装合同验证 Native 持有后包装可回收、重新查询、GC 重入及 VM 重建。 |
| 激活、启停与销毁 | [NodeActivator::schedule](../native/cocos/core/component/NodeActivator.cpp#L120) 更新定时器和组件调度。[notifyActivation](../native/cocos/bindings/manual/jsb_scene_manual.cpp#L1438) 通过 `se::Object::call` 调用注册函数，用户 hook 的读取、调用和异常原值交给 JSB 回调。`148aef2f6b` 已移除直接 V8 句柄转换、函数标记和 `COMPONENT_ACTIVATION_DISPATCH` 分支。 | [componentFlags](../native/cocos/bindings/manual/NativeComponentFlags.cpp) 已由 scene SWIG 生成入口调用。Director 通过 [installComponentStateProperties](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L671) 处理 `node`、`_enabled`、`_objFlags` 和 `enabled` 的描述符安装，并以私有 WeakMap 识别 Prefab 的标志 setter。实例 getter 及原型 `enabledInHierarchy` 的创建、读取和原值返回已通过 se。实例的 `node`、`_enabled` 和 `enabled` setter 由 se 创建和分派。旧标志位描述符、原始值实例的属性安装和模块交付的状态辅助函数已改用 se。借用组件访问器通过 se 安装和分派。兼容构造入口的原始值封装和激活调用的异常边界仍经过 [NativeNodeRuntime](../native/cocos/bindings/manual/NativeNodeRuntime.cpp#L1169)。当前 SDK 的六个销毁阶段由 [dispatchComponentCleanup](../native/cocos/bindings/manual/NativeComponentCleanup.cpp) 经 se 处理，包括即时销毁标志、恢复 Node 引用、移除事件和脚本 hook。选中原生 `_onPreDestroy` 时直接保留 `Component::preDestroyBase()` 的完成结果；用户覆盖及其捕获的异常由原函数处理。缺少清理元数据的旧 SDK 共用 se 清理实现，由 `finish_native_component_wrapper` 保留 V8 异常边界。 |
| 帧 hook 查询、逐个回调及批次回调 | [ComponentScheduler](../native/cocos/core/component/ComponentScheduler.cpp#L209) 决定顺序、取消和重试。当前 SDK 的[钩子查询](../native/cocos/bindings/manual/NativeComponentMount.cpp#L330)、[标准 getter](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L708)及[逐个和批次回调](../native/cocos/bindings/manual/jsb_scene_manual.cpp#L1611)通过 se。批次由 C++ 保活接收者，兼容分派保留 JS 数组。[原始异常捕获、重抛](../native/cocos/bindings/manual/NativeNodeRuntime.cpp#L1172)仍直接使用 V8。 | 缓存失效、嵌套调度、中断、getter 查询失败和原异常身份已在 Windows Release 复测。当前 SDK 在两次 VM 初始化中的帧查询与回调区间均未执行引擎 JS。旧 SDK 或不同的分派函数沿用兼容路径。异常边界迁移与稳态回调开销仍待收敛。 |

用户脚本组件的原生分配已于 `a82e9eb197` 转入 [scene.i](../native/tools/swig-config/scene.i)。SWIG 生成既有的 `Node._createScriptComponent`，按公开 Component 包装返回，保留用户原型和挂载身份。组件关闭配置省略工厂；旧 SDK 使用同一签名。当前 SDK 与 Director 同时启用时，[代理及公开注册](../native/cocos/bindings/manual/NativeScriptComponentConstructor.cpp#L157) 和 [构造分派](../native/cocos/bindings/manual/NativeScriptComponentConstructor.cpp#L196) 走 se。构造分派处理实际 new.target、被替换的父构造器、排除类型、匿名类 ID、执行顺序和字段写入。每次构造通过 [installComponentStateProperties](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L671) 安装 node、enabled 和标志访问器；入口及部分访问器函数仍由 NativeNodeRuntime 提供。旧 SDK 保留 [scriptComponentConstruct](../native/cocos/bindings/manual/NativeNodeRuntime.cpp#L1947)，仅组件配置沿用 ScriptInstance 调用两参数工厂。

生命周期异常仍经过三个直接调用 V8 的边界。[激活钩子](../native/cocos/bindings/manual/NativeNodeRuntime.cpp#L1123)须在激活事务回退前交付原始抛出值，[帧钩子查询和调用](../native/cocos/bindings/manual/NativeNodeRuntime.cpp#L1106)须区分正常返回、用户异常和错误上报器二次抛出，[激活事务入口](../native/cocos/bindings/manual/NativeNodeRuntime.cpp#L1144)须暂存异常、恢复作用域后重抛。原有 [se::Object::call](../native/cocos/bindings/jswrapper/v8/Object.cpp#L791)只有成功标志和正常返回值。[异常回调及 `__errorHandler`](../native/cocos/bindings/jswrapper/v8/ScriptEngine.cpp#L1255)交付位置、消息和堆栈等诊断值，无法用于异常对象的身份传递。若用 JS 函数包住读取和调用，成功帧也会进入引擎 JS；若仅在失败后启动捕获，已经无法取得原始值。R3 仍须同时满足异常合同、原有 se 接口和成功帧零引擎脚本三项门禁。

本批在 Windows Release 的 Director 开启与仅组件配置中验证同一混合场景。脚本构造、启停、两帧和销毁共 13 个轨迹项与 Web 相同。阻断旧 Sprite 工厂后，新路径仍通过，旧玩家对照命中了阻断。Component 与 Director 同时关闭的回退配置另测混合场景和内置 Sprite。三种配置共 20 个成功进程。测试 SDK 的指纹尚未登记，发布矩阵另行验收。生成源码及接口扫描仅覆盖本批两个 SWIG 模块，上表的 manual 调用链继续开放。[R3 首批验收](acceptance/native-r3-20261203/component-bindings.json)

`b4af5f11ce` 修复预销毁绑定返回后外层清理遗漏待传播异常的情况。两种配置各自复跑 72 个生命周期用例，与 R2 对应配置逐项一致。Node 查询在三种配置下与 Web 对照了同序首项、字符串类型、子树遍历和自定义匹配器重入后抛出的 Symbol。记录见[生成工厂与生命周期通知验收记录](acceptance/native-r3-20261203/script-binding-checkpoints.json)。

`fee26ee564` 的用户构造器测试对照了 Web 和 Native 的 Proxy construct trap、原始 Symbol 异常、失败后空数组和重试后的包装身份。`dc812c2293` 的快照在版本命中时返回 undefined，调用者修改快照不影响 Node 数组。现有壳只调用零参和单参形式。传入两个或更多参数时，旧私有入口返回新快照，生成入口按声明拒绝多余参数。

Node 查询曾试行两个生成绑定。逐项读为 se::Value 的版本（`52b797d318`）在借用 Node 方法时丢失 Symbol 和 64 位以外的 BigInt。用脚本对象保留原值（`bca83c96c0`）通过行为用例，但精确执行跟踪在 45 项操作中发现 16 项执行引擎 JS。撤回候选（`32fd0287e9`）后仅显式覆盖的 `sceneApplyOverride` 一项命中。首次运行及同进程重建各测一次。保留测试覆盖借用、动态增长的 Proxy 数组及用户匹配器重入。接续迁移先让真实 Node 的普通内置查询使用原生类型描述与组件数组，再处理可观察的用户匹配器和借用接收者。两类用例均满足原值、访问顺序和默认路径执行门禁后，才删除两个旧查询入口。[构造、查询和执行跟踪记录](acceptance/native-r3-20261203/node-construction-and-queries.json)

`3fa32dd966`、`c36a00e684` 和 `810c36310d` 分别迁移了包装间的引用、已回收包装的识别，以及挂载入口。Windows Release 在首次运行和同进程 VM 重建后各通过 11 项对象保活和 4 项 Prefab 缓存测试，包括外部仅持有组件、节点重新挂载和异常中触发 GC。两种启用配置的 72 项生命周期结果与各自 R2 基线一致，其中 3 项 Asset 在基线与本次均无可用入口。回退配置省略生成的私有组件入口。[挂载与包装寿命验收](acceptance/native-r3-20261203/mounted-wrapper-lifetime.json)

`f447f206ff` 对照了预销毁属性查找、调用及嵌套异常。两种启用配置的 4 种用户覆盖与 Web 逐项相同。Proxy 原型在首次 getter 抛出 Symbol 后仍保持挂载，重试只读取一次 getter，并以原组件作为接收者。若移除最外层异常检查，`component-disable-error-immediate` 会在用户异常后错误提交销毁。现有 se 可完成查找及调用，生成的 void 包装可能在嵌套异常时返回 undefined，外层仍须确认异常状态。回退配置中省略 super 后的数组成员关系与此前的回退玩家一致，与 Web 存在既有差异。[预销毁读取、重试与负向对照](acceptance/native-r3-20261203/pre-destroy-hook-lookup.json)

`c803f6baa4` 的查询验收覆盖三种 Windows Release 配置，每种配置的 9 项结果均与 Web 一致。此前两种启用配置会在查询封闭的 Sprite 时执行自定义 `Symbol.hasInstance`，修正后与 Web 一样跳过该匹配器。开放类型仍会逐项读取匹配器，并保留接收者、参数数目、Symbol 和宽 BigInt。启动时拦截生成入口，验证了首项和多项输出的实际调用。两种启用配置各复跑 72 个生命周期用例，与各自基线逐项一致，其中均有 3 项 Asset 缺少测试入口。首次运行和 VM 重建各 45 个跟踪区间，只有场景显式覆盖执行了引擎 JS。此项检查记录脚本执行，查询耗时尚未测量。[查询行为、公开面、生成物与执行证据](acceptance/native-r3-20261203/generated-node-queries.json)

`f2aa7220dd`、`79e9f4410d` 和 `e53281dba7` 分别接入子树遍历、多项和首项公开查询。`3acaf30505` 接入构造结果校验。`f0ac20fa62` 恢复私有静态查询函数的名称和形参数目。三种 Windows Release 配置的 12 项查询均逐项对照 Web；两种启用配置另对照构造失败重试、72 项生命周期及生成入口。三种配置还逐名比较了 Node 和其原型上的属性，对照了查询函数描述符。首次运行和同进程 VM 重建的执行跟踪单列。[公开查询与构造校验记录](acceptance/native-r3-20261203/public-node-query-dispatch.json)

`5a7aea0865` 将 Sprite 和用户组件构造都使用的 `Node._componentBindingInfo` 转由 scene SWIG 规则生成，并删除 Director 对该函数的手写分派。组件 ID、Sprite 的实体和渲染属性由 [getComponentBindingInfo](../native/cocos/bindings/manual/jsb_scene_manual.cpp#L985) 通过 se 返回。Director 继续使用既有 GC 观察器跟踪包装。两种启用配置逐项对照旧玩家的字段、实体身份、函数描述符、原始异常和构造重试。回退配置验证该入口缺席。三种配置的混合生命周期轨迹及状态均与 Web 相同，scene 模块的六个生成文件可逐字节复现。[构造信息绑定验收记录](acceptance/native-r3-20261203/component-binding-info.json)

`21a97554d6` 接入 ScriptComponent 的 SWIG 构造入口，`efd5b44635` 接入 se 的代理安装与类注册。Windows Release 的首次运行和同进程 VM 重建各通过 15 项构造检查。两次均捕获了六参数构造分派和两参数分配，旧玩家只捕获到分配。脚本覆盖返回的 Symbol、宽 BigInt、父构造器替换、构造失败重试及包装回收均有实测。错误路径仍会附带 SWIG 的重载参数数目诊断，脚本收到的异常保持原值。[用户组件构造验收记录](acceptance/native-r3-20261203/script-constructor-dispatch.json)

`cdc1f994a6` 将 `Node._componentFlags` 的标志读写和访问器创建接入生成绑定。Prefab 缓存以实际 setter 身份决定是否直接写 C++ 字段，用户替换、绑定或代理的 setter 仍收到调用。Windows Release 三种配置逐项对照旧玩家的访问器结果和 Node 公开属性，各自的 12 项查询均与 Web 一致。两种启用配置各复跑 72 项生命周期，均与上个节点相同，其中 69 项可观测、3 项 Asset 缺少夹具入口。三种配置的 scene 源码和头文件均可逐字节再生成。[组件标志与 Prefab setter 验收记录](acceptance/native-r3-20261203/component-flag-accessors.json)

两项历史夹具在本次变更前后分别停在同一断言。`run-component-state` 仍期待覆写 `_onPreDestroy` 且省略 super 时发出移除事件。`run-prefab-component-fields` 默认场景仍期待挂载组件的启停异常经过旧的上报函数。验收记录保存了两组前后日志，并单列了通过的 setter 身份专项、VM 重建与当前生命周期基线。

`a00e1ce88f` 统一了销毁钩子的单次属性读取和原接收者调用。专项分别在脚本组件、覆写预销毁且省略 super 的脚本组件、Sprite，以及不可调用的字段上测试读取失败和重试。`7e9d496a4b` 修正了 Sprite 从 Node 数组移除后、字段析构器运行前过早丢失公开 node 的问题。两种启用配置中，首次失败时的有效性、owner 和数组成员关系，以及重试后的结果均与 Web 一致。回退配置保留既有的省略 super 后数组成员差异。

`7713e08a29` 修正了包装转换的重复 GC 强引用。修复前，运行时清理夹具的堆快照显示全局强句柄直接持有 Sprite，分离的组件又能读到原 Node。转换已有一次强引用，旧辅助函数对同一包装再次加引用。修复后，普通和覆盖 getter 两组均在首次运行和 VM 重建后回收包装；仅由 C++ 持有的组件、节点与 Prefab 仍可取回原脚本对象。外部持有判定仍使用 GC 开始通知。[销毁、重试、包装回收和剩余差异](acceptance/native-r3-20261203/destruction-and-wrapper-roots.json)

`a55ade576d` 在 Director 的挂载和注册入口共用构造前准入检查。两种启用配置中，直接 new、挂载及注册 Sprite 派生类均抛出原 TypeError，失败后列表为空、类名未注册，后续合法挂载成功。自定义匹配器收到原始宽 BigInt，抛出的 Symbol 保持身份。仅组件配置沿用 JSB 准入逻辑，回退配置与自身旧玩家对照。三种配置各 12 个查询用例与 Web 一致，两种启用配置各 72 个生命周期结果与前一节点一致，其中各有 3 项 Asset 缺少入口。[继承准入与公开面记录](acceptance/native-r3-20261203/component-admission.json)

`4d68804b6e` 在 Director 的当前 SDK 上迁出组件销毁分派。两个启用配置各自的 72 项生命周期结果与上一节点逐项一致。两组分别对照 Web 的四项析构和四项嵌套清理，覆盖异常身份、用户捕获、拒绝提交及重试。回退配置有两处已有差异：脚本省略 `super`，或捕获 `super` 抛出的错误后继续时，组件已失效，Web 的 Node 列表仍保留该项，回退配置将其清除。两组运行时清理探针分别在首次运行与 VM 重建后确认包装被回收。每组共 46 个跟踪区间，均未观测到引擎 JS 执行。[清理分派、失败对照和复测记录](acceptance/native-r3-20261203/cleanup-dispatch.json)

`2147e2c807` 删除 Director 对 `Component.getNode/isEnabled/setEnabled` 的重复注册。状态访问器调用 SWIG 生成的方法。两种启用配置的 72 项生命周期结果分别与上一节点一致，含各 3 项缺少夹具的 Asset。三种配置核对了生成绑定场景和 Node 公开面。持有用户组件并通过基类原型读取 node 后，卸载组件，其原 Node 可在 GC 后回收；同进程重建 VM 后结果相同。[生成方法、所有权和公开面记录](acceptance/native-r3-20261203/component-state-methods.json)

`271b7bcb38` 将 Sprite 直接构造的继承检查迁出 V8。脚本看到的构造器、`n2d.Sprite` 和原型上的 `constructor` 指向同一公开对象。通过检查后才调用 SWIG 构造器分配 C++ Sprite。两种启用配置均保留派生拒绝、别名构造、原型 getter 的异常身份和重试，回退配置与自身基线一致。三种配置各 12 项查询与 Web 一致；两种启用配置各 72 项生命周期与前一节点一致。错误适配器在每个 VM 启动时创建，拒绝构造时抛出 TypeError。Sprite 初始化和公开接口的执行跟踪分别记录了首次运行与重建。[构造行为、执行和依赖记录](acceptance/native-r3-20261203/sprite-constructor-target.json)

`edcb85e469` 的 Sprite 查询专项在三种 Windows Release 配置中均与 Web 一致，覆盖真实节点、字符串类名、顺序改写、getter 异常、重入挂载和 Proxy。两种启用配置各复测 72 项生命周期，其中各有 3 项 Asset 缺少入口。三个配置的 Node 公开属性和六个重新生成的 scene 文件均通过对照。在 Director 启用的同一进程内，400 次静态生成入口查询的中位耗时为 6.767 ms，关闭该入口的原生数组选择后为 7.097 ms。计时范围限于该混合节点的静态查询。[原生数组查询验收记录](acceptance/native-r3-20261203/owned-sprite-query.json)

`bd8b70ba9a` 将实例标志描述符的构造、脚本工厂覆盖和属性定义迁入 se。保留工厂返回的可枚举 Symbol 键、原始异常、重试和 Prefab setter 身份。三种 Windows Release 配置的脚本覆盖专项均与各自前一个玩家一致，Node 公开属性分别逐名对照 296、271、251 项。两种启用配置各复跑 72 项生命周期，其中各有 3 项 Asset 缺少测试入口。运行时清理及包装保活另测首次启动和同进程 VM 重建。[标志属性安装验收](acceptance/native-r3-20261203/component-flag-installation.json)

`305c974c03` 对照普通 Node、Scene 和脚本覆盖的挂载。脚本组件的八个 hook 按既有挂载顺序各读取一次，隔项可调用的字段得到掩码 170。挂载覆盖返回宽整数时按脚本真值继续；临时 owner 的 delete 抛错时，异常原值传回，已挂载组件仍在数组中。三种 Windows Release 配置的 12 项查询均与 Web 对照，两种启用配置各 72 项生命周期与上一节点一致（各 3 项 Asset 缺少入口）。恢复夹具的 76 个区间有 6 个执行引擎脚本，Prefab 脚本构造和复制的 50 个区间有 0 个；均与前一玩家逐区间相同。[挂载、复制和清理验收](acceptance/native-r3-20261203/component-mount-hooks.json)

`58c7529a41` 迁移了 Node.addComponent 的注册表查找和 Component 父类检查。含空字符与未配对代理码元的别名能命中原类，父类 getter 收到原值，其异常和重试后的组件数量与旧玩家一致。三种 Windows Release 配置逐项对照，Director 启用时保留两处已有的 TypeError 文本差异（替换全局 Object 或其 getPrototypeOf 方法）；另外两种配置与 Web 专项完全相同。两种启用配置各 72 项生命周期与前一节点一致，各含 3 项缺少测试入口的 Asset。64 次完整挂载的进程内中位数，构造器入参在旧玩家为 33.38–34.09 ms、新玩家为 34.45–35.76 ms，类名入参分别为 34.16–34.24 ms 和 34.56–35.87 ms，每版各测两个进程。[类型解析、执行跟踪与计时记录](acceptance/native-r3-20261203/component-class-lookup.json)

`d99e9ade7a` 迁移了首项查询的返回路径。正常的 `getComponent(Sprite)` 返回原 Sprite 包装或 `null`。借用方法的测试使用超过 64 位的 BigInt，验证脚本提供的值经过绑定后仍完全相等。三种 Windows Release 配置各 12 项查询与 Web 一致，Node 公开属性逐名对照分别为 296、271、251 项。两个启用配置各 72 项生命周期与上一节点一致，各含 3 项缺少测试入口的 Asset。两个 VM 生命周期合计 90 个执行区间，仅显式场景覆盖在每个 VM 各执行一次引擎脚本。500 次公开 Sprite 查询的进程内中位数，旧版为 14.684–14.687 ms，新版为 15.140–15.414 ms，每版各测两个进程。[生成入口、混搭兼容、执行跟踪与计时](acceptance/native-r3-20261203/first-query-return.json)

`3b9c197f30` 将挂载前的内置构造器识别和能力检查迁入 [resolveDirectComponent](../native/cocos/bindings/manual/NativeComponentMount.cpp#L244)。当前 SDK 提供私有类型命名空间，C++ 通过 se 按原顺序读取类及 Director 能力，再按构造器身份比较。专项与上一玩家对照了 Canvas getter 异常、接收者、失败后的组件数量、重试，以及 Button 和 Sprite 的挂载。Node 挂载覆盖报告记录两个 VM 的 52 个执行区间，执行引擎脚本的 8 个区间与前一节点一致。Sprite 壳在普通和 getter 覆盖配置下各完成两次 VM 执行，作为下一批壳初始化迁移的对照。[内置类型识别验收](acceptance/native-r3-20261203/direct-component-lookup.json)

`e3bf7523db` 将 Sprite 壳的重复初始化检查、借用方法适配、后端包装、默认字段和填充中心 Vec2 初始化移到 se。构造探针在当前玩家记录到 24 次属性读取，重复调用只读取初始化标记所需的 2 次，上一玩家使用同一 SDK 时均为 0 次。构造信息 getter 只读取一次，返回的 212 位 BigInt 保持原值。普通与 getter 覆盖各复测两次 VM 初始化，两个方向的玩家与 SDK 混搭分别通过。128 次独立 Sprite 构造的进程内中位耗时，旧版为 22.56–22.70 ms，新版为 27.61–27.83 ms，每版两个进程。该项是构造微基准。[构造与兼容验收](acceptance/native-r3-20261203/sprite-shell-initialization.json)

`4a9cd63e7c` 将对象实例的 Component 状态描述符安装迁到 se，保留批量定义、标志定义和启用状态定义的顺序。专项通过真实的 `Node.addComponent` 验证描述符形状、覆盖后的实际接收者、原始异常、失败后列表为空、重试及启停。Sprite 的 getter 覆盖专项复测同进程 VM 重建。构造微基准与其他回归并行采集，每版两个进程。128 次 Sprite 构造的进程内中位耗时，旧版为 26.97–27.00 ms，新版为 27.66–28.59 ms。[Component 状态安装验收](acceptance/native-r3-20261203/component-state-installation.json)

`256c0b137d` 将写入 `_enabled` 时选择生成方法、读取实际的 `.call`、调用 `Boolean` 和转发结果的操作移到 [setLocalComponentEnabled](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L244)。访问器仍由 NativeNodeRuntime 创建，入口把写入值放入私有数组供 se 调用，并保留 Prefab 原有 setter 识别。专项对照了覆盖方法、`.call` 的顺序及接收者、Symbol 输入和接收者、宽 BigInt 结果和原始异常。4,000 次独立写入的进程内中位耗时，旧版为 8.90–9.18 ms，新版为 16.85–17.03 ms，每版两个进程。该微基准与其他回归并行采集。[本地启停 setter 验收](acceptance/native-r3-20261203/component-local-enabled.json)

`323b14e6cf` 在单个 VM 内复用已绑定原型的读取函数，每次写入继续读取当前的 `setEnabled`。同一批 4,000 次写入复测中，迁移版的中位耗时为 16.82–17.15 ms，复用读取函数后降至 14.25–14.73 ms，每版两个进程。覆盖方法、Prefab 实例化和 VM 重建分别复验。[读取函数复用验收](acceptance/native-r3-20261203/component-local-enabled.json)

`862be303ca` 将 Component 的 [node 读取](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L396)和[暂存写入](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L411)移到原有 se。所选方法为生成的 `getNode` 且 `.call` 保持原函数时，直接返回该方法提供的 Node 包装。脚本覆盖的值通过私有 VM 数组转发。专项覆盖挂载时的身份、重新赋值错误、未挂载时的 `null`、Symbol 与宽 BigInt 的暂存和原始异常。两个 VM 生命周期均验证了通过公开 `node` 读取后再卸载时，原 Node 可以被 GC 回收。4,000 次独立的已挂载 Node 读取，中位耗时由 6.10–6.31 ms 增至 10.36–10.40 ms，每版两个进程。[节点访问器验收](acceptance/native-r3-20261203/component-node-accessor.json)

`fd78442752` 将 Component 的 [`_enabled` 读取](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L430)与 [`enabled`、`enabledInHierarchy` 读取](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L435)移到原有 se。原生 `isEnabled` 走生成方法，覆盖方法的结果继续通过 VM 私有数组传递。对照用例验证了层级状态读取 `node` 的两次顺序、短路时的 `-0`、脚本覆盖的原值和异常。每项 2,000 次读取且每版两个进程的微基准中，`_enabled` 的中位耗时由 3.19–3.24 ms 增至 5.30–5.95 ms，`enabled` 由 4.78–4.89 ms 增至 9.89–10.00 ms，`enabledInHierarchy` 由 20.34–20.88 ms 增至 30.88–31.27 ms。[启用状态读取验收](acceptance/native-r3-20261203/component-enabled-read.json)

`3b231a4ed4` 通过 VM 私有弱表识别仍装在实例上的原 getter，复用它绑定的原型，省去 `enabled` 与 `enabledInHierarchy` 对 `_enabled` getter 的重复分派。实际替换实例 getter 后仍按脚本字段读取。同批 2,000 次读取的对照中，`enabled` 中位耗时由 10.27–10.75 ms 降至 7.79–8.18 ms，`enabledInHierarchy` 由 31.25–33.33 ms 降至 28.76–29.84 ms。128 次 Sprite 构造中位耗时从 27.72–29.26 ms 增至 28.72–30.25 ms。每项各测两个进程。[读取优化与构造开销](acceptance/native-r3-20261203/component-enabled-read.json)

`334890da95` 将 [`enabled` 写入的同值判断和布尔转换](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L501)，以及[激活调用和重入恢复](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L524)迁到原有 se。默认方法直接调用已登记的 se 回调，移除了 NativeNodeRuntime 对 `_componentActivation` 的重复注册。旧玩家对照覆盖代理的 `has` 与 `get` 顺序、内外层异常原值、成功或抛错后的调用者恢复，以及恢复抛错优先级。2,000 次未挂载组件的独立 `enabled` 切换，进程内中位耗时由 21.68–21.87 ms 增至 26.10–26.11 ms，每版两个进程。[启停写入与重入验收](acceptance/native-r3-20261203/component-activation-write.json)

`efcbe7dd91` 在 VM 生命周期内复用绑定到激活状态对象的 `caller` 读写函数。每次调用仍读取和写入当前属性，专项复验了重入和替换描述符后恢复抛错。另一轮 2,000 次切换的对照中，迁移版的中位耗时为 25.39–26.37 ms，复用后降至 22.85–23.00 ms，每版两个进程。[调用者读写复用验收](acceptance/native-r3-20261203/component-activation-write.json)

`63044ceff3` 通过 se [创建 `node`、`_enabled` 和 `enabled` 的实例 getter](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L411)，并在 VM 中直接返回脚本覆盖产生的原值。专项覆盖了借用 getter 时 Symbol 接收者的装箱、`null` 接收者、独立函数身份和不可构造性。三种 Windows Release 配置的生成绑定用例、查询和公开属性均通过对照。两种启用配置各复跑 72 项生命周期用例，每种均有 3 项 Asset 缺少测试入口，其余 69 项与上一验收逐项相同。Sprite 构造、Node 挂载和包装持有的专项通过首次运行及 VM 重建。2,000 次读取的进程内中位耗时，`_enabled` 由 5.05–5.12 ms 增至 7.11–7.81 ms，`enabled` 由 7.55–7.67 ms 增至 9.55–10.59 ms，`enabledInHierarchy` 由 29.82–30.98 ms 增至 39.70–42.77 ms，每版各测两个进程。复测直接投影所选方法的候选，两个进程的实例 getter 读取均更慢，已撤回。[访问器、公开面和计时验收](acceptance/native-r3-20261203/component-state-getters.json)

`63e313722d` 将原型上的 [`enabledInHierarchy` getter 安装与执行](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L540)迁到 se，移除了旧运行时分派。仍按启动时记录的原描述符决定是否替换 getter。专项覆盖了 Symbol 严格接收者、空值接收者错误、短路值、两次读取 `node` 的顺序和原始异常。三种 Windows Release 配置的生成绑定、查询和公开属性均通过对照。两种启用配置各复跑 72 项生命周期用例，每种 69 项行为与上一节点相同，另外 3 项 Asset 缺少测试入口。RichText 在两次 VM 运行中的 64 个操作和 8 个原生输入包的脚本执行跟踪相同。两条 `touch-end` 路径的诊断入口计数从 128、181 分别增至 132、185，回调顺序、参数和触摸结果一致。2,000 次 `enabledInHierarchy` 读取的进程内中位耗时由 42.62–42.69 ms 增至 43.67–44.07 ms，每版两个进程。[层级 getter 与 RichText 输入验收](acceptance/native-r3-20261203/component-hierarchy-getter.json)

`c608e350d1` 将 Sprite 的 `_atlas` 实例属性安装及读写迁到 se，`7f47ef4c31` 让旧 SDK 复用[同一份描述符](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L202)，并移除旧 atlas get/set 分派。两版 SDK 分别验证了赋值及清空、资源包装身份、借用 setter 时的脚本原值、构造限制、代理抛错及同进程 VM 重建，构造与公开 API 的脚本执行跟踪一致。首次迁移在三种 Windows Release 配置通过生成绑定、查询及公开属性对照，两种启用配置各复跑 72 项生命周期用例，其中每种 69 项与上一节点相同，3 项 Asset 缺少入口。删除旧分派后，三种配置复跑生成绑定，两种启用配置复跑内置 Sprite 生命周期。128 次 Sprite 构造的中位耗时由 27.82–28.52 ms 变为 28.24–28.25 ms，每版各两个进程。[Sprite atlas 验收](acceptance/native-r3-20261203/sprite-atlas-accessors.json)

`e3add80663` 将 Sprite 的 [`_spriteFrame` 访问器](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L389)迁到 se 并移除旧 get/set 分派。两版 SDK 都复用同一实现，各在首次运行及 VM 重建比较 276 个构造专项区间，覆盖后端和方法的读取顺序、缺参及多参赋值、Symbol 接收者和原始异常。公开 API 的 320 个区间也与上一玩家相同。三种 Windows Release 配置通过生成绑定、查询和公开属性对照。两个启用配置各复跑 72 项生命周期用例，每种 69 项与前一节点一致，3 项 Asset 缺少测试入口。Node 挂载和包装保活专项通过两次 VM 运行。2,000 次独立读取的进程内中位耗时由 5.27–5.52 ms 增至 11.96–12.13 ms，写入由 5.57–5.60 ms 增至 10.29–10.49 ms，每版各两个进程。[Sprite 帧访问器验收](acceptance/native-r3-20261203/sprite-frame-accessors.json)

`16879c7ec8` 将 Sprite 后端转接迁到 se，保留生成方法的调用、先读 `.apply` 再读 `this.receiver` 的顺序、构造行为及脚本值和异常原样返回。修正了上一节点的帧访问器读取 `_native` 时传给 getter 的接收者。当前及前一版 SDK 各在两个 VM 中复测 288 个构造专项区间，公开 API 的 320 个区间及渲染恢复的 186 个区间也通过对照。三种 Windows Release 配置通过生成绑定、查询和公开属性对照，两种启用配置各复跑 72 项生命周期用例，每种 69 项与上一节点一致，3 项 Asset 缺少测试入口。2,000 次独立帧读取的进程内中位耗时由 11.50–11.64 ms 增至 15.57–15.73 ms，写入由 9.87–9.91 ms 增至 13.95–14.17 ms，每版两个进程。[后端转接验收](acceptance/native-r3-20261203/sprite-backend-facade.json)

`5ac7bb7d0b` 将 Sprite `_ctor` 的描述符安装和对象构造分派迁到 se。当前和旧版 SDK 共用壳初始化，借用调用的原始值接收者由兼容分支处理。两版 SDK 各在首次运行及 VM 重建验证 298 个构造区间，覆盖 `new.target` 的原型读取、操作包 getter、异常原值和借用接收者。三种 Windows Release 配置的生成绑定、查询和公开面通过对照。两种启用配置各复跑 72 项生命周期用例，每种 69 项与上一节点一致，3 项 Asset 缺少测试入口。128 次 Sprite 构造的进程内中位耗时由 27.52–27.61 ms 变为 27.82–27.89 ms，每版两个进程。[构造壳分派验收](acceptance/native-r3-20261203/sprite-shell-dispatch.json)

`870d7aef48` 将 Sprite 对象构造中的 [RenderEntity 创建与默认字段初始化](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L633)迁到 se，沿用原有 `initSharedBuffer` 入口。两版 SDK 各在两次 VM 运行比较 300 个构造专项区间，实测覆盖后的 `Reflect.construct` 收到原始类型值、返回的实体身份及其共享缓冲区身份。公开 API 的 320 个区间与渲染恢复的 186 个区间均与上一节点一致。三种 Windows Release 配置通过生成绑定、查询和公开面检查。两种启用配置各复跑 72 项生命周期，每种 69 项与上一节点一致，3 项 Asset 缺少测试入口。128 次 Sprite 构造的进程内中位耗时由 27.43–28.14 ms 增至 29.63–29.71 ms，每版两个进程。[RenderEntity 创建验收](acceptance/native-r3-20261203/sprite-render-entity.json)

`627bb6f813` 将 Sprite [填充中心的绑定、解绑和坐标访问器](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L1311)迁到 se，并删除四条旧分派。两版 SDK 各复测两个 VM 的 314 个构造专项区间，覆盖先选方法再读坐标、重复读取 `_native`、缓存写入早于后端抛错、解绑快照和原始脚本值。公开 API 的 320 个区间与渲染恢复的 186 个区间也通过对照。三种 Windows Release 配置通过生成绑定、查询和公开属性检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。`4dd5c897ed` 恢复脚本覆盖 `Object.defineProperties` 时可观察到的描述符键序，两版 SDK、三种生成绑定配置和两种启用配置的 Sprite 生命周期专项均复验。2,000 次独立坐标读取的进程内中位耗时从 20.08–20.73 ms 变为 20.43–20.58 ms，写入从 38.35–38.94 ms 增至 40.78–41.03 ms。128 次 Sprite 构造的中位耗时从 29.11–29.49 ms 增至 31.68–33.07 ms，每版两个进程。[填充中心验收](acceptance/native-r3-20261203/sprite-fill-center.json)

`1971f1157c` 将 [`Node.addComponent` 的常规运行时入口](../native/cocos/bindings/manual/NativeComponentMount.cpp#L861)迁到 se，保持类型准入、依赖处理、构造校验、挂载、通知和激活的顺序。两版 SDK 各复测两个 VM 的 64 个区间，覆盖未配对代理项类名、保留的依赖回调及宽 BigInt、构造失败和通知重入。三种 Windows Release 配置通过生成绑定、查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中每种 69 项与上一节点一致，3 项 Asset 缺少测试入口。128 次脚本组件按构造器挂载的中位耗时从 71.94–72.57 ms 变为 72.46–72.60 ms，按类名从 72.29–72.63 ms 变为 72.48–73.95 ms，Sprite 从 121.40–121.61 ms 变为 123.28–124.36 ms，每版两个进程。[Node 挂载入口验收](acceptance/native-r3-20261203/node-add-component.json)

`59150c2f09` 将 [Node 恢复单个组件时的挂载选择](../native/cocos/bindings/manual/NativeComponentMount.cpp#L1038)迁到 se，覆盖 `_restoreNativeProperties.call` 的调用顺序、失败后未挂载以及重试。两版 SDK 各复测两个 VM 的 68 个区间，Prefab 挂载顺序另检查 16 个区间。三种 Windows Release 配置通过生成绑定、查询和公开面检查，两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。Prefab setter 身份专项通过，完整 Prefab 字段专项在迁移前后均失败于 `native lifecycle exception stops later fields`，涉及抛错后是否停止写入后续字段。[恢复挂载验收](acceptance/native-r3-20261203/component-mount-restore.json)

`053218ae6a` 将 [待恢复组件列表的暂存读取、去重检查、验证调用和成功清除](../native/cocos/bindings/manual/NativeComponentMount.cpp#L1067)迁到 se。Prefab 专项在两个 VM 共对照 28 个区间，覆盖先迭代 `Set` 再读取 `some`、脚本 getter 抛出的原值、失败后重试及重复列表清除。两版 SDK 的组件挂载专项各 68 个区间与上一节点一致。三种 Windows Release 配置通过生成绑定、查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。Prefab setter 身份专项一致，当时的完整 Prefab 字段夹具命中旧断言。`some` 逐项谓词、错误诊断及事务提交和回滚在该节点仍经 NativeNodeRuntime。[暂存验证验收](acceptance/native-r3-20261203/component-replacement-preparation.json)

`3166e39b32` 将当前 SDK 恢复组件时的 [`some` 逐项谓词](../native/cocos/bindings/manual/NativeComponentMount.cpp#L976)迁到 se，复用 Node 查询的实例匹配，按原顺序读取组件的 `node`。Prefab 专项在两个 VM 对照 34 个区间，覆盖自定义 `Symbol.hasInstance` 的参数和接收者、宽 BigInt、异常原值及两次 Node 读取。旧 SDK 的逐项谓词以及事务回滚中的逐项比较仍走 NativeNodeRuntime。两版 SDK 的挂载专项各通过 68 个区间，三种 Windows Release 配置通过生成绑定、查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。两处 se 实现的翻译单元通过禁用 C++ RTTI 和异常的单独编译。批量恢复 128 个独立 Node 上各一个 UIOpacity 的微基准，进程内中位耗时由 16.19–16.23 ms 增至 18.45–18.93 ms，每版两个进程。[逐项匹配及字段验收](acceptance/native-r3-20261203/component-replacement-validator.json)

`aeeb8d6dfd` 修正 Prefab 字段夹具对 Release `onDisable` 的报告预期。原 [Web 调度路径](../cocos/scene-graph/component-scheduler.ts#L460)直接调用 `internalOnDisable`，R1 已验证原异常向调用方传播。迁移前后实测都收到原 Symbol，`peer` 保持 `null`，启用状态为 `false`，回调顺序为 `ctor,load,enable,disable`，且未调用 `_throw`。修正夹具后，完整字段专项在新旧玩家的两个 VM 中各通过 38 个区间。[R1 激活结果合同](native-r1-script-contract.md)

`783d93fe30` 把当前 SDK 的 [单个 Node 组件替换事务](../native/cocos/bindings/manual/NativeComponentMount.cpp#L1243)接到 se 投影，复用 `NodeCloneTopology::replaceComponents` 决定公共前缀、后缀卸载、新组件挂载、Canvas 收尾和失败回滚。两个 VM 的 42 个 Prefab 跟踪区间与上一节点一致，包括挂载失败后反序卸载、用原 hook 信息恢复旧组件，以及迭代器关闭自身抛错时保留原始异常。完整 Prefab 字段专项的 38 个区间、两版 SDK 的挂载专项各 68 个区间也保持一致。三种 Windows Release 配置通过生成绑定、查询和公开面检查，两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。批量恢复 128 个独立 Node 上各一个 UIOpacity 的进程内中位耗时由 18.17–18.44 ms 增至 19.11–19.51 ms，每版两个进程。[替换事务验收](acceptance/native-r3-20261203/component-replacement-topology.json)

`638b19a618` 将当前 SDK 的 [跨 Node 恢复作用域](../native/cocos/bindings/manual/NativeComponentMount.cpp#L1366)迁到 se。作用域按登记顺序提交，并在失败后对照各 Node 的旧列表，仅在列表有差异时撤下当前组件、挂回旧组件。嵌套调用恢复外层作用域和原 `_isCloning` 值。两版 SDK 在两个 VM 的各 80 个 Node 恢复区间与上一节点一致，新增用例覆盖 `every` 所收比较器的形状、Symbol 索引、宽 BigInt 比较和宽 BigInt 返回值。Prefab 替换回滚、完整字段专项以及两版 SDK 的挂载专项分别对照 42、38 和各 68 个区间。三种 Windows Release 配置的生成绑定、Node 查询和公开面均与上一节点一致。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。128 个独立恢复作用域的进程内中位耗时由 21.54–22.14 ms 增至 24.46–24.74 ms，每版两个进程。[恢复作用域验收](acceptance/native-r3-20261203/component-restore-scope.json)

`3be1b614f7` 将当前 SDK 的 [组件列表暂存登记](../native/cocos/bindings/manual/NativeComponentMount.cpp#L1522)与 [快照读取和过滤](../native/cocos/bindings/manual/NativeComponentMount.cpp#L1543)迁到 se。组件暂存写入后读取当前恢复作用域，首次登记保留旧列表。快照优先返回当前作用域或克隆过程可见的暂存值，其他情况下按版本更新缓存，再按序列化或克隆规则过滤 Canvas 依赖的 RenderRoot2D。两版 SDK 各 86 个 Node 恢复区间与上一节点一致，新增用例覆盖版本 Symbol、宽 BigInt 暂存和过滤结果、缓存身份与读写顺序。Prefab 替换回滚与完整字段专项分别对照 42 和 38 个区间。三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。单个 Node 上 4,000 次缓存快照读取的进程内中位耗时由 38.65–39.76 ms 增至 78.44–79.20 ms，每版两个进程。后续节点复测了这条缓存路径。[组件快照验收](acceptance/native-r3-20261203/component-snapshot.json)

`72be6a5815` 对 [缓存快照路径](../native/cocos/bindings/manual/NativeComponentMount.cpp#L1543)复用原生 `_shellState` 与生成的 `_readComponents` 已有的 se 转换。每次仍读取实际方法，脚本覆盖继续通过值槽保留原值。提交探测仍读取第二次暂存状态，只有存在待替换列表时才进入替换事务。两版 SDK 各 92 个 Node 恢复区间逐项一致，覆盖 getter 返回原生方法时的读取顺序、第二次探测才返回暂存列表，以及第二次探测抛出原始异常。三种 Windows Release 配置均通过生成绑定、Node 查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。单个 Node 上 4,000 次缓存快照读取的进程内中位耗时由 77.10–77.36 ms 降至 43.73–44.62 ms，仍高于迁移前的 38.65–39.76 ms。每版测两个进程。[缓存快照优化验收](acceptance/native-r3-20261203/component-snapshot-cached-reads.json)

`b146640819` 将 Sprite 的八组公开属性访问器迁到 se，覆盖 `spriteAtlas`、`trim`、`grayscale`、`type`、`fillType`、`sizeMode` 和两个混合因子。安装时核对当前描述符，读访问器直接向 VM 返回原值，写访问器先更新字段再查找和调用当前后端。两版 SDK 的公开 API 各 326 个区间、构造各 314 个区间，以及渲染恢复的 186 个区间与上一节点一致。新增用例覆盖借用访问器时的 Symbol 接收者、宽 BigInt、后端首参数与只读错误。三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。4,000 次 `trim` 读取的进程内中位耗时由 2.02–2.07 ms 增至 10.11–10.29 ms，写入由 36.71–36.89 ms 变为 34.72–36.65 ms，每版两个进程。读取性能仍待优化。[访问器实现](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L1284) · [Sprite 公开属性验收](acceptance/native-r3-20261203/sprite-public-fields.json)

`bad5fdbb82` 将 Sprite 公开 `fillCenter` 的读取和写入迁到 se。读取仍调用当前 `_bindFillCenter`，写入保留无后端时的对象赋值及有后端时的第二次 `_native` 读取，并在验证后端方法可调用性之前读取坐标。普通字段读取复用初始化时捕获的 Array 内建构造器，减少调用参数的封装开销，重入读取仍返回各自的原始值。两版 SDK 各 332 个公开 API 区间和各 314 个构造区间，以及 186 个渲染恢复区间均与上一节点一致。三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。每组 4,000 次操作的进程内中位耗时中，`trim` 读取从 10.19–10.30 ms 降至 8.89–9.02 ms，`fillCenter` 读取从 38.01–38.84 ms 降至 34.48–35.12 ms，写入从 37.30–38.12 ms 增至 63.43–64.70 ms。每版测两个进程，`trim` 的读取开销及 `fillCenter` 的写入回归仍待处理。[实现](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L944) · [填充中心公开属性验收](acceptance/native-r3-20261203/sprite-public-fill-center.json)

`8030702130` 将 Sprite 公开 `spriteFrame` 的读写迁到 se，并减少 `fillCenter` 写入时的坐标封装。帧值相同时跳过写入，变更时先写字段再读取 Editor 元数据并发送事件。填充中心仍先选择后端方法，再按 `x`、`y` 顺序读取原始坐标，最后调用方法。两版 SDK 各 338 个公开 API 区间、各 314 个构造区间及 186 个渲染恢复区间与上一节点一致。Windows Release 夹具通过模拟 Editor 元数据验证事件和原始参数的顺序，并确认坐标读取不触发 Array species 查询。三种 Release 配置通过生成绑定、查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。每组 4,000 次 `fillCenter` 写入的进程内中位耗时从 63.96–65.29 ms 降至 43.95–45.61 ms，仍高于迁移前的 37.30–38.12 ms，每版两个进程。[帧访问器](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L1023) · [验收记录](acceptance/native-r3-20261203/sprite-public-frame.json)

`ec5ddb77bd` 将 Sprite 的 `fillStart` 和 `fillRange` 公开读写迁到 se。setter 先选择当前 `Math.min`，再次解析 `Math` 后选择并调用 `max`，再以原始中间值调用 `min`。写入字段后先读后端方法，再重读字段作为后端参数。两版 SDK 各 344 个公开 API 区间、各 314 个构造区间及 186 个渲染恢复区间与上一节点一致，包括缺失 `Math` 的 ReferenceError、由覆盖方法返回的 Symbol 和宽 BigInt，以及后端方法不可调用时的字段读取顺序。三种 Windows Release 配置通过生成绑定、查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。每组 4,000 次独立 `fillRange` 操作的进程内中位耗时中，读取从约 2.03 ms 增至 8.60–9.09 ms，写入从 49.99–50.59 ms 增至 81.35–82.49 ms，每版两个进程。两项性能回归仍待处理。[访问器实现](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L1056) · [验收记录](acceptance/native-r3-20261203/sprite-public-clamp.json)

`0dba867d8e` 将 Sprite 的 `changeSpriteFrameFromAtlas` 与 `changeMaterialForDefine` 迁到 se，移除两个旧业务分派。换帧保留两次图集读取、动态选择图集方法、原始调用参数和公开帧 setter。材质刷新保留空后端短路及实际后端接收者。两版 SDK 各 350 个 Sprite 公开 API 区间、各 314 个构造区间及 186 个渲染恢复区间与上一节点一致。新增验证覆盖图集二次读取、宽 BigInt 参数和结果、告警接收者与编号、Symbol 后端。三种 Windows Release 配置通过生成绑定、查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。在未激活 Sprite 上，每组 4,000 次图集换帧的进程内中位耗时由 111.04–113.38 ms 增至 123.58–126.59 ms，材质刷新由 31.79–32.69 ms 降至 29.79–29.87 ms，每版两个进程。[图集换帧与材质刷新验收](acceptance/native-r3-20261203/sprite-atlas-methods.json)

`28bbd50f76` 将 Sprite 的 `customMaterial` 和 `_syncMaterial` 迁到 se。设置材质后重新读取自定义材质，按既有顺序更新遮罩和材质视图。共享渲染器沿用同一份视图同步实现，保留旧实例解除所有者、新实例登记和后端包装身份。两版 SDK 各 354 个 Sprite 公开 API 区间、各 314 个构造区间及 186 个渲染恢复区间与上一节点一致。新增验证覆盖换槽、所有者变更、材质计数对象的数值转换和 BigInt 的 ToNumber 错误。 三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。每组 4,000 次未激活 Sprite 的材质操作中，读取的进程内中位耗时由 1.89–1.98 ms 增至 9.05–9.35 ms，写入并同步视图由 180.34–184.17 ms 增至 228.27–230.85 ms，每版两个进程。两项性能差异仍待优化。[材质视图同步](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L1192) · [Sprite 材质验收](acceptance/native-r3-20261203/sprite-material-views.json)

`a7fc28960c` 让 Sprite 的对象接收者和借用时的原始值接收者使用同一个 se 构造分派，并移除原手写原始值分支。借用路径经 VM 原样传递接收者和参数，读取初始化标记后再查询绑定信息，保留属性写入顺序及原始异常。两版 SDK 各 326 个构造区间、各 354 个公开 API 区间及 186 个渲染恢复区间与基线一致。新增用例覆盖宽 BigInt、负零、借用赋值的原始参数、已初始化短路、绑定查询返回对象后的回调异常以及字段写入异常。 三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。每组 128 次操作的进程内中位耗时中，独立 Sprite 构造由 31.61–32.42 ms 变为 32.67–32.98 ms，使用 Symbol 接收者借用构造方法由 3.14–3.18 ms 增至 4.21–4.25 ms，每版两个进程。[构造接收者验收](acceptance/native-r3-20261203/sprite-shell-receiver.json)

`eba51cfde4` 将对象实例的 `node`、`_enabled` 和 `enabled` setter 创建及分派迁到 se。Sprite 的构造尾部直接传递 se 对象包装，Prefab 通过私有映射识别仍安装在实例上的本地启用 setter。状态安装、标志位和激活深度的 5 个对照用例与上一玩家一致，覆盖借用时的 Symbol 装箱及 null 接收者、首参数语义、自定义调用与原始异常。Prefab 原生字段 28 个区间、两版 SDK 各 326 个构造区间和 354 个公开 API 区间、以及 186 个渲染恢复区间逐项一致。 三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。未激活 Sprite 每组 4,000 次写入的进程内中位耗时，`_enabled` 由 14.48–14.52 ms 增至 15.97–17.11 ms，`enabled` 由 46.75–47.23 ms 增至 48.77–49.33 ms，每版两个进程。[状态 setter 验收](acceptance/native-r3-20261203/component-state-setters.json)

`2cb3f426c8` 将共享渲染器颜色视图的通道同步、RGBA 发布和整色赋值迁到 se。同步保留每通道读取字节视图后执行 ToUint32 的顺序，写入保留选中后端方法后按 RGBA 顺序读取参数。整色赋值继续使用同一个 Color 视图。两版 SDK 各 362 个公开 API 区间和 326 个构造区间，以及 186 个渲染恢复区间与上一节点一致。新增对照覆盖负数取模、对象重复转换、BigInt 的 ToNumber 错误，以及通道写入后的实际发布参数。 三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。未激活 Sprite 每组 2,000 次颜色操作的进程内中位耗时，通道读从 35.25–35.92 ms 增至 51.01–52.30 ms，通道写从 54.78–55.60 ms 增至 90.54–93.10 ms，整色赋值从 41.32–42.18 ms 增至 89.22–92.60 ms，每版两个进程。颜色路径的性能回归仍待处理。[颜色通道验收](acceptance/native-r3-20261203/color-channels.json)

`149ca51645` 将整色写入和解绑回调迁到 se，移除两个旧分派。通道收集复用 VM 内的批量属性读取。打包值为 Number 且字节存储是普通自有数据属性时，先确认标准 typed array 再经 VM 逐字节写入。可观察的字节 getter 和对象数值转换仍按原顺序执行。两版 SDK 各 368 个公开 API 区间、各 326 个构造区间及 186 个渲染恢复区间与上一节点一致，新增对照覆盖每通道读取字节 getter、解绑后的字节视图身份以及再次解绑和构造调用。 三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。同一组未激活 Sprite 每 2,000 次操作的进程内中位耗时，通道读从 50.17–53.05 ms 降至 36.68–37.11 ms，通道写从 88.76–95.33 ms 降至 61.08–62.53 ms，整色赋值从 88.95–93.90 ms 降至 63.32–63.37 ms，每版两个进程。三项仍高于迁移前基线，整色赋值差距最大。[颜色写入与解绑验收](acceptance/native-r3-20261203/color-view-commands.json)

`ef176ede76` 将颜色视图创建、字节型数组 Proxy 陷阱和方法包装迁到 se，移除四个直接 V8 分派。Sprite 构造直接安装颜色视图。两版 SDK 各 376 个公开 API 区间、各 326 个构造区间及 186 个渲染恢复区间与上一节点一致。新增对照覆盖动态字节数组构造、覆盖 Reflect.get 返回原值、Symbol 方法键、宽 BigInt 参数和结果，以及 `fill` 在发布颜色后返回原代理。 三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。同一组未激活 Sprite 每 2,000 次操作的进程内中位耗时，通道读从 37.27–38.10 ms 增至 53.18–55.18 ms，通道写从 62.35–63.86 ms 增至 79.76–82.51 ms，整色赋值从 63.70–65.45 ms 变为 64.63–66.28 ms，每版两个进程。颜色 Proxy 通道读写的性能回归仍待优化。[颜色视图与 Proxy 验收](acceptance/native-r3-20261203/color-proxy.json)

`5863b6e455` 把共享渲染器的 `_color` 和 `color` 访问器迁到 se，移除四个旧分派。保留惰性创建后重新读取颜色视图、借用访问器时的原始接收者与赋值参数。标准 Reflect 对纯数值通道的读写减少参数包装，含 NUL 的属性键仍用 VM 的原值比较后分派。两版 SDK 各 386 个公开 API 区间、各 326 个构造区间及 186 个渲染恢复区间与上一节点一致。新增对照覆盖访问器描述符、Symbol 接收者、惰性创建和非索引属性。 三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。每组 2,000 次操作的进程内中位耗时，通道读从 52.63–52.99 ms 降至 47.29–48.27 ms，通道写从 79.86–79.87 ms 降至 71.54–71.78 ms，整色赋值从 64.00–65.33 ms 增至 74.62–75.91 ms，每版两个进程。整色赋值仍有性能回归。[颜色属性与通道验收](acceptance/native-r3-20261203/color-owner.json)

`c27b2f58d5` 将 Sprite 的 `_restoreNativeProperties`、`_updateColor`、`_syncFrame` 和继承优先级的读写迁到 se，移除旧恢复分支。共享材质恢复先对两个槽列表取快照，再发布自定义材质、共享材质和实例槽，并复用原有 se 视图同步。渲染恢复专项的 194 个区间与上一节点一致，覆盖原始坐标与帧值、材质槽重读、super 属性与后端调用顺序。两版 SDK 各 386 个公开 API 区间及 326 个构造区间逐项一致。 三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。未激活 Sprite 每组 500 次操作，渲染恢复的进程内中位耗时由 170.37–173.48 ms 变为 175.84–176.38 ms，优先级一次写入加一次读取由 6.18–6.38 ms 增至 9.15–9.23 ms，每版两个进程。[渲染恢复与优先级验收](acceptance/native-r3-20261203/sprite-restore.json)

`09d7213002` 将 Sprite 和 UIRenderer 的销毁、以及共享材质绑定、同步与释放的入口迁到 se。Sprite 父类或材质清理失败时仍解绑填充中心，解绑抛出的异常继续覆盖先前异常。材质释放保留实例所有者清理、原生槽调整和列表清空顺序。新增覆盖父类失败、材质释放失败、解绑失败以及父类 `.call` 覆盖。销毁和渲染恢复 202 个区间、材质 330 个区间、两版 SDK 各 386 个公开 API 区间及各 326 个构造区间均与上一节点一致。 三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两种启用配置各复跑 72 项生命周期，其中 69 项与上一节点一致，3 项 Asset 缺少测试入口。每组 128 次独立 Sprite 即时销毁的进程内中位耗时由 21.00–21.55 ms 增至 23.97–24.12 ms，每版两个进程。[销毁与材质清理验收](acceptance/native-r3-20261203/renderer-cleanup.json)

`6a1cea6817` 将当前 SDK 的 [Node 可写组件列表](../native/cocos/bindings/manual/NativeComponentMount.cpp#L1691)编辑编排迁到 se。视图优先返回已暂存的列表。`push` 和 `splice` 重新读取组件、应用编辑、同步提交 C++ 组件数组，再原地刷新当前视图。借用编辑方法仍使用原 Node 与视图，保留原始脚本参数和返回值。两版 SDK 各 96 个 Node 恢复区间与上一节点逐项一致，覆盖宽 BigInt 原值、非法索引失败和组件归属。Prefab 替换回滚及字段恢复分别对照 42 和 38 个区间。三种 Windows Release 配置的生成绑定、12 项 Node 查询和公开面与基线一致。两种启用配置各运行 72 项生命周期用例，69 项与上一节点一致，`TextureBase`、`SimpleTexture` 和 `MaterialInstance` 缺少测试入口。`NativeComponentMount.cpp` 通过 MSVC `/GR- /EHs-c-` 定向编译。[可写组件列表验收](acceptance/native-r3-20261203/writable-component-list.json)

`8a611eb893` 将当前 SDK 玩家路径的 [Node 挂载诊断](../native/cocos/bindings/manual/NativeComponentMount.cpp#L664)迁到 se。诊断保留脚本栈检查、警告、格式化和调用 `TypeError` 工厂的顺序。Release 保留版本和类名的原始字符串，调试分支保留格式化覆盖的接收者、原始参数与返回值。两版 SDK 各 80 个挂载区间与上一节点逐项一致，其中各 12 个针对诊断。执行跟踪只在按名称查找失败时命中既有 `_RF.peek`，其余新增诊断区间只运行测试脚本。三种 Windows Release 配置的生成绑定、Node 查询与公开面均和基线一致。两个启用配置各运行 72 项生命周期，其中 69 项结果一致，3 项 Asset 缺少测试入口。`NativeComponentMount.cpp` 通过 MSVC `/GR- /EHs-c-` 定向编译。[挂载诊断验收](acceptance/native-r3-20261203/node-add-diagnostics.json)

`d38c758192` 将 [Editor 挂载](../native/cocos/bindings/manual/NativeComponentMount.cpp#L804)接入玩家共用的 se 路径。先按原顺序检查 Node 销毁状态及组件的同类限制，再构造并挂载组件。Editor 注册在 `component-added`、激活和 `resetInEditor` 之前。注册失败时保留已挂载组件并停止后续通知。通过在 Windows Release 玩家中注入 Editor 元数据对照旧入口，两版 SDK 各 88 个挂载执行区间一致，其中各 8 个 Editor 区间覆盖销毁标志的对象转换、BigInt 拒绝、挂载顺序及注册异常。这些 Editor 区间均未执行引擎脚本。三种配置通过生成绑定、Node 查询和公开面检查。两种启用配置各运行 72 项生命周期，69 项结果一致，3 项 Asset 缺少测试入口。组件所有权专项在首次运行和 VM 重建时各通过 11 项，`NativeComponentMount.cpp` 通过 `/GR- /EHs-c-` 定向编译。[Editor 挂载验收](acceptance/native-r3-20261203/node-editor-mount.json)

`0013b4885e` 将内部可写组件视图的 [`push` 和 `splice` 回调](../native/cocos/bindings/manual/NativeComponentMount.cpp#L1573)改为用 se 创建和分派。回调保留捕获的 Node 和视图、参数原值、原始返回值、抛出值、属性描述符及不可构造行为。两版 SDK 各 98 个执行区间与上一节点一致。Prefab 替换回滚和字段恢复分别对照 42 和 38 个区间。三种 Windows Release 配置的生成绑定、Node 查询和公开面与上一节点一致。两种启用配置各运行 72 项生命周期，其中 69 项结果一致，3 项 Asset 缺少测试入口。`NativeComponentMount.cpp` 通过 `/GR- /EHs-c-` 定向编译。内部函数的 `name` 仍为 `value`，`Function.prototype.toString` 随代理改用通用原生函数文本。异常场景新增 `Failed to invoke dispatchWritableComponentEdit` 绑定诊断，脚本捕获的异常值与基线一致。[可写视图编辑回调验收](acceptance/native-r3-20261203/writable-component-callbacks.json)

`09ac8a8411` 将当前 SDK 的 [`getWritableComponents` 入口](../native/cocos/bindings/manual/NativeComponentMount.cpp#L1677)改为由 se 安装并分派普通调用和对象借用调用。保留原属性描述符、函数自有键和可构造性。两版 SDK 各 106 个恢复执行区间与上一节点一致，新增对照覆盖借用对象的宽 BigInt 暂存值、原始异常、借用到原始值以及自定义 `newTarget`。Prefab 替换回滚及字段恢复分别对照 42 和 38 个区间。三种 Windows Release 配置的生成绑定、Node 查询和公开面与上一节点一致。两种启用配置各运行 72 项生命周期，其中 69 项结果一致，3 项 Asset 缺少测试入口。`NativeComponentMount.cpp` 通过 `/GR- /EHs-c-` 定向编译。视图读取抛出时，新入口会记录一条绑定失败日志，脚本收到原始异常。[可写视图主入口验收](acceptance/native-r3-20261203/writable-component-view-entry.json)

`efc07c630e` 将可写组件视图的 [构造调用](../native/cocos/bindings/manual/NativeComponentMount.cpp#L1608)、原始值接收者和原型上的构造函数接入 se。保留 `newTarget.prototype` 的读取次数、构造返回对象优先于新实例的规则、原始参数与返回值。当前 SDK 的视图和编辑调用退出旧 `COMPONENT_WRITABLE` 与 `COMPONENT_WRITABLE_EDIT` 分派。两版 SDK 各 112 个执行区间与上一节点一致。Prefab 替换回滚、字段恢复及 Node 挂载分别对照 42、38 和 88 个区间。三种 Windows Release 配置的生成绑定、Node 查询和公开面与基线一致。两种启用配置各运行 72 项生命周期，其中 69 项结果一致，3 项 Asset 缺少测试入口。`NativeComponentMount.cpp` 通过 `/GR- /EHs-c-` 定向编译。测试样本写入文件，避免玩家日志截断。空接收者抛出的 `TypeError` 与基线一致，se 新增一条失败日志。[可写视图构造验收](acceptance/native-r3-20261203/writable-component-view-construction.json)

`9dc1c0a714` 将当前 SDK 的 [`_withComponentRestore` 安装与分派](../native/cocos/bindings/manual/NativeComponentMount.cpp#L1684)接入 se。普通调用、借用和构造保留原描述符、函数自有键、原始回调返回值和自定义 `newTarget` 行为。缺少回调或收到不可调用的原始值时，仍建立作用域并回滚，再抛出与原入口一致的 `TypeError`。两版 SDK 各 122 个执行区间与上一节点一致，覆盖嵌套提交、失败回滚、原始异常及构造返回规则。Prefab 替换回滚、字段恢复及 Node 挂载分别对照 42、38 和 88 个区间。三种 Windows Release 配置的生成绑定、Node 查询和公开面与基线一致。两种启用配置各运行 72 项生命周期，其中 69 项结果一致，3 项 Asset 缺少测试入口。`NativeComponentMount.cpp` 通过 `/GR- /EHs-c-` 定向编译。失败用例会新增绑定日志，脚本捕获的异常值一致。[恢复作用域入口验收](acceptance/native-r3-20261203/component-restore-scope-entry.json)

`b361595587` 将恢复作用域、单 Node 组件替换和可写视图刷新的 [迭代与关闭](../native/cocos/bindings/manual/NativeComponentMount.cpp#L556)移到 se。Map 条目按原顺序读取两项，并在第二项后调用迭代器的 `return`。两版 SDK 各 126 个执行区间与上一节点一致。新增对照确认提交失败会关闭键迭代器，关闭抛出的值不会覆盖原异常，`next` 抛出时直接进入回滚。Prefab 替换回滚、字段恢复及 Node 挂载分别对照 42、38 和 88 个区间。三种 Windows Release 配置通过生成绑定、Node 查询及公开面检查。两种启用配置各运行 72 项生命周期，其中 69 项结果与基线一致，3 项 Asset 缺少测试入口。 [恢复迭代验收](acceptance/native-r3-20261203/component-restore-iteration.json)

**定向编译勘误。** 前述 15 份 `NativeComponentMount.cpp` 定向编译记录复用了漏传 `CC_NATIVE_DIRECTOR` 的响应文件。原日志只能证明关掉该宏的编译。已按每份记录的产品提交提取源文件和对应头文件，使用 `/DCC_NATIVE_DIRECTOR=1 /GR- /EHs-c-` 重编。15 个历史目标文件均包含 `installNodeComponentAddition`，当前目标文件包含 `iterateRestoredValues`。新记录保留原日志引用，并附重编命令与目标文件证据。 [启用 Director 的补测](acceptance/native-r3-20261203/component-restore-iteration.json)

`77ec82995f` 将恢复作用域的 [`_isCloning` 写回](../native/cocos/bindings/manual/NativeComponentMount.cpp#L1353)移到 se，以原接收者写回暂存的原值。新增用例覆盖宽 BigInt、写回异常替换回调异常，以及只读属性的失败。Sprite 和 UIRenderer [材质释放](../native/cocos/bindings/manual/NativeSpriteConstructor.cpp#L1399)复用同一套 se 遍历和关闭逻辑。`return` 抛出时保留访问项的原始异常，`next` 抛出时不调用 `return`。两版 SDK 各 130 个 Node 恢复区间和各 332 个材质区间与基线一致，渲染恢复和销毁的 202 个区间也一致。三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两种启用配置各运行 72 项生命周期，69 项结果一致，3 项 Asset 缺少测试入口。两个改动单元均以 `/DCC_NATIVE_DIRECTOR=1 /GR- /EHs-c-` 编译，并在目标文件中确认对应符号。 [写回与材质迭代验收](acceptance/native-r3-20261203/renderer-iteration-and-cloning-writeback.json)

`df48e304d9` 将组件替换路径的[非 Number 长度转换](../native/cocos/bindings/manual/NativeComponentMount.cpp#L1112)、[原始值挂载](../native/cocos/bindings/manual/NativeComponentMount.cpp#L1038)和临时 Node 引用清理接入 se。普通数组继续直接比较长度。脚本对象按原顺序读取 `Symbol.toPrimitive`、`valueOf` 和 `toString`，转换后由 C++ 比较 `uint32_t` 索引。两版 SDK 各 140 个恢复区间与基线一致，覆盖正负宽 BigInt、数值转换的接收者和提示、不可调用的转换方法，以及原始值挂载失败后的回滚。Prefab 替换回滚、字段恢复和 Node 挂载分别对照 42、38 和 88 个区间。三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两种启用配置各运行 72 项生命周期，其中 69 项结果一致，3 项 Asset 缺少测试入口。启用 Director 后，`NativeComponentMount.cpp` 通过 `/GR- /EHs-c-` 编译并确认对应目标文件符号。 [组件替换验收](acceptance/native-r3-20261203/component-replacement-bounds-and-mount.json)

`c73c5abd64` 将[组件恢复的两类诊断](../native/cocos/bindings/manual/NativeComponentMount.cpp#L1016)接入 se。重复组件校验先清除暂存列表，再读取 Node 名称。挂载被拒绝后，以相同顺序转换名称、拼接错误消息并调用当时的全局 `Error` 构造器。两版 SDK 各 146 个恢复区间与基线逐项一致，覆盖带 NUL 的名称、`Symbol.toPrimitive` 的 `default` 提示、构造器返回对象的身份和名称 getter 抛出的原始值。Prefab 替换回滚、字段恢复及 Node 挂载分别对照 42、38 和 88 个区间。三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两种启用配置各运行 72 项生命周期，其中 69 项结果一致，3 项 Asset 缺少测试入口。`NativeComponentMount.cpp` 以 `/DCC_NATIVE_DIRECTOR=1 /GR- /EHs-c-` 定向编译并确认目标文件符号。[恢复诊断验收](acceptance/native-r3-20261203/component-restore-diagnostics.json)

`1e1ef07dc0` 将 [`addComponent` 调试消息的尾部拼接](../native/cocos/bindings/manual/NativeComponentMount.cpp#L599)接入 se。占位符检查使用 `string` 提示，随后按 `default` 提示转换消息并拼接组件名。两版 SDK 各 94 个区间逐项一致，覆盖 `null`、宽 BigInt、含 NUL 的组件名和 Symbol 的 `TypeError`。当前 SDK 的 146 个组件恢复区间也一致。三种 Windows Release 配置通过生成绑定、Node 查询及公开面检查，两种启用配置各运行 72 项生命周期，其中 69 项结果一致，3 项 Asset 缺少测试入口。启用 Director 的定向编译通过 `/GR- /EHs-c-`。严格执行门禁在新旧构建均复现，`active-and-reentrant` 在每次 VM 运行中都命中 [帧钩子](../cocos/scene-graph/component.jsb.ts#L54)和[激活](../cocos/scene-graph/component.jsb.ts#L171)两处引擎 JS 分派。`wrong-return` 命中 [构造结果拒绝诊断](../cocos/scene-graph/node.jsb.ts#L173)。这三处待迁移后复验。[诊断与执行跟踪](acceptance/native-r3-20261203/node-add-debug-diagnostics.json)

`241e249bbd` 将[构造结果类型不匹配](../native/cocos/bindings/manual/NativeComponentMount.cpp#L867)接入 se。保持原有匹配查询，失败时用当前的 `TypeError` 构造器构造异常。两版 SDK 各 98 个挂载区间行为一致。普通拒绝、构造器覆盖及构造器 getter 抛错各在两个 VM 中退出 `rejectComponentInstance` 的引擎 JS 路径，组件数组保持原样。当前 SDK 的 146 个恢复区间与上次一致。三种 Windows Release 配置通过生成绑定、Node 查询及公开面检查，两种启用配置各运行 72 项生命周期，69 项一致，3 项 Asset 缺少入口。严格执行门禁仍在 `active-and-reentrant` 命中帧钩子查询及 `onLoad`、`onEnable` 的激活分派；执行区间没有进入错误处理分支。[构造结果验收](acceptance/native-r3-20261203/node-constructor-rejection.json)

`8fa8fe3ae3` 将 [ScriptComponent 的普通帧钩子查询](../native/cocos/bindings/manual/NativeComponentMount.cpp#L304)移到 C++，通过 se 读取活动包装的属性描述符。引擎默认 getter 按原名称映射到脚本的 `start`、`update` 和 `lateUpdate`。遇到自定义 getter 或 Proxy 时保留原入口，先前的描述符查询不会执行用户 getter 或 Proxy trap。两版 SDK 各 102 个挂载区间的行为一致，执行跟踪只在重入挂载中少了一处帧钩子查询分派。自定义 getter 仍各执行一次，抛出的原值仍只上报一次。三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两种启用配置各运行 72 个生命周期用例，69 项一致，3 项 Asset 缺少入口。`active-and-reentrant` 的严格门禁仍命中 `onLoad` 和 `onEnable` 共用的激活分派。每批 128 次活动节点挂载的局部计时，每版各两个进程，进程内中位数由 79.79–80.32 ms 增至 82.64–82.75 ms。该计时只覆盖挂载。[帧钩子查询验收](acceptance/native-r3-20261203/script-frame-hook-query.json)

`d74ba5cc36`、`6193c7805b` 将当前 SDK 的[作用域内直接激活钩子](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L667)接入 se。从已挂载包装实时读取 `__preload`、`onLoad`、`onEnable` 和 `onDisable`，按原接收者调用。`Node.addComponent` 的严格执行检查在两版 SDK、各两次 VM 生命周期通过，重入挂载和四个钩子失败用例均退出引擎 JS 激活分派。各 110 个区间的行为与基线一致。错误槽写入保持严格赋值语义，setter 的替代异常及仅 getter 的 TypeError 文本均与基线一致。三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查，两种启用配置各 72 项生命周期中 69 项一致，3 项 Asset 缺少入口。直接、批量及嵌套失败的激活深度用例也通过。[原始异常适配](../native/cocos/bindings/manual/NativeNodeRuntime.cpp#L1163)仍在 V8 层捕获并按既有作用域交付原值。批量 preload/load 上报、销毁钩子、实际帧回调和兼容入口仍使用旧分派。[激活分派验收](acceptance/native-r3-20261203/script-component-activation-dispatch.json)

`628fc5f5fb` 将[直接、批量和销毁钩子的分派](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L653)统一接入 se。通过 SDK 交付的分派函数身份确认标准路径，替换或旧协议继续调用各自注册的分派函数。批量 preload/load 报告原异常后继续，报告器抛错则停止。销毁保留可选检查、方法重读、失败停止及重试顺序。两版 SDK 各 118 个区间行为一致，新增四个批量和销毁用例在两个 VM 中都退出旧激活分派。严格 `Node.addComponent` 检查继续通过。批量用例的跟踪仍有 [`Node.active` setter](../cocos/scene-graph/node.jsb.ts#L1488)。三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两种启用配置各运行 72 项生命周期，69 项与基线一致，3 项 Asset 缺少入口。激活深度的直接、批量和嵌套对照通过。[批量激活和销毁验收](acceptance/native-r3-20261203/script-component-batch-activation.json)

`5c45a6c5f2` 将 [`Node.active` 的标准写入入口](../native/cocos/bindings/manual/NativeComponentMount.cpp#L1025)接入 se。读取并调用实际选中的 `setActive`，保留 `!!value` 的布尔转换、借用接收者、参数数目及原始异常。getter 与共享缓冲区沿用原实现。两版 SDK 各 130 个挂载区间行为一致。两个 VM 中，直接 setter、批量激活及组件恢复相关区间退出原引擎 JS setter。三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两种启用配置各运行 72 项生命周期，69 项与基线一致，3 项 Asset 缺少入口。直接、批量和嵌套激活深度一致。128 个无组件节点各启停一次的局部计时，每版两个进程，进程内中位数由 0.091 ms 增至 1.114–1.127 ms。该计时仅覆盖属性写入和原生节点启停，需要继续降低公共 setter 的回桥开销。[Node.active 验收](acceptance/native-r3-20261203/node-active-setter.json)

`2aba532af0` 优化 [`Node.active` 的原生路径](../native/cocos/bindings/manual/NativeComponentMount.cpp#L1015)。动态读取 `setActive` 后，仅在命中原生成方法且接收者是已绑定的 Native Node 时调用 `Node::setActive`。脚本覆盖仍用原接收者通过 se 调用。两版 SDK 各 134 个挂载区间的行为和执行跟踪一致，新增用例验证真实 Node 的方法覆盖及恢复。146 个组件恢复区间、三种 Windows Release 的生成绑定、Node 查询及公开面也一致。两种启用配置各 72 项生命周期中，69 项与基线一致，3 项 Asset 缺少入口。128 个无组件场景节点各启停一次的复测，每版两个进程，进程内中位数由 1.090–1.114 ms 降至 0.494–0.504 ms，仍高于最初 JS setter 的 0.091 ms。[原生直调与计时验收](acceptance/native-r3-20261203/node-active-setter-direct-call.json)

`71f8baf04d` 将当前 SDK 的 [`start`、`update`、`lateUpdate` 实际调用](../native/cocos/bindings/manual/jsb_scene_manual.cpp#L1604)接入 se。[批量游标](../native/cocos/bindings/manual/jsb_scene_manual.cpp#L1622)在 C++ 中跟踪已进入的回调，沿用组件删除、启停和重入时的调度顺序。JSB 在安装阶段交付分派函数身份，旧 SDK 与自定义分派沿用兼容入口。Windows Release 的首次 VM 和重建后各验证三条帧路径，当前 SDK 均未执行引擎 JS 分派。三种 Windows Release 配置通过生成绑定、Node 查询和公开面检查。两个启用配置各 72 个生命周期用例中，69 项与基线一致，3 项 Asset 缺少入口。旧组合夹具的帧检查通过，随后的 Prefab 清单排序断言在新旧玩家均失败。回调接收者、参数、同组顺序、报告原值后继续及批量取消通过。相同 SDK 上 134 个挂载区间及 146 个恢复区间行为和覆盖均一致。P7 同场景的带计数诊断保持回调数一致，纯脚本稳态中位帧时由 1.096 ms 增至 2.576 ms，每帧 V8 入口由约 6 次增至约 1028 次。混合场景稳态中位帧时由 0.650 ms 增至 1.758 ms。每个版本一个进程，计时仅用于诊断，发布版性能待独立复测。[原始帧异常上报](../native/cocos/bindings/manual/NativeNodeRuntime.cpp#L1171)仍经过 V8 适配。[帧回调验收](acceptance/native-r3-20261203/script-component-live-frame-dispatch.json)

上述历史节点的纯内置剩余项已在后续批次复核。Sprite 销毁、Node 可写视图、恢复事务及 `addComponent` 兼容分派的现状见 R3 纯内置退出验收。公共 Color 值类型沿用既有实现。该节点的脚本组件兼容构造和帧 hook 保留为历史记录。现行查询按内置类型和生成入口继续验收。

`a80baa1bb1` 在 [C++ 中缓存当前批次的脚本接收者](../native/cocos/bindings/manual/jsb_scene_manual.cpp#L1625)。回调重入清理缓存时，正在执行的批次仍持有其接收者，旧分派保留 JS 数组。两版 SDK 的首次 VM 与重建后帧检查均与上一节点一致，当前 SDK 的六个帧回调区间未执行引擎 JS。三种 Windows Release 配置的生成绑定、查询和公开面通过对照，启用配置各 69 项生命周期与上一节点一致，各有 3 项 Asset 缺少测试入口。134 个挂载区间、146 个恢复区间和 3 项激活深度检查与上一节点一致。

使用关闭调用计数的同一个 Windows Release 二进制，按旧分派、原生分派、原生分派、旧分派顺序启动四个独立进程。旧分派复测只在 SDK 初始化时移除两个分派身份，调度器、SDK 模块、渲染场景和回调计数相同。256 个节点同一组 P7 场景中，稳态帧时的进程内中位数分别为纯内置 0.065–0.069 ms 与 0.062–0.066 ms，纯脚本 1.081–1.131 ms 与 2.471–2.977 ms，混合 0.187–0.660 ms 与 1.619–1.636 ms。这组对照衡量两条完整分派路径的差异，尚未单独测量接收者缓存的收益。纯脚本及混合场景的分派开销仍待收敛。[接收者缓存与发布版性能验收](acceptance/native-r3-20261203/script-frame-native-receiver-cache.json)

组合夹具按 Web 实测修正继承查询的断言时机。已注册基类在派生类注册前保持封闭，只返回精确类型。派生类注册后，首项和多项查询涵盖派生实例，并保持组件顺序。HTML5 Chromium 和三种 Windows Release 配置的查询结果一致。修正后的组合夹具在两个玩家上通过了原生数组顺序、继承查询与其他组件 API 断言，随后仍在 `reference-ready-at-onLoad` 失败。诊断确认源 Sprite 的 `fillRange` 为 0.375，克隆后变为 0，两个组件引用均指向正确的克隆 Sprite。这一字段差异保留为未通过项。[注册前后查询和 Prefab 诊断](acceptance/native-r3-20261203/component-query-registration-order.json)

Sprite 克隆完成原生状态复制后，通过原有 se 更新已经创建的 JSB 字段。此前 C++ 克隆的 `fillRange` 已是 0.375，JSB 字段仍保留构造时的 0。填充起点和范围在源 JS 数值与 Native 存储一致时保留原有 Number 精度。两个 SDK 的 Director 开启配置均通过七个 Sprite 字段、资源身份和 `reference-ready-at-onLoad`，仅组件配置通过整个夹具。独立帧分派检查通过。旧组合夹具在 Director 开启时仍依赖 TS 调度器的阶段标记，整项退出码保持失败，待接入对应的 Native 阶段观测。同步实现通过禁用 C++ RTTI 和异常的单独编译，内部访问器未新增脚本导出。[Sprite 克隆字段与帧检查](acceptance/native-r3-20261203/sprite-clone-shell-fields.json)

Windows Release 验收版的组合夹具已接入 Director 的真实 C++ 阶段日志。两版 SDK 在 Director 开启配置下各通过 47 条记录，包含 29 条生命周期回调，且逐条与历史磁盘 Prefab 基线一致。仅组件开启和回退配置的组合检查也通过。手工改动阶段标记的负向对照被校验器拒绝，关闭调用计数的发布二进制未包含新日志标记。[组合生命周期和阶段观测验收](acceptance/native-r3-20261203/native-component-phase-observation.json)

当前 SDK 的 [帧钩子查询](../native/cocos/bindings/manual/NativeComponentMount.cpp#L330)直接通过 se 顺序读取 `internalStart`、`internalUpdate` 和 `internalLateUpdate`。读取失败时丢弃整组结果，并沿用[原始异常上报边界](../native/cocos/bindings/manual/NativeNodeRuntime.cpp#L1171)。两版 SDK 的两个 VM 均通过 getter 接收者、异常 Symbol 身份、停止读取和重新启用检查。当前 SDK 的四个查询区间与六个帧回调区间未执行引擎 JS，旧 SDK 每个区间均经过一次兼容分派。两版 SDK 也通过磁盘 Prefab 组合验证，47 条记录与上一个节点一致。标准内部钩子 getter 的 `SYSTEM_GET` 和原始异常边界仍直接使用 V8，继续列入待迁移路径。

关闭调用计数后，使用同一 SDK 和 P7 场景，以变更前、变更后、变更后、变更前的顺序运行四个 Windows Release 进程。回调计数完全一致。启停帧单独计算的中位数，纯脚本场景从 8.60–9.81 ms 降至 6.86–6.96 ms，混合场景从 8.17–8.41 ms 降至 1.33–4.71 ms。另测每批 128 次脚本组件挂载，进程中位数从 75.31–75.49 ms 降至 71.98–74.03 ms。稳态帧未显示改善，回调分派的开销仍待收敛。[钩子查询、精确执行和性能验收](acceptance/native-r3-20261203/live-script-frame-hook-query.json)

八个标准 `internal*` 生命周期 getter 改由原有 se 安装，移除对应的 `SYSTEM_GET` 分派。以接收者为弱键保存属性读取的参数，属性访问及返回仍在 VM 中完成。两版 SDK 的两个 VM 验证了访问器形状、Proxy 接收者、`Symbol` 与宽 `BigInt`、严格原始值接收者和异常原值。两版 SDK 的磁盘 Prefab 组合验证通过，47 条记录与上一节点一致。对照的当前 SDK 查询与帧回调共十个区间均未执行引擎 JS。新绑定单元通过禁用 C++ RTTI 和异常的编译。

Windows Release 在关闭调用计数时对照直接分派、按次构造记录、弱键缓存及绑定参数版本。最终版与直接分派的四轮对照中，纯脚本稳态的帧时中位数由 2.92–2.97 ms 增至 4.00–4.60 ms，混合稳态由 1.61–1.63 ms 增至 2.01–2.40 ms。纯脚本启停帧中位数由 7.51–7.68 ms 降至 3.89–5.76 ms，回调计数一致。稳态分派的性能回归保留为待处理项。[标准生命周期 getter 行为与性能验收](acceptance/native-r3-20261203/standard-component-lifecycle-getters.json)

C++ 帧批次在创建接收者快照时，通过 se [预绑定属性读取的接收者和字段名](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L750)。每次分派仍实时读取属性。取消或重入时，当前批次继续持有快照，既有游标与回调顺序保持。两版 SDK 的 VM 重建专项验证同一批次中前一个组件替换后一个组件的 getter、接收者、异常原值以及快照建立时不读取用户覆盖的 `Reflect.get.length`。当前 SDK 的十个查询和分派区间均未执行引擎 JS。Windows Release 的磁盘 Prefab 组合检查逐条对照 47 条记录一致。

关闭调用计数后，用同一 SDK 和 P7 场景顺序执行两轮基线和两轮候选，六组回调计数一致。纯脚本稳态帧的中位数由约 3.89 ms 降至 1.23–3.16 ms，主线程每帧周期数由约 14.92–14.94 百万降至 7.61–12.34 百万。纯脚本启停帧的中位数由 7.31–7.68 ms 降至 3.27–6.19 ms。混合场景的稳态区间重叠，暂未确认改善。此项以迁移标准 getter 后的源码为基线，发布门禁仍待独立签收。[帧批次属性读取与复测](acceptance/native-r3-20261203/frame-batch-property-readers.json)

旧版 `_objFlags` 访问器也通过现有 se 创建和分派，删除 `COMPONENT_FLAGS_GET`、`COMPONENT_FLAGS_SET`。访问器实时选择当前 `jsb.Node._componentFlags`，保留调用接收者、原始参数和返回值，不可调用的诊断沿用原错误边界。当前 SDK 和上一版 SDK 的专项各覆盖两个 VM、82 个观测区间，结果及执行跟踪与改动前一致。当前 SDK 的默认标志位访问器另对照 70 个区间。三种 Windows Release 配置均通过磁盘 Prefab 组合检查。旧完整状态夹具的预销毁断言保留原有行为和记录，访问器验收独立执行。[标志位读写、原始值安装与组合验收](acceptance/native-r3-20261203/legacy-component-flag-projection.json)

借用组件安装入口时，[属性定义、标志位分支及禁用状态写回](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L904)改用原有 se。私有参数槽保留原始接收者，Sprite 壳可以直接转交既有参数槽。两版 SDK 各两个 VM 的 86 个状态观测区间与改动前逐项一致，覆盖宽 BigInt 接收者、属性定义顺序、严格 getter/setter、原始异常和空接收者。Sprite 构造专项两版 SDK 各 326 个区间的结果与执行观测一致。三种 Windows Release 配置的组合生命周期检查各对照 47 条记录通过。se 实现通过禁用 C++ RTTI 和异常的定向编译。NativeNodeRuntime 仍负责模块安装入口、原始参数封装和兼容访问器工厂。[借用组件安装验收](acceptance/native-r3-20261203/borrowed-component-state-install.json)

组件模块的 [installBoundState 与 clearRestoredNode](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L1028)改由现有 se 创建，移除 `COMPONENT_INSTALL` 与 `COMPONENT_CLEAR` 分派。辅助函数按原有顺序分派普通调用及构造调用，保留 `newTarget` 的原型读、原始参数和异常。两版 SDK 各两个 VM 共 96 个观测区间逐项一致，默认状态访问器另对照 80 个区间。两版 SDK 各 326 个 Sprite 初始化区间及三种 Windows Release 配置的组合生命周期检查也通过。私有辅助函数的 `Function.prototype.toString` 采用 Proxy 的匿名 native 显示，`name`、`length` 与原型描述符另有断言。当前模块在 NativeNodeRuntime 保留启动时的元数据和 se 对象交接。[组件状态辅助入口验收](acceptance/native-r3-20261203/component-state-helper-entrypoints.json)

兼容组件的 `node`、`_enabled` 和 `enabled` getter/setter 改用[原有 se 安装和调用](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L945)，移除 NativeNodeRuntime 的六个访问器分派。Prefab 通过私有弱表识别原生 `enabled` setter。当前及上一版 SDK 的借用访问器各对照 110 个区间，当前版的默认访问器和 Prefab setter 另对照 80 和 20 个区间，结果与基线一致且区间内均未执行引擎 JS。覆盖原始值接收者、动态 `.call`、异常和字段写回。三种 Windows Release 配置各对照 47 条组合生命周期记录。新增访问器代码通过禁用 C++ RTTI 和异常的定向编译。[兼容访问器验收](acceptance/native-r3-20261203/compat-component-accessors.json)

激活失败后，由 [se 调用者查找与写回](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L849) 保留两次读取 `caller` 的顺序。第二次读取决定写回的接收者，严格写回保留原始异常和 setter 抛出的替代异常。帧钩子与激活共用装入原始异常的参数槽。两版 SDK 各对照 118 个区间，覆盖宽 BigInt 接收者和异常、无调用者和写回失败，区间内均未执行引擎 JS。Node 挂载及重入的 134 个区间与基线一致。三种 Windows Release 配置各对照 47 条组合生命周期记录，se 改动通过禁用 C++ RTTI 和异常的定向编译。[激活异常交付验收](acceptance/native-r3-20261203/activation-caller-error-delivery.json)

Component 的五个 Node 转发方法、`_getRenderScene` 和 `__scriptAsset` 改用 [se 分派](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L715)。Node 转发只传第一个实参，保留动态方法查找、原始接收者和返回值。渲染场景读取仍按原顺序处理两次 `_sceneGetter` 读取或依次访问 `node.scene.renderScene`。两版 SDK 各对照 92 个区间，结果与各自的基线一致，区间内均未执行引擎 JS。用例覆盖公开函数描述符、原生组件查询与添加、Symbol 和宽 BigInt 的借用接收者及原始结果。三种 Windows Release 配置各对照 47 条组合生命周期记录，se 改动通过禁用 C++ RTTI 和异常的定向编译。[Component 转发验收](acceptance/native-r3-20261203/component-node-forwarding.json)

Component 原型的默认 `enabled` 和 `_isOnLoadCalled` 改由 se 处理。默认 setter 沿用严格相等短路、先写入再查找 Node、仅在层级激活时调用调度器的顺序。加载状态保留 ToInt32 转换和原异常。两版 SDK 的公开 API 各对照 102 个区间，激活异常路径另对照 118 个区间，结果与基线一致且区间内均未执行引擎 JS。三种 Windows Release 配置各对照 47 条组合生命周期记录。se 改动通过禁用 C++ RTTI 和异常的定向编译。[原型启停与加载状态验收](acceptance/native-r3-20261203/component-default-activation-accessors.json)

Component 原型的 `name` 与 `uuid` 改用 se。默认命名与公开类名查询共用类名查找，保留构造器重复读取、正则方法覆盖和异常原值。命名逻辑保留比较偏移量和计算偏移量时分别转换、查找 `slice` 的先后顺序，以及原始 UTF-16 内容。公开类名查询的原入口仍负责封装传入值并取回原值。两版 SDK 各对照 112 个 Component 公开 API 区间和 86 个公开类查询区间，结果与基线一致，区间内均未执行引擎 JS。三种 Windows Release 配置各对照 47 条组合生命周期记录，se 改动通过禁用 C++ RTTI 和异常的定向编译。[命名实现](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L570) [名称与 UUID 验收](acceptance/native-r3-20261203/component-name-and-uuid.json)

Node 的内部 `_requestDestruction` 由 scene SWIG 规则注册，删除同名手写绑定及 Director 绕过生成入口的登记。Component 壳通过生成绑定发起请求。两版 SDK 各对照 114 个 Component 公开 API 区间，覆盖零参数清队列、双参数立即和延迟请求、重复请求及原有函数描述符。三种 Windows Release 配置各对照 47 条组合生命周期记录。两种启用配置的生成函数仅通过 se 调用原有销毁逻辑，回退配置没有安装该入口。仅生成零参数和双参数两种形式。参数匹配后，清理失败沿已有挂起异常返回，生成器不再把用户钩子抛错判为参数个数错误。预销毁、禁用、销毁回调的失败及重试，加上已排队对象的立即销毁，共四项轨迹和状态与基线一致。[SWIG 规则](../native/tools/swig-config/scene.i#L765) [销毁请求验收](acceptance/native-r3-20261203/generated-node-destruction.json)

Component 的 `destroy`、`_destroyImmediate` 和缺少原生预销毁方法时的兼容空实现改用 se，删除对应手写 V8 分派。销毁壳动态调用生成的 Node 入口，保留非严格接收者装箱、构造接收者及两种销毁调用的返回规则。两版 SDK 各对照 122 个公开 API 区间，区间内均未执行引擎 JS。对象提交专项对照 626 个区间，原有引擎脚本调用记录与基线一致。三种 Windows Release 配置各对照 47 条组合生命周期记录，se 改动通过禁用 C++ RTTI 和异常的定向编译。[销毁壳实现](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L1177) [销毁壳验收](acceptance/native-r3-20261203/component-destruction-shell.json)

缺少清理元数据的旧 SDK 与当前 SDK 共用 [se 清理阶段实现](../native/cocos/bindings/manual/NativeComponentCleanup.cpp#L119)。旧路径在调用 `_shellState` 后读取当前恢复容器，保留移除通知时可见的 Node 和标志位转换顺序。旧路径的 NativeNodeRuntime 入口保留外层异常捕获与重抛。启动时移除清理操作元数据以强制走兼容路径，两版 SDK 各对照 132 个区间。销毁钩子抛错后重试、移除通知、字段清理和 BigInt 标志位转换失败后的重试全部与基线一致，区间内均未执行引擎 JS。三种 Windows Release 配置各对照 47 条组合生命周期记录，两处 se 改动通过禁用 C++ RTTI 和异常的定向编译。[旧 SDK 清理验收](acceptance/native-r3-20261203/legacy-component-cleanup.json)

Node 自身的 `_destroyNode` 改由 scene SWIG 注册。Node 的 `destroy` 和 `_destroyImmediate` 与 Component 共用 se 销毁壳，移除对应手写注册和 Director 的绕行。保留两种公开方法的严格接收者、构造器别名的非严格接收者，以及动态读取 `_destroyNode` 的顺序。两版 SDK 各对照 142 个区间，覆盖 Node 与 Scene 的立即或延迟销毁、复用接收者、原始异常和反射形态，结果一致且区间内均未执行引擎 JS。三种 Windows Release 配置各对照 47 条组合生命周期记录。回退配置的生成物不含该入口，se 改动通过禁用 C++ RTTI 和异常的定向编译。[Node 销毁绑定验收](acceptance/native-r3-20261203/node-destruction-binding-and-shell.json)

Node 的 `destroyAllChildren` 改用 se 遍历，删除 NativeNodeRuntime 的销毁子项分派。保留既有 Native 规则，先读取一次 `_children` 和 `length`，每轮重新对保存的长度执行 ToNumber，再读取该索引的当前子项。用户回调抛错时保留异常原值并停止后续访问。两版 SDK 各对照 152 个区间，覆盖真实 Node 的延迟销毁、遍历中的子项替换、BigInt 和 Symbol 长度错误。区间内均未执行引擎 JS。三种 Windows Release 配置各对照 47 条组合生命周期记录，se 改动通过禁用 C++ RTTI 和异常的定向编译。[子项遍历实现](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L1286) [子项销毁验收](acceptance/native-r3-20261203/node-child-destruction.json)

旧 SDK 缺少构造操作元数据时，ScriptComponent 的构造改用[共用 se 实现](../native/cocos/bindings/manual/NativeScriptComponentConstructor.cpp#L153)，移除手写 V8 构造分派。兼容入口在安装时准备已有 se 调用，构造时继续通过现有双参数 SWIG 工厂分配对象。类名转换、原始参数传递和动态 TypeError 构造在 se 中完成，替换后的异常对象经现有抛出边界交还脚本。两版 SDK 强制兼容各对照 38 个区间，当前 SDK 的 SWIG 构造另对照 34 个区间，结果一致。三组均仅在两次显式替换父构造器时执行原有引擎 JS。三种 Windows Release 配置各对照 47 条组合生命周期记录，两处 se 改动通过禁用 C++ RTTI 和异常的定向编译。[旧 SDK 脚本构造验收](acceptance/native-r3-20261203/legacy-script-component-constructor.json)

Object 和 Component 的默认字段销毁入口改用 se 查找和调用构造器上的 `__destruct__`，用 se 执行 JIT 配置生成的字段清理规则。保留实际 `hasOwnProperty.call` 覆盖、严格写入时的原始接收者、非严格字段赋值规则、UTF-16 键及编译和写入失败时的缓存状态。该节点验收覆盖缓存查找和 JIT 执行。两版 SDK 各对照 48 个字段区间，区间内均未执行引擎 JS。对象提交专项另对照 626 个区间，执行记录与基线一致。三种 Windows Release 配置各对照 47 条组合生命周期记录，se 改动通过禁用 C++ RTTI 和异常的定向编译。[字段销毁入口](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L1557) [字段清理缓存验收](acceptance/native-r3-20261203/field-destructor-cache-and-execution.json)

首次收集字段规则、生成 JIT 清理步骤及非 JIT 执行共用 [se 字段枚举](../native/cocos/bindings/manual/NativeComponentFlags.cpp#L1593)。枚举每次访问前重新读取描述符，保留非枚举自有属性对原型的遮蔽，忽略已删除的属性并保留原始 UTF-16 键。非 JIT 路径继续在缓存执行时读取继承规则并严格写入。两版 SDK 的 JIT 和强制非 JIT 分别各对照 52 和 50 个区间，均与基线一致且区间内未执行引擎 JS。对象提交专项对照 626 个区间，三种 Windows Release 配置各对照 47 条组合生命周期记录。se 改动通过禁用 C++ RTTI 和异常的定向编译。字段类型判定与类属性解析仍由原有规则编译路径处理。[字段枚举验收](acceptance/native-r3-20261203/field-rule-enumeration.json)

首次生成字段清理规则、查询类属性及发布构造器缓存改用原有 se。Prefab 的类属性查询复用此实现，调用点仍通过现有参数封装交换原值。两版 SDK 的 JIT 和强制非 JIT 分别各对照 62 和 60 个区间，区间内均未执行引擎 JS。新增用例覆盖两种属性键转换、继承查询覆盖、类属性查询抛错、自定义实例匹配及 `_id` 保留。在内部匹配器被覆盖为不可调用值时，两版均抛出 `TypeError` 且不发布缓存，错误消息的差异记入验收。对象提交专项对照 626 个区间。三种 Windows Release 配置各对照 47 条组合生命周期记录，se 改动通过禁用 C++ RTTI 和异常的定向编译。[字段规则生成验收](acceptance/native-r3-20261203/field-rule-metadata.json)

Node 壳的子节点视图、待提交视图、输入处理器、内部状态和释放标记由现有 se 操作的 WeakMap 保存。Pointer 路径读取同一个处理器。两版 SDK 的层级错误和清理重试各对照 58 个区间，原始异常和错误消息一致。当前 SDK 的 Node 视图、指针输入和组件恢复分别对照 90、96、146 个区间，执行记录与基线一致。组件所有权在首次运行和 VM 重建时各通过 11 项。三种 Windows Release 配置各对照 47 条组合生命周期记录，两个改动单元通过禁用 C++ RTTI 和异常的定向编译。这一节点保留了当时的字段清理描述符扫描、共享缓冲区访问器和异常捕获。[Node 壳状态验收](acceptance/native-r3-20261203/node-shell-private-state.json)

Node 默认字段清理通过 se 收集自有可枚举字段和类属性，按构造器缓存规则。运行时访问器按原描述符识别，保留 UTF-16 键、只读字段、`_id` 和 Proxy 属性描述符的原有读取顺序。两版 SDK 各对照 70 个区间，仅显式提供自定义 `__destruct__` 的用例在两个 VM 各执行一次引擎脚本，默认字段路径均未执行引擎 JS。对象提交和 Component 字段专项分别对照 626 和 62 个区间。三种 Windows Release 配置各对照 47 条组合生命周期记录，两个改动单元通过禁用 C++ RTTI 和异常的定向编译。Node 生命周期方法选择和原始异常报告仍由原后端边界处理。[Node 字段清理验收](acceptance/native-r3-20261203/node-shell-field-cleanup.json)

Node 销毁的 `destruct`、`_destruct` 和输入处理器销毁方法，以及同级顺序更新回调的选择改用现有 se。保留可选清理方法的空值判断、动态 `.call` 的接收者和原来的预取与调用顺序。两版 SDK 的销毁和层级错误各对照 84 个区间。默认分派未执行引擎 JS，显式覆盖的回调仍由原有脚本分派入口调用。Node 运行时及 Pointer 输入的 72 和 96 个区间与基线相同。三种 Windows Release 配置各对照 47 条组合生命周期记录，两处改动通过禁用 C++ RTTI 和异常的定向编译。Widget 历史脚本的清理断言及 `--ui-components` 的混合销毁队列断言在迁移前后均失败，两项原始日志保留待复核。[Node 清理分派验收](acceptance/native-r3-20261203/node-shell-cleanup-dispatch.json)

共享事件作用域使用现有 se 转发异常原值。写入当前调用者时保留 `error` 的自有数据属性描述符，向上报器转发时保持实参和接收者。两版 SDK 各对照 16 个事件桥区间，Node 壳错误、Pointer 输入及输入回调分别对照 84、96 和 74 个区间。常规输入仍满足零 VM 入口门禁，11 类输入异常各增加 10 次 VM 入口，执行到的脚本保持一致。三种 Windows Release 配置各对照 47 条组合生命周期记录。普通作用域的进入、恢复和自有属性检查迁移候选触发了输入调用计数门禁，最终仍使用既有 V8 路径。异常捕获与重抛仍由该后端承担。[事件异常交付验收](acceptance/native-r3-20261203/event-scope-error-forwarding.json)

C++ 创建的 Node 和 Scene 包装通过现有 se 安装惰性访问器和初始字段。父节点和场景引用通过 se 发布，保留先建立子节点视图再发布图引用的顺序。两版 SDK 各对照 74 个 Node 运行时区间，逐项核对 19 个属性描述符、图引用和共享缓冲区视图，区间内均未执行引擎 JS。Node transform、Pointer 输入、清理错误与包装所有权也与基线一致。三种 Windows Release 配置各通过 47 条组合生命周期对照，改动单元通过禁用 C++ RTTI 和异常的定向编译。脚本构造 Node 时选择旧 `NODE_CTOR` 的路径仍由 NativeNodeRuntime 处理。[原生 Node 壳初始化验收](acceptance/native-r3-20261203/node-native-shell-initialization.json)

脚本创建 Node 时，通过现有 se 初始化普通字段、读取克隆状态、选择 `getScene` 和发布子节点数组。标准 `getScene` 直接读取 C++ Node，脚本覆盖的结果通过 VM 保留原值。旧 `NODE_CTOR` 分派已移除，入口仍提供既有的 V8 函数形态并调用当前运行时视图初始化。两版 SDK 各对照 80 个区间，包括借用接收者、构造器 `newTarget`、克隆顺序、宽 BigInt 场景值和原始异常，区间内均未执行引擎 JS。场景 getter 抛错后，每个 VM 多一条 se 调用失败日志。Node 查询、组件恢复与清理错误结果和基线一致，三种 Windows Release 配置各通过 47 条生命周期对照。两个新增 se 实现的翻译单元通过禁用 C++ RTTI 和异常的定向编译。[脚本 Node 壳构造验收](acceptance/native-r3-20261203/node-script-shell-construction.json)

Node 壳的运行时视图初始化通过 se 写入事件处理器和 UI 默认字段，按原顺序选择视图挂钩和发布变换、共享缓冲区视图。构造时初始化和首次读取时初始化共用此路径。事件处理器与 UI 对象的分配、变换和缓冲区视图的构造仍由现有 V8 适配提供，底层共享缓冲区和布局保持原样。两版 SDK 各对照 84 个 Node 运行时区间，覆盖动态挂钩、宽 BigInt 原值、发布顺序及原始异常，区间内均未执行引擎 JS。每个 VM 的两个故意抛错用例各新增一条 se 调用失败日志。Node 查询、组件恢复和清理错误与基线一致，三种 Windows Release 配置各通过 47 条生命周期对照，se 实现通过禁用 C++ RTTI 和异常的定向编译。[Node 运行时视图初始化验收](acceptance/native-r3-20261203/node-runtime-view-initialization.json)

Node 壳的 UI 属性对象、Vec3/Quat 视图和输入处理器实例改用 se 分配。保留原型选择与回退、实际父构造器、`newTarget`、默认字段顺序及脚本原值。两版 SDK 各对照 88 个 Node 运行时区间，区间内均未执行引擎 JS。事件处理器和变换视图的字段 setter 抛错时，脚本收到原始异常，各多一条 se 调用失败日志。清理、Pointer 输入和 Node 查询分别对照 84、96 和 90 个区间，三种 Windows Release 配置各对照 47 条生命周期记录。se 实现通过禁用 C++ RTTI 和异常的定向编译。输入处理器的构造 Proxy、指针绑定、坐标和共享缓冲区视图安装仍通过原有后端适配。[Node 视图对象分配验收](acceptance/native-r3-20261203/node-runtime-view-allocation.json)

内部 `NodeEventProcessor` 构造器的目标函数、原型和构造 Proxy 由现有 se 创建，构造分派读取原始实参并保留 `newTarget`。默认 Node 壳启动时复用 se 保存的目标函数。两版 SDK 各对照 90 个 Node 运行时区间，验证自有键、构造器回指、原型链、拒绝普通调用及 `newTarget` getter 的原始异常，区间内均未执行引擎 JS。两版日志计数一致。Node 清理、Pointer 输入与查询各对照 84、96 和 90 个区间，三种 Windows Release 配置各通过 47 条生命周期对照。se 实现通过禁用 C++ RTTI 和异常的定向编译。现有指针状态绑定和 `maskList` 安装仍由后端适配执行。[输入处理器构造代理验收](acceptance/native-r3-20261203/node-processor-constructor-proxy.json)

输入处理器的 `maskList` getter 和 setter 通过 se 查询版本、更新缓存并转发原值，移除 `MASKS_GET` 和 `MASKS_SET` 分派。保留严格相等比较、版本查询抛错时的部分写入、缓存方法的实际接收者和原始值。两版 SDK 各对照 102 个 Node 运行时区间，区间内均未执行引擎 JS。测试中的版本查询异常原值一致，每次 VM 多一条调用失败日志。Node 清理、Pointer 输入及输入回调分别对照 84、96 和 74 个区间，常规输入的调用计数一致。三种 Windows Release 配置各对照 47 条生命周期记录，se 实现通过禁用 C++ RTTI 和异常的定向编译。描述符发布继续经过原有动态 `Object.defineProperty` 适配。[遮罩缓存访问器验收](acceptance/native-r3-20261203/node-processor-mask-accessors.json)

输入处理器通过现有 se 依次选择鼠标和触摸绑定，再发布 `maskList` 描述符。鼠标绑定返回后重新读取 Director，描述符发布调用当前 `Object.defineProperty`。构造代理与 Node 初始化共用此路径，原有 V8 完成回调已删除。两版 SDK 各对照 106 个 Node 运行时区间，区间内均未执行引擎 JS。鼠标绑定抛错后，后续触摸与描述符发布均停止，脚本收到原始异常并产生一条新增 se 失败日志。Node 清理、Pointer 输入和输入回调分别对照 84、96 和 74 个区间，三种 Windows Release 配置各对照 47 条生命周期记录。se 实现通过禁用 C++ RTTI 和异常的定向编译。鼠标和触摸绑定内部的后端实现继续沿用原代码。[输入处理器状态接线验收](acceptance/native-r3-20261203/node-processor-pointer-state.json)

脚本 Node 壳的 `_ctor` 改由现有 se 创建并分派，保留函数自有键及描述符、普通调用的接收者、返回值和 `Reflect.construct` 的实际 `newTarget`。Scene 的现有后端分派识别该私有代理，原生构造沿用直接调用，脚本覆盖 `apply` 时沿用原有回退。两版 SDK 各对照 108 个 Node 运行时区间，区间内均未执行引擎 JS。`newTarget.prototype` 抛错时仍收到原始异常，每个 VM 多一条 se 调用失败日志。Node 清理、组件恢复和查询分别逐项对照 84、146 和 90 个区间，其中查询只有显式覆盖 Scene 调用的用例命中引擎 JS。三种 Windows Release 配置各对照 47 条生命周期记录，se 实现通过禁用 C++ RTTI 和异常的定向编译。坐标和共享缓冲区视图构造仍使用既有 V8 适配。[脚本 Node 构造入口验收](acceptance/native-r3-20261203/node-script-shell-entry.json)

Node 的四个共享缓冲区视图由现有 se 依次查找构造器、构造并写入，底层内存、视图布局及偏移沿用原实现。脚本提供的缓冲区挂钩返回值直接从 VM 交给构造器，保留构造器替换、原始实参和异常后的部分写入。两版 SDK 各逐项对照 110 个 Node 运行时区间，区间内均未执行引擎 JS。测试替换构造器并抛错时，每个 VM 多一条 se 调用失败日志。Node 清理、组件恢复和查询分别对照 84、146 和 90 个区间。三种 Windows Release 配置各对照 47 条生命周期记录，se 实现通过禁用 C++ RTTI 和异常的定向编译。变换坐标视图继续使用当前 V8 适配。[共享缓冲区视图验收](acceptance/native-r3-20261203/node-shared-views-publication.json)

Node 局部变换视图在构造和惰性恢复时共用 se 流程。依次发布位置、旋转和缩放，读取两次 `_getLocalTransformBuffer` 并调用第二次取得的方法，保留动态选择 `Float64Array`、构造传参和发布 Euler 的顺序。两版 SDK 各对照 112 个运行时区间，区间内均未执行引擎 JS，se 失败日志数一致。Prefab 变换字段对照 30 个区间，直接写入的字段和保留脚本写入的用例一致。Node 清理、组件恢复和查询分别逐项对照 84、146 和 90 个区间。三种 Windows Release 配置各对照 47 条生命周期记录，se 实现通过禁用 C++ RTTI 和异常的定向编译。坐标访问器的安装和读写仍经过 `COORDINATE_*` 及 `VECTOR_*` 后端分派，Prefab 原生写入通过原有 setter 标记识别对应视图和内存。[Node 变换视图验收](acceptance/native-r3-20261203/node-transform-view-initialization.json)

Node 变换视图的无符号整数偏移和索引使用 se 坐标 getter 与 setter。读取、写入和缺省实参在 VM 内保持原值。Prefab 通过 setter 的弱键记录验证坐标、视图类型、偏移及原生内存身份。两版 SDK 各逐项对照 120 个运行时区间，区间内均未执行引擎 JS。向数值坐标写入 BigInt 时仍抛出 TypeError，每个 VM 新增一条 se 调用失败日志。Prefab 变换字段和直接写入逐项对照 30 个区间。Node 清理、组件恢复和查询分别对照 84、146 和 90 个区间。三种 Windows Release 配置各对照 47 条生命周期记录，se 实现通过禁用 C++ RTTI 和异常的定向编译。属性描述符安装、特殊偏移和索引的运算、向量赋值及只读失败的 TypeError 建立仍通过原有 V8 适配。[坐标访问器验收](acceptance/native-r3-20261203/node-coordinate-accessors.json)

Node 变换向量和 Widget 对齐向量共用 se getter、setter 和逐坐标复制。旧 `VECTOR_GET` 和 `VECTOR_SET` 分派已删除。访问器保留原包装、空值行为、属性键转换顺序及失败前的写入。现有 V8 迭代适配继续处理 IteratorClose 和原始异常，描述符发布仍走原有适配。两版 SDK 各对照 122 个 Node 运行时区间，区间内均未执行引擎 JS。主动触发的坐标读取异常每个 VM 多两条 se 调用失败日志，迭代器关闭抛错时保留原始异常。Prefab 变换字段、Node 清理、组件恢复和查询分别对照 30、84、146 和 90 个区间。三种 Windows Release 配置各对照 47 条生命周期记录，se 实现通过禁用 C++ RTTI 和异常的定向编译。Widget 运行器在新旧玩家均因既有错误日志返回 1，原始结果分别覆盖两个 VM，每个 VM 的 1,152 组数值和规范化后的错误日志逐项一致。[向量访问器验收](acceptance/native-r3-20261203/node-vector-accessors.json)

Node 坐标和整组变换向量的描述符由 se 发布，Widget 对齐向量复用同一实现。标准路径调用 `Reflect.defineProperty`，脚本覆盖 `Object.defineProperty` 或描述符原型提供附加字段时按原调用合同分派。测试验证了描述符形状、覆盖方法的接收者和发布顺序，以及不可配置字段拒绝写入后的部分发布。两版 SDK 各对照 126 个 Node 运行时区间，区间内均未执行引擎 JS，se 失败日志数一致。Prefab 变换字段、Node 清理、组件恢复和查询分别对照 30、84、146 和 90 个区间，三种 Windows Release 配置各对照 47 条生命周期记录。Widget 两次 VM 的各 1,152 组原始数值与基线一致，运行器在两版玩家仍因相同的既有日志返回 1。se 实现通过禁用 C++ RTTI 和异常的定向编译。现有 V8 边界继续传递原始接收者和属性键、处理迭代器异常和特殊索引。[变换访问器描述符验收](acceptance/native-r3-20261203/node-transform-accessor-descriptors.json)

Scene 的脚本壳构造、Node 构造器选择及字段发布改用原有 se，删除 `SCENE_CTOR` 分派和 TS 构造回退。标准 `apply` 路径直接以原始实参调用 Node 壳。脚本显式替换 `apply` 时，经 se 调用专用函数取得严格模式的 `arguments` 对象，再传给脚本覆写。两版 SDK 各对照 94 个 Node 查询和 Scene 区间。每版的六个覆盖区间由执行旧 TS 构造器变为仅执行上述实参封装，所有区间均未执行 SDK 的引擎 JS。覆盖抛错时继续传递同一异常，Scene 字段写入停止，每个 VM 新增一条 se 调用失败日志。Node 运行时两版 SDK 各对照 126 个区间，另对照 Prefab 变换、Node 清理和组件恢复。三种 Windows Release 配置各对照 47 条生命周期记录，se 实现通过禁用 C++ RTTI 和异常的定向编译。[Scene 脚本壳构造验收](acceptance/native-r3-20261203/scene-script-shell-entry.json)

Scene 的 `globals`、`_globals`、`renderScene` 和 `_renderScene` 访问器由原有 se 安装和分派，删除 `SCENE_GLOBAL_GET`、`SCENE_GLOBAL_SET` 和 `SCENE_RENDER_GET`。保留缓存写入后的再次读取、先写 `_globalRef` 再读取当前 setter、借用接收者和原始值。两版 SDK 各对照 100 个 Node 查询和 Scene 区间，区间内均未执行 SDK 的引擎 JS。故意触发的渲染方法异常和 globals setter 查询异常保留原值，每个 VM 各新增一条 se 调用失败日志。两版 SDK 各对照 126 个 Node 运行时区间，另对照 Prefab 变换、Node 清理和组件恢复。三种 Windows Release 配置各对照 47 条生命周期记录，se 实现通过禁用 C++ RTTI 和异常的定向编译。[Scene 包装访问器验收](acceptance/native-r3-20261203/scene-view-accessors.json)

仍需迁移的生命周期后端调用包含异常交付。帧钩子、激活和旧版 SDK 清理通过外层捕获保留原始异常，包含嵌套生成绑定返回 `undefined` 时的异常。现有 `se::Object::call` 返回调用结果和成功状态，`ScriptEngine` 的异常回调仅提供位置、消息和栈文本。评估替代实现时需覆盖原始抛出值、清理期间的替代异常及失败后的状态。[帧钩子与激活边界](../native/cocos/bindings/manual/NativeNodeRuntime.cpp#L1157) [旧版清理边界](../native/cocos/bindings/manual/NativeNodeRuntime.cpp#L13794) [现有异常回调](../native/cocos/bindings/jswrapper/v8/ScriptEngine.h#L277)

旧实现通过 GC 开始回调保留外部 Native 持有对象的包装和用户字段。当前设计允许包装独立回收。旧专项作为历史对照，Prefab 编译计划持有的脚本数据另行验收。[历史分配触发 GC 验收](acceptance/native-r3-20261203/component-ownership-allocation-gc.json) [Prefab 计划](../native/cocos/bindings/manual/NativePrefabPlan.cpp#L53)

历史节点中，Component 包装根由 VM 线程的原生引用变化通知更新。绑定记录 Component 与包装的映射，正常的引用增减和挂载关系变更通过现有 se 立即调整根。GC 期间的终结器引起变化时继续在下一次 GC 边界复核，Node 与 Prefab 的原有检查继续使用 GC 开始通知。两版 SDK 各两个 VM 验证脚本和原生 Component 在挂载及独立状态下，单个 C++ 回调内释放与重新取得引用即切换包装根。两版也通过分配触发 GC 的回归，原有 11 项主动 GC 用例逐项一致，三种 Windows Release 配置各对照 47 条生命周期记录。新增引用观察代码通过禁用 C++ RTTI 和异常的定向编译，所有权翻译单元仅保留与基线一致的既有 RTTI 警告。当前尚未测量通知的性能开销。[Component 引用变化验收](acceptance/native-r3-20261203/component-reference-ownership.json)

## 生成绑定与公开 API

Director 配置的 `Node.addComponent` 由 SWIG 生成回调入口，删除同签名的手写注册。启动时现有 se 适配取得生成的临时回调，再从 Node 类移除该属性，SDK 初始化前即可验证脚本公开面。现有代理继续把借用接收者和原始参数传给生成回调，挂载和 SDK 兼容路径沿用原实现。两版 SDK 各两个 VM 严格对照 134 个挂载区间，Node 构造器和原型各 60、236 个属性名与 `addComponent` 的描述符一致。独立重跑 SWIG 后源码和头文件与 CMake 生成物逐字节一致，生成入口未直接引用脚本后端。三种 Windows Release 配置各对照 47 条生命周期记录，组件恢复对照 146 个区间。关闭组件 API 的配置没有这个生成入口，完整挂载诊断夹具中的构造结果类型拒绝用例只适用于组件 API 启用时。[生成挂载入口验收](acceptance/native-r3-20261203/generated-node-component-addition.json)

Sprite 的构造代理和薄壳初始化由 SWIG 生成回调入口，替换两处手写注册。现有 `se` 适配在发布 Sprite 前移除两个临时属性，继续检查 `newTarget` 并调用生成的 C++ 构造器。两版 SDK 各两个 VM 与上一提交逐项对照 326 个回调区间，构造器 20 个和原型 59 个自有属性名一致。独立运行 SWIG 的源码与头文件和 CMake 生成物逐字节相同，生成入口只依赖 `se`。三种 Windows Release 配置均通过 47 条生命周期记录对照，其中仅组件 API 启用的配置由组件用例验证 Sprite 构造及继承拒绝。完整 Sprite 夹具依赖 Director 路径的 UITransform 构造行为。[生成 Sprite 构造入口验收](acceptance/native-r3-20261203/generated-sprite-construction.json)

`Node.active` 的 setter 由 SWIG 生成回调入口，启动时从 Node 类移除内部回调属性。现有 `se` 适配保留动态 `setActive` 查找、布尔转换和原始脚本接收者。标准接收者继续进入 C++ 激活，脚本覆盖仍按原方法调用。两版 SDK 各对照两个 VM 的 134 个区间，其中 16 个直接覆盖 setter 的公开行为。三套 Windows Release 配置各对照 47 条生命周期记录。独立重跑 SWIG 的输出与 CMake 生成物逐字节一致，改动的 C++ 单元通过禁用 RTTI 和异常的定向编译。底层 `setActive` 方法的运行时注册及旧 SDK 的查询兼容分派仍待迁移。[生成激活入口验收](acceptance/native-r3-20261203/generated-node-active-setter.json)

`Node.setActive` 移除旧运行时的方法身份拦截和手写回调，保留原有 SWIG 方法及 `Node.active` 对已绑定 Node 的 C++ 直调。两版 SDK 各对照 136 个区间，包含每个 VM 直接在 Node 和 Scene 上调用生成方法。三种 Windows Release 配置各对照 47 条生命周期记录，生成源码哈希与前一节点相同。额外的切换分派夹具在基线和候选的两版 SDK 都停在 `actual destroy getter` 断言，该销毁差异仍待核对。[setActive 生成方法验收](acceptance/native-r3-20261203/node-set-active-generated-only.json)

切换分派夹具的 `actual destroy getter` 断言已按 `d0a2554f5` 的 Web `NodeActivator.destroyComp` 修正。第一次读取检查钩子，第二次读取选择实际调用的函数。夹具为两次读取返回不同函数，并继续校验接收者和禁用、销毁顺序。两版 SDK 的普通及 getter 覆盖配置均通过首次和重建 VM，各对照 40 个区间。此节点只更新夹具和验收记录。[切换分派销毁验收](acceptance/native-r3-20261203/transition-destroy-getter.json)

Director 配置的 ScriptComponent 销毁按顺序读取实际 `internalOnDestroy`、判断真值、读取加载标志，再读取并调用实际钩子。已加载、未加载和未挂载包装都能进入钩子查询，挂载时的钩子掩码不再阻止此查询。现有异常适配继续传递用户抛出的原值。冻结 Web 与两版 Windows Release SDK 对照 16 项，两版均从 5 项一致增至 14 项一致。仍有两项完整生命周期差异。独立组件在 Web 的移除步骤抛出 TypeError，Native 完成了销毁。直接写 `_objFlags` 时 Native 保留 C++ 持有的加载标志，Web 接受写入。两版 SDK 的标准销毁分派均已对照，本次保留缺少分派元数据时的兼容规则。三套 Windows Release 配置各对照 47 条生命周期记录，切换分派另对照 40 个区间。[脚本组件销毁钩子验收](acceptance/native-r3-20261203/script-destroy-live-hook.json)

Director 配置下，未挂载的 ScriptComponent 沿用 C++ 销毁队列，并在请求入队之后及提交的移除阶段检查脚本可见的 `node`。空接收者抛出相应的 TypeError，节点 getter 抛出的原始值传给调用者。失败对象保留待销毁状态，补足脚本移除方法后再次提交会调用该方法并完成销毁。冻结 Web 和两版 SDK 对照 20 项，两版均从 14 项一致增至 19 项一致。唯一剩余的夹具差异是直接写 `_objFlags` 清除加载位，现有实现与生命周期设计 §6.1 的 setter 保护规则都保留该位，这条规则与 Web 实测冲突。三套 Windows Release 配置各对照 47 条生命周期记录，切换分派的 40 个区间亦一致。额外的组件状态和混合销毁夹具在基线及候选分别复现相同的 `cleanup order` 与 `mixed FIFO and Node visibility` 断言，继续作为未通过项。[独立脚本组件销毁验收](acceptance/native-r3-20261203/script-destroy-without-owner.json)

旧 SDK 的 `_findComponent` 与 `_findComponents` 兼容路径共用 C++ 遍历，原来的两份直接 V8 遍历已移除。通过 `se` 在 VM 内完成关系比较、`instanceof` 和原始值传递。回退配置保留已销毁标志过滤和数值长度转换，Director 兼容配置保留关系比较。Windows Release 三套配置及强制禁用生成查询的 Director 诊断，各与基线对照 9 项查询结果和 10 条访问轨迹。三套配置各通过 47 条生命周期对照，生成查询路由及回退配置的 RenderRoot2D 依赖挂载验证通过。旧回调注册、进出 VM 的原始值适配及子树兼容分派仍直接使用 V8，本节点未测兼容路径的性能。[旧组件查询遍历验收](acceptance/native-r3-20261203/legacy-component-search-se.json)

Director 的旧 `_findChildComponent` 和 `_findChildComponents` 复用 `se` 查询边界，子树遍历和分派从 V8 运行时移出。兼容路径继续动态查找静态方法，按原顺序读取 `children` 和长度，并把借用的 Symbol、宽 BigInt、输出数组及异常原样传递。普通和强制兼容配置分别对照 37 与 35 条访问记录，每组各六项结果一致。诊断显示现有生成的内部静态子树入口会丢失借用的 Symbol 类型参数，基线与候选均复现，兼容入口保留该参数。三套 Windows Release 配置各通过 47 条生命周期对照。旧静态回调注册、公开查询兼容分派及原始值进出边界仍需迁移。[旧子树查询验收](acceptance/native-r3-20261203/legacy-component-subtree-se.json)

Director 的四个公开 `getComponent*` 旧 SDK 回退共用 `se` 查询入口。类名解析、首次匹配及结果数组由 C++ 调度，动态方法和子节点字段保持原访问顺序，多项子树查询继续复用同一个输出数组。普通及强制回退两组各对照 16 项结果、28 条访问记录和 296 项 Node 属性。三套 Windows Release 各通过 47 条生命周期记录对照。现有 V8 回调仍负责传入原始实参和投影结果，后续需要迁移入口和注册。[公开组件查询回退验收](acceptance/native-r3-20261203/legacy-public-component-query-se.json)

Director 的四个公开查询与四个静态查询回退共用 SWIG 生成的私有入口。注册点在 SDK 启动前从 Node 类取出回调并在 VM 内保活，`se` 适配发布既有描述符、封装原始实参并投影查询结果。NativeNodeRuntime 中的八个 V8 查询分派已删除。当前 SDK 的普通及强制回退配置各逐项对照 31 个查询状态、296 项公开属性和函数形态，上一版 SDK 的公开查询也通过。强制回退在首次及重建 VM 共对照 136 个挂载区间，行为与 SDK 执行记录一致，兼容脚本出现的区间数保持 36。三套 Windows Release 各通过 47 条生命周期记录对照，独立生成的源码和头文件与 CMake 产物逐字节一致。仅组件及全关闭配置仍使用既有的 `NativeLegacyNodeQueries` 注册。[旧 Director 查询生成绑定验收](acceptance/native-r3-20261203/generated-director-legacy-query.json)

仅组件 API 启用及全部关闭的配置使用 SWIG 生成的 `_installNativeShell` 安装旧查询，并和 Director 共用私有生成回调。删除 `NativeLegacyNodeQueries` 的 V8 注册、参数封装及结果投影，回退配置保留不可构造的查询函数和已销毁组件过滤。两版 SDK 的回退查询结果一致，全部关闭配置的 RenderRoot2D 依赖挂载也一致。三套 Windows Release 各对照 47 条生命周期记录，Node 属性及函数形态分别对照 296、271、251 项。两套回退配置的 SWIG 源码和头文件可独立逐字节重建。Director 强制走旧查询的对照继续通过。生成的内部静态子树入口在借用 Symbol 类型时的差异仍单列。[回退 Node 查询生成绑定验收](acceptance/native-r3-20261203/generated-rollback-node-query.json)

生成的 `_findChildComponent` 与 `_findChildComponents` 在 SDK 安装前绑定私有 SWIG `apply` 回调。回调接收 VM 原始参数数组，Symbol 和宽 BigInt 的类型参数随原始描述符传给实际覆盖的首项及列表方法。冻结 Web、Director 的两版 SDK 及仅组件 API 配置对照的四项原值检查均通过，强制旧回退结果一致。内部 helper 被替换为不可调用值时的 TypeError 文本仍存在 Web 与 Native 差异。两种启用配置的 Node 公开面分别核对 296 和 271 项，新增回调属性在 SDK 启动前移除。两种生成配置的 SWIG 输出与独立重建产物逐字节一致，三套 Windows Release 各对照 47 条生命周期记录，VM 重建前后共对照 136 个挂载区间，行为和脚本覆盖记录一致。[生成子树查询原值验收](acceptance/native-r3-20261203/generated-child-query-raw-arguments.json)

`_installComponentActivation` 与 `_componentActivation` 改由 SWIG 生成。安装入口的 `se` apply 适配把完整参数数组交给 C++ 校验，保留拒绝多余参数、旧回调继续生效和两种事件协议。激活继续使用原 C++ 调度，两个入口的函数形态与上一节点一致。Director 和仅组件 API 配置分别通过 20 项注册探针，两版 SDK 各对照两个 VM 的 136 个挂载与激活区间，脚本覆盖记录一致。三套 Windows Release 各通过 47 条生命周期记录对照，两套启用配置的 SWIG 输出可独立逐字节重建。保留现有 V8 `TryCatch` 边界，原有 `se` 没有返回原始抛出值的受保护调用接口。在每个激活或帧钩子外执行 JS 捕获会改变现有零引擎 JS 验收结果。[组件激活生成绑定验收](acceptance/native-r3-20261203/generated-component-activation.json)

`_installComponentFrames`、`_componentFramePhase` 和 `_trackComponentTimers` 改由 SWIG 生成。帧安装和阶段入口复用激活注册的原始参数适配，保留拒绝多余的帧安装参数、reset/start 忽略尾随参数及 update/lateUpdate 的参数检查。两种启用配置各通过 21 项注册探针，函数形态一致。两版 SDK 的帧钩子查询、分派以及 VM 重建结果逐项一致，真实薄壳帧回调继续保留原始异常和报告器抛出的替代值。三套 Windows Release 各对照 47 条生命周期记录，两套启用配置的独立 SWIG 结果与 CMake 产物逐字节一致。定时器专项在基线与候选均停在 `disable entered engine JS 20`，保留为未通过记录。[组件帧入口验收](acceptance/native-r3-20261203/generated-component-frame-entries.json)

`_installDestruction`、`_createUIComponent` 和兼容的 `_createSpriteComponent` 改由 SWIG 注册，原有 `se` 适配继续处理参数、构造包装和保活。两套启用配置的 SDK 启动前探针都确认三个入口的函数形态一致，无效安装保留原回调，延迟销毁抛出原始值并按队列顺序重试。两版 SDK 各对照两个 VM 的 626 个对象操作回调区间，记录一致。三套 Windows Release 配置各对照 47 条生命周期记录，两套启用配置独立重跑 SWIG 的结果与 CMake 生成物逐字节一致，改动单元通过禁用 RTTI 和异常的定向编译。[组件销毁与兼容工厂入口验收](acceptance/native-r3-20261203/generated-component-destruction-bindings.json)

定时器专项分别记录 VM API 入口次数和实际执行的脚本函数。当前 SDK 的启停等八项操作均无引擎 JS 函数体执行，`disable` 仍有 20 个 API 入口计数。启停用户钩子和 `update` getter 均在预期测量区间执行，故意调用引擎脚本的负向用例被拒绝。上一版 SDK 在 `getterHook` 区间仍执行薄壳的帧查询 `dispatch`，该兼容路径未通过零引擎 JS 门禁。关闭配置的行为专项通过。[组件定时器执行覆盖](acceptance/native-r3-20261203/component-timer-engine-execution.json)

两版 SDK 各在两个 VM 通过 14 组帧行为检查。精确覆盖中，当前 SDK 的 10 个区间均无引擎 JS，上一版在 10 个区间都进入旧薄壳，涉及 start、update、lateUpdate、报错查询和重试。上一版发送的 `componentState` 缺少 `frameDispatch` 和 `frameBatchDispatch`，仅通过通用安装入口提供两个可被替换的函数。当前 SDK 以操作包中的显式身份与已安装函数比较，匹配后才使用 C++ 路径。将上一版的注册函数直接认定为默认实现会改变自定义分派语义，函数源码和 SDK 指纹也不能作为识别条件。上一版 SDK 因此仍走旧分派，换用带显式身份的薄壳即可进入当前路径。[两版帧分派与覆盖对照](acceptance/native-r3-20261203/legacy-frame-dispatch-audit.json)

以 `d0a2554f5` 的冻结 Web 记录走查完整生命周期。两版 Windows Release SDK 的 72 项主表各有 65 项一致、4 项差异、3 项双方入口不可用，分别复现两项激活失败后的 `taskDepth` 差异和 Material、Mask 的既有差异。当前 SDK 的 8 项公开入口均与 Web 一致。两版各在两个 VM 通过 11 项包装保活；当时的实现通过 GC 开始通知，用于在 GC 判断可达性前区分图内引用与外部 C++ 引用，并补做终结器中延迟的根调整。行为通过与脚本后端依赖仍分别验收。[生命周期与包装保活复核](acceptance/native-r3-20261203/r3-lifecycle-and-wrapper-audit.json)

脚本组件写入本地 `enabled` 后，生成的激活入口将 C++ 启停和帧 hook 登记结果返回给调用者。原有 setter 保留签名，内置组件继续走各自的 C++ 虚函数。两套启用配置的旧玩家均把停用失败返回为成功，候选玩家逐项验证停用失败、帧查询失败、同值写入及随后状态转换的重试。三套 Windows Release 配置各对照 47 条生命周期记录。两版 SDK 各通过两个 VM 的 40 个转换区间和 14 组帧行为检查。与上一节点相同，当前 SDK 的 10 个帧采样区间均无引擎 JS，上一版仍进入旧薄壳。直接 V8 的异常捕获和上报边界仍待处理。[脚本组件启停结果验收](acceptance/native-r3-20261203/script-enable-hook-results.json)

脚本激活在私有 `caller` 有普通数据描述符且值为空时，直接通过原有 se 查询及调用 hook，失败由 C++ 判断状态和重试，挂起异常交由引擎传播。选择路径时不执行 `caller` getter，存在兼容调用者、访问器或需要报告后继续时仍走原边界。两版 SDK 的普通和 getter 覆盖配置各对照两个 VM 的 48 个转换区间，均保留原始异常、兼容调用者的访问顺序和重试结果。只有不可调用 hook 的失败区间新增一次既有 se TypeError 辅助函数执行。可直接传播的帧查询和帧调用沿用原有 se 路径，新增验证确认失败立即停止本轮，后续阶段按 C++ 队列重试。两版 SDK 的 14 组帧行为及执行覆盖与上一节点一致，批量上报及标准帧上报的直接 V8 边界仍在。[脚本钩子直接传播验收](acceptance/native-r3-20261203/direct-script-hook-failure-propagation.json)

公开 C++ API 的注册、参数转换和调用入口由 SWIG 生成。手写代码承担必要的 `se` 适配，例如原始值、包装身份、异常和既有公开接口的显式回调。手写安装公开访问器或接管公开方法的过渡代码由生成入口替换。

- 按真实 C++ 类型维护 `scene.i`、`2d.i`、`assets.i` 等。审查 Component 的历史截断声明，正确表达公开继承，同时隐藏内部工厂、挂载、调度和缓存接口。
- 不全量取消 Node 的 `%ignore`。JS 构造器形式的 addComponent/getComponent 通过共享类型解析器或 typemap 接核心；数组转换保持包装身份和约定的只读视图，视图缓存不成为业务权威。
- 构造/newTarget、用户回调、异常及特殊载荷使用共享 se 适配；生成器缺少通用能力时优先补规则、typemap 或窄钩子，不逐 API 编写 V8 处理器。
- 生成文件由 CMake/SWIG 重建；检查可再生结果、导出清单、类型声明和 Native 组件继承拒绝。C++ 内部可见性不等于脚本公开性。
- 对借用普通 JS 对象、原型改写和旧内部协议逐项核对支持合同，保留必要的真实用户行为；既不自动删难测用例，也不为未承诺的任意 JS 对象行为再造运行时模型。
- 默认内置对象的分配和恢复后的激活由 Native 执行。Scene／Prefab 的反序列化、实例化和组装由 JSB 实现。分别记录加载与组装、场景提交、稳态帧及普通脚本显式调用。

## 后端能力、测试工具与支持矩阵

R0 为每个拟支持配置记录平台、架构、后端接口、实际 VM、SDK、工具链、构建结果、契约测试、正式包直接加载、完整行为、像素和执行级观测。构建默认值只表示该配置选择，不能代替架构与支持范围。

| 条件 | 处理方式 |
| --- | --- |
| 基本语义缺口，例如 se 不支持 Symbol、newTarget 或异常值保存 | 不扩展 se；记入该后端/场景的不支持范围，由使用方保持现有 V8 直连适配，在相应迁移节点完成后删除，不得在业务调用点新增 V8 特例或静默走引擎 TS。 |
| Inspector、精确覆盖率、heap snapshot、强制 GC 等诊断差异 | 由后端测试适配器声明能力，测试和业务构建隔离；缺观测能力不改变业务执行路径。 |
| V8 精确覆盖率已通过 | 只作为 V8 对应配置证据；其他后端提供经正校准的执行级观测，不能用 BeforeCall/API 计数代替。 |
| 仅有 Mock、接口编译或 V8 支撑的 JSVM 兼容层 | 记录其合同/编译价值；真实非 V8、目标设备及发布格子继续开放。 |
| 历史宏或目录存在 | 核对实际源码、可维护构建与平台 SDK；未核实的后端不宣称支持。 |

测试适配器不导出给玩家，不参与调度和业务实现选择。构建产物 SHA/指纹用于一致性、缓存及验收溯源；TS 函数体、脚本坐标、函数名或整包哈希不决定 Native 业务算法是否启用。

## 必须分别通过的验收

1. **Native 对象门禁：** 相对 `d0a2554f5` 新增的 C++ 实现禁用 RTTI/Exception，直接以 C++ 对象完成纯内置对象/图的生命周期；Node 使用 IntrusivePtr 组件数组，RefCounted 不由 shared_ptr 管理；回调覆盖显式失败、重入、深图、取消及引用释放。保留原有 se/对象融合、共享缓冲区及 SDK/库依赖，不设置包含边清零门禁。
2. **脚本契约门禁：** 同一套构造、类型、属性、原始异常、用户值、保活/循环、VM 清理/重启用例在所选真实后端执行；回调顺序和错误优先级一致。
3. **生成绑定门禁：** 实际公共 C++ API 经 SWIG 产生，包装与继承正确、内部类型隐藏，可重复生成且无手改；不能仅以生成代码行数签收。
4. **行为门禁。** 用有实际输入、窗口、绘制变化、资源共享及销毁的内置图核对数值、轨迹和像素。CCObject 及受支持子类按冻结 Web 验收全生命周期。序列化、普通脚本公开调用与不支持组件失败诊断单列。
5. **帧驱动门禁。** 在非空纯内置场景和实窗输入下，确认每次有效节拍只有一次脚本 `Director.tick(dt)`，手动 step 走同一入口。核对暂停、场景切换、系统更新、延迟销毁、Root 绘制和帧末维护的顺序及次数。按阶段记录 JS 执行和 VM API 入口来源。加载、实例化及显式脚本回调单列。
6. **发布门禁。** 同一源码与发布配置生成对应的播放器、SWIG 绑定、引擎 JS 和无用户自定义脚本的导出包。以正式启动路径通过直接加载、完整回归、VM 重建和稳定性验证，按声明的目标平台分别签收。

证据分别记录编译选项、SDK/库依赖、是否启动 VM 及实际 JS 执行；不再要求新增不含 VM SDK、不链接 VM 库的隔离构建。既有无 VM 用例保留其运行验证价值，跨后端支持仍靠真实后端实测。实际渲染/平台依赖如实列明。

每批同时保存源码、模块/平台/实际 VM、构建选项、生成配置与产物来源、SDK/资源、原始日志、语义差分、执行观测能力和未关闭项。等待实际退出码后再暂存产物；恢复中断任务先确认原进程终态，不仅因观察超时重跑。

历史实现细节夹具迁移时保留原夹具和失败证据，说明公开合同、接口变化及等价新断言。不通过删除异常/重入/所有权检查、将内置 TS 归为用户脚本或隐藏实际的帧执行路径来签收。文件变小、移到 backend 目录或把 v8 类型替换为 se 类型，都不足以证明职责已经正确分层。

## 候选检查点、复核与提交

`bc6ce7775a` 的 SDK 指纹和 Vec3 共存修复按 R0 完成复核。[历史处置方案](native-r0-candidate-baseline-review.md)用于追溯。算法和包装合同迁入核心或通用适配。源码／整包识别、V8 私有别名表及对应安装特例随现行正式包路径验收而删除。

原 `verify-geometry-sdk-registration.cjs` 的旧终态清单未补造：其逐样本相等前提不覆盖缓存释放观察变化。本轮独立报告记录全部退出码、最初审计工具路径失败及修复后复查，178项原队列已执行完；旧队列差分、真实非 V8 及后续架构门禁仍须分别关闭。旧完整发布签收继续为 `1a53408485`，不因本轮采集更新为通过。

已有回退配置保留受控范围，切换后重新加载场景。普通 Native ON 不静默退到默认 TS 业务，不允许两套生命周期或状态并行；不支持的配置明确报告并使用声明的回退方式。缺少调试观测能力不构成业务回退理由。

关键提交依次保存：R0 清单/基线；R1 契约与后端能力；R2/R3 核心及生成绑定闭环；各业务批次及旧路径移除；完整矩阵验收。每批说明适配器边界和未关闭门禁，不把中间 WIP 当作发布完成。

**实施时按节点及时提交代码（2026-12-02 确认）。** 本规则直接适用于上述 R0–R8，不增加另一套阶段：

- 每完成一个可独立验证的实现节点，执行该节点适用的检查并提交代码、必要测试及对应文档，再继续下一节点；不积累到整个 R 阶段完成后一次提交，也不等待用户逐次提醒提交。
- 节点按实际职责划分。例如 R1 的生命周期结果合同与回归用例、R2 的 CCObject 基类、IntrusivePtr 数组、激活启停、帧调度及销毁分别形成可验证提交；R3 的生成绑定闭环、R4–R6 的各组件/资源/场景/服务批次、R7 的对应旧路径删除分别保存。
- Web 基线与 Native 差异用例先落档；对应实现修正并验证后单独提交。每个提交只包含该节点相关变更，不混入其他任务或未验证的下一节点代码。
- 提交前检查差异与范围、适用构建/测试及 C++ 格式；验收记录写明被测源码、配置、命令、结果、证据路径和未关闭门禁，提交后记录提交号。文档节点只执行适用的文档检查，不重复无关运行时测试。
- 某个平台的发布门禁仍开放时，可提交已验证的有限范围节点，必须标明限制；提交成功不等于整个阶段或发布验收通过。
- 中断恢复先核对 HEAD、工作区、原进程终态与已有证据，从最后已提交节点继续；保留未完成项，不重复提交或覆盖用户改动。

PoC 构建前检查空间，清理已结束临时目录中与保留来源哈希相同的 DLL。保留活动缓存、SDK、基线、资源及日志；暂停/停止任务仅处理本任务明确拥有的进程，保留中断证据。
