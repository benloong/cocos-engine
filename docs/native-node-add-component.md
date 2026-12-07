# Native Node.addComponent 编排

**历史归档。** 下文保留对应提交、配置、实现和实测结果。文中的未完成项和后续顺序均为对应检查点的记录。现行 Native 工作见[R7 退场清单](native-binding-convergence-plan.md#r7-c-与-jsb-过渡文件退场清单)及[R8 纯内置发布验收](native-binding-convergence-plan.md#r8-纯内置发布验收)。

产品提交 `2c28a46703`，接续 `951686c7ea` 的用户组件默认基类构造，将 Native Node.addComponent 的检查、依赖、构造、挂载、通知和激活交给 C++。实现仍使用已有 Node 强引用组件数组和 ScriptComponent，没有新建 NativeComponent、智能指针或管理服务。JSB 只提交公开 Component、编辑器/调试常量、错误字典与版本；共享 Node/Web 实现不改。

## 职责与顺序

C++ 检查传入类型或名称、Native 组件继承限制及 Component 原型继承链。读取实际 `_requireComponent`，按旧实现使用 Array.isArray 和实际 forEach；重复依赖复用已挂载实例，稀疏数组和用户遍历覆盖保留语义。异步保留的依赖回调持有自身绑定数据，不引用已经退出的 C++ 栈。

构造发生在恢复暂存组件事务之前。用户构造返回实际 ScriptComponent，内置组件使用已有 Native 工厂；返回类型经过实际 instanceof 检查。随后提交暂存、挂载并补齐 Canvas 的 RenderRoot2D，发出 component-added，再读取当前层级激活状态并激活。通知中的重入、已完成依赖在后续失败后保留、原始 getter/构造异常，以及显式错误构造器覆盖均与旧实现对照。

默认 NodeActivator.activateComp 同时接到既有 C++ 激活事务，保留调用方错误信封、恢复和用户生命周期顺序；用户覆盖仍按实际方法交付。新参数使用普通布尔值表示是否修改本地 enabled，不增加对象模式状态。

## 验证与未关闭门禁

专项26种实际操作、两次 VM 共52个区间，与旧播放器使用同一 SDK 的完整行为样本一致。有引擎脚本的区间由52个降至4个，剩余为两次 VM 中空/未知类名诊断的 requiring-frame.peek；加载帧非空时的错误输出也保留原桥接，尚未签收。默认成功路径、依赖、激活重入、其他参数错误及原始异常不再执行引擎脚本。没有将残留从计数中排除。

默认构造专项30个区间均无引擎脚本。原 Prefab/脚本构造清单中的 script-add 也已清零，但 Prefab 策略、JIT 和元数据构造继续迁移。克隆专项仍有6/36个引擎脚本区间，来自 Canvas 视图与 Graphics/Mask 失败退休。

组合场景曾出现 `0xc00000fd`；失败对象和二进制保留，派发主体栈帧为105,272字节。改为普通布尔参数后，MSVC Release 的主体回到27,496字节、外层64字节、添加组件及最终错误处理函数各280字节；原栈门禁保留并增加独立处理函数检查。没有提高链接器栈或限制用户调用深度。组合场景及专项已重跑通过。

复验：`node native/tests/2d-poc/verify-node-add-component.cjs`。最终源码、播放器、SDK、回退配置、原始日志与编译清单以本批检查点为准。整帧目标、requiring-frame/错误输出、其他 Component 默认方法、Canvas/Graphics/Mask、Native Prefab、Scene/SceneGlobals、完整当前源码 Windows 队列、启动稳定性、性能、Debug/Editor 和其他平台门禁继续开放。

[专项检查点](acceptance/native-2d-20261130/native-node-add-component-checkpoint.json)复核了七份播放器快照的对应测试，包括仅组件 Native、带探针 ON/OFF 和恢复后的 ON，以及同一最终源码的普通 Release ON → OFF → ON。增量构建没有重新链接的快照另存实际退出码、源码与二进制哈希；没有用链接日志代替终态检查。源码修正前的结果不用于签收最终 Native ON。

最终 Native ON 的1,570个既有区间和8个触摸包继续无引擎脚本；旧 SDK、组合绘制、Camera/Canvas、Widget、47项 Jest、完整 tsc、格式和最终栈检查通过。普通 Release 不带执行探针，仅比较实际行为。Native SDK SHA-256 为 `1877c06df027089162ef70c128094205ccdc74ead3b6bc3a73f25d31ee6730ea`；Web 包不改，无 VM 核心源码/布局不改，未将旧核心结果作为新运行记录。
