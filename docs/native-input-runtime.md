# Native 输入运行时下沉记录

## 第一批：输入帧队列处理

本批接入 Windows MSVC x64/V8 Release 的显式 `CC_NATIVE_DIRECTOR` 配置。C++ Director 在 BEGIN_FRAME 之后、BEFORE_UPDATE 之前直接执行输入队列处理，不再每帧调用 TS 的 `_frameDispatchEvents`。暂停帧仍处理输入；处理失败时中止当前帧的后续阶段，不增加帧号。关闭开关或旧 JS 包未安装新适配时，保留原输入阶段。Director shutdown 与 VM 清理分别清除入口与脚本句柄，重启后重新安装。

这是输入队列处理的迁移，完整输入服务尚未交付。平台 EventDispatcher、PAL 缓存写入、坐标转换、Touch 状态、节点指针登记/排序/命中/派发和内置控件仍有 TS 实现。事件载荷暂时继续存放在现有 V8 对象中，绑定 C++ 直接读取这些对象并控制批次；没有建立第二套独立队列，也没有把数据延迟到观测区间之外。后续迁移原生事件载荷时必须保持本批确认的顺序与重入语义。

JSB 仅在初始化时登记 Input 单例、默认方法身份和用户回调适配。没有新增用户公开类或接口；`_installInputFrame` 是 Native 内部能力入口，不参与序列化。Web 的 Input、PAL 与 Director 实现不变。不新增智能指针。

## 队列与动态方法约定

处理顺序为 HMD → Handheld → 鼠标缓存 → 触摸缓存 → 键盘 → 加速度计 → Gamepad → Handle → 清理。

- 每个列表到达自身阶段时取得列表引用和长度快照；逐项读取事件和当前 `_emitEvent`。同阶段追加不在本批处理，向后续阶段追加则可被后续阶段观察到。
- 鼠标、触摸缓存保留各自的 `forEach` 长度快照和实时条目读取。处理完成后清空缓存的逻辑长度，保留池化存储；同缓存处理期间追加的事件沿用原实现的清理行为。
- 默认清理逐个读取当前字段，清空 Keyboard、Acceleration、Gamepad、Handle、HMD。原实现未清空 Handheld，本批保留这一可观察行为，未顺带修改。
- 输入帧、缓存派发、`forEach`、`clear` 被用户覆盖时，按原调用位置交付实际方法；自定义 getter、访问器和错误对象身份保留。不能仅凭 API 进入数判断 getter 没有执行。
- `_emitEvent`、PAL 事件对象转换和实际指针路由暂时保留原适配。存在事件时，这些仍是引擎 TS 工作，不算已经原生化的用户回调。
- 输入派发的原异常路径继续执行 `_clearEvents`、该分发器的 `onThrowException`，然后报告原错误；没有增加额外清理，也不自动补发失败批次。

## Windows 验收

同一新 JS 包对照提交 `a03c411f2c` 的播放器，在空场景连续 60 个稳态帧与后续 10 帧中：每帧 API 进入由 1 降为 0，实际 JS 函数执行由 12 降为 0；两帧之间也为零。另以 Director 一次性监听器、Promise、原始 getter 和 Proxy 校准，确认观察器没有跳过真实回调。此为执行诊断，不是性能计时，也不证明带输入或完整内置场景的整帧门禁已通过。

队列夹具对照前一播放器与开关 OFF，验证全部阶段、各阶段长度快照、缓存突变、嵌套处理、Handheld 保留、方法覆盖、动态 getter、异常身份及错误清理；Native 配置重启 VM 后再次得到相同结果。空输入与有事件批次清空后的处理区间都同时验证 API 进入为 0 和实际 V8 coverage 为空。

PAL 夹具通过现有 `jsb.onMouse*`、`onTouch*`、`onKey*` 注入事件，使用原事件构造与 Input 派发实现核对类型、窗口、位置、鼠标模拟触摸和键盘顺序。该 Windows 测试播放器没有触摸能力，夹具临时登记触摸转发用于覆盖转换路径，并在结束时移除。它没有模拟 OS 窗口消息，不据此签收真实窗口/平台输入路径。

C++ 无 VM 回归覆盖输入阶段的顺序、失败中止、暂停、旧阶段回退和 shutdown 后重新初始化。三配置 Camera/Canvas/遮罩/字体绘制、13 个 Widget 原生操作区间、节点事件/变换、自动帧驱动、1,152 组 Widget 对齐、TypeScript、11 套/54 项 Jest、HTML5 构建及普通 Release ON → OFF → ON 回退见[验收记录](acceptance/native-2d-20261127/native-input-frame.json)。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-input-frame.cjs <diagnostic-player.exe> <exported-data> <input.json> ON
node native/tests/2d-poc/verify-input-frame.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261127/native-input-frame.json
```

## 后续门禁

完整 W3 和整帧门禁保持未通过，Native Director 默认开关不变。下一批继续原生指针登记、排序、坐标与 Touch 状态、命中/Mask 链和取消派发，并把平台输入直接接到该服务。无脚本监听器时，真实输入仍须驱动原生内置逻辑且不执行 TS；有用户监听器时只按需适配事件并调用用户代码。已访问原生组件薄壳清理、真实窗口尺寸路径、Scene/RenderScene 资源释放、ScriptComponent 所有权环以及其余模块和平台继续遵守主计划门禁。
