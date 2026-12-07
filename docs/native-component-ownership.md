# Native 组件与包装对象所有权

**历史归档。** 下文保留对应提交、配置、实现和实测结果。文中的未完成项和后续顺序均为对应检查点的记录。现行 Native 工作见[R7 退场清单](native-binding-convergence-plan.md#r7-c-与-jsb-过渡文件退场清单)及[R8 纯内置发布验收](native-binding-convergence-plan.md#r8-纯内置发布验收)。

本批消除 `mountedReceivers` 对已挂载组件的全局脚本强根。C++ 仍持有权威对象和生命周期：Node 持有 Component 强引用数组，内置组件直接继承 Component，用户组件对应 ScriptComponent。没有新增 NativeComponent、智能指针、公开类型或序列化算法；Web 源码和 JSB 薄壳不改。

## 可达关系

`NativeComponentOwnership` 是绑定内部服务，不进入生成绑定或玩家脚本 API。已暴露的 Node 包装对象通过 V8 私有表持有组件接收者；组件接收者通过私有槽持有其 Node。现有父子包装关系和 Prefab 的 data 私有槽接入同一个可达图。单独持有脚本组件时仍可访问其 Node、用户字段及原包装身份；整个图不再由全局组件表无条件保活。

`mountedReceivers` 保留 C++ 查找用途，已挂载项不再 root V8 对象。显式请求销毁但尚未挂载的组件仍有临时强接收者，直到延迟销毁提交或 VM 清理。实际调用期间仍使用作用域强引用，保持重入、解绑和销毁回调的安全性。

内部服务记录包装对象的弱句柄，在 GC 前根据实际 C++ 引用计数更新独立脚本根。扣除包装对象本身的一个 C++ 引用，以及已用私有可达关系表达的所有权：Node 的父节点引用和已追踪 Prefab 的 data 引用、Component 的所属 Node 引用。剩余原生强引用意味着图外的 C++ 持有者，例如 Director、资源持有者、池或调用方；它们保持包装对象和用户字段存活。原生引用释放后，在下一次 GC 前撤销相应根。

记录本身不增加原生对象引用，不执行用户脚本。弱回调只撤销记录并重置自身句柄，不访问可能已经析构的原生对象或包装对象。VM 清理注销 GC 回调，解除服务添加的根并清空记录。新原生模板没有包装对象时，不因 Prefab 数据变更主动创建模板包装对象；已暴露模板的私有缓存随 C++ data 变化更新。

## 物理析构与 GC

排查保留了可重复的 `0xc0000005`：V8 弱回调中，类 finalizer 已恢复 GC 标志，但后续 `se::Object::decRef()` 才释放 private object。Node 物理析构因此在 GC 标志为 false 时清理组件，并尝试操作 V8 私有属性。

`Object::nativeObjectFinalizeHook` 现在在 `decRef()` 释放包装对象和原生对象期间保留 GC 状态，结束后恢复调用前状态。原生组件的销毁桥接也跳过 GC/VM 清理中的脚本收尾；正常显式销毁仍沿原生命周期顺序执行。此修复位于 Native V8 绑定，不修改 Web 实现。

## 本批验证与边界

专项含 11 组用例，分别在带执行探针和普通 Windows Release 播放器中跨两个 VM 验证：原始 C++ Node、Component、Prefab 引用保活，独立脚本和内置组件，脚本单独持有组件，模板解绑，父子树解绑、重挂及遗留原生引用的 VM 清理。测试宿主只保存 `CCObject*` 并配对 addRef/release，不保存 `se::Value` 或脚本根。

同一冻结 SDK 的 Prefab 原用例此前在新旧播放器均报告脚本组件环残留；当前两个 VM 均报告已回收。缓存保活、模板用户字段及无组件环的原有断言同时保留。渲染、输入、组件查询、克隆、Root 所有权、触摸状态和销毁专项另行回归，不能用新 GC 专项替代。

本检查点只签收有直接证据的所有权和回收路径。完整七配置发布回退、当前源码完整 Windows 队列、启动稳定性、GC/帧耗时对比及其他支持平台继续开放。Native Prefab 的缓存计划、JIT 替换、嵌套和覆盖算法仍待实施；整帧目标与 Director 默认开关不据此验收或推广。

证据见[所有权检查点](acceptance/native-2d-20261130/native-component-ownership-checkpoint.json)，复验命令为 `node native/tests/2d-poc/verify-component-ownership.cjs`。
