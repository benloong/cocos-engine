# R1：核心隔离门禁与脚本抽象缺口

2026-12-01。R1 第一批：先建立可测量的隔离门禁和基线，再按实测缺口排实现顺序。R1 的合同/接口实现尚未开始；运行时代码未改。R0 仅剩真实非 V8 环境取证，按[总计划](native-binding-convergence-plan.md)不阻止 R1。

## 本批交付

[check-core-isolation.cjs](../native/tests/2d-poc/check-core-isolation.cjs) 用已配置 build.ninja 中的真实 DEFINES/INCLUDES 编译 `native/cocos/core/**/*.cpp` 全部64个翻译单元，但关闭 RTTI 和 C++ 异常：

- `/GR- /EHs-c- /D_HAS_EXCEPTIONS=0`，并把 C4541（多态类型上的 `typeid`/`dynamic_cast`）和 C4530（`try/catch/throw`）升为错误。包含头文件和模板实例化里的使用也会被计入，不只是业务 cpp。
- 用 `/showIncludes` 取包含闭包，记录核心源码到 `bindings/`、V8/JSVM/NAPI/SM 头的包含边。
- `--baseline` 做只降不升的棘轮：任一文件的计数增加、出现新包含边、或更多翻译单元编译失败都返回非零。已用故意收紧的基线验证会失败。

基线在 [core-isolation-baseline.json](acceptance/native-r1-20261201/core-isolation-baseline.json)。复跑：

```powershell
node native/tests/2d-poc/check-core-isolation.cjs <已配置的 2d-poc 构建目录> <输出.json> --baseline docs/acceptance/native-r1-20261201/core-isolation-baseline.json
```

构建目录只提供 DEFINES/INCLUDES/generated 头，不需要链接。本机约28秒。MSVC 路径可用 `CC_VCVARS64` 覆盖。门禁目前只覆盖 MSVC；Clang/GCC 的 `-fno-rtti -fno-exceptions` 验证仍待补。

## 基线

| 项 | 数量 | 分布 |
| --- | --- | --- |
| RTTI 使用（C4541） | 26 | scene-graph 12、Root.cpp 7、assets 3、component 1、input 1、Director 1、BasePlatform.h 1 |
| 异常使用（C4530） | 41 | scene-graph 9、input 8、Root.cpp 8、assets 7、RootObjectPool.h 3、component 3、event 2、data 1 |
| 核心到绑定/VM 的包含边 | 10 | 见下 |
| 独立编译失败的翻译单元 | 1 | `core/geometry/Curve.cpp`（`Curve.h` 缺 `ccstd` 声明，既有问题，已记入基线） |

包含边：`Node.h → bindings/utils/BindingUtils.h`；`Root.h → bindings/event/EventDispatcher.h`；`ArrayBuffer.h`、`TypedArray.h → bindings/jswrapper/Object.h`；`Director.cpp → bindings/manual/NativeFrameTasks.h`；`cocos.h → EventDispatcher.h、SeApi.h、jsb_classtype.h、jsb_global.h、jsb_module_register.h`。与[脚本边界审计](native-r0-script-boundary-audit.md)的人工清单一致，现在可机器复核。该清单还列了 `scene/Pass.cpp` 包含 SeApi，它不在 `core/` 下，未计入本批范围。

两点限制：

- C4541 只对多态类型报告，对非多态类型的 `typeid` 以及 `static_cast` 误用不报告；`dynamic_cast` 的替代方案仍须按 R2 的显式类型元数据设计，不能用 `static_cast` 机械替换。
- 现有 `catch(...)` 里不少是对未被抛出的异常的防御（核心回调不抛 C++ 异常，绑定侧 JS 异常以 `bool` 返回）。删除前要逐处确认没有丢掉回滚或引用释放；这属于 R2，此处只计数。

## 约束：沿用原始 se，不新增功能

所有 R1 之后的新实现只使用原始 `se` 已有的基础功能，见[总计划不变约束12](native-binding-convergence-plan.md)。本文先前把"补异常句柄、newTarget 构造、Symbol"列为 `se` 扩展，现撤销；它们改记为 `se` 的既有限制。

## 原始代码的异常处理（`25026f9edd`）

- **V8 靠引擎挂起异常。** `se::Object::call` 没有 `TryCatch`：`CallAsFunction` 失败时打一条 `Invoking function failed`、调用 `clearException()`（V8 版为空实现）并返回 `false`，异常仍挂在 isolate 上，随绑定回调返回继续传播，外层 JS 的 `try/catch` 拿到原值。
- **绑定包装器只记日志。** `jsbFunctionWrapper`、`jsbConstructorWrapper`、getter/setter/finalize 在 `func(state)` 返回 `false` 时打 `[ERROR] Failed to invoke xxx`，不吞也不转换异常。
- **未捕获异常集中上报。** `AddMessageListener(onMessageCallback)` 走 `reportException`，转成 location/message/stack 字符串，依次调用原生/JS 异常回调和全局 `__errorHandler`；未处理的 Promise 拒绝走 `handlePromiseExceptions` 到同一出口。`TryCatch` 只出现在 `evalString`、`runScript` 和 CC_DEBUG 下的 `callFunction`（后者会 `ReThrow`）。
- **C++ 侧不用 C++ 异常。** 原始 `core/`、`scene/`、`bindings/manual/` 没有 `try/catch`；`native/cocos` 里的 C++ `catch` 只出现在第三方 JSVM 绑定、OpenHarmony napi 头和渲染管线序列化。因此 `core` 基线中的 41 处异常使用基本是改造新增，不是历史包袱。
- **其他后端不一致。** V8、NAPI、JSVM 的 `clearException()` 是空实现；SpiderMonkey 的会取出并清除挂起异常，转成字符串上报，且 `assert(exceptionValue.isObject())`。JSVM 的 `logJsException` 用 `GetAndClearLastException` 记录后清除。

## 在该约束下的缺口与处理

| 项 | 源码事实 | 处理 |
| --- | --- | --- |
| 异常值保存 | `se` 无保存或重抛接口，异常只在引擎里挂起并以字符串上报 | 沿用协议：返回 `false` 后立即向上返回。不新增句柄。需要 `v8::TryCatch` 才能表达的既有绑定保持原状，按 R7 删除，不迁入 `se`。 |
| Symbol 值 | `se::Value::Type` 无 Symbol | 登记为 `se` 限制；依赖它的行为不进入通用合同。 |
| 带 newTarget 构造 | 只有 `createObjectWithConstructor` | 登记为限制；用户子类构造需要的 newTarget 保持由现有 V8 适配承担，换后端时标记不支持。 |
| 属性定义带后端类型 | V8 的 `defineProperty`/`defineFunction` 签名含 `v8::FunctionCallback` | 通用代码不直接调用；沿用现有 `se::Class` 和 `SE_BIND_*` 宏注册，宏按后端展开。无法这样表达的登记为限制。 |
| 任务结果只有 `bool` | `ActivationCallback`、`ScriptBatch::invoke` 返回 `bool`；`invokeFrame` 返回 `void` | 保持 `bool` 约定，不增 `se` 类型。`false` 的含义写入合同："引擎正挂起异常，或接收者已失效，调用方立即返回并保持清理顺序"。是否在核心内用枚举区分失败与取消，留待审查，它不触及 `se`。 |
| 其他后端异常行为不一致 | NAPI/JSVM/SM 的 `clearException` 行为各异 | 不改后端，记入各后端支持状态；R3 非 V8 门禁须按该后端的真实行为验证。 |

## 实现顺序

前置行为输入改为[生命周期设计 §6.0 的整个 CCObject 对象系统 Web 基线](native-component-lifecycle-design.md#60-全对象系统的行为基准)，不局限于 onDestroy。R1 交付：逐入口、逐受支持子类的正常/重复/重入/异常场景、Web 实测期望和 Native 差异。后续各批先补对应差分用例，再改实现；当前源码中的失败回滚、恢复激活栈、销毁期容错都须重新对照 Web，不能作为默认正确合同保留。

1. **合同文本。** 把 `false` 返回的含义、调用方责任（立即返回、保持清理顺序、不继续调用引擎）和各后端的实际差异写入核心的接口注释与合同用例。
2. **清理 C++ 异常。** 核心中的 41 处 `catch/throw` 逐处归类为纯防御、承担行为规则或回滚，再按 R2 替换；包括 `NodeActivator` 销毁期间忽略 `onDisable` 失败的路径。只有 Web 实测需要的业务状态和继续/中止规则才保留，不能机械保留现有 Native 行为。
3. **隔离。** 逐条消除十条包含边，门禁基线只降不升。顺序：`BindingUtils`（共享内存 actor）、`EventDispatcher`、`ArrayBuffer/TypedArray`、`NativeFrameTasks`、`cocos.h`。
4. **合同用例。** 同一套用例在 V8 和 Mock 上运行；真实非 V8 门禁仍由 R0 的环境取证和 R3 承担。

## 越界改动清单

不变约束 12（不新增 se 功能）和 14（不改 Platform 层与脚本引擎后端）确立之前，分支上已有如下改动，相对 `25026f9edd`。处置待用户决定；决定前不新增同类改动，也不据此扩大这些改动的使用范围。

| 文件 | 改动 | 与约束的关系 | 用途 |
| --- | --- | --- | --- |
| `bindings/jswrapper/v8/Object.h/.cpp`、`jsvm/Object.h`、`napi/Object.h`、`sm/Object.h` | 新增 `Object::invalidateBorrowedObject()`（四个后端都声明）；V8 新增 `call(const Value *args, size_t argc, ...)` 借用参数重载 | **新增 se 接口**，违反 12，同时改了后端，违反 14 | 借用对象在 GC 回调中失效、热回调避免临时 ValueArray |
| `bindings/jswrapper/v8/ScriptEngine.cpp` | +104 行：帧观测（`se::frameTrace`）、对 `NativeNodeRuntime.h` 的包含 | 改后端，违反 14 | 零 JS 的执行级观测，由 `CC_NATIVE_FRAME_BASELINE` 环境变量启用 |
| `bindings/jswrapper/v8/FrameCoverage.h`、`FrameTrace.h` | 新增 | 同上 | 同上 |
| `bindings/jswrapper/v8/HelperMacros.cpp/.h` | 调用记录宏的改动，`RECORD_JSB_INVOKING` 由手工注释开关改为诊断构建定义 | 改后端，违反 14 | JSB 调用计数 |
| `bindings/jswrapper/MappingUtils.cpp` | +13 行 | 改 se 公共实现，违反 12 | 待确认 |
| `platform/win32/modules/DirectWriteFont.cpp/.h` | 新增 812+57 行 | 改 Platform，违反 14 | Windows 字体支持 |
| `platform/win32/modules/CanvasRenderingContext2DDelegate.cpp/.h`、`platform/interfaces/modules/canvas/*` | 约 190+40 行及接口改动 | 改 Platform，违反 14 | Canvas 文字绘制 |
| `platform/win32/FileUtils-win32.cpp` | `MoveFile` 改为 `MoveFileExW(... REPLACE_EXISTING)` | 改 Platform，违反 14 | 重命名覆盖已有文件 |

`bindings/event/EventDispatcher.*` 和 `native/cmake`、`native/CMakeLists.txt` 属于 Native C++ 层与构建配置，不在上表。

可选处置：(a) 还原到原始实现，相关功能改为在 Native C++ 或薄壳层实现；(b) 逐项登记为已批准的例外并写明理由；(c) 暂存，随对应阶段处理。若还原，须先确认依赖这些改动的验收项（零 JS 执行观测、Windows 字体与 Canvas 文字、借用对象失效）如何继续成立。