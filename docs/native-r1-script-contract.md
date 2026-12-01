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

## 已核实的 `se` 缺口

以下由源码确认，每项对应[R0 能力表](native-r0-script-boundary-audit.md)的编号合同：

| 缺口 | 源码事实 | 影响 |
| --- | --- | --- |
| 原始 JS 异常值无法保留 | `ScriptEngine` 只提供 `ExceptionCallback(location, message, stack)` 三个字符串；没有取回、保存或重抛异常值的接口。V8 的 `TryCatch` 在 ScriptEngine.cpp 内部使用，`jsb_pointer_dispatcher.cpp` 等绑定文件绕过 `se` 直接用 `v8::TryCatch` | Error/Symbol 等原始抛出值只能靠 V8 直连保留，换后端即丢失 |
| 没有 Symbol 值 | `se::Value::Type` 为 Undefined、Null、Number、Boolean、String、Object、BigInt，无 Symbol | Symbol 键/值和 `Symbol.species` 类语义只能走 V8 直连 |
| 没有带 newTarget 的构造 | `Object::createObjectWithConstructor(constructor[, args])` 等价于 `new C(...)`，无 newTarget/`Reflect.construct` 对应 | 用户子类构造的 this/newTarget/原型保持无法由 `se` 表达 |
| 属性定义带后端类型 | V8 的 `Object::defineProperty(const char*, v8::FunctionCallback, v8::FunctionCallback)` 签名含 V8 类型 | 通用绑定若调用它就带入 V8 依赖 |
| 任务结果只有 `bool` | `ScriptComponent::ActivationCallback`、`ScriptBatch::invoke` 返回 `bool`，`false` 同时表示失败、中断和找不到接收者；`invokeFrame` 返回 `void`，错误不可见 | 核心无法区分失败/取消，也无法按"主错误优先"规则决定后续 |

## 实现顺序

1. **异常句柄（S5）。** 在 `se` 增加不透明的异常句柄：在返回 `false` 的调用后可取出、保存并按原值重抛，原值不转字符串。先做 V8 实现和合同用例，其他后端先声明未实现。
2. **任务结果。** 以 `{Completed, Failed, Cancelled}` 加不透明错误句柄取代 `bool`，先改 `ScriptComponent::ActivationCallback` 和 `ScriptBatch::invoke`，保持现有 `false` 的行为等价。
3. **构造与类型（S1/S6）。** 补 newTarget 构造，并给 V8 以外的后端写出尚缺的清单。
4. **隔离。** 逐条消除十条包含边，门禁基线只降不升。顺序按依赖：`BindingUtils`（共享内存 actor）、`EventDispatcher`、`ArrayBuffer/TypedArray`、`NativeFrameTasks`、`cocos.h`。

每一步完成后更新基线，并在合同用例里同时跑 V8 和 Mock。真实非 V8 门禁仍由 R0 的环境取证和 R3 承担。
