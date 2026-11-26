# UITransform 尺寸与锚点通知下沉

新版 Native Director 配置中，UITransform 的 SIZE_CHANGED、ANCHOR_CHANGED 由 C++ 节点事件表直接派发。原生设置尺寸或锚点时不再无条件调用 `_onNativeTransformChange` 脚本转发器。只在选中有效脚本监听器后适配参数并调用用户函数。本批属于整帧阶段 5 第六批，整帧零 JS 门禁仍未通过。

## 职责与兼容

C++ 保留属性去重、LayoutChanged 原生通知和尺寸回调的原顺序，然后向 Node 的 RuntimeEventProcessor 发布节点通知；不为通知单独创建事件处理器。捕获列表、once、失效 target、派发中增删与重入使用既有 C++ RuntimeEventTarget 语义。

JSB 在模块初始化时通过内部 `_installUITransformSignals` 能力启用原生通知，在组件初始化时登记已有的 anchorPoint 视图。该能力只在 Native Director/V8 配置提供，不作为公共 C++/用户声明 API 导出。组件 ON/Director OFF、全 OFF 和缺少该能力的旧播放器继续原来的薄壳转发路径。Web 源实现不变。

类元数据、尺寸与锚点脚本视图和序列化仍在 `.jsb.ts` 薄壳。C++ 没有 serialize/deserialize，也没有新增 NativeComponent、智能指针或额外组件身份分支。

## 参数与同步销毁

尺寸通知没有有效参数；锚点通知必须传回原来的 Vec2 对象，并保持现有五参数调用形式和 target 作为 this 的行为。将 Vec2 拷贝成新脚本对象会破坏引用身份，也会改变回调重入后的可见值。

RuntimeEventTarget 的参数可借用一个同步作用域内的 Vec2View 标记。它包含原生 owner、视图槽位与原始坐标，不依赖脚本引擎。JSB 首次实际交付时，才从 owner 包装对象的 V8 私有视图表取出已登记的 Vec2；不存在脚本视图时，才构造值对象，不强制创建组件包装对象。取得的对象由本次派发作用域临时保活，后续监听器复用同一个对象。事件副本只借用标记，不延长派发生命周期；派发退出时释放临时句柄。

因此，第一个监听器修改锚点时，内层和返回后的外层监听器均看到同一个实时视图；第一个监听器销毁组件并触发 GC 时，后续监听器仍取得同一个已脱离原生 owner 的 Vec2。私有表随组件包装对象回收，没有增加逐视图的全局强根。

原生 setters 在整个同步通知期间用显式 addRef/release 保有已被引用的组件，异常路径也配对释放，避免 Node 的唯一组件引用被监听器释放后继续访问源对象。既有引用数为零的栈内辅助对象继续由调用方管理。

## 验收结果

共享 Windows Release JS 包在组件/Director ON、组件 ON/Director OFF、均 OFF 三种播放器上通过：尺寸与锚点参数、this/参数个数、重复值去重、同步重入、监听器内销毁与 GC、两次 VM 的身份与行为对照。相机/Canvas、真实字体绘制、Graphics、Mask、RichText、透明度及 Prefab 恢复结果保持一致。

测试宿主从 C++ 连续设置尺寸与锚点，在操作前后直接采集 V8 precise coverage，避免漏掉 BeforeCall 无法统计的 getter 和 Proxy。原生配置与默认组件配置各采集两次 VM 的四种操作区间：

| 操作区间 | 原生配置 API 进入 | 组件 ON/Director OFF API 进入 | 实际执行证据 |
| --- | --- | --- | --- |
| 没有监听器 | 0 | 2 | 原生 scripts 为空；默认配置执行旧转发器两次 |
| 两个 once 监听器 | 2 | 2 | 两个用户监听器各执行一次；保留全部执行范围 |
| once 完成后的再次变更 | 0 | 2 | 原生 scripts 为空；默认配置仍执行旧转发器 |
| 仅有已销毁 target | 0 | 2 | 原生 scripts 为空；默认配置仍执行旧转发器 |

空场景 60 个稳态帧及 gap、getter/Proxy/监听器/Promise 校准和后续 10 帧复测通过。ON 仍为每帧 **3 次 API 进入、24 次实际 JS 函数调用**；OFF 为 1 次 API 进入、54 次函数调用；两侧 gap 均为空。本批改善发生在原生属性变更路径，不改变空场景计数。覆盖率观测仅用于执行诊断，不用于性能比较。

普通 Release 另完成 ON → OFF → ON 发布回退及保存数据恢复，比较器分别检查能力标志与相同的业务行为。无 VM C++ 测试、原生 2D smoke、tsc、7 套/40 项 Jest 和 HTML5 构建通过。[验收数据、源码/播放器哈希与完整执行范围](acceptance/native-2d-20261126/native-ui-layout-signals.json)

## 复现与下一步

等待共享包、三配置播放器及普通 Release 快照构建完成后执行：

```powershell
node native/tests/2d-poc/run-frame-baseline.cjs <ON.exe> <data> <dir>/layout-signals-camera-ON.json --camera-canvas
node native/tests/2d-poc/run-frame-baseline.cjs <OFF.exe> <data> <dir>/layout-signals-camera-OFF.json --camera-canvas-reference
node native/tests/2d-poc/run-frame-baseline.cjs <组件ON-DirectorOFF.exe> <data> <dir>/layout-signals-camera-components-only.json --camera-canvas
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-frame-baseline.cjs <ON.exe> <data> <dir>/layout-signals-regions-ON.json --ui-components
node native/tests/2d-poc/run-frame-baseline.cjs <组件ON-DirectorOFF.exe> <data> <dir>/layout-signals-regions-components-only.json --ui-components
node native/tests/2d-poc/run-frame-baseline.cjs <ON.exe> <data> <dir>/layout-signals-execution-ON.json --native-frame-sample
node native/tests/2d-poc/run-frame-baseline.cjs <OFF.exe> <data> <dir>/layout-signals-execution-OFF.json --native-frame-sample-reference
Remove-Item Env:CC_NATIVE_FRAME_COVERAGE
node native/tests/2d-poc/run-component-release-rollback.cjs <普通ReleaseON.exe> <普通ReleaseOFF.exe> <data> <dir>/layout-signals-release-rollback.json
node native/tests/2d-poc/compare-native-layout-signals.cjs <dir> docs/acceptance/native-2d-20261126/native-ui-layout-signals.json
```

最终门禁继续覆盖输入、Widget、节点层级/激活与 children 视图发布、帧末容器维护，以及尚未迁移的受支持模块和平台。本批没有移除旧 EventDispatcher，也没有默认开启 Native Director。
