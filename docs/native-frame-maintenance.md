# 帧末容器维护下沉

新版 Native Director 配置中，自动帧的容器维护由 C++ 执行，不再每帧调用 `scalableContainerManager.update` 的 TS 实现。迁移包含到期时钟、容器遍历以及 Pool、RecyclePool、CachedArray 三类内置缩容算法。空场景仍有输入和 Widget 等脚本工作，本批不签收整帧零 JS。

## 时钟与帧顺序

FrameMaintenance 在 C++ 保存 double 类型的累计时间和缩容间隔。沿用原来的严格 `elapsed > interval`，单次 update 最多执行一轮，完成后才减去当前间隔；回调修改时间、修改间隔、同步重入或失败时，都保留原来的处理顺序。没有改成补发循环或归零时钟。

Director 在 Node changed flags/临时节点数组清理之后、END_FRAME 之前调用原生维护服务。暂停更新时仍维护，停止动画时不推进；reset/purge 的行为沿用原流程。服务与脚本句柄在 VM 清理前断开，重启时重新登记。

`director.jsb.ts` 通过 `_installFrameMaintenance` 内部能力接入同一个管理器对象，并为 elapsed/interval 提供访问 C++ 状态的薄适配。自动帧不执行这些脚本访问器。默认组件 ON/Director OFF、全 OFF 及缺少该能力的旧播放器继续原路径。未修改 Web 的 Director、ScalableContainer 或三类容器源实现。

## 容器与脚本回调

C++ 直接读取既有池的存储、数量和阈值，执行缩容分支、整数移位、取整、析构次序和数组长度更新。容器及其 data/array 对象保持原身份，没有为了维护复制一套脚本数组。管理器仍使用原来的登记数组与 `_poolHandle`；自动遍历由 C++ 读取，不进入 JS 循环。

遍历沿用动态长度：回调移除当前容器后，fastRemoveAt 移到当前位置的条目会在本轮跳过，新追加条目仍可在本轮访问。元素析构循环也重新读取当前端点和存储，允许回调改变池容量。

初始化保存三类原始 tryShrink 方法的身份；遇到原始方法时执行 C++ 算法。用户改写 manager.update、manager.tryShrink 或具体容器的 tryShrink 时，C++ 在原阶段交付该方法，保留 this、参数与失败处理。用户 getter 仍可在动态查找时执行。元素析构器也按原规则调用，用户可在覆盖方法中调用之前保存的方法，避免再次进入覆盖查询造成递归。

绑定只额外保有一个管理器单例、原始方法身份和回调桥，VM 清理前释放；没有逐池强根，没有新增智能指针。异常经已有 callNative/invokeScriptEvent 机制传回调用方，直接调用管理器时保持原异常对象。

**尚有引擎析构回调需要迁移。** 当前配置登记了八个容器，其中两个 Pool 的元素析构器仍是 `obj => obj.destroy()` 和 `obj => obj.destroy(this)`。其来源为旧渲染资源/2D 渲染器池，仍在验收记录中逐项列出；本批没有把这些回调当作用户脚本而豁免。后续须随所属存储迁移或移除重复的 TS 池，并覆盖实际增长、回收与缩容场景。原生缩容算法本身零 JS，不等于所有已登记池的析构过程都已原生化。

## 验收

共享 Windows Release 包的三配置对照通过：严格时间边界、长 dt 单次缩容、数量/阈值与舍入、析构顺序、析构中修改容量、遍历中移除及追加、异常身份与剩余时间、用户覆盖/捕获旧方法、getter、重入、暂停帧阶段顺序，以及截断元素的 GC。Native 配置执行两次进程内 VM，结果一致。测试只在暂存资源包中暴露原有管理器，生产包没有测试导出；三配置的暂存包哈希一致。

原生测试宿主在同一 C++ 维护入口前后采集 precise coverage：空容器到期、严格边界、三类内置缩容、未到期、长 dt 和截断元素操作均没有实际 JS 执行。用户析构器和 getter 的覆盖率分别校准为四次、一次。BeforeCall 对纯原生数组/属性写入也会计数：本场景内置缩容和长 dt 均为 4 次 API 进入，但实际 JS 为 0；用户 getter 的 API 计数为 0，实际执行为 1。两种观测均保留，不能互相替代。

完整自动帧的 60 个稳态样本及 gap、getter/Proxy/监听器/Promise 校准和后续 10 帧通过。ON 从上一批每帧 **3 次 API 进入 / 24 次实际 JS 函数调用**降到 **2 次 / 19 次**；OFF 仍为 1 次 / 54 次，gap 均无 JS。原生帧不再派发 `frameCleanup` 过渡阶段。覆盖率诊断会影响优化行为，此数据不作为性能结论。

相机/Canvas、字体、Graphics、Mask、RichText、透明度、Prefab、GC/VM 重启、RAF/Promise、暂停恢复与单步通过。普通 Release ON → OFF → ON 回退及保存数据恢复通过。无 VM C++ 测试、原生 2D smoke、tsc、11 套/54 项 Jest 和 HTML5 构建通过。[完整验收、哈希、容器清单与执行范围](acceptance/native-2d-20261126/native-frame-maintenance.json)

一次诊断播放器在日志初始化前以 `0xC0000008` 退出，日志为空，未取得引擎堆栈；该次不计入成功样本。同一播放器快照随后串行重跑综合场景、专项场景及发布回退通过，启动失败的根因尚未确定。

## 复现与后续

先生成共享 Windows Release JS 包，等待三配置诊断播放器和普通 Release 快照完成，再执行：

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-frame-maintenance.cjs <ON.exe> <data> <dir>/maintenance-containers-ON.json ON
node native/tests/2d-poc/run-frame-baseline.cjs <ON.exe> <data> <dir>/maintenance-execution-ON.json --native-frame-sample
node native/tests/2d-poc/run-frame-baseline.cjs <OFF.exe> <data> <dir>/maintenance-execution-OFF.json --native-frame-sample-reference
Remove-Item Env:CC_NATIVE_FRAME_COVERAGE
node native/tests/2d-poc/run-frame-maintenance.cjs <OFF.exe> <data> <dir>/maintenance-containers-OFF.json OFF
node native/tests/2d-poc/run-frame-maintenance.cjs <组件ON-DirectorOFF.exe> <data> <dir>/maintenance-containers-components-only.json OFF
node native/tests/2d-poc/run-frame-baseline.cjs <ON.exe> <data> <dir>/maintenance-camera-ON.json --camera-canvas
node native/tests/2d-poc/run-frame-baseline.cjs <OFF.exe> <data> <dir>/maintenance-camera-OFF.json --camera-canvas-reference
node native/tests/2d-poc/run-frame-baseline.cjs <组件ON-DirectorOFF.exe> <data> <dir>/maintenance-camera-components-only.json --camera-canvas
node native/tests/2d-poc/run-frame-baseline.cjs <ON.exe> <data> <dir>/maintenance-driver-ON.json --native-driver
node native/tests/2d-poc/run-component-release-rollback.cjs <普通ReleaseON.exe> <普通ReleaseOFF.exe> <data> <dir>/maintenance-release-rollback.json
node native/tests/2d-poc/compare-native-frame-maintenance.cjs <dir> docs/acceptance/native-2d-20261126/native-frame-maintenance.json
```

下一步继续迁移输入、Widget、节点层级/激活与 children 视图发布、旧渲染器/资源池的引擎析构回调，并覆盖其余受支持模块和平台。Native Director 保持按配置显式启用，最终零 JS 门禁继续有效。
