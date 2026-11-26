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

## 第二批：C++ 指针登记表与分发决策

Director 现在拥有唯一的 C++ `PointerEventDispatcher`。当前登记、待添加、待移除三个数组及派发深度都由 C++ 持有，Native 平台不再用 TS 数组推进指针分发。JSB 在初始化时替换既有分发器的入口并迁入已登记对象；Input 的 UI 优先级位置保持不变，旧播放器和未安装此能力的旧 JS 包继续原路径。Web 源实现不变。

核心的 `Processor` 是输入处理接口，不是 Component 类型，也不改变组件继承结构。登记数组通过原始指针与显式引用计数保有处理器；有引用计数所有者的 Node 也由处理器保有，零引用的栈/内部节点仍须由调用者保证存活。资格检查、处理回调、触摸认领更新整段期间保留当前处理器，覆盖回调中清空登记、销毁节点及异常。Native Node 在输入清理的原位置撤销自身的处理器，位于 node-destroyed 之后、子树及组件销毁之前；无 VM 也执行该操作。Node 事件处理器只保存到所属输入服务的弱关联，登记移除或服务清空时先解除关联，再释放引用。

同一 Node 可以向同一服务登记多个原生处理器。服务接口支持不依赖脚本的处理器和 C++ 自有认领向量；已迁移的 JS 处理器目前通过适配器继续读取原有资格标志和认领数组。该适配器在登记或待提交期间保有原处理器，保持脱离节点仍被输入登记保活的原行为；最终注销后释放。没有新建一份与 JS 认领数组竞争的权威状态。

### 已迁移的决策

- 派发开始增加深度并按原生输入版本失效排序；结束外层派发时先提交添加，再提交移除。添加、删除去重，并取消相反的待提交操作。处理中注销的对象保留到本批结束，资格标志则立即参与后续判断。
- 普通有效节点按相机优先级、祖先/后代及兄弟顺序选择交付次序。相机优先级读取暂时仍通过原处理器适配，用户的已有覆盖继续生效。
- 鼠标由处理结果决定是否继续全局输入；`preventSwallow` 允许继续下层，并在原位置复位。
- 触摸开始处理成功后才认领当前触点；回调中禁用则派发取消并清空认领。移动/结束仅交付认领者，吞噬结束/取消时移除后续处理器的对应认领。
- 捕获本批原始 Touch 引用，但在实际认领、查询及移除时读取其当前 ID，保留回调中 `setTouchInfo` 改变 ID 的行为。停止吞噬状态按旧位置读写，不提前冻结。
- 失败时保留 Input 原有的清理与 `onThrowException` 恢复位置，保留原错误对象；不会用绑定调用失败覆盖用户异常。普通非指针 `once` 的空登记移除直接读取节点数据，避免额外执行 TS getter 或通用 `Has` 的 V8 API 进入。

失活节点通常不会接收输入，但用户可以显式调用 `resumeSystemEvents`。此时旧比较器把无效组按当前列表反转，下一次标脏排序再次反转；本批以显式序号重现该结果，避免向 C++ 排序器传入不满足严格顺序的比较函数，播放器对照覆盖这一情况。互不相连的有效根树在旧比较器中可能无限交换，本批为不同根建立首次出现顺序，C++ 用例验证终止；真实相机的优先级是整数，自定义适配返回 NaN 时按 0 排序，不依赖非传递比较结果。

GC 对照按配置分别记录。启用 Native Director 的前后播放器均验证登记保活、注销后实际回收；组件与 Director 都关闭的完整旧路径中，带 UITransform 的脱离节点注销监听器后仍未回收，上一提交的 OFF 播放器也有同样结果。本批保留该差异并将 `legacyOFFPointerGCGate` 标为 false，不将旧 OFF GC 计为通过。该图的保留原因还须随资源/包装对象所有权审计定位。

### 验证与尚未迁移的部分

无 VM 用例覆盖层级/相机排序、派发中增删和重复登记、吞噬、共享触点认领、启停取消、动态触点 ID、嵌套派发、失败恢复、原生异常、最后所有者释放，以及 Native Node 在普通/回调中销毁时自动注销。真实播放器与上一提交 `ff8783a9d0`、关闭开关路径对照鼠标、触摸、排序、资格 getter 异常、用户回调异常、失活后恢复、重入和 GC；Native 配置在两个 VM 中复测。实际命中钩子在该专项夹具中被替换，以隔离登记和决策，不能把它当作默认原生命中验收。

三配置绘制、默认布局事件回桥门禁、原生 Widget 操作、输入帧队列、节点事件/变换、自动帧、无 VM 回归、TypeScript、11 套/54 项 Jest、HTML5 和普通 Release 回退见[本批验收](acceptance/native-2d-20261127/native-pointer-registry.json)。空场景 60 帧与后续 10 帧继续为零 API 进入、零实际 JS，帧间也为零。

**本批只签收登记表和分发决策。** 生产路径的 `ScriptProcessor` 仍调用既有节点鼠标/触摸处理器、相机优先级读取和取消事件适配；资格标志、进行中的 Touch 与 JS 认领数组尚未完整迁移。平台 EventDispatcher、PAL 转换和 TS 输入链仍存在，实际输入并未达到零引擎 JS，也没有性能改善结论。下一批应以原生节点处理器接管默认命中、悬停/Touch 状态及取消，适配器只保留用户覆盖；随后接入原生平台事件载荷和内置控件。完整输入、W3 和整帧门禁继续保持未通过。

```powershell
node native/tests/2d-poc/run-pointer-registry.cjs <diagnostic-player.exe> <exported-data> <registry.json> ON
node native/tests/2d-poc/verify-pointer-registry.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261127/native-pointer-registry.json
```

## 第三批：默认节点鼠标处理

新增 C++ `PointerEvent` 载荷与 `NodePointerProcessor`。该处理器是输入服务接口的实现，不是 Component，也不改变组件继承关系。原始指针和显式引用计数保有登记、命中期间的 UITransform、悬停节点及跨节点离开通知的接收者；回调销毁组件、节点或抛出原生异常时配对释放。没有新增智能指针，Web 源实现与 C++ 序列化职责不变。

### C++ 与薄壳职责

- 默认鼠标按下、抬起、滚轮和移动直接调用 C++ UITransform 命中，使用实际相机窗口、可见性和实时 Mask 祖先链；排序时的默认相机优先级直接查询原生 Batcher2D。
- Node 原生事件处理器保存 `previousMouseIn` 和窗口外状态，Director 的指针服务保存悬停 Node。JSB 对应字段和 `Node._hoveredNode` 是这份状态的视图；包装对象引用只保留原有脚本对象存活语义，不作为另一份悬停权威状态。
- 命中后直接走 C++ Node 捕获/目标/冒泡传播。没有选中脚本回调时不创建 JS 事件对象。首次交付用户监听器或覆盖方法时才按登记的 EventMouse 原型建立视图，不执行 TS 构造函数。
- 同一次鼠标输入的 leave/enter/move 共享一个事件对象；事件结束同步最终 type、bubbles 和停止标记，保留原始 `eventType`、窗口、按钮、坐标、前帧坐标、移动量和滚轮载荷。用户改写坐标或 `preventSwallow` 后，后续命中与吞噬在原位置读取当前值。
- 普通处理器的外层鼠标方法、对应子处理方法、Node 的 UITransform 查询、UITransform 的 hitTest/相机 getter、事件 getLocation 以及 Node.dispatchEvent 都核对初始化时的方法身份。用户覆盖及缺少可匹配原生 UITransform 的已登记节点仍走原适配；不会把用户方法覆盖当成可以跳过的引擎空方法。触摸处理不参与这些鼠标身份检查。
- 默认的鼠标监听器清理直接清空 C++ 表、注销输入登记和更新资格标志。清理前核对原监听器适配对象及 clear 方法身份；自定义 clear、字段访问器或进行中的触摸仍走原清理钩子。默认资格标志及触摸数据尚未整体迁入 C++。

原异常桥继续保留用户错误对象，失败后的输入恢复位置不变。JSB 缓存的事件视图限于同步输入生命周期；VM 清理先撤销指针登记和悬停引用，再释放适配元数据。旧播放器只收到其支持的一参数事件原型登记；新播放器配旧 JS 包时仍可使用原节点适配。

### 本批验收

Windows/V8 Release 夹具使用真实 C++ 相机和 UITransform，没有替换 hitTest。对照前一提交 `eaedc51985`、完整 OFF 及组件 ON / Director OFF，验证命中/未命中、悬停顺序和事件对象身份、窗口进入/离开、按钮/滚轮载荷、Mask 启停、回调改坐标、用户覆盖、异常身份和恢复及清理覆盖。Native 配置在两个 VM 中复测。

原生起源输入由测试宿主直接构造 `PointerEvent` 并交给 Director 指针服务；这不是 OS 窗口消息测试。`miss`、`masked`、`blocked`、`windowEnter`、`cleanup` 五个具名区间在两个 VM 中均为 **0 次 V8 API 进入、实际 coverage 为空**。有用户监听器或覆盖时仍有薄壳回调桥开销，未作指针性能计时或改善结论。正向纯 C++ 命中和传播由未启动 JS VM 的用例验证；另覆盖窗口过滤、Mask、坐标适配期间销毁 UITransform、悬停离开时的原生异常引用释放及节点自动注销。

保留配置差异：完整旧 OFF 的 destroy 清空监听器后，其鼠标资格标志仍为 true；Native 路径与前一 Director ON 一致，标志为 false。完整旧 OFF 的脱离 Node/UITransform GC 门禁也继续为 false，所有权根因审计仍待完成，不能用 Native 配置通过代替它。

空场景连续 60 帧和后续 10 帧、帧间区间继续为零 API 和零实际 JS。13 个原生 Widget 操作区间、三配置 Camera/Canvas/遮罩/字体绘制、输入帧队列、指针登记与 GC、节点事件/变换、自动帧、旧 JS 包兼容、1,152 组 Widget 数值对齐、原生 2D 冒烟、TypeScript、11 套/54 项 Jest、HTML5 构建及无执行诊断计数器的普通 Release ON → OFF → ON 回退见[验收记录](acceptance/native-2d-20261127/native-node-mouse.json)。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-node-mouse.cjs <diagnostic-player.exe> <exported-data> <mouse.json> ON
node native/tests/2d-poc/verify-node-mouse.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261127/native-node-mouse.json
```

**本批只签收默认鼠标处理。** Touch 载荷、进行中的 Touch、认领数组、默认触摸处理和取消仍由旧适配实现；资格标志、PAL 转换、平台 EventDispatcher 与 TS 输入前端也没有整体移除。接下来先建立原生 Touch 状态及 JSB 视图，再接管默认触摸处理/取消，随后对接真实平台载荷和内置控件。真实窗口、已访问组件薄壳清理、Scene/RenderScene 释放、ScriptComponent 所有权环及其余模块/平台继续执行主计划门禁。完整输入、W3 和整帧目标尚未完成，Native Director 默认保持关闭。
