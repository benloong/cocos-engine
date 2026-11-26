# Windows Release 组件生命周期性能对照

本次测量比较 `CC_NATIVE_COMPONENT_API` 的 ON 和 OFF 两种配置。两份播放器使用同一版本的引擎和导出资源，只有组件开关不同。基线提交为 `972723f9c0`。测试使用实际 Windows/V8 播放器和 Director 帧循环。

## 结果

2026-11-26 在 Windows x64、Core i7-13700KF 上完成四对 Release 计时和一对跨桥诊断，共 4,608 个计时帧、1,152 个诊断帧。纯内置组件的稳态帧内耗时中位数接近；纯脚本和混合场景在四个配对轮次中均回退。当前保留组件开关默认 OFF。[完整数据](acceptance/native-2d-20261126/component-release-performance.json) · [逐帧样本](acceptance/native-2d-20261126/component-release-performance.samples.json.gz)

下表每格按 OFF → ON 排列。主线程周期和进程 CPU 取整个采样窗口的每帧均值。启停行的 P95 包含每 8 帧一次的层级激活工作。

| 场景 | 状态 | 帧内 P50（ms） | 帧内 P95（ms） | 主线程千周期/帧 | 进程 CPU（ms/帧） | V8 估算分配（B/帧） |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 纯内置 | 稳态 | 0.0425 → 0.0427 | 0.0655 → 0.0815 | 2,037 → 1,853 | 0.651 → 0.488 | 633 → 493 |
| 纯脚本 | 稳态 | 0.0452 → 0.2218 | 0.0805 → 0.3905 | 1,966 → 2,154 | 0.977 → 0.814 | 646 → 6,541 |
| 混合 | 稳态 | 0.0400 → 0.1618 | 0.0710 → 0.2890 | 2,050 → 2,182 | 0.407 → 0.733 | 486 → 3,394 |
| 纯内置 | 启停 | 0.0370 → 0.0415 | 0.6975 → 0.8180 | 2,163 → 2,136 | 0.814 → 0.570 | 3,683 → 4,345 |
| 纯脚本 | 启停 | 0.0480 → 0.2280 | 0.6260 → 1.0885 | 2,085 → 2,543 | 0.488 → 0.977 | 3,020 → 11,736 |
| 混合 | 启停 | 0.0418 → 0.1695 | 0.5335 → 0.9715 | 2,065 → 2,367 | 0.977 → 0.651 | 2,952 → 8,140 |

单看实际发生切换的帧，纯内置的 P50 为 0.666 → 0.729 ms，纯脚本为 0.489 → 1.042 ms，混合为 0.488 → 0.954 ms。ON 的纯脚本稳态每帧回到 V8 的次数增加 512，估算 V8 分配增加约 5.8 KiB/帧。混合稳态分别增加 256 次和约 2.8 KiB/帧。进程私有提交量的各组中位数在 162–167 MiB 附近；窗口末的读数反映当时的私有提交量，长期保留需要更长的场景切换测试。

## 负载和采样

每个场景有一个公共父节点和 256 个子节点，每个子节点挂载一个组件。测试先替换启动场景，再核对活动场景的全部组件类型和数量。

| 场景 | UITransform | UIOpacity | 用户 ScriptComponent |
| --- | ---: | ---: | ---: |
| 纯内置 | 128 | 128 | 0 |
| 纯脚本 | 0 | 0 | 256 |
| 混合 | 64 | 64 | 128 |

用户脚本的 `update`、`lateUpdate` 各递增一个计数器。稳态期间保持所有节点活动。启停期间每 8 帧将整棵子树停用并立即启用一次。每个窗口先预热 32 帧，再采样 96 帧，逐个核对 start、update、lateUpdate、enable、disable 次数。纯脚本场景每个窗口应各执行 24,576 次 update 和 lateUpdate，混合场景各 12,288 次。窗口内 start 次数为零，12 次启停后所有节点保持活动。

这三个场景刻意省去相机、可绘制对象与资源加载，使纯脚本场景也能独立运行。结果描述组件调度、层级启停及共有的引擎帧开销。渲染输出和资源恢复使用同版本单独的[发布回退验收](acceptance/native-2d-20261126/component-release-rollback.json)。

## 指标和聚合

- **帧内耗时**采自 `BEGIN_FRAME` 到 `END_FRAME`，单位为毫秒，包含该帧的启停和 Director 工作。两帧之间等待下一次节拍的时间在窗口外。P95 取每轮 96 个样本排序后的第 92 个，启停帧另取 12 个实际发生切换的帧的中位数。
- **CPU** 取 `GetProcessTimes` 在整个采样窗口内的内核态和用户态增量除以帧数，包括后台线程。短窗口的 Windows 计账粒度会产生波动，因此同时记录 `QueryThreadCycleTime` 得到的游戏主线程千周期/帧。周期数保留原单位。
- **分配与内存**记录窗口末的进程私有提交量、V8 已用堆，以及窗口内的 V8 GC 次数。V8 分配估值为已用堆增量加上各次 GC 前后已用堆的下降量，除以帧数；它覆盖 JS 堆活动，原生堆累计分配量需单独采集。每个窗口在预热前请求一次 GC。
- **跨桥**在另一次带 `RECORD_JSB_INVOKING` 的 Release 运行中，读取 JSB 调用记录和 V8 的 `BeforeCallEnteredCallback`。分别统计 JSB 包装入口和进入 V8 的次数，包含统一的帧驱动及测量调用。单个脚本方法在 JS 侧直接执行时不会额外产生一次 V8 进入。

先运行一对诊断播放器，再运行四对普通 Release 播放器。每个进程依次运行全部三类场景及其两个窗口；同一对内场景顺序一致。四轮计时交替交换播放器先后并轮换场景顺序。报告分别取四轮中位数，相对变化取同轮 ON/OFF 百分比变化的中位数。跨桥为单次配对计数。原始逐帧样本保留在压缩 JSON 中，包含回调次数、窗口 CPU 和堆读数。

稳态的纯内置场景中，两种配置在 96 帧窗口内都记录了 95 次进入 V8。计数从首帧的 JS 监听器内开始，该帧已经进入 V8。ON 每帧另有 4 次 JSB 包装入口：Director 推进 start、update、lateUpdate 三个 C++ 阶段，以及提交延迟销毁。纯脚本场景每帧增加 512 次进入 V8，混合场景增加 256 次，分别对应 256 和 128 个脚本的两个逐帧回调。ON 的调度器通过 `invokeScriptFrame` 回到脚本接收者，OFF 在 JS 中直接分派这些回调。[C++ 分派实现](../native/cocos/bindings/manual/jsb_scene_manual.cpp) · [JSB 生命周期适配](../cocos/scene-graph/component.jsb.ts)

纯内置场景启停时，JSB 调用从约 536 次/帧降至 43 次/帧，进入 V8 却从约 1.24 次/帧升至 129.49 次/帧。计数按整个窗口摊销，256 个叶节点共享一个父节点，每 8 帧切换一次。层级遍历会对仍有包装对象的节点发送激活后通知，受测期间这部分桥接仍有成本。[原生层级遍历](../native/cocos/core/component/NodeActivator.cpp) · [节点通知桥接](../native/cocos/bindings/manual/jsb_scene_manual.cpp)

## 复跑

从同一份 M6 graphics GPU 导出工程准备四个 Windows x64 Ninja Release 构建目录。使用 `CC_DEBUG_FORCE=OFF`，将 `CMAKE_PROJECT_INCLUDE` 设置为仓库内 `native/tests/2d-poc/component-perf-player.cmake` 的绝对路径。它在测试应用中安装窗口采样函数。四个目录依次使用下表参数并构建 `native-2d-m6-gpu`。

| 播放器 | CC_NATIVE_COMPONENT_API | CMAKE_CXX_FLAGS_RELEASE |
| --- | --- | --- |
| ON / OFF | 分别为 ON、OFF | `/O2 /Ob2 /DNDEBUG` |
| trace-ON / trace-OFF | 分别为 ON、OFF | `/O2 /Ob2 /DNDEBUG /DRECORD_JSB_INVOKING` |

保留每个播放器旁的运行库和 CMakeCache.txt。按[发布回退步骤](native-component-lifecycle-design.md#p7-默认启用与发布)准备 `DEBUG=false` 的 Windows `data` 副本，再从仓库根目录执行下列命令。

```text
node native/tests/2d-poc/run-component-perf.cjs "<ON.exe>" "<OFF.exe>" "<trace-ON.exe>" "<trace-OFF.exe>" "<data副本>" "<输出目录>/component-release-performance.json"
```
