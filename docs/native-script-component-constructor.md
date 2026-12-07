# Native ScriptComponent 默认基类构造

**历史归档。** 下文保留对应提交、配置、实现和实测结果。文中的未完成项和后续顺序均为对应检查点的记录。现行 Native 工作见[R7 退场清单](native-binding-convergence-plan.md#r7-c-与-jsb-过渡文件退场清单)及[R8 纯内置发布验收](native-binding-convergence-plan.md#r8-纯内置发布验收)。

产品提交 `951686c7ea`。本批接续 [Native 克隆桥接](native-script-clone-bridge.md)，将原生平台公开 Component 的默认构造入口交给 C++。用户派生类仍执行自己的构造和字段初始化，返回的就是该次创建的 ScriptComponent；不会为了基类字段再进入 TS Component/ScriptInstance 构造或分配临时脚本实例。

## 构造与公开身份

JSB 只提交声明类型、注册表、匿名类映射和编辑器扩展标签。C++ 安装已有公开 Component 的构造代理，创建 ScriptComponent、设置实际 newTarget 原型、安装 Native 状态访问器并初始化默认字段。Native 的场景图导出改为使用 Component.jsb.ts 中的公开构造引用；共享 Component.ts 和 Web 导出不改。类名/类 ID 注册表、legacyCC.Component 与原型 constructor 同步到这个公开引用，类型声明仍沿用共享 Component。

构造期间检查排除类型，读取实际类 ID 和执行顺序；匿名类型的编号及重启清理由 C++ 管理。Native ID 以自有数据属性安装，保留可写、可枚举、可配置行为并覆盖继承的同名 setter。默认 uuid getter 也改为 C++ 读取 `_id`，保留用户覆写和后续字段赋值。默认字段不含用户序列化器；用户字段、序列化元数据及编辑器扩展标签仍由薄壳提供声明。

显式改变 Component 的 super-constructor 时，本批仍保留原构造兼容路径；旧 SDK 没有新构造元数据，也保留原路径。这两种情况仍会执行引擎脚本，不属于本批默认构造零执行结论。ScriptInstance 的旧薄壳声明没有据此作为新增公开类型导出，内部实现隐藏仍需后续审计。

## 专项与限制

专项通过实际 Windows/V8 测量注册、匿名、派生、替代 newTarget、ID setter、执行顺序 getter、原始错误、失败后恢复、单一挂载身份和失败包装对象 GC。两次 VM 共30个区间，与旧播放器使用同一新 SDK 时的完整行为样本一致；引擎脚本区间从28个降至2个。剩余两项为 Node.addComponent 类型检查，不新增零执行豁免。元数据注册可能执行用户构造以收集默认值，测量从注册完成后的实际创建调用开始。

47项 Jest、原有1,570个专项/API区间及8个触摸包、克隆36区间、原 Prefab 构造50区间及组合绘制、Camera/Canvas、Widget 回归已通过。原50区间中的注册、匿名、派生、构造抛错和 Node 克隆均不再执行引擎基类构造。Native 对象布局、无 VM 核心源码及对象模型没有改变，本批不将旧核心结果标成新运行。

复验：`node native/tests/2d-poc/verify-script-component-constructor.cjs`。回退配置、二进制、SDK、原始日志、编译清单和源码以本批检查点为准。新构造处理函数的 MSVC Release 栈为384字节，通用外层仍为72字节；没有增加链接器栈。

[专项检查点](acceptance/native-2d-20261130/native-script-component-constructor-checkpoint.json)已复核七份播放器配置：带探针 ON/OFF、仅组件 Native、普通 Release ON → OFF → ON 和恢复后的带探针 ON。新构造专项在普通 Release、恢复 ON、仅组件及旧 SDK 中的对应行为样本一致；未将仅组件或旧 SDK 的兼容路径标为零执行。旧 SDK 的输入/所有权回归和普通 Release 回退后的输入/所有权样本一致。生成绑定方法清单没有新增导出，完整 `tsc --noEmit` 退出0；本批没有新增智能指针或 C++ 序列化器。

新 Native SDK 的 SHA-256 为 `bb6de889a782fd8d9327378d66300c6ce6e9de13adc1d019de538e8667dc1fcf`，对照 SDK 为 `ad0a66f2…cad45f`；既有 Web 包哈希不变。克隆专项中仍有引擎脚本的区间由24/36降至8/36，残留来自用户 Node 构造中的添加组件检查、Canvas 视图和 Graphics/Mask 失败清理，并未关闭这些门禁。

该历史检查点未签收 Node.addComponent 的完整组件依赖、挂载与通知，也未签收完整 Windows 发布。现行 Native 将此脚本构造代理列入[R7 退场清单](native-binding-convergence-plan.md#r7-c-与-jsb-过渡文件退场清单)，内置挂载和公开 API 由[R8 纯内置发布验收](native-binding-convergence-plan.md#r8-纯内置发布验收)签收。
