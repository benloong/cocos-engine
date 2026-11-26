# UITransform 兄弟排序下沉

本批将原生平台 UITransform 的父节点待处理队列、稳定排序和排序事件发布交给 C++。它属于整帧计划阶段 5；节点脚本视图与输入系统尚有兼容同步，不据此签收整帧零 JS。`CC_NATIVE_DIRECTOR` 保持默认 OFF，Web 实现不变。

## 职责与执行顺序

`UITransform` 在加载、priority 改变和有效的父节点变更时直接登记父节点。父节点变更沿用 RenderRoot2D 边界规则；加载和 priority 的规则不变。C++ 用有序原始指针数组与去重集合保存队列，Node 的既有子节点数组仍是原生权威数据。

JSB 模块加载时，用 C++ RuntimeEventTarget 监听器替换原来的两个 TS 监听器，保持它们在 AFTER_UPDATE 与 BEFORE_SCENE_LAUNCH 的登记位置。每个排序批次按以下顺序执行：

1. 提取并清空待处理队列，严格检查父节点有效性。
2. 对 Node 子节点按 UITransform 的原生 priority 排序；没有 UITransform 时 priority 为 0，同优先级按原 siblingIndex 保持稳定。
3. 仅在排列改变时，通过 JSB 同步已有 JS children 数组，并标记原输入事件分发器的排序状态。同步保持数组身份，在索引与顺序通知前完成。
4. C++ 更新 siblingIndex，发出既有 SiblingOrderChanged 信号；公开的 CHILDREN_ORDER_CHANGED 监听器由原生事件表交付。
5. 保留原模块的 `childrenSiblingOrderChanged` 字面量事件，随后继续其他 AFTER_UPDATE 监听器。

未改变排列的已登记父节点仍收到原来的顺序通知，但不调用视图同步桥。空队列完全在 C++ 返回。回调中新登记的父节点进入下一批；排序过程不反复消费新增任务。

## 对象与错误处理

队列对父 Node 配对 addRef/release。已有脚本包装对象在队列和当前批次存活期间配对保活，避免脱离场景后丢失脚本元数据；原生独有父节点不会为了排序创建 JS 包装对象。排列转换使用保活的原始 Node 指针快照，回调可安全改变节点层级。

同一父节点在当前批次与下一批同时存在时，脚本保活单独计数。批次保存自己的释放回调，即使回调中关闭运行时，也能释放对应引用。场景启动前清空待处理队列；Director::shutdown 关闭队列并释放保活关系，VM 清理再释放 JSB 协议对象。

同步异常通过既有 invokeScriptEvent/callNativeEvent 约定保留错误身份；本批停止后仍释放未处理父节点。无 VM 单测另验证回调返回失败、待处理父节点销毁、重入排队以及批次中关闭运行时。

这些排序、队列和所有权方法均从 SWIG 公共导出中排除。JSB 只安装内部适配入口；序列化与反序列化仍属于薄壳。

## 验收与边界

同一 JS 包在三种 Windows Release 配置下验证：Director/组件均 ON、均 OFF，以及默认的组件 ON/Director OFF。真实绘制夹具覆盖同优先级稳定性、无 UITransform 子节点、原生 priority 写入、C++/JS 排列一致、数组身份、索引/字面量/AFTER_UPDATE 顺序、重入、异常身份、暂停时队列保活与清空后的 GC。

诊断模式的同一空场景采样中，60 个稳态帧及 gap 和校准后 10 帧的执行记录表明，ON 的 API 进入由 5 降至 4、脚本函数调用由 34 降至 29；OFF 仍为 1 次 API 进入、54 次函数调用。getter、Proxy、监听器与 Promise 校准保留。此数据只表明调用路径已移除，不作为性能结论。

普通 Release 独立复跑 ON → OFF → ON 发布回退，以及相机/Canvas、字体、遮罩、共享资源、销毁、GC 与 VM 重启。无 VM 单测、原生 2D、类型检查、7 套/40 项 Jest 和 HTML5 构建通过。[完整验收记录](acceptance/native-2d-20261126/native-ui-sibling-order.json)

**仍需迁移：** 排列变化时的 JS children 视图发布与输入脏标记、Widget.refreshScene、输入派发、TS 渲染脏队列和容器维护。后续节点视图与原生输入实现应消除当前兼容回调，并用执行级观测验证真实变化/输入场景；不能仅凭空场景的入口减少签收最终目标。

## 复现

使用同一共享 Windows Release JS 包，构建并保存各配置的 exe、DLL 和 CMakeCache 独立快照。确认构建与复制成功后再启动对应测试。

```powershell
node native/tests/2d-poc/run-frame-baseline.cjs <ON.exe> <data> <dir>/sibling-camera-ON.json --camera-canvas
node native/tests/2d-poc/run-frame-baseline.cjs <OFF.exe> <data> <dir>/sibling-camera-OFF.json --camera-canvas-reference
node native/tests/2d-poc/run-frame-baseline.cjs <组件ON-DirectorOFF.exe> <data> <dir>/sibling-camera-components-only.json --camera-canvas
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-frame-baseline.cjs <ON.exe> <data> <dir>/sibling-execution-ON.json --native-frame-sample
node native/tests/2d-poc/run-frame-baseline.cjs <OFF.exe> <data> <dir>/sibling-execution-OFF.json --native-frame-sample-reference
Remove-Item Env:CC_NATIVE_FRAME_COVERAGE
node native/tests/2d-poc/run-component-release-rollback.cjs <普通ReleaseON.exe> <普通ReleaseOFF.exe> <data> <dir>/sibling-release-rollback.json
node native/tests/2d-poc/compare-native-ui-order.cjs <dir> docs/acceptance/native-2d-20261126/native-ui-sibling-order.json
```

比较脚本同时读取构建快照、无 VM/原生 2D/HTML5 日志，保留同包哈希和 frame/gap 的全部覆盖率范围。配置、绘制、生命周期或校准轨迹不匹配时拒绝生成记录。完整门禁仍按[整帧计划](native-frame-runtime-plan.md)执行。
