# R0：manual 调用图、脚本抽象与后端工具链

**历史归档。** 下文保留对应提交、配置、实现和实测结果。文中的未完成项和后续顺序均为对应检查点的记录。现行 Native 工作见[R7 退场清单](native-binding-convergence-plan.md#r7-c-与-jsb-过渡文件退场清单)及[R8 纯内置发布验收](native-binding-convergence-plan.md#r8-纯内置发布验收)。

**原始版本统一（2026-12-02）。** 本文及其后续实施、约束/越界对比统一以 `d0a2554f5` 为原始版本，遵守[总计划的对比口径](native-binding-convergence-plan.md#原始版本与对比口径2026-12-02-统一)。原文阶段、审计快照、实际被测与签收提交保留真实值，不作为其他原始版本；后续执行以总计划当前约束为准。

本计划仅对 `d0a2554f5` 后新增的 C++ 代码禁用 RTTI 和 C++ 异常，原始代码沿用既有实现与编译选项。各阶段按[新增代码的验收口径](native-binding-convergence-plan.md#新增代码的语言约束)核对差分。

2026-12-01，被审计源码快照 `5f1514da95`。本批补齐 R0 的三项设计输入，接续[所有权、RTTI 与异常审计](native-r0-cpp-constraints-audit.md)。只更新文档和审计证据，不修改运行时、生成规则、JSB 或 Web，不签收 R1–R3。

[证据清单](acceptance/native-r0-20261201/script-boundary-evidence.json)保存48个源码/配置文件的 SHA256、检索条件和行号锚点、工具版本命令及退出码、限定范围的 SDK 探测和旧 CMakeCache。下图和表格由阅读函数体及接线位置形成；不是 AST 全程序调用图。函数指针、动态脚本属性和按模块启用的路径仍须在各阶段运行验证，源码存在不等于该配置已执行。

## manual 调用图

### 注册与默认接线

[jsb_module_register.cpp](../native/cocos/bindings/manual/jsb_module_register.cpp) 的 jsb_register_all_modules 向 ScriptEngine 追加注册回调。与本任务相关的顺序为 assets → pipeline/geometry → scene → scene manual → render → native2d，再在 Native Director/V8 条件下登记 Component 状态方法。注册阶段、模块加载阶段的安装，以及运行时调用是三个不同阶段。

```mermaid
flowchart TD
    Boot[ScriptEngine 注册回调] --> Auto[SWIG assets / scene / render / native2d]
    Boot --> Manual[register_all_scene_manual]
    Shell[Native 专用 JSB 模块加载] --> Setup[install / metadata 接口]
    Manual --> Setup
    Setup --> Life[NodeActivator / ComponentScheduler / deferred]
    Setup --> Dir[Director / SystemScheduler / core Scheduler]
    Setup --> Input[输入包 / PointerEventDispatcher / NodeEventProcessor]
    Setup --> Dispatch[NativeNodeRuntime 分派与状态适配]
    Dispatch --> Clone[NodeCloneContext / Prefab]
    Dispatch --> Render[Root / 2D / pipeline]
    Life --> Script[ScriptComponent 用户任务适配]
    Dir --> Script
    Input --> Script
    Script --> VM[当前主要为 V8 调用及句柄]
```

该图表示当前架构，不是最终依赖方向。NativeNodeRuntime 同时处理默认引擎算法、脚本任务和包装状态；JSB 也仍安装阶段与元数据协议。不能把整个分派器换成 se 调用后当作核心收口。

### 生命周期的两条实际链路

1. **激活链：** component.jsb.ts 安装 `_installComponentActivation` → jsb_scene_manual::installComponentActivation → ScriptComponent::setActivationCallback(invokeScriptActivation)、NodeActivator::setRuntime；随后 Node 激活/启停 → NodeActivator → Component 虚钩子。用户组件经 invokeScriptActivation → notifyComponent → notifyActivation → NativeNodeRuntime 的已识别入口或脚本回调；内置组件的虚钩子直接执行 C++。mountedReceivers 负责查包装，不能接管组件数组或生命周期状态。
2. **帧链：** component.jsb.ts 安装 `_installComponentFrames` → installComponentFrames → ScriptComponent::setFrameCallbacks、frameScheduler.setScriptBatch、activator.setFrameScheduler。Director::tick → startPhase → updatePhase → 系统阶段 → lateUpdatePhase → 销毁/渲染/维护。单次脚本钩子和连续 Script 批次经 invokeScriptFrame/invokeScriptBatch 交付；批次中断、游标和重新注册由 C++ 调度器维护。当前 scriptFrameHooks 仍直接使用 V8 原型/属性 API，不能视作后端无关。

[jsb_scene_manual.cpp](../native/cocos/bindings/manual/jsb_scene_manual.cpp) 的 VM 清理钩子会卸载 deferred、NodeActivator、ScriptComponent 回调，重置调度队列及接收者表；这套时序需要保留并迁入明确的适配器生命周期合同。

### 帧驱动、事件与实例图

```mermaid
flowchart LR
    Engine[Engine 主循环] --> Tick[平台 Tick 事件]
    Tick --> ED[bindings EventDispatcher]
    ED --> Tasks[NativeFrameTasks::pump]
    Tasks --> Driver[原生帧任务 tickFromEngine]
    Driver --> Director[Director::tick]
    Director --> Components[组件调度器]
    Director --> Systems[SystemScheduler / core Scheduler]
    Director --> Root[Root / renderer]
    Director --> Cleanup[销毁 / 帧末维护]
    API[Node / Prefab 用户 API] --> Runtime[NativeNodeRuntime]
    Runtime --> Graph[NodeCloneContext / Native Prefab]
    Graph --> Adapter[用户构造 / 字段 / 包装适配]
    Runtime --> Plan[NativePrefabPlan / V8 元数据及计划]
```

Engine 还调用 ScriptEngine::handlePromiseExceptions/mainLoopUpdate 并在帧末执行跨线程任务。微任务、Promise 错误处理与帧任务不能混为同一个“脚本 update”。具体 Tick 接线及原生帧任务采用何种分支受开关影响；本批未重跑。

### 逐单元职责、状态与删除清单

下表是 R0 采集时的迁移设想及调用图，用于定位历史接线。旧组件创建、生命周期回调与事件交付属于当时的方案。现行顺序以[R7 退场清单](native-binding-convergence-plan.md#r7-c-与-jsb-过渡文件退场清单)为准。

| 单元／当前入口 | 当前权威或混合状态 | Native 宿主与脚本任务边界 | 公开绑定、迁移与删除项 |
| --- | --- | --- | --- |
| M1 Object/Component／jsb_scene_manual 的 `_installDestruction`、Component 状态方法、NativeNodeRuntime componentState | CCObject 标志和销毁队列已在核心；包装字段清理、默认脚本对象适配仍在 manual | CCObject/deferred、Component；脚本任务仅处理用户字段、用户 onDestroy 及包装解绑 | R2/R3 按真实 Object/Component 头文件生成公开状态/销毁接口；移除默认方法标记与业务收尾分派，保留窄字段适配 |
| M2 创建/挂载/查询／`_installNativeShell`、`_createScriptComponent`、`_mountComponent`、readComponents；NativeNodeRuntime 构造/查询方法 | Node 原生数组权威；绑定侧类解析、依赖编排和恢复投影仍混合 | Node/Component/原生类型注册；用户真实构造、类 ID、恢复字段与包装身份 | R1–R3 共享类型解析/构造适配，SWIG 公开 add/get API；移除 V8 构造业务和 TS 数组同步权威，内部挂载不导出 |
| M3 激活与帧／installComponentActivation、installComponentFrames、invokeScriptActivation/Frame/Batch | NodeActivator、ComponentScheduler 管排序/标志；frameReceivers 是批次包装缓存 | 核心保留调度；适配器解析和调用用户 hook，返回失败/取消结果 | R1/R2 保持批次和中断合同；R3 删除旧分派事件码/脚本阶段安装，缓存不成为第二个调度器 |
| M4 图复制与 Prefab／NativeNodeRuntime::nativePrefabRuntime → NativePrefabPlan；NodeCloneContext::Adapter | 原生图、映射、缓存已存在；V8 计划、targetMap/expanded 等实例元数据仍混合 | NodeCloneContext/Prefab/私有实例状态；用户构造、用户值与 JSB 恢复输入 | R3/R5 经 SWIG 导出公开实例化，私有克隆服务不导出；默认图算法/缓存移入核心，删除函数源码匹配、工具投影和计划中的业务遍历 |
| M5 Scene/SceneGlobals／jsb_scene_manual::installDirectorSceneAdapter/runDirectorSceneImmediate，NativeNodeRuntime 场景/资源分派 | Director 持有场景/持久节点；Scene 初始化、资源与元数据链尚未全收口 | Director、Scene、SceneGlobals 及原生资源服务；用户场景事件和加载结果 | R5/R6 生成公开场景接口；逐项移除 `_installSceneAdapter` 的默认引擎操作，JSB 继续序列化，不将状态搬回 TS |
| M6 系统与计时器／jsb_systems、jsb_scheduler | SystemScheduler/core::Scheduler 为权威；Registration、ScriptSystem/ScriptTarget/ScriptCallback 持有脚本接收者 | 核心系统/计时器队列；用户系统覆写、到期回调及句柄释放 | R1/R6 分离任务结果和句柄；公开系统/计时 API 按合同生成/窄适配，移除默认方法身份分派和 `_installSystems/_installScheduler` 的引擎回桥 |
| M7 输入包与派发／jsb_input_frame、jsb_input_dispatch、jsb_pointer_source/cache/touch_state/dispatcher、NativePointer*、jsb_node_events | PointerEventDispatcher/NodePointerProcessor/RuntimeEventTarget 已有核心；facade、动态 event 属性及旧兼容表仍在绑定 | 原生输入源/命中/捕获冒泡/claims；只交付实际用户监听及其事件载荷 | R1/R6 按值/事件视图合同接平台入口；移除默认事件方法拦截和存储业务；回调注册需要窄适配，但内部 processor/list 类不导出 |
| M8 通用事件／NativeCallbackTarget、NativeCallbackStorage、NativeEventScope | C++ 容器已替代部分 JS 表；对旧属性布局/函数标记的投影仍有 V8 状态 | 原生事件服务掌握顺序、once、移除和重入；适配保存用户 callback/target、错误句柄 | R1/R6 保留公开 on/off/emit 行为，callback/list/info 存储私有；删旧表模拟/默认方法截获。NativeEventScope 的原值错误语义必须保留，不直接经过 se::Value 损失 Symbol/BigInt |
| M9 帧驱动／EventDispatcher + NativeFrameTasks | NativeFrameTasks 在 manual 中持有 timer/RAF 队列、时钟、原生帧任务和 se::Value | R6 原生帧驱动/任务队列拥有业务状态；脚本后端只保存用户任务并交付 | 保留 core/Director.cpp 与 NativeFrameTasks 的原有融合接线，不为 include 方向新增回调隔离；逐源接通后删除 EventDispatcher 默认到 JS 的转送，不能因目标而整文件先删 |
| M10 Root/渲染／jsb_scene_manual Root 回调、NativeNodeRuntime、jsb_pipeline_manual、NativePipelineInflater | Root 与 renderer 已有算法；V8 工厂/池视图、管线恢复和布局解码仍在 manual | Root、池和 renderer/pipeline；用户工厂、自定义管线扩展为脚本任务 | R4/R6 普通公开接口生成，默认工厂、布局解码及资源决策迁核心；删除源码/SDK 指纹业务选择。内部池、Inflater 不成为脚本 API |
| M11 2D/Asset／2d.i 构造钩子、jsb_scene_manual 的 Canvas/Transform/Camera 回调、NativeRichTextInput、NativeScreenAdapter | 组件与资产 C++ 状态保留；部分默认事件/视图/字体平台接入仍回桥 | 既定2D组件和 Asset 继承链，Camera → RenderRoot2D/Canvas 依赖按清单；平台字体/屏幕接口 | R4 生成真实继承与公开成员；用户事件/字段为窄适配。删除默认组件包装收尾、屏幕业务分派，不改 Web，不扩展到被排除组件 |
| M12 跨语言保活／NativeComponentOwnership、PrivateObject、NativePtrToObjectMap | Native 拥有对象，适配器保存包装映射、弱 VM 句柄及必要强根 | R1/R3 统一包装/VM 生命周期合同；RefCounted 优先 IntrusivePtr，不用 shared_ptr | 包装图和内部服务不公开；移除 V8 私有表特化的通用接口泄漏，保留 GC 环、图外原生引用、独立脚本接收者及 VM 重启语义 |

### 原有 se/Native 融合依赖（诊断，2026-12-02 修订）

不能只处理 NativeNodeRuntime.h。源码已确认：Director.cpp 引用 manual/NativeFrameTasks.h；Root.h/cpp 引用 bindings/event/EventDispatcher；Node.h、RenderEntity/RenderDrawInfo 使用 BindingUtils 中带 se::Object 的共享内存 actor；core/ArrayBuffer.h 和 TypedArray.h 包含脚本 Object；scene/Pass.cpp 包含 SeApi；Font/Label 通过 jsb_platform 取得平台能力。这些包含与共享内存协作按最新要求保持原有融合，不再作为 R1/R2/R4/R6 的隔离任务；不拆共享缓冲区、actor 或帧驱动接口来移除依赖。b0fb946ac3 已撤回；包含边仅作诊断，不要求无 VM SDK/库的编译隔离。

## 脚本抽象能力缺口

“已有”表示源码中有可复用入口，不代表跨后端行为验收；“缺口”是当前合同不能直接满足之处。任务明确结果状态与调用责任，允许沿用原有 se/Native 对象融合，不强制将现有 se 身份改成不透明 ID；下列能力缺口仍按实际后端行为验证，不因此拆分原有共享缓冲区。

| 编号／合同 | 可复用入口与已观察问题 | R1 补充位置与必要语义 | R1/R3 验证 |
| --- | --- | --- | --- |
| S1 调用与失败 | 各后端 Object::call；V8 失败报告并返回 false，clearException 本体为空；NAPI call 记录 status 后仍 return true；JSVM 失败宏进入 logJsException，后者 GetAndClearLastException 后读 name/stack 并转字符串 | 增加窄的 checked-call/result 合同，区分成功、用户抛出、无效句柄、取消/VM失效；在具体后端捕获原值并保存。诊断不得替代或再次触发原错误；既有旧接口调用方可分批迁移 | C1 Error、Symbol、对象、超64位BigInt、getter 抛出，嵌套调用与清理错误；原值身份一致，失败不是 success/undefined |
| S2 构造/newTarget | V8 有 createObjectWithConstructor 两种重载，但没有显式 newTarget 参数；State 只有 this/args/rval；V8 HelperMacros 独自做直接组件继承拒绝；NAPI/JSVM 构造 wrapper 没有等价合同接线 | 共享用户构造任务与包装注册合同，后端传递必要构造上下文；通过同一个实际 ScriptComponent 身份完成 super/返回值校验；普通 Native 构造直接走核心 | C2 普通/派生用户构造、返回其他对象、错误返回、构造中重入、原生组件继承拒绝；无第二份组件 |
| S3 hook 查找 | getProperty(char*) 和 isFunction 可复用；V8 getProperty 先 Has 再 Get，会增加 Proxy has trap；scriptFrameHooks 现用 HasRealNamedProperty/原型遍历区分默认 internal hook 与用户覆写；NAPI/JSVM isProxy 当前恒 false | 提供有明确观察语义的用户 hook 解析，不把 isProxy stub 当能力；避免额外 trap/getter、重复读取和不可见的全帧缓存。普通对象优化只在已证明等价时启用；不要求通过代理目标绕过用户语义 | C3 实例字段、继承方法、getter/Proxy、方法替换、internalStart/Update 覆写、非函数与查找失败的精确读取/回调轨迹 |
| S4 原值与 key | se::Value 没有 Symbol 类型，BigInt 存储限64位；V8 jsToSeValue 用 Int64Value，返回包装路径中另有 BigInt 转 Number；NAPI 超出 int64 的 BigInt 转 undefined。getAllKeys 返回 string，V8 用 GetOwnPropertyNames | 用户字段/异常/key 采用后端不透明原值句柄，按任务提供键枚举/身份比较/属性操作；不强制把任意值塞进现有标量 Value，不通过 JSON/string。Native 标量参数继续使用既有转换 | C4 Symbol key/值、超64位BigInt、共享/环、内部/外部映射、字段读取顺序与 user getter 失败；简单标量转换单列 |
| S5 属性/原型/描述符 | get/setProperty、defineOwnProperty 和类原型可复用；V8 defineProperty 部分签名暴露 v8::FunctionCallback；普通 key API 不表达 Symbol、own/继承、descriptor 或避免 trap 的差别 | 在必要的构造/字段/包装任务中定义精确操作，后端完成 descriptor/prototype/receiver 语义。只补真实跨语言任务，不复刻一个以 JS 对象驱动的核心运行时 | C5 属性描述符、访问器、只读/不可扩展、原型替换、继承查找；观察顺序与允许范围一致 |
| S6 包装与 Native 类型 | PrivateObject、NativePtrToObjectMap 可复用；JSBClassType/诊断宏依赖 RTTI；跨核心/绑定的最具体类型及失败转换尚未统一 | R1 定义注册/查询合同，R2 Native 类型及工厂，R3 生成绑定；同一对象复用包装，基类查询保持实际类型，Native/Script 类 ID 分开。RefCounted 优先 IntrusivePtr，shared_ptr 只用于合适的非 RefCounted 对象 | C6 基类返回实际派生包装、重复获取、拒绝错类型、未知 C++ 派生、继承拒绝；生成文件可再生且内部类型未导出 |
| S7 保活与循环 | se::Object root/unroot/incRef/decRef、HandleObject 可复用；NativeComponentOwnership 当前依靠 V8 weak/private、GC 前回调和原生引用计数扣除图内引用 | 抽象必要的强/弱句柄、包装图/GC 协作和 Native 图外保活；不能为方便把所有组件改为全局强根。缺少等价循环回收时必须登记缺口，不能弱化公开所有权合同 | C7 Node/Component/Prefab 环、独立脚本字段、图外 Native 引用、回调自移除、逻辑销毁后外部引用与 GC |
| S8 VM 世代与清理 | 各后端有 before/after cleanup hook；当前安装表和多个静态回调分别注销。NAPI 使用宿主 setEnv；JSVM 有 CreateVM 与 env 接线，生命周期不完全相同 | 统一交付停止、句柄注销、世代失效和销毁顺序；生命周期能力显式区分宿主 env 与自建 VM，不要求后端做不支持的“销毁宿主”操作 | C8 清理中取消、销毁不进脚本、二次初始化、旧句柄拒绝、Native 外部引用释放；真实宿主按支持的重载流程验证 |
| S9 微任务/异步 | Engine 调用 handlePromiseExceptions/mainLoopUpdate；JSVM mainLoopUpdate 可执行任务及 MicrotaskCheckpoint；NAPI 两个入口当前未实现；timer/RAF 业务仍混合于 NativeFrameTasks | R1 声明宿主事件循环/微任务交付能力及线程，R6 队列归原生；只在约定检查点交付实际用户 Promise/异步结果。不能用每帧调用引擎 TS 补语义 | C9 timer/RAF/Promise 顺序、取消、跨线程完成、回调再入/抛出、宿主与引擎驱动的检查点 |
| S10 诊断与观测 | V8 Inspector/coverage 有既有工具；NAPI debugger/GC 等入口有 stub；其他后端没有本任务的执行级报告 | 测试适配器声明能力，forced GC、执行观测和像素证据分开；缺 Inspector 不改变业务或启用 TS 回退。零 API 次数不等于零引擎脚本 | C10 正校准 getter/Proxy/监听/定时器/Promise；缺少执行观测的格子标未验收，不伪造零执行 |

**实施位置：** 核心结果/任务请求在 core 内部合同中定义，不包含 se/VM；通用适配放在 bindings 内部并复用 se；原始句柄、构造、异常/微任务和宿主生命周期操作由 jswrapper 的对应后端完成；SWIG 配置只负责公共类型/继承、共享 typemap 和窄钩子。具体类名和接口签名在 R1 评审实现，不在 R0 新增公开 ScriptRuntime 类。

**结果合同最低内容：** 成功/用户抛出/查找或转换失败/取消/失效世代必须可区分；保存原值的错误令牌由适配器持有，核心只决定继续、停止和清理。每个任务明确 this、参数、允许的用户代码入口、错误优先级、句柄持有者和释放时点。批次完成位置与取消要独立表达，不能只用 bool 混淆“整个批次成功”与“已执行到某一项”。不得使用 C++ Exception 运输这些结果。

### 最小纵向闭环的输入与预期

当时拟用 C1–C10 检验脚本语义，R2 用注入任务检验核心，并在 R3 将 Node、Sprite 和用户组件作为 Windows Release 的联合输入。

历史夹具的预期轨迹为构造一次、激活、首帧、失活、重启与销毁。它曾覆盖同序、批次、异常和引用，属于当时的测试输入。现行纯内置验证只检查支持范围内的生命周期、生成绑定及公开 API。

## 真实后端与工具链矩阵

以下为 2026-12-01 的工具链审计快照。其中的候选配置和旧门禁保留历史含义。R3 当前执行口径以[总计划](native-binding-convergence-plan.md#r3-调用链中的直接-v8-依赖)为准。

### 当前主机探测

探测限定于 PATH、指定环境变量、仓库 external 及列明的安装目录，没有搜索整个磁盘，也没有下载 SDK、配置新构建或连接设备。未发现表示在此范围内未检测到，不能推断其他主机或自定义目录不存在。

| 项目 | 观察结果 | 证据范围 |
| --- | --- | --- |
| Windows C++ | MSVC 工具目录14.51.36231、cl.exe 和 Windows SDK10.0.26100.0存在；cl 文件版本见 JSON | 二进制/头目录存在，cl 不在当前 PATH；没有新编译/链接 |
| 通用构建工具 | Node v24.18.1、CMake4.4.1、Ninja1.12.0、仓库自带 SWIG4.1.0 的版本命令均 exit0 | SWIG 由 genbindings.js 按 external/host/bin/swig 定位，不要求 PATH 上有 swig；未重新生成绑定 |
| V8 SDK | external/win64 V8 头版本11.6.189.22，Debug/Release 库目录存在；版本清单同号 | SDK 文件可见，不代表每个二进制 ABI/当前源码构建已验收 |
| Android | `C:/Users/wangbenlong/AppData/Local/Android/Sdk` 存在；NDK28.2.13676358/r28c 的 toolchain、clang++ 存在；SDK platform android-36.1、build-tools36.0.0、adb.exe 存在 | Android SDK 环境变量和 adb PATH 未设置；本批未配置/编译，未启动 adb 或枚举设备；不能签收设备可用性 |
| OpenHarmony | PATH 未发现 hdc/ohpm/hvigor，OHOS_SDK_HOME/DEVECO_SDK_HOME 未设置；JSON 中列明的常见 SDK/DevEco 目录不存在 | external/openharmony 的预编译依赖目录存在，未检测到可用完整 SDK/设备；不能据 external 目录认定工具链可用 |
| Apple/Linux 目标 | 本机为 Windows；无 PATH xcodebuild，未执行远端或其他宿主探测 | 仓库有平台依赖，不代表目标工具链、签名或设备存在 |

旧 native/build/CMakeCache 选择 Visual Studio18 2026/x64、USE_SE_V8=ON，并包含 `/GR /EHsc`；它的来源新鲜度未复验，不是当前 Release 验收，这些选项可保留用于原配置集成验证，新增 C++ 代码另查基准差分。历史完整 Windows 队列仍只签收 `1a53408485` 的范围，本轮没有将该签收扩大到当前源码。

### 后端选择与实际 VM

| 配置候选 | 源码/构建事实与实际 VM | 本机工具链及设备状态 | 构建／C1–C10／生命周期闭环／整帧、像素、性能、回退 | 后续动作 |
| --- | --- | --- | --- | --- |
| Windows x64 + V8 | config.h 常规默认；CMake USE_SE_V8 路径，external/win64 链接 V8 DLL；头版本11.6.189.22 | 本机 MSVC/SDK/SWIG 与 V8 文件存在 | 有历史专项和旧完整基线；本轮均未重跑，该快照未验证新合同、新增代码的 RTTI/EH 差分及当前完整队列 | R1 首个可操作后端；先补合同/结果，不沿 V8 业务分派扩大实现 |
| Windows/非 OpenHarmony + JSVM 接口 | CMake USE_SE_JSVM 且 NOT OPENHARMONY 会编入 jsvm-v8-backend；win64 同时链接 V8 | 原有 MSVC/V8 可作为接口验证输入，未配置该变体 | 未构建、未测；即使通过，也只证明 JSVM 接口路径，**底层仍为 V8** | 可用于适配器比较，不计真实非 V8 门禁；先解除正确边界处的 Director 限制，不直接删 guard |
| OpenHarmony arm64 + NAPI 宿主 | config.h 默认 NAPI，CMake USE_SE_NAPI 编入适配；NapiHelper::setEnv 接受平台宿主 env；API 名称本身不能证明宿主 VM 身份 | 探测范围缺完整 SDK/hdc/宿主设备 | 无本轮构建、合同、闭环、像素/执行/性能/回退证据；当前 Native Director guard 拒绝该配置 | **首选真实非 V8 候选**：在明确设备/OS/SDK 的 Ark 宿主上核实实际 VM、产物依赖及 env 来源，再构建 C1–C10 和 R3。未核实前不写“非 V8 已支持” |
| OpenHarmony arm64 + 系统 JSVM | jswrapper 使用 ark_runtime/jsvm.h，CMake 链接 libjsvm.so；没有使用仓库 jsvm-v8-backend，不等于已证明库内部实现 | 缺 SDK/系统 libjsvm 的可复查版本及设备证据 | 未构建/测；Native Director guard 拒绝；**实际 VM 仍待证实** | 核对系统库版本、构建来源/运行时身份；若实际为 V8，就不能计非 V8。不能凭 Ark 路径名或系统 API 作判断 |
| Android arm64/x86_64 + V8 | CMake/external 有 Android V8 依赖；常规默认 V8 | 本机 Android SDK/NDK 可见，设备及版本兼容未验 | 本轮未配置/构建/测，旧 Windows 结果不覆盖 | R0/R8 补目标 ABI/API/设备与 NDK 兼容矩阵；不混同 OpenHarmony NAPI |
| macOS/iOS/Linux + V8 | 有平台 external/构建入口，versions.txt 多数列11.6.189.22；历史 OHOS V8列9.1.269，不能混用平台版本 | 未检测目标宿主/工具链/设备 | 本轮全部未构建/测；没有跨平台推广依据 | R8 按目标分别签收，包括 SDK、ABI、渲染及生命周期；原生默认开关只覆盖既定配置 |
| SpiderMonkey | sm 源码目录/选择宏和 CMake USE_SE_SM 源文件列表存在；需要 jsapi/jsfriendapi/mozilla 等 SDK，sm::throwException 仍 assert(false)；本轮未发现可用 mozjs SDK 或 external 链接接线的证据 | 无已确认完整构建目标/SDK/设备 | 全部开放，不能用目录或源码列表证明支持 | 不作为近期 R3 非 V8 目标；若启用，先补可维护构建和能力，不临时屏蔽缺口 |
| JSC / ChakraCore | SeApi/Object 中有历史条件包含，但对应目录不存在，当前 config.h 也未定义对应后端 ID | 无仓库完整适配或本机可验证目标 | 不可列为现有可用后端，未测 | 清点遗留分支，未来独立接入；不得因宏分支存在承诺支持 |

当前明确的源码阻断点是 native/CMakeLists.txt 对 `CC_NATIVE_DIRECTOR && (NOT USE_SE_V8 || USE_SE_JSVM || USE_SE_NAPI || USE_SE_SM)` 直接 FATAL_ERROR；2d.i 的 constructManagedComponent 也依赖 V8 宏。只是更换 SCRIPT_ENGINE_TYPE 或忽略错误无法验证整条生命周期。R1–R3 必须先拆通用合同/构造钩子及后端实现，再让真实目标按完整功能构建；不能把整块功能宏屏蔽后宣布跨后端成功。

**非 V8 候选的取证要求：** SDK/OS/设备/架构与构建命令，宿主 env 来源，实际加载模块/系统运行时及可追溯版本、符号/构建来源，再加同一合同和对象闭环运行结果。仅未显式链接 v8.dll、存在 libjsvm.so、编译宏或接口名称都不充分。部署环境提供不透明系统 VM 时必须补可核验的系统运行时证据；此格保持开放。

## R0 交付状态与接续

| R0 子项 | 本批状态 | 剩余门禁 |
| --- | --- | --- |
| 所有权/RTTI/Exception 使用清单 | 前批 `5f1514da95` 已落档，最新 IntrusivePtr/shared_ptr 规则继续适用 | R1/R2 实现、新增实现的源码/实例化检查与行为验证在该快照未完成 |
| manual 调用图、宿主/状态/公开面/删除项 | 本文 M1–M12 已给出任务范围内的源码接线与迁移归属 | 动态分派路径和每单元运行证据随迁移补齐，不作为全仓调用图认证 |
| se 能力、缺口、位置与验证输入 | S1–S10/C1–C10 已明确 | R1 实际接口与后端实现/测试，R3 的生成绑定和 se 依赖按总计划逐项验收 |
| 真实后端与工具链矩阵 | 已填源码选择、实际 VM 已知/未知、工具探测、阻断点及各项未测状态 | 明确并取得真实非 V8 环境后取证；无工具链不能把候选记为已支持 |
| WIP 候选补丁、失败分类与可复现基线 | 后续[第三批复核](native-r0-candidate-baseline-review.md)已明确保留/迁移/删除，并完成7组构建、178项队列、8项候选专项和22项核心/集成采集 | 各夹具断言通过；旧队列差分和 Vec3 缓存释放观察变化保留，旧完整发布基线不变，不能签收完整发布/架构 |

本轮交付三项审计输入。相关基线见第三批复核。当前施工与发布签收按[R7 退场清单](native-binding-convergence-plan.md#r7-c-与-jsb-过渡文件退场清单)和[R8 纯内置发布验收](native-binding-convergence-plan.md#r8-纯内置发布验收)执行。
