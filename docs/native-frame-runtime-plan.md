# 原生平台整帧执行迁移计划

P2 的实现基线为 2026-11-25 的 v4 提交 `52f799d64d`。P3–P5 验收范围见下表。整帧阶段 0–6 描述从平台节拍到渲染和帧末的迁移。组件阶段 P0–P7 描述其中的组件生命周期工作。M0–M6 是已签收的 Windows 2D 渲染工作，提供像素与性能基线。

## 已交付与下一步

| 交付 | 已验证范围 | 后续依赖 |
| --- | --- | --- |
| Windows 2D M0–M6 · `d0a2554f5c` | 已有原生渲染后端、资源适配和 Windows Debug/Release 回归。[签收记录](native-2d-m6-gate.md#windows-overall) | 直接绑定与生命周期切换后复跑相同绘制场景。 |
| 整帧阶段 0 · `5a54544726` | Windows/V8 空场景 60 个连续稳态帧，每帧进入 V8 一次。[整帧基线](native-frame-baseline.md) | 用同一计数口径验收 Director、事件和帧末任务。 |
| 组件 P0、P1 · `af91bc5586`、`d4094d19e7` | 磁盘 Prefab 混合生命周期轨迹已归档。C++ Node 持有强引用组件数组，ScriptComponent 已具备类 ID、执行顺序和回调能力位。 | P3 复用基线校验状态转换和回调顺序。 |
| 组件 P2 · `52f799d64d` | Windows/V8 显式开启 `CC_NATIVE_COMPONENT_API` 时，Sprite 直接绑定，Node API 与 Prefab 引用返回同一实例。通过 14 项 API 断言，开关两侧混合轨迹均为 47 条。[P2 验收](native-component-lifecycle-design.md#p2薄壳和实例身份) | 开关默认关闭。 |
| 组件 P3 · `40c0c7b64a` | C++ 已接管激活与启停。Sprite 的四次原生回调和脚本轨迹与 P0 基线对齐。[P3 验收记录](acceptance/native-2d-20261125/component-activation.json) | 为 P4 提供有效启停状态。 |
| 组件 P4 · Windows/V8 Release | C++ 接管 start/update/lateUpdate 的排序、登记与执行，保留 Director 中的系统更新位置。[P4 验收记录](acceptance/native-2d-20261125/component-scheduler.json) | P5 接管延迟销毁和解绑。 |
| 组件 P5 · Windows/V8 Release | C++ 统一提交组件、节点和其他 CCObject，验证脚本解绑、进程内 VM 重启和重载 Prefab 后共享图集的实际绘制。[P5 验收记录](acceptance/native-2d-20261126/component-destruction.json) | P6 扩展其余 9 个直接绑定组件。 |
| 整帧阶段 3 首批 · Windows x64/V8 Release，显式 `CC_NATIVE_DIRECTOR=ON` | C++ Director 接管自动帧、场景选择、常驻节点交接、帧号、暂停恢复、单步、reset/purge；C++ 管理 RAF/全局定时器队列和 Director 监听表。原生 Root 的提交/渲染通知直接派发监听器。[本批记录](acceptance/native-2d-20261126/native-director-stage3.json) | 默认 OFF。输入、系统、TS UI 脏队列和可伸缩容器仍经具名阶段桥接；继续阶段 3 异常/重入扩展和阶段 4、5，不能视为整帧签收。 |

## 运行时职责

C++ Node 用原始 `Component *` 数组按挂载顺序保有组件，挂载与移除配对引用计数。组件反向指向 Node。内置组件沿各自的 C++ 继承链实现生命周期；Sprite、Label、Mask、Graphics 经 UIRenderer 继承 Component。ScriptComponent 直接继承 Component，C++ 执行器在对应阶段按回调能力位调用用户实例，保持脚本的 `this` 和执行顺序。

Native 组件的逐类 JSB 薄壳直接适配绑定类型，提供脚本访问、类注册和 TS 序列化。脚本可继承公共 Component，具体 Native 组件只允许访问。面向用户的声明保留组件查询、属性和事件订阅等公开 API。工厂挂载、保活、激活批次和帧阶段推进属于绑定内部接口。平台接入采用 Native 专用 C++、JSB 和构建替换入口，Web 源实现沿用原路径。[组件设计](native-component-lifecycle-design.md) · [逐类清单与资源依赖](native-2d-implementation-matrix.md)

## 交付条件

在目标 Native 构建中，场景已就绪且没有用户 JS 工作到期时，从平台输入、帧开始、组件与系统更新，到渲染提交和帧末任务，**每一帧进入 JS 执行代码的次数均为 0**。即使这一帧发生原生输入、内置组件启停、绘制内容变化或组件销毁，该条件也适用。

有用户工作时，C++ 在原定阶段调用对应 JS 函数，返回后继续原生流程。用户工作包括 ScriptComponent 生命周期、帧或节点监听器、定时器、自定义系统、用户提交的异步回调和微任务。引擎内部注册的 TS 监听器或系统仍计为引擎工作。Scene、Prefab、Asset 的序列化和反序列化继续由 JSB 薄壳接入 TS；启动、加载、恢复等帧单列记录，恢复完成后重新验证稳态。

先交付已约定的 2D 配置，再逐个覆盖其余受支持的内置模块。每份报告列出启用的模块、平台、脚本后端和渲染管线。已废弃、兼容和实验性组件沿用已有排除规则，SpriteRenderer 和 ModelRenderer 暂缓。[2D 逐类范围](native-2d-implementation-matrix.md)

## 当前每帧仍进入 JS 的位置

**2026-11-26 阶段 3 首批后的复测。** 新驱动的 60 个连续空场景稳态帧均进入 V8 7 次，随后帧间为 0 次；同一 JS 包在旧驱动下仍为每帧 1 次。新驱动的 7 次为五个过渡阶段（输入、系统 update、系统 postUpdate、TS UI 脏队列、容器维护）及两个 AFTER_UPDATE 监听器（UITransform 排序、Widget 管理器）。旧驱动把这些内部工作嵌套在一次 gameTick 中。此数据是剩余调用清单，不能据此声明性能改善或整帧签收；零进入门禁仍未通过。采样没有安装逐帧 JS 观察器，另外验证了一次监听器与 Promise 校准、后续 10 帧，以及场景准备失败、启动前回调异常、嵌套启动和 end 帧边界。[完整逐帧记录](acceptance/native-2d-20261126/native-frame-stage3-inventory.json)

**2026-11-25 Windows x64/V8 基线已实测。** 在没有组件、没有定时任务目标的空场景中，Debug 和 Release 的 60 个连续稳态帧均由 `EventDispatcher → gameTick` 进入 V8 一次。加入一次性 Director 监听器和 Promise 后，校准帧仍只有一次进入，监听器和 Promise 各执行一次。详见[采样口径、复现命令与逐帧数据](native-frame-baseline.md)。

| 入口 | 现状 | 对迁移的约束 |
| --- | --- | --- |
| 平台节拍与输入 | C++ Engine 广播 Tick，绑定层的 EventDispatcher 订阅 Tick 并调用全局 gameTick，同时订阅触摸、鼠标和键盘事件。Game 的 pacer 在正常运行时经 _updateCallback 调用 TS director.tick。 | 即使替换 Director 的内部实现，只要旧 gameTick 或输入转发仍被调用，整帧就会进入 JS。[Engine](../native/cocos/engine/Engine.cpp) · [EventDispatcher](../native/cocos/bindings/event/EventDispatcher.cpp) · [Game](../cocos/game/game.ts) |
| 场景与帧阶段 | TS Director 组织帧事件、输入、组件、系统、延迟销毁和渲染。Node 的 JSB 入口把 dispatchEvent 转交给 TS 的 NodeEventProcessor。 | 同时核对状态所有权和调用顺序。节点捕获、目标、冒泡期间，监听器可以同步改变传播结果。[Director](../cocos/game/director.ts) · [Node 绑定](../cocos/scene-graph/node.jsb.ts) · [节点事件](../cocos/scene-graph/node-event-processor.ts) |
| 绘制与帧末 | root.jsb.ts 包装 frameMove，刷新 Native UI 脏渲染器，再以 Director 帧号调用 C++ Root。Engine 在 Tick 后还调用 ScriptEngine::mainLoopUpdate，各脚本后端的处理不同。 | 移植脏队列刷新、帧号和内置管线回调。分别测量宿主维护和实际执行的 JS，包括异步任务，保留 Promise 的交付时机。[Root 薄壳](../cocos/root.jsb.ts) · [原生 Root](../native/cocos/core/Root.cpp) · [脚本后端](../native/cocos/bindings/jswrapper) |

## 分阶段交付

| 阶段 | 依赖 | 实施内容 | 通过条件 |
| --- | --- | --- | --- |
| 0 · Windows/V8 基线已完成 | 已签收的 2D 构建 | 在原生节拍、平台输入入口及 Native→JS 调用边界记录帧号、来源、目标、阶段和调用次数。对各后端补充 Promise、任务队列和引擎执行脚本的观测。枚举本配置实际注册的组件、系统、事件监听、定时任务和渲染回调。 | 用现有包查出空场景中的 gameTick，能区分用户回调、引擎回调和 JS→Native 调用。用一个已知用户监听器及一个异步回调校验计数与归因。 |
| 1 · 统一组件与场景对象（P0–P5 已交付） | 0 | 复用组件设计的 P0–P5。C++ Node 持有唯一组件数组，C++ 激活器和调度器管理顺序、重入和销毁。Sprite 直接绑定，ScriptComponent 持有用户脚本回调。先从 TS Director 的原阶段调用。 | 在失活节点恢复 Sprite 和用户脚本，验证引用身份、首次加载、启停、帧内增删、延迟销毁与 GC。两个组件共用一套调度器，每次回调只执行一次。[组件实施计划](native-component-lifecycle-design.md#11-分阶段实施计划) |
| 2 · 内置组件与资源（P6 四批已在 Windows/V8 验收） | 1 | 按现有清单迁移 UITransform、UIOpacity、Label、Graphics、Mask、RichText，再接 Camera、RenderRoot2D 和 Canvas。复用 2D Asset 绑定与序列化薄壳。盘点该构建实际用到的 Widget、UI 控件等 TS 内置组件，逐个迁移其运行行为。 | 含图集、字体、遮罩、离屏相机和 Canvas 的场景通过 M0–M6 适用回归。内置组件未通过 ScriptComponent 执行 TS 生命周期。每项暂未迁移的可选功能列出受影响的构建。 |
| 3 · 原生 Director（首批已验证，继续补齐门禁） | 1，可与 2 并行 | C++ 场景状态与阶段驱动已接入 Engine，自动帧接管原 RAF 队列槽位，保持用户 RAF 与 Promise 顺序。场景替换、常驻节点替换、暂停恢复、单步、reset/purge 已迁移。继续覆盖加载失败、切场景重入和完整逐帧计数；未完成的系统与输入使用过渡调用。 | 当前场景和帧号各有一个权威值。旧、新构建在相同输入下，帧事件、场景切换、系统插入点和销毁顺序一致。单步只推进一帧。 |
| 4 · 原生输入与事件派发（待实施） | 0，可与 1–3 并行；与 3 集成 | 将平台输入接入 C++ 路由，迁移命中测试、事件排序、节点捕获/目标/冒泡和 Director 帧事件。原生统一登记监听顺序，JSB 提供 on、once、off 和 dispatchEvent。仅在轮到 JS 监听器时同步跨桥。 | 无用户监听器时输入仍可驱动原生内置控件，事件派发进入 JS 为 0。混合监听器保持优先顺序、target/currentTarget、停止传播、一次性监听及派发中增删监听的现有语义。无重复平台转发。 |
| 5 · 移除余下的引擎逐帧 JS 入口（待实施） | 2、3、4 | 按阶段 0 的清单迁移内置 System 的 update/postUpdate、通用调度的到期判断、2D 脏队列、渲染提交、节点变更标记和帧末维护。将 Native 平台的 gameTick、pacer、RAF、定时器和后台任务拆开，按实际工作交付用户回调。逐个核对内置管线、异步任务和 VM 后端，移除过渡调用。 | 纯内置场景在静止、连续变化、输入与销毁四种工况下逐帧为零。定时器未到期不进 JS，到期只调用目标，Promise 和用户 RAF 能按基线执行。任何未知来源的 JS 执行均须定位。 |
| 6 · 整帧平台签收与推广（待实施） | 5 | Windows Debug/Release 先验收，再对目标移动平台和脚本后端逐项复测。按同一口径推进其他受支持模块及其依赖，保留旧构建路径用于发布回退。Web/编辑器沿用 TS 实现并跑行为回归。 | 各声明支持的配置分别通过下表。可选模块启用后出现内置 TS 回调时，该配置继续处于迁移期。按平台和功能签收后再默认切换。 |

### 切换 Director 时保持的顺序

沿用现有正常帧的可观察顺序：BEGIN_FRAME → 输入 → BEFORE_UPDATE → 组件 start/update → 系统 update → 组件 lateUpdate → AFTER_UPDATE → 延迟销毁 → 系统 postUpdate → BEFORE_DRAW → 脏渲染器与 Root 提交 → AFTER_DRAW → 节点与帧末维护 → END_FRAME。沿用暂停时跳过更新段、仍可绘制的行为。现有 Root::frameMove 也清理 C++ CCObject 延迟销毁队列，迁移时按对象明确唯一提交点，避免组件销毁晚于系统 postUpdate 或被重复提交。[TS 帧顺序](../cocos/game/director.ts) · [Native 绘制提交](../native/cocos/core/Root.cpp)

## 整帧验收

### 旧 EventDispatcher 的移除条件

阶段 3 接管 Tick，阶段 4 接管输入传播。待阶段 5 完成 RAF、定时器和异步任务的按需交付后，可移除 `Tick → gameTick`。触摸、鼠标、键盘和手柄直接送入原生输入系统；窗口尺寸、方向、前后台、低内存、关闭和 VM 重启交给对应的原生服务。用户注册的监听器由这些服务在需要时通过 JSB 调用。无 JS 监听器时，原生处理照常执行，可跳过 JS 参数构造。[现有事件订阅和清理](../native/cocos/bindings/event/EventDispatcher.cpp)

删除整个类前还需迁移 Java XR 对 `doDispatchJsEvent` 的直接调用，覆盖手柄和头显姿态、XR 事件、左右眼渲染开始与结束。新桥接须在 VM 清理前释放脚本句柄，重启后避免重复订阅。阶段 6 按受支持配置验证这些路径、已有公开脚本通知和测试宿主后，移除 Engine 的 init/destroy、总头文件与平台 include、CMake 源清单以及旧实现。原生事件总线继续服务 C++ 订阅者。[XR 调用点](../native/cocos/platform/java/modules/XRInterface.cpp) · [Engine](../native/cocos/engine/Engine.cpp) · [构建清单](../native/CMakeLists.txt)

### 逐帧计数与回归场景

计数覆盖平台泵、Engine 的 BeforeTick 至 AfterTick 及两帧之间的输入和宿主回调。用原生时钟关联帧间事件，记录无法归属的入口。区分执行 JS 的进入次数、实际 JS 回调数及纯 VM 维护。微任务可能在一次进入中执行多个回调，单看 JSB 函数计数会漏掉这类工作。已完成加载且无用户工作的一帧以最大进入次数 **0** 验收，不能用平均值掩盖偶发调用。

| 场景 | 判定 |
| --- | --- |
| 纯内置稳态 | 用原生夹具驱动纹理切换、节点变换、内置控件输入与启停销毁；逐帧记录进入 JS 为 0，并对照绘制结果、事件、帧数和资源释放，排除跳过整帧造成的假通过。 |
| 混合场景 | 分别添加一个 ScriptComponent.update、一个 director.once、一个节点监听器、一个到期定时器，以及用户 RAF/Promise。核对每个实际到期回调的身份、次数、顺序。移除监听器或任务完成后恢复为零。 |
| 场景切换与异常 | JSB/TS 读写 Scene、Prefab 和 Asset 的帧记录为加载帧。覆盖持久节点、异步加载失败和销毁中再切场景，确认新场景激活一次，旧监听器与脚本保活释放，返回稳态后逐帧为零。 |
| 性能与回退 | 同机同包配置对比原生纯内置、纯脚本与混合场景的 CPU 帧时、分配、GC、跨桥次数和像素。用旧启动配置重载同一场景验证回退，避免在运行中同时开启两个驱动。 |

P6 清单中的十个类型已在 Windows/V8 配置直接绑定。第四批覆盖 Camera、RenderRoot2D 和 Canvas 的 C++ 生命周期、根节点所有权及离屏相机。Widget 首次对齐、窗口及设计分辨率通知仍经现有 JSB 接口，Director 和事件派发按整帧计划继续迁移。[首批记录](acceptance/native-2d-20261126/ui-components.json) · [第二批记录](acceptance/native-2d-20261126/renderer-components.json) · [第三批记录](acceptance/native-2d-20261126/composite-components.json) · [第四批验收记录](acceptance/native-2d-20261126/camera-canvas.json)

组件 P7 于 2026-11-26 按用户指示签收，范围为 Windows MSVC x64/V8 单配置 Release 默认开启和 ON → OFF → ON 发布回退，包含已记录的性能差异。其余配置默认关闭，按对应验证结果逐步推广。原生 Director、输入与整帧默认切换按本计划继续推进。[组件签收记录](acceptance/native-2d-20261126/component-default-release.json) · [回退记录](acceptance/native-2d-20261126/component-release-rollback.json)
