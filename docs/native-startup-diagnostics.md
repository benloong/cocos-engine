# Windows 原生播放器启动诊断

`0xc0000008` 的空日志启动失败仍未定位。此前保存的失败不能由随后成功重跑关闭；GC 缓存描述符查询的 `0xc0000005` 是另一故障，已经单独修复。当前整帧发布基线仍按主计划的签收范围执行。

`startup-debugger.cpp` 是独立 Windows 调试宿主，不参与引擎或播放器构建，不增加 JSB 接口。它以 NUL 标准输入和文件标准输出启动原冻结播放器，记录进程创建与模块加载；遇到未处理异常或首次无效句柄异常时，保存故障线程、模块偏移和 minidump。捕获后仍按原异常策略继续，不将异常改成成功退出。诊断启动使用 Windows Debug API，会改变时序，不能代替普通启动或性能样本。

在 MSVC x64 开发命令行编译，输出放在已创建的 PoC build 子目录：

```bat
cl /nologo /std:c++17 /EHsc /O2 native\tests\2d-poc\startup-debugger.cpp /Fenative\tests\2d-poc\build\startup-debugger.exe /Fonative\tests\2d-poc\build\startup-debugger.obj dbghelp.lib
```

`run-native-startup-diagnostics.cjs` 使用真实 Root 所有权运行器，每次新建运行目录、复制播放器/DLL/资源，并验证原有两次 VM 结果。四个必需参数依次为播放器、冻结资源目录、结果父目录和次数；第五个可选参数指定上面构建的调试宿主。省略第五个参数时使用原普通 `spawnSync` 启动路径。

```powershell
$taskLock = [Threading.Mutex]::new($false, 'Local\CocosNativePocValidation')
if (-not $taskLock.WaitOne(0)) { throw 'GL validation busy' }
try {
    node native/tests/2d-poc/run-native-startup-diagnostics.cjs `
        native/tests/2d-poc/build/native-director-stage3/prefab-transform-members/signed-ON/native-2d-m6-gpu.exe `
        native/tests/2d-poc/build/native-director-stage3/prefab-defaults/data `
        native/tests/2d-poc/build/startup-runs 20
} finally {
    $taskLock.ReleaseMutex()
    $taskLock.Dispose()
}
```

诊断模式在同一命令最后追加 `native/tests/2d-poc/build/startup-debugger.exe`。普通、诊断以及其他 GL/播放器测试必须串行。每批创建独立结果目录，逐项原子更新 `results.json`，首个失败即停；保留运行器日志、原玩家输出和可用的调试日志/转储。报告中记录播放器、SDK、工具和夹具哈希，两种模式分开记录，并始终保持 `startupStability: false`、`accepted: false`。定位原因、修复并完成主计划要求的支持配置验证后，才能独立更新门禁。

本轮使用同一冻结播放器完成复用失败目录十次、新建目录的旧诊断宿主二十次和普通运行器二十次对照，未复现原启动失败。新捕获工具另外用故障前无 stdout 的 `0xc0000008` 控制程序、退出码17和不存在的目标校准，确认异常捕获、原退出码与创建失败能够区分。真实故障原因仍未知，不能据这些控制程序认定引擎缺陷已经修复。完整证据与工具复验见[启动诊断记录](acceptance/native-2d-20261130/native-startup-diagnostics-checkpoint.json)。

本轮结束后从43个新运行目录移除1,763个与冻结来源哈希相同的 DLL，回收2.81 GiB。41个恢复来源哈希不变，删除路径已逐项确认；保留播放器、SDK、原失败目录、日志及转储。需要重放旧临时目录时，按检查点的 `cleanup-deleted.jsonl` 从对应 `source` 恢复 DLL；正常运行器会自行创建新目录。
