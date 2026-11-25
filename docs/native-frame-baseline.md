# Windows 原生整帧执行基线

2026-11-25，从 v4 的 `d0a2554f5c` 加入诊断探针，在全新 MSVC/Ninja 构建目录编译并运行 Windows x64/V8 的 Debug 与 Release 播放器。每种配置运行一次相同夹具，进程均正常退出。报告含播放器、引擎 JS 和夹具的 SHA-256。[Debug 逐帧记录](acceptance/native-2d-20261125/frame-baseline-debug.json) · [Release 逐帧记录](acceptance/native-2d-20261125/frame-baseline-release.json)

| 每种配置的采样窗口 | V8 进入次数 | JS 与帧间行为 |
| --- | --- | --- |
| 空场景，连续 60 帧 | 每帧 1 次，全部经 `EventDispatcher → gameTick` | 每帧 Promise reaction 为 0，随后帧间进入次数为 0 |
| 校准，1 帧 | 1 次，仍经 gameTick | BEFORE_UPDATE 的用户 once 监听器和其注册的 Promise.then 各执行 1 次，V8 报告 1 次 reaction |
| 校准后，连续 10 帧 | 每帧 1 次 | Promise reaction 和帧间进入次数恢复为 0 |

空场景的组件数组为空，通用调度器登记的定时任务目标数为 0。实际注册的三个系统为 `scheduler`、`view` 和 `dynamicAtlasManager`。三者的 update 都位于组件 update 与 lateUpdate 之间，postUpdate 都位于 AFTER_UPDATE 与 BEFORE_DRAW 之间。运行器同时记录 Director、输入与管线的监听器，以及 Root.frameMove 的相对顺序。采样结束后的关闭事件在两次节拍之间进入 `onClose`，因此只测 Director.tick 会漏记外部入口。

## 观测口径

* 原生探针在主 V8 isolate 统计 BeforeCallEntered 和 PromiseHook 的 kBefore，以 BeforeTick/AfterTick 为帧边界，另计 AfterTick 到下次 BeforeTick 之间的进入。两种计数独立；同一次 VM 进入中可以执行多个 JS 回调。记录 se::Object::call 的可识别函数来源及 EventDispatcher 实际调用的目标名。缺少脚本来源的入口仍计入 V8 总数。
* JS 夹具使用真实的 Game pacer、Director 和 Root。启动时选取空场景，关闭性能面板，通过代理原有阶段入口记录次序。在热身和读出帧输出标记；连续稳态窗口内不注册逐帧采样监听器。原生诊断仅在 Windows/V8 追踪构建且设置 `CC_NATIVE_FRAME_BASELINE` 时启用，没有新增公开脚本接口。
* 本基线测主线程帧路径和 Promise 校准。未向窗口注入触摸、鼠标或 XR 输入，未测移动端、其他 VM、工作线程、加载性能或混合组件迁移结果。启动时播放器报告了默认 SQLite/localStorage 初始化错误，此夹具不使用持久存储。旧增量构建出现过启动崩溃，未采用其数据。2D 的组件 JSB 调用计数继续按原口径单独报告。[原 2D 签收](native-2d-m6-gate.md#windows-overall)

## 复跑

使用已导出的 Windows 图形验收工程，确认其 `localCfg.cmake` 指向待测引擎工作树。在 VS x64 开发者 PowerShell 中执行以下命令。使用新构建目录，保留生成绑定对 CanvasRenderingContext2D.h 的编译依赖。[图形验收工程准备](native-2d-m6.0-windows-jsb-trace.md)

```powershell
$probe = (Resolve-Path native/tests/2d-poc).Path
$project = Join-Path $probe 'build/graphics-gpu-project'
$export = Join-Path $project 'build/windows'
$env:VSLANG = '1033'
foreach ($config in 'Release','Debug') {
    $build = Join-Path $probe "build/frame-probe-$config-new"
    $flags = if ($config -eq 'Release') { '/O2 /Ob2 /DNDEBUG' } else { '/Z7 /Od' }
    cmake -S "$project/native/engine/win64" -B $build -G Ninja "-DRES_DIR=$export" "-DCMAKE_BUILD_TYPE=$config" "-DCMAKE_CXX_FLAGS_$($config.ToUpperInvariant())=$flags /DRECORD_JSB_INVOKING"
    if ($LASTEXITCODE) { throw "Configure failed: $config" }
    cmake --build $build --parallel 8
    if ($LASTEXITCODE) { throw "Build failed: $config" }
    node "$probe/run-frame-baseline.cjs" "$build/native-2d-m6-gpu.exe" "$export/data" "$build/frame-baseline.json"
    if ($LASTEXITCODE) { throw "Baseline failed: $config" }
}
```

运行器在独立目录复制播放器与资源并注入夹具，输出原始日志位置。逐帧 JSON 在正常退出、校准回调校验、帧及其后间隔完整性检查通过后生成。对照时按场景和窗口内的相对帧次比较，绝对帧号会随启动耗时变化。基线中的每帧 1 次是迁移前实测值，完成迁移的目标为 0。
