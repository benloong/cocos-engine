# 整帧 JS 执行观测

Windows x64/V8 的整帧验收使用两组独立数据：`AddBeforeCallEnteredCallback` 记录 Native→V8 API 进入；V8 precise coverage 记录实际执行的脚本函数与代码块。两者不能互换。C++ 原始 `Object::Get` 可以执行 getter 或 Proxy trap，而 API 进入计数仍为 0。旧基线继续保留其 API 口径。

## 诊断实现

仅在 Windows 的 `RECORD_JSB_INVOKING` 诊断构建中编译。同时设置 `CC_NATIVE_FRAME_BASELINE=1` 和 `CC_NATIVE_FRAME_COVERAGE=1` 才启用。需要关闭 V8 debugger；已有 debugger 的构建会明确报告错误，避免创建两个 Inspector 实例。普通 Release 不编译观测器。

观测器在 C++ 内创建无传输通道的 Inspector session，只启用 Profiler 的 precise coverage，不开放端口、不启用 Debugger、不导出产品绑定。`callCount=true`、`detailed=true`；每次读取后由 V8 清零覆盖率计数。BeforeTick 采集上一帧结束至本帧开始的 gap，AfterTick 采集完整帧。帧内包括平台调度、Director、Promise 检查点、延迟释放和帧末任务；gap 与 frame 一并存档。VM 清理前停止 Profiler、销毁 session/context 记录和 Inspector，重启时重新创建。运行时对象使用原始指针和显式释放；Inspector Channel 的消息参数遵循 V8 API 强制的所有权签名。

每条 `FRAME_COVERAGE` 记录保留 scriptId、URL、函数名、UTF-16 源码范围、各代码块 count。只滤除所有范围 count 均为零的函数；匿名函数、未知 URL、根范围为零但分支恢复执行的函数都保留。离线解析关联本次 JS 包的行号，不使用逐帧 JS 监听器采样。

precise coverage 会改变优化状态，采集和日志也增加成本。**此模式只验收执行归因，不能用于性能对比。** 性能和发布回退使用关闭诊断的普通 Windows Release。

## 校准与当前结果

同一 JS 包、同一空场景，在 ON/OFF 两侧均验证：

- 连续 60 个稳态帧及其 gap，校准后再采集 10 帧及 gap；稳态没有夹具逐帧回调。
- 原生测试探针直接读取对象属性；getter 和 Proxy get trap 各执行一次，API 进入各为 0，覆盖率各记录一次函数执行。
- 一次 Director 监听器和一次 Promise reaction 均记录一次；Promise 顺序与旧基线一致。
- 开启观测器时的真实相机/Canvas、渲染、销毁及进程内 VM 重启，确认监听器和 Inspector 释放后能重新安装。

| 空场景稳态（诊断构建） | ON | OFF |
| --- | --- | --- |
| Native→V8 API 进入/帧 | 5 | 1 |
| 实际脚本函数调用/帧（根范围 count 之和） | 34 | 54 |
| gap 中的实际脚本函数执行 | 0 | 0 |

ON 的 20 个不同函数包含输入事件缓存的清空/派发、UITransform 排序、Widget.refreshScene、UIRenderer 脏队列、可伸缩容器维护，以及桥接内部的 dispatch、invokeScriptEvent、invokeStage、isCCObject 和 `_scene` getter。完整源码范围和逐帧计数见[验收记录](acceptance/native-2d-20261126/native-frame-execution-coverage.json)。这些都是待迁移或随桥接消除的真实 TS 执行；现阶段未通过纯内置场景零 JS 门禁，也不据此推断一般场景性能。

## 复现

先按[整帧计划](native-frame-runtime-plan.md)构建同源 Release 诊断 ON/OFF 播放器、保存独立 exe/DLL/CMakeCache 快照，再生成一次共享 Windows JS 包。必须等待构建和复制成功后再启动对应播放器。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-frame-baseline.cjs <ON.exe> <data> <ON.json> --native-frame-sample
node native/tests/2d-poc/run-frame-baseline.cjs <OFF.exe> <data> <OFF.json> --native-frame-sample-reference
node native/tests/2d-poc/run-frame-baseline.cjs <ON.exe> <data> <restart.json> --camera-canvas
Remove-Item Env:CC_NATIVE_FRAME_COVERAGE
node native/tests/2d-poc/run-component-release-rollback.cjs <普通ReleaseON.exe> <普通ReleaseOFF.exe> <data> <rollback.json>
node native/tests/2d-poc/compare-frame-execution-coverage.cjs <ON.json> <OFF.json> <acceptance.json> <restart.json> <rollback.json>
```

比较脚本校验 JS 包、夹具和校准轨迹一致，按函数记录字典压缩保存每帧 frame/gap 的全部执行范围，保留播放程序哈希。异常、缺少区间、丢失校准函数或重复采样均使验收失败。其他 VM 后端、Wasm、编辑器、远程 debugger 等配置仍须另行实现或声明支持边界；本记录仅签收 Windows/V8 的观测能力，不扩大运行时支持范围。
