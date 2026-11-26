# UIRenderer 原生基类与统一脏队列

本批补齐公共 UIRenderer 与既有 C++ 基类之间的直接绑定，并移除整帧驱动中调用 TS 脏渲染器循环的过渡入口。仅在新版 Windows/V8 Native Director 配置启用；Web、组件 ON/Director OFF 和旧播放器继续原来的 UIRenderer 路径。整帧零 JS 门禁仍未通过。

## 对象与薄壳

目标配置中的公共继承关系为 UIRenderer → Component，Sprite、Label、Mask、Graphics 经 UIRenderer 继承 Component。UIRenderer 本身使用 Component 工厂创建，进入 Node 的强引用组件数组，使用同一个绑定实例完成查询、激活、启停和销毁。V8 构造边界与脚本类登记均拒绝用户继承 Native UIRenderer；用户脚本通过 Component 组合访问。

`ui-renderer.jsb.ts` 在原有 `cc.UIRenderer` 声明处接收类元数据，以 C++ 绑定类型替换实现。公共材质 API 从原 Renderer 适配到薄壳，保留函数与访问器，不复制 Renderer 的类 ID 和名称。原类名、序列化 ID、customMaterial、颜色及混合因子元数据仍由 TS 管理；临时 `_materials` 槽数组沿用原来的不序列化规则。C++ 没有 serialize/deserialize。

绑定基类原型适配前，将生成的 C++ 入口保存到独立的内部描述表。派生组件取得这些原入口，避免 getSharedMaterial 等调用绕回薄壳递归，也保留借用的 RichText 绘制对象路径。

直接使用 UIRenderer 时，C++ 按需创建基础 RenderEntity，以原始指针和配对引用计数持有；加载时确保 UITransform 并关联 Node，启停更新实体与原生管理器，销毁前解绑实体和材质。派生组件继续使用自己的实体。本批未新增智能指针。

## 脏队列与能力切换

新版播放器发布 `_installNativeUIQueue` 内部能力入口。它同时作为薄壳启用 Native UIRenderer 的依据，避免新版 JS 包在缺少该能力的旧播放器上误用原生基类。

Native 配置的内部 uiRendererManager 单例将登记、移除、标脏和手动刷新委托给 C++ UIRendererManager；UIRenderer 公共标脏与显式更新 API 也调用原生入口。Director 自动帧在原来的 BEFORE_DRAW/Root 提交位置刷新 C++ 队列，跳过 TS prepareRender 阶段。没有删除 Web 管理器或旧播放器过渡阶段。C++ 队列既有的去重、更新期间移除、重入和下一帧标脏规则继续使用，所有真实几何更新由 Native 组件执行。

UIStaticBatch、UIMeshRenderer 属于已排除的废弃组件，SpriteRenderer、ModelRenderer 按用户要求暂缓。Native 整帧配置保留其类元数据用于导入和名称查询，但构造检查拒绝创建这些组件及其派生实例；没有为它们补充 TS 运行替代品。其余模块仍按整帧计划逐批迁移，不能据本批扩大支持范围。

## Color 视图

当前 Color 使用 Uint8ClampedArray 保存通道。Native 薄壳在该存储层提供视图，读取来自 C++，标量与 bulk 写入沿用 clamped-array 的归一化后更新 C++。因此 Color.set、克隆、向量转换、原位反序列化和 C++ 直接修改通道都保持可见。

销毁组件时将保留的 Color 视图改为普通独立存储，并解除其 owner；用户继续持有或修改旧 Color 不访问已销毁的 Native 组件。此视图只服务脚本 API 与序列化，原生帧不通过它读取颜色。

## 验收

真实 Windows 场景在三个配置下对照：组件与 Director 均 ON、均 OFF，以及默认的组件 ON/Director OFF。验证 UIRenderer 身份/依赖、类名和序列化 ID、序列化字段规则、非默认颜色反序列化、customMaterial 引用克隆、子 Sprite 的实际透明度、销毁后保留的 Color，以及原有相机/Canvas、字体、Graphics、Mask、RichText、共享资源、GC 和 VM 重启。

Native 专项另验证禁止继承与已排除类的构造失败、颜色 clamping、bulk 写入、C++ 通道修改后的脚本读取、Color 身份与克隆。无 VM 单测验证基础实体、依赖、priority、启停和销毁；原生 2D 测试保留原管理器的变更与重入用例。

诊断模式采集同包的 60 个稳态帧及 gap、getter/Proxy/监听器/Promise 校准和后续 10 帧。ON 每帧从上一批 4 次 API 进入、29 次脚本函数调用降为 **3 次 API 进入、24 次函数调用**；OFF 保持一次 API 进入、54 次函数调用。ON 不再执行 TS updateAllDirtyRenderers，也不再派发 prepareRender 过渡阶段。该数据是执行清单，不是性能结论。

普通 Release 另跑 ON → OFF → ON 发布回退。类型检查、7 套/40 项 Jest、HTML5、原生 2D 和无 VM 测试均通过。[完整逐帧数据、三配置结果与复现哈希](acceptance/native-2d-20261126/native-ui-renderer-base.json)

## 复现与后续

先生成一次共享 Windows Release JS 包，并等待三种配置的播放器及独立 exe/DLL/CMakeCache 快照构建完成，再运行：

```powershell
node native/tests/2d-poc/run-frame-baseline.cjs <ON.exe> <data> <dir>/renderer-base-camera-ON.json --camera-canvas
node native/tests/2d-poc/run-frame-baseline.cjs <OFF.exe> <data> <dir>/renderer-base-camera-OFF.json --camera-canvas-reference
node native/tests/2d-poc/run-frame-baseline.cjs <组件ON-DirectorOFF.exe> <data> <dir>/renderer-base-camera-components-only.json --camera-canvas
node native/tests/2d-poc/run-frame-baseline.cjs <ON.exe> <data> <dir>/renderer-base-driver-ON.json --native-driver
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-frame-baseline.cjs <ON.exe> <data> <dir>/renderer-base-execution-ON.json --native-frame-sample
node native/tests/2d-poc/run-frame-baseline.cjs <OFF.exe> <data> <dir>/renderer-base-execution-OFF.json --native-frame-sample-reference
Remove-Item Env:CC_NATIVE_FRAME_COVERAGE
node native/tests/2d-poc/run-component-release-rollback.cjs <普通ReleaseON.exe> <普通ReleaseOFF.exe> <data> <dir>/renderer-base-release-rollback.json
node native/tests/2d-poc/compare-native-renderer-base.cjs <dir> docs/acceptance/native-2d-20261126/native-ui-renderer-base.json
```

比较脚本核对构建配置、源/包/播放器哈希、实际绘制、VM 重启与 frame/gap 的全部覆盖率范围，并读取 C++、tsc、Jest 和 HTML5 验证日志。输入、Widget、节点视图、UITransform 属性通知和容器维护仍待下沉，后续继续用真实变化与输入场景验收，不能把空队列入口移除视为最终完成。
