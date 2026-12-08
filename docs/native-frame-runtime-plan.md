# 原生平台帧循环设计与迁移记录

## 现行帧循环设计（2026-12-08）

**脚本层 Director 是原生平台唯一的整帧驱动者。** Native 构建使用现有 `cocos/game/director.ts`。Native `Engine::tick()` 发布平台节拍，经 `Tick`／`EventDispatcher` 的 `gameTick` 通知现有 Pacer。`Game._updateCallback()` 将 `dt` 交给脚本 `Director.tick(dt)`。`Game.step()` 也调用这个入口。沿用当前 Tick 和启动接线。[Director](../cocos/game/director.ts) · [Game](../cocos/game/game.ts) · [事件桥](../native/cocos/bindings/event/EventDispatcher.cpp)

Director 按现有顺序处理帧开始及输入，再推进组件 `start`／`update`、系统更新、组件 `lateUpdate`、延迟销毁和系统 `postUpdate`。绘制阶段经 `root.jsb.ts` 进入 C++ `Root::frameMove()`，之后执行帧末维护并结束本帧。`Game.pause()` 停止自动驱动，Director 自身暂停时跳过逻辑更新并保留绘制。脚本 Director 创建、初始化并持有原生 Root。脚本 Scheduler 按既有系统阶段更新，已接入的 C++ 内置组件和对象子系统在各自阶段执行。[Root 薄壳](../cocos/root.jsb.ts) · [Scheduler](../cocos/core/scheduler.ts)

资源加载由脚本侧编排，Scene 和 Prefab 的反序列化、实例化和组装由 JSB／TS 处理。脚本 Director 编排 Scene 切换、常驻节点交接和激活。Native 持有对象与资源，通过现有 API 执行对象操作和绘制，保留自定义渲染管线的现有入口。[总计划](native-binding-convergence-plan.md#最终目标与当前基线)

现行源码起点为 `dae6729132`。旧 Native Director、Root 池、独立 C++ Scheduler 及删除 `Tick → gameTick` 的方案均归档。现行验收检查有效节拍与帧一一对应、阶段顺序、暂停与恢复、手动 step、实窗输入和绘制结果。脚本和 VM 入口按阶段记录用于归因，历史整帧及帧间零入口门禁退场。Web 沿用原实现。

**原始版本统一（2026-12-02）。** 本文及其后续实施、约束/越界对比统一以 `d0a2554f5` 为原始版本，遵守[总计划的对比口径](native-binding-convergence-plan.md#原始版本与对比口径2026-12-02-统一)。原文阶段、审计快照、实际被测与签收提交保留真实值，不作为其他原始版本；后续执行以总计划当前约束为准。

本计划仅对 `d0a2554f5` 后新增的 C++ 代码禁用 RTTI 和 C++ 异常，原始代码沿用既有实现与编译选项。各阶段按[新增代码的验收口径](native-binding-convergence-plan.md#新增代码的语言约束)核对差分。

## 历史记录（2026-12-01 重定计划）

本节以下的方案、待办和实测描述保留各自提交时的状态。当前职责、交付条件和执行门禁见开头的现行设计及总计划。

**2026-12-03 阶段进展。** R1 已完成[生命周期调用结果合同](acceptance/native-r1-20261202/r1-closeout.json)，R2 已按新增代码约束验收 [Object/Node/Component 核心](acceptance/native-r2-20261202/incremental-object-lifecycle.json)。下一阶段为 R3 的生成绑定与 se 调用闭环。Asset 子类差异、SDK 指纹及整帧发布各按所属阶段验收。

后续实施按[Native 对象系统、脚本抽象与 SWIG 实施计划](native-binding-convergence-plan.md)执行：se 与 Native C++ 对象保持原有融合，保留原始共享缓冲区、actor、包装身份及包含关系，不为隔离拆分对象或增加接口；生命周期调用通过明确结果合同沿用原始 se；公开 API 优先由 SWIG/CMake 生成，manual 只保留必要边界，JSB 保留原型/元数据及 TS 序列化接入。Windows/V8 是已测配置，不是架构前提。

**2026-12-02 融合修订。** b0fb946ac3 核心隔离节点已撤回，614987ee62 的结果合同保留；取消“核心不依赖 se”、包含边清零及无 VM SDK/库链接门禁。Native 执行和零引擎 JS 以实测调用行为判断，新增 C++ 代码的 RTTI/Exception 增量检查、引用计数、SWIG、Web 生命周期及真实后端门禁继续有效，见[总计划不变约束16](native-binding-convergence-plan.md#不变约束)。

现有 manual 中的 V8 业务分派、函数标记、原型补丁与源码/SDK 指纹选择属于待收口实现。已测区间零引擎 JS 只证明执行位置，不等于独立 Native 对象模型或后端无关性；既有 P0–P7 及分批验收不自动关闭本次 R0–R8 门禁。保留通过审查的 Component、NodeActivator、ComponentScheduler、Node 数组和复制核心，不重写已验证能力。

按[总计划 R0–R8 顺序](native-binding-convergence-plan.md#实施顺序与阶段门禁)交付纯内置 Native。R3–R7 复验内置对象、Director、输入和渲染，并删除旧包、旧 SDK 与回退入口。R8 从当前导出链产出的无用户自定义脚本包正式启动，验收冷启动、Scene／Prefab 加载和稳定性。下文涉及旧包、用户组件、混合场景和回退的日期记录保留为历史。

默认平台输入、窗口变化和 Node／Director 运行时事件由 C++ 派发。JSB 使用现有 TS 序列化器和类薄壳，经 SWIG 创建对象并组装未激活的 Scene／Prefab，组装后的运行时场景由 Native Director 提交和激活。普通脚本仍可显式操作公开的内置对象，既有公开回调单列验证。

用户已恢复实施，当前推进 R0；[C++ 所有权与语言约束](native-r0-cpp-constraints-audit.md)、[脚本边界](native-r0-script-boundary-audit.md)及[候选补丁复核/当前基线](native-r0-candidate-baseline-review.md)已落档，运行时未改。当前源码完成7组构建、178项原队列、8项候选专项和22项核心/集成；各夹具断言通过，但旧队列比较仍有3项行为/嵌套覆盖、371项引擎执行首差分，Vec3 另有缓存释放后的存活观察变化。完整发布、真实非 V8 与架构门禁未关闭，旧完整发布基线仍为 `1a53408485`。历史“下一步”按各检查点时点理解，当前顺序以本节及 R0–R8 为准。

**范围说明（2026-12-01）。** 当前计划不考虑性能收益，性能不是任何阶段的目标或门禁，见[总计划不变约束13](native-binding-convergence-plan.md)。下文各检查点中"性能门禁保持开放"一类表述作历史记录理解，不再构成待办；性能数据只作记录，不据此签收或否决。

**全生命周期对齐修订（2026-12-01）。** 整个 C++ CCObject 对象系统均须对齐当前 Web 运行时 TS 实现，包含受支持的 Node、Scene、Component、Asset 及其子类；onDestroy 只是其中一项。按[原生命周期设计 §6.0](native-component-lifecycle-design.md#60-全对象系统的行为基准)先建立 Web 实测基线与 Native 差分，再按 R1–R8 完成基类、激活/调度、对象图与资源清理、场景及 Director 提交交接。正常、重复、重入、异常和失败后再次操作均受门禁约束；历史验收与 Native 特有的恢复/吞错策略不能豁免。Web、Platform、脚本引擎后端及 C++ 序列化边界不变。

**R0 第二批文档输入已落档。** [manual 调用图、脚本能力缺口与后端工具链矩阵](native-r0-script-boundary-audit.md)明确 M1–M12 状态/宿主/公开面/删除项、S1–S10 能力与验证输入，以及本机 MSVC/V8、Android SDK/NDK 和未检测到完整 OpenHarmony 环境的证据。当前 Director 构建仍明确限制 V8；se 原值异常、构造上下文、Proxy/键和值、包装/循环和微任务存在实际缺口。候选和当前基线的后续进展见第三批复核；真实非 V8、差分、架构/性能/发布仍未签收。

**2026-12-01 C++ 约束修订（按最新指示）。** Node 组件数组改用 `ccstd::vector<cc::IntrusivePtr<Component>>`；RefCounted 子类优先用 IntrusivePtr，不用 shared_ptr。取消标准库智能指针的全面禁令，非 RefCounted 对象按实际所有权选择。相对 `d0a2554f5` 新增的 C++ 实现禁用 RTTI 与 C++ Exception，使用显式类型/工厂、结果状态及确定的清理路径；JS 异常由脚本抽象保留原值并转发。R0 清点现有使用，R1/R2 落实合同和实现，生成绑定中的新增 C++ 逻辑也受同样检查。本次尚未修改 C++ 实现。

C++ 改动遵循相邻 Cocos Native 代码的命名、声明和对象管理习惯，并使用 `native/.clang-format`；每批提交前按仓库验收版本 clang-format 12.0.1 检查改动的 C++/头文件，保存结果。格式通过与功能、生命周期及发布门禁分别记录。

PoC 每批构建前检查可用空间，里程碑后清理临时运行目录中的哈希相同 DLL，保留活动缓存、回退快照、SDK、资源与验收证据。2026-11-30 克隆核心检查点后清理540个临时目录中的22,140个重复 DLL，回收35.3 GiB；130项保护哈希复核通过，删除目标均已确认不存在。清理后的临时目录重放时，从记录的对应来源恢复 DLL。[本批清理记录](acceptance/native-2d-20261130/native-poc-build-cleanup-node-clone-core.json)

Prefab 顺序调度轮开始前净清理18,375个临时重复 DLL，回收24.31 GiB，可用空间恢复至326.47 GiB。停止广泛扫描后保留不完整的原始尾日志，恢复最近的旧运行目录，只统计完整且逐项确认不存在的删除记录；41个恢复来源及播放器、SDK、缓存复核通过。[本轮清理记录](acceptance/native-2d-20261130/native-poc-build-cleanup-prefab-order-round.json)

Canvas 验证轮开始前另清理1,239个哈希相同的临时 DLL，回收1.98 GiB；选定缓存、播放器及 SDK 哈希不变。当时剩余295.31 GiB，后续构建前继续检查。[本轮清理记录](acceptance/native-2d-20261130/native-poc-build-cleanup-canvas-round.json)

Prefab 默认值迁移轮按磁盘空间要求清理12,710个哈希相同的临时 DLL，文件体积20.26 GiB；可用空间从297.92 GiB 升至320.03 GiB。全部删除路径、41个恢复来源及9项受保护文件已复核，当前缓存、播放器、SDK、回退基线和验收证据保留。后续每批 PoC 构建前继续检查空间。[本轮清理记录](acceptance/native-2d-20261130/native-poc-build-cleanup-prefab-defaults-round.json)

Prefab 视图检查点后，按完成报告逐个核对临时目录，清理861个与保留播放器逐字节相同的 DLL，回收1.37 GiB；121项受保护文件及恢复来源哈希复核通过。未删除构建缓存、SDK、基线、可执行文件、资源或日志。[清理记录](acceptance/native-2d-20261201/native-poc-build-cleanup-prefab-views.json)

P2 的实现基线为 2026-11-25 的 v4 提交 `52f799d64d`。P3–P5 验收范围见下表。整帧阶段 0–6 描述从平台节拍到渲染和帧末的迁移。组件阶段 P0–P7 描述其中的组件生命周期工作。M0–M6 是已签收的 Windows 2D 渲染工作，提供像素与性能基线。

## 已交付与下一步

**R0 审计时的下一步（历史）。** 历史“下沉/原生执行”按各自范围保留；下文检查点不能替代真实 Native 状态宿主、无 VM 核心、脚本抽象、生成绑定及真实非 V8 验收。具体合同、阶段依赖与删除门禁见[重定计划](native-binding-convergence-plan.md)。

**2026-12-01 普通 Prefab 工具调用。** 十个已迁移函数的 Native 模块导出接到既有 C++ 算法，不再依赖进入原生事件分派才能接管。JSB 仅提供初始化重绑元数据；C++ 为 Prefab._utils 建立冻结投影，消除该入口的构建器 getter，保留同 SDK 的描述符、导出值与函数形状。284个普通调用区间由全部执行引擎 JS 降至零，与冻结播放器结果/轨迹一致；双 JIT SDK、OFF、普通 Release、未知 helper/旧 SDK、非空嵌套图、异常/重入/GC/VM 及既有所有权回归通过。初版 getter 残留证据保留；投影与内部模块命名空间身份不同，其他命名空间属性读取及 applyNodeAndComponentId 仍需处理。deserialize 仍属脚本序列化职责。格式、TypeScript、最终三种构建与局部栈检查通过；继续状态权威、完整图、Scene/SceneGlobals、内部隐藏和完整发布门禁。[职责与范围](native-prefab-runtime.md#普通工具调用与冻结工具视图) · [证据](acceptance/native-2d-20261201/native-prefab-entrypoints.json)

**2026-12-01 组件视图与默认元数据构造。** C++ 接管 Node.components 缓存只读视图、setter-only id、共享 Int32 siblingIndex，以及校验后的 CompPrefabInfo 默认克隆构造；JSB 仅增加已有对象引用元数据，Web 不改。64个专项区间引擎 JS 由60降至0；52个嵌套展开及两种 JIT SDK 各40个创建区间全部为零，与冻结基线结果/轨迹一致。未知构造器仍实际回退，旧 SDK、严格 receiver/描述符/异常/动态方法顺序、WeakMap 环回收、资源所有权及两个 VM 通过。三种最终 Release 构建、普通公开结果、OFF 实际 Prefab 回退、TypeScript、双 SDK、格式与局部栈检查通过；绑定专项仍有2个 deserialize 区间，不宣称全部 Prefab 入口完成。继续 map/expanded 状态权威、全部入口、Scene/SceneGlobals 与内部类型隐藏；完整队列、回退、稳定性、性能、平台和整帧发布门禁保持开放。[职责与范围](native-prefab-runtime.md#组件视图与默认元数据构造的原生执行) · [证据](acceptance/native-2d-20261201/native-prefab-views.json)

**2026-12-01 模板创建与克隆状态。** C++ 接管 JIT/non-JIT 模板创建、根重定向及 flags/parent/id/实例恢复；JSB 只补充诊断与 extras 引用。Native 专用 utils 回退同步修复异常标志残留和重入清除外层状态，Web 原文件不改。两份真实 SDK 各40个创建区间与冻结播放器使用新 SDK 的结果/轨迹一致，创建函数 TS 区间由40降至0，各仍有两个 id setter 区间；旧 SDK 实际复现状态缺陷。OFF、普通 Release、未知 helper、实际根/ScriptComponent 引用重定向及异常/重入/GC/VM 通过；两次夹具诊断失败证据保留并由最终矩阵重跑，未混为引擎启动故障。展开52个区间残留46降至12，仍有访问器/元数据构造。格式、TypeScript、最终 SDK 字节与局部栈检查通过；继续访问器、元数据、状态权威、工具入口及 Scene/SceneGlobals，完整发布门禁保持开放。[职责与状态修复](native-prefab-runtime.md#模板创建与根重定向的原生执行) · [证据](acceptance/native-2d-20261201/native-prefab-create.json)

**2026-12-01 挂载、组件移除与属性覆盖。** 四个算法由 C++ 执行，并接通挂载子节点内部的映射和递归展开。78个专项区间从全部执行 TS 降至零，结果/数组快照/完整回调轨迹与冻结播放器一致；实际 Node/Component 方法、动态数组/Number/Array、ValueType 第二次取值/hasInstance、异常前部分写入和 getter/键顺序保留。初版 value 与最终键转换顺序错误已修复，失败证据保留。真实嵌套52个区间中先前残留的映射/展开脚本消除，但仍有46个包含模板创建、访问器和元数据构造，完整流程继续未签收。ON/OFF、普通 Release、未知 helper 回退及既有回归通过，选定314个区间零引擎 JS；格式与局部栈检查通过，JSB/Web 未改。下一步迁移真实模板创建/根重定向与恢复、访问器/元数据、状态权威及 Scene/SceneGlobals，完整当前队列和发布门禁保持开放。[职责与未完成项](native-prefab-runtime.md#挂载移除与属性覆盖的原生算法) · [证据](acceptance/native-2d-20261201/native-prefab-operations.json)

**2026-12-01 嵌套展开控制与目标映射。** Native Prefab.onLoaded 和既有原生事件回调入口接入 C++ 的嵌套根遍历、实例展开与目标映射生成，保留实际模板复制、挂载/移除和属性 helper。真实非空嵌套图、Node/ScriptComponent 身份及父子所有权、挂载/移除、子实例属性先于父实例、动态 forEach/键、异常、重入、GC/VM 和5000层 RangeError 恢复通过。52个专项结果/轨迹与冻结播放器一致；TS 映射/实例展开/嵌套根区间由42/52/6降至2/2/0，剩余映射/实例区间来自尚在 TS 的挂载 helper，全部引擎残留区间仍有46个。ON/OFF、普通 Release、未知 helper 回退及既有回归通过，格式与局部栈检查通过；JSB/Web 未改。直接 JS 工具入口、map/expanded 状态权威及完整流程未签收；继续模板创建、挂载/移除和属性算法、组件视图与 Scene/SceneGlobals，整帧发布门禁不变。[职责与残留](native-prefab-runtime.md#嵌套展开控制与目标映射生成) · [证据](acceptance/native-2d-20261201/native-prefab-expansion.json)

**2026-12-01 Prefab.onLoaded 目标引用覆盖。** C++ 接管完整目标覆盖与 localID 查找，使用现有私有标记，只在实际 helper 源码与同一脚本来源匹配时接管；未知 helper 保留原调用，未新增公开接口或 JSB 算法，Web 不改。真实跨 Node/ScriptComponent 非空图的72个区间与冻结播放器结果/轨迹一致，applyTargetOverrides/getTarget 的脚本区间分别由72/56降至0；原有嵌套展开和组件视图仍使72个区间全部含引擎 JS，未签收 onLoaded 完整 Native。动态 getter、映射、路径、键转换、异常停止、列表变更、重入、GC/VM 与 OFF/普通 Release、未知 helper 校准通过；初版属性键二次转换的失败证据保留并修复。选定既有回归另274个区间零引擎 JS，格式与局部栈门禁通过。继续目标映射生成、完整嵌套/挂载/移除/属性覆盖、组件视图及 Scene/SceneGlobals；完整发布门禁保持开放。[职责与验收范围](native-prefab-runtime.md#onloaded-目标引用覆盖的原生执行) · [证据](acceptance/native-2d-20261201/native-prefab-target-overrides.json)

**2026-12-01 缓存脚本残留归属复核。** 最后两个区间来自测试读取废弃的 Mask.Type.ELLIPSE，正常复制算法不因此需要新增兼容绑定。独立夹具保留原用例与全部断言，用 GRAPHICS_ELLIPSE 验证正常路径，另以旧别名作为明确计数的正校准。新旧播放器均为64个正常区间零引擎 JS、两个旧别名区间执行脚本；普通 Release/OFF 公开结果一致。产品源码未改，不能称为新运行时优化。下一真实实现目标为 Prefab.onLoaded 的完整目标映射/覆盖、嵌套展开、挂载/移除与属性覆盖，再联调 Scene/SceneGlobals；使用真实非空图和异常/重入/所有权门禁。完整图及整帧发布继续未签收。[归属与后续依赖](native-prefab-runtime.md#缓存剩余区间的范围纠正) · [证据](acceptance/native-2d-20261201/native-prefab-cache-scope.json)

**2026-11-30 Windows 空日志启动诊断。** 保留原 `0xc0000008` 失败；同一冻结播放器复用目录十次、新目录诊断二十次及普通启动二十次均未复现，因此不关闭稳定性门禁。新增独立 Windows 异常捕获宿主及使用真实夹具的新目录重复运行器，记录 DLL 加载、故障线程和转储；故障校准证明可在没有玩家输出时捕获无效句柄异常。诊断宿主不参与引擎构建，普通和调试启动证据分开保存，继续排查实际原因。[复现工具与范围](native-startup-diagnostics.md)

**2026-11-30 Component enabled/flags 接入核心缓存写入。** 普通绑定与缓存共用 Component 的运行时标志位保护；缓存直接调用真实虚函数，活跃组件仍由 C++ 激活器维持回调顺序。38个真实对照区间、14个内置类型及98次核心写入通过；补齐原生回调异常后停止字段执行的反馈。名称、owner/拓扑及派生配置、源图/缓存归属统一和整帧门禁继续开放。[职责与验收](native-prefab-runtime.md#component-enabled-与-flags-的核心写入)

**2026-11-30 Prefab 核心实例映射与 Node 标量写入。** 实际构造的 Node/Component 进入每次调用的原生索引表，临时引用覆盖成功和异常；已匹配原生 setter 与共享内存的 Node 标量由核心直接写入，用户覆盖继续按原语义执行。28个真实脚本对照区间和112次实际写入通过，另修复原生访问器内部抛错后继续写字段的问题。其余配置与拓扑写入、源图映射、自动缓存、活跃根和整帧门禁继续开放。[职责、限制与验收](native-prefab-runtime.md#核心实例映射与-node-标量写入)

**2026-11-30 Prefab 缓存顺序调度进入核心 Cache。** 实际创建函数由 C++ Cache 决定依赖构造、字段接收者准备和赋值继续位置；绑定只适配值、用户构造及属性访问。保留循环、别名、补丁 getter 一次、异常和重入顺序；下一步接入原生字段写入器和唯一实例映射，普通配置图与缓存图统一、活跃根及整帧门禁继续开放。[职责与验收](native-prefab-runtime.md#缓存构造与字段写入的核心调度)

**2026-11-30 原生 Prefab 未激活根重定向。** 核心 Cache 可复用调用者的根并保持父关系、默认配置和根引用映射；失败时清理新对象而不销毁已有根。支持范围明确限制为未激活层级中的有效堆对象，活跃根仍拒绝。JSB 保持原有路径，真实14个对照区间不代替核心执行内核合并；字段/构造交错顺序、活跃根启停及整帧门禁继续开放。另保留本批空日志 `0xc0000008` 启动失败，稳定性尚未签收。[职责、验收与限制](native-prefab-runtime.md#未激活根的原生重定向)

**2026-11-30 Prefab 原生默认配置补丁。** Cache 捕获 Node/Component 基础字段写入位图；默认值与空配置数组省略，保留真实构造产生的状态，非默认数学组按分量写入。ON/OFF 的新核心用例及50轮脚本构造状态验证通过；旧/新播放器12个真实 JSB 对照区间一致，普通克隆仍完整复制。V8 动态默认值适配、已有根重定向和两个执行内核合并仍待接入，不据参考测试签收内核统一。[规则、证据与未关闭范围](native-prefab-runtime.md#原生配置默认字段补丁)

**2026-11-30 V8 Prefab 计划接入原生 Cache 所有权。** 真实创建函数以核心 Cache 管理元数据寿命，只有额外原生引用或进行中的调用才保活函数；GC 和 VM 清理移除弱句柄。探针/普通 Release 的实际脚本环、独立原生持有、原模板回收、构造异常、构造中 GC、失败实例回收及跨 VM 旧句柄失效专项通过，原64个缓存区间行为不变。本批未合并原生图和 V8 指令执行，也未把 V8 计划挂入原生 Prefab 缓存字段；下一步补默认字段省略、唯一实例映射及自动编译，整帧门禁继续开放。[范围与证据](native-prefab-runtime.md#v8-计划的原生-cache-所有权)

**2026-11-30 Prefab 脚本快照核心协议。** C++ 增加捕获专用回调，捕获时跳过真实构造；Cache 句柄用裸指针和普通引用计数统一配置图、元数据、独立创建函数及进行中实例的寿命。ON/OFF 各50轮 C++ 脚本协议和150次内置缓存复制通过，实际 JSB 播放器回归行为不变。本批尚未接入 V8 字段适配、自动脚本捕获和缓存统一，不以无 VM 模拟回调代替真实用户脚本验收。下一步完成这些适配及 GC，再接根重定向和场景。[职责、证据与限制](native-prefab-runtime.md#脚本快照协议与缓存寿命)

**2026-11-30 Prefab 原生核心快照基础。** 不带脚本适配器的 C++ Prefab 接入三种缓存策略、第三次 AUTO 切换和原子刷新；复用 NodeCloneContext 的原生图复制及引用重映射。ON/OFF 各150次策略复制及四项核心回归均未创建脚本 VM；实际播放器的缓存、克隆、脚本构造、所有权与组合绘制回归通过。JSB V8 缓存尚未切换，脚本适配器捕获、已有根默认值省略/重定向及完整内置缓存矩阵继续开放，不能据此签收完整 Prefab 或整帧目标。[职责、限制与后续](native-prefab-runtime.md#原生核心快照基础)

**2026-11-30 Prefab 默认值迁移检查点。** C++ 接管 Node 原始默认工厂、内部数学比较与构造、PrefabInfo 构造；JSB 仅交接元数据引用，不改 Web。34个新增区间与旧实现轨迹一致；原64个缓存区间的引擎脚本残留由44个降至6个，50个 Prefab/脚本构造与36个 Node 克隆区间均为零。其余工厂、公开数学 API、属性与兼容访问继续统计。下一步接入原生核心缓存和无 VM 验证，再推进嵌套、Scene/SceneGlobals；完整 Windows、七配置回退、稳定性、性能和整帧门禁未关闭。[范围、顺序与证据](native-prefab-runtime.md#默认值数学比较与元数据构造)

**2026-11-30 Prefab 缓存指令捕获与执行首批。** C++ 私有计划替代 JIT Parser 和生成函数，保留快照、刷新、三种策略、默认字段省略及根重定向。64个跨 VM 区间与原实现完整行为一致，普通 Release 同组通过；有引擎脚本的区间由64个降至44个。默认工厂、数学、PrefabInfo 与属性访问仍计数，C++ 核心 Prefab 缓存接入和纯内置无 VM 路径仍待实施；不签收完整缓存或整帧。后续按这些依赖继续推进，完整发布、性能、稳定性及平台门禁保持开放。[实现、验证与边界](native-prefab-runtime.md#缓存指令捕获与执行首批)

**2026-11-30 Native 组件包装所有权与 GC 修复检查点。** 已挂载组件改为 Node 私有可达图，不再无条件形成全局脚本强根；内部 C++ 服务按图外原生引用保活包装对象，不新增公开接口。修复 V8 弱回调释放 private object 时过早恢复 GC 状态导致的崩溃。同包 Prefab/ScriptComponent 回指环已跨两个 VM 回收；11组原始 C++ 引用、独立组件、模板解绑、重挂和 VM 清理用例在探针及普通 Release 中通过。整帧、完整七配置回退、当前源码全队列、性能与平台门禁仍开放；后续补齐这些门禁并继续 Native Prefab 缓存与嵌套算法。[职责、证据与限制](native-component-ownership.md)

**2026-11-30 Prefab 公开绑定与 C++ 控制检查点。** 产品提交 `a7a5ee2186` 接入 `jsb.Prefab`、统一公开类型和序列化薄壳，并由 C++ 管理数据访问、构造与实例化控制；Web 不改。专项引擎脚本区间由26/30降至6/30，既有构造清单由38/50降至26/50，JIT、PrefabInfo 和嵌套路径继续计数。旧、新播放器均复现 ScriptComponent.peer 回指模板 Node 的保活环，GC 门禁未关闭；后续先修复所有权追踪，再接 Native 缓存与嵌套算法。一次空日志启动失败保留，完整当前源码队列、稳定性、性能、实现隐藏及整帧发布仍开放。[范围、证据与下一步](native-prefab-runtime.md#公开绑定与薄壳检查点)

**2026-11-30 Native Prefab 原生对象与克隆事务检查点通过。** 产品提交 `ee6d6c459d` 新增 `cc::Prefab : Asset`，原始指针持有模板 Node 强引用，复用 NodeCloneContext 的图复制、脚本适配、失败回滚与事务内保活。ON/OFF 各通过 Prefab、Node 克隆、Component 模型及 Node 寿命测试，Prefab 各50次克隆，无 VM；新播放器定向回归通过。当前尚未导出到脚本，公开 Prefab、缓存策略和嵌套处理仍待接入，不签收 Native Prefab 完成或零脚本。后续按公开身份/薄壳 → 缓存与根重定向 → 嵌套和覆盖 → 场景与整帧验收推进。[职责、实施顺序与门禁](native-prefab-runtime.md)

**2026-11-30 Component 默认访问与查询已迁入 C++。** 产品提交 `23a82aa9ee` 接管名称、原型 enabled、五个 Node 转发、七个生命周期访问器及保留的资源/状态/场景查询。39种操作、两次 VM 共78个区间与旧播放器行为一致，引擎脚本区间由76个降至0；保留实际 getter、覆写、异常、接收者、返回值及部分写入顺序。JSB 仅增加能力元数据，不改 Web、核心对象布局或生成绑定清单。Component._instantiate、requiring-frame/加载诊断、Native Prefab、Scene/SceneGlobals 和整帧发布门禁继续推进。[职责、验证与复验](native-component-public-api.md)

**2026-11-30 Canvas 视图同步与 Graphics/Mask 清理已迁入 C++。** 产品提交 `327fb085ea` 接管默认视图同步、监听状态与清理编排；JSB 仅交接原型、描述符和引用，不改 Web。26 种操作、两次 VM 共52个区间与旧实现行为一致，引擎脚本区间由48个降至0；克隆专项的 Canvas/Graphics/Mask 残留消除，达到0/36。补齐父类异常、finally 清理异常、重复监听、getter 顺序和克隆监听状态验证。requiring-frame 诊断、其余 Component 方法、Native Prefab、Scene/SceneGlobals、完整当前源码 Windows 队列与整帧发布门禁继续开放。[职责、验证与复验](native-canvas-shell-cleanup.md)

**2026-11-30 Node.addComponent 编排已迁入 C++。** 产品提交 `2c28a46703` 负责类型/继承检查、依赖递归、真实构造、恢复事务、挂载、Canvas 根组件、通知和激活；默认 activateComp 复用 C++ 激活事务。新专项覆盖稀疏/重复依赖、自定义遍历与保留回调、原始异常、部分失败、通知重入、错误构造器和参数字符串转换，52个区间与旧实现行为一致，引擎脚本区间从52个降至4个，均为未知类名诊断的 requiring-frame.peek。构造专项30个区间已全部无引擎脚本，克隆仍有6/36个残留。未修改 Web，未新增类型导出、智能指针或 C++ 序列化；整帧与完整 Windows 队列门禁继续开放。[职责与复验](native-node-add-component.md)

**2026-11-30 用户组件默认基类构造已下沉。** 产品提交 `951686c7ea` 为 Native 公开 Component 安装 C++ 构造入口，直接初始化唯一的 ScriptComponent，并保留实际用户构造、字段、继承、newTarget、原始异常与注册身份；uuid 默认读取也在 C++。新专项两次 VM 的30个区间与旧实现行为一致，有引擎脚本的区间由28个降到2个，剩余为 Node.addComponent 类型检查。既有1,570个区间、8个触摸包及克隆、Prefab、组合绘制回归通过。新 SDK 的场景图只调整 JSB 导出，不改共享 Component/Web 实现；旧 SDK 和显式更换基类仍保留原构造兼容路径，未豁免其引擎执行。下一步接管完整 Node.addComponent、其余 Component 默认方法和已归因薄壳回调，再接 Native Prefab、Scene/SceneGlobals 及完整 Windows 队列。[职责与复验](native-script-component-constructor.md)

**2026-11-30 公开 Node 克隆已接入 C++ 图与真实用户组件。** 产品提交 `7b610ed0c7` 切换 Native Node 的公开克隆入口，真实用户构造提供唯一的 ScriptComponent 身份；C++ 负责图、配置、引用重映射、挂载和失败退休，JSB 适配用户字段及序列化元数据。子层级暂存引用在入口提交，已有 Native 变更优先；SpriteAtlas 引用改由 Sprite 在 C++ 持有。无 VM 核心、36个克隆区间、50个原构造区间及1,570个既有零引擎脚本区间和8个触摸包已通过专项检查，回退结果以本批检查点为准。尚有脚本引擎基类构造、Canvas 视图回调、Graphics/Mask 默认清理及注册用户 Node 元数据函数执行引擎脚本，不增加零执行豁免。下一步推进这些残留，再接 Native Prefab、Scene/SceneGlobals 及完整 Windows 队列。整帧、稳定性和性能门禁继续开放。[职责与复验](native-script-clone-bridge.md)

**2026-11-30 C++ 节点与内置组件复制核心已完成专项验证。** 产品提交 `43b094d8a0` 将 Node 的 C++ 实例化入口接入私有 NodeCloneContext，原生分配普通 Node 与15种内置组件、复制配置并重映射图内引用，保持未激活状态和 Node 强引用数组。两种配置各50轮无 VM 克隆、19项核心测试、Native 模型压力与完整旧路径 PoC、1,570个既有零引擎脚本区间及8个触摸包、旧 SDK、普通 Release ON、47项 Jest、格式和72字节栈检查通过。当前 JSB 通用克隆入口尚未切换，真实用户构造/字段适配、Scene/SceneGlobals、Prefab 和脚本引擎基类构造继续按依赖推进。本批没有重新签收完整 Windows 队列、ON → OFF → ON 发布回退、性能或整帧目标。[检查点](acceptance/native-2d-20261130/native-node-clone-core-checkpoint.json) · [职责与下一步](native-component-object-model-audit.md#c-节点与内置组件复制核心检查点)

**2026-11-30 默认 Native Component 对象模型已完成 Windows 功能验证。** `b8d8d087a8` 将身份分配移入 C++ 基类构造，普通保有引用的实例、工厂与 ScriptComponent 共用 Node 强引用数组，默认构建不声明 isManagedComponent 或编译旧借用列表。旧后端仅保留在 OFF 编译边界，未增加实例模式状态位。PUBLIC 编译定义统一引擎与调用方布局，真实预处理和冻结编译清单均核验。18 项 ON 核心、9 项 OFF 核心及完整旧路径 PoC、Native 模型/调度集成、100 轮12,800 包装对象压力测试、1,570 个零引擎脚本区间及8 个触摸包区间、旧 SDK、仅组件行为复验、普通 Release ON → OFF → ON、Camera/Canvas、Widget、组合绘制、47 项 Jest、格式和最终 ON 栈检查通过。仅组件配置的一次空日志启动退出仍未确定根因，连续复测通过并保留记录；完整 Windows 稳定性门禁继续开放。Web 未改，未新增脚本导出、智能指针或 C++ 序列化。下一步实现 C++ 节点/内置组件复制核心，再接 Prefab、脚本引擎基类构造和实现隐藏。[检查点](acceptance/native-2d-20261130/native-component-default-model-checkpoint.json) · [对象模型与边界](native-component-object-model-audit.md#默认-native-构造挂载与生命周期检查点)

**2026-11-30 节点生命周期观察关系子项已验收。** `a2555f1335` 将 Batcher 根条目及 Widget/Button TargetLink 从 Component 迁为私有 C++ 弱观察链接，不再占用组件槽位或生成脚本绑定。物理析构在回调前解除链接，支持重定向、自删除及其他观察器删除，并先完成目标事件退订再释放事件处理器；保留已逻辑销毁但仍有外部引用的目标身份。ON/OFF 各100 轮无 VM 核心、17 项原生核心、完整旧路径 PoC、1,570 个零引擎脚本区间及8 个触摸包区间、旧 SDK、仅组件配置、普通 Release 回退、Camera/Canvas、Widget、组合绘制、47 项 Jest、格式和最终 ON 栈检查通过。未改 Web，未新增智能指针或 C++ 序列化。下一步收口默认 Component 构造/挂载及旧绑定边界，移除 isManagedComponent；完整 Windows 队列和整帧最终门禁仍开放。[检查点](acceptance/native-2d-20261130/native-node-lifetime-observers-checkpoint.json) · [职责清单](native-component-object-model-audit.md#节点生命周期观察关系检查点)

**2026-11-30 Mask 自持模板数据子项已验收。** `34263590d0` 移除 Mask 内嵌 Graphics，改为自持模板几何，并与 Graphics 共用私有 C++ GraphicsMesh 提交存储；数据类无组件身份或脚本绑定。源 Graphics 的几何/材质观察在逻辑销毁时解除，旧缓冲区和材质立即退出模板提交。新核心在 ON/OFF 两种配置各50 轮无 VM 通过，16 项核心、完整旧路径 PoC、1,446 个零引擎脚本专项/API 区间、8 个原生触摸包区间、旧 SDK、仅组件输入、普通 Release ON → OFF → ON、组合绘制、Camera/Canvas、Widget、47 项 Jest、格式与最终 ON 栈复验通过。Web 未改，未新增脚本导出、智能指针或 C++ 序列化。继续盘点发现 Batcher 根条目及 Widget/Button TargetLink 仍借用 Component 接收节点失效通知；下一批先迁移这些纯数据观察职责，再统一 Component 构造/挂载、移除 isManagedComponent。完整 Windows 队列、性能、其他平台及整帧最终签收仍待完成。[检查点](acceptance/native-2d-20261130/native-mask-render-ownership-checkpoint.json) · [对象模型清单](native-component-object-model-audit.md)

**2026-11-30 Label 自持渲染数据子项已验收。** `0419088271` 移除 Label 内嵌 Sprite，由 Label 直接持有 RenderEntity、帧/纹理观察引用和提交缓冲区，材质沿用自身 UIRenderer 状态；Sprite 的 Label 专用字形路径同步移除。Node 的 C++ 组件数组接入世界变换失效通知。新增核心在组件 ON/OFF 两种配置各50 轮无 VM 验证，无隐藏 Sprite、变换/锚点、缓存切换、17,000 字形分块、着色、启停及逻辑销毁后的实体/资产释放通过。15 项原生核心、RichText 所有权及保留包装对象压力测试、完整旧路径 PoC、旧 SDK、仅组件输入、普通 Release ON → OFF → ON、Camera/Canvas、Widget、组合绘制和47 项 Jest 通过；1,446 个既有专项/API 区间及8 个原生触摸包区间继续无引擎脚本。未修改 TS 产品实现，未新增脚本导出、智能指针或 C++ 序列化。下一步收口默认 Component 构造/挂载与 isManagedComponent 判断，并继续原生复制/Prefab、脚本基类构造、状态权威和实现隐藏。完整 Windows 队列仍只签收于 `1a53408485`，本批不替代整帧、性能或其他平台门禁。[检查点](acceptance/native-2d-20261130/native-label-render-ownership-checkpoint.json) · [职责与复验](native-input-runtime.md#label-自持渲染数据与-node-变换通知)

**2026-11-30 RichText 原生输入与销毁子项已验收。** `d567457a17` 将 RichText 的触摸监听、命中元数据快照及组件遍历交给 C++，私有绑定仅适配用户回调与属性、代理和异常；同时接管 RichText/Label 的销毁 finally、层级激活 getter 和 UITransform 包围盒包装方法。未修改 TS 产品实现、未新增脚本导出或智能指针。两次 VM 的64 个输入区间、32 个所有权区间及1,350 个相关 API 区间均无引擎脚本；8 个注入原生触摸包仅在有用户处理器时执行用户函数。14 项核心测试、新输入核心 ON/OFF 无 VM、所有权50 轮、两种核心配置各100 轮／12,800 包装对象压力测试、完整旧路径 PoC、旧 SDK、普通 Release ON → OFF → ON、47 项 Jest、格式与栈检查通过。前批8/32 的触摸/销毁残留已清零，历史记录保留。完整 Windows 队列仍签收在 `1a53408485`，整帧最终目标继续开放；下一步收口 Label 内嵌 Sprite 和 managed-component 判断，再推进原生复制/Prefab、脚本基类构造、状态权威及实现隐藏。真实平台输入、Debug/Editor、像素与其他平台门禁未由本专项替代。[检查点](acceptance/native-2d-20261130/native-richtext-input-checkpoint.json) · [复验与限制](native-input-runtime.md#richtext-原生输入与销毁)

**2026-11-30 RichText 内部组件所有权子项已验收。** `b7195e6caf` 将段 UITransform、Label/Sprite 和私有测量 Label 纳入 Node 组件数组，使用裸指针与成对引用，统一 C++ 激活和逻辑销毁；修复首次 JSB 访问覆盖 Native 颜色及旧路径组件数组清理问题。Native ON/仅组件 Native 各32 个专项区间、两种核心配置各50 轮无 VM、100 轮保留包装对象压力测试、12 项核心测试、完整旧路径 PoC、1,350 个零引擎脚本 API 回归区间、普通 Release 回退和47 项 Jest 通过，Web 哈希不变。专项仍有8/32 个区间执行触摸监听/销毁薄壳，零执行门禁未通过；Label 后端、Component 所有权判断、缓存状态权威和完整 Windows 队列仍待推进。[检查点](acceptance/native-2d-20261130/native-richtext-component-ownership-checkpoint.json) · [职责与剩余工作](native-component-object-model-audit.md#richtext-内部组件所有权检查点)

**2026-11-30 Prefab/用户组件构造失败基线已建立。** 在已验收的 `1a53408485` 播放器和同一 SDK 上测量25 项实际操作：注册/匿名/派生用户类、构造错误、Node 克隆、三种 Prefab 策略及 createNode。Native ON 两次 VM 的50 个区间全部仍有引擎脚本，构造零执行门禁明确失败；仅组件50、OFF 25 个区间和普通 Release 的完整行为及用户轨迹一致。残留包括 Component/ScriptInstance、添加脚本组件的类型检查、PrefabInfo、Prefab 包装与 JIT 首次编译及缓存函数。私有缓存只作诊断，每种策略使用新的公开 Prefab，不要求将实现字段保留为脚本 API。下一步按对象模型审计迁移依赖，不能只替换外层函数或排除生成代码。[失败基线](acceptance/native-2d-20261130/native-prefab-script-construction-baseline.json) · [实测范围](native-input-runtime.md#prefab用户组件构造失败基线)

**2026-11-30 公开构造与组件 API 迁移后的完整 Windows 队列已验收。** 使用修复后的产品源码 `1a53408485`、SDK `d478c325…149e08` 和五种当前源码播放器，从第一项完成177 配置、额外普通 Release ON → OFF → ON 回退及12 项无 VM 核心测试。原始日志、播放器/缓存、资源、夹具来源及观察用 SDK 均复核通过，最终行为差异和未解释引擎执行差异为零。沿用既有精确正文、具名兼容配置的0/6惰性缓存规则，本轮记录29 项变化；三组实际查询探针重新证明 OFF 的一次旧脚本查询已由原生 helper 替代，未增加 Native 零脚本豁免。此前43 项后的失败队列仍保留。当前 Windows 队列签收推进到本批源码；接下来按[对象模型审计](native-component-object-model-audit.md)建立构造基线并收口内部组件、原生复制、Prefab/ScriptComponent 构造、状态权威和实现隐藏，整帧最终目标仍未签收。[完整检查点](acceptance/native-2d-20261130/native-frame-runtime-after-source-proxy-checkpoint.json) · [范围与复现](native-input-runtime.md#公开构造与组件-api-迁移后的完整-windows-队列)

**2026-11-30 完整 Windows 队列发现并修复指针输入 Vec2 代理回归。** 保留 `15b1511f16` 的失败队列：前43 项完成，第44 项 pointer-source 在 opaqueState 路径尝试构造 null。旧播放器配新 SDK、新播放器配旧 SDK 均通过，定位到输入回退直接对公开 Vec2 代理调用 V8 GetPrototype。C++ 以私有标记识别自身构造代理，读取声明类的实际父构造；未知代理和父构造覆写交给实际构造，保留冻结返回值的严格写入及原始异常。新增双 VM 的28 个区间无引擎脚本，310 个相关区间继续为零；鼠标、触摸与旧 SDK 输入的行为、API 进入次数和执行形状与既有基线完全一致，无新增计数豁免。普通 Release 回退、三个 C++/头文件格式、栈和40 项 Jest 通过；JSB/Web 产品代码与 SDK 不改。下一步以修复后的五种播放器重新执行177 配置、12 项核心测试和三组查询身份验证，完整 Windows 与整帧总门禁尚未推进。[修复检查点](acceptance/native-2d-20261130/native-pointer-source-proxy-checkpoint.json) · [职责与复现](native-input-runtime.md#指针输入回退与-vec2-构造代理)

**2026-11-30 Graphics 公开 API 与路径依赖检查点。** C++ 接管 Graphics 路径/绘制方法、impl 访问器、延迟后端创建、样式/材质同步、颜色视图、恢复和既有刷新/诊断入口；JSB 只交接原生类型命名空间、DEBUG 常量和诊断引用，Web 不改。保留可选调用、字段重读、fillRect 对公开方法的动态覆写、构造/样式错误及部分状态。双 VM 的320 个专项区间无引擎脚本，同包旧播放器有298 个残留且结果/轨迹一致；相关1,694 个回归区间、Widget 每 VM 1,152 项、Camera/Canvas、旧 SDK 和普通 Release ON → OFF → ON 回退通过。原渲染 API 清单的170 个区间全部无引擎脚本，关闭这一已测清单的零执行门禁；完整公开面和整帧门禁继续开放。格式/栈、类型、40 项 Jest 与 HTML5 哈希通过。下一步重建当前源码的完整 Windows 队列，再推进 Prefab/ScriptComponent 构造、状态权威与实现隐藏。[检查点](acceptance/native-2d-20261130/native-graphics-public-api-checkpoint.json) · [职责与复现](native-input-runtime.md#graphics-公开-api-与路径依赖)

**2026-11-30 Label 公开 API 与 BitmapFont 查询依赖检查点。** C++ 接管 Label 的字体、缓存、颜色/阴影视图、帧/尺寸和材质等入口；JSB 只增加 EDITOR 常量元数据，Web 不改。真实字体查询还需要的 BitmapFont spriteFrame/fontSize 访问器同时下沉。保留动态覆写、nullish/真值差异、字段重读、原始异常和部分写入。两次 VM 的398 个专项区间无引擎脚本，同包旧播放器有396 个残留且结果/轨迹一致；相关1,296 个回归区间、Widget 每 VM 1,152 项、Camera/Canvas、旧 SDK 和普通 Release ON → OFF → ON 回退通过。原170 区间清单的残留由46 降至32，全部属于 Graphics；原型清单零脚本成员只作诊断，不签收实现隐藏。格式/栈、类型、40 项 Jest 与 HTML5 哈希通过。完整 Windows 队列仍签收于 `9357765e80`，下一批推进 Graphics，整帧门禁继续开放。[检查点](acceptance/native-2d-20261130/native-label-public-api-checkpoint.json) · [职责与复现](native-input-runtime.md#label-公开-api-与-bitmapfont-查询依赖)

**2026-11-30 下一轮构建前的 PoC 空间清理。** 在2,585 个旧运行目录中按保留副本的文件名、大小与 SHA-256 校验，删除17,917 个重复 DLL，释放28.57 GiB，可用空间恢复到150.03 GiB。逐项复核删除日志、41 个 DLL 参考副本及选定的播放器和 SDK 哈希；构建缓存、资源、基线快照和验收日志保留。旧临时播放器再次运行前需要从保留参考目录恢复 DLL。本次维护不改变整帧验收状态，后续大批构建前继续检查空间。[清理记录](acceptance/native-2d-20261130/native-poc-build-cleanup.json)

**2026-11-30 Sprite 公开访问器与图集/材质检查点。** C++ 接管 Sprite 的13 组属性访问器、图集选帧、材质同步及保留的刷新入口；JSB 只交接编译常量、事件枚举和诊断引用，Web 不改。保留 Math 方法选择、钳制、后端参数重读、nullish/真值差异、用户覆写、原始异常与部分写入。两次 VM 的320 个专项区间无引擎脚本，同包旧播放器有302 个残留且结果/轨迹一致；相关976 个回归区间、Widget 每 VM 1,152 项、Camera/Canvas、普通 Release 行为及旧 SDK 兼容通过。原170 区间清单中 Sprite 残留清零，总残留从102 降至46，仍属于 Label/Graphics；四个旧生命周期方法仍可在 Sprite 原型上看到，未据此关闭实现隐藏。完整 Windows 队列仍签收于 `9357765e80`，下一批推进 Label 与 Graphics。[检查点](acceptance/native-2d-20261130/native-sprite-public-api-checkpoint.json) · [职责与复现](native-input-runtime.md#sprite-公开访问器与图集材质)

**2026-11-30 公开 Vec2 构造依赖检查点。** C++ 接管公开 Vec2/v2 构造、clone 和既有 set 初始化，跳过默认空 ValueType 构造并保留动态父构造、派生/newTarget、字段求值和原始错误；JSB 只交接声明、描述符和注册表，Web 不改。修复 UI 数学视图对公开构造代理的父类型读取。两次 VM 的140 个专项区间及836 个相关回归区间无引擎脚本；同包旧播放器有136 个专项残留，四配置结果与顺序一致。Widget 每 VM 1,152 项、Camera/Canvas、普通 Release 行为、格式/栈、类型、40 项 Jest 与 HTML5 哈希通过。原公开 API 的102/170 个残留区间仍存在，但其中实际 Vec2/ValueType 构造函数已消除；下一步接管 Sprite 访问器、填充与图集操作。完整 Windows 队列签收仍对应 `9357765e80`，其余数学 API、组件 API 和整帧门禁继续开放。[检查点](acceptance/native-2d-20261130/native-vec2-constructor-checkpoint.json) · [职责与复现](native-input-runtime.md#公开-vec2-构造依赖)

**2026-11-30 公开渲染组件 API 的失败基线已建立。** 使用已验收产品源码 `9357765e80` 和同一 SDK，实际调用 Sprite、Label、Graphics、RichText、Mask 的85 项操作；两次 VM 的170 个区间中102 个仍执行引擎脚本，公开 API 零执行门禁明确失败。旧播放器106/170、仅组件110/170、OFF 85/85 个区间执行引擎脚本，四组操作结果和顺序一致。入口原型检查仅作诊断，不作为执行证明。下一批依次接管调用中实际构造的 Vec2/ValueType、Sprite 访问器与图集选择、Label 字体/缓存/阴影辅助方法、Graphics 路径与 impl 获取；保持用户覆写、原始异常和参数顺序，并继续扩展真实 API 覆盖。[失败基线](acceptance/native-2d-20261130/native-renderer-public-api-baseline.json)

**2026-11-30 2D 恢复后的完整 Windows 队列与普通 Release 回退已验收。** 产品源码 `9357765e80`、新 Native SDK `f19f4f40…97a2ecb` 在独立目录完成177 配置、额外普通 Release ON → OFF → ON 回退，以及12 项当前源码无 VM 核心测试。逐项复核播放器、编译缓存、SDK/项目资源、原始日志及测试来源；最终行为差异与未解释的引擎执行差异均为零。沿用原有26 项精确正文冷缓存0/6 变化记录，并以三组实际运行重新证明 OFF 查询辅助函数由 C++ 替代一次旧脚本查询，未增加 Native 零脚本豁免。Windows 队列签收推进到本批源码；整帧最终目标仍未签收，下一步接管剩余组件公开 API，再继续 Prefab/ScriptComponent 构造、状态权威、内部隐藏及平台门禁。[完整核验](acceptance/native-2d-20261130/native-frame-runtime-cohort-checkpoint.json) · [范围与复现](native-input-runtime.md#2d-恢复后的完整-windows-队列)

**2026-11-30 2D 组件恢复检查点。** C++ 接管 Sprite、Label、Graphics、RichText 和 UIRenderer 的恢复函数及默认颜色、字体、帧与 Label 字符缓存纹理辅助逻辑；Mask 沿用 UIRenderer 的材质恢复。JSB 只增加原型描述符、原声明及依赖类型元数据，不实现 C++ serialize/deserialize，不修改 Web。真实恢复、挂载、克隆及 getter/方法覆写、原始异常、super 与字符串转换共93 项操作，在两次 VM 的186 个区间内无引擎脚本；同包旧播放器182 个区间执行引擎脚本，行为和轨迹一致。相关 API 与原生操作846 个区间亦为零；Widget 每 VM 1,152 项数值用例及 Camera/Canvas、渲染与组合组件通过。普通 Release 同包 ON → OFF → ON 只验证行为回退，逐函数零执行使用带探针播放器验证；对象提交两组各610 个区间仍保留既有6 个残留。C++ 格式、栈、类型检查、8 套／40 项 Jest 与 HTML5 哈希通过。完整177 配置队列的既有签收仍对应 `60cd699861`，本批不据此更新整帧总签收；继续推进其余组件 API、Prefab/ScriptComponent 构造、状态权威、内部隐藏及平台门禁。[检查点](acceptance/native-2d-20261130/native-renderer-restoration-checkpoint.json) · [职责与复现](native-input-runtime.md#2d-组件恢复挂载与字符串字段)

**2026-11-29 下一轮构建前的 PoC 空间清理。** 删除旧临时运行目录中的 16,523 个同名、同大小、同 SHA-256 重复 DLL，以及历史构建中的 3,138 个对象文件，共释放约 31.64 GiB，可用空间恢复到约 150 GiB。当前构建缓存、SDK、资源、播放器和验收日志保留；逐项复核删除日志、DLL 参考副本及 ON/OFF 基线与本批 SDK 哈希。旧临时播放器再次直接运行时须恢复 DLL，历史构建会重新生成对象文件。后续大批构建继续先检查空间；本次维护不改变整帧验收状态。[清理记录](acceptance/native-2d-20261129/native-poc-build-cleanup-after-cohort.json)

**2026-11-29 当前源码完整 Windows 队列与普通 Release 回退已验收。** 以 `60cd699861` 的产品源码重建五种播放器，在独立目录完成177种配置和普通 Release ON → OFF → ON 回退；Root/加载、阴影/Bloom/后处理/几何、输入与事件、场景/调度、资源/组件、窗口/UI、整帧采样、Camera/Canvas 等既有行为与旧基线一致，12个当前源码无 VM 核心测试通过。核对播放器/缓存、原始日志、资源、观察用 SDK 和项目包指纹。覆盖差异仅有具名兼容工况中同一精确正文的数学视图冷缓存0/6次变化，以及此前已实现的 NativeLegacyNodeQueries 在 OFF portableConstruct 中替代一次脚本查询；三组运行时探测证明新 helper 为原生函数、旧播放器配新旧 SDK 都为脚本函数，依赖组件结果一致。正常 Native 零脚本要求不放宽。此处签收当前 Windows 队列和普通 Release 回退，不代表所有引擎 API 或整帧最终目标；其余默认渲染器恢复、Prefab/ScriptComponent 构造、UI/Root/注册表状态权威、实现隐藏、DEBUG/Editor与其他平台仍待完成。[完整核验](acceptance/native-2d-20261129/native-frame-runtime-cohort-checkpoint.json) · [范围与复现](native-input-runtime.md#当前源码完整-windows-队列与普通-release-回退)

**2026-11-29 完整 Windows 队列恢复与 Color 克隆构造身份修复。** 已按历史播放器/SDK 配对建立独立的177配置队列、普通 Release 回退任务和恢复点；五种播放器构建完成，12 个无 VM 核心测试通过。初次队列前30配置通过且行为与基线一致，第31项对象提交发现 Color.clone 仍持有公开代理之前的声明构造器，动态父构造的 new.target 身份错误。C++ 改为持有公开 Color 代理，与 Rect 已有实现一致。修复后普通/属性覆写两组对象提交各610 个区间通过，样本与旧成功基线完全一致，Color/Rect 动态父构造区间无引擎脚本；Color122、Camera110、组件恢复76 个区间继续无引擎脚本。JSB/Web 未改。三个既有覆写/资产 URL 路径每组仍有6个引擎脚本区间，明确保留，不视为整帧通过。须按修复后的源码重建播放器并重新运行完整队列及普通 Release 回退；本次未签收完整 Windows 或整帧门禁。[修复记录](acceptance/native-2d-20261129/native-color-clone-target-checkpoint.json)

**2026-11-29 Native Node 壳层错误与冻结视图检查点。** 核对既有 NativeEventScope 合同并保留旧版本失败日志：脚本起源的同步层级调用应抛回调用者，原生起源操作交给错误报告器。旧 Widget 夹具的“仅报告”断言已修正，旧、新播放器均通过完整夹具，关闭此前 `legacyShellFrozenView` 门禁。C++ 同时移除壳层对 TS failureCallback 的依赖，直接转交原始 V8 错误；修复只读 length 写入报告后仍留下异常，以及清理 getter 的 Symbol/超大 BigInt 被标量转换改变的问题。覆盖部分状态与视图恢复、父引用发布、原生宿主报告、报告器重入/原始错误和双 VM。新增58 个错误区间、既有714 个 API 区间，以及 Widget 原生操作26 个区间均无引擎脚本，后者 API 进入也为0；旧 SDK、OFF 转换和 Camera/Canvas 通过。产品 C++ 与测试头文件格式通过，TS/JSB/Web 未改，构建与 Jest/类型证据按源码和产物指纹继承。下一步重新建立当前源码的完整 Windows 队列与普通 Release 回退，再推进未完成的组件恢复、Prefab/ScriptComponent 构造、状态权威与内部隐藏；整帧门禁仍未签收。[核验记录](acceptance/native-2d-20261129/native-node-shell-errors-checkpoint.json) · [职责与复现](native-input-runtime.md#native-node-壳层错误与冻结视图检查点)

**2026-11-29 Native Camera 坐标转换检查点。** C++ 接管 Camera 四个坐标转换入口及渲染相机的向量、射线、矩阵缓冲区适配，同时接管默认 Ray 工厂/type、Vec3/Mat4 静态 set、Node.getWorldPosition、UITransform 两种空间转换和实际依赖的 View.getVisibleSize。JSB 仅增加声明、描述符和私有引用，Web 实现与产物不变。保留动态方法/getter 查找、输出身份、部分写入与原始异常、共享临时向量重入，以及 Size 构造重载和动态父构造。三配置各62 项操作结果与旧播放器运行同一 SDK 一致；Native 双 VM 124 个新区间及既有590 个区间均无引擎脚本，共714 个。旧 SDK 绑定、Widget 1152 项、Camera/Canvas/复合渲染、40 项 Jest、类型和两文件格式检查通过，独立检查转换处理函数与分派器的 MSVC 栈分配。下一步覆盖其他默认渲染器恢复、Prefab/ScriptComponent 构造及剩余数学和内部引用；旧壳层冻结视图、完整 Windows 队列、普通 Release 回退、DEBUG/其他平台和整帧门禁继续开放。[核验记录](acceptance/native-2d-20261129/native-camera-coordinate-checkpoint.json) · [职责与复现](native-input-runtime.md#native-camera-坐标转换检查点)

**2026-11-29 Native Camera 特殊视图与 Rect 构造检查点。** C++ 接管 Camera 缓存视图、visibility 的有符号表示、可选 Native 接收者、属性恢复、目标纹理事件和真实渲染相机创建后的 postProcess 交接；薄壳在首次定义不可重配置属性时选择 Native 描述符，保留共享 getter/setter 身份。接管公开 Rect 构造/工厂、set/equals 与 Color.toUint32，维持原声明、类型注册、派生/newTarget/动态父构造及反序列化身份；屏幕适配同步支持构造代理。Native 双 VM 110 个新区间、原恢复76 个、对象图48 个及既有356 个区间均无引擎脚本，合计590 个，上一批 Camera/Canvas 克隆的两个残留关闭。旧播放器配同一新 SDK 仍有106 个专项残留；ON/OFF/仅组件配置保留行为对照，全部关闭配置验证共同数学 API 与对象图回退。Widget 1152、Camera/Canvas/复合渲染、旧 SDK、40 项 Jest、类型、两文件格式及 Web 字节检查通过。下一步接管 Camera 坐标转换等其余 API、其他默认渲染器恢复及数学/内部引用；旧壳层冻结视图、完整 Windows 队列、普通 Release 回退和整帧门禁继续开放。[核验记录](acceptance/native-2d-20261129/native-camera-special-views-checkpoint.json) · [职责与复现](native-input-runtime.md#native-camera-特殊视图与-rect-构造检查点)

**2026-11-29 Native Node 组件恢复与挂载检查点。** C++ 接管组件快照/暂存、共同前缀与重排、挂载校验、生命周期钩子登记、失败回滚、嵌套恢复事务及可写视图；同时接管 Native 类型查询/继承边界、默认 Node 克隆、Vec3/Quat/Size.set 和 Node 两个私有字段访问器。私有元数据入口同步返回安装结果，JSB 仅选择返回的函数，序列化职责不变，Web 不改。Native 双 VM 76 个恢复区间中74 个无引擎脚本，通用对象图48 个区间全部通过，包含原先两个 Node 残留；既有356 个区间仍通过，合计478 个。新增 Camera/Canvas 克隆的两个区间仍执行 Camera 薄壳及 Rect/Color 方法，门禁失败。修复本批原生分派中出现的 Prefab 栈溢出，保留失败播放器/同包校准；原 Button/Toggle Prefab、12 层 Node、GC、Widget 1152、Camera/Canvas 渲染、旧 SDK、40 项 Jest、类型与两文件格式检查通过。额外旧壳层夹具的冻结子节点视图检查在当前及旧播放器/旧 SDK 上均失败，单独列入完整队列未通过项。下一步接管 Camera 特殊视图及其 Rect/Color 依赖，再处理其他渲染器恢复、Prefab/脚本构造和完整队列；整帧目标继续开放。[核验记录](acceptance/native-2d-20261129/native-node-component-restore-checkpoint.json) · [职责与复现](native-input-runtime.md#native-node-组件恢复与挂载检查点)

**2026-11-29 Native 通用运行时对象图克隆检查点。** C++ 接管普通对象与 CCClass 的通用克隆、循环/共享引用、ValueType 复用、数组/类型化数组、引用筛选和既有子节点投影；JSB 只登记原声明与类型元数据，不实现 serialize/deserialize，Web 不改。Windows Release ON、OFF、仅组件开启的24 项操作结果、getter/Proxy 轨迹及异常状态一致，保留原共享清理表的非重入行为。Native 双 VM 的48 个对象图区间中46 个无引擎脚本；真实 Node 克隆的两个区间仍执行 readComponents/mountComponent/commitComponents 等 JSB 挂载桥接，门禁继续失败。此前 EventHandler 通用克隆的两个残留已消除，构造专项24 个区间全部无引擎脚本；连同既有回归共402 个通过区间。旧播放器配合同一新 SDK 仍执行通用克隆 TS，旧 SDK 绑定、Widget、Camera/Canvas、40 项 Jest、类型、格式及 Web 字节检查通过。下一步接管 Node 组件恢复和挂载桥接，再检查默认 Node/Prefab 钩子；实际 DEBUG、普通 Release 回退、完整 Windows 队列和整帧目标仍开放。[核验记录](acceptance/native-2d-20261129/native-object-graph-clone-checkpoint.json) · [职责与复现](native-input-runtime.md#native-通用运行时对象图克隆检查点)

**2026-11-29 Native EventHandler 构造检查点。** Native 模块替换统一所有 EventHandler 导入，薄壳沿用原声明/序列化元数据，C++ 接管五字段构造和派发辅助方法。公开类、Component.EventHandler、类注册及静态 instanceof 身份一致；不再仅在 Button 声明处安装事件方法，后续绑定保持已安装函数和用户覆写。三配置验证派生/Reflect newTarget、继承 setter、严格写入及部分状态、原始异常、无 super 的基类语义、序列化/克隆身份和 GC；回退声明与未改动的 Web 源码逐字节对齐。原解析夹具双 VM 46 个区间全部无引擎脚本，旧 ON 配合同一新 SDK 仍保留两个构造残留。构造专项22 个区间、其他286 个既有区间通过，合计354 个；另将通用 cc.instantiate(EventHandler) 纳入测量后发现两个通用 CCClass 克隆区间仍执行 TS，单独保留失败，不新增专用克隆捷径。旧 SDK 绑定、Widget、Camera/Canvas、39 项 Jest、类型、格式和 Web 字节检查通过。下一步接管通用运行时对象图克隆；完整控件、发布回退、全队列及整帧门禁仍开放。[核验记录](acceptance/native-2d-20261129/native-event-handler-constructor-checkpoint.json) · [职责与复现](native-input-runtime.md#native-eventhandler-构造检查点)

**2026-11-29 Native 公开查询与有效性检查点。** 四个公开类查询和 isValid 经 Native 专用出口接入 C++，同步公开/legacy 命名空间身份；共享工具、对象实现和 Web 不改。C++ 以原声明函数为代理目标接管调用和构造，保留函数名、length、自有属性描述符、原型和构造返回规则，避免 V8 普通 Native 函数额外引入 caller/arguments。三配置验证状态、getter/Proxy、匿名类名正则、原始异常、真实销毁标记及函数元数据一致。Native 双 VM 86 个查询区间无引擎脚本，解析区间从36/46 提升为44/46；旧 ON 配合同一新 SDK 仍保留10 个解析残留，当前只剩2 个 EventHandler 构造残留。既有200 个区间、旧 SDK 绑定、Widget、Camera/Canvas、38 项 Jest、类型、格式及 Web 字节检查通过。临时 ID 过滤另做强制策略检查，不代表实际 DEBUG/Editor 已验收。下一步接管 EventHandler 构造；完整注册表写入/内部 lexical 引用、控件、发布回退、全队列与整帧门禁保持开放。[核验记录](acceptance/native-2d-20261129/native-public-class-query-checkpoint.json) · [职责与复现](native-input-runtime.md#native-公开查询与有效性检查点)

**2026-11-29 Native 控件事件动态解析检查点。** C++ EventHandler 派发不再绕过生成器、名称/ID 转换与动态 isValid/类注册表；接管现有辅助方法和属性，按 TS 原顺序执行用户覆写、getter、查询、参数复制及 handler.apply。JSB 只补充原类型和函数身份元数据，Web 不改。三个配置 23 项操作的结果/访问轨迹相同，包含实际 Button、构造器 getter 链、可调用 Proxy、列表修改和原始异常；旧 ON 配合同一新 SDK 仍在生成器覆写断言失败。Native 双 VM 46 个解析区间中36 个无引擎脚本，另外10 个实际执行用户覆写主动调用的旧公开 isValid/类查询或 EventHandler 构造，保持零脚本门禁失败，不作为用户代码豁免。此前200 个 Color/控件/指针区间继续无引擎脚本；旧 SDK 常规绑定、Widget、Camera/Canvas、37 项 Jest、类型、格式及 Web 字节检查通过。下一步下沉公开查询/有效性工具与 EventHandler 构造，完整控件、发布回退、Windows 全队列及整帧门禁仍开放。[核验记录](acceptance/native-2d-20261129/native-control-event-resolver-checkpoint.json) · [职责与复现](native-input-runtime.md#native-控件事件动态解析检查点)

**2026-11-29 公开 Native Color 构造检查点。** Native 专用数学出口接入 C++ 的公开 Color 构造器与 color 工厂，复用原 Color 原型、静态声明和类注册；薄壳只登记元数据，不改共享 Color、ValueType 或 Web 数学模块。C++ 接管 HEX 解析与已有 Color.set 的重复 `_data` getter 语义，保留重载、newTarget、动态父构造器、严格字段写入、用户覆写和原始异常。三配置结果一致，Native 双 VM 122 个 Color 区间、40 个控件 API 区间和38 个指针区间无引擎脚本；旧 ON 播放器配合同一新 SDK 仍执行两个 ValueType/Color 构造区间，当前均消除。Widget、Camera/Canvas、复合渲染、37 项 Jest、类型、格式和实际 Web 字节检查通过。其他数学 API、内部直接引用的 lexical 构造、序列化事件解析覆写、普通 Release 回退、完整 Windows 队列与整帧门禁继续开放。[核验记录](acceptance/native-2d-20261129/native-color-constructor-checkpoint.json) · [职责与复现](native-input-runtime.md#公开-native-color-构造检查点)

**2026-11-29 Native 回退组件查询与销毁检查点。** 修复上述输入检查点暴露的 OFF Sprite-first 销毁异常：Node 销毁期间旧组件数组仍保留已销毁对象，后续 Button 重置状态曾查询到字段已清空的 Sprite。无 Native Director 的配置现在由 C++ 执行已有 first/all 查询，跳过 DESTROYED 匹配项；不改变禁用、销毁回调顺序。JSB 只交接声明描述符和配置，复用私有元数据入口，不新增公开类型或查询算法。三个配置均通过两种挂载顺序、销毁回调内查询和原有指针/子节点/公开绑定回归；查询顺序、sealed 匹配和原始异常身份另行验证。旧 OFF 播放器配合同一新 SDK 仍失败，建立修复校准。Native 双 VM 52 个子节点/指针区间仍无引擎脚本；Color 两个构造残留继续开放。Widget、Camera/Canvas、复合渲染、类型、Jest 与四个 C++ 文件格式检查通过，Web 重建字节相同。该销毁缺陷门禁关闭，完整销毁零执行、普通 Release 回退、完整 Windows 队列、OS/控件像素和整帧目标仍未签收。[核验记录](acceptance/native-2d-20261129/native-legacy-component-query-checkpoint.json) · [职责与复现](native-input-runtime.md#native-回退组件查询与销毁检查点)

**2026-11-29 原生子节点顺序与实际 JSB 输入交接检查点。** C++ Node 统一发布子节点视图后，按同一原生列表派发容器与脚本监听器；修复 targetOff、重新启用顺序、原始异常传播及抛错后的取消占位顺序。默认 Native Node 构造路径也启用此通知，MaskGraphics 的原生创建和脚本视图回归通过。真实 JSB ScriptProcessor 与 Native 默认路由完成鼠标订阅下的触摸交接、Button 启停、脚本事件保留、恢复、越界与取消；空序列化列表不再构造事件参数，用户覆写静态 emitEvents 仍可执行。三个配置状态一致，Native 双 VM 共 52 个子节点/指针区间无引擎脚本；纯内置输入的 VM API 进入也为零。修复旧回退的渲染器引用适配，Web 包字节未变。OFF 的 Sprite 先于 Button 销毁仍发生 TypeError，完整销毁、普通 Release 回退、OS/像素和完整 Windows 队列继续开放，本批及整帧目标未签收。[核验记录](acceptance/native-2d-20261129/native-toggle-child-pointer-checkpoint.json) · [职责与后续](native-input-runtime.md#原生子节点顺序与实际-jsb-指针交接检查点)

**PoC 构建空间清理。** 按用户要求清理旧临时运行目录中与保留快照同名、同大小且 SHA-256 相同的 DLL，删除 47,776 个重复文件，释放 74.39 GiB，清理结束时可用 80.01 GiB。保留 CMake 缓存、正式快照、SDK、资源、可执行文件及日志，逐路径和保留文件哈希复核通过。[清理记录](acceptance/native-2d-20261129/native-poc-build-cleanup.json)

**PoC 空间复查。** 2026-11-29 本轮额外删除7,667 个重复 DLL，释放12.22 GiB，结束时可用80.04 GiB；全部删除路径及41 个保留参照文件哈希复核通过，累计释放86.61 GiB。[后续清理记录](acceptance/native-2d-20261129/native-poc-build-cleanup-followup.json)

**下一轮构建前清理（2026-11-29）。** 按用户要求先完成空间清理，再继续 Native 实现与复测。本次删除16,031 个与保留参照哈希相同的旧运行 DLL，以及44,042 个历史 `.obj` 文件，共释放71.56 GiB，结束时可用144.20 GiB。历史对象仅来自 CMake 缓存及对象写入时间均早于11月25日的构建目录；当前构建缓存、生成源码、SDK、资源、可执行文件、库、PDB 和验收日志保留。60,073 个删除路径已逐项复核，当前三配置播放器与 Native/Web SDK 基线哈希保持一致。旧运行目录再次启动前需恢复 DLL；历史构建重新使用时会重编译已清理的对象。后续每轮构建先检查空间，低于80 GiB 时先清理，优先恢复至150 GiB；只清理确认可重建的历史产物和重复运行副本，保留基线与当前构建所需文件。[本轮清理记录](acceptance/native-2d-20261129/native-poc-build-cleanup-next-round.json)

**2026-11-29 Button / Toggle / ToggleContainer 直接绑定检查点。** 三个公开类型在 Native Director 开启时直接选择 C++ 对象；C++ 统一构造边界拒绝脚本继承，三份 JSB 薄壳只适配声明、原型和序列化元数据。颜色视图、Node API 转发与序列化用户事件派发由 C++ 完成，不导出颜色存储或回调实现类，也不增加 `_native` 门面。Windows Release 的 ON、OFF、仅组件开启共 80 个 API 区间、Prefab 反序列化/克隆、异常身份/恢复和 Native 双 VM/GC 均通过，行为一致；Native 的 40 个区间中 38 个无引擎脚本，另两个保留实际 `new Color` 的 TS 构造，不予豁免。Widget 1152 项、Camera/Canvas、三个无 VM 核心、类型检查、两组 UI Jest 和五文件 C++ 格式检查通过。真实指针路由交接、混合子节点监听顺序、完整事件解析覆写、控件像素、完整配置和整帧目标仍未签收。[核验记录](acceptance/native-2d-20261129/native-button-bindings-checkpoint.json) · [职责与后续](native-input-runtime.md#native-buttontoggle-直接绑定检查点)

**2026-11-29 Native Toggle 依赖与 Button 颜色存储检查点。** C++ Toggle 继承 Button，ToggleContainer 继承 Component，完成原生单选约束、标记节点激活、启停与子节点变化处理。实际 TS Toggle/ToggleContainer 源码的五组状态与事件顺序对照通过；Button 使用独立引用计数颜色存储，过渡持续读取当前目标颜色，并验证存储在组件销毁后仍可由持有者安全访问。三个 Release 核心测试及九个 C++ 文件的仓库格式检查通过；Web 与脚本导出未改。下一步同时接入三个类型的直接绑定与薄壳，保持脚本不可继承 Native 组件；真实序列化回调、脚本子节点监听器顺序、当前完整 Windows 配置与整帧目标仍未签收。[核验记录](acceptance/native-2d-20261129/native-toggle-core-checkpoint.json) · [职责与后续](native-input-runtime.md#native-toggle-依赖与-button-颜色存储检查点)

**2026-11-29 Native Button 共享输入登记检查点。** C++ 控件合并 Node 输入登记，默认节点路由与适配处理器按需交接，独立原生处理器保持原登记。真实 Camera 的无 VM 测试通过手势/派发中交接、触摸声明、悬停、取消、暂停恢复、队列模拟鼠标/触摸点击及服务和节点释放；四项既有核心回归及五文件格式检查通过。实际 JSB 处理器、OS 前端、公开绑定/薄壳、用户脚本事件、像素和完整配置仍待验证，第八十八批与整帧目标保持未通过。[核验记录](acceptance/native-2d-20261129/native-button-input-checkpoint.json) · [职责与后续](native-input-runtime.md#native-button-共享指针登记检查点)

**2026-11-29 Native Button 核心（第八十八批，实施中）。** UI 控件中仍存在 TS 生命周期和输入响应，已开始迁移这一阶段 2/4/5 缺口。新增 C++ Button 对象、状态/过渡、节点事件响应及点击顺序，复用原生组件数组与调度；无 VM 核心、事件、Widget 数值和 Root 池回归及十一个 C++/头文件格式检查通过。尚未选择公开 Native Button，平台指针登记、JSB 薄壳/序列化、实际脚本回调、完整 API/像素与当前 Windows 配置仍待完成。其余现行 UI 控件及依赖顺序已重新列出，不以当前窄场景代替全部 UI 验收。第八十七批剩余 Root/VM 等门禁及整帧目标继续保持未通过。[核心核验](acceptance/native-2d-20261129/native-button-core-checkpoint.json) · [UI 依赖与后续](native-input-runtime.md#第八十八批native-button-对象状态与节点事件核心实施中)

**2026-11-29 Pool/Root API 五配置检查点。** 同一新 SDK 和上述当前源码五种播放器完成十个 API 专项，共 50 种配置。Native ON 的两个 VM 共 408 个 API 区间及四个维护区间无引擎 TS；OFF 与仅组件开启各 202 个区间校准真实 TS 回退，普通 Release 验证行为。Native 专属 FFI 两项操作仍完整验收；关闭配置仅在测试资源副本暴露原对象，不添加正式接口。当前源码池 API 矩阵已补齐；Root 其他服务、混合创建/VM 销毁、DEBUG/其他平台与内部隐藏仍待完成。Button 等尚为 TS 的 UI 控件继续列入阶段 2/4/5，不能据当前回归签收整帧目标。[核验记录](acceptance/native-2d-20261129/native-pool-runtime-matrix-checkpoint.json) · [职责与复现](native-input-runtime.md#当前源码的-poolroot-api-五配置矩阵)

**2026-11-29 当前源码与新 SDK 的 Windows 回归检查点。** 第八十七批 Native 源码 `75c5572e21` 的五种 Release 播放器与新 SDK 完成原有 177 种配置、普通 Release ON → OFF → ON 回退、四项原生核心检查及十个 C++/头文件格式门禁。历史播放器使用各自配套的原 SDK，三个当前资源包仅替换 SDK；行为、像素和脚本执行记录逐项核对，保留已知缓存首次初始化与 SDK 位置偏移的严格校准。此项补齐当前源码的继承 Windows 配置和同包回退证据；完整池 API 多配置矩阵、Root 其他服务、混合创建及 VM 销毁、DEBUG/其他平台、内部隐藏和整帧默认推广仍待完成，第八十七批与整帧目标保持未通过。[核验记录](acceptance/native-2d-20261129/native-root-runtime-cohort-checkpoint.json) · [职责与复现](native-input-runtime.md#当前源码与新-sdk-的-windows-回归检查点)

**2026-11-29 Root 原生池与工厂（第八十七批，实施中）。** 默认 Model 和五类光源、原生维护顺序及普通池默认销毁/登记已接入 C++。有效原生 Model/Light 子类的用户构造器也已使用按构造器键区分的 C++ 池，保留 10/4 批次、部分失败、同键重入、Proxy、初始化/归还顺序和 constructor getter 次数；用户工厂的 34 个区间在两个 VM 中无引擎 TS，Root/工厂/实例循环可回收。模型默认薄壳构造由已识别 SDK 的 Native 构造适配执行，保留绑定实际缓存选择。默认工厂、维护、无 VM 核心及七个 C++ 文件格式通过，JSB/Web、序列化和公开类型未改。默认构造器缓存、已测原型变更与池别名另有 78 个区间通过，默认工厂/用户工厂/缩容共 118 个区间复测通过；本轮五个 C++ 文件格式及相机/光照像素通过。正常 Native Root 的两张 VM 回退池表已移除；新增状态与缺池路径、既有工厂/维护及两种初始化共 392 个区间无引擎 TS。非法工厂返回值兼容、混合创建、其他池操作、完整发布及支持门禁尚未签收，本批和整帧目标保持未通过。[默认工厂](acceptance/native-2d-20261129/native-root-factory-checkpoint.json) · [缩容](acceptance/native-2d-20261129/native-root-shrink-checkpoint.json) · [池生命周期](acceptance/native-2d-20261129/native-pool-lifecycle-checkpoint.json) · [用户工厂检查点](acceptance/native-2d-20261129/native-root-user-factory-checkpoint.json) · [构造器缓存与池别名](acceptance/native-2d-20261129/native-root-factory-mutation-checkpoint.json) · [25 组池 API 配置与回退](acceptance/native-2d-20261129/native-root-pool-rollback-checkpoint.json) · [场景移除顺序](acceptance/native-2d-20261129/native-root-detach-checkpoint.json) · [移除 Native Root VM 池表](acceptance/native-2d-20261129/native-root-pool-state-checkpoint.json) · [普通 Pool 分配与归还](acceptance/native-2d-20261129/native-pool-operations-checkpoint.json) · [Pool 缩容、析构与维护适配](acceptance/native-2d-20261129/native-pool-shrink-checkpoint.json) · [Pool Native 构造入口](acceptance/native-2d-20261129/native-pool-constructor-checkpoint.json)

**2026-11-29 Root 原生强引用（第八十六批，已验收）。** `Root` 采用现有原生引用计数对象模型，Director 以裸指针及显式 `addRef/release` 持有当前 Root；重复赋值、替换和 `shutdown` 在 C++ 中完成。正常单例的 `_root` 改为私有 Native 视图，绑定仅保留脚本实例身份及元数据，不新增脚本导出或 JSB 算法。Root 销毁时不再清除其他存活实例的当前指针；临时实例销毁后恢复 Director 持有的 Root。无 VM 核心测试、六种 Root 专项、既有 171 种 Windows 配置、相机像素、发布回退、六个 C++ 文件格式与栈门禁通过。仅对关闭/未知 SDK 绘制配置中已知缓存函数的 0/6 次首次初始化保留原值后归一化；正常 Native 零脚本门禁不变。最后相机配置复制 DLL 时遇到磁盘空间耗尽，保留日志与基线、清理相同临时副本后仅续跑该配置和回退，完整核验 177 种配置通过。Root 的其他管理状态和完整创建链路仍需迁移，整帧目标未签收。[本批验收](acceptance/native-2d-20261129/native-root-owner.json) · [职责与验证范围](native-input-runtime.md#第八十六批root-原生强引用)

**2026-11-29 Director 加载状态权威（第八十五批，已验收）。** 正常 Native 单例的 `_loadingScene` 从脚本数据字段迁到 `cc::Director` 的 UTF-16 字符串，原字段仅提供私有 Native 访问视图，不新增脚本导出或 JSB 算法。场景名包含空字符、代理码元时仍无损；非字符串的内部写入拒绝且保持旧值。加载事件、成功/失败/同步异常的既有顺序不变，`shutdown` 清空状态。无 VM 状态/清理与既有事件核心测试、六种状态专项和 165 种继承配置、相机像素、发布 ON → OFF → ON 回退、四个 C++ 文件格式及栈门禁均通过。只归一化可变的绝对启动帧号，保留逐 VM 分组、GC 帧间隔和完整函数记录；普通 Release 不声明未观测的零脚本。四类加载诊断区间仍执行引擎日志脚本；Root 生命周期、管线状态与内部隐藏继续推进，整帧目标和默认推广未签收。[本批验收](acceptance/native-2d-20261129/native-director-state.json) · [职责与验证范围](native-input-runtime.md#第八十五批director-加载状态权威)

**2026-11-29 真实 FXAA/FSR GPU 与原生几何缓存（第八十二批，已验收）。** 用当前引擎 CLI 导出 fxaa-hq1/fsr1 真实资源，原生场景 Model 在 Forward 阶段绘制网格，验证 Forward、FXAA、半分辨率 FSR 和 HDR+FXAA+FSR 链；未使用或实现 SpriteRenderer/ModelRenderer 组件。两个实际 PointLight 的裁剪/队列路径揭示 Frustum/Plane 的缓存 getter 残留，现已由 C++ 接管缓存、底层 buffer 及 float/int 视图。普通和未知 loader 各两个 VM、每个 VM 52 个区间无引擎脚本，缓存/转换/异常及复制访问器、用户覆写、字段元数据替换均有对照。12 种专项、148 组继承配置、三个相机组合、普通 Release ON → OFF → ON、三个 C++ 文件格式及栈门禁通过；普通 Release 只签收像素与行为，不声明未观测的零脚本。专项输出命名冲突及两个继承配置漏观测均已修复、补跑并保留原日志。C++ 私有登记在绑定时保存原字段描述符，不增加脚本导出、JSB 算法或智能指针，Web 不变。实际局部光着色、阴影/反射、Bloom、状态权威与内部隐藏仍待完成。[本批验收](acceptance/native-2d-20261129/native-builtin-post-gpu.json) · [职责与验证范围](native-input-runtime.md#第八十二批真实后处理-gpu-与原生几何缓存)

**2026-11-29 后处理绘制与独立 UI Camera 常量（第八十一批，已验收）。** C++ 接管 ToneMapping/颜色分级、FXAA 和 FSR 两阶段绘制 helper，保留原始 getter、枚举、参数、写入及异常顺序。真实 HDR 验证发现原 Native 在将 UI 节点移到独立队列时丢失 Camera 常量；本批在实际 UI 节点补充常量，并覆盖直接 addDraw2D。真实 RGBA16F、启用 CC_USE_FLOAT_OUTPUT1 的着色器及 Sprite 256 → 0 → 256 通过；旧播放器明确复现 4096 红色像素的失败。54 组精确对照通过，普通与未知 loader 各两个 VM、每个 VM 150 个区间无引擎脚本。10 种专项、146 组继承配置、三个相机组合、普通 Release ON → OFF → ON、C++ 格式与栈门禁通过；未变的 TS/JSB/Web 构建检查按源码与产物指纹明确继承。JSB、Web 和导出不改。真实 FXAA/FSR GPU 资源、局部光照/阴影/反射、Bloom、状态权威及整帧默认启用仍待完成。[本批验收](acceptance/native-2d-20261129/native-builtin-post-draw.json) · [职责与验证范围](native-input-runtime.md#第八十一批后处理绘制与-ui-camera-常量)

**2026-11-29 光照裁剪几何依赖与颜色覆写修复（本批已验收）。** C++ 接管 Sphere 赋值/字段、Vec3 点积/距离/长度及矩阵变换、AABB 静态/实例变换、sphere/AABB-plane/frustum 检测，清除上一批非空光照裁剪的 14/15 个脚本函数残留。普通与未知 loader 各两个 VM、每个 VM 90 个区间均无引擎脚本；107 组向量输入、矩阵 getter/转换/部分写入、96 组分类和 96 组包围盒变换与原实现对照通过。修复聚光阴影 Color 初始化绕过原型 setter 的问题，保留旧播放器的失败校准。几何选择增加完整 SDK 字节/脚本身份及方法正文门禁，未知 SDK、数学函数/getter 保留原调用，探测不执行用户 getter/toString。10 种专项、144 组继承配置、三个相机配置、发布回退、类型/Jest/Native/HTML5/Web 同指纹及 C++ 格式与栈门禁均通过。Web 不改，JSB 只加能力字段。完整几何 API、真实局部光/阴影/反射 GPU 配置、后处理绘制、内部状态与隐藏、整帧及默认启用仍未签收。[本批验收](acceptance/native-2d-20261129/native-builtin-geometry.json) · [职责与验证范围](native-input-runtime.md#第八十批光照裁剪几何依赖与颜色覆写修复)

**2026-11-29 Forward 提交、光照队列与后处理状态（本批已验收）。** C++ 接管 Forward setup、viewport/clear、主光源与透明队列、单通道/MSAA 和多通道构建、光照列表及聚光阴影队列、平面反射资源编排，以及 ToneMapping/FXAA/FSR setup 的状态和回调顺序。RenderScene.mainLight 的原 JSB getter 转发也已下沉，薄壳只交接描述符。真实默认 Forward 相机选择 DEFAULT|UI_2D，可用 Sprite/效果资源下像素为 256 → 0 → 256，三个绘制区间无引擎脚本；本配置无局部光源、HDR/MSAA 关闭。专项两个 VM 各 77 个区间，75 个零引擎脚本，两项非空光照裁剪准确记录几何辅助函数，未予豁免。七种专项配置、142 组继承配置、三个相机配置、发布回退、类型/Jest/Native/HTML5/Web 同指纹与 C++ 格式及栈门禁均通过。下一步仍须迁移几何依赖、级联阴影、反射实际提交、后处理绘制 helper 和 Bloom setup，并补充枚举默认参数及 Color 原型覆写对照；完整管线、整帧、内部隐藏与默认启用不签收。[本批验收](acceptance/native-2d-20261129/native-builtin-forward.json) · [职责与验证范围](native-input-runtime.md#第七十九批forward-提交光照队列与后处理状态)

**2026-11-29 Simple 实际绘制、Forward 编排与 UI 提交（本批已验收）。** C++ 接管 `_buildSimplePipeline` 的真实 pass/viewport/target/queue/scene 提交、`_buildForwardPipeline` 的排序和 pass.setup 调用顺序、内置 UI pass 及既有 Native 管线回调。效果资源就绪后恢复真实默认 Builtin Simple 管线，Sprite 颜色变化对应离屏有效像素 256 → 0 → 256；普通配置两个 VM 各 24 个区间无引擎脚本，并保留未知模块、旧播放器和关闭配置正校准。JSB 只增加身份/描述符/能力元数据，C++ 使用原有 Native 格式配置，独立渲染处理函数继续满足 MSVC 栈门禁。七种专项配置、140 组继承配置、三个 Camera/Canvas 配置、发布回退、类型/Jest/Native/HTML5 构建与 Web 同指纹均通过。下一步仍为 Forward/后处理各 pass.setup 及光照/反射依赖，完整管线、整帧、内部隐藏和默认推广不签收。[本批验收](acceptance/native-2d-20261129/native-builtin-render.json) · [职责与验收范围](native-input-runtime.md#第七十八批simple-实际绘制与-forward-提交流程)

**2026-11-29 内置管线相机配置与窗口资源调整（本批已验收）。** C++ 接管 settings 选择、pass 列表/稳定排序、相机字段计算、各内置 pass 的 configCamera，以及窗口/MSAA/阴影/Bloom/颜色分级资源调整。保留真实枚举和构造器身份、动态 Math、重复 getter、原始逻辑运算结果、描述对象和用户 pass 回调。正常配置两个 VM 各 63 个区间中 62 个无引擎脚本，包含真实 Camera/RenderWindow 配置及实际 Native pipeline 的七项资源登记；明确保留的断言失败格式化区间继续作为正校准。未知内置模块或 loader 保留原调用，公开 assert 的 Native 入口保持动态后端及参数展开。138 组继承回归、相机像素、Release 回退及 MSVC 栈大小门禁已通过；完整 pass setup/绘制、效果就绪画面、整帧、内部隐藏和默认推广均未签收。[本批验收](acceptance/native-2d-20261129/native-builtin-camera.json) · [职责与下一步](native-input-runtime.md#第七十七批内置相机配置与窗口资源调整)

**2026-11-28 内置管线配置、材质初始化与数学视图下沉（本批已验收）。** C++ 接管已识别 Builtin builder 的 setup 控制、配置计算和材质初始化，以及实际依赖的 Vec2.set 和六种 Native 数学对象的缓冲区字段访问。保留原 Native 渲染入口的 InstancedBuffer/PipelineStateManager 绑定，JSB 仅补充身份、描述符和命名空间选择。当前真实 Director 构建区间已无引擎脚本，但该场景因 tone mapping effect 尚未就绪而提前返回；另用就绪夹具执行 forward/simple 两分支并核对顺序、异常和迭代器关闭，不能据此签收实际相机配置和完整渲染通道。已知模块以完整字节指纹、实际脚本 ID 和函数范围识别，未知版本、字节码和用户 builder 保留原调用。下一步迁移 `_setupCameraConfigs`、尺寸与相机配置依赖，再逐个迁移真正执行的 pass builder；整帧、内部隐藏和默认推广继续保持未通过。[本批验收](acceptance/native-2d-20261128/native-builtin-control.json) · [职责与验证范围](native-input-runtime.md#第七十六批内置管线初始化与数学视图)

**2026-11-28 管线构建控制、resize 与状态通知下沉。** C++ 接管 Director.buildRenderPipeline 的阶段组织、Root 管线状态通知、窗口 resize 派发/默认资源调整及 editor settings 私有状态。保留 getter/Math/迭代器、失败后的队列恢复、重入、真实 Function.call 与回调顺序；格式能力检查使用与打包器折叠结果一致的常量元数据。普通/getter 各两个 VM，每个 VM 36 个区间中 35 个无引擎脚本，含真实 Root 状态通知；真实 Director 构建仍可见资源包 builtin-pipeline 回调及 Vec2/管线视图/格式辅助函数，完整构建零脚本未签收。134 组继承回归、相机/Release 回退、Web/类型/Jest/原有 C++ 格式见[本批记录](acceptance/native-2d-20261128/native-pipeline-build.json)。下一步继续内置 builder 和实际依赖，不能将资源包内置代码当作用户脚本例外。[职责与剩余执行](native-input-runtime.md#第七十五批管线构建控制resize-与状态通知)

**2026-11-28 当前压缩布局初始化下沉。** C++ 使用原生 zlib 解码，并复现旧解码器的逻辑长度、实际 backing buffer 容量和默认不校验 Adler 的行为。514 组无 VM 差分中，473 组输出字节、长度及容量一致；41 组非法输入保留原错误路径。普通/getter 各两个 VM，每个 VM 525 个区间中 476 个无引擎脚本，包含真实压缩管线 init；其余 49 个为非法输入及自定义环境回退，不签收这些路径。TS/JSB/Web 源码和 bundle 字节均不变；四个 C++/头文件按原有样式验收。132 组继承回归、相机与 Release 回退见[本批记录](acceptance/native-2d-20261128/native-pipeline-decode.json)。继续接管 Director builder、窗口 resize 与 Root 管线通知，并清除错误/覆写路径的引擎脚本；完整管线、整帧和默认推广门禁保持未通过。[解码职责与兼容边界](native-input-runtime.md#第七十四批压缩布局解码)

**2026-11-28 管线服务入口与模块私有状态下沉。** C++ 接管 builder 注册/回退查询、init/destroy、pass/subpass/phase 查询及 phase 名称补全。渲染模块保存在各服务工厂的私有 VM 状态中，失败初始化不覆盖旧值，destroy 保留原有模块槽位语义；函数释放后状态一起回收。JSB 只补充身份、命名空间 getter 元数据和导出选择，保留原 TS 回退算法，Web 不改。当前专项覆盖普通/getter 各两次 VM、真实启动 init 和 24 个隔离区间；23 个隔离区间无非 main.js 脚本。真实启动和默认压缩区间仍进入旧解码器，完整管线与整帧门禁不签收。完整回归验收见[本批记录](acceptance/native-2d-20261128/native-pipeline-services.json)。下一批先移植压缩布局解码，再接管 Director 的 builder 驱动与窗口 resize 派发。[职责与顺序](native-input-runtime.md#第七十三批管线服务入口与模块私有状态)

**2026-11-28 当前管线创建与安装区间零引擎脚本。** C++ 接管 Root.setRenderPipeline、自定义管线工厂、Batcher 取得/回退适配，以及 debug/log 的原生入口和无日志后端。当前 Windows/V8/richtext/DebugMode.NONE 配置中，真实 Director.init、真实 setRenderPipeline 和 18 个 API/错误区间在普通/getter 各两个 VM 均无引擎脚本。保留 Function.call、字符串转换、原始结果、动态后端和参数展开；工厂最后值保活、替换释放以及实例适配器循环回收经过实测。诊断模式选择与其他诊断 API 仍在精确还原共享源码的 Native-only 快照中，不签收全部模式。128 组继承回归、相机像素、Release 回退、格式/类型/Web 与日志测试见[本批验收](acceptance/native-2d-20261128/native-pipeline-setup.json)。后续继续管线 builder/init/destroy、诊断模式与完整 Root/状态权威，整帧默认推广仍未通过。[职责与边界](native-input-runtime.md#第七十二批管线创建安装与诊断入口)

**2026-11-28 当前 Windows 2D 配置的完整 Director.init 零引擎脚本。** C++ 接管 Widget INIT 入口、动态图集启动及 enabled 访问、只读管线模块 getter 的原生读取和已识别内置适配层的画布宽高 getter。普通/getter 各两个 VM 中，完整实际 Director.init 无非 main.js 脚本；用户画布覆写仍执行，未知适配层 getter 变体保留原调用并产生正校准。JSB 只增加身份元数据与 Native-only 回退/导出选择，不改共享/Web 源码，无新增导出或智能指针，C++ 按原有格式检查。125 组继承回归、三配置相机、Release 回退和回收/兼容检查见[本批验收](acceptance/native-2d-20261128/native-director-startup.json)。实际 setRenderPipeline 同步采样仍执行五个已定位函数：自定义管线工厂、Root/Batcher 包装及 debug/空后端；下一批继续这条创建路径。该结果只签收当前配置的 Director 初始化阶段，完整启动、管线、内部隐藏和整帧默认推广仍未通过。[职责与门禁](native-input-runtime.md#第七十一批director-初始化启动残留)

**2026-11-28 Root 构造、初始化及查询依赖下沉。** C++ 接管 Root `_ctor`/initialize、dataPoolManager/pipelineEvent 视图、设备 getter、Settings.querySettings 及私有管线事件 on/once 适配。保留原 PipelineEventProcessor 原型、真实 super/newTarget、可选 DataPoolManager、动态 Map、字段写入和查询/异常顺序；没有新增内部类导出，JSB 只补充身份元数据，Web 不改。普通/getter 各两个 VM 的 31 个区间（含两个真实启动调用）无引擎脚本，getter、字段 setter 改变 lexical super 原型的负例及修复、临时父构造器和事件循环回收均纳入验收。123 组继承回归、三配置相机、Release 回退及格式/类型/Web 检查见[本批验收](acceptance/native-2d-20261128/native-root-initialization.json)。本次零脚本结论限定于当前 richtext 配置的 Root 区间；完整 Root API/状态、可选骨骼数据池、管线创建、动态图集/Widget 启动监听仍待迁移，整帧与默认推广保持未通过。[职责与边界](native-input-runtime.md#第七十批root-构造初始化与查询依赖)

**2026-11-28 Director 初始化与管线监听登记下沉。** C++ 接管实际启动的 `Director.init` 编排和 `setupRenderPipelineBuilder`，保留重置、Scheduler 登记、Root 创建/初始化、实时系统数组遍历及 INIT 事件顺序。JSB 仅增加两个导入与身份元数据，Web 不改。普通/getter 各两个 VM、前一播放器配新包、当前播放器配旧包和两个关闭配置验证实际属性读取、短路、回调参数及异常前的部分状态。真实启动区间仍记录到 Root、设备、设置和管线引擎脚本，不据此签收启动零脚本。完整回归、发布回退与格式结果见[本批验收](acceptance/native-2d-20261128/native-director-initialization.json)；后续继续 Root 构造/初始化及渲染管线，整帧和默认推广门禁保持未通过。[职责与测试边界](native-input-runtime.md#第六十九批director-初始化与管线监听登记)

**2026-11-28 Director 单例与 IDGenerator.global 启动构造下沉。** Native 启动时直接选择 C++ 构造，组件调度器模块仅交接私有类型/函数身份，Director 不再先创建 TS 实例作为模板；公开构造器复用类型上的私有缓存，保持单例、静态成员和 constructor 身份。全局生成器沿用相同初始化函数及实例，不替换或回拨计数。普通/getter 各两次 VM 的两个实际模块构造区间均无引擎脚本，初始化容器已完整建立；旧播放器同包校准保留真实旧构造执行。只签收这两个构造区间，模块求值、类型/静态元数据与序列化仍属薄壳边界。119 组继承回归、三配置相机、Release 回退及格式/类型/Web 检查纳入验收；完整运行 API、状态权威、加载/渲染管线和整帧推广继续迁移。[职责与启动验收](native-input-runtime.md#第六十八批director-单例与全局生成器启动构造)

**2026-11-28 Director 运行时构造与默认内部初始化下沉。** C++ 处理实际 super/newTarget、全部字段、组件调度器及 invoker/iterator 兼容状态、激活器和独立 Scheduler，构造完成时状态已就绪。普通/getter 各两次 VM、17 个区间中 16 个无引擎脚本；显式 Function.prototype.call 覆写保留原调用及五个已归因的 legacy 函数。修复了临时 invoker 父构造器通过 V8 initial_map 保留派生类的情况，保留堆路径负例并在最终播放器重查回收；诊断探针未提交。Native 导出选择保持公开类型、静态单例及五个命名空间类型，未新增内部类导出。原单例启动仍由 legacy 模块创建，非单例运行 API 和全部状态权威继续迁移；整帧与默认推广未通过。[构造、回收及验收](native-input-runtime.md#第六十七批director-运行时构造与内部初始化)

**2026-11-28 System 与 IDGenerator 运行时构造下沉。** Native 专用导出选择 C++ 构造代理；System 三个默认字段以及 IDGenerator 的实际 Math.random、数值/Int32 转换和前缀写入由 C++ 执行。保留派生/newTarget、原型/静态身份、getter/setter、异常原值及部分写入。普通/getter 各两次 VM、38 个区间均无引擎脚本，旧包/旧播放器及两个关闭配置有独立对照。共享源码与 Web 不改，两个 legacy 文件保持原源码的字节相同快照，JSB 只交接类型和选择导出。IDGenerator.global 仍由 legacy 模块在启动时初始化，保留原实例及计数，不签收启动零脚本或完整状态权威。115 组继承回归、三配置相机、Release 回退及格式/类型/Web 校验纳入本批；后续继续原生启动初始化、Director 构造、加载/渲染管线和内部隐藏。[职责与验收](native-input-runtime.md#第六十六批system-与-idgenerator-运行时构造)

**2026-11-28 Node active 的规范绑定直调。** C++ 以现有内部方法表登记 setActive，规范 Node/Scene 接收者直接调用 Node::setActive；实际方法/getter 覆写和借用接收者继续按原路径调用。没有新增绑定或 JSB 改动。触摸禁用的 BeforeCallEntered 在两个 VM 均由 123 降至 122，行为及脚本执行范围不变，未据此宣称 CPU/分配/GC 性能改善。普通/getter/前一播放器各两次 VM、关闭配置、14 组受影响回归（含三配置 Camera/Canvas）、普通 Release 回退和一个 C++ 文件格式检查通过；上一批完整基线明确继承。下一批继续公开构造与初始化、加载和渲染管线，整帧及默认推广仍未通过。[职责、计数与验收](native-input-runtime.md#第六十五批node-active-规范绑定直调)

**2026-11-28 场景切换中的事件、激活与运行视图下沉。** C++ 接管 Director 单例事件接口及监听回调分派、ScriptComponent 激活/销毁分派、internalOnDestroy 默认视图、Node parent/prefab/sibling-index 视图，以及窗口强制刷新标志。用户生命周期和事件回调仍按原顺序、接收者、实际 getter/覆写及原始异常调用。普通/getter 各两次 VM 的专项覆盖 20 个区间；继承场景专项的 27 个区间中，18 个无引擎脚本，剩余九项仅有已归因的序列化准备或诊断。JSB 仅增加身份元数据与 Native 导出选择，框架快照保留原有窗口遍历/builder 算法；Web 不改，三个 C++ 文件按原有配置校验。完整渲染管线、公开构造、资产权威状态、内部隐藏和整帧/默认推广继续设门禁。[职责与验收](native-input-runtime.md#第六十四批场景事件激活分派与运行视图)

**2026-11-28 场景入口、加载回调与批量创建控制下沉。** C++ 接管即时/帧末切换、loadScene/preloadScene 的入口和完成回调编排，以及 Scene._load 的运行控制、Node/Scene 批量创建和变换同步。Prefab/反序列化准备、待恢复组件提交仍由现有 JSB 函数执行，未将序列化算法迁入 C++。普通/getter 各两次 VM、27 个区间中 16 个无非 main.js 脚本；其余十一项按源码指纹归因，真实切换覆盖用户组件生命周期、延迟交付/取消和回收。当前仍观测到组件激活/销毁转发、Director 事件包装、parent/prefab/sibling-index 视图及窗口强制刷新，不能签收完整场景零脚本。三个 JSB 文件仅增加身份元数据，Web 不改，一个 C++ 文件通过原有格式校验。下一批优先清除这些真实切换残留，再继续构造、加载管线和渲染初始化；整帧与默认推广保持未通过。[职责与实际残留](native-input-runtime.md#第六十三批场景入口加载回调与批量创建控制)

**2026-11-28 Director 系统登记、运行控制与常驻节点公开接口下沉。** C++ 接管单例系统登记/解除登记、查询和调度器替换，状态访问器、暂停/恢复/启动/停止、purge/reset/end 以及常驻节点公开登记/查询也复用原生服务。保留实际方法/getter/find/迭代器、重复读取、部分写入与原始异常，默认控制箭头函数继续禁止构造。普通/getter 各两次 VM、36 个区间均无非 main.js 脚本；新旧包及两个关闭配置有行为对照。JSB 仅补充已有入口的描述符和身份元数据，Web 不改，一个 C++ 文件通过原有格式校验。Director 构造、场景加载/切换包装、渲染管线、诊断、状态所有权及内部隐藏继续迁移，整帧与默认推广保持未通过。[职责与后续门禁](native-input-runtime.md#第六十二批director-系统登记运行控制与常驻节点公开接口)

**2026-11-28 System 默认接口、目标 ID 与系统回调下沉。** C++ 接管 System 的 id/priority、空方法和优先级比较，Scheduler.enableForTarget 继续使用同一个模块私有 IDGenerator，getNewId 的递增、转换及实际 toString 也由 C++ 执行。系统 update/postUpdate 直接使用现有原生事件作用域，显式单例 Director.tick 不再执行 JSB 调用包装，并修正旧原生桥对 getter 抛出 Symbol 的损失。普通/getter 各两次 VM、27 个区间均无非 main.js 脚本；新旧包及关闭配置有独立校准。Native-only legacy 模块仅追加私有身份登记元数据，未增加导出或改动原算法；Web 不改，三个 C++ 文件通过原有格式校验。公开 System/IDGenerator 构造、诊断、状态所有权、完整整帧与默认推广仍待完成。[职责、对照及后续](native-input-runtime.md#第六十一批system-默认接口目标-id-与系统回调)

**2026-11-28 Scheduler 公开调度、组件定时器登记与回调派发下沉。** C++ 接管调度/取消、启停/查询、时间缩放和 update 包装，组件定时器登记也直接使用原生实现；到期后通过现有原生事件作用域调用实际用户方法，不再执行定时回调的 TS 包装。保留参数重载、真实 getter/全局函数/覆写、回调顺序、原始异常及 GC。普通/getter 各两次 VM、30 个区间均无非 main.js 脚本，新旧播放器/包和两个关闭配置有行为对照。JSB 只补充已有初始化入口的身份元数据；三个 C++ 文件通过 native/.clang-format / clang-format 12.0.1，Web 产物不变。诊断格式化、静态目标 ID 生成、完整状态所有权及其他场景/资源路径继续迁移，整帧与默认推广保持未通过。[职责、对照及剩余门禁](native-input-runtime.md#第六十批scheduler-公开调度组件定时器登记与回调派发)

**2026-11-28 Scheduler 默认构造与 Node 公共销毁下沉。** Native 专用 Scheduler 导出选择 C++ 构造代理，默认 System 字段、Scheduler 声明写入/初始化及字典创建不再执行 TS；保留派生/newTarget、动态父构造器、原始异常和部分状态。Node.destroy/_destroyImmediate/destroyAllChildren 直接调用原有 C++ 销毁服务，保持结果、重复请求、子节点数量快照及变更异常。普通/getter 各两次 VM、20 个区间均无非 main.js 脚本，前批清理专项 23 个区间也全部为零。JSB 只补充元数据与导出选择；Native-only 模块映射使用原共享 Scheduler 源码的精确 legacy 快照供旧播放器和关闭配置回退，Web 与共享源码未改。两个 C++ 文件通过原有格式检查；完整 Scheduler API、场景准备、其他组件清理、URL 管线、状态所有权及整帧/默认推广继续迁移。[构造、回退与验收](native-input-runtime.md#第五十九批scheduler-默认构造与-node-公共销毁)

**2026-11-28 purge 调度器与 UIRenderer/Sprite 预清理下沉。** C++ 接管当前调度器包装身份、getScheduler/_scheduler 查询与赋值、规范 ensureNativeScheduler 的内部调用及 unscheduleAll/unscheduleAllWithMinPriority，purge 的调度器部分不再经过 TS 场景适配器。UIRenderer 的颜色/材质释放、Sprite 的父类/材质/finally 清理改由 C++ 执行，复用既有原生 fill-center 服务。普通/getter 各两次 VM、23 个区间中 21 个无非 main.js 脚本；上批 purge 与混合 Sprite 提交残留也已清除，旧包装与组件可回收。JSB 仅补充元数据，没有新增导出，Web 未改，两个 C++ 文件通过原有格式检查。Scheduler 构造、Node 公共 destroy 包装、场景加载、其他组件清理、URL 管线及 Native 状态所有权继续迁移，整帧/默认推广未通过。[职责、身份、异常与验收](native-input-runtime.md#第五十八批purge-调度器与-uirenderersprite-预清理)

**2026-11-28 常驻节点引用遍历与场景资产转移下沉。** C++ 接管组件/子节点资产收集、重复引用平衡、场景依赖与常驻依赖转移，以及 AssetManager.releaseAll。Director 的常驻节点场景通知、资产转移、登记/解除登记和 purge 释放部分直接调用私有 C++ 服务；当前发布包默认安装的旧加载器释放设置包装也在 C++ 执行，保留真实覆写。普通/getter 各两次 VM、20 个区间中 16 个无非 main.js 脚本，真实 ScriptComponent/原生 Sprite 的场景迁移、异常部分登记及回收有对照证据。JSB 只补充实例描述符与既有服务身份，三个 C++/头文件通过原有格式检查，Web 未改。场景加载、purge 调度器包装、混合销毁、资产所有权和 URL 管线继续迁移，整帧/默认推广未通过。[职责、残留与验收](native-input-runtime.md#第五十七批常驻节点引用遍历与场景资产转移)

**2026-11-28 资源释放队列、引用检查及查询依赖下沉。** C++ 接管 ReleaseManager 的默认排队/批量释放/递归释放和循环引用检查，Cache 的增删清理/枚举查找及 Bundle/Config 查询；内部规范 next-tick/RAF 回调也直接在 C++ 执行。普通/getter 各两次 VM、45/46 个区间，除四个命名 URL 管线范围外均无非 main.js 脚本，真实帧队列在 Director 暂停时完成释放，资源与回调可回收。JSB 仅交接已有服务、描述符和方法身份，未新增类型/入口/算法，Web 与序列化未改，C++ 使用 native/.clang-format / clang-format 12.0.1。完整 URL 管线、场景/常驻节点释放遍历、释放管理器原生所有权及 EDITOR 路径继续迁移；整帧和默认推广未通过。[职责、门禁与后续](native-input-runtime.md#第五十六批资源释放队列引用检查及查询依赖)

**2026-11-28 通用 CCObject 提交与默认字段清理下沉。** C++ 接管 _destroyImmediate 的钩子/原生清理/字段清理/标志顺序，并复用已有类属性和每构造器规则缓存处理通用 _destruct；原生 deferred 的 immediate 回调也直接在 C++ 完成。真实资产提交发现的 SpriteFrame/SpriteAtlas 预清理和 BitmapFont 释放包装一并接管。普通/getter 各两次 VM、305 个区间，仅自定义父 .apply 与命名 URL 转换保留脚本；九类真实资产的基类销毁、回收、原始错误、重入及覆写纳入验收。JSB 只增加身份元数据，Web/序列化未改，C++ 按原有格式校验。EDITOR、非 JIT、诊断与完整资产生命周期仍未签收，整帧和默认推广继续未通过。[职责、验收与后续](native-input-runtime.md#第五十五批通用-ccobject-提交与默认字段清理)

**2026-11-28 图像同步、纹理传输与资产销毁请求下沉。** C++ 接管 ImageAsset 数据识别/读写/尺寸/reset/同步/销毁包装、纹理上传与 mipmap 加载适配、依赖查询/移除及 Asset 原始 URL/引用计数包装。不可配置的 _nativeAsset 在薄壳首次定义时选择 C++ 访问器，描述符不变。通用默认 destroy 请求和旧 TextureBase 保存的默认调用接入当前原生队列，Root.batcher2D 也使用 C++，修复旧纹理脚本队列保留引用的问题。269 个观测区间保留自定义 .apply、命名 URL 转换和通用字段清理的残留证据；前一播放器明确复现旧纹理保留，当前播放器提交后可回收。JSB 只交接身份与选择访问器，Web/序列化未改，三个 C++/头文件按原有格式校验。完整资产销毁提交、加载、自动释放管理、整帧和默认推广仍未通过。[职责、对照与后续](native-input-runtime.md#第五十四批图像同步纹理传输与资产销毁请求)

**2026-11-28 2D 资产构造链、纹理缓存与材质通知下沉。** C++ 接管 11 类资产的默认父构造链、纹理/采样器/hash 缓存及通知、SceneAsset 场景缓存、Material 的懒 passes/onLoaded 和 MaterialInstance 的重建/销毁转发；Renderer 默认空重建方法也在 C++。RenderTexture、LabelAtlas 等继承路径通过真实对象验证。JSB 只扩展已有元数据协议，没有新增类型或入口，序列化与 Web 保持原实现。普通/getter 各两次 VM、224 个区间仅两个显式自定义 .apply 回退有引擎脚本；旧包/旧播放器、回收、三配置绘制及普通 Release 回退纳入验收。图像同步、资产其他 API、加载与销毁、内部隐藏、整帧和默认推广继续未通过。[逐类范围、验收与后续](native-input-runtime.md#第五十三批2d-资产构造链缓存与材质通知)

**2026-11-28 Asset/Material/MaterialInstance 默认初始化下沉。** 三个既有类型的默认 _ctor、Asset 回调表创建及材质/实例的字段和监听初始化改由私有 C++ 执行，冷 getMaterialInstance 不再执行这四段脚本。JSB 仅交接原型、描述符、工具身份和可选初始化标志，不新增公开类型或绑定入口，Web 未改。自定义父构造器 .apply/访问器继续保留原 Arguments 对象与异常语义，因此该特殊回退仍执行原构造函数，完整资产构造门禁不签收。普通/getter 各两次 VM 的 174 个区间及旧包/旧播放器、回收、部分失败和 Windows 回退纳入验收。[职责、验收与下一步](native-input-runtime.md#第五十二批assetmaterialmaterialinstance-默认初始化)

**2026-11-28 材质数组代理、公开材质 API 与 pass 缓存下沉。** C++ 接管共享/实例数组视图、defineProperty/deleteProperty、实例别名所有权维护、五个公开材质方法及两个数组属性，并刷新 Material 的 pass 缓存。JSB 只交接原型描述符、原弱表及旧包兼容引用，沿用初始化协议，没有新增玩家类型或内部入口；Web 未改。默认路径的 165 个观测范围仅冷创建 MaterialInstance 留有资产构造脚本。数组生命周期、公开 API、旧包/旧播放器与回退按独立门禁验收；完整资产构造、旧参数警告、EDITOR、完整材质 API、整帧及默认推广继续保留未通过状态。[职责、验收与下一步](native-input-runtime.md#第五十一批材质数组代理与公开材质-api)

**2026-11-28 UIRenderer 基类与材质槽维护下沉。** C++ 接管基类首次初始化，以及材质槽绑定/同步/释放和 MaterialInstance.parent/owner 访问器。JSB 仅交接弱表、原函数和描述符；基类使用独立 baseRenderer 可选字段，避免旧播放器误用既有子类协议。开启/getter 各两次 VM，每次 132 个区间全部无引擎脚本；前批 116/89/77/30 个首次包装与值/构造区间也全部无引擎脚本。材质数组代理、完整公开 API、资产构造/加载、Widget 和专有清理等仍待迁移，不能据此签收完整组件初始化或整帧。native-ui-materials.ts 仅由 JSB 引用，Web 产物指纹保持一致，C++ 按原有样式检查。[别名、失败与验收](native-input-runtime.md#第五十批uirenderer-基类与材质槽维护)

**2026-11-28 Sprite 构造与 fillCenter 视图下沉。** C++ 接管独立 Sprite 构造、WeakSet 去重/失败状态、借用后端赋值、帧引用访问器、fillCenter 的绑定/缓存/释放快照，并复用已有实体、颜色和组件状态服务。JSB 仅扩展既有元数据包，无新增导出，Web 未改。开启/getter 各两次 VM，每次 116 个区间中 115 个无引擎脚本，首次包装只剩 UIRenderer 基类材质初始化。旧播放器/旧包保留原路径，存活未加载组件的重启/退出和缓存访问器回收纳入验收。后续继续材质视图、Widget、专有清理、排序开启及内部隐藏，整帧与默认推广仍未通过。C++ 遵循原有格式。[去重、缓存与验收](native-input-runtime.md#第四十九批sprite-构造与-fillcenter-视图)

**2026-11-28 Label/Graphics/Mask 初始化与实体兼容视图下沉。** C++ 接管三个组件的通用/专有初始化、既有 RenderEntity 兼容视图与共享缓冲区初始化，并接管 UIRenderer 颜色访问器。没有给脚本新增内部类型；RenderEntity 只按既有原型建立兼容对象，运行实体仍属于 C++ 组件，JSB 仅交接元数据，Web 未改。开启/getter 各两次 VM，每次 89 个区间中 87 个无引擎脚本，残留缩至 UIRenderer 基类材质初始化和 Sprite 独立构造。当前签收构建关闭 USE_SORTING_2D，开启排序的实际 getDefaultPriority 路径未签收；实际 Reflect.construct 覆盖继续执行。下一批继续这两个初始化残留、Widget、材质视图和专有清理，整帧/内部隐藏/默认推广保持未通过。C++ 改动遵循原有格式。[实体、布局与验收](native-input-runtime.md#第四十八批渲染组件初始化与实体兼容视图)

**2026-11-28 渲染器颜色视图与 Sprite 后端代理下沉。** C++ 接管颜色视图创建、弱绑定、同步/发布、TypedArray 代理与缓存方法、销毁快照及解绑；Sprite 的独立后端方法表接入既有原生转发器，真实组件颜色访问也不再经过 TS 包装。JSB 仅交接已有弱表、写方法集合、原函数与类型描述符，Web 未改。开启/getter 各两次 VM，每次 34 个区间全部无引擎脚本；存活 Sprite/颜色视图的重启和退出、断开后的缓存方法及引用回收纳入验收。五个渲染组件的专有构造、RenderEntity 与材质视图仍有 TS，下一批继续这些初始化和专有清理；整帧与默认推广保持未通过。一个 C++ 文件按原有样式检查。[职责、代理语义与验收](native-input-runtime.md#第四十七批渲染器颜色视图与-sprite-后端代理)

**2026-11-28 Camera/RichText 首次包装与值操作下沉。** C++ 接管这两个组件的专有初始化及默认 Color/Rect 工厂，并接管 Color 通道、set/clone/fromUint32 和 Rect.clone；实际父构造、方法选择、字段访问器、异常及严格原始值/null receiver 保留。JSB 仅在已有元数据包补充类、基类和描述符，没有新增导出，Web 未改。开启/getter 各两次 VM，每次 77 个区间中 72 个无引擎脚本；五个渲染组件首次初始化仍有 TS。原用户 new Color/new Rect 构造、完整数学 API、渲染组件的颜色/材质视图与 RenderEntity/Widget 初始化继续迁移，不能据此签收全部值类型或组件初始化。一个 C++ 文件按原有样式检查，整帧与默认推广保持未通过。[职责、严格 receiver 与验收](native-input-runtime.md#第四十六批camerarichtext-首次包装与值操作)

**2026-11-28 内置组件通用构造与后端代理下沉。** 既有私有 C++ 服务接管通用组件 `_ctor`、后端方法代理及 UIOpacity 状态视图，Canvas/RenderRoot2D 不再执行空初始化脚本。JSB 只在既有长度 5 的元数据包补充初始化函数和代理配置，无新增类型或绑定接口，Web 未改。专项覆盖首次包装、借用后端、真实方法 apply/定义器覆盖、异常、GC 和两次 VM；Camera、UIRenderer、Sprite、Label、Graphics、Mask、RichText 的首次包装仍有 TS 初始化，逐项保留残留记录。下一批迁移颜色/材质视图和渲染组件专有初始化，再迁移专有清理；不得据此签收全部组件构造或整帧。改动 C++ 文件遵循 native/.clang-format / clang-format 12.0.1。[职责、回退与验收](native-input-runtime.md#第四十五批内置组件通用构造与后端代理)

**2026-11-28 Component 默认字段清理与规则缓存下沉。** C++ 在 Component.prototype 接管默认 _destruct，生成并缓存原生字段规则，保留字符串/引用/标量分类、类属性覆盖、缺失属性继承、用户缓存和原始错误；不再通过 Function 生成清理脚本。JSB 仅交接原描述符、类元数据和 JIT 能力，旧播放器/旧包兼容，Web 未改。六组各 20 个区间，开启/getter 的首次及缓存清理均无引擎或生成脚本；前批 44 个状态/清理区间也全部无引擎脚本。签收范围为 Windows/V8、SUPPORT_JIT 开启的 Component 默认路径，其他 CCObject/Asset 及非 JIT 路径、组件专有清理/初始化/公开 API 继续迁移。一个 C++ 文件按原有格式检查，整帧与默认推广仍未通过。[规则、缓存与验收](native-input-runtime.md#第四十四批component-默认字段清理与规则缓存)

**2026-11-28 通用 Component 状态安装与销毁阶段分派下沉。** Native Director 配置的 ScriptComponent 和内置组件现在共用 C++ 状态安装/恢复引用清理函数；JSB 沿用长度 5 的入口，通过可选 requestInstallers 请求内部函数，旧播放器/旧包保留原路径。Component.destroy/_destroyImmediate、默认 preDestroy 空方法、preDestroy/release 分派及移除通知/finally 清理改由 C++ 执行。开启/getter 各两次 VM，每次 44 个区间中 43 个仅执行夹具/用户脚本；冷启动默认字段清理仍执行 CCObject._destruct/compileDestruct 和生成脚本，门禁未通过。默认启停保持此前零 API 进入，真实 getter/Proxy/原始错误保留；默认 Component 方法在 2D 绑定完成且脚本启动前登记固定身份。下一批接管默认字段清理，再迁移各内置组件专有清理、初始化与公开包装，继续 Scene/诊断和其余 Native 运行时。五个 C++ 文件按原有样式检查，纯格式提交 8c06125f61；CMake 仅补充注册文件的既有 Native 编译定义，Web 未改，无新增导出/初始化入口/智能指针。整帧与默认推广保持未通过。[职责、异常顺序与残留](native-input-runtime.md#第四十三批通用组件状态安装与销毁阶段分派)

**2026-11-28 UITransform 首次包装与 Component 状态适配下沉。** 既有私有 C++ 服务接管 UITransform _ctor、该类的 Component node/enabled/标志位适配、Size/Vec2 视图和 _onPreDestroy 快照函数体。JSB 仅交接类描述符、原生 backend、恢复引用表、激活异常上下文和数学原型，沿用长度 5 的 shell 初始化入口；没有新增类型、绑定入口或 Web 改动。开启/getter 各两次 VM，每次 39 个区间均无引擎脚本；原生首次组件查询也由前批有残留变为零引擎脚本。关闭比较六个普通视图区间，仅组件开启保留 39 个兼容区间。完整 UITransform 公开 API、其他组件/ScriptComponent 的状态安装和销毁桥仍待迁移，下一批先处理这些依赖，再继续 Scene/诊断及其余 Node/processor 方法。四个 C++ 文件通过原有格式检查，整帧和默认推广门禁保持未通过。[职责、语义与验收](native-input-runtime.md#第四十二批uitransform-首次包装与组件状态适配)

**2026-11-28 Node 查询、UI 属性与 Scene 默认构造下沉。** 既有私有 C++ 服务接管四个 Component 查询、四个静态查找辅助方法、默认组件快照读取、Node 共享访问器、UI 属性行为和 Scene 默认构造/全局/渲染场景访问器。JSB 只补充描述符、原型和序列化状态元数据，沿用长度 4 的 shell 初始化入口；Web 和 C++ 核心未改。开启/getter 各两次 VM，每次 45 个区间，其中 42 个无引擎 JS；三个残留区间明确记录，完整 UI/Scene 门禁保持未通过。**下一批先迁移原生 UITransform 首次包装所需的通用 Component 状态安装及 Size/Vec2 视图**，保留原始属性/异常、序列化恢复、原生组件禁止继承及 GC/重启语义；随后处理 Scene 的可观察 apply 路径、诊断服务及剩余 Node/processor 方法。四个改动 C++ 文件通过 native/.clang-format / clang-format 12.0.1 检查。[职责、残留与验收](native-input-runtime.md#第四十一批node-查询ui-属性与-scene-默认构造)

**2026-11-28 processor 构造与 Node 首次视图初始化下沉。** 新增私有 NativeNodeRuntime 服务，接管 processor 构造、Node _ctor、十个懒加载字段、UI/数学/变换/共享视图、children 包装及启停/销毁/mask 兼容视图。JSB 仅交接元数据，沿用长度 3 的既有 shell 初始化槽位，不新增脚本类型或绑定入口；Web 未改。36 个真实首次访问/构造区间，新路径/getter 无引擎 JS；关闭/仅组件开启保留普通 Vec3 并比较 19 个通用区间。六组循环回收通过，动态 super/newTarget、真实定义器/迭代器、原始异常和部分初始化保留。其余 Node/Scene/processor、UIProperties/数学方法和输入所有权继续迁移，整帧门禁未通过。八个 C++ 文件按原生格式检查，纯格式提交 5c391c6070。[职责、引用与首次访问验收](native-input-runtime.md#第四十批processor-构造与-node-首次视图初始化)

**2026-11-28 公开 Node 事件 API 与掩码维护下沉。** C++ 接管七个公开事件 API 的函数体、enable/登记位与 transform/active 掩码清理，并以原共享视图实现掩码访问器；默认信号登记直接调用既有 C++ 函数。JSB 仅交接原型和描述符，沿用既有 shell 初始化槽位，未改 Web 或新增导出。六组合各 35 个区间，新路径/getter 无引擎 JS；旧路径的包装及掩码 get/set 单独校准。测试预先建立现有懒加载视图，processor 构造与首次视图初始化仍须迁移，完整公开事件 API、输入和整帧门禁未通过。纯格式整理独立提交 47132f163d，六个功能文件按原生规范校验。[职责、参数与计数边界](native-input-runtime.md#第三十九批公开-node-事件-api-与掩码维护)

**2026-11-28 NodeEventProcessor 监听与回调派发下沉。** C++ 接管十四个监听相关原型入口、捕获/冒泡 adapter、dispatch 回调、有效性/once 移除和早期监听迁移，JSB 仅交接元数据。沿用既有初始化槽位，不新增内部类导出；Web 未改。四组合各 43 个调用区间，新路径/getter 均无引擎 JS；emit 保留 Symbol/大 BigInt，旧路径损失单独校准。节点订阅 API 进入由 10 降至 5，once 由 8 降至 4，布局 once 由 4 降至 2；其余零进入边界和回调顺序保持。公开 Node 事件包装、processor 构造及其他方法和输入所有权仍待迁移，完整输入、整帧和默认推广门禁未通过。四个 C++ 文件按原生格式检查，纯格式提交 84f7a02b36。[职责、引用与验收](native-input-runtime.md#第三十八批nodeeventprocessor-监听与回调派发)

**2026-11-28 指针派发器服务薄层下沉。** C++ 接管原 2D index.jsb 中的七个服务方法、五个状态 getter、回调适配与命令/错误恢复。默认通知回调在选择真实 .call 后直接操作原生登记表，节点 once 信号 API 进入从 16 降至 8，布局 once 从 8 降至 4；空监听与完成后保持零，回调顺序不变。沿用既有初始化槽位和兼容路径，不新增玩家类型、绑定入口或 Web 改动。52/50 个具名调用区间对比；OFF/仅组件开启比较八个通用区间。NodeEventProcessor 的 dispatch 闭包、启停/移除辅助逻辑和构造仍须继续接管，该节点不代表完整输入或整帧签收。纯格式整理独立提交 b22a322dcf。[职责、依赖与验收](native-input-runtime.md#第三十七批指针派发器服务薄层)

**2026-11-28 内部 CallbacksInvoker 构造下沉。** C++ 接管实际 bundle 的两个字段初始化及默认私有存储，保留类原型、派生 newTarget 和用户 setter/Proxy。该类型标记为 engineInternal，沿用既有内部模块接口，不新增 jsb.CallbacksInvoker；构造器仅由长度 9 的现有初始化槽位交给模块，结束后槽位仍删除。六组合 23/22 个构造调用区间及 Eventify 47/46 个区间对照，默认构造和 Eventify 区间均不再执行引擎 TS；测试中刻意保存的旧构造器仍执行原 TS 并单独校准。模块池初始化、其他引擎基类、窗口与输入所有权继续迁移，整帧与默认推广门禁保持未通过。[职责、原型与字段顺序验收](native-input-runtime.md#第三十六批内部-callbacksinvoker-构造)

**2026-11-27 通用 Eventify 工厂与派生构造下沉。** 既有公开 Eventify 工厂绑定到 C++，类创建、实际反射混入、派生构造和默认回调表初始化由私有原生内核执行；每次工厂调用保留独立 once/targetOff，另外七个方法保持与 CallbacksInvoker 原型的共享身份。JSB 只选择兼容路径和交接描述符，Web 未改；未导出内部类或新增初始化入口。六种新旧/开关组合、47/46 个具名区间验证动态父类、newTarget、严格赋值、实际迭代器、Proxy/访问器和循环回收。直接 CallbacksInvoker 构造、选中的引擎基类构造和模块初始化仍须迁移，完整事件及整帧门禁保持未通过。C++ 按 native/.clang-format 和 CI 同版 clang-format 12.0.1 校验。[职责、边界与验收](native-input-runtime.md#第三十五批通用-eventify-工厂与派生构造)

**2026-11-27 窗口适配事件与 Widget 通知下沉。** C++ 接管 View 专用 Eventify 的九个方法、Director.root getter，以及 Widget 薄壳的十一个方法/get/set。默认设计分辨率与窗口适配的实际引擎脚本函数由 6/7 个降为零；用户覆写的 callee、.call、bind、原始参数与异常仍生效。JSB 只交接元数据，旧播放器保留原薄壳算法，未新增用户类型或初始化入口。View 现有回调表身份保留；通用 Eventify 构造/私有存储、Widget 模块 INIT 监听、其余 View API、window.resize/DOM、服务与对象所有权继续迁移。该具名链路零脚本不代表完整窗口或整帧门禁通过。[职责、行为校准与验收](native-input-runtime.md#第三十四批窗口适配事件与-widget-通知)

**2026-11-27 分辨率策略与可见区域更新下沉。** 私有 C++ 接管分辨率、容器与内容策略及 visibleRect.init 共 24 个入口，默认策略使用的 Rect/空 ValueType 构造也直接执行 C++，保留用户动态父构造器与原始字段语义。沿用长度 7 的 View 交接，仅增加可选的自有 policies 描述符元数据，不新增公开类型或内部绑定。91 个调用区间及六种组合验证策略、实际 Math、严格写入、动态构造和字符串/BigInt 加法；真实设计分辨率/窗口适配路径的引擎脚本函数从 18/19 个降到 6/7 个，剩余为 Eventify、Director.root 与 Widget 通知。其余 View API、构造和窗口服务继续推进，完整窗口、整帧及默认推广门禁仍未通过。[职责、残留与验收](native-input-runtime.md#第三十三批分辨率策略与可见区域更新)

**2026-11-27 View 初始化与窗口适配协调逻辑下沉。** 私有 C++ 接管 14 个初始化、分辨率策略选择/应用、窗口回调、尺寸/缩放读取与 UI 坐标转换入口。薄层仅交换描述符和实际服务引用，Web 保留原实现，未新增公开类型或内部绑定。55 个调用区间及六种组合验证原始值、严格写入、instanceof/策略常量、重复 getter、Root.resize 与回调顺序；真实设计分辨率和窗口适配路径仍分别执行 18/19 个已定位的引擎函数，主要来自策略、visibleRect、Eventify、Director.root 和 Widget 通知，完整窗口与整帧门禁保持未通过。下一步迁移这些实际下游服务及剩余 View 方法。[职责、验收与残留函数体](native-input-runtime.md#第三十二批view-初始化与窗口适配协调)

**2026-11-27 公开 Screen 原型与初始化/Promise 回调方法体下沉。** 私有 C++ 接管公开单例的 14 个 get/set/方法入口，以及渲染缩放和全屏 Promise 回调；JSB 只交接原型描述符与实际服务引用，没有新增 Screen 构造器导出、内部类型或绑定入口。保留实际 PAL/Settings 方法、原始返回值、异常、严格赋值、then/catch 和 .call/document 求值顺序。六种组合、两次 VM、循环 GC、35 项运行时回归、三配置绘制、普通 Release 回退、类型/Jest/HTML5 与 Native 格式检查通过。View、window.resize 及窗口监听、Settings、诊断/时钟和构造所有权仍待迁移；完整屏幕、输入、整帧和默认推广门禁保持未通过，历史诊断启动风险继续保留。[职责、验收与剩余依赖](native-input-runtime.md#第三十一批公开-screen-原型与初始化promise-回调)

**2026-11-27 PAL ScreenAdapter 原型与平台回调方法体下沉。** 像素比、尺寸/分辨率、安全区、方向、缩放、初始化、全屏拒绝及回调登记共 17 个 get/set/方法入口改由私有 C++ 执行，普通源转换的 35 个测量区间不再执行引擎脚本。保留严格赋值、原始值、Size 父构造器、实际 Math/Promise/Error、可观察 .call 和回调顺序；预安装 getter 会使输入快路径按实际 getter 交付。薄层只取原型描述符身份快照，沿用现有临时初始化入口，不导出内部屏幕类型或新绑定。公开 Screen、View、window.resize 后续链路与日志/时钟仍待迁移，构造及所有权也未完成；完整窗口、输入、整帧和默认推广门禁保持未通过。[职责、验收与后续依赖](native-input-runtime.md#第三十批pal-screenadapter-原型与平台回调)

**2026-11-27 TouchManager 方法体与逐方法调用包装下沉。** C++ 接管八个原型方法、默认查询/创建/释放入口、Map 兼容遍历、容量与超时算法；当前 Native 包不再生成 Director JSB 中的五个脚本包装，完成交接后移除两个临时入口。正常查询保持 C++ 规范表私有；Map 方法覆写、Array.push 及不可枚举索引访问器使用实际用户语义。原始键、严格接收者、回调循环及两次 VM 对照通过，旧播放器/旧包保留原协议。没有新增用户类型或内部绑定入口，Web 未改，纯格式整理独立提交 `349f0992ca`。容量诊断仍调用日志服务，像素比 getter、平台时钟、源/缓存构造和 Native Input 所有权继续迁移；完整输入、整帧与默认推广尚未签收。[职责、验收与下一步](native-input-runtime.md#第二十九批touchmanager-方法体与调用包装)

**2026-11-27 指针源全部原型方法体下沉。** C++ 继续接管鼠标/触摸位置转换、原始包派发、鼠标滚轮与窗口进出，默认源的 13 个鼠标方法和 6 个触摸方法均有原生实现。原始数值运算保持 ToNumeric、任意精度 BigInt、求值与异常顺序；Vec2 初始化及 set 的默认方法体在私有 C++ 中执行，用户父构造器、访问器与覆写仍生效。JSB 只补充已有服务/类型和方法身份元数据，没有导出内部 Source 类型或新入口。显式转换仍测得 PAL 像素比 getter，显式通用触点交付仍测得既有 TouchManager 调用适配；源构造和 Native Input 所有权也未完成。完整源服务、完整输入、整帧和默认推广未签收，下一步迁移这些服务与构造依赖。[实现、验收与剩余路径](native-input-runtime.md#第二十八批指针源位置转换与原始包派发)

**2026-11-27 指针源回调工厂、登记与缓存派发入口下沉。** 鼠标和触摸源在模块导入时只交接原型及方法身份元数据；C++ 安装私有回调工厂、平台回调登记、on 和缓存遍历入口，并接管鼠标四个便捷入口。保持严格接收者、原始 Symbol/BigInt、词法 owner、属性求值与异常顺序；用户替换和访问器不被覆盖。没有导出内部 Source 类、构造器或新初始化入口。两条 Native 专用 PAL 模块覆盖保留原有类体供回退和未迁移方法使用，生成的 PAL 与 Web 未改。源构造、原始包特殊转换和 Native Input 对源的所有权尚未完成；完整输入、整帧及默认推广门禁仍未通过。新增 C++ 遵循 native/.clang-format，并使用 CI 的 clang-format 12.0.1 严格检查。[职责、验收与下一步](native-input-runtime.md#第二十七批指针源回调工厂登记与缓存派发入口)

**2026-11-27 公开 EventTarget 与指针源私有监听存储下沉。** 既有公开 EventTarget 从构造起使用 C++ 方法和私有表、列表及数组，不再等指针源安装时替换已存在的数据；新 Native 包只用 JSB 薄层选择公开构造器。C++ 保留继承、动态 super、Reflect.construct、原始异常、严格接收者及用户迭代器。初始化快照直接读取 C++ 状态，鼠标 6 个默认监听数组及触摸配置下的 4 个数组保持私有；显式访问或安装前保存的 VM 引用继续使用同一对象。旧播放器、旧包、关闭及仅组件配置保留兼容路径。8 个 C++ 文件通过 clang-format 12；类型检查、76 项 Jest、HTML5 构建、Windows 回归、绘制及回退通过。Eventify/CallbacksInvoker、PAL 源构造与特殊转换、其余设备/控件及内部隐藏继续迁移；整帧与默认推广未签收。[职责、验收与限制](native-input-runtime.md#第二十六批公开-eventtarget-与指针源私有监听存储)

**2026-11-27 SystemEvent 私有回调存储下沉。** 未访问的监听表、列表、条目、数组槽位及派发标志由绑定私有 C++ 存储管理；VM 私有 Map 提供 GC 可达边，C++ 弱句柄与 Symbol 盒子避免循环保活。显式访问及用户方法就地投影到原对象，保留回调重入、取消、池身份、键转换、原始参数与异常。三配置、旧包/旧播放器、两次 VM、Symbol WeakMap 循环、真实 Windows 鼠标、空帧/gap 及普通 Release 发布回退通过。TS/JSB/Web 未改，8 个 C++ 文件通过 Native CI 的 clang-format 12 检查，纯格式独立提交 `8aff271bf2`。指针源/通用 EventTarget 存储、PAL 对象构造、其他设备与控件继续迁移；完整输入、整帧与默认推广尚未签收。[职责、验收与边界](native-input-runtime.md#第二十五批systemevent-私有回调存储与兼容视图)

**2026-11-27 指针源初始化登记与私有缓存原型下沉。** C++ 建立源监听快照、描述符/原型检查和缓存登记，直接安装回调；正常 Native 薄壳仅交换公开事件原型、对象与特性元数据，不再遍历监听表、创建临时缓存探测或分配内部元素。默认缓存及元素原型不再暴露旧 TS 构造器；成功交接后移除两个 `_installPointer*` 入口。旧包/旧播放器保留原协议，用户自定义原型和已排队对象身份保留。相关 C++ 已按仓库配置与 clang-format 12 整理，纯格式提交为 `5bedd46808`、`a7298d6fc0`。PAL 对象构造、特性服务、私有监听存储和其余设备继续迁移，完整输入/整帧未签收。[本批职责与验收](native-input-runtime.md#第二十四批指针源初始化登记与私有缓存原型)

**2026-11-27 指针缓存通用方法下沉。** 缓存 push/clear/forEach 的借用接收者、特殊载荷、访问器、Object.assign 覆写和不透明长度路径使用 C++，不再调用保存的 TS 缓存方法或内部元素构造器。属性读写、比较、递增和用户调用顺序保持，BigInt/Number/String 比较原生完成；私有原生 apply trap 保留严格接收者，不导出辅助类型。修正旧 Native 包装在空/原始接收者、构造调用和 BigInt 长度上的偏差，与关闭配置的 TS 行为对照。TS/JSB/Web 与声明未改。源初始化中的脚本快照/探测及旧元素原型仍待移除，这是继续隐藏内部缓存类型的下一项依赖；私有监听存储、完整输入和整帧门禁继续未通过。[实现、边界与验收](native-input-runtime.md#第二十三批指针缓存通用方法与严格接收者)

**2026-11-27 公开指针事件构造与内部构造器隐藏。** Event、EventMouse、EventTouch、Touch 在显式 Native Director 配置中使用 C++ 公开构造器，JSB 只选择已有公开类型并登记必要原型。派生类、动态 super、Reflect.construct、字段访问顺序和原始异常由 C++ 保持；私有构造 trap 不导出。触点辅助构造器移入绑定私有命名空间，新包移除 Director._Touch 兼容别名。旧播放器、旧包和关闭配置仍可回退；三个 Native 专用兼容副本保持与 Web 源码逐字节一致，以绕开当前 JS 构建器的自导入重定向。Web 源文件未改。仅签收本批公开构造与指定内部构造器隐藏，通用监听存储、源初始化、其他设备和完整内部隐藏继续推进，整帧与默认推广门禁保持未通过。[实现与验收](native-input-runtime.md#第二十二批公开指针事件构造与内部构造器隐藏)

**2026-11-27 公开指针事件方法与 Input 默认交付下沉。** 既有 Event、EventMouse、EventTouch、Touch 的传播状态、坐标/向量、触点列表及克隆方法改由绑定私有 C++ 实现；Input 单例的默认鼠标/触摸交付也使用 C++。向量创建、默认 Vec2/View 运算及原始数值转换在原生完成，用户 getter/方法仍在原位置调用。同步更新指针处理器保存的默认 location 身份，保持命中落空等冷路径零进入。未新增脚本类型或初始化入口，TS/JSB 和 Web 未改。公开构造器、旧原型祖先、内部存储、完整 View 与其他设备仍待迁移；只签收本批方法，不签收完整输入或整帧。[实现、边界与验收](native-input-runtime.md#第二十一批公开指针事件方法与-input-默认交付)

**2026-11-27 普通指针源转换与默认源回调下沉。** C++ PointerInput 在转换完成后交付完整源事件，默认源回调在实时监听列表中的原位置执行鼠标模拟、触摸批次和 Input 交付；增加、重排、移除或 once 默认回调不再迫使普通包整体走 TS 转换。没有新增脚本类型、初始化入口或 JSB 算法。新夹具覆盖先于默认回调的事件修改、默认回调删除/once、实时增删、触摸数组替换、原始 getter 结果和异常；两种特性配置的正常区间只执行用户脚本。旧包、关闭配置、无 VM、绘制及发布回退按同一门禁验证。兼容监听数据、源构造初始化、特殊载荷/状态与显式覆写路径尚未全部迁移，不签收完整源服务、完整输入或整帧，默认开关不变。[本批职责与验收](native-input-runtime.md#第二十批普通指针源转换与默认源回调)

**2026-11-27 SystemEvent 与指针源监听目标的回调内核下沉。** 绑定私有的 C++ 内核接管已安装目标的登记、查询、移除、遍历、有效性检查、取消及复用，不导出 CallbackInfo/CallbackList 类，不修改 TS/JSB、Web 或用户声明。SystemEvent 已选中的默认 emitter 不再运行引擎 TS；默认指针源的冷路径保持零进入。两次 VM、旧播放器/旧包、三配置绘制、空帧与 gap、普通 Release 回退和 Web 回归通过。兼容监听表仍以 VM 对象保存，既有内部字段仍可达；源转换、额外监听器对应的内置源回调、构造初始化和全局 EventTarget 尚待迁移。因此只签收回调算法，完整内部隐藏、完整输入、W3、整帧和默认推广保持未通过。[职责、剩余边界与验收](native-input-runtime.md#第十九批systemevent-与指针源监听目标的回调内核)

**2026-11-27 输入覆写调用边界统一。** C++ 直接调用选中的 Input dispatcher、输入帧/清理方法和包处理中途替换的鼠标处理/purge 方法，不再保有或执行三处 TS 调用适配。实际 Reflect/apply 的 getter、覆写、接收者、参数及错误交付仍生效；原始返回值直接决定是否继续派发，修正 Symbol/超大 BigInt 被转为假值及全局事件类型损失。具名区间仅执行用户函数，旧播放器校准五项损失，新旧 JS 包搭配新播放器均通过。无新增用户公开类型，内部能力标志未进入公开导出。源监听器/emitter、通用 EventTarget、节点包装和其余设备继续迁移，整帧与默认推广未签收。[职责与验收](native-input-runtime.md#第十八批输入方法调用边界)

**2026-11-27 Input 单例事件 API 下沉。** C++ 安装公开 on/once/off、内部监听表操作和显式派发入口，接管初始化监听器迁移及去重、移除、有效性和作用域；新 JSB 路径仅登记必要身份与元数据，旧播放器保留兼容实现。五参数直接使用原始 VM 值，修正显式 emit 的 Symbol/超大 BigInt 损失；兼容转发也保留原 touch 值。普通 API 与回调中注册/重入区间不再执行引擎 TS 包装，动态覆写、GC、两次 VM、三配置和回退通过。没有新增用户公开类型。任意 Input 实例/构造器、通用 EventTarget、源事件目标和其余适配继续迁移，不签收完整输入、整帧或默认推广。[范围与验收](native-input-runtime.md#第十七批input-单例事件-api)

**2026-11-27 内部事件桥接算法下沉。** 既有初始化入口返回三个 C++ 原生函数，接管事件身份分配、脚本回调的错误捕获和显式原生调用作用域；JSB 在新配置只选择绑定并提供报告器，旧播放器保留原实现。冻结对象、Proxy、原始异常、嵌套恢复、GC 与 VM 重启通过验证；真实 Input/节点重入区间不再执行这三项 TS 算法。用户回调区间的原始 API 计数因原生调用增加，如实记录，不作性能改善结论。没有新增用户公开类型；现有内部控制器及初始化入口尚未全部隐藏，Input 注册、节点/源事件适配和兼容转发继续迁移，整帧与默认推广不签收。[职责与验收](native-input-runtime.md#第十六批内部事件身份与调用作用域)

**2026-11-27 Input 用户函数调用与异常出口下沉。** C++ RuntimeEventTarget 直接调用选中的 Input 函数，保持接收者、五参数、once/移除钩子、有效性和重入。ScriptComponent 默认 flags 访问器改用原生函数并保留 C++ 标志保护；用户覆写仍生效。原始异常在 V8 帧上下文转交，修正旧原生路径的 Symbol/超大 BigInt 损失。具名普通回调区间只执行用户函数，移除后恢复零进入；原始 API 计数仍保留事件视图和 VM 工作。注册薄壳、源事件目标、已选中兼容转发、事件工具及其余平台路径继续迁移，不签收整帧或默认推广。[范围与验收](native-input-runtime.md#第十五批input-用户函数直接调用与原始异常)

**2026-11-27 显式指针回调下沉。** 十个默认 jsb 鼠标/触摸/窗口进出回调及四个鼠标便利方法改为 C++ 原生函数。保留固定捕获的输入源、动态处理函数、callee/getter 顺序、原始 Symbol 参数、异常身份、复制隔离与重入；普通缓存视图也直接由 C++ 写入。宿主调用保留 1 次原生函数 API 进入，实际 JS 为空；默认消费仍为零进入。三配置与上一节点行为对照、两次 VM、真实 Windows 鼠标消息、绘制及发布回退已覆盖。源事件目标、已选中兼容转发、特殊复制适配和其他输入路径继续迁移，整帧与默认推广门禁未通过。[范围与验收](native-input-runtime.md#第十四批显式-jsb-指针回调与鼠标便利方法)

**2026-11-27 默认指针总线入队下沉。** Mouse/Touch/WindowEnter/WindowLeave 默认入口在 C++ 检查回调与缓存身份，跳过 PAL 入队闭包，保留共享原始对象、显式覆盖及实时缓存视图。程序投递的 Windows WM_MOUSEMOVE 经 SDL 到达同一池，两次 VM 的入队区间为零 API/实际 JS，输入阶段向指定用户监听器交付一次；关闭配置校准旧脚本路径。其余触摸/取消/窗口进出以总线注入验收。已暴露视图的普通入队仍有 1 次原生函数 API 进入、实际 JS 为空。显式 jsb 调用、源事件目标、其他设备与完整 OS/多窗口/前后台仍待迁移，EventDispatcher 继续保留；整帧与默认推广门禁未通过。[范围与验收](native-input-runtime.md#第十三批默认指针事件总线入队与-windows-鼠标消息)

**2026-11-27 默认指针缓存池下沉。** C++ PointerInput 持有普通包、触点副本与有效长度，原生 push 和输入槽共用池化存储。脚本访问时按需物化实时数组视图，普通复用/增长继续由 C++ 完成；扩展载荷与覆写保留实际适配。三配置结果一致，原生值注入和消费区间为零 API/实际 JS；从 V8 调用原生 push 的 1 次 API 进入如实保留，实际 JS 为空。无 VM、重入、复制隔离、VM 重启、逐帧/间隙、绘制及普通 Release 回退已覆盖。真实平台原始生产者仍待迁移，已暴露视图的原生入口须共同接管；不签收完整输入、W3、整帧或默认推广。[范围与验收](native-input-runtime.md#第十二批c-默认指针缓存池)

**2026-11-27 默认指针缓存转换与鼠标状态下沉。** 原生输入槽直接消费普通鼠标/触摸缓存载荷，由 PointerInput 转换坐标、维护鼠标状态、模拟触摸和触点批次，再进入 C++ Input/节点派发。原字段成为原生状态视图，显式覆写保持实际适配。默认具名批次为零 API/实际 JS；真实 Camera/UITransform 验证命中、吞噬与释放，触摸能力测试配置验证多触点共享事件和数组修改。输入槽统一微任务边界，保留手动 tick 和重入的顺序。原始生产者、缓存池/平台前端、完整源事件目标及内置控件仍待迁移，不签收完整输入、W3、整帧或默认推广。[范围与验收](native-input-runtime.md#第十一批默认指针缓存转换与鼠标状态)

**2026-11-27 默认兼容输入空转发移除。** Native SystemEvent 薄壳把十二项既有转发登记为 C++ Input 监听器，无监听器时直接返回，并在原生维护普通空列表的清理标志。相同播放器宿主、相同包的默认鼠标区间从 30 次 API/实际 TS 执行降到 0；默认触摸及移除监听器后的具名区间也为零。覆写、触摸 getter、回调顺序、循环引用回收与活跃转发跨 VM 清理保持对照。已选中的兼容监听器暂留原回调适配；源 emitter、平台入口及控件仍待迁移，完整输入、W3、整帧和默认推广继续未通过。[职责与验收](native-input-runtime.md#第十批默认兼容输入空转发)

**2026-11-27 Input dispatcher 与全局监听表下沉。** C++ 接管默认 Input 的 dispatcher 遍历、短路决策、全局监听器登记与派发，以及“清缓存 → 恢复 dispatcher → 交付异常”的顺序。JSB 负责脚本回调、显式覆写及事件视图；原生空监听表和失效目标区间为零 API/实际 JS。默认兼容 SystemEvent 仍有无条件 TS 转发，本批单独记录该开销，不把隔离监听表测试视为完整输入零进入。平台入口、源监听器、兼容转发、完整控件和整帧门禁继续未通过，Director 默认开关不变。[职责与验收](native-input-runtime.md#第九批input-dispatcher-与全局监听表)

**2026-11-27 默认触点表、公开查询与脚本保活统一。** PAL 的默认 TouchManager 与公开 Input 查询现在使用 Director 的原生触点表；按需产生的 Touch 包装对象在活跃期间保留脚本字段，原生结束批次在派发完成后释放退役包装对象。真实 Map 视图支持内建 Map 方法、修改和跨帧迭代器，显式用户覆写继续适配。冷表及多数具名区间为零 API/实际 JS；暴露 Map 后的删除有一次 V8 原生 builtin API 维护、实际 coverage 为空，单独记录。平台入口、输入 dispatcher 与完整控件路由尚未切换，完整输入、W3、整帧与默认推广门禁保持未通过。[职责、边界及验收](native-input-runtime.md#第八批默认触点表公开查询与脚本保活)

**2026-11-27 原生指针包与批次状态模型。** Director 持有不依赖 VM 的 `PointerInput`，实现复制后的鼠标/触摸包队列、坐标转换、按下/前次位置、鼠标模拟触摸及触点表。EventTouch 原生视图支持完整 changed/all touches 列表，同批逐触点派发保留事件身份和数组条目修改；无 VM 与真实播放器宿主覆盖这些行为。此节点不切换平台入口：公开 Input 查询、活跃 Touch 脚本状态保活及旧缓存/覆写与新队列的顺序必须共用同一权威状态后，才能接管 EventDispatcher/PAL。真实平台、完整输入、W3 和整帧门禁继续未通过。[范围与门禁](native-input-runtime.md#第七批原生指针包与批次状态模型)

**2026-11-27 默认触摸处理与取消下沉。** C++ `NodePointerProcessor` 接管默认 start/move/end/cancel、真实 UITransform/Camera 命中、touch-end 世界点作用域及异常后的认领清理。Node 销毁在清理自身监听器之后原生派发取消，只有选中脚本监听器或用户覆写时才建立 EventTouch 视图。两个 VM 的命中落空、纯原生处理、无监听器活跃触点取消及空清理区间为零 API/实际 JS；旧开关、回调顺序和错误身份保持对照。当前原生起源输入由测试宿主注入，平台触摸批次/前端、鼠标资格状态及内置控件仍待迁移；不据此签收完整输入、W3 或整帧，Director 默认开关不变。[职责、边界与验收](native-input-runtime.md#第六批默认触摸处理与取消)

**2026-11-27 Node 触摸状态与认领存储下沉。** Node 的原生事件处理器持有认领存储、进行中 Touch 的强引用及触摸资格标志。普通 JSB 数组视图由原生代理同步，不是读取时复制的快照；默认认领直接操作 C++，显式脚本存储覆盖保留适配。六个具名状态区间在两个 VM 中均为零 API/实际 JS，原生 Node 跨 VM 的输入重置和缓冲区重建/释放通过验证；同时修复共享缓冲区对象保留旧 VM 句柄的问题。本批只签收状态基础设施，默认触摸处理、取消和 EventTouch/平台前端仍须迁移，完整输入、W3 和整帧门禁继续未通过。[职责、边界与验收](native-input-runtime.md#第五批node-触摸状态与认领数组视图)

**2026-11-27 Touch 数据模型下沉。** 新增不依赖 VM 的 `input::Touch`/`TouchPoint`，C++ 保存 ID、当前/前次/起始坐标及修改时间，以显式引用计数保留历史点和派发捕获的原触点。Native JSB 薄壳补充公开构造与坐标工具，默认认领 ID 在原位置直接读 C++，用户覆盖仍交付实际方法。无 VM 和两次真实 VM 覆盖精度、历史身份、克隆、getter 重入/异常、回调替换触点及包装对象回收；具名 C++ 状态操作区间为零 API/实际 JS。本批不签收默认触摸处理或认领存储，它们仍在旧适配中；下一批继续 Node 触摸状态、认领及取消，再接原生 EventTouch/平台载荷。完整输入、W3、整帧和默认开启门禁保持未通过。[职责、边界与验收](native-input-runtime.md#第四批touch-数据模型与原触点持有)

**2026-11-27 默认节点鼠标处理下沉。** C++ `NodePointerProcessor` 直接查询 UITransform、相机窗口和实时 Mask 祖先链，接管鼠标命中、悬停切换及窗口进入/离开状态。JSB 仅在选中脚本监听器或用户覆盖时建立 EventMouse 视图，保留单次输入中 leave/enter/move 的对象身份和回调顺序。真实 Windows 播放器对照上一提交及开关配置，无 VM 用例覆盖原生命中、传播、销毁及异常引用释放；五个具名区间达到零 API 进入和零实际 JS。本批的原生起源鼠标载荷由测试宿主注入，尚未接入真实平台窗口消息；Touch 状态/认领/取消、平台前端及内置控件是下一批。完整输入、W3、整帧及默认开启门禁保持未通过。[职责、限制与验收](native-input-runtime.md#第三批默认节点鼠标处理)

**2026-11-27 指针登记表与分发决策下沉。** Director 保有 C++ 指针登记数组、增删队列和派发深度，接管排序、吞噬、触摸认领决策与外层批次提交；Native Node 在输入清理位置自动注销，无 VM 也可运行。普通有效节点的顺序、显式恢复的失活节点顺序、回调中增删/销毁、Touch ID 变化、异常、重入及登记保活/注销后 GC 经过旧实现对照。生产适配仍调用 TS 节点处理器、相机读取和取消事件适配，JS 认领载荷与触摸状态仍待迁移；本批不签收默认命中、完整输入、W3 或整帧。空场景继续保持零执行，默认开关不变。[职责、验收与后续边界](native-input-runtime.md#第二批c-指针登记表与分发决策)

**2026-11-27 输入帧队列处理下沉。** C++ Director 在原输入阶段直接处理各设备列表与鼠标/触摸缓存，保留批次快照、动态方法、嵌套处理和异常清理；没有事件时不再执行 TS 遍历及清理。同一 JS 包对照 `a03c411f2c`，连续 60 个空场景稳态帧和后续 10 帧由 1 次 API 进入、12 次实际 JS 降为两个计数均零，gap 同样为零，用户监听器/Promise/getter/Proxy 校准保留。带事件时仍执行 PAL 转换与 TS 输入分发，平台入口、命中、内置控件、真实窗口、已访问组件薄壳及 Scene 资源等门禁继续实施；本批仅签收空场景及输入队列处理，不签收完整输入、W3 或整帧，Native Director 默认开关不变。[本批职责、限制与验收](native-input-runtime.md)

**2026-11-27 Node 默认销毁下沉。** C++ 在原定位置交付 node-destroyed、级联销毁子节点与组件，并清理薄壳字段及恢复/组件快照状态；不再为了清理冷节点而创建输入处理器和数学视图。两次 VM 的 13 种原生 Widget 操作区间均达到零 API 进入、零实际 JS；同包整树销毁从 188 次实际 JS 降为零。无 VM 验证了事件/组件销毁顺序、弱父引用释放及物理回收取消定时器；用户清理钩子、getter 异常、触摸取消、悬停和事件派发中销毁经过旧实现对照。实际注册的指针/触摸状态仍使用原输入适配，已经访问的其他 Native 组件薄壳清理也尚未迁移；空场景仍为 1 次进入、12 次调用。因此仅签收这 13 个操作区间，完整 W3、真实窗口与整帧目标继续实施，Native Director 默认仍关闭。[本批职责与限制](native-widget-runtime.md#w3-第四批node-默认销毁与字段释放)

**2026-11-27 Node 原生薄壳与层级同步。** JSB 在 C++ 中初始化原生创建的 Node/Scene 薄壳，按需建立脚本运行时视图；children 数组、父/场景引用和公开子节点通知改由 C++ 同步，不再为此调用 TS `_ctor`、ChildAdded/Removed、Reattach 或 SceneUpdated 转发。同包两次 VM 的创建和重挂接均降为零 API 进入、零实际 JS，13 种 Widget 操作只剩整树销毁未通过。数组身份、父链脚本状态保活、无 ScriptComponent 的孤立树回收、克隆、原生 Scene 暴露及用户排序覆盖异常经过验证。销毁仍有 184 次实际 JS 调用，包含惰性视图在旧清理路径中的初始化；这是下一批必须消除的成本。稳态仍为 1 次进入、12 次调用。指针输入、真实平台窗口、ScriptComponent 循环引用和完整 Scene 资源销毁仍须后续门禁，Native Director 默认仍关闭。[职责、证据及限制](native-widget-runtime.md#w3-第三批node-原生薄壳与层级同步)

**2026-11-27 节点激活输入状态下沉。** C++ 节点事件处理器持有输入启用状态和排序版本，NodeActivator 的原 postActivate 位置直接恢复输入、失效变换与渲染脏数据；Native Director 不再回调 `_onPostActivated`。同包两次 VM 的整树激活从 4 次 API 进入、56 次实际 JS 调用降为零，用户生命周期/公开信号顺序及递归暂停、恢复和指针排序保持一致。命中测试继续直接查询 C++ 当前父链的 Mask，薄壳仅按需提供查询快照。十种 Widget 原生操作通过零执行区间；创建、重挂与整树销毁仍未通过。指针输入分发仍在 TS，空场景仍为 1 次进入、12 次调用；W3、平台窗口及整帧门禁继续实施，Native Director 默认仍关闭。[本批职责、限制与验收](native-widget-runtime.md#w3-第二批节点激活与输入状态)

**2026-11-27 Widget 原生操作清单与激活信号首批。** C++ 宿主在两次 VM 中验证 13 种原生起源操作，九种 Widget 操作区间为零 API 进入、零实际 JS；创建节点、整树激活、重挂与整树销毁仍未通过。激活公开事件已改由 C++ 派发，同一激活区间的实际 JS 调用从 66 降至 56，用户回调顺序和参数保持一致；四个节点的 TS 输入状态同步仍保留。空场景仍为 1 次进入、12 次调用。下一批须接管节点包装/子数组所有权、指针输入状态和销毁清理，再继续 W3；不能把局部零执行当作完整 Widget 或整帧签收。[完整操作清单与验收](native-widget-runtime.md#w3-首批原生操作清单与激活公开信号)

**2026-11-27 Widget 直接绑定与原生管理器切换。** Native Director 配置的 Widget 已直接绑定 C++ Component 派生类，薄壳保留元数据、原始字段恢复和共享状态视图；自动帧使用 C++ WidgetManager，保留用户/内置监听的顺序、取消及重挂接登记语义。1,152 组真实播放器结果、高精度跨层 target、Prefab、设计分辨率变化和两次 VM 对照通过；三配置、Web 回归及普通 Release 回退通过。当前稳态降为 1 次 API 进入、12 次实际脚本调用，剩余输入仍在 TS。原生起源 Widget 操作区间、平台窗口服务及整帧门禁继续实施；Native Director 默认仍关闭。[设计与验收](native-widget-runtime.md#w2-验收)

**2026-11-26 Widget C++ 核心首批。** 新增直接继承 Component 的原生 Widget 及 Director 所有的 WidgetManager，实现对齐、标脏、生命周期、弱 target、原生帧事件钩子和共享游标。无 VM 测试覆盖重挂接、回调中销毁、事件取消与重入；1,152 组结果与实际 TS 算法一致。修复仅由父数组拥有的 Node 在重挂接和立即销毁期间提前释放的问题，保留原有变换缓存回调时序。JSB 实例、序列化薄壳、真实窗口路由及原生 Widget 操作的零执行门禁属于下一批；当前播放器仍使用 TS Widget 管理器，整帧仍为 2 次 API 进入、19 次实际脚本调用，不据此签收 Widget 下沉或整帧目标。[职责、分批门禁与验收](native-widget-runtime.md)

**2026-11-26 Root 直接使用原生批处理器。** Root 不再构造 TS Batcher2D，批次/描述符重复池及两个引擎析构回调随重复存储移除；当前配置登记容器从八个降至五个，均无元素析构器。相机查询、根排序、空场景 Root 销毁的执行级采样为零 JS，包装对象在原生销毁后安全失效，三配置与发布回退通过。空场景仍为 2 次 API 进入、19 次实际函数调用，继续迁移输入、Widget、节点同步及其他模块。[本批设计与验收](native-batcher-binding.md)

**2026-11-26 帧末容器维护下沉。** C++ 接管缩容时钟、遍历和 Pool/RecyclePool/CachedArray 算法，保留动态修改、元素析构、覆盖方法、异常与重入顺序。两次 VM 的纯内置缩容区间实际 JS 为 0，暂停帧顺序、三配置和普通 Release 回退通过。空场景已降为每帧 2 次 API 进入、19 次实际函数调用；输入、Widget、节点同步及旧渲染器/资源池的引擎析构回调仍待迁移。[本批设计与验收](native-frame-maintenance.md)

**2026-11-26 UITransform 尺寸与锚点通知下沉。** 原生设置属性后直接使用 C++ 节点事件表，按需取得薄壳的同一 Vec2 参数；保留重复值去重、重入、销毁与 GC 语义。两次 VM 的执行级采样确认，无监听器、once 完成后和仅有失效 target 的变更区间均没有 JS 执行。三配置、真实绘制和普通 Release 回退通过。空场景仍为 3 次 API 进入、24 次函数调用，整帧门禁尚未通过。[本批设计与验收](native-ui-layout-signals.md)

**2026-11-26 UIRenderer 基类与脏队列统一。** 新版 Native Director 配置中，公共 UIRenderer 已直接绑定 C++，经 Component 进入 Node 组件数组；派生组件保留独立的原生调用入口。脚本 API 标脏委托 C++，自动帧不再调用 TS UI 脏队列。三配置、真实绘制、材质/颜色恢复、GC/VM 重启和普通 Release 发布回退通过。当前空场景每帧为 3 次 API 进入、24 次实际脚本函数调用；输入、Widget、节点/属性同步与容器维护仍未通过最终门禁。[本批设计与验收](native-ui-renderer-base.md)

**2026-11-26 UI 排序队列下沉。** C++ UITransform 管理待排序父节点、稳定排序和 AFTER_UPDATE/BEFORE_SCENE_LAUNCH 监听，Node 持有并重排原生子节点数组。保留已有 JS children 数组身份与输入脏标记的按变化同步；空队列和未改变排列的批次不执行该同步。通过真实事件顺序、重入、异常身份、暂停期间 GC、默认组件 ON/Director OFF、VM 重启及普通 Release 发布回退。当前空场景稳态为 4 次 API 进入、29 次实际脚本函数调用，整帧门禁仍未通过。[设计、边界与验收](native-ui-sibling-order.md)

**2026-11-26 执行观测补充。** Windows/V8 诊断播放器已通过 raw getter、Proxy get trap、Director 监听器与 Promise reaction 的 precise coverage 校准，采样涵盖 60 个完整稳态帧及其 gap、校准与后续 10 帧。相同空场景在 ON/OFF 两侧分别有 34/54 次脚本函数调用，API 进入分别为 5/1；gap 均无脚本执行。这是实际执行清单，不能代替普通 Release 性能数据。观测器的进程内 VM 重启以及普通 Release ON → OFF → ON 绘制/GC/发布回退均通过。[诊断实现、范围与复现](native-frame-execution-observation.md)，[完整执行记录](acceptance/native-2d-20261126/native-frame-execution-coverage.json)。输入、UI 排序/布局/脏队列和容器维护仍有 TS 执行，整帧零 JS 门禁保持未通过。

| 交付 | 已验证范围 | 后续依赖 |
| --- | --- | --- |
| Windows 2D M0–M6 · `d0a2554f5c` | 已有原生渲染后端、资源适配和 Windows Debug/Release 回归。[签收记录](native-2d-m6-gate.md#windows-overall) | 直接绑定与生命周期切换后复跑相同绘制场景。 |
| 整帧阶段 0 · `5a54544726`，后补执行观测 | Windows/V8 空场景 60 个连续稳态帧的历史 API 进入基线为一次。[整帧基线](native-frame-baseline.md)；现已增加 getter/Proxy、监听器和 Promise 的执行级校准。[执行观测](native-frame-execution-observation.md) | API 进入不能独立证明零 JS；最终门禁同时检查 frame/gap 的实际脚本执行。 |
| 组件 P0、P1 · `af91bc5586`、`d4094d19e7` | 磁盘 Prefab 混合生命周期轨迹已归档。C++ Node 持有强引用组件数组，ScriptComponent 已具备类 ID、执行顺序和回调能力位。 | P3 复用基线校验状态转换和回调顺序。 |
| 组件 P2 · `52f799d64d` | Windows/V8 显式开启 `CC_NATIVE_COMPONENT_API` 时，Sprite 直接绑定，Node API 与 Prefab 引用返回同一实例。通过 14 项 API 断言，开关两侧混合轨迹均为 47 条。[P2 验收](native-component-lifecycle-design.md#p2薄壳和实例身份) | 开关默认关闭。 |
| 组件 P3 · `40c0c7b64a` | C++ 已接管激活与启停。Sprite 的四次原生回调和脚本轨迹与 P0 基线对齐。[P3 验收记录](acceptance/native-2d-20261125/component-activation.json) | 为 P4 提供有效启停状态。 |
| 组件 P4 · Windows/V8 Release | C++ 接管 start/update/lateUpdate 的排序、登记与执行，保留 Director 中的系统更新位置。[P4 验收记录](acceptance/native-2d-20261125/component-scheduler.json) | P5 接管延迟销毁和解绑。 |
| 组件 P5 · Windows/V8 Release | C++ 统一提交组件、节点和其他 CCObject，验证脚本解绑、进程内 VM 重启和重载 Prefab 后共享图集的实际绘制。[P5 验收记录](acceptance/native-2d-20261126/component-destruction.json) | P6 扩展其余 9 个直接绑定组件。 |
| 整帧阶段 3 首批 · Windows x64/V8 Release，显式 `CC_NATIVE_DIRECTOR=ON` | C++ Director 接管自动帧、场景选择、常驻节点交接、帧号、暂停恢复、单步、reset/purge；C++ 管理 RAF/全局定时器队列和 Director 监听表。原生 Root 的提交/渲染通知直接派发监听器。[本批记录](acceptance/native-2d-20261126/native-director-stage3.json) | 默认 OFF。输入、系统、TS UI 脏队列和可伸缩容器仍经具名阶段桥接；继续阶段 3 异常/重入扩展和阶段 4、5，不能视为整帧签收。 |
| 整帧阶段 4 首批 · 节点事件核心与 JSB | Node 按需拥有 C++ NodeEventProcessor，统一保存捕获/冒泡监听器及传播路径。JSB 保留事件对象与回调身份适配；C++ 起点无监听器或只有失效接收者时，实测进入 JS 为 0。Native Node 的共享缓冲区延后到首次脚本访问才创建。[本批记录](acceptance/native-2d-20261126/native-node-events.json) | 平台输入、指针命中/排序、TS 输入缓存、节点基础通知与内置控件仍需迁移；本批不代表阶段 4 整体通过。 |
| 整帧阶段 5 首批 · System 登记与调度 | C++ Director 保有 System 数组并在原系统阶段遍历；稳定优先级、重复登记、回调中增删和异常中止已验证。JSB 只交付选中的脚本系统方法，基础 System 的空方法不进入 JS。Windows Release 空场景稳态由 7 次降为 6 次。[本批记录](acceptance/native-2d-20261126/native-systems.json) | Scheduler 的运行体仍为 TS；继续迁移它的到期判断、输入、UI 脏队列、排序和帧末维护。本批不代表阶段 5 整体通过。 |
| 整帧阶段 5 第二批 · Scheduler | C++ 接管 double 时钟、定时器到期、更新列表、暂停及取消，Director 保有实际的 C++ Scheduler；JSB 保留公共身份与用户方法覆盖。120 组操作及 82 条回调与 OFF 对齐，空场景稳态由 6 次降为 5 次。[本批记录](acceptance/native-2d-20261126/native-scheduler.json) | 继续迁移输入、UI 脏队列、UITransform/Widget 排序布局及帧末维护；组件定时器启停连接也仍需接管。本批不代表整帧通过。 |
| 整帧阶段 5 第三批 · 组件定时器连接 | C++ Director 保有当前 Scheduler；NodeActivator 直接启停目标，Component 在 onPreDestroy 入口取消目标；C++ 查询帧能力，避免普通组件的默认 TS getter。[本批记录](acceptance/native-2d-20261126/native-component-timers.json) | 无钩子组件的启停 API 进入为 0，整帧仍为 5；现已校准执行观测，空场景仍有 34 次脚本函数调用，继续迁移输入、UI 与维护。 |
| 整帧阶段 5 第四批 · UI 兄弟排序 | 原生队列、父节点保活、稳定排序、索引与顺序发布；未改变排列不调用视图同步。Windows Release 三配置与发布回退通过。[本批记录](acceptance/native-2d-20261126/native-ui-sibling-order.json) | 空场景仍有 29 次实际脚本函数调用；排列变化时的节点 JS 视图与输入标记同步，以及 Widget/输入/脏队列/维护仍待迁移。 |
| 整帧阶段 5 第五批 · 公共 UIRenderer 与原生脏队列 | 基类 C++ 对象、实体/颜色/材质视图、禁止脚本继承，登记与更新由原生队列驱动；按能力保留旧播放器与默认配置。三配置、绘制与发布回退通过。[本批记录](acceptance/native-2d-20261126/native-ui-renderer-base.json) | 空场景仍有 24 次实际 JS 函数调用；继续迁移输入、Widget、节点与属性桥接、容器维护。 |
| 整帧阶段 5 第六批 · UITransform 属性通知 | C++ 直接发布尺寸/锚点事件；锚点视图按需解析且在同步派发内保活。无监听器、once 后及失效 target 的原生变更没有实际 JS 执行，三配置及发布回退通过。[本批记录](acceptance/native-2d-20261126/native-ui-layout-signals.json) | 空场景仍为 24 次实际 JS 函数调用；输入、Widget、节点层级与视图同步、容器维护继续迁移。 |
| 整帧阶段 5 第七批 · 帧末容器维护 | C++ 时钟、动态遍历与三类内置缩容算法；参数/覆盖/析构/重入/异常/GC、暂停帧顺序、三配置及发布回退通过。[本批记录](acceptance/native-2d-20261126/native-frame-maintenance.json) | 空场景仍为 19 次实际 JS 函数调用；输入、Widget、节点同步与旧渲染器/资源池的引擎析构回调继续迁移，尚未签收整帧。 |
| 整帧阶段 5 第八批 · 原生批处理器 | Root 返回唯一 C++ Batcher2d 包装对象，移除重复 TS 资源池；原生相机查询、借用包装对象失效、GC、两次 VM、三配置和发布回退通过。[本批记录](acceptance/native-2d-20261126/native-batcher-binding.json) | 空场景仍为 19 次实际 JS 函数调用；输入、Widget、节点同步以及其他模块和平台门禁继续推进。 |

## 历史方案的运行时职责

### Root 后续池与创建流程的实施顺序

第八十六批仅迁移当前 Root 的强引用和实例视图。第八十七批已建立 C++ 分类型池，并将默认 Model/光源及有效用户子类的既有公开 API 接入。默认构造器缓存和已测原型变化也使用 C++ 池；设备 getter 改动时通过构造器键复用原分类型池，保留空闲槽位与批次。正常 Native Root 初始化已移除 `_modelPools`、`_lightPools` 两张 VM 表，缺池归还和当前 Release SDK 的告警路径也由 C++ 执行。`root.jsb.ts` 的旧实现仍用于关闭配置；借用普通对象调用构造函数的兼容分支仍创建旧字段。非法工厂、完整混合创建/回收、告警的 DEBUG/其他 SDK 格式与支持范围仍待签收。按以下依赖顺序继续，不能将池状态检查点等同于 Root 全部管理状态已原生化：

1. 建立内置模型/光源的 C++ 工厂和 Root 所有的原生池，以裸指针及手工引用管理对象；内置类型直接调用 C++ 构造，不借 JSB 构造内部对象。绑定只保存既有公开构造器的身份、必要原型元数据和用户工厂回调，不导出池或实现类。
2. 将公开 Root 创建、销毁与回收入口接到原生池。保持模型每批 10 个、光源每批 4 个的预分配、LIFO 复用、初始化，以及各销毁/回收入口的原始顺序。用户工厂、原型覆写、异常及重入单独验证，不能将引擎默认构造器的 TS 执行当作用户工作。
3. 接入原生帧末维护和池释放。现有 C++ `memop::Pool` 有批次分配及销毁，但没有 TS `Pool.tryShrink` 的阈值/缩容行为，不能直接替换后跳过维护。对齐现有维护时钟和回调顺序，覆盖槽位引用、checked-out 对象、扩容/缩容、部分构造失败、GC、Root 销毁和 VM 重启。
4. 正常 Native Root 的两张 VM 池表已移除；普通 Pool 的 alloc/free/freeArray、直接 tryShrink、当前 Release 显式析构告警和维护适配已接到 C++；构造算法也已通过 Native 专用薄壳接到 C++；公开工具 Pool 的 VM 存储/对象模型及其他 SDK/DEBUG 诊断仍待推进。JSB 保留公开实例视图、元数据与用户回调适配，Web 及序列化职责不变。`Model` 当前薄壳构造仅补充 `_device`，这类实例适配在 C++ 绑定处理，不让原生工厂依赖执行该 TS 构造函数。

验收必须同时包含无 VM 的池/所有权验证、真实公开 API 的零引擎脚本区间、内置与用户工厂对照、实际点光/CSM/反射及后处理像素、完整 Windows 继承配置和发布回退。当前 Root 使用公开绑定启动创建、其他服务与管线状态、内部接口隐藏及整帧默认推广仍保留各自门禁。

C++ Node 以有序 IntrusivePtr 数组强持有内置组件，组件回指为非 owning Node 指针。内置组件沿实际 C++ 继承链执行生命周期。

Native 组件的逐类 JSB 薄壳提供公开 API、类注册和 TS 序列化。普通脚本访问已公开的内置实例。脚本派生或挂载用户组件在 Native 入口报错，Web 保持现有行为。[组件设计](native-component-lifecycle-design.md)

### 脚本公开面与 JSB 职责门禁（2026-11-27 确认）

2026-11-30 的[对象模型收口审计及后续增量](native-component-object-model-audit.md)记录了构造/挂载、内部组件所有权、原生复制、Prefab 和用户组件基类构造的分批进展。默认 Native 构造/数组已移除 isManagedComponent 与旧借用列表，OFF 回退边界另验；当前按 R0–R8 补齐状态宿主、脚本抽象、生成绑定和实现隐藏。已测路径零脚本不能替代这些门禁。

只有用户脚本 API 需要使用的类型才导出到脚本层。C++ 类型是否参与帧循环、是否被公开类型持有，都不能作为导出理由。逐类 `.jsb.ts` 薄壳仍按既定 Asset、Node、Component 及其公开子类范围建设；其余既有公开 API 按需绑定，不为所有原生类型生成薄壳。

| 对象或职责 | 最终位置与脚本可见性 |
| --- | --- |
| Scene、Node、Asset 和内置组件的公开类型 | 保持既有用户 API 和实例身份，脚本访问其 C++ 绑定；具体 Native 组件不允许脚本继承。 |
| Component | 提供内置组件的查询与基类视图。Native 运行时只接收已登记的内置类型。 |
| 已有公开 Director、Input、EventTarget 和事件对象 | 保留用户需要的订阅、操作和查询入口；运行时决策及状态由 C++ 实现，事件视图按需建立。 |
| NodeActivator、组件调度器、指针处理器、监听列表、缓存池和内部管理服务 | 留在 Native，不新增脚本构造器、公开声明、类注册或逐类薄壳。公开返回值不泄露这些实现对象。 |
| 运行时生命周期、队列、排序、派发、取消、有效性判断、池复用和清理 | 由 C++ 执行；用户覆写和运行时回调按现有绑定合同交付。加载期的准备回滚和原始异常传播由 JSB 加载入口编排。 |
| SWIG 生成绑定 | 根据真实 C++ 类型和公开 API 清单生成脚本绑定。Native 类下划线内部成员一律排除。根据 SWIG 配置重新生成产物。 |
| manual 适配器 | 参数与特殊值转换、显式公开调用、包装身份及异常边界。 |
| 脚本抽象与后端 | 通用绑定使用 se 与任务契约；具体 VM 类型只存在于后端实现。Inspector/覆盖率/堆快照等为可选测试能力，不参与业务选择，也不作为其他后端通过的证据。 |
| Native 专用 JSB 层 | 类薄壳适配公开 API、原型和元数据。加载入口复用 TS 序列化和反序列化，组装未激活的 Scene 与 Prefab 图，准备完成后提交给 Native。 |

`_install*` 以及 Director、Scheduler、Root、Node 和各 Native 组件上现存的下划线绑定均纳入 R7 退场。初始化、登记、队列、构图和提交由 C++ 宿主执行。JSB 和用户脚本只使用正式公开 API。验收同时检查 SWIG 生成产物、运行时的 `jsb` 属性和引擎脚本调用，检查范围包含静态成员和原型链。[R7 Native 内部 API 脚本导出门禁](native-binding-convergence-plan.md#r7-native-内部-api-脚本导出门禁)

C++ 代码遵守现有 [native/.clang-format](../native/.clang-format)，使用与 [Native 格式工作流](../.github/workflows/native-clang-format.yml) 一致的 clang-format 12.0.1 和 `--style=file`，提交前通过 `--dry-run --Werror`。命名、命名空间、头文件组织和对象管理写法沿用相邻 Cocos Native 代码。保持现有配置与忽略规则，不另设个人样式；近期相关实现的纯格式整理与功能修改分开提交。

每个后续关键节点增加以下门禁，并随功能验收一起记录：

- 列出新增或变更的用户导出，逐项对应已有用户 API 或明确的用户需求；内部实现类型的新增公开导出为零。
- 检查 `.jsb.ts` 是否处于类适配或加载边界。运行时状态、所有权、事件分发和帧调度由 C++ 持有；未激活图的组装与失败清理在加载入口完成。
- C++ 核心服务不依赖 JSB 构造内部类或运行 TS 算法。涉及 VM 的语义由原生绑定处理；无用户工作的运行区间同时验证没有引擎 TS 执行。
- 保持 Web 实现及公开 API 的既有行为，覆盖用户回调顺序、对象身份、异常、GC 与 VM 重启；完成关键节点后及时提交。

这组门禁约束后续实施，不追认现有过渡绑定已全部满足最终目标。

## 历史整帧 Native 交付条件

架构交付须通过 [R0–R8 门禁](native-binding-convergence-plan.md#实施顺序与阶段门禁)：无 VM 核心、后端无关的脚本合同、生成绑定、真实行为和逐配置发布分别提供证据。V8 的精确覆盖率不能代替真实非 V8 验收，基于 V8 的兼容层不计作非 V8。正常业务不依赖 TS 源码/坐标/SDK 指纹选择实现；资源指纹只作溯源。缺少调试观测不改变业务路径，内部类型不因生成绑定而公开。

在目标 Native 构建中，场景已就绪且没有用户 JS 工作到期时，从平台输入、帧开始、组件与系统更新，到渲染提交和帧末任务，**每一帧进入 JS 执行代码的次数均为 0**。即使这一帧发生原生输入、内置组件启停、绘制内容变化或组件销毁，该条件也适用。

JSB 复用 TS 加载与反序列化，组装未激活的 Scene 和 Prefab，Native Director 接收提交请求。启动、加载、实例化、切换和普通脚本主动调用公开 API 单列记录。已有独立定时器、异步回调与微任务按原公开合同单列。

先交付已约定的 2D 配置，再逐个覆盖其余受支持的内置模块。每份报告列出启用的模块、平台、脚本后端和渲染管线。已废弃、兼容和实验性组件沿用已有排除规则，SpriteRenderer 和 ModelRenderer 暂缓。[2D 逐类范围](native-2d-implementation-matrix.md)

## 历史帧入口归因

当前 Windows/V8 显式 Native Director 空场景已验证连续 60 帧和后续 10 帧零 API 进入、零实际 JS；以下为历史迁移记录。真实输入、窗口通知、内置组件和资源释放的条件路径仍须分别通过完整门禁，不能由空场景结果外推。[最新输入队列记录](native-input-runtime.md)

**2026-11-26 组件定时器连接与能力查询。** C++ Director 以配对引用计数保有当前 Scheduler；JSB 在原有 setScheduler 的字段赋值处同步所有权，覆盖登记期间的重入。NodeActivator 直接暂停/恢复目标，Component 在 onPreDestroy 入口取消定时器和 scheduleUpdate，保持 destroy() 的即时 onDisable 与延迟 onDestroy 顺序，省去对应的 script schedule/timers 转发。反序列化的脚本 uuid 与 C++ 运行时 ID 不同时，登记任务会同步实际目标键；没有差异时不额外分配字符串。C++ 同时直接查询 start/update/lateUpdate，普通组件不再执行默认 TS internal getter；用户实例、子类和 Proxy 的 accessor 仍按原生路径的约定解析。无钩子组件的启停、目标键变化和更换 Scheduler 的 BeforeCall API 进入均为 0，onEnable/onDisable 的一轮真实回调为 2 次。计时与生命周期轨迹通过 ON/OFF 对照、无 VM C++ 单测和 Windows 发布回退，空场景仍为 5 次 API 进入。[本批验收与复现](acceptance/native-2d-20261126/native-component-timers.json)

**观测口径补充：现有 V8 BeforeCall 计数是 API 进入次数，不等同于实际 JS 函数执行次数。** 本批证实，原始 C++ 属性读取会执行用户 getter，但其 BeforeCall 计数为 0；夹具另用 getter 调用轨迹验证执行与顺序。OFF 的 TS 组件调度在 disable/enable 期间读取两次 getter，原有 Native 路径只在 enable 查询一次，保持各自行为。历史进入计数继续作为 API 基线，不能单独证明整帧无 JS。最终签收前必须加入执行级观测，并以 getter/Proxy、监听器和 Promise 校准，覆盖未知的内置 TS getter。节点激活、输入，以及 preDestroy/release 薄壳维护也仍需迁移。

**2026-11-26 Scheduler 原生化后的最新复测。** 同一 JS 包的 Windows Release 开关对照中，原生驱动连续 60 个空场景稳态帧的 V8 API 进入均为 **5 次**，帧间为 0；旧驱动仍为 1 次 gameTick。剩余五项为输入、UITransform 排序、Widget.refreshScene、TS UI 脏队列、容器维护。C++ Director 的 System 数组已直接持有 `core::Scheduler`，时间缩放、更新列表、计时、暂停、到期及取消都在 C++ 执行。脚本改写 Scheduler.update 时才按原顺序交付该用户方法。初始化、未到期、暂停和取消后的定时器为 0 次进入，到期的一个回调为 1 次。[本批验收、完整逐帧数据和复现命令](acceptance/native-2d-20261126/native-scheduler.json)

### 历史 Native Scheduler 职责与门禁

Native 的 `scheduler.jsb.ts` 保留原公共类身份和参数适配，并通过内部控制器访问 C++ 状态；Web 的 Scheduler 源实现不变。这里没有使用旧 `base::Scheduler` 的 float 与补发规则：按 TS 语义使用 double，首次 tick 初始化，每个定时器每 tick 最多交付一次，以累计 elapsed 调用目标；重复登记只更新 interval，保留 delay、repeat 和时钟状态。负、零、正优先级更新列表保持各自的长度快照、锁定删除与重排规则。批量取消、暂停返回顺序及重复目标也按旧路径验证。

目标、回调、定时器和更新项通过原始指针与显式引用计数管理；当前接收者在取消、清空和失败回调期间保留引用。回调与脚本目标放在控制器包装对象的 V8 私有数据表中，独立 Scheduler 的自引用回调循环不会形成全局强根；登记在 Director 的系统由其所有权保活。VM 清理先释放任务，再清理包装对象。C++ 不参与 serialize/deserialize。

开关两侧的 120 组组合操作产生 82 条相同回调，另覆盖 delay/repeat、每帧单次交付、动态 update/getter、回调中取消重建、共享 ID 的目标身份、异常后的 elapsed、GC，以及原生系统对象身份和用户方法覆盖。C++ 无 VM 单测覆盖当前定时器清空后的存活与释放；Windows ON → OFF → ON、组件定时器与启停、销毁、相机/Canvas、字体、遮罩、GC 和 VM 重启回归通过。类型检查、7 套/40 项 Jest、原生 2D 和 HTML5 构建通过。组件定时器启停连接及其余输入/UI/维护路径仍需继续迁移，本批不签收整帧。

### 历史迁移记录

**2026-11-26 System 登记与调度后的复测。** 同一 JS 包与 Windows Release 开关对照，原生驱动连续 60 个空场景稳态帧均进入 V8 **6 次**，帧间为 0；旧驱动仍为 1 次 gameTick 嵌套执行全部工作。最新六项为：输入阶段、Scheduler.update、UITransform 排序、Widget.refreshScene、TS UI 脏队列及容器维护。原来的 systemsUpdate/systemsPostUpdate 整段 TS 遍历已移除，C++ 在原阶段逐系统调度；View、DynamicAtlasManager 继承的基础空方法不会执行 JS，其他实际运行逻辑仍须继续下沉，不能把它们的 ScriptSystem 适配视为 Native 实现。

`core::System` 与 `SystemScheduler` 使用原始指针和配对引用计数。优先级支持正负及小数，同优先级保持登记顺序；移除沿用快速删除后稳定排序，遍历保留原来按实时数组下标推进的行为，当前接收者在回调中移除或清空时仍存活。脚本方法在调用前解析，保留运行时赋值、原型变更、getter、double dt、this、异常身份和暂停语义。JSB 的 `_systems` 是原生登记表的查询视图，原来的 TS 数组不再驱动帧更新。已登记系统保活脚本实例，最终解绑及 VM 清理后释放。通过 C++ 无 VM 单测、开关两侧行为对照、Director/自动帧/事件回归、Windows 发布回退、原生 2D、类型检查、7 套/40 项 Jest 和 HTML5 构建。[验收、完整逐帧数据与复现命令](acceptance/native-2d-20261126/native-systems.json)

**2026-11-26 Node 属性信号交付。** ParentChanged、MobilityChanged、SiblingOrderChanged、LightProbeBakingChanged 已直接使用 C++ 监听表，移除四个 `_on...` TS 转发路径。原生信号测试覆盖父对象身份、null、无参数回调的五参数约定、事件顺序、targetOff 和 once；移除监听器后，五次信号的 V8 进入次数由 OFF 的 5 次降为 ON 的 0 次，once 完成后也恢复为 0。Windows Release ON → OFF → ON 及相机/Canvas、遮罩、字体、销毁、GC、VM 重启回归通过。该夹具直接发射 ParentChanged 信号，不等同于整个 reparent 操作零进入：ChildAdded/Removed、Reattach、SceneUpdated、SiblingIndexChanged 的层级/输入状态同步及 LayerChanged 渲染适配仍待迁移。[本批验收与复现命令](acceptance/native-2d-20261126/native-node-signals.json)

**2026-11-26 Node 变换通知交付。** 开启原生 Director 时，C++ 写入按需分配的双精度脚本缓存，JSB 以 Float64Array 适配既有 Vec3/Quat，保持 JS setter 的精度、原生变换失效和回调可见顺序。缓存与 C++ 权威变换分离，以显式引用计数管理 Node 和脚本缓冲区的生命周期；脚本保留变换视图不会保活 Node 包装对象，也不会在 Node 释放后悬空。C++ 不实现序列化，JSB 薄壳接收恢复和克隆时的缓存赋值。

同一组 position、rotation、scale、RTS 原生变换在无监听器时，V8 进入次数从 OFF 的 4 次降为 ON 的 0 次；四个 transform-changed 回调从 8 次降为 4 次；移除监听器后从 4 次降为 0 次；once 从 8 次降为 1 次。原生更新不再调用 `_onLocalPositionUpdated` 等脚本转发器，transform-changed 由 C++ 监听表按需交付。普通 Release ON → OFF → ON、相机/Canvas、字体、遮罩、GC、VM 重启、原生无 VM 单测、HTML5 构建及 7 套/40 项 Jest 回归通过。节点层级与其他属性通知仍待迁移，整帧仍为 7 次，不据此签收整帧。[变换验收与复现命令](acceptance/native-2d-20261126/native-node-transforms.json)

**2026-11-26 阶段 3 首批后的复测。** 新驱动的 60 个连续空场景稳态帧均进入 V8 7 次，随后帧间为 0 次；同一 JS 包在旧驱动下仍为每帧 1 次。新驱动的 7 次为五个过渡阶段（输入、系统 update、系统 postUpdate、TS UI 脏队列、容器维护）及两个 AFTER_UPDATE 监听器（UITransform 排序、Widget 管理器）。旧驱动把这些内部工作嵌套在一次 gameTick 中。此数据是剩余调用清单，不能据此声明性能改善或整帧签收；零进入门禁仍未通过。采样没有安装逐帧 JS 观察器，另外验证了一次监听器与 Promise 校准、后续 10 帧，以及场景准备失败、启动前回调异常、嵌套启动和 end 帧边界。[完整逐帧记录](acceptance/native-2d-20261126/native-frame-stage3-inventory.json)

**2026-11-25 Windows x64/V8 基线已实测。** 在没有组件、没有定时任务目标的空场景中，Debug 和 Release 的 60 个连续稳态帧均由 `EventDispatcher → gameTick` 进入 V8 一次。加入一次性 Director 监听器和 Promise 后，校准帧仍只有一次进入，监听器和 Promise 各执行一次。详见[采样口径、复现命令与逐帧数据](native-frame-baseline.md)。

| 入口 | 现状 | 对迁移的约束 |
| --- | --- | --- |
| 平台节拍与输入 | C++ Engine 广播 Tick，绑定层的 EventDispatcher 订阅 Tick 并调用全局 gameTick，同时订阅触摸、鼠标和键盘事件。Game 的 pacer 在正常运行时经 _updateCallback 调用 TS director.tick。 | 即使替换 Director 的内部实现，只要旧 gameTick 或输入转发仍被调用，整帧就会进入 JS。[Engine](../native/cocos/engine/Engine.cpp) · [EventDispatcher](../native/cocos/bindings/event/EventDispatcher.cpp) · [Game](../cocos/game/game.ts) |
| 场景与帧阶段 | TS Director 组织帧事件、输入、组件、系统、延迟销毁和渲染。Node 的 JSB 入口把 dispatchEvent 转交给 TS 的 NodeEventProcessor。 | 同时核对状态所有权和调用顺序。节点捕获、目标、冒泡期间，监听器可以同步改变传播结果。[Director](../cocos/game/director.ts) · [Node 绑定](../cocos/scene-graph/node.jsb.ts) · [节点事件](../cocos/scene-graph/node-event-processor.ts) |
| 绘制与帧末 | root.jsb.ts 包装 frameMove，刷新 Native UI 脏渲染器，再以 Director 帧号调用 C++ Root。Engine 在 Tick 后还调用 ScriptEngine::mainLoopUpdate，各脚本后端的处理不同。 | 移植脏队列刷新、帧号和内置管线回调。分别测量宿主维护和实际执行的 JS，包括异步任务，保留 Promise 的交付时机。[Root 薄壳](../cocos/root.jsb.ts) · [原生 Root](../native/cocos/core/Root.cpp) · [脚本后端](../native/cocos/bindings/jswrapper) |

## 分阶段交付

以下历史整帧阶段 0–6 保留当时的验收范围。当前实施按 R0–R8 执行，历史用户组件和混合场景不列入现行发布矩阵。

### 历史阶段 0–6 与当时的交接条件

**第八十四批已验收。** CSM/反射及 RGBE 依赖已接入 C++，真实点光、四级阴影与平面反射的变化、移除和恢复均有实际像素校验；修复原生非退化斜近平面投影及派生缓存，旧播放器六组矩阵检查及镜面输出失败单独校准。无脚本管理器时直接读取原生探针登记表，不新增脚本类型或 JSB 算法。普通与 loader 各两个 VM、每个 VM 200 个区间，仅故意断言保留三个诊断函数，其余无引擎脚本。165 组配置、普通 Release 回退、两个 C++ 文件格式和栈门禁通过，Web 不变。完整探针组件/管理器生命周期、状态权威、内部隐藏、整帧和默认启用仍未签收。[本批验收](acceptance/native-2d-20261129/native-builtin-shadow.json) · [职责与后续](native-input-runtime.md#第八十四批csm反射提交与斜近平面投影)

**第八十三批已验收。** Bloom setup、通用 pass 及 Kawase/Mipmap 编排已下沉 C++，真实两类 Bloom 与 HDR/FXAA/FSR 组合逐字节对照通过。私有管线服务保存已验证的 loader 闭包，避免调用用户 loader；未知 SDK/模块、用户方法覆写仍保留原路径。普通和 loader 各两个 VM、每个 VM 128 个区间，仅故意断言区间保留三个格式化函数，其余区间无引擎脚本。163 组配置、普通 Release 回退、三个 C++ 文件格式与栈门禁通过；普通 Release 只签收像素和行为，未变构建与资源证据明确继承。实际局部光着色、CSM/反射提交、完整状态和内部隐藏仍待完成，未签收整帧或默认启用。[本批验收](acceptance/native-2d-20261129/native-builtin-bloom.json) · [职责与验证范围](native-input-runtime.md#第八十三批bloom-编排与真实双滤波绘制)

| 阶段 | 依赖 | 实施内容 | 通过条件 |
| --- | --- | --- | --- |
| 0 · Windows/V8 API 基线与执行观测已校准 | 已签收的 2D 构建 | 在原生节拍、平台输入入口及 Native→JS 调用边界记录帧号、来源、目标、阶段和调用次数。对各后端补充 Promise、任务队列和引擎执行脚本的观测。枚举本配置实际注册的组件、系统、事件监听、定时任务和渲染回调。 | Windows/V8 通过 raw getter、Proxy、监听器和 Promise 校准，保留 60 帧及 gap 与后续 10 帧的实际执行范围。其他后端仍待支持验证；本阶段不签收整帧零 JS。 |
| 1 · 统一组件与场景对象（P0–P5 已交付） | 0 | 复用组件设计的 P0–P5。C++ Node 持有唯一组件数组，C++ 激活器和调度器管理顺序、重入和销毁。Sprite 直接绑定，ScriptComponent 持有用户脚本回调。先从 TS Director 的原阶段调用。 | 在失活节点恢复 Sprite 和用户脚本，验证引用身份、首次加载、启停、帧内增删、延迟销毁与 GC。两个组件共用一套调度器，每次回调只执行一次。[组件实施计划](native-component-lifecycle-design.md#11-分阶段实施计划) |
| 2 · 内置组件与资源（P6 四批已在 Windows/V8 验收） | 1 | 按现有清单迁移 UITransform、UIOpacity、Label、Graphics、Mask、RichText，再接 Camera、RenderRoot2D 和 Canvas。复用 2D Asset 绑定与序列化薄壳。盘点该构建实际用到的 Widget、UI 控件等 TS 内置组件，逐个迁移其运行行为。 | 含图集、字体、遮罩、离屏相机和 Canvas 的场景通过 M0–M6 适用回归。内置组件未通过 ScriptComponent 执行 TS 生命周期。每项暂未迁移的可选功能列出受影响的构建。 |
| 3 · 原生 Director（首批已验证，继续补齐门禁） | 1，可与 2 并行 | C++ 场景状态与阶段驱动已接入 Engine，自动帧接管原 RAF 队列槽位，保持用户 RAF 与 Promise 顺序。场景替换、常驻节点替换、暂停恢复、单步、reset/purge 已迁移。继续覆盖加载失败、切场景重入和完整逐帧计数；未完成的系统与输入使用过渡调用。 | 当前场景和帧号各有一个权威值。旧、新构建在相同输入下，帧事件、场景切换、系统插入点和销毁顺序一致。单步只推进一帧。 |
| 4 · 原生输入与事件派发（节点事件首批已验证） | 0，可与 1–3 并行；与 3 集成 | 节点捕获/目标/冒泡、监听登记及 Director 帧事件已接入 C++。继续将平台输入、命中测试、事件排序与内置控件接入原生路由，替换旧平台转发和 TS 输入缓存。 | 无用户监听器时输入仍可驱动原生内置控件，事件派发进入 JS 为 0。混合监听器保持优先顺序、target/currentTarget、停止传播、一次性监听及派发中增删监听的现有语义。无重复平台转发。 |
| 5 · 移除余下的引擎逐帧 JS 入口（系统调度和 Scheduler 已验证，其余待实施） | 2、3、4 | 按阶段 0 的清单迁移内置 System 的 update/postUpdate、通用调度的到期判断、2D 脏队列、渲染提交、节点变更标记和帧末维护。将 Native 平台的 gameTick、pacer、RAF、定时器和后台任务拆开，按实际工作交付用户回调。逐个核对内置管线、异步任务和 VM 后端，移除过渡调用。 | 纯内置场景在静止、连续变化、输入与销毁四种工况下逐帧为零。定时器未到期不进 JS，到期只调用目标，Promise 和用户 RAF 能按基线执行。任何未知来源的 JS 执行均须定位。 |
| 6 · 整帧平台签收与推广（待实施） | 5 | Windows Debug/Release 先验收，再对目标移动平台和脚本后端逐项复测。按同一口径推进其他受支持模块及其依赖，保留旧构建路径用于发布回退。Web/编辑器沿用 TS 实现并跑行为回归。 | 各声明支持的配置分别通过下表。可选模块启用后出现内置 TS 回调时，该配置继续处于迁移期。按平台和功能签收后再默认切换。 |

### 切换 Director 时保持的顺序

沿用现有正常帧的可观察顺序：BEGIN_FRAME → 输入 → BEFORE_UPDATE → 组件 start/update → 系统 update → 组件 lateUpdate → AFTER_UPDATE → 延迟销毁 → 系统 postUpdate → BEFORE_DRAW → 脏渲染器与 Root 提交 → AFTER_DRAW → 节点与帧末维护 → END_FRAME。沿用暂停时跳过更新段、仍可绘制的行为。现有 Root::frameMove 也清理 C++ CCObject 延迟销毁队列，迁移时按对象明确唯一提交点，避免组件销毁晚于系统 postUpdate 或被重复提交。[TS 帧顺序](../cocos/game/director.ts) · [Native 绘制提交](../native/cocos/core/Root.cpp)

### 节点事件首批后的交接门禁

C++ Node 按需分配事件处理器，原始指针配对引用计数保有派发期间的目标及路径节点。捕获路径在捕获前取得；冒泡路径在目标阶段之后重新取得，保留回调中重挂父节点的现有行为。once 在回调前移除，派发期间增删监听器沿用既有顺序。当前实现也保留目标捕获列表内部的 immediate-stop 边界，以及目标销毁后祖先仍可能继续冒泡的现有行为。

JS 回调放在所属 Node 包装对象的 V8 私有数据表中，未增加逐监听器的全局强根；自定义事件的脱离节点与自引用监听器已验证可以一起回收，指针事件仍依赖后续输入登记迁移。参数和事件对象仅在选中脚本监听器时适配，事件原型由 JSB 初始化时登记；回调中对 type、bubbles 和停止标记的修改会同步回 C++。纯 C++ Node 在没有 VM 的测试中完成创建、传播和释放；共享缓冲区在首次脚本访问时建立。没有监听器或接收者已失效的 C++ 派发都经过 V8 进入计数校验，结果为 0。

本批仍保留旧节点基础通知和输入路由。下一批移除这些转发前，必须一起接管它们的实际职责：子节点查询与顺序、层级变化后的命中/遮罩缓存、激活状态和脚本包装对象保活。保持子节点查询反映 C++ 数组，避免为纯原生新增节点无条件创建 JS 包装对象；已经承载脚本字段或监听器的包装对象必须随原生所有权存活，并在脱离、销毁与 VM 清理后释放。通过原生创建、重挂、排序、销毁时的零进入测试和脚本身份/GC 回归后，再删除对应 TS 内部通知。平台输入随后复用同一事件处理器，继续验证命中、优先级和取消语义。

## 历史整帧验收

### 历史 EventDispatcher 退场方案

阶段 3 接管 Tick，阶段 4 接管输入传播。待阶段 5 完成 RAF、定时器和异步任务的按需交付后，可移除 `Tick → gameTick`。触摸、鼠标、键盘和手柄直接送入原生输入系统；窗口尺寸、方向、前后台、低内存、关闭和 VM 重启交给对应的原生服务。默认派发由原生服务消费。现行显式公开通知通过正式 API 验收，旧包事件入口随 R7 删除。[现有事件订阅和清理](../native/cocos/bindings/event/EventDispatcher.cpp)

删除整个类前还需迁移 Java XR 对 `doDispatchJsEvent` 的直接调用，覆盖手柄和头显姿态、XR 事件、左右眼渲染开始与结束。新桥接须在 VM 清理前释放脚本句柄，重启后避免重复订阅。阶段 6 按受支持配置验证这些路径、已有公开脚本通知和测试宿主后，移除 Engine 的 init/destroy、总头文件与平台 include、CMake 源清单以及旧实现。原生事件总线继续服务 C++ 订阅者。[XR 调用点](../native/cocos/platform/java/modules/XRInterface.cpp) · [Engine](../native/cocos/engine/Engine.cpp) · [构建清单](../native/CMakeLists.txt)

### 逐帧计数与回归场景

计数覆盖平台泵、Engine 的 BeforeTick 至 AfterTick，以及两帧之间的输入与宿主回调。逐帧要求零引擎 JS、零 VM API 入口。普通脚本显式调用、加载期与观察器正校准分别采样。

| 场景 | 判定 |
| --- | --- |
| 纯内置稳态 | 用原生夹具驱动纹理切换、节点变换、内置控件输入与启停销毁；逐帧记录进入 JS 为 0，并对照绘制结果、事件、帧数和资源释放，排除跳过整帧造成的假通过。 |
| 普通脚本公开 API | 经公开 API 创建、查询和操作内置对象，检查实例身份、属性、失败结果和随后纯内置帧恢复零入口。 |
| 场景切换与异常 | JSB/TS 读写 Scene、Prefab 和 Asset 的帧记录为加载帧。覆盖持久节点、异步加载失败和销毁中再切场景，确认新场景激活一次，旧监听器与脚本保活释放，返回稳态后逐帧为零。 |
| 回退 | 用旧启动配置重载同一场景验证回退，避免在运行中同时开启两个驱动。性能（CPU 帧时、分配、GC、跨桥次数）不在当前验收范围，仅作历史记录；像素和行为仍须验证。 |

P6 清单中的十个类型已在 Windows/V8 配置直接绑定。第四批覆盖 Camera、RenderRoot2D 和 Canvas 的 C++ 生命周期、根节点所有权及离屏相机。Widget 首次对齐、窗口及设计分辨率通知仍经现有 JSB 接口，Director 和事件派发按整帧计划继续迁移。[首批记录](acceptance/native-2d-20261126/ui-components.json) · [第二批记录](acceptance/native-2d-20261126/renderer-components.json) · [第三批记录](acceptance/native-2d-20261126/composite-components.json) · [第四批验收记录](acceptance/native-2d-20261126/camera-canvas.json)

组件 P7 于 2026-11-26 按用户指示签收，范围为 Windows MSVC x64/V8 单配置 Release 默认开启和 ON → OFF → ON 发布回退，包含已记录的性能差异。其余配置默认关闭，按对应验证结果逐步推广。原生 Director、输入与整帧默认切换按本计划继续推进。[组件签收记录](acceptance/native-2d-20261126/component-default-release.json) · [回退记录](acceptance/native-2d-20261126/component-release-rollback.json)

Prefab 缓存归属增量：JSB 创建函数与 C++ Prefab 共享同一 Cache，资源图内引用与独立原生引用分开参与 GC；资源原生持有、共享/替换/解绑、异常、环回收及 VM 重启增加专项。已编译缓存的默认 C++ 实例化入口复用该后端并由 C++ 完成拓扑准备与批次创建。此项不等于完整图内核或所有策略入口统一；显式原生图的脚本投影、未编译阶段的自动脚本适配、自定义 adapter、活跃根、嵌套/覆盖和 Scene/SceneGlobals 继续推进。详见[缓存归属设计与范围](native-prefab-runtime.md#prefab-与创建函数共享缓存归属)及[检查点](acceptance/native-2d-20261130/native-prefab-cache-owner-checkpoint.json)。当前总验收仍以 `1a53408485` 的已签收范围为准，后续增量不自动关闭整帧发布门禁。

Prefab 变换字段增量：有序核心执行器接管 `_lpos`、`_lrot`、`_lscale` 十个数值成员的原生镜像写入，保留逐成员默认省略、用户覆盖和原有批次同步点。以修改前冻结播放器核对用户可观察的构造、getter、setter 和异常顺序，再验证实际核心写入及普通 Release。此项仍属于原生字段写入推进，不能据此签收完整图拓扑内核或整帧目标。[职责与限制](native-prefab-runtime.md#变换值类型补丁的核心执行) · [专项检查点](acceptance/native-2d-20261130/native-prefab-transform-members-checkpoint.json)

Prefab 默认 C++ 入口增量：SINGLE/MULTI/AUTO 自动适配已有脚本投影，核心持有策略、计数、同一调用者事务及缓存结果图的准备/批次创建；原生独立 Prefab 无需 JS 包装即可持有函数缓存。补充真实原生位置、用户默认工厂覆盖、GC、栈资源和跨 VM 失效验证，修复复用事务提前编译及用户 Node 变换镜像覆盖问题。源图/缓存索引合并、显式原生缓存的脚本投影、活跃根、嵌套/覆盖与 Scene/SceneGlobals 仍未完成；现有完整 Windows 基线与发布门禁不变。[职责与验收](native-prefab-runtime.md#默认-c-入口的脚本实例适配) · [检查点](acceptance/native-2d-20261130/native-prefab-cpp-runtime-checkpoint.json)

Prefab 共享目标登记增量：源图地址映射与缓存行索引访问同一个 `NodeCloneContext` 目标表，事务统一持有每个实际对象，缓存视图不再保存另一份目标数组。C++ 缓存直接调用同一原生计划执行体，公开创建函数只提供 VM 入口。目标身份统一不代表拓扑/字段执行内核完成，后续继续合并普通图和缓存的调度，再推进活跃根、嵌套与场景。[职责与成本](native-prefab-runtime.md#源图与缓存共用目标对象登记表) · [检查点](acceptance/native-2d-20261201/native-prefab-shared-registry-checkpoint.json)

Prefab 共享依赖执行器增量：普通复制/原生快照的构造、配置、拓扑和有效性操作，与缓存字段依赖交给同一个 `NodeCloneProgram` 调度，保留两种路径原有的顺序。原缓存循环已移除，执行器不含 VM 或序列化类型、不导出到玩家脚本。缓存拓扑提交协议、源图发现、剩余字段、活跃根、嵌套与场景仍需统一和验证，整帧及发布门禁保持开放。[设计与验收](native-prefab-runtime.md#普通图与缓存共用原生依赖执行器) · [检查点](acceptance/native-2d-20261201/native-prefab-shared-kernel-checkpoint.json)

Prefab 暂存拓扑增量：子树导入的遍历、重复验证、重入和引用保活，以及组件列表的前缀/后缀替换与回滚移到 `NodeCloneTopology`。绑定保留有效脚本投影与原始异常，未改 JSB 薄壳。普通连接与缓存投影仍需继续合并为完整图协议，源图发现、全部字段、活跃根、嵌套与场景门禁不变。[职责与失败范围](native-prefab-runtime.md#暂存拓扑导入与组件替换事务) · [检查点](acceptance/native-2d-20261201/native-prefab-topology-core-checkpoint.json)

Prefab 源图发现增量：普通源图与暂存 Native 拓扑共用迭代遍历，组件改为枚举辅助依赖，保留可见边和组件后序；批次创建也移除递归。新增预收集独立根用例复现并修复了构造顺序问题，20,000层发现与批次创建单列验证。V8 字段捕获、完整原生字段、活跃根、嵌套/覆盖及 Scene/SceneGlobals 继续推进，不据此签收完整图或整帧。[设计与限制](native-prefab-runtime.md#源图发现与暂存导入共用遍历) · [检查点](acceptance/native-2d-20261201/native-prefab-source-discovery-checkpoint.json)

颜色默认值比较增量：Native Director 路径的公开 `Color.equals` 改为原生绑定，保留逐通道动态读取、短路、falsy 返回值和原始脚本异常。冻结播放器对照、ON/OFF 与普通 Release 通过；颜色比较及选定颜色/控件/Prefab 回归626个区间为零引擎 JS。缓存4个区间移除该 TS 函数，但缓存其他残留仍为6个区间；本批不签收完整 Windows 队列、发布回退、性能、稳定性或整帧。[职责与覆盖](native-prefab-runtime.md#原生颜色默认值比较) · [检查点](acceptance/native-2d-20261201/native-color-equals.json)

组件字段访问增量：Widget 薄壳仅补充末尾声明信息，26个访问器与两个转发方法由 C++ 适配；Mask.type 和 UITransform 的四个视图 getter 也由 C++ 提供。保留动态覆写、函数形状、视图身份与原始异常，实际复现并修复原生代理的原型构造器身份问题。最终 ON/OFF 与普通 Release 通过，338个专项区间加选定回归共1,260个区间为零引擎 JS，用户尺寸回调仍执行。旧 SDK 的304个兼容残留、缓存6个残留和组件类型2个残留继续计数；完整字段、图协议及整帧/发布门禁不因此关闭。[职责与限制](native-prefab-runtime.md#widget-转发与组件视图读取) · [检查点](acceptance/native-2d-20261201/native-widget-properties.json)

组件默认值工厂增量：薄壳为18个内置工厂补充声明，C++ 用原函数身份的私有 Map 创建默认值，保留用户工厂、动态常量/方法、父类和构造目标。206个专项及选定回归共720个区间为零引擎 JS；组件类型的两个残留消除，缓存残留由6降为4。最终 ON/OFF 与普通 Release、归属/GC、VM 重启、TypeScript 和 C++ 格式检查通过，旧 SDK 与其余默认值残留继续计数。没有改 Web 或增加 C++ 序列化，完整图、整帧与发布门禁保持开放。[职责与覆盖](native-prefab-runtime.md#内置组件默认值工厂的原生创建) · [检查点](acceptance/native-2d-20261201/native-component-default-factories.json)

Vec3 值操作增量：`v3`、clone、静态/实例近似和严格比较接入 C++，复用既有 set，保留原类型身份及用户静态覆写/转换顺序。专项与选定回归共966个区间为零引擎 JS；另两个直接构造区间仍执行 TS，明确记录为未完成。通用默认值残留8降至6，缓存残留仍为4。构造器替换须先完成相关静态自调用、用户接收者和闭包缓存的归属统一，再接其余 API；完整 Vec3、图协议、整帧和发布门禁保持开放。[职责与前置门禁](native-prefab-runtime.md#vec3-工厂克隆与比较) · [检查点](acceptance/native-2d-20261201/native-vec3-values.json)

Vec3 静态依赖增量：C++ 接管16个静态运算、投影和正交生成方法，复用既有静态 set，保留原类型、动态调用接收者及 getter/转换顺序。冻结播放器对照、ON/OFF 与普通 Release 通过；416个专项区间和选定回归共1,382个区间为零引擎 JS。直接构造的两个区间、缓存4个残留和其他默认值6个残留仍计数；闭包缓存、角度及旋转辅助依赖继续推进。本批未改 JSB/Web，不关闭完整 Windows、构造器、完整 Vec3、图协议或整帧发布门禁。[职责与限制](native-prefab-runtime.md#vec3-静态运算与投影依赖) · [检查点](acceptance/native-2d-20261201/native-vec3-static.json)

Vec3 插值依赖增量：angle、signedAngle、slerp、transformQuat 由 C++ 执行，私有缓存随对应函数状态保存，保留动态覆写、重入和转换顺序。最终 ON/OFF 与普通 Release 通过；298个专项区间和既有回归合计1,680个区间为零引擎 JS。缓存删除后仍有可达对象，回收门禁未签收；继续排查既有函数保活并验证独立保留/释放，再推进原生构造器及其余 API。直接构造、完整图、整帧及发布门禁保持开放，JSB/Web 未改。[职责与缓存观察](native-prefab-runtime.md#vec3-夹角插值与私有缓存) · [检查点](acceptance/native-2d-20261201/native-vec3-interpolation.json)

Vec3 缓存归属修复：堆快照定位到 Camera 坐标绑定长期持有安装用 vectorDescriptors，C++ 改为仅保存运行时所需的类型和缓冲区。ON 两个 VM、普通 Release 两个 VM 与 OFF 一个 VM 验证函数保留、公开替换、独立保留和释放后缓存回收，更新上一检查点的局部缓存门禁。Camera 坐标与视图冻结播放器对照及既有回归共1,914个区间为零引擎 JS；JSB/Web 未改。继续验证原生 Vec3 构造器类型身份与派生行为，完整 Windows、完整数学 API、图协议及整帧发布门禁不变。[根因与验收](native-prefab-runtime.md#vec3-缓存随函数保留与释放) · [检查点](acceptance/native-2d-20261201/native-vec3-cache-owner.json)

Vec3 构造入口增量：Native 模块覆盖统一公开及内部 Vec3 导入，JSB 只声明原类型/描述符/注册表，C++ 接管构造与派生 newTarget。原实现保留为与 Web 文件逐字节一致的 Native 兼容快照，Web 源码不改。68个构造专项与既有回归共1,984个区间为零引擎 JS；两个直接构造残留消除，缓存4降至2、其他默认值6降至2。ON/OFF、普通 Release、私有缓存释放与旧 SDK 身份回归通过；旧 SDK 两个构造区间仍执行 TS。余下警告路径、完整数学 API、图协议和整帧发布门禁继续推进。[类型身份与验收](native-prefab-runtime.md#vec3-原生构造器与统一模块导入) · [检查点](acceptance/native-2d-20261201/native-vec3-constructor.json)

日志与 ID 增量：C++ 接管 warn/error 转发和六个既有 ID/消息入口，保留动态后端、转换顺序、函数形状与用户格式化覆写。真实 Release/DEBUG SDK 各114个专项区间分别为零引擎 JS和两个明确记录的正则覆写兼容区间，普通 Release 复核一致；默认值34个区间的残留消除，合计2,244个选定区间为零。兼容属性仍有两个缓存残留，默认断言失败仍有两个旧残留；额外 OFF 默认值 v1 错误由冻结基线复现并保留，不签收完整回退。继续这些未完成路径及完整图协议，Web 未改，整帧与发布门禁保持开放。[行为、负向证据与范围](native-prefab-runtime.md#原生日志转发与-id-消息格式化) · [检查点](acceptance/native-2d-20261201/native-diagnostic-ids.json)

默认断言增量：C++ 复用私有格式化状态执行标准失败后端，保留动态 Error 构造、原始异常、参数迭代与用户后端。真实 Release/DEBUG SDK 各40个专项区间由36个引擎残留降至零；内置 Camera 两个失败残留消除，126个区间全为零，合计2,490个选定区间为零。普通 Release、OFF 与旧 SDK 行为回归通过，兼容路径仍如实计数；JSB/Web 未改。兼容属性、正则覆写格式化、OFF 默认值错误及整帧发布门禁保持开放。[所有权与验收](native-prefab-runtime.md#默认断言失败的原生执行) · [检查点](acceptance/native-2d-20261201/native-diagnostic-assert.json)

Native OFF 回退修复：Native 专用 JIT 兼容实现通过 finally 清除失败遍历的标记，避免下一次编译引用未声明的 v1；函数值类型成员经原有函数引用表保存身份。Web 源码及 C++ ON 执行路径不改。冻结旧 SDK 实际复现标记泄漏、v1 和函数身份丢失；新 SDK 的 OFF 默认值17个区间、异常恢复两个 VM 通过，ON 与选定回归共420个区间为零引擎 JS。既有 Vec2 公开/词法构造器接收者差异仍单列，未签收完整 ON/OFF 一致性。缓存两个残留、完整图、完整 Windows 队列、七配置回退、启动稳定性、性能、其他平台及整帧门禁保持开放。[根因与范围](native-prefab-runtime.md#native-off-jit-失败恢复) · [检查点](acceptance/native-2d-20261201/native-jit-cleanup.json)

Vec2 比较增量：Native 模块覆盖统一公开/内部 Vec2 导入，C++ 接管四个静态/实例比较方法，JSB 仅补充描述符，Web 不改。250个比较区间由242个引擎残留降至零，保留数值、重复 getter/转换、短路与函数形状。公开静态覆写接收者与 Sprite._fillCenter 工厂父类 newTarget 的身份按统一类型修正，逐项记录；OFF 默认值公开轨迹现与 ON 一致。ON/OFF、普通 Release、旧 SDK 兼容、格式与 TypeScript 检查通过，选定回归共1,472个区间为零；旧 SDK242个比较残留与缓存两个残留继续计数。其余 Vec2 API、完整图/场景、完整 Windows 队列和整帧发布门禁仍开放。[职责与身份修正](native-prefab-runtime.md#vec2-比较与统一-native-导入) · [检查点](acceptance/native-2d-20261201/native-vec2-values.json)
