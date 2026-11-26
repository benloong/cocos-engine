# 原生批处理器与重复资源池清理

新版 Native Director 配置中，Root.batcher2D 直接返回 C++ Batcher2d 的绑定对象，Root 不再构造 TS Batcher2D。原生运行已有的批次、GPU 缓冲、描述符缓存和根节点登记继续由 C++ 持有；不再为同一个 Root 额外创建 TS 批次池、描述符缓存池、CachedArray 和占位 Material。

本批属于整帧阶段 5 第八批。它移除了上一批登记清单中的两个引擎析构回调；输入、Widget、节点同步及其他模块仍按整帧计划继续迁移，最终门禁尚未通过。

## 绑定与职责

`Root._getNativeBatcher2D` 是新能力入口，仅在 Native Director/V8 构建发布。Root 的 `.jsb.ts` 创建入口按能力取得绑定对象，batcher2D getter 每次读取当前原生所有权，避免 Root.destroy 后返回已销毁的旧缓存。Root.getBatcher2D、Root.batcher2D、nativeObj 和 `_nativeObj` 指向同一绑定实例。

适配在 2D 自动绑定注册完成后安装，确保 Root 和 Batcher2d 的原型都已经存在。组件 ON/Director OFF、全 OFF 以及缺少能力的旧播放器沿用原来的 TS Batcher2D 路径；Web 源实现没有改动。

| 接口或存储 | 新路径 |
| --- | --- |
| 实际批次、批次池、描述符、GPU 数据和根登记 | 复用 C++ Batcher2d 的既有存储与释放策略 |
| initialize / update / uploadBuffers / reset | 原生绑定直接进入 C++ |
| sortScreens | JSB 名称适配到 C++ sortRootNodes，不发布另一份 JS 根数组 |
| getFirstRenderCamera | C++ 按当前 RenderScene 的相机数组顺序查找 visibility 与 node.layer 相交的第一项；无场景或未命中返回 null |
| `_releaseDescriptorSetCache` | JSB 直接传入原生 Texture/Sampler，调用 C++ 缓存释放 |
| device / nativeObj / `_nativeObj` | 原生访问器，不执行 TS 批处理器方法 |

Batcher 属于内部运行对象，不属于 Asset/Node/Component 的逐类序列化薄壳覆盖范围。必要适配集中在 Root 薄壳与手写绑定中，没有为它增加序列化职责。原来的 Web assembler、静态批次及其私有 TS 存储不会附加到新的原生对象；已排除的废弃/兼容组件和暂缓组件继续遵循既有范围，其余模块逐项迁移。

## 所有权与销毁

Root 继续唯一拥有并删除 C++ Batcher2d，包装对象借用原生存储。首次取得包装对象时，绑定在其 V8 私有表中保存所属 Root 包装对象；用户保留 batcher 时，Root 包装对象也保活。该关联不新增全局强根，整对对象可随 VM 清理释放。

Root 所有的 Batcher2d 安装一个实例销毁通知。在 C++ 存储回收前，绑定清理对应包装对象的原生私有指针及映射；该通知只安装在 Root 返回的借用对象上，不改变脚本自行构造对象的 GC 所有权。没有新增智能指针。

清除私有指针后，进入原生访问器时 State.thisObject 也可能为空。适配显式处理该状态：保留的包装对象之 nativeObj、device、相机查询返回 null，排序及生成的更新/上传/reset 入口不会继续访问已释放存储。VM 清理或 GC 期间不再操作正在释放的包装对象；私有 Root 关联保证仍可访问的 batcher 不会因 Root 包装对象被单独回收而失效。

## 资源池清单

上一批真实配置登记了八个可缩容容器，其中两个 Pool 使用 `obj => obj.destroy()` 与 `obj => obj.destroy(this)`。它们来自 TS Batcher2D 构造期间的描述符缓存池和 DrawBatch2D 池，CachedArray 也同时登记。实际原生绘制已经使用 C++ 中的对应存储，因此这套 TS 实例是重复运行状态。

新路径没有创建这些实例。相同 JS 包的原生配置保留五个登记容器，全部没有元素析构器；默认组件配置和全 OFF 仍为八个、两个析构器。这里清理的是重复状态，没有以“用户回调”名义豁免这些引擎函数，也没有新增对原生批次池定时缩容的承诺；其实际资源复用、纹理缓存失效和 Root 释放仍沿用既有 C++ 策略。其他模块的资源回调继续在对应模块迁移时核对。

## 验收

Windows Release 三配置对照通过：绑定身份、无重复 TS 字段、重复创建入口幂等、设备引用、首个可见相机、visibility 位掩码及脱离场景节点。沿用相同相机/Canvas、字体、Graphics、Mask、RichText、透明度、Prefab 和共享资源像素场景，原生配置经过两次进程内 VM。

原生测试宿主在 C++ 相机查询、根排序和空场景 Root 销毁的操作区间前后采集 precise coverage，五段记录的实际 JS 执行均为 0。Root 销毁后仍保留 batcher 包装对象，重复查询、更新、上传、reset 和 GC 通过；无 VM 测试另验证销毁通知早于原生登记释放。复杂绘制场景的释放还通过既有场景销毁与 VM 重启路径验证；本批不把空场景销毁采样扩大解释为所有模块销毁都已零 JS。

完整帧的 60 个稳态样本及 gap、getter/Proxy/监听器/Promise 校准和后续 10 帧通过。ON 仍为每帧 **2 次 API 进入、19 次实际 JS 函数调用**；OFF 为 1 次、54 次，gap 均无 JS。该结果保留了剩余输入与 Widget 工作，没有据此声明整帧完成或性能提升。

普通 Release ON → OFF → ON 回退及保存数据恢复、RAF/Promise、暂停恢复、单步、tsc、11 套/54 项 Jest、HTML5、原生 2D smoke 及无 VM C++ 测试通过。[验收数据、三配置容器清单、源码/播放器哈希和完整执行范围](acceptance/native-2d-20261126/native-batcher-binding.json)

## 复现

先生成共享 Windows Release 包，等待三配置诊断播放器及独立普通 Release 快照构建完成，再执行：

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-frame-maintenance.cjs <ON.exe> <data> <dir>/batcher-containers-ON.json ON
node native/tests/2d-poc/run-frame-baseline.cjs <ON.exe> <data> <dir>/batcher-execution-ON.json --native-frame-sample
node native/tests/2d-poc/run-frame-baseline.cjs <OFF.exe> <data> <dir>/batcher-execution-OFF.json --native-frame-sample-reference
Remove-Item Env:CC_NATIVE_FRAME_COVERAGE
node native/tests/2d-poc/run-frame-maintenance.cjs <OFF.exe> <data> <dir>/batcher-containers-OFF.json OFF
node native/tests/2d-poc/run-frame-maintenance.cjs <组件ON-DirectorOFF.exe> <data> <dir>/batcher-containers-components-only.json OFF
node native/tests/2d-poc/run-frame-baseline.cjs <ON.exe> <data> <dir>/batcher-camera-ON.json --camera-canvas
node native/tests/2d-poc/run-frame-baseline.cjs <OFF.exe> <data> <dir>/batcher-camera-OFF.json --camera-canvas-reference
node native/tests/2d-poc/run-frame-baseline.cjs <组件ON-DirectorOFF.exe> <data> <dir>/batcher-camera-components-only.json --camera-canvas
node native/tests/2d-poc/run-frame-baseline.cjs <ON.exe> <data> <dir>/batcher-driver-ON.json --native-driver
node native/tests/2d-poc/run-component-release-rollback.cjs <普通ReleaseON.exe> <普通ReleaseOFF.exe> <data> <dir>/batcher-release-rollback.json
node native/tests/2d-poc/compare-native-batcher.cjs <dir> docs/acceptance/native-2d-20261126/native-batcher-binding.json
```
