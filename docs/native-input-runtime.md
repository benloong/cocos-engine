# Native 输入运行时下沉记录

**原始版本统一（2026-12-02）。** 本文及其后续实施、约束/越界对比统一以 `d0a2554f5` 为原始版本，遵守[总计划的对比口径](native-binding-convergence-plan.md#原始版本与对比口径2026-12-02-统一)。原文阶段、审计快照、实际被测与签收提交保留真实值，不作为其他原始版本；后续执行以总计划当前约束为准。

本计划仅对 `d0a2554f5` 后新增的 C++ 代码禁用 RTTI 和 C++ 异常，原始代码沿用既有实现与编译选项。各阶段按[新增代码的验收口径](native-binding-convergence-plan.md#新增代码的语言约束)核对差分。

## 后续实施约束（2026-11-27 确认）

**现行发布范围（2026-12-07）。** 默认平台输入、窗口事件和内置组件响应都在 C++ 内完成。保留现行公开 API 的显式操作，删除旧包和回退路径的输入、监听及事件交付入口。用户组件的事件路径、混合场景和兼容协议只保留原检查点记录。以当前正式导出的无用户自定义脚本包验收实际输入和窗口变化。[纯内置发布验收](native-binding-convergence-plan.md#r8-纯内置发布验收)

遵守[脚本公开面与 JSB 职责门禁](native-frame-runtime-plan.md#脚本公开面与-jsb-职责门禁2026-11-27-确认)。Input、EventTarget 及公开事件对象保留用户 API；PointerInput、指针处理器、监听条目/列表和缓存池属于 Native 实现，不新增脚本公开类型或逐类薄壳。复用监听语义不要求把 CallbackList 导出给用户，也不要求在 JSB 构造内部类并探测临时实例。

### 历史输入迁移记录

从本节起，各批次的实现、验收和未完成项均按当时版本归档。“下一批”和“后续门禁”等表述记录原检查点的顺序。涉及用户组件事件交付的现行工作仅为 [R7 退场清理](native-binding-convergence-plan.md#r7-c-与-jsb-过渡文件退场清单)。

确认时的输入适配仍有过渡实现：`input-dispatch.jsb.ts` 的注册/移除/显式 emit 包装、`native-event-bridge.jsb.ts` 的身份映射与错误作用域、`pointer-source.jsb.ts` 的初始化快照，以及已选中 SystemEvent 转发。第十六批接管了新配置中的身份映射与错误作用域；第十七批接管 Input 单例的注册与显式派发；第十八批统一输入方法的实际调用边界；第十九批接管已安装目标的回调算法；第二十批接管有额外源监听器时的普通转换及默认交付；第二十一批接管公开指针事件方法和 Input 默认交付方法；第二十二批接管四个既有公开构造器并隐藏触点辅助构造器；第二十三批移除缓存通用方法对旧 TS 方法和元素构造器的调用；第二十四批接管源快照与缓存初始化登记，移除正常路径中的脚本探测和两个过渡入口。其余部分继续迁移，既有过渡实现不因局部验收就改写为完成状态。可由原生完成的逻辑继续下沉，不在下一批增加同类 TS 算法。初始化所需原型/默认函数身份和用户覆盖保持必要适配，最终核心不应依赖内部脚本对象推进默认状态。

后续由 C++ 接管通用监听存储与源事件目标，保留回调中增删、once、失效 target、重入、用户覆写和原始异常语义，再统一既有兼容转发。C++ 绑定直接处理 VM 对象和选中的用户函数；JSB 只保留公开入口和必要元数据。既有废弃 SystemEvent 仅维持当前兼容合同，不扩大组件范围。验收同时核对用户导出变化、薄壳职责、真实执行与无 VM 核心行为，局部签收不代表整帧目标完成。

第二十五批先接管 SystemEvent 的未暴露监听存储，并建立可收集循环的 VM 私有可达关系和按需兼容投影；指针源与通用 EventTarget 的存储仍在后续清单中。各批验收按具体操作和配置划定范围，不能将此局部进展扩展为所有监听器已经在独立 Native 模型中运行。

第二十六批再将既有公开 EventTarget 的构造与方法接到 C++，让新指针源从创建时就使用私有监听存储。初始化前已经访问的表与数组保留其兼容身份；Eventify、CallbacksInvoker、旧构造器以及 PAL 源对象本身仍在后续清单中。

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

## 第四批：Touch 数据模型与原触点持有

这一批先交付触摸状态的基础对象，不将完整输入目标缩减为数据类。C++ `input::Touch` 和 `TouchPoint` 保存 ID、当前点、前次点、起始点、起始点捕获状态及修改时间。ID 和坐标使用 double，避免转为 float 后丢失脚本原有精度。核心不访问 VM、Director 或序列化；时间由调用方传入，JSB 绑定的变更方法使用 Director 已接管的帧开始时钟。

`setTouchInfo` 将原当前点作为前次点保留，再创建新的当前点；起始点独立复制并仅捕获一次。保留的点引用不会随下一次更新失效。`setPoint` 修改当前点，`setPrevPoint` 替换前次点，均按原位置记录时间。数值参数的 NaN/负零归零、对象参数的赋值顺序及 Vec2 构造/输出转换沿用现有行为；克隆拥有独立的点。核心、事件及包装对象通过原始指针和配对 addRef/release 管理，没有新增智能指针。

### JSB 与派发接入

Native 构建只将 input types 的出口映射到 `index.jsb.ts`，由它导出 `touch.jsb.ts`。这样可以复用原 Touch 原型中的坐标及 View 查询方法，又不会把薄壳对原类的导入重新映射到自身。Web 原始文件与出口不变；未安装此能力的播放器及开关关闭配置直接导出原 TS Touch。

启用能力后，公开 Touch 薄壳继承原生绑定对象并链接原查询原型。普通脚本构造仍按原顺序调用可覆盖的 `setTouchInfo`，支持用户的 Touch 派生类；ID 与变更方法直接绑定 C++，查询工具从原生点视图读取数据。C++ 创建的 Touch 可以直接建立同一公开原型的包装对象，不执行 TS 构造。点视图通过独立引用计数存活，不因外部保留点而保活整个 Touch。原生类包装对象的初始 se::Object 引用交由 GC 释放，临时转换只在交付期间加根；VM 清理释放原型及方法元数据，没有新增实例全局强根。

`PointerEvent` 增加对派发开始时原 Touch 的强引用。JSB 在原有 prepareTouch 位置捕获它，而不是在每次认领时重新取得 `event.touch`。ID 本身不冻结：普通原生 getID 在原认领位置直接读取 C++，所以回调调用 `setTouchInfo` 仍会改变本次认领 ID。用户覆盖 getID 或 getter 时继续调用实际脚本方法并保留原错误对象。回调将 `event.touch` 替换为其他触点时，认领仍使用已捕获的原触点，保持旧派发器语义。

公开的类型化 Touch API、普通绑定实例及 JS 派生类属于本批范围。原生方法对借用到其他对象或未适配的 Proxy 接收者做品牌检查并抛 TypeError；本批不签收 Proxy 透明性，也不保证私有字段替换或枚举形状兼容。公开查询与 UI 坐标工具仍可能执行薄壳 TS，节点触摸处理器也仍使用旧适配，不能由数据存储已迁移推导整条触摸链已原生化。

### 验收与下一步

无 VM 用例验证大数/小数精度、历史点身份、独立起始点、时间、克隆、数值归一化、外部点引用及事件保有原 Touch 的释放关系。Windows/V8 Release 对照提交 `226fa30b36`、完整 OFF、组件 ON / Director OFF 的同一 JS 包，覆盖公开查询、输出参数、UI 坐标、克隆独立性、坐标 getter 重入和部分写入、异常身份、派生类初始化、getID 覆盖/getter 异常及回调替换 `event.touch`。Native 配置重启 VM 复测，并验证 C++ 创建的 Touch 属于公开 Touch 类型、Touch 包装对象可实际回收且外部点视图继续有效。

测试宿主单独围住 C++ Touch 变更、克隆及原触点持有/释放区间，两次 VM 都是 **0 次 V8 API 进入、实际 coverage 为空**。这是具名数据操作区间，不是完整触摸派发或 OS 输入测试，也没有触摸性能计时结论。

鼠标五个具名零执行区间、13 个 Widget 原生操作、60+10 个空场景稳态/帧间零执行、三配置 Camera/Canvas/遮罩/字体绘制、输入帧队列、指针登记/GC、节点事件/变换、自动帧、旧 JS 包兼容、1,152 组布局数值、原生 2D 冒烟、类型检查、11 套/54 项 Jest、HTML5 和普通 Release ON → OFF → ON 回退见[验收记录](acceptance/native-2d-20261127/native-touch-state.json)。完整旧 OFF 的 Node/UITransform GC 差异保持记录为 false。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-touch-state.cjs <diagnostic-player.exe> <exported-data> <touch.json> ON
node native/tests/2d-poc/verify-touch-state.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261127/native-touch-state.json
```

下一批继续把 Node 的进行中触点、认领数组和资格状态迁入原生，并实现默认触摸命中、移动、结束/取消及销毁取消。此后建立原生 EventTouch 载荷、接管平台转换/路由及内置控件。当前认领数组、默认触摸处理、取消、PAL 转换和平台前端仍是过渡路径；其余模块、窗口与资源生命周期门禁继续执行主计划。完整指针状态、完整输入、W3、整帧及 Native Director 默认开启门禁均未通过。

## 第五批：Node 触摸状态与认领数组视图

原生 Node 的事件处理器现在拥有按需建立的 `TouchClaims`、进行中的 Touch 强引用和触摸资格标志。`NodePointerProcessor` 的认领操作直接使用这份存储；它不会因最后一个脚本监听器注销、处理器重新登记而创建另一份认领数组。其他自定义 C++ Processor 仍可以拥有自己的认领策略。组件继承、Node 的 Component 强引用数组和序列化职责没有变化；Web 源实现不变，没有新增智能指针。

### 单一存储与数组视图

默认认领数据由 C++ 持有。稀疏索引和 length 分开保存，大幅扩展数组长度不会分配同样长度的向量；重复 ID、首个匹配、NaN 不自匹配、正负零匹配及稳定移除沿用既有语义。Node 和外部视图通过显式引用计数共享存储，视图可以在 Node 回收后继续读取数据。

JSB 的 `claimedTouchIdList` 返回身份稳定、`Array.isArray` 为 true 的数组代理。数字下标写入、length、delete 和普通数组方法通过原生代理操作更新 C++；C++ 更新也同步已保留的视图。数组 target 是交付缓存，不向 C++ 回灌快照，也不是另一份独立权威存储。默认派发直接读写 C++，不为了查 length 或认领 ID 先取 JS 数组。

替换整个数组、写入非数字、定义特殊描述符、冻结或更换原型属于显式脚本存储覆盖。这些情况使用既有适配读取真实对象，保留替换值身份、访问器异常和只读失败。恢复原默认视图时回到其原生存储；对视图本身做特殊描述符覆盖后不自动假设它又成为默认数值数组。此分支不与默认 C++ 认领存储同时驱动同一次分发。默认稀疏视图还检查继承下标，遇到用户原型数据/访问器时交回适配，避免跳过原有读取行为。

原生视图控制器只引用 `TouchClaims`，不引用 Node。它由 V8 对象持有，原生登记集合及视图关联均不作为全局实例强根；回收或 VM 清理时撤销关联。普通构造字段才被替换为原生访问器，构造期间已有的非默认状态/原型 setter 保留旧适配。

### 进行中触点与 VM 清理

`_dispatchingTouch` 的默认视图读取原生强引用。脚本赋入普通原生 Touch 时保有其 C++ 数据，同时在所属 Node 的 V8 私有数据中保留已有包装对象，以保存用户附加的脚本状态和对象身份。由 C++ 新建的 Touch 直到脚本访问才建立包装对象；保留外部点视图不会反向保活 Node。非原生的显式值仍用原适配存储。

`shouldHandleEventTouch` 的默认读写也直接对应 C++ 状态。自定义字段访问器继续走实际方法，资格和认领优化均先核对访问器身份。默认鼠标清理已适配这些新字段，不能因为字段成为原生 getter 而重新执行空的 TS 清理。

VM 清理先撤销视图发布关联，再清空已绑定 Node 和进行中触点所属 Node 的触点、认领及资格状态；冷字段不会为清理新建认领对象。节点集合是弱登记，原生事件处理器的物理析构撤销登记，包含只访问过冷处理器的 Node。

新增跨 VM 用例实际发现 `NativeMemorySharedToScriptActor` 在原生 Node 被 C++ 保留时仍持有旧 VM 的缓冲区包装句柄，导致后续释放失败。共享缓冲区对象现在以弱登记在旧 VM 尚有效时释放包装句柄；下次访问按现有惰性入口重建同一原生内存的视图。未改变原生内存的所有权，也未新增对原生所有者的强引用。本批验证保留 Node 的状态清空、新 VM 缓冲区重建及安全释放，不将它扩展为整个 Scene/RenderScene 的资源验收。

### 验收与下一步

无 VM 用例覆盖重复 ID、稀疏长度、下标删除/移位、截断、NaN/正负零、视图发布失败不提交数据，以及认领/点视图在 Node 之后存活和 Node 释放进行中 Touch。Windows/V8 Release 与提交 `e858a7c00e`、完整 OFF、组件 ON / Director OFF 对照数组身份/方法/下标、替换和恢复、描述符异常、冻结失败、Touch 包装对象身份与脚本状态保活、释放后 GC、孤立 Node 和冷处理器回收。

两个 VM 各六个具名 C++ 状态操作区间均为 **0 次 V8 API 进入、实际 coverage 为空**，包括已建立的数组视图同步。这不是整个触摸处理区间，也不是 OS 输入或性能计时。重启用例由测试宿主跨 VM 保有一个原生 Node，验证旧 ID/触点/资格清空、新缓冲区可建立以及旧所有者可以释放。

空场景 60+10 帧及帧间零执行、13 个 Widget 原生操作、鼠标五个具名区间、Touch 本体、指针登记/GC、输入队列、三配置绘制、节点事件/变换、自动帧、旧包兼容、1,152 组布局数值、无 VM 回归、54 项 Jest、TypeScript、HTML5 及普通 Release ON → OFF → ON 回退见[验收记录](acceptance/native-2d-20261127/native-node-touch-state.json)。完整旧 OFF 的 Node/UITransform GC 差异继续为 false。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-node-touch-state.cjs <diagnostic-player.exe> <exported-data> <state.json> ON
node native/tests/2d-poc/verify-node-touch-state.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261127/native-node-touch-state.json
```

下一批接入 C++ 默认触摸命中、移动、结束和取消，保留 touch-end 的命中世界点和异常清理顺序，随后迁移销毁取消及原生 EventTouch 交付。当前这些处理及平台前端仍有 TS，鼠标资格及其余载荷也未全部迁移。本批不签收完整指针状态、完整输入、W3 或整帧；默认开启、真实窗口、内置控件和剩余资源/平台门禁保持原要求。

## 第六批：默认触摸处理与取消

### 运行职责

基于 `11eff7f695` 的触摸状态模型，默认 Native 节点处理器直接调用 C++ `NodePointerProcessor`。start 在真实 UITransform/Camera/祖先 Mask 命中后记录进行中 Touch；已认领的 move 不重新命中；end 根据命中结果交付 end 或 cancel；显式 cancel 在派发成功之后清空进行中 Touch。四种处理发生错误时，沿用旧 `_handleEventTouch` 的认领清理规则。

touch-end 的世界命中点只在该次派发中生效。JSB 在派发前读取旧 `_hitTestWorldPoint`，按需设置带 Vec2 原型的值，结束时恢复原对象身份。恢复失败时，沿用原 finally 的顺序：保留进行中 Touch、清理认领并传播原异常。纯 C++ 处理只保存原生世界点，不创建脚本数学对象。

Node 事件处理器新增原生输入清理入口：先移除自身捕获/冒泡监听器并注销指针登记，再为进行中 Touch 派发新的取消事件，成功后释放该触点。取消仍可到达祖先监听器。start 回调中停用节点引发的取消以及销毁取消直接使用处理器派发，保留绕过 Node.dispatchEvent 的语义；用户覆写处理器 dispatchEvent 时交付实际覆写。没有监听器适配器的冷处理器也使用这条原生清理路径。

### JSB 视图与适配边界

JSB 登记默认触摸处理函数、EventTouch/Vec2 原型和处理器派发方法的身份。原生派发只在选中脚本监听器或用户覆写时创建事件对象，原型与公开 EventTouch 相同，保留 source code、touch、changed/all touches、窗口和 simulate 等字段。原生取消使用单触点列表、空 allTouches、窗口 0、simulate=false；真实平台的完整多触点批次尚未接入。本批测试宿主注入的普通事件同样仅为单触点载荷。

进行中原生 Touch 保留强引用；它首次交付脚本后保留同一个包装对象及用户字段，避免回调结束或 GC 后丢失身份。认领仍对派发开始时捕获的原始触点读取实时 ID；脚本替换 event.touch 或覆写 getID 不会把认领改成另一对象的 ID。零监听器路径不为了读 ID 或清理状态创建 Touch 包装对象。

用户覆写 `_handleEventTouch`、具体触摸函数、getLocation、命中测试、派发方法或载荷访问器时，使用已有脚本适配。资格检查只读描述符，不提前执行用户 getter；move/cancel 不额外读取位置或窗口。显式替换的认领数组及自定义清理适配器仍沿用前一批边界。旧 JS 包未登记新触摸能力时，活跃触点清理与取消保留旧路径。Web 源实现和序列化职责保持在原处；未新增智能指针。

### 门禁与复现

无 VM 测试使用真实原生 Camera/UITransform/Mask，覆盖 start 命中/落空、认领 move、end 命中/取消、显式取消、动态 ID、失败清理及销毁先清监听器再通知祖先。Windows/V8 Release 对照完整 OFF、组件 ON／Director OFF 和上一提交；原生 ON 在两轮 VM 中检查 Touch/EventTouch 身份、GC 后脚本字段、数组与 source code、世界点恢复、回调内停用、派发覆写、位置覆写以及 start/end 异常身份。

四个具名宿主区间分别为命中落空、纯 C++ start/move/end、无监听器活跃触点取消和空清理，要求 V8 API 进入为 0 且实际 coverage 为空。带脚本监听器的默认处理区间禁止执行 TS 默认触摸处理、TS EventTouch 构造和 TS hitTest；用户回调主动访问公开查询函数仍会执行对应 JSB/TS 工具。这些计数是诊断结果，不是性能计时，也不是实际 OS 消息或整帧签收。

同包空场景 60+10 帧及 gap、13 项 Widget 原生操作、鼠标、Touch 模型、Node 触摸状态、指针登记、输入队列、三配置绘制、节点事件/变换、自动帧、旧包兼容、无 VM、54 项 Jest、TypeScript、HTML5 和普通 Release ON → OFF → ON 回退见[验收记录](acceptance/native-2d-20261127/native-node-touch-handlers.json)。完整旧 OFF 的脱离 Node/UITransform GC 差异仍为 false。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-node-touch.cjs <diagnostic-player.exe> <exported-data> <touch.json> ON
node native/tests/2d-poc/verify-node-touch.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261127/native-node-touch-handlers.json
```

下一批接入真实平台鼠标/触摸载荷、批次与窗口路由，补齐其余原生指针状态，再迁移内置控件。平台前端、完整 EventTouch 批次、内置控件和完整场景资源释放尚未签收；完整输入、W3、整帧和默认推广门禁保持未通过。

## 第七批：原生指针包与批次状态模型

### 数据与所有权

Director 新增 `input::PointerInput`，以值复制鼠标包和触摸联系人列表，避免持有 OS 回调的临时地址。转换在消费包时读取目标窗口高度、DPR、时钟与配置。鼠标队列与触摸队列分别消费，保留原输入阶段先鼠标、后触摸的顺序；窗口 enter/leave 使用原有窗口 0 及默认字段。完整平台路由尚未启用，当前生产输入帧仍使用原来的缓存泵。

原生模型保存鼠标按下状态、前次位置及模拟触摸移动标志。鼠标按下/移动/抬起先交付对应的模拟触摸，再交付鼠标；未按下的 move 使用缺失按钮值，wheel 使用前次位置差和平台系数。包中的鼠标字段表示复制后的完整快照；平台原始共享载荷的字段沿用及用户覆写仍须在入口接管时处理。

触点表保持插入顺序，以 SameValueZero 比较存储 key。Touch 对象的实时 ID 可以与其存储 key 不同。新增/更新触点在原位置维护前次、当前、起始点及帧时间；end/cancel 在构造 allTouches 快照前释放映射。同批重复 ID 在开始/移动时引用同一个对象，所有联系人先更新再进入监听器。容量与超时准入结果保持旧 TouchManager 行为，超时清理按触点实时 ID 释放，避免改变用户 setTouchInfo 后的语义。

队列消费捕获数量；本批内新增的尾部包仍按旧缓存成功 clear 的行为丢弃，失败保留缓存。重入 reset 后的后续索引受检查，不访问已清空的存储。事件持有 changed/all touches 的独立引用，替换列表先保留新引用再释放旧引用，支持列表相互别名。Director shutdown 释放触点表、队列及回调配置。不使用智能指针。

### 原生事件视图

原生 EventTouch 视图能够提供整个 changedTouches/allTouches 列表。同批复用同一个事件；每次选择下一个触点时重设 touch 和停止传播标志，保留前一回调对 type 等字段的修改。JSB 保留初次捕获的 changedTouches 数组，即使用户替换 `_touches` 属性，后续迭代仍使用原数组；数组自身的条目替换继续可见。显式替换成用户实现的触点时，认领 ID 从捕获的实际脚本对象读取，适配原有用户代码。

这批只验证事件作用域内的列表保活和身份。跨平台包、只由原生触点表保有的 Touch 所附加脚本字段，以及公开 `Input.getTouch/getAllTouches/getTouchCount` 与旧 TouchManager 的统一，尚未签收。不能让两个触点表同时成为运行时权威值后再启用平台入口。

新增的旧 PAL 对照还暴露并修复了上一批的边界：TS 构造的 EventTouch 允许完全不存在 `_hitTestWorldPoint`。原生结束适配原先使用的通用 getProperty 在属性不存在时返回失败，导致这类事件在进入结束监听器前中止；现在按普通脚本属性读取，得到 undefined 后照常派发并恢复。原 Native 播放器复现失败，完整 OFF 与修复后的 Native PAL 路径通过同一用例。Windows 未声明物理触摸能力时，参考夹具显式把 PAL 输出接到 Input；不把该注入测试声明为 Windows 触摸设备验证。

### 验证与接入门禁

无 VM 用例覆盖窗口/DPR、鼠标按钮/移动/滚轮、模拟触摸顺序、完整多触点列表、Touch 历史和帧时间、重复 ID、NaN key、容量及超时、实时 ID 与存储 key 不同、列表别名引用、失败重试和重入 reset。真实 Windows/V8 Release 播放器使用窗口和相机的实际坐标，由宿主注入复制后的包；与上一提交的 PAL 路径对照两触点开始/移动/结束、同事件身份、数组替换、用户触点条目和重复 ID。原生播放器重启 VM 后重复验证。

无监听器的两触点开始/结束区间为零 V8 API 进入且实际 coverage 为空。普通批次区间禁止执行 TS 默认触摸处理与 EventTouch 构造；显式用户触点条目使用旧适配。验收同时复查上一批触摸、鼠标、状态、认领、空场景、Widget 操作、三配置绘制及普通 Release 回退，见[验收记录](acceptance/native-2d-20261127/native-pointer-packets.json)。这些是模型和宿主区间门禁，尚不覆盖真实 OS 输入。

后续平台入口切换须一并完成：

1. 输入服务与公开 Input 查询共用原生触点表，按需保留活跃 Touch 的脚本包装对象及用户字段，并在结束与 VM 清理时释放。
2. 平台事件、显式注入和旧缓存覆写保持到达/批次顺序；保留可观察的 PAL 方法、原始回调及输入 dispatcher 覆写适配。
3. 平台窗口消息直接复制到原生队列，原输入槽转换与派发，避免旧 EventDispatcher/PAL 重复转发；覆盖模拟触摸、全局监听顺序、异常恢复与多窗口。
4. 用真实 Windows 消息以及原生事件总线验证无监听器零进入、选定用户回调、重复注入与 VM 重启。之后才能接管默认入口；内置控件及其他设备继续按后续清单迁移。

```powershell
cc2d_pointer_input.exe
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-pointer-input.cjs <diagnostic-player.exe> <exported-data> <packets.json> ON
```

## 第八批：默认触点表、公开查询与脚本保活

### 唯一权威状态与公开接口

原生 Director 启用时，JSB 初始化将现有 PAL TouchManager 的 getTouch、getAllTouches、getTouchCount、releaseTouch 和 getOrCreateTouch 接到 C++ `PointerInput`。公开 Input 方法继续保留接口和用户覆写能力，默认委托读取同一张表；PAL 的默认触摸转换、鼠标模拟触摸和原生包也共用该表。没有新增对用户导出的 TouchManager 类或全局实例，Web/PAL 源实现不改动。

默认更新在 C++ 维护 Touch 身份、前次/当前点、帧时间及数值规范化。已有触点不读取容量配置，普通新触点只在原准入位置检查多触点与最大数量。容量/超时诊断目前继续调用旧诊断适配，保留日志及用户 getter 的原位置和次数；该分支的完整原生化仍是后续门禁。

显式覆写管理器方法、Touch 方法/点视图、配置 getter、Map 方法或使用非默认接收者时，交付实际脚本适配。判定读取描述符，避免为了选择路径提前执行用户 getter。新建原生包的环境准备复用同一配置，并在脚本储存或方法覆盖不适合直接消费时拒绝绕过适配。

### 包装对象与 Map 视图

C++ 表只持有 Touch 的显式引用。包装对象首次交付脚本时，管理器的 V8 私有表按活跃成员保留该对象，保持用户字段和自引用；不为了尚未访问的触点建立包装对象。表释放成员后，普通查询立即看不到它。原生 end/cancel 在建 allTouches 之前已释放映射，故原生批次在整个派发作用域内继续保留退役包装对象，作用域结束再清理。无监听器的结束也执行此维护。

管理器原有的私有 Map 成为按需物化的真实 Map 视图。普通 get/getAll/count 不要求物化它；显式访问 Map 后，C++ 增删同步视图，用户通过 Map 内建方法产生的普通原生 Touch 变化在下一次访问/消费前归入 C++。数组查询是新数组，Touch 对象身份不变。显式替换 Map 或放入用户脚本值时，保留该存储的适配语义；该配置不能被原生包入口静默绕过。

同步按实际 key 增删，避免 clear 后重插入让 Map.forEach 或跨帧迭代器重复访问原先的成员。V8 私有保活表只在活跃/批次所有权存在时保留对象，释放后的 Touch 自引用循环可回收。VM 清理移除观察器和脚本句柄，Director shutdown 释放表和队列。全程使用原始指针及配对引用计数，未新增智能指针。

### 验收边界

Windows/V8 Release 在两次 VM 中验证：公开查询与原生包共享状态、活跃包装对象字段、释放后查询、退役触点结束通知、真实 Map 身份与内建方法、外部修改/替换、用户脚本条目、方法及点视图覆写、getter 次数和异常身份、跨帧迭代器、借用方法的接收者，以及活跃保活/释放后循环引用回收。另将 PAL 显式注入与原生包交替送入同一触点，验证没有第二张运行时触点表。

测试仅在复制的测试包中暴露现有 PAL 单例，以核对私有 Map；未修改生产导出。记录同时保留原始生产包哈希、该单点变换后的测试包哈希及夹具哈希。上一提交、完整 OFF、组件 ON／Director OFF 使用相同夹具验证兼容行为。

具名冷开始、持有期间移动/结束，以及物化 Map 后的开始区间为 **0 次 API 进入、实际 coverage 为空**。物化 Map 后的单成员结束区间有 **1 次 V8 原生 Map::Delete builtin API 进入、实际 coverage 为空**。这次 VM 维护单独保留原始计数，不能表述为所有区间 API 都为零；也不能用局部无实际 JS 执行代替整帧输入验收。

既有触摸/鼠标/认领/队列、空场景、Widget 原生操作、三配置绘制、旧包、无 VM、TypeScript、54 项 Jest、HTML5 和普通 Release ON → OFF → ON 回退见[验收记录](acceptance/native-2d-20261127/native-touch-manager.json)。完整旧 OFF 的 Node/UITransform GC 差异继续保持原状态，不因此扩大支持范围。

下一步将平台原始载荷、显式注入和缓存顺序统一到原生队列，接入输入 dispatcher 与全局/源监听器，保留窗口坐标、模拟触摸、取消与异常顺序。容量诊断适配、真实 OS 消息、完整内置控件及资源释放继续按整帧计划验证。本批不切换平台入口，不签收完整输入、W3、整帧或默认推广。

## 第九批：Input dispatcher 与全局监听表

### C++ 职责与 JSB 边界

Director 增加原生 Input 全局事件表，复用 RuntimeEventTarget 的显式引用计数、重复登记判定、once、回调期间增删和外层压缩顺序。脚本回调保存在 Input 目标包装对象的 V8 私有数据中，未增加逐监听器全局强根。原生 CCObject 目标失效时直接移除；显式脚本目标及 off 钩子继续通过脚本适配检查。VM 清理先清监听表，再释放包装对象句柄，重启不沿用旧登记。

新增 `input-dispatch.jsb.ts` 接入现有 Input 单例，保留公开 on/once/off、序列化相关代码与原有 TS 输入实现。默认 `_emitEvent` 和 C++ 输入槽均进入原生 dispatcher 遍历；列表保存原始 length 值，每次比较执行原有数值转换，元素及列表替换保持实时可见。默认指针 dispatcher 直接调用原生登记表；默认全局 dispatcher 直接派发原生监听表。自定义 dispatcher、输入方法及全局 emit 仍交付实际脚本函数及接收者。原生事件仅在需要脚本回调/覆写时建立视图，同一事件跨自定义 dispatcher 和全局监听器保持身份。

`preventSwallow` 仍只影响节点处理器之间的传播：命中过节点的事件不会因此继续进入全局 Input 监听器。本批保留原有规则，没有改变这一行为。

NativeEventScope 在 C++ 建立可重入错误上下文，无须为建立 try/catch 控制流进入 TS。dispatcher 方法读取或执行失败后，依次清 Input 缓存、调用该 dispatcher 的恢复钩子，再交付原始异常；清理或恢复抛错会替换先前异常。列表元素读取位于该恢复边界之外。脚本起源调用把同一异常抛回调用者，原生起源交付现有脚本错误出口；undefined、null、0 和 false 也按实际抛出值交付。原生入口在完整事件边界处理微任务，脚本调用中的诊断入口不提前执行 Promise。

### 验证与未通过门禁

Windows MSVC x64/V8 Release 夹具覆盖原生起源事件与脚本起源事件、真实相机/UITransform 命中、节点吞噬、共享视图、全局目标及五参数回调、重复登记、失效目标、once 重入、派发期间增删、列表替换、返回值真值判定、长度 valueOf 次数、异常对象与清理顺序、getter 异常、off 钩子及 Promise 顺序。原生配置在两次 VM 中复测；完整 OFF、组件 ON/Director OFF 和上一提交的脚本入口使用相同夹具对照。既有鼠标/触摸/触点表/输入缓存、空场景实际执行、三配置绘制、无 VM、TypeScript、54 项 Jest、HTML5 及普通 Release 发布回退见[验收记录](acceptance/native-2d-20261127/native-input-dispatch.json)。

具名 `empty`、`miss`、`afterOff`、`invalidTarget` 是**隔离当前事件类型的默认转发监听器之后**测量的 Input 表区间：API 进入为 0，实际 coverage 为空。隔离前的 `defaultAdapters` 仍有 **30 次 API 进入和实际 TS 执行**：兼容 SystemEvent 在初始化时注册匿名转发，即使无人使用也会执行。本记录保留其原始计数与函数名，不能宣称默认输入路径或整帧已经零进入。全局源事件转发、兼容转发、容量诊断及内置控件需要继续迁移。

平台窗口消息和 PAL 原始载荷仍沿原有入口到达缓存，尚未接入默认原生包生产者；新增宿主原生事件测试不代替真实 OS 消息、模拟触摸整批微任务、多窗口和系统事件验证。本批不删除 EventDispatcher，不切换平台入口，不签收完整输入、W3、整帧或默认推广，也不改变 Web 实现。后续先去除默认源/兼容空转发，再统一原始队列与显式注入的到达顺序，最后按真实平台帧边界验收。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-input-dispatch.cjs <diagnostic-player.exe> <exported-data> <result.json> ON
node native/tests/2d-poc/verify-input-dispatch.cjs <result-directory> docs/acceptance/native-2d-20261127/native-input-dispatch.json
```

## 第十批：默认兼容输入空转发

Native 构建用 `system-event.jsb.ts` 补充既有 SystemEvent API。构造时在 C++ Input 表的原位置登记十二项 Input → SystemEvent 转发，保留 mouse、touch、keyboard、devicemotion 映射及 key-pressing → keydown 行为；Director 关闭时仍登记原脚本转发。Web 源文件与 Web 模块选择不改动。

C++ InputForward 在每次派发时读取实际 emit 方法。默认 emit 且普通回调存储没有对应监听器时跳过 TS；普通空列表在需要时直接完成默认 purge 的清理标志写入。只检查数据描述符，不为了选择路径提前执行用户的存储 getter 或 purge getter。自定义 emit、存储、列表或 purge 保留实际脚本适配。触摸转发保持原表达式的求值顺序：先取 emit，再取事件的 touch，即使无人监听也不能跳过已有脚本事件的 touch getter；尚未产生脚本视图的原生触摸不因此构造视图。

转发接收者存储在 Input 包装对象的私有回调表中，C++ 只保存登记句柄；没有新增逐转发的全局脚本根或智能指针。input.off(type) 与 clear 会在原生表中注销相应转发并释放接收者。临时 SystemEvent 的自引用可以在清理登记后回收；VM 清理注销尚活跃的转发，下一次 VM 不重复或调用旧接收者。SystemEvent 公开导出及用户继承行为保持原有形式。

### 验收范围

相同测试包、前一节点与本批原生播放器的 `defaultAdapters` 鼠标区间分别为 **30 次**与 **0 次** API 进入；本批的实际 coverage 为空。此次没有预先移除默认兼容登记。新增夹具同时验证默认鼠标、默认原生触摸、移除/once 后及额外空 SystemEvent 实例的零 API/实际 JS；真实回调验证参数、接收者、顺序、共享触摸身份、重入和异常对象。脚本 touch getter、emit/存储 getter、purge 覆写、Input 注销以及接收者保活/循环回收保持 OFF 和前一节点对照。第一个 VM 故意留下带自引用和失败监听器的活跃转发，第二个 VM 的首次原生鼠标派发必须为零且不调用旧监听器。

三配置功能/绘制、输入缓存/指针/触点表回归、空场景实际执行、TypeScript、54 项 Jest、HTML5 及普通 Release ON → OFF → ON 发布回退见[验收记录](acceptance/native-2d-20261127/native-input-forward.json)。这些是宿主注入区间的诊断计数，不是整帧输入或性能收益的证明。

已选中兼容监听器时暂时仍调用原 EventTarget.emit，以保留其回调与显式覆写行为；通用源 EventTarget 的原生监听存储/回调适配继续在后续迁移。本批不签收完整兼容事件目标，更不签收 PAL 源 emitter、真实 OS 入口、模拟触摸整批微任务、多窗口、内置控件、完整输入、W3、整帧或默认推广。下一步接管源事件和原始载荷的默认路径，按到达顺序接入平台输入槽，再验证真实 Windows 消息。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-input-forward.cjs <diagnostic-player.exe> <exported-data> <result.json> ON
node native/tests/2d-poc/verify-input-forward.cjs <result-directory> docs/acceptance/native-2d-20261127/native-input-forward.json
```

## 第十一批：默认指针缓存转换与鼠标状态

### 原生转换与状态视图

C++ 输入槽在原有鼠标/触摸阶段消费普通缓存载荷，直接使用 PointerInput 转换窗口坐标、DPR、前次位置、按钮/滚轮及模拟触摸，随后进入 C++ Input dispatcher 和节点事件处理器。转换不再调用默认 PAL 构造器、源回调和 Input 的默认触摸循环；只有选中用户监听器或显式覆写时才建立对应脚本视图。触点仍使用此前签收的唯一原生表、批次引用及退役包装对象保活规则。

PointerInput 增加直接派发已复制包的入口，与其原生队列共用状态。直接派发不隐式排空队列；无 VM 用例验证直接 mouse-up 与随后排队 mouse-move 的状态和次数。普通 `_preMousePos.x/y`、`_isPressed` 和 `_needSimulateTouchMoveEvent` 通过原生访问器映射到同一 MouseState，旧适配对这些字段的正常读写也落到该状态。非数值/非布尔赋值保留原脚本值，选择实际适配而不提前强制转换；恢复普通值后可重新进入原生路径。C++ 没有增加序列化/反序列化或智能指针。

JSB 初始化登记默认函数、源监听表和属性描述符。派发前只检查普通数据形状；额外源监听器、属性 getter、替换存储、管理器/坐标方法或容量诊断需要实际适配时，在修改本包状态之前选择原方法。按已保存的 callee 判定路径，保留“取方法 → 求参数”的顺序，避免参数 getter 恢复默认属性后跳过先前已捕获的自定义方法。回调期间还会读取实际 mouse 派发方法，因此模拟触摸回调中新设置的方法能处理紧接着的鼠标事件。

事件原型的构造字段、公开设置方法、缺省按钮值及构造继承关系被覆写时，也保留原构造适配。恢复原定义后重新进入默认 C++ 路径，避免无人监听时跳过用户设置的构造属性钩子。

原生路径维护源 CallbackList 的调用作用域和默认压缩顺序，回调中新增源监听器不会追加入本次快照，移除与重入保持对照。输入槽在全部输入阶段结束后处理微任务；脚本调用、手动 Director.tick 和重入不提前执行 Promise。该控制边界同时覆盖仍使用适配的输入项。

### 验收范围与后续门禁

相同包、相同宿主输入槽的普通鼠标批次，在上一节点为 **27 次 API 进入**，本批为 **0 次且实际 coverage 为空**。未预先移除默认源或兼容监听器。冷鼠标、未按下移动、源监听器注销后、触摸缓存、恢复默认覆写后及排空区间在两个 VM 中都为零。已选中回调的区间禁止执行默认 EventMouse/EventTouch 构造器、PAL 转换及 Input 触摸/模拟循环；用户主动调用的事件工具 API 和 JSB 回调适配仍保留。

Windows 当前声明无物理触摸能力，所以普通触摸源按既有规则更新触点表而不转入 Input。另在复制的测试包中，仅以三个固定启动锚点启用原有触摸登记并关闭鼠标模拟，验证原生多触点分支：开始/结束、同批事件身份、实时 type、替换 `_touches` 后的原数组迭代、传播标志重置、查询时机和退役 Touch 身份。记录保留原包与测试变换后的哈希；这不是 Windows 物理触摸或其他平台的签收。

真实 Camera/UITransform 用例从缓存载荷完成鼠标/触摸命中、吞噬、认领与释放。两种启动配置均对照完整 OFF、组件 ON/Director OFF 和上一节点，覆盖源监听增删、非普通状态、参数/getter 求值、回调中途覆写、缓存重入、手动 tick、Promise 和异常身份。输入缓存/兼容转发/指针登记/触点表回归、空场景实际执行、三配置绘制、无 VM、TypeScript、54 项 Jest、HTML5、旧包及普通 Release ON → OFF → ON 回退见[验收记录](acceptance/native-2d-20261127/native-pointer-source.json)。

记录保留有回调区间的前后原始 API 计数；按需脚本视图和用户工具 API 仍会产生 VM 访问。本批是执行边界验证，没有签收 CPU、分配或整帧输入的性能收益。

容量用例验证在本包尚未修改任何触点之前选择原诊断适配，随后仍可回到原生结束路径。诊断适配会物化此前按需保留的真实 Map；之后 32 个结束触点的区间有 **32 次 V8 原生 Map::Delete API 维护，实际 coverage 为空**。该原始计数单独保留，不归入零 API 区间。

平台消息、显式 jsb 输入及缓存 push 目前仍由原入口生产，本批的零进入测量从复制完成后的原生输入槽开始。下一步必须把默认缓存池和原始包顺序接到 C++ 队列，保留脚本缓存视图与覆写适配，再切换真实 OS/事件总线入口，避免原生队列和旧缓存重复转发。剩余源 EventTarget、已选中的兼容适配、键盘/其他设备、容量诊断和内置控件继续迁移。平台前端、完整输入、W3、整帧及默认推广门禁保持未通过。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-pointer-source.cjs <diagnostic-player.exe> <exported-data> <result.json> ON
node native/tests/2d-poc/run-pointer-source.cjs <diagnostic-player.exe> <exported-data> <touch-result.json> ON --touch-profile
node native/tests/2d-poc/verify-pointer-source.cjs <result-directory> docs/acceptance/native-2d-20261127/native-pointer-source.json
```

## 第十二批：C++ 默认指针缓存池

本批沿用 Windows MSVC x64/V8 Release、`CC_NATIVE_DIRECTOR=ON` 的诊断范围。Director 的 PointerInput 通过 `PointerPacketCache<MousePacket/TouchPacket>` 持有默认包、触点副本与有效长度。有效长度和保留槽位分开：成功清空只归零长度，下一批复用槽位；VM reset 清除包及触点数据。鼠标阶段仍早于触摸阶段。每个阶段保存长度快照、实时读取槽位，复制当前包后再进入回调，避免重入扩容失效；内层成功清空后外层仍可继续读取原槽位，异常批次继续保留。

JSB 在初始化时替换既有 PAL 缓存实例的 push、forEach、clear，并把原私有存储/长度接为原生视图。普通数值载荷在 C++ 复制，鼠标部分字段更新和触点 pageX/pageY 的有无也保留原池化语义。默认消费直接从同一池取值，不先构造 JS 原始事件或调用缓存 getter。薄壳只登记实例、原方法、元素原型与覆盖适配，没有新增用户公开 API；序列化职责不变。Web/PAL 源实现不变，没有新增智能指针。

脚本首次读取私有事件数组时，按保留槽位物化原型一致的真实数组。此后该实例使用这份实时兼容视图：普通 push、元素增长与复用仍由 C++ 完成，元素、载荷及触点对象身份保持稳定；触点列表缩短后再增长会创建新触点副本。脚本修改条目、换数组、设置长度、嵌套遍历与清空，均按本批已覆盖的原行为处理。扩展字段、Symbol、访问器、非普通存储/长度和显式方法覆写选择原实际适配，在原求值位置执行，不重复调用 getter 或重放部分写入。本批没有把私有对象的所有反射操作视为已穷尽验证的公开合同。

### 测量与验收范围

- 测试宿主把原生鼠标/触摸值直接写入未暴露视图的同一 C++ 池；写入及后续消费的具名区间均为 **零 API 进入、零实际 JS**。无 VM 用例另覆盖包复制隔离、嵌套清空、缺失槽位拒绝及 reset。
- 宿主调用默认 cache.push，以及物化视图后的普通复用/增长，实际 coverage 均为空。它们仍各有 **1 次 V8 原生函数 API 进入**；没有把这一计数归零，也没有据此声明 CPU、GC 或分配收益。
- ON、全 OFF、组件 ON/Director OFF 的缓存专项结果一致。覆盖复制隔离、元素原型、对象身份、部分更新、触点缩短/增长、Symbol 与 getter/setter、失败时部分写入及原异常身份、长度转换、外来接收对象、重入和两次真实 VM。
- 两种来源测试配置均对照上一节点 `aa562f0d19` 和两个关闭配置；保留实际 Camera/UITransform、命中/吞噬、源覆盖、手动 tick、微任务和容量诊断回归。容量用例后的 32 次原生 Map::Delete API 维护仍单独记录，实际 JS 为空。
- 输入帧、兼容转发、Input 路由、原生包和触点表回归通过；空场景连续帧与间隙保持零执行。三配置绘制、无 VM、TypeScript、11 套/54 项 Jest、HTML5 构建、旧 JS 包及普通 Release ON → OFF → ON 回退见[验收记录](acceptance/native-2d-20261127/native-pointer-cache.json)。

### 下一批：真实平台入口

**本批未签收原始生产者或 OS 输入。** EventDispatcher 与显式 jsb.onMouse*/onTouch* 仍先执行原缓存回调闭包，再进入本批原生 push。直接写入 C++ 值的是测试宿主；它在私有数组视图已暴露后明确拒绝该入口，避免把新包写到兼容视图之外。平台接入必须同时处理这类实时视图或选择实际适配，不能旁路脚本修改。

下一批先迁移默认鼠标/触摸事件总线入口，保存共享原始鼠标对象的字段存在性、滚轮与指针位置的旧状态，按原生产顺序写入同一缓存。原回调、缓存或属性被覆盖时交付实际方法；不得预读用户 getter、重复转发或创建第二套独立输入队列。再验证真实窗口消息、多窗口、取消、前后台和重启。源 EventTarget、已选中的兼容监听、键盘/其他设备与内置控件仍需继续迁移。完整输入、W3、整帧、跨平台及默认推广门禁保持未通过，原生 Director 默认仍关闭。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-pointer-cache.cjs <diagnostic-player.exe> <exported-data> <result.json> ON
node native/tests/2d-poc/verify-pointer-cache.cjs <result-directory> docs/acceptance/native-2d-20261127/native-pointer-cache.json
```

## 第十三批：默认指针事件总线入队与 Windows 鼠标消息

本批把 EventDispatcher 的默认 Mouse、Touch、WindowEnter 和 WindowLeave 入队接到既有 C++ 缓存池。JSB 初始化登记原回调身份；入口在原始对象更新后检查实际 jsb 回调、来源缓存及 push。均为默认数据属性时，C++ 直接入队，跳过 PAL 缓存回调闭包。任一回调、缓存或 getter 被覆盖时，在原调用位置选择实际适配，不预调用用户 getter，也不额外发送一份事件。旧 JS 包未登记新元数据时保持旧生产适配。

共享原始鼠标对象和触点数组仍由 EventDispatcher 在 C++ 中维护，未在本批删除。鼠标滚轮沿用前次指针位置、按钮与移动量，只更新滚轮值；显式 jsb 输入使用自己的载荷，不改写这份平台共享状态。已被用户保留的原始对象、数组和触点继续随下一包更新。普通可写数据字段用原生数据定义保留属性标志，访问器、只读或特殊原型则继续原 Set 行为，保留用户 setter 与写入失败的现有效果。

未暴露缓存视图的普通入队直接复制到 C++ 池，具名区间为零 API/实际 JS。私有数组已暴露时，入口调用同一原生 push，继续维护实时视图；普通包实际 JS 仍为零，但保留 **1 次原生函数 API 进入**。原始对象的扩展字段、Symbol、getter、Object.assign 覆写和新触点目标的继承 setter 使用原实际复制适配。纯数值复制前检查这些默认假设，避免跳过用户定义的行为。

原默认顶层 V8 调用也是微任务边界。直接入队时，C++ 通过当前脚本栈区分脚本中重入与顶层平台调用，后者补充微任务检查点；保留脚本中生产、输入槽及手动 tick 的既有边界。更广泛的平台微任务、前后台和嵌套系统事件仍属于后续门禁。

### Windows/V8 验收

测试向播放器窗口 1 投递真实 `WM_MOUSEMOVE`，经 Windows 消息泵、SDL、事件总线和 EventDispatcher 到达缓存。原生入队区间在两次 VM 均为 **零 API 进入、零实际 JS**。指定用户 Input 监听器在输入阶段收到目标坐标且仅一次；测量边界不把该用户回调算作无脚本工作。全 OFF 与组件 ON/Director OFF 的同一消息提供旧脚本生产路径校准。此项是程序投递的窗口消息，不是鼠标硬件或完整窗口输入验收。

同一测试包的 Windows 消息入队 API 计数由 **7 降为 0**；总线冷鼠标按下由 **6 降为 0**，单触点开始由 **9 降为 0**。已暴露数组后的普通鼠标移动由 **7 降为 1**，其实际 JS coverage 为空。这些均为具名区间的原始计数，不能外推为整帧性能数据。

鼠标按下/移动/抬起/滚轮、窗口进出、触摸开始/移动/结束/取消另以原生事件总线注入；这部分没有冒充 OS 或触摸硬件验证。三配置对照共享原始对象身份、缓存顺序、显式 jsb 包穿插、保留对象更新、getter 时机、setter/只读字段、Symbol、Object.assign 与继承 setter。源派发、缓存池、触点表、Input 路由、Camera/UITransform 命中与两次 VM 回归继续保留。

最终快照的三配置绘制、空场景逐帧/间隙、无 VM、TypeScript、54 项 Jest、HTML5、旧包及普通 Release ON → OFF → ON 记录见[验收报告](acceptance/native-2d-20261127/native-pointer-ingress.json)。本批仅签收这些具名行为与进入边界，没有签收 CPU、GC 或分配收益。原始 V8 对象仍会构造和更新，非普通适配以及真实 Map 维护的非零 API 计数如实保留。

### 继续实施

显式调用 jsb.onMouse*/onTouch* 及 PAL 便利方法仍会进入原闭包；源 EventTarget 与已选中的兼容转发仍有引擎 TS 适配。后续继续迁移这些默认入口，再覆盖键盘/其他设备、OS 按键与按钮/滚轮、真实窗口进出、多窗口、取消、前后台和 VM 生命周期。内置控件的原生输入行为也须独立验收。EventDispatcher 仍承担其他平台事件和任务，不能据此删除。完整原始生产者、平台前端、输入、W3、整帧及默认推广门禁保持未通过；Web 不变，不新增智能指针。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-pointer-ingress.cjs <diagnostic-player.exe> <exported-data> <result.json> ON
node native/tests/2d-poc/verify-pointer-ingress.cjs <result-directory> docs/acceptance/native-2d-20261127/native-pointer-ingress.json
```

## 第十四批：显式 jsb 指针回调与鼠标便利方法

在已签收的 Windows MSVC x64/V8 Release 配置中，十个默认 jsb 指针回调改为 C++ 创建的原生函数：Mouse Down/Move/Up/Wheel、Window Enter/Leave 和 Touch Start/Move/End/Cancel。鼠标源的六个对应处理函数引用同一批原生函数；四个 dispatchMouse*/dispatchScrollEvent 便利方法也改由 C++ 执行。仅在 Native JSB 初始化时安装，Web/PAL 源实现不变，没有新增用户公开接口或智能指针。

原 jsb 回调由箭头函数固定捕获输入源，原生版本继续忽略调用者提供的 this。便利方法则继续读取实际接收对象的对应处理函数；getter 返回的 callee 在读取后固定，参数求值期间的属性变化不改换此次调用目标。初始化返回的函数保持既有 name、length 与不可构造属性。旧播放器不返回新能力对象时，薄壳继续使用原回调；旧 JS 包未请求这项能力时，新播放器保留原显式回调。

普通载荷直接进入 C++ 包池；已物化的普通数组视图也直接复用 C++ 写入逻辑，无需再通过 V8 调用一次 cache.push。缓存、push、源处理函数被覆盖时，在原求值位置执行实际方法。源缓存 getter 与 push getter 各读取一次，并保留缓存对象作为调用接收者。原始参数保留为 V8 值直到实际调用，不经会丢失 Symbol/BigInt 的标量转换；原异常值直接传回脚本。原始缓存为基本类型时，使用初始化时捕获的 Reflect.get 处理装箱与原始接收者；专项验证了 Number 缓存 getter/方法的严格 this 行为。此处的异型缓存支持是兼容路径，不表示全部私有反射操作均已验收。

### 验收与计数

新 ON、全 OFF、组件 ON/Director OFF 对照相同用例，并以 `dfd51e55a0` 播放器验证升级前行为。覆盖回调形状、非构造性、脱离调用、外来对象接收者、缓存 getter 和 callee 捕获、Number 缓存接收者、触摸 Symbol 参数、Symbol 异常、无效缓存、复制隔离、嵌套生产与微任务。新 ON 在两次 VM 的结果一致。

测试宿主调用默认显式回调、四个便利方法，以及暴露缓存视图后的普通回调，其实际 JS coverage 均为空；从宿主调用原生函数仍各有 **1 次 V8/native-function API 进入**，没有把该计数记为零。对应默认输入消费区间保持 **零 API、零实际 JS**。关闭配置校准原回调/便利方法的真实脚本执行；用户自定义处理函数提供选中回调的观测校准。字段扩展、访问器与特殊复制载荷仍可能执行既有复制适配，本批未签收这些适配的全原生实现。

默认总线和真实 Windows 鼠标消息保持上一批行为：单窗口程序投递的 WM_MOUSEMOVE 入队为零 API/实际 JS，用户 Input 监听器按目标坐标接收一次。原始触摸及窗口进出/取消仍由总线注入验证，不作为硬件或完整 OS 验收。旧 JS 包保持已签收的原生总线入队，同时其显式回调仍执行原脚本，未静默要求重新导出。

输入路由、源派发、缓存池、触点表、实际 Camera/UITransform 命中、三配置绘制、空场景逐帧/间隙、无 VM、TypeScript、54 项 Jest、HTML5，以及普通 Release ON → OFF → ON 回退见[验收报告](acceptance/native-2d-20261127/native-pointer-callback.json)。本批为执行边界验收，不据此宣称 CPU、GC 或分配收益。

### 后续边界

继续迁移源 EventTarget 的额外监听、已选中的 SystemEvent 兼容转发和非普通复制适配，随后接 PointerLock、键盘/其他设备与完整 OS/多窗口/前后台路径。内置控件仍须原生化并独立验证。EventDispatcher 保留其他平台职责。完整原始生产者、完整输入、W3、整帧与默认推广门禁保持未通过，原生 Director 默认仍关闭。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-pointer-callback.cjs <diagnostic-player.exe> <exported-data> <result.json> ON
node native/tests/2d-poc/verify-pointer-callback.cjs <result-directory> docs/acceptance/native-2d-20261127/native-pointer-callback.json
```

## 第十五批：Input 用户函数直接调用与原始异常

源事件目标与兼容转发仍需复用统一的调用/异常边界。本批先移除已由 C++ RuntimeEventTarget 调度的 Input 用户函数包装：初始化通过既有安装入口返回能力标志，注册时用私有数组保留原 callback、receiver、type 和 once。C++ 直接执行选中的函数，保持五个参数、接收者、once 移除钩子、有效性检查、重入和恢复顺序。旧播放器继续生成原包装；旧 JS 包的七参数注册仍可使用新播放器。

原生 Input 既有包装使用 callback.apply。C++ 默认直接调用函数；apply 或其 getter 被覆写时，在原位置调用实际方法，保留接收者和实参数组。基本类型、Symbol、超出 uint64 的 BigInt 接收者存放在数组中，避免标量传输改变原值。普通 CCObject 实例检查由 C++ 检查原型链，遇到 Proxy 或实例判定覆写则执行实际判定。Web/OFF 仍使用原 CallbacksInvoker 的 callback.call 约定；覆写用例分别校准两条已有路径，没有修改 Web 实现。

专项发现 ScriptComponent 默认 `_objFlags` 访问器还会执行 JSB 内的 TS。显式原生 Director 配置现在为该属性提供 C++ getter/setter，继续使用同一标志写入实现，保留 C++ 拥有的生命周期与销毁位。访问器按实际 this 取组件，getter 忽略额外参数，用户覆写仍可观察；序列化字段与职责不变。旧播放器、组件 ON/Director OFF 继续原薄壳访问器。

### 原始异常交付

原 NativeEventScope 把异常经 se::Value 标量转换，Symbol 与超大 BigInt 会改变。现在异常始终留在帧上下文的原始 V8 数据属性中，完成输入清理/恢复后直接复制到外层上下文，或调用实际 cclegacy._throw。输入帧的 callee getter 异常使用同一路径。移除内部标量异常接口，避免再次误用；没有为异常增加 C++ 序列化。

`bfa894a87b` 的原生播放器校准了 Symbol、超大 BigInt 和帧内 callee getter 的损失；新 ON、关闭配置及旧包搭配新播放器均验证原值交付。undefined、null、false、0、NaN、负零、对象异常、节点回调异常、apply getter 异常也逐项保留身份或数值。Node 用户监听仍使用其原脚本适配，本批修正其共享异常出口，不冒充节点调用包装已迁移。

### 验收边界

所测普通 Input 用户函数、Node/ScriptComponent 接收者、九组基本类型接收者、Proxy 接收者、once/移除钩子、apply 覆写及 Input 回调错误区间，没有执行 cc.js 内的包装代码，只按需执行用户函数/钩子/报告器。ScriptComponent 用户 flags getter 的有效/失效覆写仍执行一次，失效监听自动移除；原生标志写入保护单独验证。无监听器及移除/排空后的区间保持零 API/实际 JS。

具名原始 API 计数仍完整保存。例如两个普通监听器的所测区间前后均为 **31 次**，其中包含原生事件视图与 VM API 工作；实际引擎 TS 包装已移除。这不是 CPU、分配或 GC 收益的证明，不能以原始 API 数单独代替脚本执行观测。

三配置、上一提交与旧包的功能/异常/两次 VM 对照，指针入口/缓存/来源/触点表回归、真实单窗口 WM_MOUSEMOVE、三配置绘制、空场景逐帧/间隙、无 VM、TypeScript、54 项 Jest、HTML5 以及普通 Release ON → OFF → ON 回退见[验收记录](acceptance/native-2d-20261127/native-input-callback.json)。旧包继续执行原 Input 包装和 flags 薄壳，新的异常出口仍能原样传值。

本批是后续派发迁移的共同调用基础。Input 注册/移除/显式 emit 薄壳、用户显式调用的部分事件工具方法、源 EventTarget、已选中的 SystemEvent 兼容转发和特殊复制适配仍有脚本代码。下一批继续接管这些入口与监听存储；其他设备、完整平台/多窗口/前后台、控件及跨平台门禁仍待完成。完整输入、W3、整帧与默认推广均未签收，Web 不变，不新增智能指针。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-input-callback.cjs <diagnostic-player.exe> <exported-data> <result.json> ON
node native/tests/2d-poc/verify-input-callback.cjs <result-directory> docs/acceptance/native-2d-20261127/native-input-callback.json
```

## 第十六批：内部事件身份与调用作用域

本批先接管 Input、Node、Director 和 Scheduler 共同使用的内部算法。既有 `_installNativeEventContext` 登记脚本报告器后，直接返回 C++ 实现的 `eventIdentity`、`invokeScriptEvent` 和 `callNativeEvent` 三个函数。没有新增 `cc` 导出、用户类型声明、脚本构造器或逐类薄壳。新配置的 `native-event-bridge.jsb.ts` 只选择这些函数并提供初始化对象，旧播放器继续使用原有实现；旧 JS 包忽略返回值，保持原路径。Web 不变，不新增智能指针。

对象/函数身份放在 VM 私有属性中，不增加全局强根，也不出现于用户属性和枚举结果。冻结、密封、不可扩展对象、普通 Proxy 和已撤销 Proxy 都保持稳定独立的身份，不触发 Proxy trap；原型上的身份不被子对象继承。基本类型使用由 C++ 维护的 VM Map，保留 SameValueZero、Symbol 和超大 BigInt 的原值语义。VM 清理释放该表和作用域池并重置计数。

`invokeScriptEvent` 直接调用所选函数并捕获原始异常，按当前作用域或实际报告器交付。`callNativeEvent` 使用 C++ 的嵌套作用域，在正常返回、直接抛出和延迟错误三种出口恢复外层；直接抛出优先于已记录的错误。实际报告器再抛错时保留该异常。私有函数不提供构造行为。脚本对象身份和作用域中临时错误对象都经过 GC 验证，重启 VM 后重复验证。

### 执行与计数

专项通过既有测试宿主观察三个原生函数；身份操作区间实际脚本为空，调用/错误区间只出现夹具提供的函数。关闭配置和上一播放器使用显式 JS 参考实现校准观测；实际兼容分支另由新包配上一播放器的 Input、组件和绘制回归验证。旧包配新播放器仍观察到原 TS 包装，未把返回能力误计为旧包已完成迁移。

真实 Input 重入和 Node 错误区间对照 `abab9ea48f`，不再执行上述三个 TS 辅助函数；Input 的 on/off、节点 dispatch 及其他过渡适配仍在执行。原始 API 进入数与实际脚本执行继续分别记录，不能把新增原生函数调用说成零开销：

| 所测 API 区间（Windows/V8 Release） | 上一播放器 | 本批 |
| --- | --- | --- |
| 显式 Scheduler.update：初始化/等待/到期/暂停/移除后 | 0/0/1/0/0 | 1/1/3/1/1 |
| 原生 Node 信号：无监听/普通订阅/移除后/once/完成后 | 0/5/0/4/0 | 0/10/0/12/0 |
| 两个组件用户启停钩子 | 2 | 4 |
| 六个用户系统方法 | 6 | 12 |
| 用户维护覆写调用所保存的原实现（每种覆写） | 1 | 3 |
| 两个布局 once 回调 | 2 | 6 |

各项回调的实际顺序、次数、接收者、状态与异常同前一播放器一致。回归夹具保留上述原始计数，并区分原生辅助调用与用户回调；维护覆写另外用精确 coverage 核验实际执行一次。纯原生无监听、失效目标、移除后和空帧仍执行原零进入门禁。没有 CPU、分配或 GC 性能收益结论。

### 验收与继续实施

三配置 Input 和 Camera/Canvas 绘制、上一播放器/旧包、输入队列/兼容转发/触点表/指针缓存/来源、程序投递的单窗口 WM_MOUSEMOVE、系统/Scheduler/节点事件/组件定时器、Widget、帧末维护、两次 VM、空场景逐帧及帧间、无 VM 核心、TypeScript、54 项 Jest、HTML5 和普通 Release ON → OFF → ON 见[验收记录](acceptance/native-2d-20261127/native-event-bridge.json)。

仅签收这三个内部算法，不签收完整事件服务。既有 `jsb` 内部控制器和初始化成员还未全部隐藏，下划线不是隔离边界；下一批继续把 Input 注册和显式派发移到 C++，随后统一源事件目标、节点用户调用包装与已有兼容转发，并删除不再需要的内部绑定。其余设备、控件、平台/多窗口/前后台及跨平台门禁继续实施。完整输入、W3、整帧和默认推广保持未通过，Director 默认开关不变。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-event-bridge.cjs <diagnostic-player.exe> <exported-data> <bridge.json> ON
node native/tests/2d-poc/verify-event-bridge.cjs <result-directory> docs/acceptance/native-2d-20261127/native-event-bridge.json
```

## 第十七批：Input 单例事件 API

显式 `CC_NATIVE_DIRECTOR` 配置现在由 C++ 安装 Input 单例的公开 `on/once/off` 和内部 `_emitEvent`，以及该单例监听目标的 `on/once/off/hasEventListener/emit/clear/removeAll/targetOff/_registerOffCallback`。公开返回值、默认五参数、接收者、去重、once、移除钩子、有效性、重入及生命周期清理继续使用同一个 C++ RuntimeEventTarget。身份分配直接复用内部 C++ 服务。没有新增用户类型、类构造器或用户声明，不改变组件对象模型，不新增智能指针，Web 源实现不变。

JSB 通过既有四参数安装入口登记默认方法、公开对象和原型身份；C++ 返回能力标志并完成安装及旧监听表迁移。新配置不执行原注册/移除/派发包装。旧播放器收到同样的初始化参数后走原兼容分支；旧 JS 包搭配新播放器继续使用既有命令协议。迁移夹具在安装前登记监听器，验证新 C++ 路径和旧播放器兼容路径均保留回调、接收者及五参数。

### API 与动态行为

- 公开 Input 方法保持原型位置和不可枚举属性，每次取得实际 `_eventTarget` 及对应方法；默认方法直接进入 C++，用户 getter/覆写仍在原位置调用。on/once 返回传入的 callback，off 和其余 void 入口不泄露所委托方法的返回值。
- once 取得当前 on，targetOff 取得当前 removeAll，注册取得当前 hasEventListener；重入中调用公开 API 也由 C++ 处理。默认原型方法被显式覆盖时保留实际调用，不将用户覆写优化成空操作。
- 没有遗留监听项时，普通表的查询、移除和清理直接完成。对 `_callbackTable` 的 getter、继承列表、非标准存储、借用接收者或不支持的键，继续执行所请求的原方法。原方法的 `.call` 被用户覆写时也保留其 getter、接收者和调用；用户显式委托原 TS 方法的区间不能计为零引擎脚本。
- 注册保持原 Native 路径对目标的检查位置，不新增 flags getter 读取。非函数 callback 的既有 name/apply 行为仍按原路径校准；完整 OFF 继续其原 call 约定。注册期间保留监听对象，移除后释放循环引用，VM 清理撤销函数句柄。

### 原始参数与兼容转发

显式 emit 的五个参数以绑定作用域持有的原始 VM 值同步交付。核心 Event 仅借用一个不透明参数指针，不依赖 VM 类型，也不接管其所有权。这样避免了旧标量命令对 Symbol 和超大 BigInt 的转换损失，保留对象身份、undefined、负零及额外参数截断。原始异常通过 C++ 作用域交付，直接抛出和派发后恢复继续沿用既有顺序。

InputForward 直接调用事先取得的实际 emit，touch getter 仍在进入 emit 之前读取，参数始终保持原始值。上一播放器对显式参数及 touch 中的 Symbol/超大 BigInt 都出现损失；新配置四项均保留原值。旧包搭配新播放器的 touch 值已修正，其显式 emit 继续旧标量协议，专项如实记录这两项仍未修正，不能将旧包视为已切到新入口。SystemEvent 的已选中 emitter/list 仍使用 TS，本批只接管该段调用及传值。

### 验收与下一步

普通注册、查询、移除、空派发、清理及目标移除区间实际脚本为空；显式用户回调、动态 has 和回调中的增删/重入不再执行 Input 引擎包装。原始 API 计数没有被归零或当作性能收益。泛型/覆写适配及节点用户包装仍有 TS，完整输入和整帧继续未签收。

三配置、初始化迁移、函数反射、原始参数/异常、getter 和借用、循环引用 GC、两次 VM，与 `bf95b14d4f` 播放器及旧 JS 包的对照，队列/兼容转发/触点/指针来源/缓存/真实单窗口 WM_MOUSEMOVE、Scheduler/系统/节点事件/组件定时器/Widget/维护、三配置绘制、空场景逐帧及间隙、重新编译的无 VM 核心、TypeScript、54 项 Jest、HTML5 和普通 Release ON → OFF → ON 见[验收记录](acceptance/native-2d-20261127/native-input-api.json)。一次性 JS 构建脚本改为在 build promise 与完成标记写入后退出，避免已完成的编译 worker 持续占用 CLI；Windows 与 HTML5 构建均验证正常退出。

本批范围为既有 Input 单例与其监听表入口。任意新建 Input 的构造器/原型和其他实例尚未整体迁移，通用 EventTarget、源事件目标、节点用户包装、显式覆写的旧派发适配仍待接管；内部初始化成员与控制器也未全部隐藏。下一批继续由 C++ 完成这些调用/监听语义，不在 JSB 增加内部类或运行时算法。其余设备、控件、完整平台/多窗口/前后台及跨平台门禁继续实施。Director 默认开关不变。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-input-api.cjs <diagnostic-player.exe> <exported-data> <input-api.json> ON
node native/tests/2d-poc/verify-input-api.cjs <result-directory> docs/acceptance/native-2d-20261127/native-input-api.json
```

## 第十八批：输入方法调用边界

原 Input dispatcher、输入帧和 PointerSource 的 C++ 适配仍调用 JSB 中的 Reflect.apply 包装。本批改为共用 C++ 绑定内部调用服务，删除这三处适配函数的持有和执行。初始化能力标志只在 Native 内部模块之间传递，不进入 cc 公开导出，不新增脚本类型、构造器或全局调用接口。新配置不创建这些 TS 包装；旧播放器继续原兼容分支，旧包搭配新播放器时，其原适配参数被接受但不再保有或调用。Web 源实现、序列化职责和对象模型不变，不新增智能指针。

调用服务在原调用位置取得实际全局 Reflect 及 apply，并以原接收者和参数调用。默认 Reflect.apply 是原生 V8 builtin，用户的对象 getter、apply getter/覆写和错误仍被观察；没有把它们冻结为初始化时的默认函数。参数、返回值和异常都保持原始 VM 值。C++ 在 Input 的清理与恢复位置交付错误，按原输入槽边界处理微任务。

### 返回值和覆写验收

上一播放器 `259ee6111d` 把 dispatcher 或覆写的 Reflect.apply 返回值经标量桥转换：Symbol、值为 `1n << 64n` 的 BigInt 会变为假值，错误地停止后续 dispatcher；全局目标 emit 的 Symbol 类型也会损失。五项独立校准均在旧播放器复现。新播放器直接以原始值判断真值并转发类型，新包、旧包和完整 OFF 参考的适用用例均保留原值。另以零、false、true、对象、undefined、NaN、负零和 0n 验证停止/继续决策，九种异常值逐项保持身份或数值。

专项在具名原生起源和显式脚本入口中验证：自定义 dispatcher、帧方法、清理方法、模拟触摸回调中替换的鼠标处理、源列表的自定义 purge，都只执行选中的用户函数。测试同时检查接收者、参数数量、原型恢复及 purge 时机；恢复默认后的源输入区间实际脚本为空。Reflect 对象与 apply 的 getter、两者抛错、apply 覆写、恢复方法、原始返回值和两次 VM 都有执行级记录。若用户明确委托一个未迁移的引擎方法，该方法仍计为引擎脚本，不能把这类区间签为零执行。

原始 V8 API 计数完整记录。原生 builtin 调用仍可能产生 API 进入，实际脚本为空也不能说 API 数为零；没有 CPU、分配或 GC 收益结论。

### 验收与剩余工作

三配置、旧播放器和旧 JS 包、公共桥接、Input API/回调/队列/兼容转发、触点/缓存/指针来源及单窗口 WM_MOUSEMOVE、系统/Scheduler/节点事件/组件定时器/Widget/维护、真实绘制、空场景逐帧及间隙、无 VM 核心回归、TypeScript、54 项 Jest、HTML5 和普通 Release ON → OFF → ON 见[验收记录](acceptance/native-2d-20261127/native-input-invoke.json)。

本批签收实际调用边界，源 EventTarget 的监听存储/遍历及 emitter 尚未统一，额外源监听器仍可进入旧 TS 转换和派发。通用 EventTarget、已选中 SystemEvent emitter、节点用户包装、Input 其余构造器/原型、其他设备、控件以及内部绑定隐藏继续迁移。下一批以 C++ 通用监听内核接入源事件目标，不在 JSB 新增 CallbackList 类或分发算法。完整输入、W3、整帧和默认推广保持未通过；Director 默认开关不变。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-input-invoke.cjs <diagnostic-player.exe> <exported-data> <input-invoke.json> ON
node native/tests/2d-poc/verify-input-invoke.cjs <result-directory> docs/acceptance/native-2d-20261127/native-input-invoke.json
```

## 第十九批：SystemEvent 与指针源监听目标的回调内核

### 公开面与实现位置

`NativeCallbackTarget.cpp` 是绑定私有实现，由既有安装入口在 C++ 中接入 SystemEvent 的原型和已登记的鼠标/触摸源目标。它没有脚本类、构造器、用户导出或声明，不新增 `.jsb.ts`，也不修改既有薄壳。公开方法仍为原有的 on、once、off、hasEventListener、emit 等；派发循环、检查、取消、列表整理和空闲条目复用在 C++ 完成。源目标已有监听项在安装时调整原型并更新原生快照中的默认方法身份，避免把新的默认实现误判为用户覆写。

这一批落实公开 API 门禁：只有玩家需要访问的类型才绑定；回调列表和池不新增脚本身份，C++ 不实现 serialize/deserialize。生命周期、场景、组件及 Web 对象模型保持此前约定。

**这还不是内部存储的最终实现。** 为保持现有私有字段、getter 和覆写行为，规范监听数据仍是 VM 中的 `_callbackTable`、列表与条目对象；这些对象的内部原型仍可经旧字段访问，不能把“没有新类导出”表述为“实现已经完全隐藏”。C++ 仅为已重置的空闲条目持有缓存根，活动条目由目标的数据表引用；新建目标及回调形成的循环在注销 Input 转发后可回收。安装前已有源条目在旧 TS 池中的所有权没有在本批移除，缓存也没有接入统一缩容，均属于后续存储迁移范围。

### 顺序、异常与复用

保持原 CallbackList 的实时数组及长度快照规则：登记去重、移除的快速交换、嵌套 emit、派发中追加/删除、once 在调用前移除、外层成功返回后整理取消项。先捕获 callback/target，再执行 once 的 off，最后检查当前条目；off 钩子可能重新分配该条目，不能提前缓存有效性判断。清空并立即登记新监听时也保留列表复用的可观察顺序。

原始五参数、Symbol、超大 BigInt、undefined、负零及异常值直接由 V8 句柄传递。异常不会新增 finally 清理，保留旧路径异常后的 invoking/canceled 标志。实际 info.check、目标方法、用户 getter 和 purge 覆写仍按既有位置调用；用户显式委托旧 TS 方法时，该方法的执行不能计为零脚本。SystemEvent 子类覆写不会被安装覆盖。

### 验收与剩余门禁

新增夹具的 14 个具名区间在两个 VM 中均不执行引擎 TS，普通用户回调仍执行；关闭配置及上一提交播放器校准到旧 emit 算法。覆盖重复登记、once 重入、失效目标、off 钩子复用、清空重建、九类原始异常、私有检查覆写、table getter 次数、数字/符号键、子类以及 GC。夹具曾保留一个已归还池的条目，导致该条目复用后的目标不能回收；释放夹具自身引用后，两次 VM 均验证了新活动目标/回调循环的回收。旧播放器相同夹具中的活动池槽仍保留回调，结果单独归档。

同一份 `input-invoke-data` Release JS 包复测三个原生配置，无 TS 生产代码变化；另用 `input-api-data` 旧包验证新播放器安装与两次 VM。Input 转发区间不再执行 TS 回调算法；其中 once 用户回调显式 `new EventMouse` 产生的旧 Event/EventMouse 构造执行仍完整记录，该区间不能宣称没有任何引擎 TS。指针源 emitter 已使用内核，但额外源监听器仍会触发旧 PAL 转换和内置回调。输入队列、分发、触点、缓存、真实单窗口 WM_MOUSEMOVE、Scheduler/系统、节点事件、组件定时器、Widget 和维护回归通过。空场景连续 60 帧及 gap 继续为零，三配置绘制一致，普通 Release ON → OFF → ON、未改变的无 VM 核心回归、类型检查、11 套/54 项 Jest 及 HTML5 构建通过。[完整验收与指纹](acceptance/native-2d-20261127/native-callback-target.json)

采样使用诊断播放器，原生函数和 VM builtin 的 API 进入单独保留；本批没有建立 CPU、分配或 GC 性能改善结论。下一步继续源转换与内置回调、通用 EventTarget、构造初始化和私有原生存储，逐步移除过渡初始化接口及 VM 内部对象依赖。完整源服务、内部绑定隐藏、完整输入、W3、整帧和默认推广均未签收，Director 默认仍关闭。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-callback-target.cjs <diagnostic-player.exe> <exported-data> <callback-target.json> ON
node native/tests/2d-poc/verify-callback-target.cjs <result-directory> docs/acceptance/native-2d-20261127/native-callback-target.json
```

## 第二十批：普通指针源转换与默认源回调

### C++ 转换和源交付边界

PointerInput 新增内部源交付回调：普通鼠标包先更新坐标、按下与前次位置，再交付一个源事件；普通触摸包先完成触点创建/更新/退役，再交付整个 changed/all touches 批次。空触摸批次不产生源事件。源监听是否继续进入 Input，在原监听位置决定；删除默认回调后，额外源监听器仍收到事件，但不会自动执行模拟或 Input 派发。未配置源交付时，无 VM 核心沿用原来的直接交付路径。

绑定为源列表使用上一批的 C++ 回调内核，并以嵌套作用域匹配原始默认回调及当前源事件参数。原函数仍保留在规范监听条目中，去重、查询、移除和回调身份不变，不新增脚本角色对象或控制接口。用户监听器继续由原内核选择；匹配的内部回调由 C++ 直接执行模拟和 Input 交付。原有单默认回调的冷路径继续保留，避免因为新增源交付而为无用户工作的普通包无条件创建事件视图。

默认源回调在实时列表中的位置参与语义：前置监听器可以改写事件坐标、数组或方法；once 在回调前移除，派发期间追加的监听器遵循长度快照，取消及外层整理沿用原列表规则。Scope 退出时恢复外层回调匹配函数，嵌套 Input/SystemEvent 和嵌套源包不会互相覆盖匹配上下文。没有新增智能指针，事件及触点继续使用原始指针和配对引用计数。

### 触摸批次和动态方法

C++ 直接读取默认 getTouches 对应的字段，用户覆写时在原位置调用实际方法并保留原始返回值。保存返回对象和原始 length 值，比较时逐次执行数字转换；遍历读取捕获数组的实时条目。首个 Input 回调替换 event._touches 不会改变已捕获的数组，修改该数组条目则会影响后续交付。每次赋值 touch，再按原链式赋值顺序重置 immediate/stopped，最后读取当前 Input._emitEvent。

_dispatchEventTouch、_dispatchEventMouse、_simulateEventTouch 和 _emitEvent 仍在正确的位置解析；用户覆写或 getter 按实际值交付。默认鼠标模拟复用 C++ Touch 管理和批次所有权。异常保持原始 undefined、Symbol、超大 BigInt 或对象，源列表异常后的 invoking/canceled 状态不增加 finally 清理，失败包继续保留在原缓存中，显式清理后可以恢复。嵌套 Input 监听器抛出 Symbol 的用例也保持原异常：恢复清空后续设备列表，失败的 PAL 源缓存继续保留，与上一播放器及关闭配置一致。

### 验收及未完成项

同一 Release JS 包对照上一提交播放器、完整关闭和仅组件开启配置，另用旧 `input-api-data` 包验证新播放器。鼠标配置和通过三个既有构造特性锚点启用的触摸配置均覆盖前置监听修改、Input getter、移除默认回调、once、派发中增删、批次数组替换、返回普通对象及 length.valueOf 的 getTouches 覆写、原始异常、恢复及两个 VM。新增正常区间不执行引擎 TS；上一播放器在同一源区间校准到旧转换及默认回调。该触摸配置不代表 Windows 物理触摸硬件或完整 OS 前端验收。

重新编译的无 VM 核心验证完整源批次、转换先于默认状态、模拟只执行一次、退役对象在批次内存活、空触摸无交付及失败缓存保留。输入/指针/缓存/实际 Windows WM_MOUSEMOVE、Scheduler/系统、节点、组件定时器、Widget、维护、三配置绘制、普通 Release ON → OFF → ON、空场景逐帧及 gap、类型检查、11 套/54 项 Jest 和 HTML5 回归记录于[本批验收](acceptance/native-2d-20261127/native-source-role.json)。现有源夹具中，用户明确调用的公共事件数学方法和源 on 包装仍执行 TS；记录保留这些执行，单独断言源转换及默认交付函数消失，不把该旧夹具整个区间称为零引擎脚本。

本批不改 TS/JSB、PAL/Web 或用户声明，不新增绑定入口和用户类型。监听表/内部原型及原默认函数仍为兼容 VM 数据，初始化仍来自既有源薄壳。目标有非默认 truthy 接收者、状态访问器被前置监听替换、位置方法被覆写、特殊数据、容量诊断及显式 PAL 覆写等路径仍可走实际旧方法；这些是尚需继续迁移的路径。下一步继续源构造/登记及特殊转换，统一私有原生存储和按需公共事件方法，再推进其余设备与控件。完整源服务、内部绑定隐藏、完整输入、W3、整帧和默认推广均保持未通过，不依据本批诊断计数声称 CPU、分配或 GC 性能改善。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-source-role.cjs <diagnostic-player.exe> <exported-data> <source-role.json> ON
node native/tests/2d-poc/run-source-role.cjs <diagnostic-player.exe> <exported-data> <source-role-touch.json> ON --touch-profile
node native/tests/2d-poc/verify-source-role.cjs <result-directory> docs/acceptance/native-2d-20261127/native-source-role.json
```

## 第二十一批：公开指针事件方法与 Input 默认交付

### 既有公共方法的 C++ 实现

`NativePointerMethods.cpp` 只向既有公开原型安装方法，不注册脚本类或初始化入口。Event 的 unuse/reuse、状态与目标查询，EventMouse 的字段读写及各类坐标/向量查询，EventTouch 的触点列表、坐标委托和 setLocation，以及 Native Touch 的坐标/向量、lastModified 和 clone 均由 C++ 执行。原有构造器、实例身份和声明保留，Component/Node/Asset 的对象模型及序列化职责不变，没有新增智能指针。

返回的向量仍符合公开 Vec2 的原型和字段合同；C++ 直接建立对象，不调用 TS Vec2/ValueType 构造函数。传入 out 时保持对象身份，无当前触点的 EventTouch 仍按旧实现返回新零向量。默认 Vec2.set/subtract/divide 及 View 的坐标转换由 C++ 执行，实际方法被改写时调用用户方法。这里使用现有 VM 数据视图以保持可修改字段和输出对象，不把它描述为新的独立 C++ 事件类或完整 View 服务。

Touch.clone 在 C++ 中创建原生 Touch 和包装对象，按原顺序读取 ID、起始/当前/前次位置并调用实际修改方法。返回公共 Touch 身份，保持点引用独立、数值归一和修改时间。旧 NativeTouch 薄壳中的构造与兼容 clone 源码尚在；新播放器安装时替换 clone 方法，公开构造器迁移及薄壳清理仍为后续门禁。

### 语义与内部调用位置

字段返回值直接使用原始 VM 句柄，保留 Symbol、超大 BigInt、undefined、负零和对象身份。方法读取、实参 getter、写入及回调的先后顺序保留，例如 static Vec2.set 的 callee 先于坐标 getter，subtract 的 callee 先于前次点 getter，EventTouch.setLocation 保留三次 touch 读取及各自接收者。共享临时向量保持跨方法调用的身份，用户方法的返回值与 getter 异常不会经过标量 se::Value 转换。

减法和除法在 C++ 完成 ToNumeric，包含 Symbol.toPrimitive、valueOf/toString 顺序、数值与 BigInt 的类型边界。BigInt 使用本地字运算实现带符号减法及向零截断的除法，不编译 JS 运算 thunk；与相同输入的 JS 运算符对照，覆盖跨字、进借位、符号、相等、较大除数、混合类型及零除。Number 保持 NaN、无穷和有符号零语义。

Input 单例的 _dispatchEventMouse/_dispatchEventTouch 也安装为 C++ 方法。逐触点处理保存原始返回对象和 length 值，读取实时条目，依次写入 touch、immediate、stopped，再调用实际 _emitEvent；借用普通接收者继续委托其实际方法且返回 void。Proxy 直接执行原有 set 操作，不为优化写入额外执行 descriptor trap。内部 NativeEventScope 将捕获的原始错误恢复为调用者可 catch 的异常。

公开 getLocation 被替换时，C++ 同步已经登记的指针默认方法身份；登记较晚的适配直接取得新方法。仅在原型及原默认函数匹配时更新元数据，不把任意用户覆写视为默认路径。该同步修复了初次回归中命中落空因旧身份退回 TS 的问题；保留原有零进入门禁。

### 验收和后续范围

新增夹具对照上一提交播放器、完整关闭、仅组件开启及旧 JS 包。两个 VM 的公开方法区间覆盖坐标、UI/View 转换、输出身份、空触点、克隆、原始字段/异常、getter 与 callee 顺序、96 次 BigInt 运算、8 组 Number 特殊值、动态委托，以及 Input 的借用/Proxy/回抛行为；新配置实际执行只有用户驱动函数或用户 getter，旧播放器校准到原 TS 方法。[验收及代码/播放器/夹具指纹](acceptance/native-2d-20261127/native-pointer-methods.json)

同包复跑输入/来源/缓存、真实 Windows WM_MOUSEMOVE、Touch 状态和节点触摸、Scheduler/系统、节点事件、组件定时器、Widget、维护、空场景 frame/gap、三配置绘制及普通 Release ON → OFF → ON。无 VM 核心未改动，重新运行其既有测试；新增方法语义由真实 V8 播放器验证。类型检查、11 套/54 项 Jest 与 HTML5 构建继续覆盖 Web 回归。

本批没有修改 TS/JSB、PAL/Web 或用户声明，也没有新增脚本类型、构造器或初始化入口。构造器、旧原型祖先、兼容/废弃包装、源 on、部分节点用户包装、完整 View、其他 Input 实例及私有存储仍须继续迁移；用户显式委托保存的旧方法时仍记录该 TS 执行。下一步完成公开构造与初始化、移除旧方法依赖及不必要的内部导出，再继续特殊转换、其他设备和控件。完整输入、W3、整帧和默认推广均未签收，不以本批诊断计数声称 CPU、分配或 GC 改善。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-pointer-methods.cjs <diagnostic-player.exe> <exported-data> <pointer-methods.json> ON
node native/tests/2d-poc/verify-pointer-methods.cjs <result-directory> docs/acceptance/native-2d-20261127/native-pointer-methods.json
```

## 第二十二批：公开指针事件构造与内部构造器隐藏

### 公开面与实现位置

原有 Event、EventMouse、EventTouch、Touch 是玩家可用类型，继续保留同名导出、声明、公开方法、静态常量及引用身份。新播放器在显式 CC_NATIVE_DIRECTOR 配置中提供 jsb.Event、jsb.EventMouse、jsb.EventTouch、jsb.Touch；前三者由绑定私有的 NativePointerConstructors.cpp 实现，Touch 直接使用已有 C++ Touch 对象。没有新增用户类型。事件字段仍是可修改的 VM 数据视图，由 C++ 按原顺序初始化；本批不宣称建立了脱离 VM 的持久 Event 对象模型。

新增 event.jsb.ts、event-mouse.jsb.ts、event-touch.jsb.ts 只选择公开构造器、补充 cclegacy/Event 别名和类型导出。touch.jsb.ts 在新配置中直接选择 jsb.Touch 并登记 Touch/Vec2 原型，不再定义新的脚本派生类来完成构造；旧 NativeTouch 分支的正文保持不变，仅用于旧播放器。字段初始化、向量创建、方法选择、数值处理和异常传播都由 C++ 执行；不在薄壳新增算法，也不增加绑定初始化入口。

_TouchPoint 的构造器安装到 C++ 持有的私有命名空间，不再挂在 Director 上。点对象仍保留 C++ 配对引用计数及现有 x/y 访问语义，公开观察时沿用 Vec2 原型，constructor 解析为 Vec2。新包完成 Touch 元数据登记后删除 Director._Touch 别名；旧包继续通过该别名使用原有适配。没有为了内部点、构造处理器、监听条目或缓存池导出新类。VM 清理释放构造器、内建调用句柄、点命名空间和原型元数据，第二个 VM 重新安装；未新增智能指针。

### 构造语义与冷路径

C++ 使用原始 V8 参数和实际属性赋值，保持字段顺序、枚举结果、truthy/nullish/default 参数差异、Symbol、超大 BigInt、负零、数组身份、用户派生类的 setter/getter 以及原始抛出值。Touch 构造按原位置读取并调用实际 setTouchInfo，保留用户覆写、接收者和三个实参；构造器均要求 new。

EventMouse/EventTouch 的私有原生 construct trap 保留派生构造语义：实际 super 决定何时分配接收者和读取 newTarget.prototype，父构造器返回指定对象时继续在该对象初始化。使用 VM 初始化时捕获的内建 Reflect.construct，不编译 JS thunk，不向用户暴露 trap 或 handler 类型。夹具对照普通派生类、普通 Reflect.construct、动态父构造器、带 prototype getter 的 newTarget，以及返回指定对象的 Proxy 父构造器，分别检查一次或零次原型读取。

回归曾发现公开构造器使用私有 Proxy 后，旧元数据检查把它当成任意用户 Proxy，迫使普通源包退回 TS。修复由 C++ 根据自己保存的精确构造器身份取得私有目标，继续检查实际描述符和父原型；不对任意用户 Proxy 跳过 trap 或放宽原有回退条件。冷源包、命中落空、真实 Windows WM_MOUSEMOVE 等零进入断言保持不变。

### 回退、验收与后续

当前 JS ccbuild 的 module-overrides 在 load 阶段再次重定向被覆盖文件。薄壳直接导入同目录原模块会形成自引用，旧播放器启动时出现初始化错误。因此 Native 薄壳使用 event.legacy.ts、event-mouse.legacy.ts、event-touch.legacy.ts 三个独立兼容副本；验收逐字节校验其与对应 Web 原文件相同。它们只服务于 Native 关闭配置和旧播放器回退，不承接新的 Native 算法。Web 源文件、PAL 和公开声明不改。新播放器配旧包仍保留原构造适配，不把该组合标为新 C++ 公开构造路径。

同一新 Release JS 包对照上一提交播放器、完整关闭、仅组件开启及新配置，另用旧 input-invoke-data 包对照新播放器。新配置和旧包各经过两个 VM；新增构造区间在新配置中只执行用户驱动/getter/父构造器，不执行引擎 TS，旧播放器校准到旧构造。公开方法、输入/来源/缓存、节点触摸、真实 Windows 鼠标、Scheduler/系统、节点事件、组件定时器、Widget、帧末维护、三配置绘制、普通 Release ON → OFF → ON，以及空场景连续 60 帧和后续 10 帧的 frame/gap 继续回归。未改动的无 VM 核心重新运行既有测试；新增构造语义在真实 V8 播放器内验证。类型检查、11 套/54 项 Jest 与 HTML5 构建通过。[验收与实现/夹具/播放器指纹](acceptance/native-2d-20261127/native-pointer-constructors.json)

本批只签收四个公开构造器及上述指定内部构造器隐藏。其他内部绑定入口、规范监听存储、源构造与登记、特殊转换、完整 View、其他 Input 实例、其他设备及控件仍待迁移。废弃兼容包装、显式调用保存的旧方法及剩余源/节点包装仍可能执行引擎 TS。完整内部隐藏、完整输入、W3、整帧与默认推广均未签收，Director 默认仍关闭；不以诊断计数声称 CPU、分配或 GC 改善。下一步继续私有监听存储与源初始化，逐项移除其旧 VM 状态依赖及内部导出。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-pointer-constructors.cjs <new-diagnostic-player.exe> <new-exported-data> <constructors-on.json> ON
node native/tests/2d-poc/run-pointer-constructors.cjs <previous-diagnostic-player.exe> <new-exported-data> <constructors-before.json> BEFORE
node native/tests/2d-poc/run-pointer-constructors.cjs <disabled-player.exe> <new-exported-data> <constructors-off.json> OFF
node native/tests/2d-poc/run-pointer-constructors.cjs <new-diagnostic-player.exe> <old-exported-data> <constructors-old.json> OLD
node native/tests/2d-poc/verify-pointer-constructors.cjs <result-directory> docs/acceptance/native-2d-20261127/native-pointer-constructors.json
```

## 第二十三批：指针缓存通用方法与严格接收者

### 移除运行期旧方法依赖

原生缓存的紧凑包和普通投影视图已有 C++ 路径，但借用接收者、特殊字段、访问器、Object.assign 覆写、数组自定义方法及不透明长度仍通过 callOriginal 调用保存的 TS push/clear/forEach。移除脚本初始化探测和隐藏内部元素原型前，必须先接管这些元素分配与缓存操作，避免默认包装遇到特殊值后重新执行引擎 TS。

本批由 jsb_pointer_cache.cpp 完成通用操作，不再保存 push/clear/forEach 的脚本句柄。增长时直接按原字段顺序构造元素及载荷，保持既有元素原型和默认字段，不调用旧 MouseEventElement/TouchEventElement 构造器。缓存数组、池化元素、载荷、触点及任意扩展属性仍保留实际 VM 身份；这不是新的无 VM 缓存数据模型。默认 Object.assign 调用原生内建，用户覆写时调用实际方法，保持 receiver、实参和原始异常。

### 顺序、数值和严格接收者

通用 push 保存原始 events/index，先比较 index 与实际 events.length，再读取 push 并分配新元素；随后重新按实际 key 读取目标槽位。鼠标保留 type 写入、mouseEvent 读取和 falsy 重置的链式赋值顺序。触摸保留 changedTouches 的读取、长度赋值、windowId 写入、再次取得源长度及逐项读取/复制的顺序。最后重新读取接收者长度并执行 ToNumeric 递增。forEach 捕获原始长度值，每轮重新执行比较，实时读取接收者的数组及当前条目；只有实际访问到条目时才调用所选 visitor。

比较和递增复用绑定私有 C++ 数值操作。比较包含两侧 ToPrimitive 的顺序、UTF-16 字符串次序、StringToBigInt 的有效/无效输入、任意字长 BigInt，以及与 Number 分数、NaN、无穷、有符号零、极小/极大值的精确边界。递增保留 Number/BigInt 结果类型、原始 getter 错误和 number/string hint 次序，不编译 JS 运算 thunk。

私有原生 apply trap 取得调用者传入的原始 receiver，避免 V8 普通原生函数入口先把 null/undefined 替换成全局对象或把原始值装箱。属性写入保持严格模式；原始值上的用户 setter 仍收到原始 receiver。缓存方法不可被 new 调用，与原来的类方法一致。trap/handler 和数值辅助器不导出为脚本类型，不增加 JSB 算法、绑定入口或智能指针。VM 清理释放捕获的原生 Reflect.set 句柄，第二个 VM 重新登记。

### 验收、修正与后续

新增夹具在同一 Release JS 包下对照上一提交播放器、完整关闭、仅组件开启及新配置，另以旧 input-invoke-data 包运行新播放器。51 个具名区间覆盖借用、默认元素、触摸 Proxy、Object.assign 覆写、赋值顺序、22 组比较、10 组递增、7 个原始异常、key/number 转换 hint、BigInt 长度及严格接收者；新配置与旧包各验证两个 VM，具名区间不执行引擎 TS。

旧 Native 包装有三类已确认偏差：原生入口提前装箱 receiver，clear 可被构造调用，以及已暴露的 BigInt 长度在原生 forEach 中被错误地送入 NumberValue。本批分别记录旧播放器失败值，并与完整关闭/仅组件开启的 TS 行为对照；这些修正单列，不把旧 Native 结果描述为全量一致。其他缓存结果与顺序保持一致。[验收、修正列表及实现/播放器指纹](acceptance/native-2d-20261127/native-cache-methods.json)

公开事件构造/方法、输入/来源/缓存、真实 Windows 鼠标、节点触摸、Scheduler/系统、节点事件、组件定时器、Widget、维护、三配置绘制、普通 Release ON → OFF → ON、空场景连续 60 帧和后续 10 帧的 frame/gap 继续回归；未改变的无 VM 核心重新运行既有测试。TS/JSB/PAL/Web、公开声明和构建覆盖配置均未改，本批复用第二十二批签收的类型检查、54 项 Jest 与 HTML5 构建指纹，并在验收中明确标记未重跑，不将其包装为本批新运行结果。

源/缓存初始化仍使用既有 JSB 快照和首次元素原型探测，兼容视图仍能到达旧元素原型；本批不签收完整源初始化或完整内部隐藏。下一步将初始化登记和私有元素原型建立迁入 C++，再统一私有监听存储和其余设备/控件。完整输入、W3、整帧与默认推广均未签收，Director 默认仍关闭；诊断结果不代表 CPU、分配或 GC 性能改善。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-cache-methods.cjs <new-diagnostic-player.exe> <exported-data> <cache-methods-on.json> ON
node native/tests/2d-poc/run-cache-methods.cjs <previous-diagnostic-player.exe> <exported-data> <cache-methods-before.json> BEFORE
node native/tests/2d-poc/run-cache-methods.cjs <disabled-player.exe> <exported-data> <cache-methods-off.json> OFF
node native/tests/2d-poc/run-cache-methods.cjs <new-diagnostic-player.exe> <old-exported-data> <cache-methods-old.json> OLD
node native/tests/2d-poc/verify-cache-methods.cjs <result-directory> docs/acceptance/native-2d-20261127/native-cache-methods.json
```

## 第二十四批：指针源初始化登记与私有缓存原型

### C++ 负责初始化算法

jsb_pointer_source.cpp 在新的三参数元数据交接中建立普通鼠标/触摸源的监听快照、默认方法身份、属性描述符、原型链、窗口方法、坐标状态及缓存登记。回调内核继续使用同一规范列表，默认回调身份、顺序、once、用户改写与异常行为不变。初始化直接调用绑定私有的缓存配置函数，再由 C++ 安装平台回调及鼠标入口，不通过脚本 Object.assign 回写。

pointer-source.jsb.ts 只传递 Input、已有公开事件类型、屏幕/系统对象及触摸特性元数据，选择新旧协议。公开 sys.hasFeature 查询用于元数据交接，仍属于尚未迁移的特性服务；本批不宣称整段启动均无引擎脚本。描述符遍历、监听表快照、状态初始化、平台策略、临时缓存与回调登记算法均由 C++ 完成。旧实现原样保存在 Native 专用 pointer-source.legacy.ts，只供旧播放器；没有往薄壳增加同类算法，不改 Web/PAL 和用户声明。

新协议不调用 cache.push 构造临时元素来探测原型。C++ 为兼容视图建立私有普通原型，默认缓存和元素的 constructor 解析为 Object，不新增 MouseEventCache、TouchEventCache 或元素类的脚本导出。交接前已排队的引擎默认元素保持数组、元素和载荷身份，仅迁移旧引擎元素原型；显式用户原型、Proxy 构造器原型和 null 原型保留。缓存的 C++ 算法与状态访问器已在上一批实现，新原型不需要继承旧 TS 缓存类来运行。

成功交接后，C++ 删除 Director._installPointerSources 和 Director._installPointerCaches。它们原为初始化协议，后续帧不需要访问；旧包仍使用两参数协议并保留这两个入口以支持回退。其余内部入口继续列入隐藏清单，不将这两项删除外推为全部绑定隐藏。VM 清理释放源模型、缓存句柄和私有原型；新 VM 重新安装并再次完成交接。没有新增智能指针或 C++ 序列化逻辑。

### 格式规范与验收

按用户要求，相关 12 个 C++ 文件使用 native/.clang-format 和 Native 工作流一致的 clang-format 12.0.1 格式化，通过 --style=file --dry-run --Werror。9 个既有实现文件与原基线的差异逐一核对为格式器的精确输出，独立提交为 `5bedd46808`；剩余 3 个文件的原基线格式化结果也精确核对并独立提交为 `a7298d6fc0`，保留工作区中的新功能实现不变。初始化功能另行提交，避免混入全文件格式噪声。格式器版本、配置/工作流、工具及检查日志指纹写入验收记录，后续遵守同一规范。

新增夹具在引擎模块导入前拦截实际交接，预置真实旧格式鼠标/触摸元素和自定义原型，再观测 C++ 初始化区间。新配置没有执行引擎 TS，缓存 push 探测为零；旧播放器和旧包分别校准出两个旧探测调用。验证已排队元素/载荷身份、自定义原型保留、默认私有构造器不可达、两个入口删除、随后实际输入交付，以及两个 VM 中相同的结果。完整关闭和仅组件开启保留 TS 输入行为。[验收与实现/播放器指纹](acceptance/native-2d-20261127/native-source-setup.json)

原缓存/源夹具先前以初始化入口是否存在判断原生能力，删除入口后改为检查实际安装的原生缓存方法和原生状态访问器；零进入和回调顺序断言保持不变。触摸测试除旧包三个构造锚点外，为新交接设置同一触摸特性元数据，不将该测试配置称为 Windows 物理触摸硬件验收。

公开事件构造/方法、缓存特殊值、输入/来源/节点触摸、真实 Windows 鼠标、Scheduler/系统、节点事件、组件定时器、Widget、维护、三配置绘制、普通 Release ON → OFF → ON，以及空场景连续 60 帧和后续 10 帧的 frame/gap 继续回归。未改动的无 VM 核心重新运行既有测试；类型检查、11 套/54 项 Jest 与 HTML5 构建本批重新运行。

本批签收初始化登记，不签收完整 PAL 源对象构造：MouseInputSource、TouchInputSource 和初始缓存仍在交接前由现有脚本建立。公开特性查询、规范监听表/内部存储、其余源方法、特殊转换、其他设备和控件继续迁移。完整源服务、完整内部隐藏、完整输入、W3、整帧与默认推广保持未通过，Director 默认仍关闭；不依据初始化和诊断结果声称 CPU、分配或 GC 改善。下一步继续私有原生监听存储及 PAL 源对象构造，移除它们对脚本内部类和状态的依赖。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-source-setup.cjs <new-diagnostic-player.exe> <new-exported-data> <setup-on.json> ON
node native/tests/2d-poc/run-source-setup.cjs <previous-diagnostic-player.exe> <new-exported-data> <setup-before.json> BEFORE
node native/tests/2d-poc/run-source-setup.cjs <disabled-player.exe> <new-exported-data> <setup-off.json> OFF
node native/tests/2d-poc/run-source-setup.cjs <new-diagnostic-player.exe> <old-exported-data> <setup-old.json> OLD
node native/tests/2d-poc/verify-source-setup.cjs <result-directory> docs/acceptance/native-2d-20261127/native-source-setup.json
```

## 第二十五批：SystemEvent 私有回调存储与兼容视图

### C++ 状态与 VM 可达关系

第十九批已将回调算法迁入 C++，但监听表、条目、数组槽位及派发标志仍由公开可变的 VM 字段推进。本批新增绑定私有的 NativeCallbackStorage，在既有 SystemEvent 构造转发中建立 C++ 规范存储；未访问的表、列表、条目和数组按 C++ 槽位读取、写入、枚举、取消和池化。没有新增生产绑定入口、用户公开类型、内部类薄壳或智能指针。TS/JSB/PAL/Web、公开声明及覆盖配置均未修改。

VM 私有 Map 保存监听对象之间的可达边，C++ 对象句柄仅为弱引用；数值和布尔状态保留在 C++。这保证存活目标持有回调，同时允许目标/回调循环回收，不以全局强句柄替代对象所有权。Symbol 键及值通过 VM 私有盒子保持，C++ 弱持有盒子；私有根使用 Map，避免普通对象的属性转换缓存将 Symbol 间接留在全局空闲池对象的形状链中。新增 Symbol 键、Symbol 接收者及投影后监听表的 WeakMap 循环测试。V8 弱回调第一阶段只清空主句柄，第二阶段删除 C++ 存储；VM 清理统一释放注册表，第二个 VM 重新建立私有键。

### 按需兼容及行为边界

内部 `_callbackTable` 改为原生访问器。直接读取、未知 getter/用户方法访问或已暴露的池对象会将原来的占位对象就地填充为兼容表、条目和真实数组，随后继续使用 VM 规范字段；不换对象身份，不将已暴露对象重新藏回 C++。用户方法接收者和实参都先完成投影，Array.prototype.push 覆写可看到真实 CallbackInfo 字段。已捕获的列表/数组在 clear、池复用、重入派发及回调中修改时保持原行为。

ToPropertyKey 保留 string hint、Symbol、原始异常和转换次数；转换期间发生投影后，实际操作使用已经转换的键，不再次调用用户转换。兼容数字键枚举顺序、实时回调替换、已捕获数组长度、原型索引访问器、整个表替换和恢复。默认 push 检测继承的索引描述符或 Proxy，遇到用户 setter、只读索引等情况后投影并执行实际 Set；启动前已经覆写的 push 也不能误识别为原生内建。访问器描述符临时替换时断开私有保活边，恢复原描述符后重新关联；冷路径检查不预先调用用户 getter。输入转发夹具保存实际监听表，继续断言 getter 恰好读取两次，不依赖旧数据描述符的 value 字段。

### 验收与下一批

同一 Release JS 包对照上一提交播放器、完整关闭、仅组件开启和新配置，另用旧 pointer-constructors-data 包验证新播放器。新配置及旧包各运行两个 VM。16 个具名区间覆盖登记/去重、原始五参数、Symbol/BigInt、移除、键转换期间投影、派发中投影及重入、未暴露列表复用、监听表替换、用户 push 覆写、继承的数组索引 setter 及跨 GC 回调保活；新配置和原生旧包的这些区间均不执行引擎 TS。另在引擎模块导入前覆写 Array.prototype.push，在两个 VM 中验证该用户方法实际收到完整条目。旧播放器的算法已在 C++，其校准是原 VM 存储、无新访问器及无新诊断入口，不声称新增消除了旧播放器的 TS 调用。

公开回调/事件构造与方法、缓存特殊值、输入/来源/节点触摸、真实 Windows 鼠标、Scheduler/系统、节点事件、组件定时器、Widget、帧末维护、三配置绘制、普通 Release ON → OFF → ON，以及空场景连续 60 帧和后续 10 帧的 frame/gap 继续回归。未改变的无 VM 二进制重新运行；新增弱引用和投影语义在真实 V8 播放器内验证。TS/JSB/PAL/Web 未变，本批复用第二十四批签收的类型检查、11 套/54 项 Jest 和 HTML5 构建指纹，验收明确标为未重跑。[验收与实现/夹具/播放器指纹](acceptance/native-2d-20261127/native-callback-storage.json)

全部 8 个修改的 C++ 文件通过 native/.clang-format 与 Native CI 相同的 clang-format 12.0.1 严格检查。既有输入转发和测量头文件的纯格式变化先独立提交为 `8aff271bf2`，保留 Windows 头文件的必要先后关系；功能改动单独提交。

本批仅签收 SystemEvent 私有存储；指针源 EventTarget、通用 EventTarget 及其他设备的规范监听存储仍待迁移，已经暴露的兼容对象继续保有 VM 身份。PAL 源对象构造、特性服务、其他输入与控件、完整内部隐藏、完整输入、W3、整帧及默认推广门禁保持未通过，Director 默认仍关闭。不依据诊断结果声称 CPU、分配或 GC 性能改善。下一步接管指针源监听存储，再移除 PAL 源对象构造和通用 EventTarget 对内部脚本状态的依赖。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-callback-storage.cjs <new-diagnostic-player.exe> <exported-data> <storage-on.json> ON
node native/tests/2d-poc/run-callback-storage.cjs <new-diagnostic-player.exe> <exported-data> <storage-preinit.json> ON --preinit-push
node native/tests/2d-poc/run-callback-storage.cjs <previous-diagnostic-player.exe> <exported-data> <storage-before.json> BEFORE
node native/tests/2d-poc/run-callback-storage.cjs <disabled-player.exe> <exported-data> <storage-off.json> OFF
node native/tests/2d-poc/run-callback-storage.cjs <new-diagnostic-player.exe> <old-exported-data> <storage-old.json> OLD
node native/tests/2d-poc/verify-callback-storage.cjs <result-directory> docs/acceptance/native-2d-20261127/native-callback-storage.json
```

## 第二十六批：公开 EventTarget 与指针源私有监听存储

### 先迁移构造，保持原引用

指针源在安装原生适配前，已通过 TS EventTarget 登记默认监听器。直接在安装点换表或清空已有列表会破坏调用者此前可能保存的引用。本批将构造移到这些登记之前：C++ 为既有公开类型绑定 jsb.EventTarget，新 Native 包的 event-target.jsb.ts 只选择原生构造器、保留原类型声明并更新 legacyCC 别名。没有新增玩家类型，也没有导出 NativeCallbackTarget、CallbackInfo、CallbackList、私有构造 trap 或内部源类型。

原 event-target.ts 和 Web 实现逐字节保持；Native 专用 event-target.legacy.ts 是原文件的精确副本，供旧播放器和关闭配置使用。cc.config.json 只增加一条 Native EventTarget 覆盖，HTML5 不走该模块。薄层不增加登记、遍历、状态维护或序列化算法。

新对象在 C++ 构造期间建立私有表和访问器，随后默认 on/once/off/emit 等方法直接使用第二十五批的 C++ 槽位和 VM 私有可达关系。公开 EventTarget 仍允许用户继承；内部 Empty 父构造器和方法 apply/construct trap 在 C++ 私有范围内建立，不增加脚本命名空间入口。未改变组件继承限制、C++ 调度或回调顺序，没有增加智能指针。

### 构造与方法语义

C++ 保持原类名、构造长度、原型方法顺序和属性描述符。派生类实际调用当前 super，Reflect.construct 的 newTarget.prototype 在父构造位置读取；父构造可返回替代对象或抛出原始 Symbol 等值。保留打包后构造器 super(...args) 对 rest 数组迭代器的观察，用户覆写迭代器时由 C++ 逐步取得 next/done/value，并按原顺序调用用户函数。字段定义跳过继承的 setter，冻结对象失败仍抛 TypeError；父构造返回可观察 Proxy 时保留实际 VM 字段，仅发生原来的单次 defineProperty trap。

原生方法使用私有 apply trap 保留调用方传入的原始 this。null/undefined、Number、String、Boolean、Symbol 和 BigInt 不再被普通 V8 原生入口预先装箱；原始值的继承 getter/setter 经原生 Reflect.get/set 得到实际原始 receiver。借用 clear/removeAll 时，对 null/undefined 监听表的 for-in 保持为空。后两项同时修正既有原生回调内核在严格接收者和空表枚举上的偏差，验收与关闭配置的 TS 结果对照，不把先前 Native 偏差视为兼容标准。

### 指针源直接读取 C++ 存储

jsb_pointer_source.cpp 的初始化快照、方法身份检查、列表长度、条目读取、派发标志和取消清理直接使用绑定私有存储接口，避免内部读取 `_callbackTable` 时触发公开兼容投影。普通鼠标的 6 个默认监听数组、触摸特性配置下的 4 个数组，在初始化与真实调用前均由诊断检查确认仍为 C++ 规范数组。

显式读取表、用户 getter/方法或已经暴露的池对象仍就地投影到原占位对象。新增安装前暴露鼠标监听表的测试：安装完成后 target、table、list、callbackInfos、CallbackInfo 和 callback 引用全部相同；该鼠标表继续使用兼容 VM 字段，未暴露的触摸表保持私有。不会为得到私有存储而换掉已有引用。默认源回调在原实时监听位置由 C++ 交付，额外监听、once、移除、重入、异常及正在派发的标志沿用既有顺序。

Input 单例的已支持事件仍由 C++ RuntimeEventTarget 管理；单独的 legacyTable 有意保留为兼容数据属性，供旧方法及未迁移的类型使用。此次没有把兼容表描述为第二套新的权威输入登记表。

### 验收、回收差异和后续

新增 43 个具名区间，覆盖直接构造、派生、newTarget、动态父构造、冻结/Proxy 返回、原始异常、用户迭代器、七类严格接收者、20 个空对象/空表借用操作、原始值访问器、Symbol 参数、once、兼容投影和源引用。新配置、触摸配置和安装前暴露配置分别经过两个 VM；同一新包还对照上一提交播放器、完整关闭和仅组件开启，旧包也在新播放器中经过两个 VM。新配置的这些区间不执行引擎 TS，旧路径的构造区间校准到实际 TS 执行。[验收、范围与实现/播放器指纹](acceptance/native-2d-20261127/native-event-target.json)

普通 EventTarget 的目标/回调循环在新路径中可回收；同一用例在上一播放器的旧 VM 池路径中未回收，单独记入结果，不伪称所有 GC 结果相同。旧 Pool.alloc 分配后未清除 `_freePool` 中的占用槽；新原生空闲池只强持有已归还条目，活动条目由目标私有对象图保活。SystemEvent 的 Symbol/WeakMap、回调保活、数组索引 setter、启动前 push 覆写和投影重入继续回归。此结果不表示已测得 CPU、分配或 GC 性能改善。

公开事件构造/方法、缓存特殊值、输入/来源/节点触摸、实际 Windows 鼠标消息、Scheduler/系统、节点事件、组件定时器、Widget、帧末维护、三配置绘制、普通 Release ON → OFF → ON，以及连续 60 个空帧和后续 10 帧的 frame/gap 继续回归。类型检查、原 54 项 Jest、额外 22 项 callbacks-invoker/eventify 测试和 HTML5 构建本批重新运行。未改动的无 VM 核心复用第二十五批的签收日志与指纹，明确标记未重跑；新增构造、弱引用和监听存储只以实际 V8 播放器验证。全部 8 个修改的 C++ 文件通过 Native 配置的 clang-format 12.0.1 严格检查。

本批签收当前 Native 包的公开 EventTarget 类及默认指针源私有监听存储。Eventify 混入、CallbacksInvoker、保存的旧构造器及旧包仍有脚本路径；PAL 源对象构造、源剩余方法和特殊转换、特性服务、其他设备、控件及既有内部导出继续迁移。触摸配置不代表 Windows 物理触摸硬件验收。完整监听存储、完整输入、W3、整帧和默认推广门禁保持未通过，EventDispatcher 继续保留，Director 默认仍关闭。下一步迁移 PAL 源对象构造与剩余源方法，再统一 Eventify/CallbacksInvoker 和其余设备。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-event-target.cjs <new-diagnostic-player.exe> <new-exported-data> <target-on.json> ON
node native/tests/2d-poc/run-event-target.cjs <new-diagnostic-player.exe> <new-exported-data> <target-touch.json> ON --touch-profile
node native/tests/2d-poc/run-event-target.cjs <new-diagnostic-player.exe> <new-exported-data> <target-alias.json> ON --preexpose
node native/tests/2d-poc/run-event-target.cjs <previous-diagnostic-player.exe> <new-exported-data> <target-before.json> BEFORE
node native/tests/2d-poc/run-event-target.cjs <disabled-player.exe> <new-exported-data> <target-off.json> OFF
node native/tests/2d-poc/run-event-target.cjs <new-diagnostic-player.exe> <old-exported-data> <target-old.json> OLD
node native/tests/2d-poc/verify-event-target.cjs <result-directory> docs/acceptance/native-2d-20261127/native-event-target.json
```

## 第二十七批：指针源回调工厂、登记与缓存派发入口

### 私有实现与初始化边界

内部 MouseInputSource/TouchInputSource 不属于玩家公开类型，不为迁移构造而新增 jsb.Source、构造器或脚本工厂。最终由 Native Input 持有并构造这些私有源。本批先迁移构造所依赖的回调工厂与登记方法；源构造器本身、缓存构造、Vec2 初始化及剩余转换仍未完成，不能据此签收完整 PAL 源或 Native Input 所有权。

新增绑定私有 NativePointerSourceMethods，接管两个源的 on、_createEventCacheCallback、_registerEvent、dispatchEventsInCache，以及鼠标 dispatchMouseDownEvent、dispatchMouseMoveEvent、dispatchMouseUpEvent、dispatchScrollEvent。实际打包的私有字段名沿用现有 PAL。私有原生 apply trap 保留借用调用的原始 this、方法名、length、属性描述符和不可构造性；不增加用户声明或脚本命名空间类型。

沿用临时 Director._installPointerSources，将协议长度由 3 标为 4。PAL 模块在类定义前捕获入口，定义类后立即交接原型及原方法身份，调用形式为两个参数（元数据、是否触摸）。类实例建立前即安装 C++ 方法；既有三参数最终交接继续登记 Input/事件原型/特性元数据，并删除临时入口。旧播放器及关闭配置仍走兼容路径；旧包在新播放器上使用原来的两参数兼容交接，该旧包不会删除新版临时入口，此限制明确保留。

由于 pal 是从依赖生成且被忽略的目录，本批将两个 Native 专用模块放在 cocos/input/native，并在 cc.config.json 增加仅 NATIVE 生效的物理路径覆盖。两个模块的上游类体保持不变，只调整相对导入并增加入口与原型身份元数据；原类体供关闭/旧播放器回退及尚未迁移的方法使用。验收逐一比较其类体和安装包，确认生成的 pal 文件已恢复原样。Web 源文件、路径和算法均未改变。JSB 不新增缓存、登记或派发算法。

### 回调、求值顺序和对象生命周期

回调闭包使用 VM 私有 Data 数组保存 owner、源种类和原始 type，回调词法捕获接收者；不通过全局 C++ 强句柄保活 owner。Symbol/BigInt 不经 se::Value 有损转换，原始异常直接传播，目标与回调形成的循环能够回收。鼠标回调长度为 1，触摸缓存回调为 2，均不可作为构造器调用。VM 清理时释放方法根和私有键，后续 VM 重新注册。

平台登记按原顺序进行七次鼠标赋值或四次触摸赋值，每次重新取得实际 jsb namespace，保持 namespace getter、owner 字段及右侧回调求值的顺序。触摸使用实际选中的回调工厂；pointer-lock 回调原样写入值，不提前转为布尔。on 调用当前 eventTarget.on，保持三个参数和 void 返回值。

缓存派发先保存 cache，取得实际 forEach 后建立私有 visitor，成功遍历后调用保存 cache 的实际 clear。visitor 先选取实际派发方法再读取参数 getter；鼠标默认分支按原顺序两次读取 type，滚轮和窗口分支维持各自参数。遍历入口和 visitor 始终返回 undefined，不泄露用户方法的返回值；异常时不执行 clear。普通包复用已有 C++ 源派发路径，尚不支持的原始包和特殊转换仍调用实际选中的兼容方法，不能视为所有派发体已经迁移。

安装时只替换与导入时捕获身份一致、可配置的自有数据方法。用户替换、访问器和不可配置描述符保留；原 writable/enumerable 属性保持。检查描述符自有 value 后才读取，避免为判断访问器而触发 Object.prototype.value getter。未提前调用用户 getter，也不以保存的旧默认方法绕过用户覆写。

### 验收与剩余门禁

新夹具包含 35 个具名区间，覆盖回调创建与调用、严格接收者、null/原始值词法 owner、Symbol/BigInt、getter 与异常、平台登记顺序、pointer-lock、缓存遍历、callee/参数求值、窗口/滚轮分支、便捷入口和不可构造性。新配置、原型数据覆写、原型 getter、上一播放器、完整关闭、仅组件开启及旧包共七种组合对照；新配置、两种覆写及旧包分别运行两个 VM。所有组合行为一致并验证循环回收；新配置所测方法不执行引擎 TS，兼容配置的回调工厂区间校准实际 TS 执行。

继续执行 35 项运行时回归，包括公开 EventTarget 的正常、触摸配置及安装前暴露对象三种组合，私有监听存储及启动前 push 覆写，输入/节点触摸、真实 Windows 鼠标消息、Scheduler/系统、组件定时器、节点事件、Widget 和帧末维护。空场景连续 60 帧及后续 10 帧的 frame/gap 保持零脚本进入，支持的真实鼠标冷路径保持零进入。三配置绘制结果一致；普通 Release 使用同一资源包执行 ON → OFF → ON。重新执行类型检查、13 套/76 项 Jest 和 HTML5 构建。未改动的无 VM 核心仅继承上一批日志及指纹，明确标记未重跑；新增闭包和初始化语义在实际 V8 播放器中验证。[验收与实现/资源/播放器指纹](acceptance/native-2d-20261127/native-source-methods.json)

三个 C++ 文件通过仓库 native/.clang-format 和 CI 使用的 clang-format 12.0.1 严格检查。此次为增量功能修改；没有夹带无关格式改动，没有新增智能指针。诊断结果不用于声称 CPU、分配或 GC 性能收益。

本批只签收上述方法和回调工厂。源构造、剩余派发/坐标转换体、Native Input 所有权、Eventify/CallbacksInvoker、特性/窗口服务、其他设备和控件继续迁移；触摸特性配置不代表物理触摸硬件验收。完整源方法、完整内部隐藏、完整输入、W3、整帧及默认推广门禁保持未通过，EventDispatcher 保留，Director 默认仍关闭。下一批先完成源剩余转换方法，再由 Native Input 统一拥有私有源，避免为中间实现新增内部类导出。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-source-methods.cjs <new-diagnostic-player.exe> <new-exported-data> <methods-on.json> ON
node native/tests/2d-poc/run-source-methods.cjs <new-diagnostic-player.exe> <new-exported-data> <methods-override.json> ON --prototype-override
node native/tests/2d-poc/run-source-methods.cjs <new-diagnostic-player.exe> <new-exported-data> <methods-getter.json> ON --prototype-getter
node native/tests/2d-poc/run-source-methods.cjs <previous-diagnostic-player.exe> <new-exported-data> <methods-before.json> BEFORE
node native/tests/2d-poc/run-source-methods.cjs <disabled-player.exe> <new-exported-data> <methods-off.json> OFF
node native/tests/2d-poc/run-source-methods.cjs <new-diagnostic-player.exe> <old-exported-data> <methods-old.json> OLD
node native/tests/2d-poc/verify-source-methods.cjs <result-directory> docs/acceptance/native-2d-20261127/native-source-methods.json
```

## 第二十八批：指针源位置转换与原始包派发

### 源方法体与服务职责

在第二十七批的私有方法内核上，继续迁移 _getLocation、_dispatchEvent，以及鼠标 _dispatchMouseWheel、_dispatchWindowLeave、_dispatchWindowEnter。当前 Native 包的默认源原型共 13 个鼠标方法、6 个触摸方法都由 C++ 实现；它们仍挂在原实例的共享原型上，用户替换、借用接收者、访问器和不可配置描述符继续按原规则处理。没有新增玩家类型、Source 导出或脚本工厂，没有新增智能指针。

既有 length=4 的临时初始化协议不变。两个 Native 专用 PAL 模块仅追加方法身份和已经导入的 screenAdapter、Vec2、ValueType、事件类、systemInfo/touchManager 对象引用；不在脚本中增加求值、转换、遍历或状态算法。C++ 持有这些服务元数据并在 VM 清理时释放。旧包的 8/4 方法元数据仍可安装其支持的范围；旧播放器忽略追加的身份，继续执行原来的源方法。关闭及仅组件开启的配置沿用原类体。

两个上游 PAL 类体保持逐字不变，供旧播放器、关闭配置及尚未迁移的构造使用；生成的 pal 文件保持与安装包相同。cc.config.json、CMake 和 Web 源码本批未改。增加 ValueType 引用是为了识别既有空父构造器，避免正常 Vec2 初始化再进入该 TS 构造器；用户动态替换 Vec2 父构造器时仍实际构造并使用其返回对象，保留 newTarget、原型、赋值 setter、Proxy 和原始异常。

本批签收的是源原型方法体。显式调用位置转换仍实际访问 PAL 的 devicePixelRatio getter；显式通用触点交付仍调用 TouchManager 的既有脚本适配。两条依赖在测量中保留并明确列出，没有把完整源服务或完整输入判为原生完成。普通输入帧的已支持包继续复用已有 C++ 快路径及环境读取。

### 原始值、求值顺序与批次

位置转换保持窗口管理器/方法/windowId、窗口尺寸、像素比、x、height、y 的原求值顺序；height 的数值转换仍发生在 y 乘法之后。乘法和减法在私有 C++ 中执行 ToNumeric，保留 Symbol 错误、用户转换 hint/次序、Number/BigInt 混合错误与大 BigInt 精度。乘法使用 32 位数位和 64 位中间结果处理进位，避免 Windows 上依赖非标准的 128 位整数。Vec2 保留原 x || 0、y || 0 行为，包括零 BigInt、NaN 和负零。

鼠标派发先调用实际位置方法、读取按钮，再按事件类型推进 pressed 状态；EventMouse 使用现有公开原生构造器。保留方法 callee 先于参数 getter、前一位置的实时多次读取、xDelta/yDelta 定义检查及第二次取值、两次像素比读取的位置，以及更新前一位置后才 emit 的顺序。滚轮分别保留 Windows 120 倍因子和 OpenHarmony 的 x 原值/y 五倍规则。窗口事件保留独立事件实例与 void 返回值。

触摸派发先保存 changedTouches.length，再读取窗口尺寸；循环每次按实际原始长度执行关系比较，不提前强转或将数组式对象复制为固定数组。identifier === null 直接跳过，实际位置方法及 getOrCreateTouch 保持原参数与选中 callee。创建失败继续，结束/取消先 release 再 push；最后按实际 handleTouches.length 决定是否取得全量触点并构造 EventTouch。Array.prototype.push、TouchManager 方法、原始窗口 ID、事件类型、异常及批次变更均保持可观察性。两个派发入口均返回 undefined。

### 验收、残留脚本与下一步

新增 35 个具名调用区间，新配置和上一播放器对照完整用例；关闭、仅组件开启及旧包对照其共有的 32 个区间，新配置和旧包分别运行两个 VM。覆盖坐标求值、严格原始接收者、原始窗口/数值异常、Symbol、零/超大有符号 BigInt、30 组内置 JS 运算 oracle、Vec2 继承 setter/动态父构造器/Proxy、鼠标状态、特殊 delta、方法异常、滚轮双平台规则、窗口事件、空批次、实际默认 TouchManager、特殊触点方法、release/emit 顺序和不可构造性。

测量不再出现源方法体、Vec2 或 ValueType 构造及默认 Vec2.set 的引擎脚本执行。位置与普通鼠标派发区间仍有准确匹配原函数体的 get devicePixelRatio；默认 TouchManager 区间有两个匿名调用适配函数，各执行三次，分别包裹 getOrCreateTouch、releaseTouch、getAllTouches。验收检查实际 bundle 中的函数范围和精确函数体，不以空函数名或任意脚本白名单掩盖其他执行。使用用户 TouchManager 方法的特殊批次区间没有引擎脚本执行。上一播放器和关闭/旧包明确校准到源 TS 方法体。[验收、残留函数体及实现/播放器指纹](acceptance/native-2d-20261127/native-source-dispatch.json)

第二十七批回调工厂夹具的普通、用户数据覆写和 getter 三种配置继续回归；另运行 35 项运行时回归，包含原生监听存储、事件构造/方法、输入/源/节点触摸、真实 Windows 鼠标、Scheduler/系统、定时器、Widget、帧末维护，以及空场景连续 60 帧和后续 10 帧的 frame/gap 零脚本进入。三配置绘制及同一资源包的普通 Release ON → OFF → ON 继续验证。Native 包和五个播放器配置重新构建；三个 C++ 文件通过仓库配置与 clang-format 12.0.1 严格检查。

本批只改既有 Native 专用 JS 元数据及 V8 条件内的 C++，没有改变 TS、Web、配置、Jest 实现或无 VM 核心。类型检查、13 套/76 项 Jest、HTML5 和无 VM 核心继承上一批的日志/指纹，明确标记未重跑，不声称本批再次执行。新增方法与运算以真实 Windows V8 播放器验证，诊断不能用于声称 CPU、分配或 GC 性能改善。

下一步先移除像素比 getter 与 TouchManager 默认/特殊兼容路径，再由 Native Input 统一构造并持有私有源与缓存。当前源/缓存构造、初始 Vec2 分配、Native Input 所有权、Eventify/CallbacksInvoker、其他设备和控件继续未完成。完整源服务、完整监听存储、完整内部隐藏、完整输入、W3、整帧与默认推广门禁保持未通过；触摸特性配置不代表物理 Windows 触摸硬件验收，EventDispatcher 保留，Director 默认仍关闭。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-source-dispatch.cjs <new-diagnostic-player.exe> <new-exported-data> <dispatch-on.json> ON
node native/tests/2d-poc/run-source-dispatch.cjs <previous-diagnostic-player.exe> <new-exported-data> <dispatch-before.json> BEFORE
node native/tests/2d-poc/run-source-dispatch.cjs <disabled-player.exe> <new-exported-data> <dispatch-off.json> OFF
node native/tests/2d-poc/run-source-dispatch.cjs <new-diagnostic-player.exe> <old-exported-data> <dispatch-old.json> OLD
node native/tests/2d-poc/verify-source-dispatch.cjs <result-directory> docs/acceptance/native-2d-20261127/native-source-dispatch.json
```

## 第二十九批：TouchManager 方法体与调用包装

### 私有实现与薄层交接

本批将 TouchManager 的 getTouch、getAllTouches、getTouchCount、releaseTouch、getOrCreateTouch、_createTouch、_updateTouch、_checkTouchMapSizeMoreThanMax 八个方法体迁入既有 C++ 绑定私有范围。当前包不再通过 director.jsb.ts 为五个入口建立脚本包装及参数/异常闭包。C++ 方法使用私有 apply trap 保留原始接收者、Symbol/大 BigInt、方法名、长度和类方法不可构造性；没有新增 TouchManager 公开类型、内部类薄壳、工厂或绑定入口，也没有使用智能指针。

沿用 _installNativeTouchManager，协议长度标为 2。Native 专用 PAL 模块在类体定义后交接原型、原方法身份、macro、原 tempVec2、公开 Touch 类型及 logID 引用；单参数调用只安装方法，不重新分配临时向量或换掉已有对象身份。Director JSB 随后只交接实际单例及 macro 两个对象。C++ 建立既有私有表、能力快照和默认方法关系，正常配置移除 _touchManager 与 _installNativeTouchManager。安装前用户替换、访问器及不可配置方法保持；描述符检查只读自有 value，不触发 Object.prototype.value getter。

cc.config.json 仅新增一条 NATIVE 的 pal/input/touch-manager.js 覆盖，目标为 cocos/input/native/touch-manager.js。上游临时向量、类体及单例构造逐字保持，生成的 pal 文件未修改；追加内容仅是入口及引用元数据。原 director.jsb.ts 包装算法移入 native-touch-manager.legacy.ts，保持原实现，供旧播放器使用。新播放器接受旧包的五参数协议，该兼容路径仍保留旧脚本包装和临时入口。Web 的配置分支及实现沿用原路径。

### 表所有权、实际方法和异常

正常数值触点继续由 C++ PointerInput 表持有，Native Touch 包装和用户字段按原私有可达关系保活。默认查询不提前投影兼容 Map，结束触点的冷路径仍为零 V8 进入；显式访问、替换表或脚本值继续使用同一个真实 Map。原始 Map 键和值不经过 se::Value 标量转换，返回 Symbol、超大 BigInt 或用户对象保持原值。当前包的 Input.getTouch(Symbol) 也不再丢失键；上一播放器和旧包的旧五方法包装仍有这一损失，验收单独校准。

即使兼容表尚未暴露，C++ 也核对实际 Map 原型方法。用户覆盖 get/has/set/delete/forEach/size 时执行选中的方法，不将其当作默认内建。getAllTouches 的普通路径保持表私有；只有 push 为原内建且数组原型链没有索引属性或 Proxy 时才直接填充结果。检查包括不可枚举属性且不调用访问器。用户 push、继承的索引 setter 和其他复杂情况通过实际数组算法与实时 Map 视图处理，不能用 DefineOwnProperty 跳过用户 setter。

通用方法保留重复读取表、callee/参数选择、has 的短路、getOrCreate 的实际 helper 以及 void 返回值。getAllTouches 的 visitor 捕获结果数组；过期 visitor 捕获 owner 与 now，二者用独立种类标记，实际 clock 返回 undefined 时也不会混为收集回调。VM 私有 Data 数组保存可达关系，不以全局强根持有临时 owner。回调可以被用户 forEach 保存并稍后调用，目标/回调循环可以回收。

更新使用 PAL 原来的同一个 tempVec2，依次调用实际 getLocation、setPrevPoint、setPoint，保留中途替换和原始异常。容量检查保留 macro 读取、原始关系比较、performance.now、实时 forEach、lastModified 和两次 getID 的求值顺序；释放后仍按原 maxSize >= map.size 返回，未顺便修改其现有规则。C++ 外层在错误后同步已有兼容表并重新抛出原始 VM 异常，不再通过脚本包装转发。

### 验收、支持范围与残留依赖

新增 36 个调用区间，对照新配置、上一播放器、关闭、仅组件开启、旧包和安装前 getter 六种组合；新配置、getter 及旧包各运行两个 VM。对照使用原 TS 原型方法，避免把旧 Native 五方法包装的有损标量行为当作 TS 标准。覆盖 Symbol/BigInt 键和原始 size、真实单例读写/释放/公共查询、未暴露 Map 的原型覆写、实际 Array.push 与不可枚举索引 setter、严格原始接收者、callee 顺序、保留的 visitor、原始 helper 参数、临时向量身份、触点创建、字符串关系比较、过期/undefined clock/原始异常、不可构造性和循环 GC。所有共同的原型行为一致，公共原始键查询的旧路径损失单独记入结果。

正常配置的这些区间仅在容量过期诊断中出现 log、logID 和日志格式化器三个既有引擎函数，验收匹配实际 bundle 的精确函数体。getter 配置有意调用用户保存的旧 TS update 方法，其执行单独归类。上一批源转换夹具也重新对照两个播放器：默认触点交付原先两个各执行三次的匿名包装函数已消失，35 个源转换区间只剩已知 devicePixelRatio getter；不能据此签收像素比服务。[验收、剩余函数体及实现/播放器指纹](acceptance/native-2d-20261127/native-touch-services.json)

原生回调存储、公开事件、指针源、输入/节点触摸、真实 Windows 鼠标、Scheduler/系统、组件定时器、节点事件、Widget、帧末维护共 35 项运行时回归，以及三种源方法覆写配置继续执行。空场景连续 60 帧与后续 10 帧的 frame/gap 保持零脚本进入；默认触点结束前的查询没有提前暴露 Map，原有零进入门禁保留。五个 Windows Release 播放器重新构建；三配置绘制及同一资源包的普通 Release ON → OFF → ON 验证。类型检查、13 套/76 项 Jest 和 HTML5 构建重新执行；无 VM 核心未改，继承上一批日志及指纹并明确标记未重跑。

一次旧包诊断进程以 0xC0000008 退出且日志为空；相同二进制及相同复制后 bundle 重跑两个 VM 通过。验收保留失败日志/播放器/资源指纹及重跑记录，原因尚未确定，不据此签收诊断启动稳定性，也不将失败算入成功样本。

格式整理独立提交为 349f0992ca，仅有空白和 include 排序变化并核对词法内容；本批功能在其上增量修改。改动的 C++ 文件通过 native/.clang-format 和 clang-format 12.0.1 严格检查，不夹带无关格式改动。诊断结果不用于声称 CPU、分配或 GC 性能改善。

本批只签收 TouchManager 方法体与当前包的调用包装移除。容量日志仍依赖现有 logID 格式化/输出服务，performance.now 保持实际平台或用户时钟；像素比 getter、TouchManager/源/缓存构造、初始临时向量和 Native Input 所有权继续迁移。公开 Native Touch 仍沿用既有数值参数支持，不签收任意原始值的 Touch 构造/修改语义。其他设备、控件、Eventify/CallbacksInvoker、完整内部隐藏、完整输入、W3、整帧及默认推广门禁保持未通过；物理 Windows 触摸未签收，EventDispatcher 保留，Director 默认仍关闭。下一步迁移像素比及日志/时钟服务，再统一私有源构造与所有权。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-touch-services.cjs <new-diagnostic-player.exe> <new-exported-data> <services-on.json> ON
node native/tests/2d-poc/run-touch-services.cjs <new-diagnostic-player.exe> <new-exported-data> <services-getter.json> ON --prototype-getter
node native/tests/2d-poc/run-touch-services.cjs <previous-diagnostic-player.exe> <new-exported-data> <services-before.json> BEFORE
node native/tests/2d-poc/run-touch-services.cjs <disabled-player.exe> <new-exported-data> <services-off.json> OFF
node native/tests/2d-poc/run-touch-services.cjs <new-diagnostic-player.exe> <old-exported-data> <services-old.json> OLD
node native/tests/2d-poc/verify-touch-services.cjs <result-directory> docs/acceptance/native-2d-20261127/native-touch-services.json
```

## 第三十批：PAL ScreenAdapter 原型与平台回调

### 内部服务与元数据

新增绑定私有 NativeScreenAdapter 内核，接管 supportFullScreen、isFullScreen、devicePixelRatio、windowSize get/set、resolution、resolutionScale get/set、orientation get/set、safeAreaEdge、isProportionalToFrame get/set、init、requestFullScreen、exitFullScreen 和 _registerEvent，共 17 个入口及其平台回调方法体。不导出 ScreenAdapter、回调类型、工厂或新初始化入口，没有新增智能指针。

沿用 Director._installPointerSources，协议长度标为 5。Native 专用 PAL 模块在原类体与单例构造之间交接原型、原型描述符快照、Size/ValueType、方向映射、警告函数与 EDITOR 常量引用，二参数形式为 metadata、screen 标签。getter/setter 身份不能通过普通属性读取取得，薄层只取一次描述符快照；检查、替换、严格接收者及全部运行时算法由 C++ 完成。当前描述符与快照不一致或不可配置时保留用户方法，读取自有描述符字段，避免 Object.prototype.value 的继承 getter。实例建立时已使用原生 _registerEvent，平台回调不再由旧 TS 方法创建。

cc.config.json 只增加一条 NATIVE 的 PAL screen-adapter 物理路径覆盖。cocos/input/native/screen-adapter.js 保留上游方向映射和类体逐字不变，仅调整相对导入、插入引用元数据及初始化交接；生成的 pal 文件不改。鼠标、触摸和最终 JSB 交接只追加长度 5 的协议识别，保留 3/4 与旧协议。旧播放器跳过新屏幕交接；旧包在新播放器上使用其原来的兼容交接，不据此取得新屏幕方法。当前包完成既有最终交接后仍删除临时入口。Web 源码及分支保持原样。

### 属性、运算与回调语义

像素比 getter 调用实际 jsb.device.getDevicePixelRatio 并按原值 || 1 返回，不强制转换 Symbol、BigInt 或用户对象。尺寸获取保持像素比、两次 jsb/window 读取、宽高值、两次实际 Math.round 的顺序，再执行乘法及 Size 构造。分辨率与安全区也保留缓存变量和 x/z/y/w 求值顺序；乘除沿用 C++ ToNumeric 与任意精度 BigInt，混合数值和原始异常保持。正常 Size/空 ValueType 方法体在私有 C++ 中执行；用户替换 Size 父构造器时实际使用其 newTarget、返回对象与赋值行为，不强换为内部尺寸类型。

缩放 setter 保留严格相等短路、NaN 每次变更、先写字段再读回调和 nullish 跳过。当前 Native 包将可选调用降为 callback.call(this)，C++ 保留该实际 .call 的 getter、接收者及参数。严格字段写入通过原生 Reflect.set 判定 [[Set]] 失败；只读或冻结对象仍抛 TypeError，不使用可能静默写入失败的非严格 V8 Object::Set。init、空比例 setter 和两个警告 setter 保留各自的 void/短路行为。

全屏入口先取得实际 Promise.reject，再构造实际 Error，最后调用已选中的 reject，保留用户修改、原始返回值和真实拒绝 Promise。方向映射按原 ToPropertyKey 的 string hint 和原始 Symbol 处理，不把设备返回值提前转为整数或字符串。

原生平台回调通过 VM 私有 Data 数组捕获 owner，不使用全局强根持有临时目标。resize 保留宽高零值短路、选中 window.resize 后才读取参数、分别取得两次像素比、调用 resize 后再选中 emit，以及后续的第三次宽高读取与原始 windowId。方向回调先选中 emit，再读取实际 orientation。两个回调保持一个参数、不可构造性和 undefined 返回值，目标/回调循环可以回收。

输入普通包快路径还会确认实际屏幕 getter 和原生设备方法身份；预安装的用户 getter、全局 namespace/device 访问器或方法替换不能被 C++ Device 查询绕过。身份检查只检查描述符，不预先调用用户 getter；不满足条件时由已选中的 C++ 源方法按原位置读取实际服务。旧包继续沿用其既有兼容路径。

### 验收与未完成项

新增默认配置 48 个调用区间，getter 覆写配置保留用户构造性、跳过该用户函数的类方法不可构造断言，共 47 个区间；另验证其真实 Input 交付确实读取预安装 getter。新配置、上一播放器、完整关闭、仅组件开启、旧包及 getter 六种组合对照共同结果，新配置/getter/旧包各运行两个 VM。覆盖原始像素比、namespace/设备与 Math 选择顺序、超大 BigInt、Size 动态父构造、严格原始接收者、缩放 .call/NaN/nullish/冻结写入、方向键转换、安全区、初始化、Promise/Error 求值、登记、resize/方向回调、原始异常、警告、不可构造性及循环 GC。

正常配置的这些区间只有两个警告入口执行已知 warn/warnID/格式化服务，验收匹配实际 bundle 中的函数体；getter 配置有意调用用户保存的旧 TS 像素比 getter，单独记入结果。上一批 35 个源转换区间重新对照两个播放器：当前包没有引擎脚本执行，上一播放器仍校准到 get devicePixelRatio。公开 Screen 的转发方法、初始化回调及 View 等下游没有包含在这一零执行声明中。[验收、边界及实现/播放器指纹](acceptance/native-2d-20261127/native-screen-services.json)

继续执行 35 项运行时回归、三种源方法覆写和两种 TouchManager 方法配置；包含真实 Windows 鼠标、源/输入/节点触摸、监听存储、事件构造/方法、系统/Scheduler、组件定时器、Widget 和帧末维护。空场景 60 帧与后续 10 帧的 frame/gap，以及支持的真实鼠标冷路径保持零脚本进入。五个 Windows Release 播放器重新构建，三配置绘制和同一资源包的普通 Release ON → OFF → ON 继续验证。类型检查、13 套/76 项 Jest、HTML5 构建重新执行，HTML5 bundle 不包含新 Native PAL 元数据；未改动的无 VM 核心继承上一批日志，明确标记未重跑。

五个 C++ 改动文件通过 native/.clang-format 和 clang-format 12.0.1 严格检查。本批不声称 CPU、分配或 GC 性能提升。上一批旧包诊断进程的无日志 0xC0000008 退出仍作为未归因的历史启动风险保留；本批通过不能解释该失败，也不能替代启动稳定性签收。

本批只签收 PAL 原型与回调方法体。公开 Screen 门面、window.resize、View 和内部窗口监听回调仍待迁移，警告/日志与平台时钟服务也未全部下沉。ScreenAdapter、触点管理器、源/缓存构造、初始临时向量及 Native Input 所有权继续未完成。完整屏幕服务、完整内部隐藏、完整输入、W3、整帧和默认推广门禁保持未通过；物理 Windows 触摸未签收，EventDispatcher 保留，Director 默认仍关闭。下一步统一公开屏幕/窗口与 View 服务，再处理日志/时钟和私有源所有权，避免只隐藏入口而保留运行时脚本算法。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-screen-services.cjs <new-diagnostic-player.exe> <new-exported-data> <screen-on.json> ON
node native/tests/2d-poc/run-screen-services.cjs <new-diagnostic-player.exe> <new-exported-data> <screen-getter.json> ON --prototype-getter
node native/tests/2d-poc/run-screen-services.cjs <previous-diagnostic-player.exe> <new-exported-data> <screen-before.json> BEFORE
node native/tests/2d-poc/run-screen-services.cjs <disabled-player.exe> <new-exported-data> <screen-off.json> OFF
node native/tests/2d-poc/run-screen-services.cjs <new-diagnostic-player.exe> <old-exported-data> <screen-old.json> OLD
node native/tests/2d-poc/verify-screen-services.cjs <result-directory> docs/acceptance/native-2d-20261127/native-screen-services.json
```

## 第三十一批：公开 Screen 原型与初始化/Promise 回调

### 公开边界与薄层职责

既有 Screen 单例的 init、devicePixelRatio、windowSize get/set、resolution、supportsFullScreen、fullScreen、requestFullScreen、exitFullScreen、autoFullScreen、disableAutoFullScreen、on、once、off，共 14 个入口改由已有 NativeScreenAdapter 私有内核执行。渲染缩放回调、全屏成功/失败回调及自动全屏的失败回调也由 C++ 创建并执行。不新增 jsb.Screen 构造器、ScreenAdapter 类型、辅助工厂或绑定入口；公开模块的运行时入口仍是原来的单例。既有兼容全屏调用保留行为，本批没有新增废弃组件或接口。

cc.config.json 只新增一条 NATIVE 的 screen.ts → screen.jsb.ts 覆盖；screen.legacy.ts 是原 screen.ts 的原样副本，保留构造及关闭/旧播放器的回退行为。新 JSB 薄层仅交接原型、描述符快照、PAL 单例、Settings、legacyCC 和诊断函数引用，不实现查询、回调、Promise 或窗口算法。原 Web 源码、导出和分支未改。沿用 _installPointerSources，协议长度为 6，增加 screen-facade 标签，并保留 screen 标签及旧协议；最终交接后继续删除该临时入口。安装前被替换的 getter、方法及不可配置描述符保持不变，身份检查不调用用户 getter 或继承的 descriptor.value。

### 实际服务、求值顺序与回调所有权

属性与事件 API 读取实际 PAL 单例及当前方法，不复制服务结果；getter 和 exitFullScreen 保留原始返回值，事件调用仍传三个参数并返回 undefined，windowSize setter 保留严格写入失败。init 依次执行实际 Settings.querySettings 的四次查询，保留 nullish 默认、原始方向/最大像素比、选项字段顺序与可选能力检查。能力不匹配时按原求值顺序构造实际 Error，诊断文本由实际 getError 提供。Settings 本身不在本批迁移范围内。

渲染缩放回调先取 director.root 并检查可选 pipeline；缺失时调用实际 warnID。有效时第二次读取 root、pipeline，再读 PAL resolutionScale 并严格写入 shadingScale，不合并两次 getter。全屏流程依次选择实际 requestFullScreen、then、catch，返回实际链的原始结果；成功/失败闭包保留 nullish 跳过、错误先输出、选中用户 .call 后才读取全局 document 的顺序。autoFullScreen 保留两参数请求、nullish 短路和实际 catch；disableAutoFullScreen 保持空操作。服务及用户覆写在原位置执行，原始 Symbol、BigInt、异常与接收者不经过有损标量转换。

短期回调用 VM 私有 Data 数组捕获用户函数，支持用户 then/catch 保存并稍后执行；不增加逐回调全局强根。方法及回调保持名称/参数长度、不可构造性和 void 返回值。捕获函数与用户对象形成循环后可以回收，VM 清理释放模块服务根。没有新增智能指针，也没有将序列化迁入 C++。

### 验收与剩余门禁

新增正常配置 41 个具名调用区间；getter 覆写配置跳过用户函数的不可构造断言，共 40 个区间。新配置、上一播放器、完整关闭、仅组件开启、旧包及 getter 六种组合对照共同结果；新配置/getter/旧包各运行两个 VM。覆盖实际服务选择、原始返回值、事件参数、四次 Settings 查询、能力校验、缩放回调重复 getter、then/catch 和 .call/document 顺序、原始异常、不可构造性、真实拒绝 Promise 以及循环 GC。

正常配置的测量区间仅在明确的诊断路径执行 getError、error、warn、warnID 及格式化服务，验收匹配实际 bundle 的精确函数体；getter 配置有意调用用户保存的旧 TS getter。真实拒绝 Promise 的异步错误输出发生在宿主调用区间之后，不能据此声称完整异步链零引擎脚本。PAL 两种配置和三种源方法配置继续回归，35 个普通源转换区间没有引擎脚本执行。[验收、残留函数体及实现/播放器指纹](acceptance/native-2d-20261127/native-screen-facade.json)

35 项运行时回归包含真实 Windows 鼠标、输入/源/节点触摸、监听存储、事件构造和方法、Scheduler/系统、节点事件、组件定时器、Widget 与帧末维护；空场景 60 帧及后续 10 帧的 frame/gap 保持零脚本进入。重新构建五个 Windows Release 播放器，三配置绘制结果一致，同一资源包普通 Release ON → OFF → ON 通过。类型检查、13 套/76 项 Jest 和 HTML5 构建重新执行；未改动的无 VM 核心继承上一批日志及指纹，明确标记未重跑。三个 C++ 文件通过 native/.clang-format 和 CI clang-format 12.0.1 严格检查，遵循 Cocos Native 原有格式，不夹带其他文件的格式整理。

上一批保留的无日志 0xC0000008 诊断启动失败仍未归因，本批通过不代表该风险已关闭。测试为诊断验证，不声称 CPU、分配或 GC 性能提升。物理 Windows 触摸和其他平台不在本批签收范围。

本批只签收公开 Screen 原型及上述回调方法体。View、window.resize、窗口监听与布局策略、Settings、诊断/时钟服务仍待迁移；Screen/PAL/源/缓存构造、初始临时向量及 Native Input 所有权也未完成。Eventify/CallbacksInvoker、其他设备和控件继续推进。完整屏幕、完整内部隐藏、完整输入、W3、整帧和默认推广门禁保持未通过，EventDispatcher 保留，Director 默认仍关闭。下一步接管实际 View/窗口链路，再处理服务依赖与私有构造所有权。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-screen-facade.cjs <new-diagnostic-player.exe> <new-exported-data> <facade-on.json> ON
node native/tests/2d-poc/run-screen-facade.cjs <new-diagnostic-player.exe> <new-exported-data> <facade-getter.json> ON --prototype-getter
node native/tests/2d-poc/run-screen-facade.cjs <previous-diagnostic-player.exe> <new-exported-data> <facade-before.json> BEFORE
node native/tests/2d-poc/run-screen-facade.cjs <disabled-player.exe> <new-exported-data> <facade-off.json> OFF
node native/tests/2d-poc/run-screen-facade.cjs <new-diagnostic-player.exe> <old-exported-data> <facade-old.json> OLD
node native/tests/2d-poc/verify-screen-facade.cjs <result-directory> docs/acceptance/native-2d-20261127/native-screen-facade.json
```

## 第三十二批：View 初始化与窗口适配协调

### 范围与薄层

C++ 接管 View 的 init、resizeWithBrowserSize、setResizeCallback、_updateResolutionPolicy、setResolutionPolicy、setDesignResolutionSize、getDesignResolutionSize、setRealPixelResolution、getViewportRect、getScaleX、getScaleY、getDevicePixelRatio、_convertToUISpace、_updateAdaptResult，共 14 个方法体。实现复用绑定私有 Screen 内核的原始值、严格写入、实际方法调用及尺寸构造，不新增用户类型、内部 View/策略构造器、工厂或绑定入口，不引入智能指针。

新增一条 NATIVE 的 view.ts → view.jsb.ts 覆盖。view.legacy.ts 原样保留 View、策略及单例构造，以支持关闭、旧播放器和未迁移方法；原 Web view.ts 与 visible-rect.ts 均未修改。view.jsb.ts 只交接原型描述符及 Screen/PAL、Settings、legacyCC、visibleRect、原 localWinSize、ResolutionPolicy、View 单例和诊断引用。没有在薄层添加适配算法。沿用 _installPointerSources，长度改为 7，增加 view 标签；屏幕、源及最终交接识别新协议，旧协议保持。完成最终交接后仍删除临时入口。预安装覆写和 getter 保留，描述符检查不触发用户 getter 或 Object.prototype.value。

### 状态、服务及求值顺序

初始化按原顺序写入设计尺寸、viewport 和 visible rect，再同步同一个 localWinSize 并调用实际 visibleRect.init。非编辑器配置调用实际 resizeWithBrowserSize、Settings.querySettings、全局 Number 和 setDesignResolutionSize；policy 的零/假值仍选择 FIXED_HEIGHT。两个 Screen 事件各自重新选择 on 与 _updateAdaptResult，不替换既有目标或事件顺序。

策略选择保持实际 ResolutionPolicy instanceof，包括用户 Symbol.hasInstance；五个静态常量依次读取和独立比较，常量被覆写为相同值时仍执行所有匹配赋值。setResolutionPolicy 先更新接收者，再使用原词法 View 单例获取和应用尺寸，借用接收者不会改变这一单例关系。设计分辨率保持宽度先判定、无效宽度跳过高度转换、实际 preApply/apply/postApply、重复 scale/viewport getter、可见区域除法与最终通知。服务返回的原始值及异常保持，不将可观察读取合并为快照。

窗口回调先调用实际 Root.resize，再读设计尺寸与检查输入，保留 undefined/数值零 windowId → 1，其余原值直接传递。有效尺寸先更新设计分辨率，再派发 canvas-resize，最后读取两次实际 _resizeCallback 并以 View 为接收者调用。UI 坐标转换保留原始 ToNumeric、任意精度 BigInt、混合数值错误及严格写入；Size 复用既有公开尺寸构造语义。本批尚未把实际策略、visibleRect 或事件服务替换为占位实现。

### 验收、真实残留与下一步

普通配置新增 55 个具名调用区间，getScaleX getter 覆写配置跳过该用户函数的不可构造断言，共 54 个区间。新配置、上一播放器、完整关闭、仅组件开启、旧包及 getter 六种组合对照共同结果；新配置/getter/旧包各运行两个 VM。覆盖原始字段/像素比、回调类型与冻结写入、五种策略、实际 instanceof、重复常量、词法单例、Size、BigInt 转换、策略/属性的完整 Proxy 轨迹、零值短路、实际 Settings/Number、窗口 ID 与 Root/回调顺序、原始异常和不可构造性。

隔离协调方法的普通区间除无效尺寸的 error/errorID/格式化诊断外，没有引擎脚本执行；getter 配置有意执行用户保存的旧 TS getScaleX。真实单例的设计分辨率与窗口适配区间仍分别执行 18/19 个引擎函数：分辨率/容器/内容策略及 _setupCanvas/_buildResult、Rect/ValueType、visibleRect.init、Eventify 的有效性检查与 emit、Director.root getter，以及 Widget 的 dispatch/metrics/窗口通知适配。与上一播放器对照，这些函数的实际完整函数体和执行次数保持，两个 View 协调方法及策略选择方法已从相应路径消失。验收逐个保存剩余函数体，不以匿名函数白名单忽略未知执行。[验收、残留函数及播放器指纹](acceptance/native-2d-20261127/native-view-adapt.json)

夹具只在复制出的 bundle 中插入两个实际服务引用；这些插入会改变其后 coverage 的字符偏移。运行器另外记录观测 bundle 的哈希，验收按包含两处插入的真实文本提取函数体，不使用未插入原包的偏移。原发布包指纹单独保留。

继续执行 35 项运行时回归、三种源方法覆写、普通源转换、PAL Screen 与公开 Screen 的普通/getter 配置；支持的源转换区间继续没有引擎脚本执行。真实 Windows 鼠标、监听/输入/节点触摸、系统/Scheduler、定时器、Widget、帧末维护，以及空场景 60 帧和后续 10 帧的 frame/gap 回归通过。五个 Windows Release 播放器重新构建，三配置绘制一致，同一资源包普通 Release ON → OFF → ON 回退通过。类型检查、15 套/115 项 Jest（包含 Screen 和 View）及 HTML5 构建重新执行；未改动的无 VM 核心继承上一批日志/指纹并标记未重跑。三个 C++ 文件通过 native/.clang-format 和 clang-format 12.0.1 严格检查，遵循既有 Native 样式。

历史无日志 0xC0000008 诊断启动风险继续保留，原因尚未确定；本批不能签收启动稳定性，不声称 CPU、分配或 GC 改善。物理 Windows 触摸和其他平台未签收。

本批只签收 View 协调方法体。下一步先接管真实分辨率策略、Rect/visibleRect、Eventify 和 Widget 通知及 Director.root 访问，再完成其余 View API 与 window.resize/DOM 窗口服务；Settings、诊断/时钟、构造和 Native Input 所有权继续迁移。公开 View/内部源/缓存的构造和所有权尚未全部 Native 化。完整 View、完整屏幕、完整输入、完整内部隐藏、W3、整帧和默认推广门禁仍未通过；EventDispatcher 保留，Director 默认仍关闭。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-view-adapt.cjs <new-diagnostic-player.exe> <new-exported-data> <view-on.json> ON
node native/tests/2d-poc/run-view-adapt.cjs <new-diagnostic-player.exe> <new-exported-data> <view-getter.json> ON --prototype-getter
node native/tests/2d-poc/run-view-adapt.cjs <previous-diagnostic-player.exe> <new-exported-data> <view-before.json> BEFORE
node native/tests/2d-poc/run-view-adapt.cjs <disabled-player.exe> <new-exported-data> <view-off.json> OFF
node native/tests/2d-poc/run-view-adapt.cjs <new-diagnostic-player.exe> <old-exported-data> <view-old.json> OLD
node native/tests/2d-poc/verify-view-adapt.cjs <result-directory> docs/acceptance/native-2d-20261127/native-view-adapt.json
```

## 第三十三批：分辨率策略与可见区域更新

### 私有实现与交接边界

绑定私有 C++ 接管 ContainerStrategy 的 preApply/apply/postApply/_setupCanvas，ContentStrategy 的 strategy/preApply/apply/postApply/_buildResult，两个容器子策略的 apply，五个内容子策略的 apply，ResolutionPolicy 的 canvasSize/preApply/apply/postApply/setContainerStrategy/setContentStrategy/getContentStrategy，以及 visibleRect.init，共 24 个入口。策略默认构造 Rect 时也由私有 C++ 执行 Rect 和空 ValueType 的方法体，不增加辅助类导出、工厂、绑定入口或智能指针。

View JSB 薄层只增加已有原型、描述符快照及公开 Rect 引用。实际方法检查、安装、布局、数值运算和可见区域写入均在 C++。沿用长度 7 的既有 view 交接，在 metadata 中增加可选的自有 policies 字段；旧播放器忽略该字段，旧包没有该字段时继续使用原有方法。C++ 只检查该自有字段，不读取 Object.prototype 上同名访问器。用户安装前替换、getter 和不可配置描述符仍保留，安装不触发继承的 descriptor.value 或用户 strategy getter。最终交接继续删除临时入口。

Web 源码、配置分支、导出、View 兼容副本和 CMake 清单均未改。本批没有新增 ContainerStrategy/ContentStrategy 脚本类型；ResolutionPolicy 既有静态策略引用继续兼容。View 与策略的构造仍保留旧路径，公开 new Rect 的构造入口也未在本批替换，不将默认策略中的构造下沉扩大为完整数学模块签收。

### 布局、构造和运算语义

容器适配保留实际 PAL 比例 setter，再选择实际 _setupCanvas。Canvas 更新读取同一个实际 game.canvas 与 Screen.windowSize；先比较宽高，只有不等时才重新读取尺寸并严格赋值。空 Canvas 跳过屏幕读取。基础策略的空操作、基础内容结果的新对象/新数组、原始策略字段和 void 返回值保持不变。

五个内容策略保留各自的尺寸读取与运算顺序：ExactFit 分别读取并计算宽高，ShowAll/NoBorder 先读完整设计尺寸再计算与选择，固定宽/高只读取所需的一维。最后选择实际 _buildResult 并传递六个原始结果。ResolutionPolicy 保留先容器后内容的调用及中途替换，pre/post 的原始参数、返回值取舍和严格 setter 均按原实现。

_buildResult 在原位置选择实际 Math.abs/round，之后才计算其参数；保留两像素阈值、重复 callee 获取、原始异常与结果对象身份。Rect 构造使用真实原型与动态父构造器，用户父构造器的 newTarget、零参数、返回对象及 setter 保持可观察；object/null 重载、四个字段读取/写入顺序和 falsy 默认也保持。正常空 ValueType 不再执行 TS 构造；没有通过编译 JS 运算闭包实现布局。

visibleRect.init 保留先写 width/height、缓存 x/y、一次计算上/右边界，再按原顺序写九个点。每次点属性写入都重新读取目标，中心坐标的除法与加法在目标选中之后计算，不将用户访问器和转换合并。新增私有加法操作遵循 default hint 的 ToPrimitive，先取得两侧原始值，再执行字符串拼接或数值加法；支持原始 Symbol 错误、正负任意精度 BigInt、零值、NaN 与混合数值错误。既有减法、乘除和关系比较仍使用原来的 number hint。

### 验收与剩余依赖

普通配置新增 91 个具名调用区间，strategy getter 覆写配置跳过该用户函数的不可构造断言，共 90 个区间。新配置、上一播放器、完整关闭、仅组件开启、旧包及 getter 六种组合对照共同结果；新配置/getter/旧包各运行两个 VM。覆盖空方法、原始字段/返回值、策略中途替换、严格 setter、空/相同/变化 Canvas、五个策略的两种宽高关系、BigInt、数值转换顺序、结果复用、阈值、动态 Rect 父构造与 object/null 分支、Math 选择、可见区域完整 Proxy 轨迹、转换 hint、17 组内置 JS 加法 oracle、冻结点和不可构造性。

普通隔离区间没有引擎脚本执行；getter 配置有意调用用户保存的旧 TS strategy getter。真实设计分辨率和窗口适配分别保留 6/7 个已定位引擎函数：isCCObject、CallbackInfo.check、Eventify emit，Widget 的 dispatch/metrics/通知回调，以及窗口路径的 Director.root getter。验收先校准上一播放器在新包中的 18/19 个函数体和次数与上一批一致，再逐项核对去除本批方法后的剩余函数，不以匿名函数名白名单忽略未知执行。[完整验收、残留函数体与实现指纹](acceptance/native-2d-20261127/native-view-policy.json)

继续执行两种 View 协调、PAL Screen 和公开 Screen 配置，三种源方法覆写及普通源转换，另有 35 项运行时回归。真实 Windows 鼠标、输入/源/节点触摸、监听/事件、Scheduler/系统、定时器、Widget 与帧末维护保持；空场景 60 帧及后续 10 帧的 frame/gap 继续零脚本进入。五个 Windows Release 播放器重新构建，三种开关配置绘制一致，同一资源包普通 Release ON → OFF → ON 回退通过。类型检查、15 套/115 项 Jest 和 HTML5 构建重新执行；未改动的无 VM 核心继承上一批日志与指纹并标记未重跑。三个 C++ 改动文件按 native/.clang-format 与 clang-format 12.0.1 严格检查。

观测 bundle 仍只在测试副本中加入两个服务引用，偏移和观测哈希按实际插入后文本核对。历史无日志 0xC0000008 诊断启动失败继续未归因，不签收启动稳定性。诊断数据不用于声称 CPU、分配或 GC 提升；物理 Windows 触摸和其他平台未签收。

下一步接管 Eventify、Director.root getter 和 Widget 窗口通知，再完成剩余 View 方法、window.resize/DOM 与其他平台窗口服务。Settings、诊断/时钟、View/策略/源/缓存构造、初始向量和 Native Input 所有权继续迁移。完整 View、公开 Rect 构造、完整屏幕、完整输入、完整内部隐藏、W3、整帧及默认推广门禁仍未通过，EventDispatcher 保留，Director 默认仍关闭。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-view-policy.cjs <new-diagnostic-player.exe> <new-exported-data> <policy-on.json> ON
node native/tests/2d-poc/run-view-policy.cjs <new-diagnostic-player.exe> <new-exported-data> <policy-getter.json> ON --prototype-getter
node native/tests/2d-poc/run-view-policy.cjs <previous-diagnostic-player.exe> <new-exported-data> <policy-before.json> BEFORE
node native/tests/2d-poc/run-view-policy.cjs <disabled-player.exe> <new-exported-data> <policy-off.json> OFF
node native/tests/2d-poc/run-view-policy.cjs <new-diagnostic-player.exe> <old-exported-data> <policy-old.json> OLD
node native/tests/2d-poc/verify-view-policy.cjs <result-directory> docs/acceptance/native-2d-20261127/native-view-policy.json
```

## 第三十四批：窗口适配事件与 Widget 通知

### 方法、存储和导出边界

C++ 复用既有回调内核，为 View 专用的 Eventify 原型安装 on、once、off、hasEventListener、emit、removeAll、targetOff、clear、_registerOffCallback 九个方法；Director.root getter 也改为私有原生函数。它们按描述符快照选择安装，保留用户替换、getter、不可配置属性及原来的可枚举/可写属性，安装不读取继承的 descriptor.value。View 原型及构造关系保持，现有回调表对象身份不替换；本批不签收通用 Eventify 构造、所有 Eventify 目标或 View 回调表的私有 C++ 存储所有权。

Widget 薄壳的 init、add、remove、onResized、refreshWidgetOnResized、updateAlignment、updateOffsetsToStayPut、isAligning get/set、_nodesOrderDirty get/set，共十一个入口由 C++ 创建和执行。沿用既有 _installNativeWidgets 槽位，长度为 1 时接收 manager、visibleRect、View 和 PAL 引用；零参数仍执行原安装。旧播放器长度为 0，使用 widget-manager.legacy.ts 中保留的原算法；旧包在新播放器上继续使用原薄壳和零参数安装。不增加初始化入口、用户类型、内部类薄壳或智能指针，_widgetManager 的既有公开范围不扩大。

widget-manager.jsb.ts 只选择新/旧路径并交接引用，算法从新路径移除。兼容文件只把原块内算法放入接收相同引用的初始化函数，函数体逐字核对，jsb 仍按原规则读取全局对象。View 薄层只增加 Director/Eventify 原型及描述符元数据，_installPointerSources 长度仍为 7。没有修改 Web、原 View/Widget/Director/Eventify 实现、配置分支、导出或 CMake 源清单。

### 实际调用、通知与 Native 直达

Widget 箭头函数保留词法服务引用、忽略调用接收者的规则、固定参数个数、flags || 0 和各自的 void/原始 getter 返回值。metrics 先按原顺序读取 visibleRect.left.x、bottom.y、width、height，之后才选择实际全局 jsb.Director._widgetManager。init 先同步 metrics、调用实际安装，再分别读取 View.instance/on、manager.onResized、其 bind，最后登记 View 和 PAL 监听；不缓存会影响重入的属性读取。

实际 _widgetManager 身份仍为原生默认入口且参数属于支持的原生类型时，C++ 直接更新 WidgetManager/Widget/Node，避免再经原生函数的 VM 调用。用户 namespace、callee、访问器或不支持的私有 API 参数仍执行选中的入口。标志 setter 保留仅布尔值会改变原生状态的既有规则；脚本 getter 的原始返回值和异常不经过有损标量转换。

事件内核在选中真实 callback.call 之后，识别原生 Widget 箭头函数并直接执行；用户 .call 覆写继续实际调用。onResized 的原生 bind 结果按 V8 的真实 bound target 识别，它忽略绑定的 this/参数，沿用箭头函数语义；用户替换 onResized 或 bind 时执行其实际结果。没有把监听器换成额外包装，保留回调身份、一次性监听、移除、重入和调用中列表变更。未知用户调用先投影已有私有回调存储，保持其读取兼容视图的语义。

### 验收、GC 校准与剩余工作

Native/上一播放器/旧包/getter 组合执行 52 个调用区间，关闭和仅组件开启执行可比的 28 个区间。后两者保留原 TS Widget manager，原生薄壳专用测试不用于声称它们拥有相同的原生私有接口；公开事件、Root 行为与三配置绘制继续对照。新配置/getter/旧包各运行两个 VM。覆盖 21 个函数身份/长度、原始 Root 接收者和异常、事件原始值、once/移除/列表变更/异常标志、实际 callee/bind/注册顺序、Widget void/get/set、原始 Symbol/BigInt、零标志、不可构造性及循环引用。

普通配置所有具名区间没有引擎脚本执行。真实设计分辨率与窗口适配区间，上一播放器仍校准到上一批完全相同的 6/7 个函数体和执行次数，新播放器为零。getter 配置有意保留并执行用户保存的旧 TS emit，验收只允许该精确函数体，并按窗口适配执行两次、其他相应区间执行一次核对。[完整验收、指纹与校准记录](acceptance/native-2d-20261127/native-window-notify.json)

Native 借用事件方法的脱离目标/活动回调循环可以回收；旧 TS、旧包和关闭配置在同一夹具中仍保留该循环，单独校准，不把它混入共同结果断言。源码中 Pool.alloc 返回 _freePool[_nextAvail--] 而不清除槽位，与旧活动条目被全局池保留相符；此处为基于源码与保留现象的解释。Web 未改，本批只证明功能上的可回收性，不声称 GC 暂停或分配性能改善。

策略与可见区域、View 协调、PAL Screen 和公开 Screen 的普通/getter 配置、三种源方法覆写及普通源转换全部回归；另执行 35 项运行时回归，覆盖真实 Windows 鼠标、输入/节点触摸、监听/事件、Scheduler/系统、定时器、Widget、帧末维护及空场景 60 帧和后续 10 帧的 frame/gap。五个 Windows Release 播放器重新构建；三种开关配置绘制一致，同一资源包普通 Release ON → OFF → ON 回退通过。类型检查、15 套/115 项 Jest 与 HTML5 构建重新执行，四个 C++ 改动文件通过 native/.clang-format 与 clang-format 12.0.1。无 VM 核心未改，继承上一批日志和指纹并标记未重跑。

测试观测文本仍为插入两个引用的实际 bundle，偏移和观测哈希分别核对。历史无日志 0xC0000008 诊断启动失败仍未归因，不签收启动稳定性；没有 CPU、分配或 GC 暂停性能结论，也未签收物理 Windows 触摸或其他平台。

本批只签收具名的 View 事件/Root/Widget 通知方法体。原 Widget 模块的 Director INIT 监听闭包仍为 TS，通用 Eventify 构造/混入、View/策略构造与私有状态、其余 View API、window.resize/DOM 和其他平台窗口入口继续迁移。Settings、诊断/时钟、源/缓存构造、Native Input 所有权与其他设备/控件仍未完成。完整 Eventify、完整 View、完整窗口、完整输入、完整内部隐藏、W3、整帧及默认推广门禁保持未通过；EventDispatcher 保留，Director 默认仍关闭。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-window-notify.cjs <new-diagnostic-player.exe> <new-exported-data> <window-on.json> ON
node native/tests/2d-poc/run-window-notify.cjs <new-diagnostic-player.exe> <new-exported-data> <window-getter.json> ON --prototype-getter
node native/tests/2d-poc/run-window-notify.cjs <previous-diagnostic-player.exe> <new-exported-data> <window-before.json> BEFORE
node native/tests/2d-poc/run-window-notify.cjs <disabled-player.exe> <new-exported-data> <window-off.json> OFF
node native/tests/2d-poc/run-window-notify.cjs <new-diagnostic-player.exe> <old-exported-data> <window-old.json> OLD
node native/tests/2d-poc/verify-window-notify.cjs <result-directory> docs/acceptance/native-2d-20261127/native-window-notify.json
```


## 第三十五批：通用 Eventify 工厂与派生构造

### 原生职责和公开边界

Native 构建将既有玩家公开 Eventify 工厂绑定到 jsb.Eventify，类创建、混入与派生构造算法在 NativeCallbackTarget.cpp 执行，未导出 Eventified 实现类或回调存储类型。沿用 _installPointerSources 元数据槽位，长度升级为 8，接受 CallbacksInvoker.prototype 及描述符快照；其余 PAL、Screen、View 和输入薄壳只追加该协议版本。初始化结束仍删除原槽位，没有新建私有初始化入口。

eventify.jsb.ts 只交接元数据、转出原类型并选择新旧工厂。eventify.legacy.ts 与原 eventify.ts 逐字核对，新包遇到旧播放器、旧包遇到新播放器及关闭配置继续执行原路径。cc.config.json 仅增加 Native 的 Eventify 覆盖；Web 和原 TS Eventify/CallbacksInvoker 实现保持不变。C++ 不增加智能指针，沿用原生文件组织及 native/.clang-format，以 CI 同版 clang-format 12.0.1 校验五个改动文件。

### 类、方法与实际求值

每次 Eventify 调用创建独立的 Eventified 类及 once、targetOff 方法，保留方法不可构造、类的 prototype/name/length 属性、静态与实例原型链。另外七个方法仍复制真实 CallbacksInvoker 原型描述符，保持方法共享身份；已有基类成员按原 in 判断跳过，符号与访问器继续按描述符复制。新方法仅在函数目标上持有 VM 私有标签，没有将每个新类/函数放入全局强根。

工厂仍按实际顺序读取 Object.getOwnPropertyNames、返回值.concat、Object.getOwnPropertySymbols，循环每次重新读取 length，再进行关系比较、属性键转换、in、getOwnPropertyDescriptor/defineProperty。用户替换这些操作时执行其实际函数，保留原始接收者、Symbol/BigInt、异常和重复转换次数；原生实现不执行拼接脚本或 eval。

派生构造读取动态 superclass，传递原 newTarget，并按实际 rest-array 迭代器展开参数。用户 getter 即使返回原生内建迭代器，也使用实时迭代，保留读取元素时缩短 length 的行为。类字段赋值采用严格赋值，用户继承 setter、父构造返回的 Proxy、冻结对象及原异常继续生效。createMap(true) 的实际 Object.create(null)、点/斜杠字段写入再删除在 C++ 执行；用户替换 Object.create 的返回对象及 Proxy trap 顺序不变。

### 默认存储与回收

默认内建 Object.create 且字段赋值无需用户 setter/Proxy 时，新表在赋值前标记为私有存储，再交给现有 owner 存储，不重复分配替代表。继承 Native EventTarget 时复用既有 owner cell 并切换到派生类新表。用户 setter、显式不可配置/不可枚举的自有字段、Proxy 接收者、自定义 create 返回值不接管，保留真实写入及表身份。夹具在首次访问兼容表之前直接观测 fresh 与 nativeSuper 的 privateTable；同时验证用户 setter/custom 路径 owned 为 false，避免通过先读取投影造成所有权假通过。

新建类、独立 once 方法、实例和活动监听器组成的循环在 Native 配置可整体回收；同夹具旧包/旧播放器/OFF 仍保留该循环，作为单独校准。源码 Pool.alloc 的已分配槽位保留与此现象相符，此处是基于源码的解释；不声称分配、GC 暂停或 CPU 性能提升。

### 验收和未完成门禁

六种组合为 Native、getter、上一播放器、新播放器旧包、关闭与仅组件开启。普通配置 47 个具名区间、getter 配置 46 个；Native/getter/旧包各执行两个 VM。覆盖独立/共享方法身份、类及 null 基类、非法继承、动态父构造/接收者/newTarget、继承成员、符号/描述符、反射求值、严格字段、真实迭代器、事件原始值、表投影和循环回收。

Native/getter 的具名区间中，除专门校准的直接 invokerConstruct 外没有引擎脚本执行；该残留精确核对为 CallbacksInvoker 构造及 createMap 各一次，与上一播放器的函数体一致。工厂、派生类构造和混入方法体已下沉，不代表实际选中的任意引擎基类构造也已下沉：System、View 等自身状态初始化、CallbacksInvoker 构造和模块池初始化须独立迁移。完整 Eventify 门禁保持未通过。[完整验收和指纹](acceptance/native-2d-20261127/native-eventify.json)

窗口通知、策略/可见区域、View 协调、PAL Screen、公开 Screen 普通/getter 配置及三种源覆写回归。节点信号 once 移除仍经过原有 JSB 包装，其中四次 globalCallbacksInvoker.emit 现在是原生函数，计数器将它们计为四次 API 进入：该场景 once 计数从 12 变为 16，订阅时仍为 10，空监听/移除/完成后仍为 0，精确回调顺序不变。UI 布局的两个 once 信号同理从 6 变为 8，空监听/完成/无效目标仍为 0。该包装尚未迁移，不能声称此场景已消除引擎脚本或回桥开销。窗口 getter 现在通过用户函数转发到已原生化的 emit，保留实际用户覆写的执行；上一批有意保存旧 TS emit 的校准仍留在原记录，新批不再假定同名方法仍为 TS。35 项输入/事件/节点/Scheduler/系统/定时器/Widget/帧末与空场景 60 帧及后续 10 帧回归、三配置 Camera/Canvas/渲染像素对照、普通 Release ON → OFF → ON 同资源回退通过。Windows 五个 Release 播放器重新构建，类型检查、15 套/115 项 Jest、HTML5 构建和五个 C++ 文件格式检查通过。无 VM 核心未改，继承上一批日志并显式标记未重跑。

测试仅在 bundle 副本插入两个服务引用，按实际观测文本核对哈希、偏移和残留函数体。历史无日志 0xC0000008 诊断启动失败仍未归因，不签收启动稳定性；物理 Windows 触摸及其他平台未验收。

下一步迁移 CallbacksInvoker/事件模块初始化及实际引擎基类构造，再接剩余 View API、Widget 原模块 INIT 闭包、window.resize/DOM、Settings、诊断/时钟和输入源/缓存所有权。完整事件、窗口、输入、内部隐藏、W3、整帧与默认推广门禁保持未通过；EventDispatcher 保留，Director 默认仍关闭。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-eventify.cjs <new-diagnostic-player.exe> <new-exported-data> <eventify-on.json> ON
node native/tests/2d-poc/run-eventify.cjs <new-diagnostic-player.exe> <new-exported-data> <eventify-getter.json> ON --prototype-getter
node native/tests/2d-poc/run-eventify.cjs <previous-diagnostic-player.exe> <new-exported-data> <eventify-before.json> BEFORE
node native/tests/2d-poc/run-eventify.cjs <disabled-player.exe> <new-exported-data> <eventify-off.json> OFF
node native/tests/2d-poc/run-eventify.cjs <new-diagnostic-player.exe> <old-exported-data> <eventify-old.json> OLD
node native/tests/2d-poc/verify-eventify.cjs <result-directory> docs/acceptance/native-2d-20261127/native-eventify.json
```


## 第三十六批：内部 CallbacksInvoker 构造

### 模块接口和薄层边界

CallbacksInvoker 源码标记为 engineInternal，经 core/internal-index.ts 转出。本批保留该既有内部模块接口，不新增 jsb.CallbacksInvoker、jsb.CallbackList、jsb.CallbackInfo 或任何玩家类/初始化入口。构造器由私有 C++ 回调内核创建，通过既有 _installPointerSources 的 callbacks-invoker 元数据交接返回给模块；协议长度为 9，最后仍删除初始化槽位。此前记录中对该直接构造的观测不表示把内部类型提升为玩家公开类型。

callbacks-invoker.jsb.ts 只交换原构造器/原型/描述符、选择兼容路径并导出原模块类型。callbacks-invoker.legacy.ts 与原文件逐字核对，cc.config.json 只增加 Native 覆盖。CallbackList、ICallbackTable 和原内部索引保持原接口；旧播放器、旧包与关闭配置继续回退。Eventify、窗口和输入薄层只追加协议版本，Web、原 TS 文件和公开导出清单未改。C++ 新改动三个文件按 native/.clang-format 与 clang-format 12.0.1 校验，没有新增智能指针。

### 构造、原型和字段初始化

C++ 创建不允许普通调用的基类构造函数，保留 CallbacksInvoker 的 name、length、只读 prototype 与静态原型链。模块继续使用同一个原型对象；仅当 constructor 描述符仍为原构造器、可配置且为数据属性时替换其值，保留描述符属性。用户 constructor 访问器/替换值保持原样，安装不探测 getter，也不读取 Object.prototype 上的 descriptor.value。

V8 按真实 newTarget 创建接收者，保留其 prototype getter 的时机、原异常和原型为原始值时的内建回退。CallbacksInvoker 是基类构造，不展开传入参数，不读取参数数组的迭代器。实际发布 bundle 先执行 _callbackTable = createMap(true)，再执行 _offCallback = undefined；C++ 按该编译产物顺序进行严格赋值，派生类实例保持 instanceof 与原型身份。

默认两个字段均可直接赋值时，实例使用 C++ 私有回调存储。用户 callback-table setter、off-hook setter、Proxy 原型或自定义 Object.create 继续使用普通表并执行真实操作。特别是 _offCallback setter 可以读取 _callbackTable 的数据描述符、登记回调并保留该表；在它执行前不会把表换成私有访问器或隐藏已有数据。用户原始 Symbol/BigInt、Object.create 的实际返回对象、点/斜杠写入与删除、只读字段和 setter 异常保持。

通过现有初始化槽位刻意保存的旧构造器保持可调用，其原型与新模块构造器共享，原 TS 方法体未改写。该逃逸别名用于兼容校准，不用于宣称所有历史函数引用都已变成原生。

### 验收和剩余工作

构造专用夹具比较 Native、getter、上一播放器、旧包、关闭及仅组件开启。Native/getter 各 23 个具名调用区间，其余各 22 个；Native/getter/旧包各两次 VM。覆盖字段形状、内部 namespace 未导出、同一原型与构造器属性、newTarget 求值与原型回退、派生类、两个字段的 setter/原异常、只读/Proxy 原型、自定义 create、忽略参数迭代器、事件原始值/once/off、Eventify 继承组合及循环回收。

Native/getter 默认构造和调用区间均无引擎脚本执行，唯独专门调用保存的旧构造器时，精确观测到原 CallbacksInvoker 与 createMap 各一次，并与上一播放器相同 bundle 的构造函数体核对。上一播放器使用原 TS 构造而共享原生方法，默认表不属于私有存储，但活动循环仍可由原生方法释放；旧包/OFF 的原 TS 方法路径继续保留测试循环，单独校准。[完整验收、指纹与残留函数体](acceptance/native-2d-20261128/native-invoker.json)

Eventify 六组合的 47/46 个区间复测，新配置/getter 的 invokerConstruct 残留也消除，所有具名区间均无引擎脚本执行。窗口通知、策略/可见区域、View 协调、PAL Screen 与公开 Screen 普通/getter、三种源方法覆写及源转换继续回归。35 项运行时回归、三配置 Camera/Canvas/渲染绘制、普通 Release ON → OFF → ON 同资源回退、类型检查、15 套/115 项 Jest、HTML5 构建和 C++ 格式检查通过，五个 Release 播放器按最终代码构建。节点/布局 once 移除包装仍为原 JSB，保留上一批已校准的 16/8 API 进入计数，不将方法原生化等同于完整包装已迁移。

无 VM 核心未改，继承上一批日志并标记未重跑；观测 bundle 的两个引用插入仅用于测试副本，按实际文本校验偏移与哈希。历史无日志 0xC0000008 启动失败仍未归因；不签收启动稳定性、性能改善、物理 Windows 触摸或其他平台/脚本后端。

CallbackInfo/CallbackList/Pool 的原模块初始化仍为 TS，其他实际引擎基类构造、View/策略自身状态、Widget 模块 INIT 闭包、其余 View/窗口 DOM、Settings、诊断/时钟和输入源/缓存/Input 所有权继续迁移。完整 Eventify/事件、窗口、输入、内部隐藏、W3、整帧与默认推广门禁保持未通过，EventDispatcher 保留，Director 默认仍关闭。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-invoker.cjs <new-diagnostic-player.exe> <new-exported-data> <invoker-on.json> ON
node native/tests/2d-poc/run-invoker.cjs <new-diagnostic-player.exe> <new-exported-data> <invoker-getter.json> ON --prototype-getter
node native/tests/2d-poc/run-invoker.cjs <previous-diagnostic-player.exe> <new-exported-data> <invoker-before.json> BEFORE
node native/tests/2d-poc/run-invoker.cjs <disabled-player.exe> <new-exported-data> <invoker-off.json> OFF
node native/tests/2d-poc/run-invoker.cjs <new-diagnostic-player.exe> <old-exported-data> <invoker-old.json> OLD
node native/tests/2d-poc/verify-invoker.cjs <result-directory> docs/acceptance/native-2d-20261128/native-invoker.json
```


## 第三十七批：指针派发器服务薄层

### 本批职责与 Node 派发的依赖

Node once 回调的移除辅助函数最终会通知 NodeEventProcessor.callbacksInvoker，再调用 2D 指针派发器的登记/移除和错误恢复包装。这些包装原在 cocos/2d/event/index.jsb.ts 执行，阻碍 Node 回调链完整原生化。本批先接管该依赖：七个 add/remove/mark/recover/flush/sort/dispatch 方法、五个深度/脏标志/列表 getter，以及私有优先级、鼠标/触摸、自定义取消、ID 和节点派发适配方法体迁至 C++。

薄层只交接 source、NodeEventProcessor、EventTouch 和取消类型。既有 _installPointerDispatcher 长度为 2 时接收元数据；旧的函数式安装继续有效，没有新增初始化槽位、内部派发器类导出或玩家 API。index.legacy.ts 仅把原块放入初始化函数，原算法体逐字核对。原 TS 指针派发器和 Web 未改。C++ 原生登记表、排序/深度/延迟增删仍为原核心实现；本批替换外围服务适配。Cpp 文件预先按 native/.clang-format 整理，纯格式提交 b22a322dcf；三个功能改动文件均用 clang-format 12.0.1 校验。

### 实际调用与异常恢复

箭头函数继续忽略接收者，只有 add/remove/dispatch 消费首参数，其他方法和 getter 忽略调用参数。void 方法保留 undefined，dispatch 和 getter 保留实际命令返回值，包括 Symbol/BigInt。每次操作仍在原调用位置读取全局 jsb、Director 和实际 _pointerDispatcher；用户 namespace、callee、访问器、Proxy 或替换函数继续实际执行。原始值 namespace/callee 的严格 getter 和函数接收者不被装箱替换。

实际命令仍是默认原生入口时，C++ 直接执行登记表操作，避免再经 JSB 调用。通用回调内核在读取真实 callback.call 后识别原生服务函数：标准 call 直接执行 C++，用户 call getter/替换值保持实际调用与参数顺序。函数仅持 VM 私有操作标签，没有新增按函数保存的全局强根；移除 getter 后的函数/owner 循环可回收。

命令在 NativeEventScope 中保持 caller 嵌套和错误恢复，原始异常在 VM 中转交，不经有损 se::Value 标量转换。初始化继续先复制旧列表、移除旧订阅、安装适配、绑定输入路由、定义 getter、重新订阅，再通过实际迭代器登记快照。for-of 的 body 失败执行 iterator.return；即使 return 再抛出错误，保留原始 body 异常。默认、getter、原始值接收者和关闭顺序已与旧路径及实际 JS for-of 校准。

### 验收和计数边界

Native/getter 各 52 个具名区间，上一播放器和新播放器旧包各 50 个；Native/getter/旧包各两次 VM。覆盖 12 个函数身份/名字/长度/不可构造性、真实全局/命令选择、参数与 void、原始返回值和异常、严格原始值接收者、caller 恢复、注册回调的 call 覆写、真实登记表身份/脏标志/列表/排序/恢复/空派发、初始化迭代器关闭及移除 getter 的循环回收。

Native/getter 的所有具名区间均无引擎脚本执行。真实登记、列表、恢复、空派发和注册回调区间，上一播放器各仍执行原 command、内部 lambda 和箭头/getter 共三个函数体，均一次；新路径为零。观测偏移按测试副本插入 source 与 callbacks 两个引用后的文本校验。[完整验收、旧函数体与指纹](acceptance/native-2d-20261128/native-pointer-facade.json)

关闭和仅组件开启保留原 TS 派发器，其内部字段为普通属性，不能用原生薄层的 getter/私有命令测试冒充同一接口。这两种配置另比较八个通用登记、移除、排序、恢复和空派发区间，结果一致；同时执行三配置绘制对照和普通 Release 同资源 ON → OFF → ON 回退。

节点信号的订阅阶段 API 进入仍为 10，四个 once 回调由 16 降为 8；布局两个 once 回调由 8 降为 4，去掉了默认服务通知的 call/命令回桥。空监听、移除/完成后及无效目标仍为零，精确回调顺序保持。这是具名回桥计数结果，不是 CPU、分配或 GC 暂停的性能结论；Node dispatch 闭包自身仍执行 TS。

35 项运行时回归、Invoker/Eventify 普通/getter、窗口/策略/View/PAL/Screen 普通/getter、三种源方法覆写和源转换、三配置 Camera/Canvas/渲染绘制、普通 Release 回退、类型检查、15 套/115 项 Jest、HTML5 构建及 C++ 格式检查通过。五个 Release 播放器按最终代码构建，空场景 60 帧及后续 10 帧的 frame/gap 仍为零 API 进入、零实际 JS。无 VM 核心未改，继承前批日志并标记未重跑。

下一步把 NodeEventProcessor 的监听登记、adapter/dispatch 闭包、有效性/once 移除辅助函数与构造交给 C++，再继续源/Input 所有权。模块池初始化、实际引擎基类、View/窗口/DOM、Widget INIT、Settings、时钟/诊断及其他设备/控件仍待迁移。历史无日志 0xC0000008 启动失败未归因，不签收启动稳定性；物理 Windows 触摸及其他平台未验证。完整输入、内部隐藏、W3、整帧和默认推广门禁保持未通过，旧私有命令继续供兼容路径使用，EventDispatcher 保留。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-pointer-facade.cjs <new-diagnostic-player.exe> <new-exported-data> <pointer-facade-on.json> ON
node native/tests/2d-poc/run-pointer-facade.cjs <new-diagnostic-player.exe> <new-exported-data> <pointer-facade-getter.json> ON --prototype-getter
node native/tests/2d-poc/run-pointer-facade.cjs <previous-diagnostic-player.exe> <new-exported-data> <pointer-facade-before.json> BEFORE
node native/tests/2d-poc/run-pointer-facade.cjs <disabled-player.exe> <new-exported-data> <pointer-facade-off.json> OFF
node native/tests/2d-poc/run-pointer-facade.cjs <new-diagnostic-player.exe> <old-exported-data> <pointer-facade-old.json> OLD
node native/tests/2d-poc/verify-pointer-facade.cjs <result-directory> docs/acceptance/native-2d-20261128/native-pointer-facade.json
```

## 第三十八批：NodeEventProcessor 监听与回调派发

### 职责和薄壳边界

C++ 接管监听相关的十四个原型入口：on、once、off、emit、dispatchEvent、hasEventListener、targetOff、node getter，以及触摸/鼠标类型判断、监听查询和登记通知辅助方法。捕获与冒泡各五个 adapter 方法、逐监听器 dispatch 函数、once 移除通知、目标有效性判断、早期监听迁移也由私有原生绑定执行。底层监听表、捕获/目标/冒泡和派发中增删仍使用已有 C++ NodeEventProcessor 核心。

JSB 仅交接事件原型、内部 processor 和原型描述符，再登记触摸派发元数据。沿用 _installEventPrototype 初始化槽位，长度 4 标识新协议，旧的一至三个参数仍有效；旧播放器使用 legacy 文件中的原算法块，逐字核对正文。未导出 NodeEventProcessor 或新增玩家类型/内部绑定入口。未改 Web、C++ 核心、公开 Node 薄壳、导出清单或构建配置；没有新增智能指针或 C++ 序列化。

原型替换保留属性标志、方法名字、参数长度及函数/类方法的可构造性。描述符改变或用户 getter 不被初始化探测，也不被强制覆盖。七个默认 Node 私有 API 的身份在原生注册结束时保存，调用时仍先选择真实 callee，再计算 node、String 和身份参数；初始化前替换这些 API 也会实际执行。读取真实 callback.apply 后，只有默认 apply 直接调用 C++ 或选中的用户回调，用户 getter/替换函数仍收到原接收者、五参数数组和原始异常。

### 对象引用和参数交付

每个 adapter、dispatch 函数携带 V8 私有数据，processor 私有字段持有捕获/冒泡 pair；没有按监听器保存的全局强根。所属 Node 既有监听引用表负责存活，脱离的 Node、callback、adapter 循环可共同回收；VM 清理释放单例元数据和私有 key。目标销毁后跳过调用并解除监听，once 仍在实际用户回调前移除，派发中重入、异常恢复和传播停止沿用既有核心与 NativeEventScope。

emit 的五参数通过现有 rawScriptArguments 通道交给脚本监听器，避免先经 se::Value 标量转换丢失 Symbol 或大 BigInt。原生监听器仍保留原标量投影。新路径验证原值身份；上一播放器及旧包的有损转换作为旧行为单独记录，不能把该差异写成全值一致。原生 Director 关闭时使用原 TS 处理器，其通用事件路径也保留原值。

C++ 文件遵循 native/.clang-format，使用 clang-format 12.0.1。前置纯格式提交 84f7a02b36 与运行时改动分开；本批四个功能改动文件再次格式检查。

### 验收范围

新路径、getter、上一播放器和旧包各比较 43 个具名调用区间；新路径/getter/旧包各运行两次 VM。新路径/getter 的全部具名区间均无引擎 JS 函数执行，用户脚本仍按需调用。覆盖登记、去重、once、移除、has、targetOff、五参数/raw 值、真实 apply、原始异常、失效目标、捕获/冒泡、两套 adapter 的词法接收者、callee 与 String 求值顺序、早期监听迁移、指针类型及循环回收。关闭/仅组件开启另跑通用事件子集，没有将无观测区间当成零脚本证明。[完整验收、残留函数体和源码指纹](acceptance/native-2d-20261128/native-node-processor.json)

节点属性信号订阅阶段的 API 进入由 10 降到 5，四个 once 回调由 8 降到 4；布局两个 once 回调由 4 降到 2。空监听、移除后、完成后及失效目标保持零，回调顺序不变。这是 API 回桥计数，不代表 CPU、分配或 GC 暂停改善。

35 项运行时回归、源方法三种覆写/源转换、指针服务/Invoker/Eventify 普通与 getter、窗口/策略/View/PAL/Screen 普通与 getter、三配置 Camera/Canvas/渲染、普通 Release 同资源 ON → OFF → ON、类型检查、15 套/115 项 Jest、HTML5 构建和 C++ 格式检查通过。空场景 60 帧及后续 10 帧的 frame/gap API 进入和实际 JS 均为零。五个 Release 播放器按最终代码构建。无 VM 核心未改，日志继承前批并明确未重跑。

本批仅接管监听和回调适配。公开 Node 的事件 API 包装仍为 TS，processor 构造、其他共享方法和源/Input 所有权继续推进。池初始化、实际引擎基类、View/窗口/DOM、Widget INIT、Settings、时钟/诊断和其他设备/控件仍待迁移。历史无日志 0xC0000008 启动失败未归因，物理触摸、其他平台/脚本后端未验证。完整输入、内部隐藏、W3、整帧和默认推广门禁保持未通过，EventDispatcher 保留。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-node-processor.cjs <new-diagnostic-player.exe> <new-exported-data> <node-processor-on.json> ON
node native/tests/2d-poc/run-node-processor.cjs <new-diagnostic-player.exe> <new-exported-data> <node-processor-getter.json> ON --prototype-getter
node native/tests/2d-poc/run-node-processor.cjs <previous-diagnostic-player.exe> <new-exported-data> <node-processor-before.json> BEFORE
node native/tests/2d-poc/run-node-processor.cjs <disabled-player.exe> <new-exported-data> <node-processor-off.json> OFF
node native/tests/2d-poc/run-node-processor.cjs <new-diagnostic-player.exe> <old-exported-data> <node-processor-old.json> OLD
node native/tests/2d-poc/run-node-processor-regressions.cjs <result-directory>
node native/tests/2d-poc/verify-node-processor.cjs <result-directory> docs/acceptance/native-2d-20261128/native-node-processor.json
```

## 第三十九批：公开 Node 事件 API 与掩码维护

### 原生职责与元数据交接

on、off、once、emit、dispatchEvent、hasEventListener、targetOff 七个既有公开 API 的函数体迁至 C++。原 JSB 的 enableNativeNodeEvent、信号登记掩码、transform/active 掩码设置与清理也在原生绑定执行。_eventMask 的 get/set 由 C++ 适配现有共享 Uint32Array，沿用同一原生状态，不新增另一份事件掩码。

JSB 在原事件 API 安装处仅选择新/旧路径和交接 Node 原型，后续通过既有 shell 初始化补充掩码描述符。_installNativeShell 的长度 2 标识可选元数据协议，原一参数调用仍有效。没有新增初始化槽位、玩家 API 或内部类型导出。legacy 文件只把原事件安装块放进函数，正文仅忽略原块空白行的行尾空格后逐字核对；Node 薄壳的其他运行逻辑和 Web 实现未改。

原 scene 绑定通过 C++ 函数指针交接六个既有信号登记函数；默认路径选择真实方法后，身份相同且 Node 有效时直接调用，用户替换方法实际执行。没有在脚本层暴露登记器或监听器类型。掩码访问器仅在实际描述符仍与交接快照一致时替换；用户 getter 不被初始化探测或覆盖。默认掩码访问直接操作共享视图，其他属性/访问器按实际接收者调用。

C++ 遵循 native/.clang-format 及相邻 Native 写法，使用 clang-format 12.0.1。shell 和 scene 两个文件的历史格式差异先独立提交 47132f163d，六个功能文件再次格式检查。未改 C++ 核心、序列化、公开导出和构建配置，没有新增智能指针。

### 调用语义和计数边界

on/off 的缺省 capture 为 false，once 保留 undefined。emit 固定转交 type 和五个参数并忽略额外参数；除 hasEventListener 返回实际查询值外，其他 API 保持 undefined。用户 processor getter/方法每次在原位置重新读取，off 在调用后重新取得 processor 并查询；targetOff 按 transform、active 顺序短路查询和清理。原始 Symbol、任意精度 BigInt、用户返回值及异常身份保留。

信号登记先更新必要的事件掩码，再检查登记位、选择真实方法、调用方法，最后重新读取登记掩码执行复合赋值。用户登记函数同步修改该字段时，其修改不会被旧快照覆盖。Number 位运算保留 BigInt 混用抛 TypeError 的行为。

专用夹具的六组合各 35 个具名区间；新路径/getter/旧包各两次 VM，覆盖九个方法/访问器的名字和长度、登记与去重、once/移除、捕获/冒泡、六种信号、掩码清理、实际 processor/getter/登记函数顺序、原始值/异常和脱离节点循环回收。新路径/getter 的全部区间均无引擎 JS。上一播放器的 on 执行 enableNativeNodeEvent 与包装各一次，emit/off 各一个包装函数；首次 transform 登记还执行 get/set，targetOff 区间仍执行掩码 get 四次、set 两次，新路径消除这些函数体。[完整验收、残留函数体和指纹](acceptance/native-2d-20261128/native-node-events-api.json)

**先建立了现有懒加载视图，再测量本批方法。** 原生新建 Node 第一次访问 processor/UI/math 视图时仍可能执行 TS 初始化，本批不签收这条首次访问链路或 processor 构造。公开 API 函数体与掩码访问器门禁通过，完整公开事件 API 和懒加载视图门禁仍未通过。不得将具名区间零引擎 JS 写成所有 Node 事件操作已完整原生化。

35 项运行时回归、processor/Invoker/Eventify/指针服务普通与 getter、窗口/策略/View/PAL/Screen 普通与 getter、源方法三种覆写及源转换、三配置 Camera/Canvas/渲染、普通 Release 同资源 ON → OFF → ON、类型检查、15 套/115 项 Jest、HTML5 构建和六文件 C++ 格式检查通过。五个 Release 播放器按最终代码构建。节点属性信号仍为订阅 5、once 4 次 API 进入，布局 once 仍为 2；空监听、移除/完成后及失效目标保持零。空场景 60 帧和后续 10 帧的 frame/gap 仍为零 API 进入、零实际 JS。无 VM 核心未改，日志继承前批且明确未重跑；没有据此签收 CPU、分配或 GC 性能改善。

下一步接管 processor 构造和 Node 首次懒加载所需状态，再迁移剩余 processor 方法及源/Input 所有权。池初始化、实际引擎基类、View/窗口/DOM、Widget INIT、Settings、时钟/诊断和其他设备/控件继续实施。历史无日志 0xC0000008 启动失败未归因，物理触摸及其他平台/脚本后端未验证。完整输入、内部隐藏、W3、整帧和默认推广门禁保持未通过，EventDispatcher 保留。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-node-events-api.cjs <new-diagnostic-player.exe> <new-exported-data> <node-events-api-on.json> ON
node native/tests/2d-poc/run-node-events-api.cjs <new-diagnostic-player.exe> <new-exported-data> <node-events-api-getter.json> ON --prototype-getter
node native/tests/2d-poc/run-node-events-api.cjs <previous-diagnostic-player.exe> <new-exported-data> <node-events-api-before.json> BEFORE
node native/tests/2d-poc/run-node-events-api.cjs <disabled-player.exe> <new-exported-data> <node-events-api-off.json> OFF
node native/tests/2d-poc/run-node-events-api.cjs <new-diagnostic-player.exe> <old-exported-data> <node-events-api-old.json> OLD
node native/tests/2d-poc/run-node-events-api-regressions.cjs <result-directory>
node native/tests/2d-poc/verify-node-events-api.cjs <result-directory> docs/acceptance/native-2d-20261128/native-node-events-api.json
```

## 第四十批：processor 构造与 Node 首次视图初始化

### Native 私有初始化服务

新增 NativeNodeRuntime 私有绑定服务，接管 Native processor 构造、Node 的 _ctor、十个运行时懒加载字段、UI 属性数据、Vec3/Quat 构造、双精度变换坐标视图和四个共享缓冲视图。processor 的 isEnabled、setEnabled、reattach、destroy、maskList 访问器及 Node 的 children 视图包装也由 C++ 执行。原生 Node、事件处理器、共享内存和变换状态继续是既有 C++ 对象，没有新增第二份节点、组件或变换权威状态。

脚本 new Node 原来立即执行 _ctor 并建立视图，本批保持这个时机；C++ 新建 Node 的脚本包装仍先装懒加载 getter，第一次访问再建立视图。首次访问先把十个字段换成普通 null 占位，再构造 processor、登记私有引用、建立 UI 和数学视图、共享视图，最后保存可销毁访问器的描述符。同步重入和中途抛错保留已经发生的写入，不把失败后的部分状态错误地视为尚未初始化。

JSB 只传共享原型/构造器、ValueType、既有 namespace 和属性描述符，选择 Native 或 legacy 路径。_installNativeShell 的长度 3 标识本协议；沿用同一初始化入口，返回内部 processor、Node ctor 和 getter 元数据，原一/二参数协议及长度 2 播放器继续兼容。原 class、输入状态适配、两个初始化函数、_ctor 和 getter 循环移到 legacy 工厂，AST 核对正文，仅规范空白行尾空格。未为 NativeNodeRuntime、NodeEventProcessor 或 NodeUIProperties 新增脚本导出、公开声明或绑定入口。

CMake 只增加私有服务源文件/头文件及与既有绑定相同的编译定义。Web、共享 NodeEventProcessor/NodeUIProperties/变换源、C++ 核心与公开导出清单未改。Cpp 不做序列化，没有新增智能指针。C++ 按 native/.clang-format 和 clang-format 12.0.1 校验八个文件；触摸绑定的历史格式差异独立提交 5c391c6070。

### 构造、视图和引用语义

内部 processor 仍沿共享 prototype 继承，拥有相同字段及顺序。C++ construct trap 保留动态 super、newTarget.prototype 的一次求值、类调用限制及原型字段 setter。默认共享构造和空 ValueType 构造直接初始化；用户替换父构造器时实际调用。Vec3/Quat 保留原实例原型，位置/旋转/缩放视图共享现有 Float64Array 缓冲区，写入保留 TypedArray 数值转换和对象身份。字段复制仍忽略 falsy 输入，按真实坐标迭代器逐项读写。

mouse/touch 绑定、输入启停、mask 修订查询、shared/transform buffer、remember/release 和 children 方法先选择真实 callee。十五个固定 Native 默认方法按注册身份直接调用 C++，用户替换函数/getter 仍执行。maskList 仍是按输入顺序修订号缓存的兼容视图：先读取真实修订查询，再在修订变化时取得当前 mask 数组，setter 先保存值再刷新修订号；命中测试继续查询 C++ 活跃祖先链。

Object.defineProperty、Array.forEach、Array 迭代器和坐标索引转换保持实际选择与求值顺序。默认占位、访问器和坐标定义由 C++ 完成；用户替换定义器/迭代器仍收到真实对象、参数和闭包。tuple 解构正常结束会关闭迭代器，body 异常保留原始异常优先级，next/done/return getter 或调用抛出的 Symbol 不被替换成绑定错误。forEach 提供的对象索引在每次坐标读取时按 default hint 重新转换。

全局仅保留固定 Native 方法、共享元数据和单例 getter；每个 Node 的 mask/向量/坐标闭包通过 V8 私有数据关联，不增加按实例的全局强根。共享变换缓冲沿用现有显式引用计数，保留的 Vec3/Quat 可以在 Node 销毁后继续读取；脱离的 Node、processor 和视图循环可共同回收。VM 清理释放方法表、构造元数据和私有 key，重启后重新安装。

### 首次访问验收与剩余门禁

新路径、getter、上一播放器和旧包各 36 个具名区间，新路径/getter/旧包各两次 VM。实际测量脚本 new Node、原生 Node 包装及其第一次 processor 访问，随后检查 UI/数学/共享视图、启停、直接构造、用户父构造器、字段异常、实际定义器/forEach、IteratorClose、动态坐标索引、部分初始化和销毁/GC；没有预先暖好被测 Node 的视图。新路径/getter 全部区间均无引擎 JS 函数执行。上一播放器与旧包仍执行原 ctor、getter、初始化函数和 Vec3/Quat 构造，按真实函数体及 bundle 指纹校准。[完整验收、残留函数体和指纹](acceptance/native-2d-20261128/native-node-runtime.json)

关闭和仅组件开启比较 19 个通用区间。它们沿用普通 Vec3 数据字段，本批未把原生变换访问器的稳定身份或 TypedArray 行为强加给关闭路径；两组同时验证实例/字段、缓冲布局、构造/父类、启停、保留值和循环回收。六组循环回收均通过。

35 项运行时回归，Node API/processor/Invoker/Eventify/指针服务普通及 getter，窗口/策略/View/PAL/Screen 普通及 getter，三种源覆写和源转换，三配置 Camera/Canvas/渲染，普通 Release 同资源 ON → OFF → ON，类型检查、15 套/115 项 Jest、HTML5 和八文件 C++ 格式检查通过。原构造内存单测继续针对 legacy 分支核对 layer/flags/opacity 等共享字节；新 Native 路径另以真实播放器验证。五个 Release 播放器按最终代码构建。节点信号仍为订阅 5、once 4，布局 once 为 2；空监听/移除/完成后与失效目标为零。空场景 60 帧和后续 10 帧的 frame/gap API 进入和实际 JS 仍为零。无 VM 核心未改，原日志继承前批且明确未重跑。

本批初始化中仍使用 Native V8 intrinsics，不据此声称首次初始化零 API 进入、CPU/分配/GC 或启动性能改善。公开 Node 的其他 API/属性包装、UIProperties 行为、通用 Vec3/Quat 方法、Scene ctor 和余下 processor 方法继续迁移；克隆/序列化恢复仍经过原 JSB/TS 边界，C++ 不承担序列化。完整公开事件 API、场景、输入、内部隐藏、W3、整帧和默认推广门禁保持未通过。池初始化、View/窗口/DOM、Widget INIT、Settings、时钟/诊断、源/Input 所有权与其他设备/控件继续实施。历史无日志 0xC0000008 启动失败未归因，物理触摸和其他平台/脚本后端未验证，EventDispatcher 保留。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-node-runtime.cjs <new-diagnostic-player.exe> <new-exported-data> <node-runtime-on.json> ON
node native/tests/2d-poc/run-node-runtime.cjs <new-diagnostic-player.exe> <new-exported-data> <node-runtime-getter.json> ON --prototype-getter
node native/tests/2d-poc/run-node-runtime.cjs <previous-diagnostic-player.exe> <new-exported-data> <node-runtime-before.json> BEFORE
node native/tests/2d-poc/run-node-runtime.cjs <disabled-player.exe> <new-exported-data> <node-runtime-off.json> OFF
node native/tests/2d-poc/run-node-runtime.cjs <new-diagnostic-player.exe> <old-exported-data> <node-runtime-old.json> OLD
node native/tests/2d-poc/run-node-runtime-regressions.cjs <result-directory>
node native/tests/2d-poc/verify-node-runtime.cjs <result-directory> docs/acceptance/native-2d-20261128/native-node-runtime.json
```

## 第四十一批：Node 查询、UI 属性与 Scene 默认构造

### 既有 Native 服务与薄壳职责

沿用 NativeNodeRuntime 私有服务，接管 getComponent/getComponents/getComponentInChildren/getComponentsInChildren、四个静态查找辅助方法，以及正常运行时的 _components 快照读取。组件仍由 C++ Node 的 Component 指针数组按挂载顺序持有，查询视图沿用已有版本号、包装对象和私有 shell 状态；没有建立第二份组件所有权。Native 和 ScriptComponent 的混合查询保持公开类型、实例身份和挂载顺序。

Node 的 eventProcessor、children、scene、name 访问器，局部/最终透明度共享浮点读写和 colorDirty 位操作由 C++ 执行。NodeUIProperties 的 uiTransformComp、uiComp、setOpacity、opacity、localOpacity 函数体及条件决策迁至 C++。保留相同公开数学/组件原型和共享缓冲视图，不新导出 NodeUIProperties、NativeNodeRuntime 或其他内部类型。废弃的 applyOpacity/markOpacityTree 不纳入本批签收。

Scene 的默认 _ctor 直接调用真实 Node _ctor，再按原顺序写入四个 Scene 字段；globals/_globals 和 renderScene/_renderScene 访问器由 C++ 查询原生场景，保留 _globalRef 写入时机及渲染场景缓存。_load、激活、克隆和资源恢复等其余 Scene 包装继续迁移，本批不签收完整场景运行时。

JSB 只交接现有 Node/Scene/UI 原型、描述符、类名注册表和序列化上下文状态。_installNativeShell 的长度 4 标识可选元数据协议，未增加新初始化槽位、公开 API、声明或内部类导出；一参数、长度 2/3 协议、旧播放器与旧包保留原路径。序列化上下文从局部变量变为同模块对象字段，以便 Native 判断是否处于已有 JSB 边界，不向 C++ 移动 serialize/deserialize。验收脚本逐字核对这两份 JSB 只发生约定的元数据变化。

C++ 核心、Web、共享 Node/UIProperties 实现、构建配置和导出清单未改；没有新增智能指针、setBorrowedNode 或 isManagedComponent 判断。本批四个 C++ 文件遵守 native/.clang-format，使用 Native CI 同版 clang-format 12.0.1，通过 --dry-run --Werror；没有改变仓库样式和忽略规则。

### 实际方法、查询与恢复语义

查询每次使用当前类名注册表、真实静态查找方法、组件/子数组、instanceof 和输出 push。getComponentInChildren 排除自身，getComponentsInChildren 按自身在前的深度顺序收集。静态方法 getter 在取得 children getter 之前执行；用户 Symbol.hasInstance、原始 Symbol/大 BigInt 返回和异常身份保留，不用固定类型匹配覆盖用户语义。

默认 _components 读取先判断挂起恢复、当前序列化节点和克隆状态。存在这些状态时调用原 getter，由原 JSB 完成恢复提交、回滚或 Canvas 隐式 RenderRoot2D 过滤；其余路径直接读取既有版本快照。_shellState 和 _readComponents 两个默认方法按注册时身份直接调用既有 C++ 函数，和前批十五个固定方法一起清理；用户替换函数/getter 时实际执行。C++ 不接管序列化与反序列化。

UITransform 查询和透明度读写选择真实方法；opacity 写入 _opacity 后再次读取，localOpacity 先写本地值与脏标志，再写 Node 并调用共享缓冲 setter。BigInt 转换错误保留错误前已经发生的写入。描述符替换只针对仍与交接快照相同的条目；安装不执行用户 getter，也不覆盖中途更换的 getter。全局只保留固定方法和共享元数据，实例视图没有新增全局强根。

### 首次暴露与明确保留的依赖

六组合验证：开启、getter、上一播放器和旧包各 45 个具名区间；开启/getter/旧包各两次 VM；关闭和仅组件开启各比较 43 个通用区间。每个开启/getter VM 中 **42 个区间无引擎 JS，另外三个区间仍执行引擎函数**。测试没有修改引擎 bundle，实测与原始 bundle 指纹一致；上一播放器按真实函数体校准迁移前残留。[完整结果、逐函数残留和源码指纹](acceptance/native-2d-20261128/native-node-views.json)

| 区间 | 当前执行的引擎函数 | 后续门禁 |
| --- | --- | --- |
| 重复 uiComp 赋值 | warn、消息格式器、warnID 各一次，保留原诊断 | 迁移 Native 诊断服务；不能把保留警告记作零引擎 JS。 |
| 用户修改 Node _ctor.apply | 原 Scene _ctor 一次 | 普通 apply 直接由 C++ 执行；可观察的 apply/ctor 覆写暂回原包装，保留真实严格模式 Arguments 对象及求值/写入顺序。完整 Scene ctor 门禁未通过。 |
| 原生新建 UITransform 的第一次脚本查询 | 通用组件 _ctor、installBoundState、UITransform 初始化各一次，Size/Vec2 各一次、ValueType 两次 | 下一批迁移通用 Component 包装状态安装与 UITransform Size/Vec2 视图；首次包装门禁未通过。 |

首次组件测试先由 C++ 创建无组件包装对象的 Widget 节点，再在具名区间第一次 getComponent(UITransform)，随后比较 _uiProps.uiTransformComp 的对象身份。Node 层级视图可以提前建立，**被测组件包装没有提前暖好**。这些残留与旧播放器的相同函数体及计数核对，验收器只允许表中已知依赖，其他任何被测区间的引擎执行都会失败。

这次仍使用 Native V8 intrinsics，不据此声称零 API 进入、CPU、分配、GC 或首次启动性能改善。六组脱离 Node/UI 循环均回收，VM 重启不重复安装或保留上一 VM 元数据。完整 Node 公开 API、UIProperties、Scene、数学/processor、输入所有权、内部隐藏、W3、整帧和默认推广门禁仍未通过，EventDispatcher 保留。

35 项运行时回归，前批 Node 构造/视图、Node API/processor/Invoker/Eventify/指针服务普通及 getter，窗口/策略/View/PAL/Screen 普通及 getter，三种源覆写和源转换，三配置 Camera/Canvas/渲染，普通 Release 同资源 ON → OFF → ON，类型检查、15 套/115 项 Jest、HTML5 和四文件 C++ 格式检查通过。五个 Release 播放器按本批代码构建。节点信号仍为订阅 5、once 4，布局 once 为 2；空监听、移除/完成后与失效目标为零。空场景 60 帧和后续 10 帧的 frame/gap API 进入和实际 JS 仍为零。无 VM 核心未改，日志继承前批且明确未重跑；历史无日志 0xC0000008 启动失败未归因。

下一批先处理 Native UITransform 首次包装，不把通用状态安装和属性闭包移回 JSB；验证序列化预赋 node、启停/标志位、Size/Vec2 身份及标量写入、销毁后保留视图、用户 getter/方法/原始异常和 GC/重启。随后接管 Scene 可观察 apply 路径、诊断服务、剩余 Node/processor/数学方法，再推进源/Input 所有权、池初始化、View/窗口/DOM、Widget INIT、Settings、时钟及其余设备/控件。物理触摸、其他平台/脚本后端尚未验证。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-node-views.cjs <new-diagnostic-player.exe> <new-exported-data> <node-views-on.json> ON
node native/tests/2d-poc/run-node-views.cjs <new-diagnostic-player.exe> <new-exported-data> <node-views-getter.json> ON --prototype-getter
node native/tests/2d-poc/run-node-views.cjs <previous-diagnostic-player.exe> <new-exported-data> <node-views-before.json> BEFORE
node native/tests/2d-poc/run-node-views.cjs <disabled-player.exe> <new-exported-data> <node-views-off.json> OFF
node native/tests/2d-poc/run-node-views.cjs <new-diagnostic-player.exe> <old-exported-data> <node-views-old.json> OLD
node native/tests/2d-poc/run-node-views-regressions.cjs <result-directory>
node native/tests/2d-poc/verify-node-views.cjs <result-directory> docs/acceptance/native-2d-20261128/native-node-views.json
```

## 第四十二批：UITransform 首次包装与组件状态适配

### Native 初始化与所有权

在既有 NativeNodeRuntime 私有服务内实现 UITransform 的 _ctor、该类使用的 Component 状态安装、Size/Vec2 视图访问器和 _onPreDestroy 快照函数体。C++ 工厂和原生新建组件第一次暴露给脚本时，不再执行通用 UI _ctor、installBoundState、UITransform 初始化以及 Size/Vec2/ValueType 的默认 TS 构造。没有新增 NativeComponent 类；UITransform 的 C++ 继承关系、Node 的 Component 指针数组和显式引用计数保持既有模型。

node、_enabled、enabled 的访问器由 C++ 绑定执行，_objFlags 沿用已有原生标志位工厂，兼容分支也由 C++ 实现。恢复预赋的 node 仍使用同一 WeakMap；组件挂载后读取实际 C++ owner，禁止把已挂载组件的 node 改为其他值。生命周期位仍由原生激活器/调度器拥有，未建立另一份 enabled 或 flags 状态。

Size/Vec2 保留原公开 prototype、枚举字段、稳定视图身份和标量写入语义；_contentSize/_anchorPoint/_priority/_native 的描述符保持原行为。字段闭包通过函数私有数据捕获组件，不把实例加入全局强根。已有布局信号绑定继续保存同一个 anchor 视图。组件与保留视图可在释放所有权后共同回收，VM 清理释放共享上下文/数学元数据/方法表，重启重新安装。

通用 UI 注册仅向 Native 交接名字、原型、_ctor 描述符和既有 backend；**由 C++ 决定本批只替换 UITransform**。其他组件的原初始化继续作为尚未迁移的路径。无原生管理信息的借用对象仍按原 backend 描述符恢复，不强行为其安装受 Node 管理的状态。

### JSB 元数据与求值语义

沿用 _installNativeShell 的可选元数据协议，长度 5 标识本批能力，不增加初始化槽位或内部类导出。Component 薄壳交接 n2d namespace、恢复引用表、能力位及激活异常上下文；原私有 caller 变量改为该上下文的同名字段，其余 TS 激活逻辑逐字核对。UITransform 薄壳交接现有 Size/Vec2/ValueType、类描述符和信号能力。Node/Scene 仅扩展协议选择，保持旧播放器和旧包兼容。Web、共享 Component/数学源、C++ 核心、构建配置、公开导出清单均未改，C++ 不做 serialize/deserialize。

状态访问器保留真实 getNode/isEnabled/setEnabled、函数 .call 和 Boolean 的选择与执行顺序。_enabled 写入先选择原生方法及其 .call，再转换 Boolean，最后调用；用户返回的原始 Symbol、getter 抛出的 Symbol 和激活异常不被替换。C++ 激活 helper 与原 ScriptComponent 分派共享异常上下文，嵌入调用后恢复前一个 caller；原用户 onEnable 错误保持同一对象。该 ScriptComponent 回调适配仍是既有 TS 路径，没有以 UITransform 状态迁移签收全部脚本分派。

默认 Size/Vec2 的空 ValueType 父构造直接分配并写初始标量；用户替换父构造时按实际 super/newTarget 调用。标量视图捕获组件并在每次访问时选择真实方法，整视图赋值先选择 callee，再依次读取 width/height 或 x/y，falsy 值仍忽略。初始化中途抛错保留已完成的字段写入及尚未被替换的旧视图。

快照函数先按实际迭代器遍历两个视图，再按真实 Object.keys/defineProperty 处理每个标量，成功后才清空 _native。defineProperty getter 在标量 getter 前求值；中途抛错保留原始异常、已发生的写入和未清空的 _native。完整组件销毁仍有现存分派/字段清理包装，不能把快照函数体原生化等同于整个销毁链路原生化。

本批没有新增智能指针、setBorrowedNode 或 isManagedComponent 判断；四个改动 C++ 文件使用 native/.clang-format 和 Native CI 同版 clang-format 12.0.1，通过 --dry-run --Werror。现有 Native 命名、文件组织及样式保持，JSB 没有新增初始化/状态分派算法。

### 首次包装与兼容验证

开启、getter、上一播放器、旧包和仅组件开启各 39 个具名区间；开启/getter/旧包各两次 VM。关闭配置使用原 TS 数学数据字段，比较六个通用视图区间。六组组件/视图循环全部回收。开启/getter 所有被测区间只执行 main.js 中的夹具/用户函数，没有其他引擎脚本 URL 执行。getter 配置同时覆盖 Size 原型 setter 与标志位兼容访问器，安装期间不探测这些 getter/setter。[完整结果、残留校准及指纹](acceptance/native-2d-20261128/native-ui-transform-wrapper.json)

| 验证 | 证据与范围 |
| --- | --- |
| 第一次工厂包装 | 真实 C++ 工厂创建组件；旧播放器执行 ValueType 两次、Size/Vec2/installBoundState/通用 ctor/初始化各一次，新路径无引擎脚本。 |
| 第一次原生组件查询 | 保留前批原生 Widget 创建和首次 getComponent 测试，不提前建立被测组件包装；两次 VM 的 NodeViews 首次查询区间均无引擎 JS。 |
| 状态与恢复 | 未挂载 node、恢复预赋/清除、提交到 C++ 数组、挂载后归属及非法重新赋值，local/effective enabled、标志位读写、借用 backend 和具体 Native 类禁止继承。 |
| 用户语义 | 实际 .call/Boolean/方法 getter 顺序，原始值/异常，动态数学 super、新构造失败后的部分状态，快照求值顺序与原始异常。ScriptComponent.onEnable 错误另在零执行区间之外核对。 |
| 视图与释放 | Size/Vec2/标量/priority 读写、falsy 整视图赋值、稳定身份、快照后数据字段、保留标量、组件/视图 GC 和 VM 重启。 |

前批 NodeViews 每次 VM 的 45 个区间现有 43 个无引擎 JS，剩余仅为重复 UI 组件的 warn/warnID/格式器，以及可观察 Node _ctor.apply 的原 Scene 包装，按前批相同函数体与计数精确核对。本批仍使用 Native V8 intrinsics，不声称这些操作零 API 进入或 CPU/分配/GC 改善。

35 项运行时回归，NodeViews/Node 构造视图/Node API/processor/Invoker/Eventify/指针服务普通及 getter，窗口/策略/View/PAL/Screen 普通及 getter，三种源覆写和源转换，三配置 Camera/Canvas/渲染，普通 Release 同资源 ON → OFF → ON，类型检查、15 套/115 项 Jest、HTML5 和四文件 C++ 格式检查通过。五个 Release 播放器按最终代码构建。节点信号仍为订阅 5、once 4，布局 once 为 2，空监听/移除/完成后及失效目标保持零。空场景 60 帧和后续 10 帧的 frame/gap API 进入和实际 JS 仍为零。无 VM 核心未改，旧日志继承且未重跑；历史无日志 0xC0000008 启动失败未归因。

UITransform 公开属性/方法、通用 Component/ScriptComponent 状态安装、完整组件销毁分派仍未通过最终门禁。下一批先推广原生状态安装并迁移 UITransform 公开包装与销毁依赖，再继续 Scene 可观察 apply、诊断服务、其他 Node/processor/数学方法与输入所有权。池初始化、View/窗口/DOM、Widget INIT、Settings、时钟和其余设备/控件继续实施。完整输入、内部隐藏、W3、整帧与默认推广保持未通过；其他平台/脚本后端、物理触摸未验证，EventDispatcher 保留。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-ui-transform-wrapper.cjs <new-diagnostic-player.exe> <new-exported-data> <ui-transform-wrapper-on.json> ON
node native/tests/2d-poc/run-ui-transform-wrapper.cjs <new-diagnostic-player.exe> <new-exported-data> <ui-transform-wrapper-getter.json> ON --prototype-getter
node native/tests/2d-poc/run-ui-transform-wrapper.cjs <previous-diagnostic-player.exe> <new-exported-data> <ui-transform-wrapper-before.json> BEFORE
node native/tests/2d-poc/run-ui-transform-wrapper.cjs <disabled-player.exe> <new-exported-data> <ui-transform-wrapper-off.json> OFF
node native/tests/2d-poc/run-ui-transform-wrapper.cjs <new-diagnostic-player.exe> <old-exported-data> <ui-transform-wrapper-old.json> OLD
node native/tests/2d-poc/run-ui-transform-wrapper-regressions.cjs <result-directory>
node native/tests/2d-poc/verify-ui-transform-wrapper.cjs <result-directory> docs/acceptance/native-2d-20261128/native-ui-transform-wrapper.json
```

## 第四十三批：通用组件状态安装与销毁阶段分派

### 共用状态与兼容协议

将前批 UITransform 的 C++ 状态安装器推广给所有现有 installBoundState 调用者，包括 ScriptInstance 和通用 Native UI 注册路径。node、_enabled、enabled 及标志位继续读写同一 C++ Component，恢复预赋 node 仍使用同一个 WeakMap。clearRestoredNode 也由 C++ 执行，不再为了删除该引用进入 TS。UITransform 的私有原生初始化沿用同一实现，没有新增 Component 子类或另一份状态。

沿用长度 5 的 _installNativeShell：componentState 元数据可选 requestInstallers=true，Native 返回两个内部函数，JSB 只选择现有导出绑定。未增加初始化槽位、玩家类型、公开声明或内部类导出。新包在旧播放器收不到返回函数时继续使用原函数；旧包未请求返回函数时行为不变。原两个 TS 函数正文保留并逐字核对，初始化算法没有新增到薄壳。

共享上下文只持有 namespace、恢复引用表和激活错误上下文，实例闭包仍关联在各对象上。调用时读取原生 namespace 的 Component.prototype，并按安装时原型建立访问器；真实方法、.call、Boolean、恢复引用及异常语义沿用前批。挂载数组、生命周期与所有权仍在 C++，serialize/deserialize 留在原 JSB/TS 边界。

### 销毁入口、分派与 finally

Component 的 destroy、_destroyImmediate 和默认 _onPreDestroy 空方法由 C++ 替换。Native deferred runtime 的 timers/preDestroy/release 通知在已配置时直接进入 C++ 分派，不再执行 JSB switch 包装；Node、通用 CCObject 的其他事件保持已有路径。实际组件的 _onPreDestroy、owner.emit 和 _destruct 每次在原位置选择，用户覆写仍执行。

release 先删除 owner 的既有组件快照；owner 不在 Destroying 状态时交付 component-removed，最后清除恢复引用并执行字段清理。通知或 getter 抛错后仍执行 finally；finally 自己抛错时报告后一个原始错误，不执行其后的语句。错误通过既有 cclegacy._throw 报告，preDestroy 失败不阻止后续原生释放阶段。独立组件、重复 destroy、延迟请求和帧末 flush 保持原行为。沿用既有 _requestDestruction 方法的固定原生身份，不增加绑定函数。

JSB 只补充 Component.prototype 和描述符元数据。默认 getNode/isEnabled/setEnabled 在原生 2D 绑定完成后、任何脚本启动前通过 C++ 回调登记固定身份，用户改写的函数或 .call 仍实际执行。Boolean 默认转换、私有 caller 的普通数据写入以及 error 存在性判断避免额外进入 V8；原型 Proxy/拦截器沿实际 Has 路径执行。真实继承 getter、Proxy has/get 顺序、原始异常和启动时用户方法替换均有对照，默认启停保持之前的零 API 进入基线。

Web、共享 Component/CCObject 源、C++ 核心和导出清单未改；CMake 仅把模块注册文件纳入既有 CC_NATIVE_DIRECTOR 编译定义。没有新增智能指针、setBorrowedNode 或 isManagedComponent 判断。五个改动 C++ 文件按 native/.clang-format 和 clang-format 12.0.1，通过 --dry-run --Werror。模块注册文件的 include 顺序/引用空格先以 8c06125f61 独立提交，不把历史格式差异混入功能修改。

### 状态与销毁验收

开启/getter 各两次 VM、每次 44 个具名区间，43 个只执行 main.js 的夹具/用户函数；另一个冷启动默认字段清理区间明确记录所有非 main.js 脚本，包括 URL 为空的生成函数。上一播放器/旧包比较 42 个区间，仅组件开启比较 40 个区间，关闭比较两个已挂载 TS 组件启停区间。关闭配置保留原有先挂载再改 enabled 的前提，没有把 Native 独立组件能力强加给旧路径。六组独立组件循环均回收。[完整结果、生成清理函数与源码指纹](acceptance/native-2d-20261128/native-component-state.json)

| 验证 | 范围 |
| --- | --- |
| 共享状态 | ScriptComponent 的恢复 node、启停、标志位、重复安装保留禁用状态、显式恢复引用清理；Sprite、Label、Graphics、Mask、RichText、UIOpacity、Camera、RenderRoot2D、Canvas、Widget 的状态形状与值。 |
| 实际用户方法 | getter 配置保留用户 preDestroy getter 及派生类赋值，并使用标志位兼容访问器；安装不探测用户 getter。 |
| 释放顺序 | preDestroy → component-removed → fields，原组件身份、独立释放、延迟/重复请求及 flush。 |
| 原始错误 | preDestroy 抛错后的继续释放，owner.emit getter 抛错仍执行 fields，fields 再抛 BigInt 时覆盖前一个 Symbol；继承 error getter、Proxy has/get 与 caller 恢复。 |
| 默认字段清理 | 使用未暖好的 Probe 默认 _destruct，核对字段归零、对象字段清空、保留 uuid 和最终有效性；在结果中保存真实 Probe.__destruct__ 源码。 |

**默认字段清理尚未原生化。** 该区间仍执行 CCObject._destruct、compileDestruct、isCCClass/getClassAttrs、属性安装辅助方法及动态生成的清理脚本。记录空 URL，不能只检查 cc.js 就遗漏生成代码。自定义 _destruct 的零引擎脚本区间验证的是用户覆写路径，不能用于替代这个默认区间或签收完整内置组件销毁。下一批必须在 C++ 实现默认清理规则与缓存，保留属性类别、类元数据、用户缓存/方法覆写、只读字段、异常、GC 和旧包兼容。

ScriptInstance 构造/ID 安装、ScriptComponent 生命周期回调适配、其他内置组件初始化和专有清理、UITransform 公开方法仍有既有 TS 包装。通用状态安装门禁通过，默认字段清理、完整组件包装清理、全部公开 API、W3、输入所有权、整帧和默认推广保持未通过。UI 诊断和 Scene 可观察 apply 仍是前批两个明确残留，EventDispatcher 保留。

35 项运行时回归，UITransform 39 区间及 NodeViews/Node 构造视图/Node API/processor/Invoker/Eventify/指针服务普通及 getter，窗口/策略/View/PAL/Screen 普通及 getter，三种源覆写和源转换，三配置 Camera/Canvas/渲染，普通 Release 同资源 ON → OFF → ON，类型检查、15 套/115 项 Jest、HTML5 和五文件 C++ 格式检查通过。五个 Release 播放器按最终代码构建。节点信号仍为订阅 5、once 4，布局 once 为 2；空监听/移除/完成后及失效目标为零。空场景 60 帧和后续 10 帧的 frame/gap API 进入和实际 JS 仍为零。本批使用 Native V8 intrinsics，不签收零 API 进入或 CPU/分配/GC 改善。无 VM 核心未改，旧日志继承且未重跑；历史无日志 0xC0000008 启动失败未归因，物理触摸及其他平台/脚本后端未验证。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-component-state.cjs <new-diagnostic-player.exe> <new-exported-data> <component-state-on.json> ON
node native/tests/2d-poc/run-component-state.cjs <new-diagnostic-player.exe> <new-exported-data> <component-state-getter.json> ON --prototype-getter
node native/tests/2d-poc/run-component-state.cjs <previous-diagnostic-player.exe> <new-exported-data> <component-state-before.json> BEFORE
node native/tests/2d-poc/run-component-state.cjs <disabled-player.exe> <new-exported-data> <component-state-off.json> OFF
node native/tests/2d-poc/run-component-state.cjs <new-diagnostic-player.exe> <old-exported-data> <component-state-old.json> OLD
node native/tests/2d-poc/run-component-state-regressions.cjs <result-directory>
node native/tests/2d-poc/verify-component-state.cjs <result-directory> docs/acceptance/native-2d-20261128/native-component-state.json
```

## 第四十四批：Component 默认字段清理与规则缓存

### 原生规则替代动态源码

既有 NativeNodeRuntime 服务在 Component.prototype 安装默认 _destruct，接管原 CCObject 默认方法的构造器查询、缓存选择、规则生成、缓存安装和执行。Node 沿用原生 shell 的清理路径，Asset 和其他 CCObject 本批未切换；用户或组件专有 _destruct 覆写保持实际方法。只有安装时真实继承的方法仍匹配原描述符才替换，不探测 getter 或覆盖用户替换。

字段规则按原分类处理：字符串清空，object/function/null 清为 null，数值、布尔、BigInt、Symbol 和普通 undefined 不改。Node/Component 保留 _id，普通借用对象按正常字段处理。类 __props__/__attrs__ 的类型规则在枚举规则后覆盖，包含属性 undefined；缺失属性表按实际继承链创建。规则读取元数据，不执行 serialize/deserialize。

首次清理把规则存入构造器自身的 __destruct__ 原生函数，保持缓存属性 configurable/writable、不可枚举，函数名 anonymous、长度 1。后续实例沿用首次规则，新增实例字段不被缓存规则额外清理。用户提供的构造器缓存 getter/函数实际调用，this 保持 undefined；编译规则时 getter 抛错不安装缓存，执行 setter 抛错时已经安装的缓存与此前写入保持。未把旧包已有的 TS 生成缓存静默替换为新函数。

原生规则列表替代 JIT 的源码拼接与 Function 构造，不调用 evalString/compileScript，也不为了规则生成进入 TS。清理赋值保持原生成函数的非严格模式：只读字段和无 setter 属性忽略写入，真实 setter/Proxy 及原始异常仍执行。非 JIT 原分支是严格赋值循环，代码中保留对应分支，但本批只签收 Windows/V8 的 SUPPORT_JIT 开启配置。

### 属性枚举、元数据与薄壳

枚举保留字符串键、原型链、非枚举遮蔽、删除的键及实际 hasOwnProperty 判断；Symbol/不可枚举字段不纳入普通枚举规则。规则对象沿用普通对象及 __proto__ setter 语义。属性名模板转换和规则键转换按原时机进行，用户 Symbol.toPrimitive 的 string hint 与次数经过对照。缓存计划不会保留被清理实例的全局强根。

默认类判断、getClassAttrs/缺失属性创建、继承链和属性定义辅助逻辑由 C++ 完成；实际类判断、继承查询、用户缓存及属性定义器被替换时，执行实际函数。getter 配置在元数据交接后替换 _isCCClass，验证安装不探测 getter、运行时真正调用用户方法。Proxy 枚举/读写和 getter/setter 顺序与旧播放器比较。

JSB 仅在既有长度 5 初始化入口补充原 _destruct 描述符、类和辅助函数元数据、SUPPORT_JIT 值，没有新增状态机/枚举算法、玩家导出、类型或初始化槽位。新包在旧播放器忽略新元数据时继续执行原路径；旧包在新播放器也保留原默认方法。Web、共享 CCObject/Component/类与属性源、C++ 核心、CMake 和公开导出均未改。没有新增智能指针、setBorrowedNode 或 isManagedComponent 判断。

唯一修改的 C++ 文件按 native/.clang-format 和 clang-format 12.0.1，通过 --dry-run --Werror；沿用 Native 文件组织、命名和对象管理方式。

### 首次清理与剩余门禁

六组各 20 个具名区间，开启/getter/旧包各两次 VM，所有清理对象循环回收。开启/getter 全部区间只执行 main.js 中的夹具/用户函数，既没有 cc.js，也没有空 URL 的生成脚本执行。上一播放器和旧包仍执行原 _destruct/compileDestruct/属性辅助方法及生成函数，按真实函数体、脚本 URL 与源码指纹校准。[完整结果与指纹](acceptance/native-2d-20261128/native-component-fields.json)

| 验证 | 范围 |
| --- | --- |
| 规则与缓存 | 首次/后续实例、类型分类、Symbol/隐藏字段、缓存描述符/函数签名、后续新字段、普通对象 _id 与 Component uuid。 |
| 属性语义 | 只读字段、getter-only、getter/setter 次数、setter 失败前写入与已安装缓存、getter 失败无缓存、自定义缓存及实际 this。 |
| 类元数据 | 属性类型覆盖/继承/undefined、对象属性名的两次转换、缺失表、父子属性表原型、自定义类判断。 |
| 枚举与用户方法 | 原型字段过滤、非枚举遮蔽、实际 hasOwnProperty、无原型对象、删除键、__proto__ 规则和 Proxy keys/descriptor/get/set 顺序。 |
| 真实组件释放 | C++ 请求销毁 Component、字段清理、保留 uuid、最终有效性、GC 与 VM 重启。 |

前批 ComponentState 每次 VM 的 44 个区间现在全部无引擎脚本。保留冷启动 defaultFieldCleanup 测试，没有提前生成或暖好构造器缓存；保存的 Probe.__destruct__ 现在是原生函数。UITransform 的 39 个区间及 NodeViews 首次组件查询继续为零引擎脚本。重复 UI 组件诊断与可观察 Scene apply 仍是原两个残留。

本批签收 Component 默认字段清理，不签收全部 CCObject/Asset 或非 JIT 配置；也不声称内部源码格式器覆写或任意污染规则对象原型后的代码字符串仍会被执行。组件专有清理/初始化、ScriptInstance 构造与 ID、ScriptComponent 回调适配、Node/UI/数学公开包装仍须迁移。完整组件包装清理、场景、输入所有权、内部隐藏、W3、整帧与默认推广保持未通过，EventDispatcher 保留。

35 项运行时回归，ComponentState/UITransform/NodeViews/Node 构造视图/Node API/processor/Invoker/Eventify/指针服务普通及 getter，窗口/策略/View/PAL/Screen 普通及 getter，三种源覆写和源转换，三配置 Camera/Canvas/渲染，普通 Release 同资源 ON → OFF → ON，类型检查、15 套/115 项 Jest、HTML5 和单文件 C++ 格式检查通过。五个 Release 播放器按最终代码构建。原安静组件定时器启停保持零 API 进入；节点订阅 5、once 4，布局 once 2，其他零进入边界及空场景 60+10 帧的 frame/gap 计数保持。本批仍使用 Native V8 intrinsics，不签收通用零 API 进入或 CPU/分配/GC 改善。无 VM 核心未改，日志继承且未重跑；历史 0xC0000008 启动失败未归因，其他平台/脚本后端及物理触摸未验证。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-component-fields.cjs <new-diagnostic-player.exe> <new-exported-data> <component-fields-on.json> ON
node native/tests/2d-poc/run-component-fields.cjs <new-diagnostic-player.exe> <new-exported-data> <component-fields-getter.json> ON --prototype-getter
node native/tests/2d-poc/run-component-fields.cjs <previous-diagnostic-player.exe> <new-exported-data> <component-fields-before.json> BEFORE
node native/tests/2d-poc/run-component-fields.cjs <disabled-player.exe> <new-exported-data> <component-fields-off.json> OFF
node native/tests/2d-poc/run-component-fields.cjs <new-diagnostic-player.exe> <old-exported-data> <component-fields-old.json> OLD
node native/tests/2d-poc/run-component-fields-regressions.cjs <result-directory>
node native/tests/2d-poc/verify-component-fields.cjs <result-directory> docs/acceptance/native-2d-20261128/native-component-fields.json
```

## 第四十五批：内置组件通用构造与后端代理

### Native 与 JSB 职责

NativeNodeRuntime 接管 registerUIComponent 的通用 _ctor：取得 C++ 组件身份、设置序列化兼容字段、安装 Component 状态，以及按原条件建立后端 API 视图。视图上的方法直接由 C++ 转发至同一组件实例；它们只保存在既有内部代理对象上，不增加玩家可见类型或绑定入口。UIOpacity 的 _opacity 描述符由 C++ 安装，实际值仍属于 C++ 组件。Canvas 和 RenderRoot2D 的空初始化直接完成。UITransform 保留已验收的原生 Size/Vec2 初始化。

JSB 仅在原 uiComponent 元数据包增加 calls、initialize 和 facade 配置，原兼容算法继续服务旧播放器。入口长度仍为 5，旧包缺少新增字段时只安装此前的 UITransform 路径，其他构造保留旧实现。Native Director 关闭或仅开启组件 API 时保持原路径。Web、共享 TS 组件、序列化、导出清单和 C++ 核心均未改，没有新增智能指针或组件身份判断。

### 可观察行为与引用

后端代理保留实际 method.apply 的选择时机，先读取 apply，再读取 this.receiver；默认 apply 直接转发，自定义函数则取得原 backend 方法作为 this、真实目标和参数数组。UIOpacity 的 getter/setter 使用调用时 this，允许借用，且保留 Object.defineProperty 的实际定义器覆盖。通用构造保留 Object.create 的实际调用和失败前状态；借用的 RichText 后端仍按原描述符恢复。原始 Symbol 异常、代理返回值、默认描述符和函数签名参与对照。

代理的 C++ 闭包只捕获原生绑定方法；组件实例由其自身视图引用，不进入全局实例表。真实组件销毁、GC 和 VM 重启验证这些引用能释放。唯一修改的 C++ 文件使用 native/.clang-format / clang-format 12.0.1，执行 --dry-run --Werror。

### 专项、残留与后续门禁

开启和 getter 配置各两次 VM，每次 30 个区间；23 个区间只执行 main.js 的夹具或用户代码，没有引擎或空 URL 生成脚本。UIOpacity、Canvas、RenderRoot2D 首次包装与后端代理普通调用，和前一播放器执行原 TS 方法的记录对照。旧播放器/新包、旧包/新播放器均验证；仅组件配置为 19 个区间，完全关闭配置为 1 个通用区间。仅组件配置沿用旧元数据协议与原 TS UIRenderer 基类，不强行构造其未公开的原生基类。

Camera、UIRenderer、Sprite、Label、Graphics、Mask、RichText 七个首次包装仍有引擎脚本，验收文件逐个记录真实函数体。Sprite 使用独立构造路径，本批没有迁移它；其他渲染组件虽然通用 _ctor 已下沉，专有初始化仍调用既有函数。Widget 的通用构造走同一服务，专有对齐视图也尚未签收。颜色/材质视图、RenderEntity 包装、相机数学视图、专有清理和 ScriptComponent 适配继续迁移，不能宣称所有内置组件包装均无 TS。

最终验收以 [构造与代理记录](acceptance/native-2d-20261128/native-component-constructors.json) 为准：重跑前批默认字段清理、ComponentState、UITransform，以及已有输入/事件/节点/窗口/View/PAL/Screen 等回归；比较三配置相机和普通 Release 同资源 ON → OFF → ON。类型检查、15 套/115 项 Jest、HTML5 包与 C++ 格式检查纳入门禁。HTML5 产物必须与前批指纹一致。无 VM 核心未改，继承原日志并明确未重跑。

完整组件初始化/清理、场景、输入所有权、内部接口隐藏、W3、整帧和 Native Director 默认推广仍未通过，EventDispatcher 保留。此批为执行覆盖诊断，不签收 CPU/分配/GC 性能收益；历史 0xC0000008 启动失败仍待归因，其他平台/后端、物理触摸未验证。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-component-constructors.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-component-constructors.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-component-constructors-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-component-constructors.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-component-constructors.json
```

## 第四十六批：Camera/RichText 首次包装与值操作

### 原生初始化与薄壳元数据

Camera 的首次包装由 C++ 完成：读原生颜色位、建立 Color 视图、从原生 viewport 建立 Rect 及独立快照，再初始化可见性表示和后处理引用。RichText 的字体引用、系统字体标志、Color 值和监听标志也由 C++ 初始化。组件的实际状态仍属于 C++ Component；这些对象只服务现有公开 API 和序列化恢复。

JSB 沿用长度 5 的 uiComponent 元数据入口，增加 valueTypes 字段，交接 Color/Rect/ValueType 和原方法描述符。没有新增导出类型、绑定接口或独立初始化槽位。原 TS 初始化仍服务旧播放器，旧包缺少该字段时继续原初始化路径；组件开关关闭和仅组件 API 开启也保留原路径。Web、共享 TS Color/Rect/组件源、序列化实现及 C++ 核心未改。

C++ 默认值工厂复用既有原型，保留 instanceof 和字段顺序；当 Color/Rect 的实际父构造发生变化时，以原 newTarget 调用该父构造。Color 的 _data 仍由实际 Uint8ClampedArray 构造，初始化调用实际 this.set，Camera 先选择实际 Color.fromUint32，再构造 Color、读 _lastColor 并调用所选方法。Rect 快照也选择实际 clone。默认工厂不等于替换玩家 new Color/new Rect 的类构造函数，后者仍执行原 TS，门禁保持未通过。

### 值方法、严格 receiver 与引用

原生配置下，C++ 接管 Color 的 RGBA getter/setter、set、clone、fromUint32，以及 Rect.clone；只在当前描述符仍匹配交接快照时安装，保留实际用户覆盖。Color.set 保留 nullish 默认、对象 _data 拷贝、逐通道读取/写入、Uint8ClampedArray 的钳制与偶数舍入、部分写入和错误时机；函数按 typeof function 处理，不误判为普通对象。fromUint32 先进行一次无符号转换，再按 RGBA 顺序写入。Rect 保留对象重载和标量 truthy 默认，包括 NaN 与负零归零。

这些类方法是严格方法，借用时必须保留原始值、null 和 undefined 的 this。V8 普通 FunctionCallback 会装箱 this，因此使用 C++ apply trap 接收原始 receiver；该 trap 没有 JS 函数体。C++ 内部调用按函数身份直接执行原生内核，避免为默认值操作重复进入 VM。函数长度、名称、属性描述符和不可作为构造器使用的属性沿用类方法约定。

私有登记表只保留类函数和枚举参数，不捕获组件或值实例；VM 清理前释放这些句柄。专项覆盖独立 Color/Rect 及克隆对象、组件包装的回收，以及两次 VM 重启。原始 Symbol 错误、BigInt 转换失败、用户 getter/setter、实际方法调用与父构造均与前一播放器对照。

### 验收与剩余范围

开启/getter 各两次 VM，每次 77 个区间，其中 72 个只执行 main.js 的夹具或用户代码，不执行引擎或空 URL 生成脚本。Camera/RichText 首次包装、全部本批值方法和借用路径属于该范围。关闭配置比较 45 个区间，仅组件配置比较 66 个区间；旧包/新播放器及新包/旧播放器保留原方法行为。[初始化、方法与源码指纹](acceptance/native-2d-20261128/native-component-values.json)

UIRenderer、Sprite、Label、Graphics、Mask 五个首次包装仍执行 TS，真实函数体记录为残留。颜色/材质兼容视图、RenderEntity 与 Widget 初始化、组件专有清理、ScriptComponent 适配、剩余公开数学和组件 API 继续迁移。本批没有新增 C++ serialize/deserialize；完整组件初始化/清理、全部数学构造、输入所有权、内部接口隐藏、W3、整帧与默认推广都不签收，EventDispatcher 保留。

完整回归包含 35 项运行时用例，前批 Component 构造、默认字段清理、状态与 UITransform 普通/getter，节点/输入/窗口/View/PAL/Screen/回调容器等配置，以及三组相机/Canvas 和普通 Release 同资源 ON → OFF → ON。类型检查、15 套/115 项 Jest、HTML5 产物指纹与 native/.clang-format / clang-format 12.0.1 格式检查纳入门禁。五个 Release 播放器按最终代码构建；无 VM 核心未改，继承原日志并注明未重跑。

继续区分执行覆盖与性能：Native V8 intrinsics 仍存在，不签收通用零 API 进入或 CPU/分配/GC 收益。既有安静定时器启停、节点订阅/once、布局 once、空场景 frame/gap 边界保持原门禁。历史 0xC0000008 启动失败仍待归因，其他平台/后端和物理触摸未验证。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-component-values.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-component-values.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-component-values-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-component-values.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-component-values.json
```

## 第四十七批：渲染器颜色视图与 Sprite 后端代理

### Native 负责颜色视图

C++ 接管 nativeColorView、writeNativeColor 和 detachNativeColor 的运行行为：建立 Color 与字节代理、登记原弱绑定、读取原生颜色位、按通道和批量修改发布、解绑并保存独立字节快照。原 Color/ValueType 描述符配置复用前批服务，保持用户方法、父构造、字段访问器和类型身份。实际 Uint8ClampedArray/Proxy/Object.defineProperty/Reflect/String/Set 方法仍在对应时机选择，用户覆盖和原始错误继续执行。

JSB 在既有长度 5 入口交接 colorView 元数据，只包含原函数引用、原 WeakMap/Set、Color/ValueType 与描述符，并选择返回的三个内部函数。没有新增玩家类型、绑定入口或独立初始化槽位，也没有在薄壳增加代理/状态算法。旧播放器忽略新字段，继续原函数；旧包在新播放器也保留原颜色视图实现。Web、共享 TS Color/组件/渲染源、序列化和 C++ 核心未改。

首次覆盖测量还发现 Sprite 独立构造创建的后端方法表仍执行 TS apply 包装。现在该方法表通过 backendFacade 元数据复用通用 C++ 转发器，保留实际 method.apply 的选择及 receiver 顺序；没有迁移 Sprite 专有构造，也没有改变借用的原生后端、继承限制或 Component 对象模型。原构造/值用例补充该配置的代理签名判断，旧包和旧播放器仍验证原签名。

### 代理、快照与引用

每次代理读取/写入和方法调用按原顺序同步。函数属性除 constructor 外返回新的方法包装，实际方法以真实字节数组为 this 调用；写方法 set/fill/copyWithin/reverse/sort 随后发布，返回字节数组自身的方法仍返回原代理。sort/map/iterator 的实际用户回调和结果类型保持原样。subarray 返回共享原始视图；直接修改该别名不会自动发布，下次代理读取按原生状态刷新，沿用原行为。

解绑先同步、清空 owner，再选择定义器并读取 bytes，把 Color._data 改为字节快照，最后移除弱表项。保留的方法仍操作原字节数组，返回原代理，但不再访问或修改已释放组件。Cpp 回调只在各代理/方法的私有闭包中持有绑定和返回代理，不加入全局强函数表；全局只保留原弱表、写方法集合及类内核，VM 清理前释放。无新增智能指针、借用 Node 接口或组件身份判断。

### 验收与未完成项

开启/getter 各两次 VM，每次 34 个区间全部只执行 main.js 的夹具或用户函数，无引擎或空 URL 生成脚本。新包/旧播放器比较同样 34 个区间，记录原 TS 代理和包装；旧包比较 4 个真实组件字节区间，关闭/仅组件配置各比较 2 个普通 Color 区间。六组均验证销毁后的引用回收，并保留一个挂载的 Sprite 和颜色值直到 VM 重启或应用退出，验证存活对象清理。[原始行为、覆盖与指纹](acceptance/native-2d-20261128/native-color-views.json)

专项包括钳制、通道/批量发布、数组方法 this/返回值、迭代/映射/排序、共享别名、方法身份、写前 getter、原始读/写错误及恢复、Reflect/String/Set 选择顺序、实际 Proxy 构造失败、解绑时定义器先于 bytes、重复解绑和未登记对象写入失败。原生与 fallback 的输出及调用顺序对照，元数据安装不探测实际弱表 getter。

前批 77 个值区间仍有 72 个无引擎脚本；UIRenderer、Sprite、Label、Graphics、Mask 的首次包装继续记录真实 TS 残留，RenderEntity、材质数组兼容视图、组件专有构造和清理及 Widget 初始化尚未完成。玩家 new Color/new Rect 和其余数学/组件 API、ScriptComponent 适配继续迁移。C++ 不实现 serialize/deserialize，完整组件初始化/清理、内部隐藏、输入所有权、W3、整帧和默认推广均不签收，EventDispatcher 保留。

35 项运行时回归，值/构造/字段清理/组件状态/UITransform 等普通与 getter，节点/输入/窗口/View/PAL/Screen/回调容器，三组相机及普通 Release 同资源 ON → OFF → ON 纳入验收。五个 Release 播放器按最终代码构建；类型检查、15 套/115 项 Jest、HTML5 产物相同指纹和 native/.clang-format / clang-format 12.0.1 检查均为门禁。无 VM 核心未改，继承原日志并明确未重跑。

Native V8 intrinsics 仍存在，本批只验证执行覆盖和行为，不签收通用零 API 进入或 CPU/分配/GC 收益。保留已记录的安静定时器、订阅/once、布局和空场景 frame/gap 计数边界。历史 0xC0000008 启动失败仍待归因，其他平台/后端和物理触摸未验证。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-color-views.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-color-views.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-color-views-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-color-views.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-color-views.json
```

## 第四十八批：渲染组件初始化与实体兼容视图

### 实体与薄壳职责

Label、Graphics、Mask 的通用初始化及专有字段改由 C++ 执行。通用部分建立原有 RenderEntity 兼容对象、材质数组和引用、颜色、混合参数、脏版本及优先级；专有部分建立 Label 的字体/颜色/阴影视图，Graphics 的描边/填充颜色和标志，以及 Mask 的实际原生类型访问器。Vec2(2, 2) 仅按原顺序写入一次 x/y，实际父构造及原型访问器仍执行。

运行时 RenderEntity 已由 C++ 组件拥有，未新增实例类型导出或 RenderEntity.jsb 类。兼容对象复用既有内部原型和原生对象身份，通过只读、不可枚举、不可配置的 _nativeObj 原型属性引用已有对象。默认路径在 C++ 初始化原字段；Object.create 和 Reflect.construct 被覆盖时保留实际选择、参数、newTarget 与返回值。UIRenderer 基类和 Sprite 的独立构造尚未使用该默认工厂，它们仍是明确残留。共享 UIRenderer.renderEntity 已标注为自 3.7.0 起废弃的引擎私有接口；本批保留的兼容视图随内部接口隐藏门禁继续收敛，不新增该类型的公开支持。

C++ 同时接管原 initSharedBuffer：通过实际原生对象取得缓冲区，依次调用实际 Uint32Array/Uint8Array 构造器，建立 offset/length 为 0/1、4/6、10/1 的三个视图并保存原字段。缓冲区身份和 C++ 实体所有权保持不变。UIRenderer 的 _color/color 访问器调用已验收的原生颜色视图服务，保留实际字段访问和方法覆盖，支持严格 receiver。Mask 的内部类型访问器复用固定类内核，不为每个实例建立全局强函数根。

JSB 仅在既有长度 5 uiComponent 交接 renderer 类、描述符、枚举值和初始化元数据，并交接颜色访问器原描述符及服务函数。没有新增绑定入口、玩家类型或 C++ serialize/deserialize；Web、共享 TS RenderEntity/组件/数学实现、导出清单和 C++ 核心未改，没有新增智能指针或组件身份判断。旧播放器忽略新字段；旧包在新播放器保留原初始化。一个 C++ 文件按 native/.clang-format / clang-format 12.0.1 检查。

### 专项与回退

开启/getter 各两次 VM，每次 89 个区间中 87 个只执行 main.js 夹具/用户代码，没有引擎或空 URL 生成脚本。Label/Graphics/Mask 首次包装、共享缓冲区重新初始化、Mask 借用访问器、实际方法和数组构造器、Reflect 返回覆盖及定义失败属于该范围。旧播放器比较 89 个区间，旧包缺少 renderer 元数据时比较 85 个，关闭/仅组件配置比较 45/74 个区间。[初始化与源码指纹](acceptance/native-2d-20261128/native-renderer-init.json)

专项核对原型/原生实体身份、缓冲区布局/共享身份、默认字段、独立颜色对象、字体/阴影参数、Mask fallback、getter/setter 和原始异常/部分初始化。getter 配置为 Vec2 原型添加实际 x 访问器，验证 Label 阴影值只写入 2，没有额外零写入。组件/实体视图经回收检查；未加载的 Label/Graphics/Mask 节点保留到 VM 重启及应用退出，验证清理过程。

前批颜色代理 34 个区间继续全部无引擎脚本；77 个值区间中无引擎脚本的范围由 72 增至 75。仅剩 UIRenderer 基类材质初始化和 Sprite 独立构造两个首次包装残留，均保存实际函数体。完整运行时回归、前批构造/字段清理/状态/UITransform/节点/输入/窗口/View/PAL/Screen/回调容器普通及 getter、三组相机和普通 Release 同资源 ON → OFF → ON 纳入门禁。类型检查、15 套/115 项 Jest、HTML5 产物相同指纹及 C++ 格式检查也纳入验收；五个 Release 播放器按最终代码构建。无 VM 核心未改，继承旧日志并注明未重跑。

### 剩余门禁

本配置 USE_SORTING_2D 关闭；开启时继续选择实际 SortingLayers.getDefaultPriority，默认 TS 方法尚未下沉，不签收开启排序路径。用户覆盖 Reflect.construct 并委托原内部 TS 构造器时，仍可能执行该 TS 构造器，不把该路径归为默认零执行范围。

UIRenderer/Sprite 残留、材质视图、Widget、专有清理、剩余数学/组件公开 API 和 ScriptComponent 适配继续迁移。完整组件初始化/清理、内部类型及入口隐藏、输入所有权、W3、整帧与默认推广均未通过，EventDispatcher 保留。Native V8 intrinsics 仍存在，不签收通用零 API 进入或 CPU/分配/GC 收益。既有安静定时器、订阅/once、布局及空场景 frame/gap 门禁保持；历史 0xC0000008 启动失败仍待归因，其他平台/后端和物理触摸未验证。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-renderer-init.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-renderer-init.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-renderer-init-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-renderer-init.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-renderer-init.json
```

## 第四十九批：Sprite 构造与 fillCenter 视图

### 原生构造与薄壳

C++ 接管 Sprite 的独立 _ctor，保留原初始化顺序：先查现有 WeakSet，再取得绑定信息；借用后端按实际 Object.assign 恢复原方法，真实组件先登记去重再建立后端视图、身份/标志、材质/引用、帧访问器、颜色/混合参数、类型/大小模式、fillCenter、实体视图及 Component 状态。实际 Object.create/defineProperty、WeakSet 方法、字段访问器和 _bindFillCenter 仍在原时机选择。初始化中失败后保留已登记状态，后续 _ctor 继续原有跳过行为。

JSB 仅在既有长度 5 元数据包交接原描述符、WeakSet、方法表、内部实体和值类及枚举参数，没有新增算法、玩家类型、绑定入口或初始化槽位。旧播放器忽略 sprite 字段；旧包在新播放器保留 TS 独立构造。Web、共享 TS 组件/值类型、C++ 核心和序列化未改，无新增智能指针、借用 Node 接口或组件身份判断。

### fillCenter 与帧字段

原生 _spriteFrame getter/setter 保留实际 _native、getFrame/setFrame 的选择和 nullish fallback；固定类内核服务已有访问器字段，不捕获具体 Sprite。fillCenter 的绑定/释放方法也在 C++ 执行：更换中心时先调用实际释放方法，读取原坐标并建立 arrow 语义访问器，保持绑定对象身份。读取在存在后端时取得原生值，缺少后端时返回闭包缓存。

坐标写入先更新缓存，再选择实际 setFillCenter，随后读取另一个坐标并调用；方法失败不会撤销已写入缓存。释放先选择 Object.defineProperties，再按 x/y 顺序读取坐标，成功后改为可写数据快照并清空 _fillCenterView。重复绑定、替换、重复构造和用户覆盖继续原行为。

每个视图的 arrow 回调只把 owner/center/缓存保存在自身闭包，不加入全局强函数表。用户保留原访问器时，仍可按原行为保留 owner；不承诺这些被保留的闭包提前释放组件。构造和帧字段使用固定类内核，原去重表仍为 WeakSet，VM 清理前释放类句柄。

### 验收与后续

开启/getter 各两次 VM，每次 116 个区间中 115 个只执行 main.js 夹具或用户代码，无引擎或空 URL 生成脚本。唯一初始化残留为 UIRenderer 基类材质设置。前一播放器比较 116 个区间，旧包缺少 Sprite 元数据时比较 113 个；关闭/仅组件配置比较 45/98 个区间。前批 89/77 个区间的无引擎脚本范围相应增至 88/76。[构造、视图与源码指纹](acceptance/native-2d-20261128/native-sprite-init.json)

专项核对构造身份、去重早于绑定信息、失败前登记及不重试、实际 Object.assign 借用、帧 fallback/方法选择、原生中心坐标、arrow this、解绑快照、换中心、无后端缓存、原始 setter 错误及方法/对向坐标顺序、释放定义器选择时机。Sprite、中心及缓存 getter 经弱引用回收；未加载的 Sprite/Label/Graphics/Mask 挂载节点保留到 VM 重启与应用退出。实际 getter 配置验证安装不探测 WeakSet.has。

完整运行时回归，前批渲染/颜色/值/构造/字段清理/组件状态/UITransform/节点/输入/窗口/View/PAL/Screen/回调容器普通及 getter，三组相机、普通 Release 同资源 ON → OFF → ON 纳入门禁。五个 Release 播放器按最终代码构建；类型检查、15 套/115 项 Jest、HTML5 相同产物指纹和 native/.clang-format / clang-format 12.0.1 格式检查纳入验收。无 VM 核心未改，继承原日志并注明未重跑。

继续迁移 UIRenderer 基类初始化、材质数组兼容视图、Widget、专有清理、剩余数学/组件公开 API 和 ScriptComponent 适配。USE_SORTING_2D 开启路径、内部实体兼容视图/入口隐藏、完整组件初始化/清理、输入所有权、W3、整帧与默认推广仍未通过，EventDispatcher 保留。实际 Reflect.construct 覆盖继续原行为；不签收通用零 API 进入或 CPU/分配/GC 收益。历史 0xC0000008 启动失败仍待归因，其他平台/后端和物理触摸未验证。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-sprite-init.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-sprite-init.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-sprite-init-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-sprite-init.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-sprite-init.json
```

## 第五十批：UIRenderer 基类与材质槽维护

### Native 状态与元数据边界

C++ 接管 UIRenderer 基类首次包装，复用既有实体/颜色服务并按原顺序初始化字段、调用实际材质绑定函数。单独使用 baseRenderer 可选元数据，避免旧播放器把基类当成已支持的 Label/Graphics/Mask 通用初始化；旧播放器忽略新字段并调用原 JSB 初始化，旧包在新播放器也保留原实现。

材质实际槽和实例仍由 C++ UIRenderer 持有；本批把 bindNativeMaterialSlots、syncNativeMaterialSlots、releaseNativeMaterialSlots 的兼容数组维护也移入 C++。原生模块通过既有长度 5 入口取得原 WeakMap 与函数引用，JSB 仅选择返回的内部函数。native-ui-materials.ts 虽未使用 jsb 后缀，但仅由四个 JSB 文件引用，不进入 Web 构建；其原函数体保留为旧播放器 fallback。

真实材质实例同步需要读取 parent，因此也按原描述符把 MaterialInstance 的 parent/owner 访问器接入 C++。实际父对象仍从原 nativeParent getter 获取，并保留该函数实际 .call 的选择；owner 仍读取现有 _owner 字段。没有新增类型或绑定入口，没有 C++ serialize/deserialize，没有新增智能指针或组件身份判断。共享 TS/导出清单/C++ 核心均未改。

### 材质同步与引用

绑定先通过实际 slice 取得原数组快照，选择 setMaterial 后读取实际自定义材质；保留自定义首槽跳过、共享槽和实例槽的原调用顺序。同步按原顺序读数量、每次条件调用实际 Math.max、维护当前实例和回调索引、设置数组长度，再同步共享材质和实例 owner。原生数量接口按 Number 契约使用。

同一实例在多个槽中时，保留原 callback slot；该槽被替换且不再有效时，先清除原 owner，再在剩余别名槽重新登记。外部 owner 不会被清除或接管。原生 null 槽与 JS 稀疏数组沿用 nullish 比较，保留原有空洞，不无条件写入 null。

释放先清空原弱绑定和属于当前组件的实例 owner，再调用实际 resizeMaterials，最后按原赋值引用选择顺序清空两个数组。中途失败保留已发生的写入；实例遍历失败调用实际迭代器 return，并传递原始错误。全局只增加原弱表及类函数句柄，不加入具体组件、材质或实例的强引用表，VM 清理前释放。

### 验收与尚未签收范围

开启/getter 各两次 VM，每次 132 个区间全部只执行 main.js 的夹具或用户函数，无引擎或空 URL 生成脚本。范围包含 UIRenderer 首次包装、空/非空槽、实例别名迁移、外部 owner、稀疏数组、绑定顺序、Math.max、释放部分失败、迭代器关闭、空后端及长度引用选择；还通过真实原生材质/实例验证同步、parent/owner 和释放。材质/绑定/组件弱引用回收，以及未加载组件重启和退出也纳入检查。[行为、覆盖与指纹](acceptance/native-2d-20261128/native-material-slots.json)

前一播放器比较 132 个区间，旧包缺少材质元数据时比较 116 个；关闭/仅组件配置比较 45/98 个区间。前批 Sprite、renderer、值和构造的 116/89/77/30 个区间全部无引擎脚本，首轮包装的已测残留清单归零。该结果只签收默认首次包装及指定维护函数，不能扩大为全部组件、资产构造或生命周期已原生化。

完整运行时回归，前批普通/getter 配置，三组 Camera/Canvas 及普通 Release 同资源 ON → OFF → ON 纳入门禁。五个 Release 播放器按最终代码构建；类型检查、15 套/115 项 Jest、HTML5 相同产物指纹、native/.clang-format / clang-format 12.0.1 检查纳入验收。正式记录校验播放器/包/夹具/探针/runner 的指纹，避免混用旧构建。无 VM 核心未改，继承旧日志并注明未重跑。

材质数组 Proxy/公开材质 API 包装仍可执行 TS，材质/实例构造和资产加载不属于本批同步采样范围。Widget、专有清理、排序开启、剩余数学/组件接口、ScriptComponent 适配以及内部接口隐藏继续迁移。完整组件初始化/清理、输入所有权、W3、整帧和默认推广仍未通过，EventDispatcher 保留。不签收通用零 API 进入或 CPU/分配/GC 收益；历史 0xC0000008 启动失败仍待归因，其他平台/后端和物理触摸未验证。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-material-slots.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-material-slots.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-material-slots-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-material-slots.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-material-slots.json
```

## 第五十一批：材质数组代理与公开材质 API

C++ 继续接管 native-ui-materials 的数组视图工厂、defineProperty/deleteProperty 两个 trap、别名实例解绑、五个公开材质方法和 sharedMaterials/materials 的 get/set。Material._onPassesUpdated 的 pass 缓存刷新也在 C++ 完成，避免数组缩短销毁实例时再次进入脚本维护函数。实际槽位仍由原生 UIRenderer 持有，脚本数组只是已有 API 的兼容视图。

JSB 通过原长度 5 初始化协议交接原型、描述符、WeakMap、fallback 父原型及 EDITOR/warnID 引用，并选择可选 view 返回函数。旧播放器没有 view 时继续使用原工厂，原有 bind/sync/release 不受影响。没有增加玩家类型或初始化入口；C++ 不实现序列化，没有新智能指针。共享 TS/Web 源码未改；native-ui-materials 仅由原生 JSB 模块引用。

### 数组与调用语义

视图保留原数组身份缓存、稀疏槽、描述符和 Proxy 不变量。非规范索引不发布原生槽，length 改动单独调用 resizeMaterialArray；已替换的旧数组或已释放 owner 的视图不再发布。实例原回调槽删除后迁移到剩余别名，全部移除后清 owner，外部 owner 不被接管。Object/Reflect/Number/String、slice/indexOf、迭代器和原生对象方法使用实际可观察调用，保留原错误与已发生的写入。

公开方法保持原默认参数、返回值、父原型 fallback 的实际 .call、getSharedMaterial 的空洞行为，以及实例同步次序。共享数组赋值先替换后清尾，实例数组赋值先清尾后替换，再调整原生与兼容数组长度。编辑器复制分支和旧数字参数警告保留原路径，但本批不签收这两个分支。索引/数量继续遵循公开 Number 契约，不扩大为非法对象或 BigInt 参数的兼容承诺。

每个视图的 trap 数据只由其闭包持有，不加入全局严格方法注册表；弱表保持原有可回收关系。全局登记只包含类方法及服务引用，VM 清理时释放。材质、实例、组件循环引用回收和保留未加载组件直至 VM 退出均纳入观测。

### 验收与后续门禁

普通/getter 各运行两次 VM，每次 165 个观测区间。仅 apiColdInstance 测得资产构造函数；其余区间无非 main.js 脚本，含数组增删、splice、非规范键、不可写/不可配置描述符、失效视图、真实材质 API 与 pass 缓存更新。旧播放器比较 165 个区间，旧包比较 160 个，关闭/仅组件比较 45/108 个。旧包没有公开材质元数据，故仍执行原包装。[覆盖、行为与构建指纹](acceptance/native-2d-20261128/native-material-api.json)

继承的材质槽 132 区间及此前 Sprite、renderer、值、构造等普通/getter 测试重新执行；运行时回归、三配置 Camera/Canvas 绘制和普通 Release 同资源 ON → OFF → ON 回退纳入门禁。最终五个播放器分别留存构建指纹，类型检查、15 套/115 项 Jest、HTML5 产物与前批一致、clang-format 12.0.1 按 native/.clang-format 检查纳入正式记录。无 VM 核心未改，旧日志明确继承而非重跑。

下一批优先拆解 apiColdInstance 的 Asset/Material/MaterialInstance 构造依赖，再处理排序开启、旧参数诊断和组件其余接口。资产加载、EDITOR、完整公开 API、完整组件清理、输入所有权、W3、整帧与默认推广尚未签收；EventDispatcher 仍保留。没有通用零 API 进入或性能收益结论，历史 0xC0000008 启动风险仍待归因，其他平台/后端与物理触摸未验证。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-material-api.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-material-api.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-material-api-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-material-api.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-material-api.json
```

## 第五十二批：Asset/Material/MaterialInstance 默认初始化

上一批 apiColdInstance 的覆盖记录包含 createMap、Asset._ctor、Material._ctor 和 MaterialInstance._ctor 四段引擎脚本。本批沿用既有长度 5 初始化协议，把这三个类型的默认包装初始化移入绑定私有 C++。Asset 交接工具模块和 createMap 的原始函数身份，Material 交接构造描述符，MaterialInstance 通过可选 initialize 标志启用构造接管；旧播放器忽略这些可选字段。没有新增类型或绑定入口，也没有为夹具向 cc 新增 MaterialInstance 导出。

Asset 按原顺序写入 loaded、引用计数、原生引用兼容对象、编辑器字段、回调表和文件字段；回调表仍为原有无原型字典。默认 createMap 的 Object.create、临时键写入和严格删除由 C++ 完成，实际 Object.create 的用户替换仍生效。导入的工具模块命名空间保持不可配置；薄壳只增加身份交接，没有新增表维护算法。

Material 先调用实际 Asset 父初始化，再建立属性和 pass 数组、登记监听，最后设置构造完成标志。MaterialInstance 先调用实际 Material 初始化、登记实例监听，再按原顺序读取 info.parent/owner/subModelIdx 并取得 passes。父 getter 的实际 .call、默认/nullish 与 truthy 选择、严格写入和原始错误保持。C++ 没有实现 serialize/deserialize，没有智能指针或新的组件身份判断，共享 TS/Web 未改。

### 父构造器覆写与引用

默认父 _ctor 和原生 .apply 直接由 C++ 调用。仅对服务自己创建、只含 apply trap 的原生严格函数代理读取其目标的被动属性描述符，不解包用户 Proxy。自定义 .apply、父级访问器或用户 Proxy 继续通过原构造函数交付，从而保留真正的 Arguments 对象、参数身份、异常及单次访问顺序。该兼容区间明确保留引擎脚本，不记为完整构造已原生化。

构造失败时不回滚原已写入字段：只读 _ref 之前的 loaded 写入保留，监听登记失败时 props/passes 已存在而构造完成标志尚未设置，回调表临时键删除失败时不写入 _callbackTable/_file。构造数据只持有类方法和服务引用，不把新资产或实例加入全局强引用表。夹具将临时资产限制在独立作用域，跨帧 GC 后检查 Asset、Material、MaterialInstance 及继承组件/视图的弱引用。

### 验收与剩余工作

普通/getter 各两次 VM，每次 174 个观测区间，仅 materialApplyOverride 这个显式特殊回退执行原 Material 构造脚本；冷实例、三个真实构造、带访问器的 info、只读字段、监听部分失败、Object.create 覆写及严格删除失败区间均无非 main.js 脚本。前一播放器比较 174 个区间，旧包比较 165 个，关闭/仅组件配置比较 45/108 个。[行为、覆盖与构建指纹](acceptance/native-2d-20261128/native-asset-init.json)

前批材质 API 的 165 个区间重新执行后全部无非 main.js 脚本；此前材质槽、Sprite/renderer/值/构造、运行时回归、三配置 Camera/Canvas 及普通 Release 同资源 ON → OFF → ON 回退纳入验收。五个最终播放器独立留存指纹；类型检查、15 套/115 项 Jest、HTML5 与前批相同产物和 clang-format 12.0.1 按 native/.clang-format 校验纳入正式记录。无 VM 核心未改，旧日志明确继承而非重跑。

下一批继续材质重建通知、懒 pass 访问与其余资产子类初始化，并审查是否仍有本可在原生完成的内部包装。自定义父构造 .apply 的完整原生实现、完整资产构造/加载、EDITOR、旧参数诊断、其余组件接口与清理、输入所有权、内部隐藏、W3、整帧和默认推广尚未签收，EventDispatcher 保留。没有通用零 API 进入、性能或启动可靠性结论，既有启动风险及其他平台/后端、物理触摸范围继续保留。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-asset-init.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-asset-init.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-asset-init-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-asset-init.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-asset-init.json
```

## 第五十三批：2D 资产构造链、缓存与材质通知

本批把 2D 资产默认父构造链和若干帧内维护包装移入原有绑定私有 C++ 服务。JSB 通过 assetRuntime/materialRuntime、MaterialInstance.runtime 交接已有原型、描述符、父类型和原方法身份；字段、默认值、注册顺序、缓存条件和通知算法全部在 C++。旧播放器忽略新字段，原函数体保留兼容回退。没有新增玩家类型、内部类导出或绑定入口，共享 TS/Web 源文件未改，没有 C++ serialize/deserialize 或新智能指针。

| 类型 | 本批 C++ 接管范围 | 仍需后续处理的典型路径 |
| --- | --- | --- |
| TextureBase | Asset 父构造、采样器/信息/hash 默认值；三个缓存 getter、采样器更新通知 | 销毁中的描述符缓存释放、格式/API 包装 |
| SimpleTexture | TextureBase 父构造、纹理默认值与监听登记；纹理 getter/更新通知 | 上传、图像依赖清理 |
| Texture2D | 实际导入的 SimpleTexture 父构造、mipmaps 初始化 | mipmaps/image 访问、加载/初始化同步 |
| ImageAsset | Asset 父构造、尺寸和内存图像默认值、source 的实际 reset 调用顺序 | 真实 reset、图像识别与同步、销毁 |
| SceneAsset | Asset 父构造、场景默认值、懒 get/set 与实际原生场景引用 | 资产加载及通用销毁/引用路径 |
| EffectAsset | Asset 父构造、hideInEditor 默认值 | 其余资产接口与加载 |
| Font、TTFFont、BitmapFont | 实际父构造链 | 字体加载、配置与兼容视图 |
| SpriteFrame | Asset 父构造、vertices 默认值 | 值视图、网格与纹理适配 |
| SpriteAtlas | Asset 父构造 | spriteFrames 代理与公开 API 包装 |
| RenderTexture、LabelAtlas | 通过原有继承获得上述原生构造；真实对象已验证 | 各自其余运行时包装 |

Material 的 passes 懒访问在未初始化时先调用实际 _ctor，再同步 getPasses，最后返回当前 _passes；onLoaded 先提交当前 _props 到 _propsInternal，再选择原生方法实际 .call。MaterialInstance 的 _onRebuildPSO 保留两次 owner 读取、方法选择、索引读取与回调顺序；destroy 直接返回实际 _destroy 的结果。原有内部 Renderer 默认空重建方法按原描述符接入 C++，用户覆写继续生效，不为它新增导出。

### 语义、引用与回退

构造按原父链选择：Texture2D 保留实际导入的 SimpleTexture，其他类保留实际 jsb 父类型查找。自定义父级 .apply/访问器继续通过保存的原构造函数交付真实 Arguments 对象，不误解包用户 Proxy。该特殊路径有引擎脚本，完整自定义构造原生门禁仍未通过。

纹理、采样器和信息缓存按原 truthy 条件加载；hash 仅严格为 0 时加载，null 不触发重取。保留实际原方法 .call、缓存 getter/写入及返回字段的顺序。SceneAsset setter 先设置兼容字段再调用实际 setScene；真实 Scene 引用交给既有 C++ 实现持有，清空后释放。ImageAsset source 参数只签收调用顺序，未把真实图像 reset/同步记为已原生化。全局只登记类型、方法和服务数据，新资产、纹理、场景仍通过原有弱关系与原生引用管理。

### 验收与下一步

普通/getter 各运行两次 VM，每次 224 个观测区间，只有 materialApplyOverride、textureApplyOverride 两个明确的自定义构造回退执行原脚本。11 类借用构造、12 类真实对象、真实纹理缓存、真实场景引用和清空、冷/热缓存、hash 严格条件、材质冷/热 passes、加载方法实际 .call、重建回调和真实渲染器默认通知均无非 main.js 脚本。前一播放器比较 224 个区间，旧包比较 174 个，关闭/仅组件比较 45/108 个。[行为、覆盖与指纹](acceptance/native-2d-20261128/native-asset-runtime.json)

前批默认资产初始化、材质 API、材质槽、Sprite/renderer/值/构造和运行时回归重新执行；三配置 Camera/Canvas、普通 Release 同资源 ON → OFF → ON 回退纳入门禁。五个最终播放器留存指纹，类型检查、15 套/115 项 Jest、HTML5 同产物及 native/.clang-format / clang-format 12.0.1 检查纳入正式记录。无 VM 核心未改，旧日志明确继承而非重跑。

下一批继续图像数据同步、Texture2D 加载与图像适配、SimpleTexture 上传/依赖清理及资产销毁路径，再处理 SpriteFrame/SpriteAtlas 和字体视图。完整资产构造/加载/API、特殊构造回退、EDITOR、旧参数诊断、组件剩余接口/清理、输入所有权、内部隐藏、W3、整帧和默认推广均未签收，EventDispatcher 保留。本批不宣称通用零 API 进入、CPU/分配/GC 或启动可靠性收益；既有启动风险、其他平台/后端及物理触摸范围继续保留。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-asset-runtime.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-asset-runtime.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-asset-runtime-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-asset-runtime.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-asset-runtime.json
```

## 第五十四批：图像同步、纹理传输与资产销毁请求

C++ 接管 ImageAsset 的 data/_nativeAsset/width/height、reset、_syncDataToNative、_setRawAsset 和 destroy 包装，以及 SimpleTexture.uploadData/_onAfterAssignImage、Texture2D.image/mipmaps/initDefault/onLoaded、TextureBase.destroy。实际图像字段、格式选择、尺寸提交、数据与 mipmap 上传、回调及调用顺序保留；真实内存图像和纹理引用/上传纳入测试。Canvas/Image 原型输入用受控对象验证适配，实际宿主实现及小游戏平台未签收。

直接依赖同时下沉：sys/PAL 的 hasFeature、依赖 getDeps 和内部缓存 get/has、默认 fastRemoveAt，以及 Asset 的 refCount/addRef/decRef/toString、原始/缓存/空 nativeUrl。保持实际特性查询、用户覆写、instanceof、.call、ArrayBuffer.isView 和 TypedArray 底层 buffer；引用递增/递减保持 ToNumeric、BigInt 和精确 Number 边界。命名 URL 仍调用实际 getUrlWithUuid/path 转换，自动释放仍调用实际释放管理器，完整资源加载/释放管理未签收。

Asset._nativeAsset 的描述符不可配置，不能在定义后替换。本批由既有 assetInitialization 返回可选 get/set，薄壳首次定义时选择原生访问器；旧播放器无返回值时保留原方法，原描述符和构造属性不变。其余 JSB 改动只交接原型、方法身份、服务引用和平台常量，不放入数据同步、循环、缓存或销毁算法。没有新增玩家类型/内部类导出或绑定入口，没有 C++ serialize/deserialize 或智能指针，共享 TS/Web 未改。

### 销毁队列与兼容

覆盖测试发现 TextureBase 保存的旧 CCObject.destroy 会进入旧脚本数组，而当前原生 deferred 提交不消费该数组。C++ 现在识别薄壳交接的两个默认 destroy 身份，将默认请求和内部保存的旧调用接入当前原生队列，保留 flags 读取、重复请求、旧入口的销毁告警、_destroy 调用顺序和实际 .call 覆写。只有内部 C++ 调用识别旧方法身份，不重写保存函数的代码。Root.batcher2D 的查询也在 C++，直接复用既有原生批处理释放接口；未引入会造成 Material 初始化循环的 Batcher2D 运行时导入。

暂停 Director 按原行为不自动提交 deferred；夹具显式调用当前提交入口后再跨帧 GC。前一播放器仍保留已销毁纹理的旧队列引用，当前普通/getter 两次 VM 均回收已销毁图像和纹理，其他弱引用也回收。这是已修复行为的对照证据，前一播放器的 collected=false 单独记录，不能把它当作当前播放器通过。

通用提交后的 _destroyImmediate/_destruct、类属性查询和生成字段清理仍执行脚本，assetDeferredFlush 明确记录残留。此批只签收请求、队列归属和适配包装，不能据此签收完整资产销毁、通用 CCObject 清理或整帧。自定义父 .apply 和命名 URL 转换继续保留原脚本，原错误和部分状态不回滚。

### 验收与下一步

普通/getter 各两次 VM，每次 269 个区间；只有 materialApplyOverride、textureApplyOverride、assetNamedURL、assetDeferredFlush 四个明确范围执行引擎脚本。真实图像创建/读取、纹理赋值/上传、真实销毁请求、原生文件访问器、内存/受控宿主同步、格式/特性、依赖移除、mipmap 顺序与部分失败、精确递减及 BigInt、释放通知顺序均有观测。前一播放器比较 269 个区间并保留旧队列失败证据，旧包比较 224 个，关闭/仅组件比较 45/108 个。[行为、残留与指纹](acceptance/native-2d-20261128/native-image-transfer.json)

前批资产运行时、初始化、材质 API/槽、渲染器和完整运行时回归重跑；三配置 Camera/Canvas 及普通 Release 同资源 ON → OFF → ON 回退纳入门禁。五个最终播放器留存指纹，类型检查、15 套/115 项 Jest、HTML5 相同产物，以及三个 C++/头文件的 clang-format 12.0.1 检查纳入记录。早期初始化循环失败和两次重叠启动的试跑已弃用，最终播放器测试全部串行。无 VM 核心未改，旧日志明确继承而非重跑。

下一批优先完成通用 CCObject 的销毁提交与字段清理，再推进命名资源 URL、自动释放管理、宿主图像和剩余资产视图。完整资产生命周期、组件剩余接口/清理、输入所有权、内部隐藏、W3、整帧和默认推广继续未通过，EventDispatcher 保留；无性能或启动可靠性结论，既有启动风险和其他平台/后端范围保留。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-image-transfer.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-image-transfer.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-image-transfer-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-image-transfer.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-image-transfer.json
```

## 第五十五批：通用 CCObject 提交与默认字段清理

上一批 assetDeferredFlush 的记录仍包含通用 _destroyImmediate、_destruct、类属性查询、compileDestruct 和生成函数。本批通过已有 objectDestruction.commit 元数据接管共享 CCObject 原型的这两个运行时方法，并让原生 immediate 提交通知直接交给 C++。JSB 只交接 EDITOR_NOT_IN_PREVIEW 和实际 errorID 身份；没有修改共享 object.ts，没有新类型或绑定导出，没有 C++ 序列化或智能指针。

_destroyImmediate 先检查 Destroyed，再选择实际可选 _onPreDestroy；非编辑器路径读取并调用实际 destruct，随后调用实际 _destruct，最后写回 Destroyed。空钩子跳过，非空但不可调用的钩子仍抛 TypeError；任意阶段失败保留已发生的状态，后续阶段不执行。重复销毁的诊断仍使用实际服务，诊断完整下沉未签收。同步重入保留原调用顺序，不增加新的 Destroying 防护改变行为。

通用 _destruct 复用已有 C++ 字段规则：普通对象清理 _id，Node/Component 仍跳过；字符串置空，对象/函数置 null，数值/布尔/BigInt/Symbol 保持；不清除非枚举或 Symbol 键。类属性、继承、访问器求值、每构造器 __destruct__ 缓存与原描述符保持。JIT 默认清理继续采用原来的非严格写入规则，只读写入不升级为异常，用户 setter 抛出的原始错误仍传递。没有在 C++ 执行 serialize/deserialize。

### 提交与专有包装

原生队列的 immediate 阶段检查当前 flags，再调用当前 _destroyImmediate，保留用户覆写；异常由实际 cclegacy._throw 报告，沿用既有异常处理。组件的 timers/preDestroy/release 路径保持原有调度。本批没有扩大为完整队列、所有对象生命周期或编辑器/非 JIT 支持完成。

真实资产清理还暴露三处包装，现一并移入 C++：SpriteFrame 先清纹理引用、释放可选网格，再清 _mesh 并调用可选父钩子；SpriteAtlas 调用实际 nativeClear，清兼容视图，再调用可选父钩子；BitmapFont 的 _destroy/clearNativeData 保持实际 .apply 和 rest 数组、原返回值，再依次释放三个缓存视图。网格/父类/方法覆写仍实际执行，完整 SpriteFrame 网格和字体视图 API 不属于本批签收范围。

### 验收与下一步

普通/getter 各两次 VM，每次 305 个观测区间，仅 materialApplyOverride、textureApplyOverride、assetNamedURL 三个已知范围保留引擎脚本。此前 assetDeferredFlush 已无非 main.js 脚本。新增范围覆盖钩子顺序、可选/不可调用钩子、三阶段原始错误与部分状态、同步重入、普通对象 ID/字段类别、冷/热缓存、只读与访问器顺序、九类真实资产基类请求/提交、延迟覆写和异常报告，以及三个专有清理包装。[行为、覆盖与构建指纹](acceptance/native-2d-20261128/native-object-commit.json)

前一播放器比较 305 个区间，旧包比较 269 个，关闭/仅组件比较 45/108 个。已跟踪对象在显式提交和跨帧 GC 后均回收；前一播放器也包含上批队列修复，因此本批不再把它记为保留旧纹理。普通测试对象显式定义 _objFlags，避免未绑定对象误用原生 flags 访问器；真实资产保持原生接口。

前批图像传输、资产运行时/初始化、材质、渲染器及完整运行时回归重跑；三配置 Camera/Canvas 和普通 Release 同资源 ON → OFF → ON 回退纳入门禁。五个最终播放器留存指纹，类型检查、15 套/115 项 Jest、HTML5 相同产物及 clang-format 12.0.1 检查纳入记录。无 VM 核心未改，旧日志明确继承而非重跑。

下一批继续命名 URL 转换与自动释放管理，以及剩余资产视图和其他帧内服务。完整资产生命周期、EDITOR、非 JIT、诊断、全部组件接口/清理、输入所有权、内部隐藏、W3、整帧和默认推广仍未签收，EventDispatcher 保留；无性能或启动可靠性结论，既有启动风险及其他平台/后端范围保留。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-object-commit.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-object-commit.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-object-commit-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-object-commit.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-object-commit.json
```

## 第五十六批：资源释放队列、引用检查及查询依赖

本批以 `2f62d8afec` 为基线。AssetManager.getReleaseManager、ReleaseManager.addIgnoredAsset/init/tryRelease/_freeAssets 和运行时 _free 改由私有 C++ 服务执行。排队保持 Asset instanceof、重复 UUID 替换、TEST 分支及单次 next-tick 登记；释放保持先移出待删队列、检查有效性/忽略名单/引用、移出资产缓存、递减并递归处理依赖、请求销毁、最后移除依赖记录的顺序。强制释放、循环内部引用和外部持有引用与旧播放器对照。异常保留原对象与已经发生的部分状态；不会在失败后自行回滚。

### JSB 与 Native 边界

director.jsb.ts 仅通过已有长度 5 的初始化槽位交接服务引用、原型描述符、原方法身份和平台常量，未添加释放、调度、遍历或 URL 算法。Cache、ReleaseManager、Config 等实现细节类没有新增脚本导出或绑定入口。C++ 复用既有私有派发服务，不新增智能指针，不修改共享 TS/Web，不在 C++ 实现 serialize/deserialize。

内部 C++ 调用识别规范 isValid、callInNextTick、setTimeoutRAF 与 getUrlWithUuid 身份并直接执行对应逻辑；真实覆写仍调用实际方法。公开直接调用原 misc/PAL 导出的方法仍执行原函数，不能据此签收所有工具 API 的 Native 化。循环引用临时数组和服务元数据仅按 VM 保活，VM 清理时释放；待执行函数只局部捕获其 owner、参数和重排状态，没有把实例登记到全局强引用表。

Cache.add/remove/clear/forEach/find/count，以及依赖 remove、Bundle.getAssetInfo/config/name 和 Config.getAssetInfo 一并迁移。保留实际键转换、继承属性、Symbol 排除、查找命中后重读、删除失败后的 count 及真实回调。命名 URL 的默认 Bundle 查找、配置查询和 options 适配由 C++ 执行，随后仍调用真实 transform/Task/Pipeline。测试覆盖 Bundle base/nativeVer 变化及追加自定义管线，完整 URL 转换门禁继续为 false。

### 验收与剩余门禁

普通/getter 各运行两次 VM，每次 45/46 个观测区间；仅 releaseNamedURL、releaseBundleURL、releaseBundleVersion、releaseURLCustomPipeline 四个范围保留非 main.js 脚本，其余选定释放/缓存/查询范围均为零。前一播放器比较 45 个区间，关闭/仅组件比较各 25 个。除受控 RAF 的去重、重排、回退、缺失全局和覆写测试，也通过真实宿主帧队列验证 Director 暂停时按原语义释放。资源、释放 owner 和回调在执行完后可回收，VM 重启结果一致。[覆盖、对照与指纹](acceptance/native-2d-20261128/native-release-runtime.json)

重跑前批普通/getter 各 305 个区间，前一播放器配新包、新播放器配前包也各跑两次 VM；其余完整运行时回归、三配置 Camera/Canvas、普通 Release 同资源 ON → OFF → ON、类型检查、15 套/115 项 Jest、HTML5 相同产物和 C++ 格式检查纳入本批记录。播放器全部串行运行。首次启动因 PAL 导入未解析而超时的试跑已弃用，修正相对导入后完成最终验证；GC 夹具也将检查移到独立作用域，避免测试自身持有局部变量。无 VM 核心未改，原日志明确继承而非重跑。

| 门禁 | 本批状态与后续 |
| --- | --- |
| 默认释放队列、递归引用检查与调度 | Windows/V8 运行时选定路径通过；仅签收对应行为与执行区间。 |
| 完整释放管理及所有权 | 未通过。构造、状态对象仍使用既有兼容对象；继续迁移场景 _autoRelease、常驻节点引用遍历，再收敛 Native 所有权。 |
| 完整 URL 管线 | 未通过。继续迁移 Task/RequestItem/Pipeline 的默认解析、版本与重定向组合，保持自定义管线调用。 |
| Editor、非 JIT、其他平台/后端 | 未通过。EDITOR 的 _free 保留原实现，不把运行时测试扩展为 Editor 结论。 |
| 整帧、内部隐藏及默认 Director 推广 | 未通过。继续既有输入/场景/系统/诊断和其他资源接口迁移，EventDispatcher 保留。 |

既有未解释的 0xC0000008 启动风险继续保留；本批不宣称启动可靠性、CPU/分配/GC 性能或全部公开 API 已迁移。一个 C++ 文件遵循 native/.clang-format，使用 clang-format 12.0.1 检查；后续各批也将此检查作为提交门禁。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-release-runtime.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-release-runtime.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-release-runtime.cjs <previous-player.exe> <exported-data> <before.json> BEFORE
node native/tests/2d-poc/run-release-runtime-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-release-runtime.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-release-runtime.json
```

## 第五十七批：常驻节点引用遍历与场景资产转移

本批以 `e51dd41942` 为基线。C++ 接管 ReleaseManager._addPersistNodeRef/_removePersistNodeRef/_autoRelease 和 AssetManager.releaseAll。常驻节点遍历依次访问当前组件及子节点；组件仅检查 own 属性，跳过 node/__eventTargets，按原规则扫描数组、普通对象及直接 Asset，跳过没有 UUID 的运行时资源。保留重复 UUID、容器访问顺序、真实 getter/方法、实时节点数组长度及逐次字段读取；先完整收集，再增加引用并记录节点依赖。解除登记按旧记录递减引用，再移出常驻依赖表。

场景释放先递减旧场景直接依赖及已转入的常驻依赖，保留原始 autoReleaseAssets 参数值；UUID 改变时移除旧 importer 记录。随后清空新场景已有 persistDeps，逐个常驻节点增加引用并追加其依赖。运行时创建场景缺少 importer 记录时，按既有行为补充 `{ deps: [], persistDeps: [] }`。同 UUID 切换、外层 for-in 的继承键、for-of 与 spread 分别调用实际迭代器，以及失败后已发生的引用变化均不回滚。

### 直接接入 Director

原生 Director 仍负责场景/常驻节点所有权及转换顺序。现有场景适配操作 1/2/3 和操作 4 的资产释放部分，优先进入私有 C++ 服务：直接发送常驻节点场景通知、构造当前常驻节点映射并转移资产引用、设置原始场景 ID 并收集/移除引用、调用实际 releaseAll。服务缺失时使用原场景适配器，兼容旧 JS 包。

快照使用原始 Node 指针和配对 addRef/release，在 UUID getter、迭代器和用户回调期间保持有效；脚本包装对象由局部数组持有。异常使用既有 NativeEventScope 错误信封转交，保留 Symbol 等原始值。常驻登记后收集引用失败时，仍保留已经发生的登记，与旧路径相同；没有新增智能指针、公开实现类或绑定入口。

当前默认发布包还会安装旧加载器的 `_autoRelease` 实例包装，并保存原类方法。仅替换原型会留下两段 TS 释放算法。本批通过既有 assetManagement 元数据增加实例描述符和既有 loader 身份，在 C++ 实现默认包装的调用与释放设置查询。保存的基类函数按私有身份识别为原生实现，真实 .call 覆写继续执行；releaseSettings 仅严格等于 true 时请求释放。没有新增兼容组件或扩大其支持范围，保留的是当前发布包已经执行的行为。JSB 不承载遍历、缓存、释放或异常算法，Web/共享 TS 和序列化保持原实现。

### 验收与剩余门禁

普通/getter 各运行两次 VM，每次 20 个区间，其中 16 个没有非 main.js 脚本。新增覆盖重复资产、own/继承/Symbol 属性、一层容器、生成资产跳过、子节点、未加载资源、同 UUID/运行时场景、原始释放策略、真实迭代器和释放设置、缺失记录异常、真实 ScriptComponent 与原生 Sprite 迁移、强制 releaseAll/purge，以及所有权错误的部分登记和 GC。[执行记录、对照与指纹](acceptance/native-2d-20261128/native-scene-release.json)

前一播放器运行当前元数据和全部 20 个区间；关闭/仅组件配置与缺少 assetManagement 的前包各比较 14 个通用区间。重跑 97 组前批回归（包含上批普通/getter 的 45/46 个区间）、三配置 Camera/Canvas 绘制及普通 Release 同包 ON → OFF → ON。类型检查、15 套/115 项 Jest、HTML5 相同 SHA-256 及三个 C++/头文件的 native/.clang-format / clang-format 12.0.1 检查纳入门禁。无 VM 核心未改，原日志明确继承而非重跑；全部播放器串行运行。

| 未通过门禁 | 当前证据与下一步 |
| --- | --- |
| 完整场景切换零引擎脚本 | directorTransition 的资产释放算法已消失，但加载/Prefab/反序列化准备、节点 getter 和窗口强制刷新通知仍有脚本；继续分离加载边界与其余运行时通知。 |
| purge 调度器直接执行 | 资产释放部分已在 C++，操作 4 的 scheduler 查询/unscheduleAll 仍走原适配器；继续接入既有原生调度器及脚本包装身份。 |
| 混合销毁完整 Native 化 | sceneReleaseFlush 仍执行 UIRenderer 的颜色/材质视图清理包装和 Sprite 的 fill-center 视图释放，继续迁移这些专有预清理；不能沿用通用提交门禁宣称全部销毁完成。 |
| 资产管理器 Native 所有权及完整 URL 管线 | 仍使用既有兼容状态对象。继续收敛状态所有权，迁移 Task/RequestItem/Pipeline 默认行为并保留实际自定义管线。 |
| 整帧、内部隐藏、默认 Director 推广与其他配置 | 保持未通过；EventDispatcher 保留，Editor/非 JIT/其他平台和后端等范围继续按原计划验证。 |

GC 初测发现夹具恢复临时资产映射后留下已销毁的测试对象，已修正夹具清理，再完成最终新旧对照。既有 0xC0000008 启动风险保留，本批不宣称启动可靠性、CPU/分配/GC 性能或全部场景接口已经迁移。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-scene-release.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-scene-release.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-scene-release.cjs <previous-player.exe> <exported-data> <before.json> BEFORE
node native/tests/2d-poc/run-scene-release-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-scene-release.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-scene-release.json
```

## 第五十八批：purge 调度器与 UIRenderer/Sprite 预清理

本批以 `f7f181ea94` 为基线。保留原有 core::Scheduler；C++ 接管的是当前公开调度器包装的身份及 Native 访问路径。Director._scheduler 的默认 getter/setter 和 Director.getScheduler 在 Native 安装原生方法。setter 仍先调用规范 ensureNativeScheduler、实际 native._setScheduler，再发布脚本身份；失败时不发布新身份。当前包装按 Director 的有效所有权保活，替换后释放旧包装，VM 清理时释放剩余引用。没有把旧 getter/setter 的闭包描述符留在全局元数据根中。

内部规范 ensureNativeScheduler 使用原有 WeakMap，保留真实 get/set、instanceof、当前 jsb._Scheduler 构造器及异常；没有新增逐实例强引用注册表。Scheduler.unscheduleAll 保留实际 unscheduleAllWithMinPriority 查找和原常量，后者直接调用已有原生调度器 `_dispatch`，复用 NativeEventScope 保留嵌套错误。原生派发方法只登记到私有调用表，不增加脚本导出。公共 ensureNativeScheduler 原函数仍保留，完整 Scheduler 构造和所有 API 不属于本批签收范围。

Director 场景适配操作 4 的调度器部分现直接在 C++ 查询当前公开 Scheduler 并调用实际 unscheduleAll，用户覆写继续执行；旧 JS 包没有新元数据时保留原适配器。共享 TS/Web 未改。四个 `.jsb.ts` 文件只补充原型/描述符、弱表、服务身份及当前包装引用，未添加缓存、调度或清理算法。

### UIRenderer 与 Sprite

UIRenderer._onPreDestroy 依次读取颜色视图并 detach、调用当前 Component.prototype._onPreDestroy.call，再仅对基类实例释放材质槽并清空后端。Sprite._onPreDestroy 按实际 home object 原型查询 super 方法，以当前 receiver 调用，再按原 nativeDestruction 条件释放材质；finally 始终调用当前 _releaseFillCenterView。保留父类错误、finally 继续执行、finally 错误覆盖原错误，以及实际方法/getter/.call 覆写。

颜色、材质、fill-center 的底层服务此前已在 C++，本批直接复用，不新增第二套实现。保留颜色及 fill-center 视图后销毁 Sprite，视图恢复可写数据并且不会保活组件/节点；普通/getter 各两次 VM 验证旧调度器包装、原生组件及节点回收。未引入智能指针或 C++ serialize/deserialize。

### 验收与下一步

普通/getter 各两次 VM，每次 23 个区间中 21 个无非 main.js 脚本。覆盖实际控制器构造、冷/热弱表、公开身份替换与借用查询、原始 WeakMap/派发异常、父类/派生清理、finally 顺序及错误替换、真实 Sprite 视图和提交、原生 purge 与回收。[完整覆盖、对照和指纹](acceptance/native-2d-20261128/native-runtime-cleanup.json)

旧播放器运行当前元数据和全部 23 个区间；旧包比较 11 个、关闭/仅组件配置各比较 9 个通用区间。前批 SceneRelease 的 directorPurge 和 sceneReleaseFlush 从有引擎脚本变为零；场景专项仅保留加载/通知及公开异常包装两类残留。重跑 99 组前批回归、三配置 Camera/Canvas、普通 Release 同资源 ON → OFF → ON；类型检查、15 套/115 项 Jest、HTML5 相同产物，以及两个 C++ 文件的 native/.clang-format / clang-format 12.0.1 检查纳入门禁。jsb_scheduler.cpp 的相邻代码同步由该格式器整理，没有改变其调度算法。无 VM 核心未改，旧日志明确继承，全部播放器串行。

| 未通过门禁 | 证据与后续 |
| --- | --- |
| Scheduler 完整构造/API | schedulerActualConstructor 仍执行共享 System/Scheduler/createMap 构造，继续迁移构造与剩余公开包装。 |
| Node 公共 destroy 与其他组件清理 | spriteRealDestroy 仍执行 Node 公共包装；本批只签收 UIRenderer/Sprite 预清理，其他类型逐项验证。 |
| 完整场景切换 | 加载/Prefab/反序列化边界、节点 getter、窗口强制刷新与公开回调包装仍有脚本。 |
| 资产所有权、URL 管线与整帧/默认推广 | 保持未通过；继续收敛兼容状态所有权和默认 Task/Pipeline，保留实际用户回调。EventDispatcher 保留。 |

首次编译暴露重复声明了已有 fill-center 枚举，已删除重复实现并复用现有服务。夹具也修正了 Color.x 归一化别名与 OFF 原生驱动能力判断，最终重新执行全部新旧对照。历史 0xC0000008 启动风险、非 JIT、Editor、其他平台/后端及物理触摸等范围不变；不宣称启动或 CPU/分配/GC 性能收益，也不以选定区间替代整帧门禁。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-runtime-cleanup.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-runtime-cleanup.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-runtime-cleanup.cjs <previous-player.exe> <exported-data> <before.json> BEFORE
node native/tests/2d-poc/run-runtime-cleanup-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-runtime-cleanup.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-runtime-cleanup.json
```

## 第五十九批：Scheduler 默认构造与 Node 公共销毁

本批以 `90e097a4ba` 为基线。C++ 构造代理包裹现有 Scheduler 声明，保持原 prototype、静态字段/继承及公开 constructor 身份，派生类和 Reflect.construct 使用实际 newTarget。默认父构造器为 System 时由 C++ 分配并初始化其字段；父构造器被更换时实际调用新父构造器，保留对象返回值和原始错误。随后按现有编译语义执行十个声明时的 undefined 写入，再依次初始化列表、两张字典和标志，保留继承 setter、只读属性失败及已经发生的部分状态。

字典创建按内部规范 createMap 身份执行 C++，仍查询实际 Object.create，保持字典模式的临时键写入/删除和失败顺序。公开直接调用原 createMap 并未因此全部 Native 化。Scheduler 的公开类型、cclegacy.Scheduler、prototype.constructor 和实例/派生类型保持一致；自定义 Symbol.hasInstance 也以公开构造器作为 receiver。构造不提前改变原来按需创建控制器的行为，完整调度器状态所有权和全部 API 另设门禁。

### Native 导出与旧配置回退

之前 scheduler.jsb.ts 仅被 Director/Component 作为副作用模块导入，核心公开出口仍为共享 Scheduler。现在 cc.config.json 只在 NATIVE 规则增加 Scheduler 模块映射，薄壳接收已有初始化槽位返回的可选 scheduler 构造器；旧播放器或关闭配置不返回它时继续选择原实现。与已有 event-target/view 等模块的模式一致，scheduler.legacy.ts 是共享 scheduler.ts 的精确源码快照，避免 override 模块自导入循环，供旧配置回退及声明原型使用；没有在薄壳新写调度算法。验收脚本校验其内容与基线共享源码完全一致，并逐项校验配置仅增加这一条 Native 映射。共享 Scheduler/System 与 Web 实现未改，HTML5 产物保持原 SHA-256。

### Node 公共销毁

在已有 nodeViews 元数据补充 nativeDestruction 标志后，C++ 安装 destroy/_destroyImmediate/destroyAllChildren，并将原生 _destroyNode 登记到私有直接调用表。复用既有 Node 强引用、延迟销毁、生命周期及清理服务，没有第二套销毁队列或额外绑定入口。destroy 返回实际 _destroyNode(false) 结果；_destroyImmediate 忽略 _destroyNode(true) 返回值。destroyAllChildren 按原逻辑保留一次子数组和长度快照，逐次读取当前下标并调用实际 destroy；回调改变数组造成的空洞及错误不被吞掉。

### 验收与剩余门禁

普通/getter 各两次 VM、20 个观测区间均无非 main.js 脚本。覆盖默认/派生构造、原始/代理 newTarget、原型降级、禁止无 new 调用、动态父类及对象返回、字段写入顺序/只读错误、字典失败的部分状态、原型 getter 和 Symbol.hasInstance receiver。Node 覆盖借用模式/原返回值、固定子数量、列表变更错误、真实父子与 Sprite、重复/延迟/立即销毁、事件一次交付和包装对象回收。[逐区间记录、校准与指纹](acceptance/native-2d-20261128/native-scheduler-constructor.json)

前一播放器配新包、当前播放器配旧包各比较 20 个区间；关闭比较 13 个，仅组件开启比较 19 个。前批 RuntimeCleanup 两次 VM 的 23 个区间现在全部无非 main.js 脚本，包括此前 schedulerActualConstructor 和 spriteRealDestroy 两个残留。重跑 101 组前批回归、三配置 Camera/Canvas 和普通 Release 同包 ON → OFF → ON；类型检查、15 套/115 项 Jest、HTML5 相同产物及两个 C++ 文件的 native/.clang-format / clang-format 12.0.1 检查纳入验收。无 VM 核心未改，原日志明确继承；播放器全部串行。

| 未通过门禁 | 后续 |
| --- | --- |
| 完整 Scheduler 与 System API | 默认构造和前批清理路径已签收，继续逐项迁移剩余公开包装与系统默认方法；控制器仍按既有弱表按需分配。 |
| 完整 Scene/Node 运行时与组件专有清理 | 继续拆分反序列化准备和纯运行时场景通知，迁移剩余 getter/API 与其他组件清理，不将公共 destroy 等同于全部节点生命周期完成。 |
| 资产所有权、URL 转换及整帧/默认推广 | 保持未通过；继续资源状态收敛和 Task/RequestItem/Pipeline，保留实际用户回调。EventDispatcher 与内部隐藏门禁不变。 |

最初导出仍指向共享类，加入 Native 映射后又暴露 override 自导入循环；均已修正并弃用试跑，最终以实际公开导出和覆盖记录验收。OFF 夹具按销毁能力区分借用接口，避免将不同配置的私有入口混作同一 API。没有新增智能指针、导出实现类或 C++ serialize/deserialize。历史 0xC0000008 启动风险及 Editor、非 JIT、其他平台/后端和物理触摸等范围继续保留，不宣称启动或 CPU/分配/GC 性能收益。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-scheduler-constructor.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-scheduler-constructor.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-scheduler-constructor.cjs <previous-player.exe> <exported-data> <before.json> BEFORE
node native/tests/2d-poc/run-scheduler-constructor-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-scheduler-constructor.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-scheduler-constructor.json
```

## 第六十批：Scheduler 公开调度、组件定时器登记与回调派发

本批以 `c3cd54b608` 为基线。复用原有 C++ Scheduler 的目标表、优先级排序、定时器和取消/启停算法；C++ 私有服务进一步接管公开实例接口的参数准备及结果处理，包括 schedule/scheduleUpdate、unschedule/unscheduleUpdate/unscheduleAllForTarget、pauseTarget/resumeTarget/isTargetPaused/isScheduled、pauseAllTargets/pauseAllTargetsWithMinPriority/resumeTargets，以及 setTimeScale/getTimeScale/update。此前已迁移的批量取消继续使用同一服务，不建立第二套调度状态。

### 职责与兼容边界

保留 schedule 的参数交换与 3–5 参数重载、repeat/delay 的 nullish 默认值、实际 Boolean/String、uuid/id getter 顺序、实际 macro.REPEAT_FOREVER、回调身份和诊断调用。pauseAllTargets 调用接收者当前的 pauseAllTargetsWithMinPriority；resumeTargets 按实时长度推进，并在读取数组项之前获取当前 resumeTarget。真实用户覆写、getter 及错误继续执行。

Component 薄壳原有的 schedule/scheduleUpdate 包装也由 C++ 接管：先判断实际 Component 类型，再使用真实 uuid 和 String、原有弱表及 `_trackComponentTimers` 登记，最后调用保存方法的实际 apply/call。这样保留 Director.setScheduler 之前已经登记的组件目标，以及启停、销毁与定时器的连接。JSB 仅增加已有 `_installNativeShell` 入口的 schedulerTracking 元数据；旧播放器忽略它并保留旧包装。schedulerRuntime 只增加诊断函数身份和原生回调选择，没有新增公开类型、脚本入口或 JSB 算法。

C++ 到期回调使用既有原生事件作用域，运行时读取目标的 update，保留 null/undefined 时跳过，并通过当前 Reflect.apply 交付 this、单个 double elapsed 参数与原始异常。回调取消或重建、同优先级顺序和异常后的 elapsed 继续由原 C++ Scheduler 决定。替换公开 update 后同步更新 SystemScheduler 保存的规范方法身份，避免原生帧误走脚本系统适配。VM 清理同时重置新选择；旧包没有选择元数据时仍走原有回调桥。

本批发现局部 V8 捕获器吞掉重新抛出的回调异常，已在离开作用域前 ReThrow 并复测原始 Error/Symbol 身份；失败试跑不作为签收证据。未新增智能指针，不实现 C++ serialize/deserialize，不更改 Web 或共享 Scheduler/System。

### 验收与计数口径

普通/getter 配置各两次 VM、30 个观测区间均无非 main.js 脚本；用户夹具回调仍按预期执行。覆盖定时器初始化/等待/到期、时间缩放、查询/取消/启停、更新优先级、实时批量恢复、目标键转换、真实全局函数和宏 getter、公开方法覆写、Reflect.apply、原始回调及 getter 异常、非法接收者、组件连接和脱离回调环回收。getter 配置在初始化前给控制器弱表安装访问器，验证真实访问。

前一播放器配新包、当前播放器配旧包各对照 30 个区间，所有区间都能观测到旧引擎脚本；OFF 和仅组件原生配置各覆盖 26 个适用区间。旧 TS Scheduler 的键转换、宏及回调调用约定与 Native-runtime 原有实现不同，因此不把四项 Native 专用约定强加给 OFF。

重跑 103 组继承回归、三配置 Camera/Canvas 和普通 Release 同包 ON → OFF → ON。继承记录逐区间核对业务结果及引擎函数次数，允许既有脚本消失，不允许增加其他引擎函数执行；每项差异保留前后记录。Scheduler 的 trace、priority、mutation、delay/repeat、共享键、异常、GC、系统身份及固定随机语料与前批相同。原生调用 API 计数为 `2,2,3,2,2`，包含 public/ensure/controller 调用；它与实际脚本执行计数不同，不能据此作性能结论。空场景 60 帧及 gap 的既有零进入记录继续单独核对。

组件定时器的首次继承试跑停在旧 API 计数断言：两个用户生命周期钩子中的原生查询使 userHooks 计数变为 10，纯原生启停各项仍为 0，实际钩子及定时器顺序不变。仅更新计数断言，保留此前 101 组成功记录，从 component-timers 续跑其余夹具、三配置绘制和发布回退。验收器验证成功前缀与续跑日志的准确拼接、106 个不重复 profile，并保存原失败和续跑日志指纹，不把失败试跑作为成功证据。

类型检查、15 套/115 项 Jest、Native 与 HTML5 构建纳入验收，HTML5 SHA-256 与前批一致。三个 C++/头文件使用仓库 `native/.clang-format` 和 clang-format 12.0.1 校验。无 VM 核心未改，原单测日志明确继承；所有播放器串行执行。[本批逐区间、回退、源码与产物指纹](acceptance/native-2d-20261128/native-scheduler-api.json)

| 未通过门禁 | 后续 |
| --- | --- |
| 完整 Scheduler API 与诊断 | 静态 enableForTarget 仍使用词法 IDGenerator；诊断格式化/输出仍调用原 TS，不抑制警告来满足零脚本计数。继续迁移并验证 ID 顺序、实际覆写及错误。 |
| Scheduler 原生状态所有权 | 控制器按既有弱表按需分配，回调及兼容视图仍保存于 VM。不能把本批 API/回调算法完成等同于完整状态收敛。 |
| 场景/组件其余运行时、资源与整帧 | 场景加载准备、其他组件清理、资产权威状态和 URL 管线继续迁移。内部绑定隐藏、完整输入、整帧签收与默认 Director 推广仍未通过。 |

保留历史 `0xC0000008` 启动风险及 Editor、非 JIT、其他平台/后端、物理触摸等未验证范围；本批不宣称启动可靠性或 CPU/分配/GC 性能收益。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-scheduler-api.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-scheduler-api.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-scheduler-api.cjs <previous-player.exe> <exported-data> <before.json> BEFORE
node native/tests/2d-poc/run-scheduler-api-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-scheduler-api.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-scheduler-api.json
```

## 第六十一批：System 默认接口、目标 ID 与系统回调

本批以 `6e4911b1e7` 为基线。C++ 接管 System 的 id/priority getter/setter、init/update/postUpdate/destroy 默认空方法及 sortByPriority；原生系统调度继续识别当前默认空方法并跳过 VM 交付。排序保留第一次读取双方 `_priority`，以及第一次比较未命中后重新读取左侧 `_priority` 和右侧公开 `priority` 的现有行为，不能把二者合并为一次缓存或简单相减。字符串、任意精度 BigInt、NaN、真实 getter/转换与原始错误使用已有私有运算服务处理。

### 目标 ID 与私有实例

Scheduler.enableForTarget 先读取 uuid，再按需要读取 id；两者均为假值时调用原模块私有 IDGenerator 的当前 getNewId，再写入目标 id。C++ 不建立替代计数器，不重新取随机种子，不在初始化时预读 ID。getNewId 按原顺序保存 prefix 的值、读取/转换并递增 id、执行 setter、调用递增结果的实际 toString，再执行加法。覆盖任意精度 BigInt、数字字符串、Symbol.toPrimitive/valueOf、前缀错误前的部分状态，以及 setter/方法覆写。

私有实例原先只存在于 Native-only `scheduler.legacy.ts` 的词法作用域，无法从普通 JSB 导入得到。本批在该模块末尾追加一次已有 `_installNativeShell` 的 schedulerIdentity 元数据登记，并补充 EDITOR 常量身份；没有增加 export、挂到公开类型的额外属性或初始化探测。验收器移除这两项元数据后，要求整个模块与共享 scheduler.ts 及前批 legacy 源码完全一致。这个模块在本批之前是精确源码快照，本批之后是原快照加 Native 私有登记，旧调度算法仍未改写。旧播放器忽略新元数据，OFF 保留原方法。EDITOR 调用原 getNewId，不据此签收编辑器路径。

System 描述符通过 schedulerRuntime 交接；IDGenerator 使用既有公开类和原型，没有新建绑定类型。IDGenerator 其他实例也使用同一原型实现，但公开 System 与 IDGenerator 的构造器仍为 TS，完整构造和状态所有权继续设门禁。C++ 无 serialize/deserialize，没有新增智能指针。

### 系统回调和显式 tick

系统 update/postUpdate 直接用现有 NativeEventScope/native_event_invoke 调用当前方法和当前 Reflect.apply，保留 this、单个 double dt、运行时赋值/原型/getter、回调中移除及原始异常。规范 Scheduler.update 仍交给原生 Scheduler，不误走用户系统适配；无方法覆写的默认空方法保持零进入。回调所属接收者的注册强引用、注销后的释放和 VM 清理策略沿用原实现，新回调选择在 VM 清理时重置，旧包继续使用原桥。

旧原生桥先把 getter 异常转换为 se::Value，会损失抛出的 Symbol；本批直接传递原始 VM 值。专项记录中前一播放器/新包和当前播放器/旧包均复现损失，当前普通/getter 均保留原值。普通 Error 的既有回归也继续通过。

专项发现显式 Director.tick 仍执行两段 TS 包装，因而一并迁移：单例接收者由 C++ 建立调用/错误作用域并调用实际 native.tick，错误原值交回调用者；借用到其他接收者时调用保存的旧方法的实际 `.call`，保留真实覆写和原始返回值。JSB 仅登记捕获的方法身份。其他 Director API、系统登记包装及公开构造器仍须继续迁移，不能以本项替代完整 Director 签收。

### 验收与后续

普通/getter 各两次 VM、27 个观测区间均无非 main.js 脚本，包含基本属性/空方法、排序、目标 ID、真实转换/覆写、借用 tick、系统回调和异常。前一播放器配新包校准 27 个区间，当前播放器配旧包校准 25 个；OFF 与仅组件原生各覆盖 21 个。后两种配置没有新增的私有实例元数据及原生系统回调入口，按各自适用范围比较。已登记系统的保活、注销回收及 VM 重启有直接证据。[逐区间、原始异常校准与指纹](acceptance/native-2d-20261128/native-system-runtime.json)

105 组继承 profile、三配置 Camera/Canvas 和普通 Release 同包 ON → OFF → ON 纳入验收；逐区间比较业务样本及引擎脚本执行次数，只允许已有脚本减少，保留实际前后差异。System 默认空方法与注销后均为零 API 进入，六个用户方法交付为六次；这与实际函数执行记录分开保存，不作性能结论。原有 60 帧稳态及 gap 的零进入记录继续独立核对，不推广为其他场景的整帧签收。

类型检查、15 套/115 项 Jest、Native/HTML5 构建及三个 C++ 文件的 native/.clang-format / clang-format 12.0.1 校验纳入验收。Web 产物哈希与前批相同，共享 Scheduler/System/IDGenerator 未改。Native-only legacy 保留既有 CRLF 换行，重新构建确认 Native 引擎包哈希相同；夹具始终使用原来同一份数据。无 VM 核心未改，相关日志明确继承。

| 未通过门禁 | 下一步 |
| --- | --- |
| System/IDGenerator 的完整实现 | 迁移公开构造、登记/查询等调用包装和其余运行时依赖，保留实例与父类身份、字段顺序及原始错误；EDITOR 另行验证。 |
| 完整 Scheduler | 诊断格式化/输出、兼容视图与原生状态所有权尚未收敛。目标 ID 算法完成不代表全部 Scheduler 门禁通过。 |
| 整帧、内部隐藏与默认推广 | 场景加载/其余组件清理、资源权威状态、URL 管线等继续按计划推进，EventDispatcher 保留。Windows 以外平台/后端、非 JIT、物理触摸、启动可靠性和性能仍未签收。 |

历史 `0xC0000008` 启动风险继续保留；没有将本批功能验收当作该风险已解决的证据。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-system-runtime.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-system-runtime.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-system-runtime.cjs <previous-player.exe> <exported-data> <before.json> BEFORE
node native/tests/2d-poc/run-system-runtime-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-system-runtime.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-system-runtime.json
```

## 第六十二批：Director 系统登记、运行控制与常驻节点公开接口

本批以 `f8290f1d8b` 为基线。继续使用 C++ SystemScheduler 的唯一登记表与排序/遍历、原生 Director 的状态和现有场景/资源服务。新增逻辑均位于原有 Native 私有运行服务；JSB 只在 directorScheduler 元数据增加单例描述符、规范 ensure/Scheduler、诊断和命名空间身份，没有新增用户公开类型、绑定入口或 TS 算法。共享 Director、System、Scheduler 与 Web 未改。

### 系统登记、查询与调度器替换

C++ registerSystem 依次写入目标 id、priority，再按原时机取得原生 Scheduler 控制器，最后在原生错误作用域中调用当前 `_registerSystem`。目标身份在读取实际原生方法之后产生；只有控制器为真值时才追加第五个参数。unregisterSystem 也使用原有身份和错误作用域。已登记接收者保活、重复登记、注销、优先级刷新和回调中增删仍由原有 C++ 服务处理，不复制数组或改写排序规则。

`_systems` getter 返回原生表的查询视图，修改返回数组不改变登记表。getSystem 仍读取接收者当前的 `_systems` 和实际 `.find`，C++ 谓词读取每个目标当前的 id，并严格比较原始值；不改为使用可能过期的字符串缓存，也不绕过用户 find/getter 覆写。

setScheduler 保留原来的两次 `_scheduler` 读取：第一次作身份判断，第二次在解析实际 unregisterSystem 后取得调用参数。随后赋值，再解析当前 registerSystem 和实际 Scheduler.ID，最后按优先级 200 登记。原生所有权继续在 `_scheduler` 赋值处发布。借用接收者、同步重入和出错前已经完成的解除登记/赋值保持原有顺序，不做自动回滚来掩盖部分状态。

### 运行状态与控制

`_scene/_paused/_invalid/_totalFrames/_systems` 访问器调用当前原生方法；公开 getScene/getTotalFrames/isPaused/root 及 pause/resume/startAnimation/stopAnimation 按接收者实际字段读写，保留借用调用、实际 getter/setter 和原始值。场景和帧数访问器的 setter 显式调用返回值也予以保留；条件控制 setter 仍忽略方法返回值。

单例 purgeDirector/reset/end 继续使用闭包捕获的原生实例，借用 `this` 不改变接收者。purge/reset 使用与显式 tick 相同的原生事件错误作用域，end 保留直接调用；三者忽略实际原生方法的返回值。默认箭头方法仍禁止 Reflect.construct，没有为迁移改变公开构造能力。原有 tick 复用抽出的同一作用域服务，先传播调用本身的错误，再交付原生回调留下的原始错误并恢复上层作用域。

### 常驻节点公开入口

addPersistRootNode 按实际 cclegacy.Node 类型进行判断，合法目标进入已有原生场景/资源登记；removePersistRootNode 使用相同原生服务，isPersistRootNode 读取目标的实际 `_persistNode`。类型/原生告警仍调用原来的 warnID，未抑制诊断或声称诊断已经 Native 化。

`_persistRootNodes` 查询保留当前 Object.create(null)、实际 getPersistRootNodes 返回的迭代器和逐项 uuid 属性转换。C++ 复用已有可迭代遍历服务，支持 Symbol/`__proto__` 键、用户覆写、getter 错误，以及关闭迭代器时原始错误优先于 return 错误的现有规则。真实节点的登记、查询、解除登记、销毁和回收另行验证，不以人工字典代替真实场景路径。

### 验收与后续

普通/getter 各两次 VM、36 个具名区间均无非 main.js 脚本，用户夹具方法仍按预期执行。覆盖系统实例/优先级、原生登记表视图、实际 find、调度器替换/重复请求、重复读取与部分写入、状态访问器的实际原生方法、借用调用、控制闭包/返回值/禁止构造、常驻节点迭代器关闭、真实对象身份和 GC。getter 配置在安装前给原生系统/常驻节点查询方法装访问器，确认实际访问且初始化没有预先探测。

提交前的释放审计补充验证了启动时 Scheduler 被替换后的回收，发现完整描述符快照会保留原 `_scheduler` getter 闭包。C++ 改为仅提取 ensure/warn/legacy 等所需身份，不保留快照；测试观察器也只保留原生单例，排除观察本身的保活干扰。未修复播放器在同一包/夹具中明确留下第 3 号弱引用（启动 Scheduler），最终播放器的四个弱引用在两次 VM 中全部回收。负例播放器、日志和夹具/包指纹保留在验收记录；释放修复后的全部配置和完整回归重新执行，先前试跑不作为最终签收产物。

前一播放器配新包、当前播放器配旧包各对照 36 个区间；两个关闭配置各覆盖 24 个适用区间。禁止构造的 TypeError 不执行旧函数体，单独校验其行为，不将其包装成旧引擎脚本校准。[逐区间记录、对照与指纹](acceptance/native-2d-20261128/native-director-api.json)

107 组继承 profile、三配置 Camera/Canvas 和普通 Release 同包 ON → OFF → ON 纳入验收；业务样本与前批比较，逐区间引擎函数执行只允许已有脚本减少，保留前后差异。60 帧稳态、帧间 gap、系统回调、组件定时器和之前的原始异常门禁继续独立检查。类型检查、15 套/115 项 Jest、Native/HTML5 构建以及一个 C++ 文件的 native/.clang-format / clang-format 12.0.1 校验纳入验收。HTML5 产物哈希不变；无 VM 核心未改，原日志明确继承而非重跑。

| 未通过门禁 | 继续实施 |
| --- | --- |
| 完整 Director | 公开构造、场景准备/切换与加载包装、渲染管线初始化等依赖继续下沉；序列化/反序列化仍由 JSB 负责。 |
| 完整 System/Scheduler 与状态收敛 | 公开构造、诊断、兼容视图和原生状态所有权继续设门禁。本批没有把登记包装迁移等同于所有状态已经收敛。 |
| 整帧、内部隐藏与发布 | EventDispatcher 与现有内部入口仍保留。其他组件、资源权威状态、URL 管线、平台/后端及场景覆盖继续按整帧计划推进，默认 Director 不切换。 |

历史 `0xC0000008` 启动风险、Editor、非 JIT、其他平台/后端、物理触摸及性能仍未签收。没有新增智能指针或 C++ serialize/deserialize。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-director-api.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-director-api.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-director-api.cjs <previous-player.exe> <exported-data> <before.json> BEFORE
node native/tests/2d-poc/run-director-api-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-director-api.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-director-api.json
```

## 第六十三批：场景入口、加载回调与批量创建控制

本批以 `058c4126a7` 为基线。原有 C++ Director 继续管理当前场景、常驻节点转移、旧场景销毁/释放、激活及事件顺序；本批进一步接管公开入口与回调编排。Director/Node/Scene 的 JSB 仅增加已有初始化入口的类、方法、事件和准备函数身份，没有增加绑定入口、公开类型或新 JSB 算法。共享 Director/Node/Scene、JSB 序列化工具及 Web 源码不改。

### 切换与加载入口

runSceneImmediate 在 C++ 按实际 SceneAsset 类型取出 scene，并使用原 assertID 校验实际 Scene 类型，然后在既有原生错误作用域调用当前 `_runSceneImmediate`。before/after 包装函数由 C++ 创建，分别直接调用用户函数的零参数及 `(null, scene)` 形式，保留 bool 状态、异常原值、忽略返回值和单例闭包接收者。原位置是直接调用，故没有额外引入 Reflect.apply。原生场景准备适配也直接解析当前 `_load`，不再经过 operation 0 的 TS 分支。

runScene 保留 SceneAsset 展开和 Boolean/assert 校验，读取接收者当前的 once 与 END_FRAME，登记一个 C++ 回调。交付时再读取当前 runSceneImmediate；回调不会保存在全局 strict-method 根表，待交付场景只随监听器保活，完成或取消后可以回收。真实 END_FRAME 交付与单独取消均纳入测试，不只直接调用人工回调。

loadScene 依次保留忙碌状态的重复读取、实际 bundles.find/getSceneInfo、BEFORE_SCENE_LOADING、`_loadingScene` 写入和 console.time，再调用实际 Bundle.loadScene。C++ 完成回调先执行当前 console.timeEnd，清空加载标记，再处理错误或解析当前 runSceneImmediate。同步回调、方法抛错前的部分状态、原始错误负载和接收者/参数不作重排。preloadScene 保留四个原参数 `(name, null, progress, loaded)`；缺失场景时仍构造当前 Error、调用实际完成函数并输出原诊断。

本批没有把默认 Bundle.loadScene/preloadScene、请求/任务/URL 管线或诊断格式化改为 Native。人工 Bundle 用于隔离入口行为，真实场景切换另有独立记录；加载帧的原有诊断没有为计数而关闭。

### 场景准备与序列化边界

Scene._load 的 `_scene/_inited` 控制、批量创建时机和原 native load 调用移入 C++，保留真实 oldLoad.call。Prefab 展开、target override、updateChildrenForDeserialize 继续调用原 JSB 准备函数，C++ 不实现 serialize/deserialize。初始化成功后才写 `_inited=true`；准备或后续同步出错时保留原来的部分状态和重试行为。

Node/Scene._onBatchCreated 的父节点/子列表读取、兄弟索引、固定长度遍历、事件、TRS 标志与调用顺序由 C++ 执行。Node 在存在待恢复组件时仍调用 JSB commitComponents；没有待恢复项时直接略过规范提交函数。Node 的位置、缩放、四元数和欧拉角同步也由 C++ 按原顺序读取向量、取得当前方法和坐标后调用，保留真实 getter、方法覆写及错误。遍历使用已有 JS 比较运算服务，不将任意长度强制简化为整数快照。

这只是准备流程的控制和运行同步迁移。未声称 Prefab/反序列化代码已经 Native 化，也没有因 `_inited` 为真而省略旧实现仍要求执行的反序列化子树同步。

### 验收、实际残留与下一步

普通/getter 各两次 VM、27 个具名区间中，16 个独立入口/控制区间无非 main.js 脚本；其余十一项保留脚本源码片段、完整函数指纹和执行次数。前一播放器配同一新包、当前播放器配旧包各校准 27 个区间，两个关闭配置各覆盖 24 个。残留区间逐函数与前一播放器的同包结果比较，只允许既有函数执行减少，不能用匿名函数名掩盖新脚本来源。[区间、回退、归因与指纹](acceptance/native-2d-20261128/native-scene-runtime.json)

| 已观测的脚本来源 | 后续职责 |
| --- | --- |
| Prefab 展开、target override、updateChildrenForDeserialize | 保持 JSB 序列化准备边界，加载/准备帧单独记录，不伪装为普通稳态帧。 |
| Node 的 parent/prefab/sibling-index 视图 | 继续将普通运行视图改为 C++；真实用户 getter/覆写仍按需执行。 |
| ScriptComponent 激活/销毁 dispatcher 与 internalOnDestroy | 将默认分派和属性适配迁入 C++，仅进入实际用户生命周期函数。 |
| Director 实际 on/emit 登记与事件转发、isCCObject 和 forceResizeAllWindows | 清除真实场景切换中的默认事件/窗口转发，保留用户监听器与实际状态变更。 |
| 诊断与默认 Bundle/加载管线 | 保留原行为并继续迁移；不能以人工 Bundle 的零脚本入口测试签收完整加载。 |

真实场景验证 before → BEFORE_SCENE_LAUNCH → onLoad/onEnable → launched → AFTER_SCENE_LAUNCH，以及后续 onDisable/onDestroy、旧 Scene/Node/ScriptComponent 回收。延迟场景交付和取消后也能回收，批量创建覆盖固定子数量、索引、变换顺序和原始错误。控制台/Inspector 会保留被记录的 Error 及栈上下文，GC 夹具改用原始字符串错误负载；新旧播放器均验证此隔离，抛出 Symbol 的原始异常另行测试，不将观察器保活误作引擎释放失败。

109 组继承 profile、三配置 Camera/Canvas 和普通 Release 同包 ON → OFF → ON 纳入验收。上一批启动 Scheduler 释放负例明确继承，当前 Director 专项在两个 VM 重查回收。类型检查、15 套/115 项 Jest、Native/HTML5 构建和一个 C++ 文件的 native/.clang-format / clang-format 12.0.1 校验纳入验收；Web 产物哈希保持一致。无 VM 核心未改，原日志继承而非重跑。

完整场景零脚本、完整 Director/组件分派/加载管线、原生状态所有权、内部绑定隐藏、整帧签收和默认推广继续未通过。历史 `0xC0000008` 启动风险及性能、Editor、非 JIT、其他平台/后端、物理触摸等范围继续保留，没有新增智能指针或 C++ 序列化算法。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-scene-runtime.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-scene-runtime.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-scene-runtime.cjs <previous-player.exe> <exported-data> <before.json> BEFORE
node native/tests/2d-poc/run-scene-runtime-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-scene-runtime.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-scene-runtime.json
```

## 第六十四批：场景事件、激活分派与运行视图

本批以 `a081a1663f` 为基线，清除第六十三批真实场景切换中的默认运行转发。使用已有私有 shell 元数据协议，没有新增玩家类型、绑定入口或 JSB 运行算法。C++ 改动遵循 `native/.clang-format` / clang-format 12.0.1；共享 Web 源码和 C++ 核心对象模型不改，不新增智能指针。

### Director 事件与原始参数

C++ 安装单例的 on/off/hasEventListener/removeAll/clear/emit，安装发生在早期监听迁移之前，避免初始化监听器继续保留旧 TS 分派闭包。借用 on 时仍调用当前 Director.prototype.on；重复登记、String(type) 求值顺序、实际 callback.name、Object.defineProperty、身份分配和 once 保持原位置。监听器包装只随原生监听记录保活，不加入全局 strict-method 根。

交付时执行原有 CCObject 严格有效性检查，失效 target 使用当前 off 解除；有效监听器仍调用实际 callback.apply，以 target 或 undefined 为 this。显式 emit 保留实际 String、rest 数组迭代器和当前 `_emit` 覆写。规范入口在 C++ 同步分派原始 V8 值，传递固定五个参数并截断多余参数；Symbol、大 BigInt 和对象身份不经过 se::Value 参数转换。该原始数组只在本次同步调用栈有效，没有异步悬空指针；嵌套派发各自持有自己的栈对象。错误沿原有原生错误作用域返回。

### 用户生命周期与 Node 视图

原生激活通知识别已登记的 dispatcher 身份，直接在 C++ 处理 preload/load/enable/disable、postActivate、destroy、schedule 及旧字符串协议。只在对应阶段解析实际用户方法，不预先读取用户 getter。schedule 继续取得当前 Scheduler 并调用 resume/pause，关闭帧调度时沿用既有组件调度器兼容路径。

批量 preload/load 与销毁错误仍交给实际 `_throw` 报告；其他错误写入当前激活调用上下文或交给报告器，保留 bool 状态、错误原值和报告器抛错行为。默认 internalOnDestroy getter 在 C++ 返回当前 onDestroy，用户实例覆盖仍生效。Component 状态元数据只复制必要身份，不保留描述符快照及其旧闭包。

Node active 保持共享 bit 的 Boolean 视图，setter 直接取得实际 setActive 并传入 Boolean 值，忽略返回值；默认路径不再执行 TS setter，用户覆写仍保留。Node `_parent` 按原顺序读取 `_parentInternal`、写 `_parentRef` 并重读；setter 保持内部赋值先于引用赋值。prefab 仍是序列化元数据的运行查询视图，兄弟索引仍使用原共享缓冲区，不建立第二套状态，也没有把 serialize/deserialize 迁入 C++。

### 窗口标志与薄壳边界

Native 专用 framework 模块选择 C++ forceResizeAllWindows，并把模块私有 forceResize 标志交给 C++ 持有。legacy 快照仅将该私有变量替换为可交接的私有属性，并追加身份元数据；去除这些变换后必须与原 framework.ts 完全一致。dispatchResizeEvents、窗口遍历和 builder 调用继续使用原算法，读取/重置 C++ 标志。只有 NATIVE 构建映射到新薄壳，Web 继续使用原模块及相同产物。

因此本批只签收强制刷新标志及入口，不签收完整渲染管线。现有内部入口也没有因本批复用而视为已经隐藏。

### 验收与后续门禁

普通/getter 各两次 VM 的 20 个专项区间无非 main.js 引擎脚本；前一播放器/旧包及两个关闭配置覆盖 13 个兼容区间。覆盖重复/once/重入、增删、失效 target、借用方法、实际 apply/迭代器/native 方法覆写、固定五参数、原始事件负载和异常，以及真实 ScriptComponent 加载/启停/销毁、批量错误报告、实际销毁 getter 和包装对象回收。[验收记录、源码与播放器指纹](acceptance/native-2d-20261128/native-transition-dispatch.json)

继承场景专项的 27 个区间中，18 个无引擎脚本；真实即时/延迟切换和释放仅剩 updateChildrenForDeserialize、Prefab 展开及 target override。其余加载错误/缺失/忙碌区间仍保留原诊断。报告按函数源码指纹保留归因，不签收包含序列化准备的切换帧为零脚本。

111 组继承 profile、三配置 Camera/Canvas 和普通 Release 同包 ON → OFF → ON 纳入回归。TSC、15 套/115 项 Jest、Native/HTML5 构建、三个 C++ 文件格式检查及 Web 产物哈希一致性纳入验收。无 VM 核心和历史启动 Scheduler 负例明确继承而非重跑。

触摸回调禁用 Node 的 BeforeCallEntered 计数在两个 VM 均由 122 增至 123。该探针也统计 V8 API 对原生函数的调用：本批 C++ active setter 通过该 API 调用实际 setActive，旧 TS setter 的一次执行则已消失，区间中没有引擎脚本。报告只允许这一个已定位的计数差异，并严格比较其余行为、脚本执行和计数。没有据此宣称回桥或性能改善；规范原生绑定直调仍可继续优化。

下一批先优化规范 setActive 的绑定直调，再继续公开构造与初始化、默认 Bundle/URL 加载、诊断及渲染管线；同时收敛状态权威并清理不必要的内部导出。完整 Director/System/Scheduler/资产状态、其他模块与后端、整帧和默认推广仍未通过。历史 `0xC0000008` 启动风险、CPU/分配/GC 性能、Editor、非 JIT、其他平台和物理触摸继续保留。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-transition-dispatch.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-transition-dispatch.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-transition-dispatch.cjs <previous-player.exe> <exported-data> <before.json> BEFORE
node native/tests/2d-poc/run-transition-dispatch-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-transition-dispatch.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-transition-dispatch.json
```

## 第六十五批：Node active 规范绑定直调

本批以 `c4b246ffef` 为基线，只改动一个绑定 C++ 文件。将原有 setActive 函数身份登记到既有 NativeNodeRuntime 私有方法表，在方法身份相同、接收者确属 Node/Scene 且原生对象仍存在时，直接使用 C++ Node::setActive。原生 Node 的引用保护、层级激活和通知顺序沿用同一个核心方法，没有引入第二套启停逻辑。

active setter 仍先按原语义取得实际 setActive。getter 返回规范函数时可以直调，用户替换函数和借用接收者继续使用原调用路径；Boolean 转换、忽略返回值、用户异常和对象回收不变。新增的 C++ 回调只供绑定内部使用，不增加 defineFunction、公开类型、声明、初始化入口或 JSB 算法。Web、JSB、构建映射和核心对象模型全部不改。

普通/getter/前一播放器各两次 VM 的 20 个专项区间均无引擎脚本；新观察器在启动前安装真实 Node.setActive getter，并验证它没有被绕过。关闭和仅组件开启各比较 13 个兼容区间。触摸禁用 BeforeCallEntered 在两个 VM 均由 123 降至 122，其他触摸计数、全部行为和脚本执行范围严格不变；这两个版本在该区间都没有引擎脚本。该结果只说明移除了一次规范函数的额外 V8 API 调用，没有签收 CPU/分配/GC 性能。[本批验收及指纹](acceptance/native-2d-20261128/native-node-active.json)

本轮重跑 14 组受影响回归：前一播放器触摸校准，Component 状态、Node 运行和 Scene 控制的普通/getter，Native 自动驱动、60 帧稳态、组件定时器、Widget，以及三配置 Camera/Canvas；另有当前播放器触摸专项、新增 API 专项和普通 Release ON → OFF → ON 回退。60 帧的帧内/帧间实际脚本执行及无用户工作时的进入次数保持为零。一个改动 C++ 文件使用原有 native/.clang-format / clang-format 12.0.1 检查。

上一批的 111 组完整基线、TSC/Jest/HTML5、无 VM 核心及历史启动负例明确标注继承而非本轮重跑，并验证相关源码、产物和日志指纹未变。下一批继续 System/IDGenerator/Director 等公开构造入口、默认加载和渲染管线、状态权威及内部导出清理。完整整帧、默认推广、其他平台/后端、Editor/非 JIT、物理触摸和历史启动风险继续保留；没有新增智能指针或 C++ 序列化。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-node-active.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-node-active.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-node-active-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-node-active.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-node-active.json
```

## 第六十六批：System 与 IDGenerator 运行时构造

本批以 `f439eeb69b` 为基线，在既有私有 shell 元数据包中交接两个已有公开类型的身份。C++ 返回构造代理，Native 专用薄壳只选择导出；没有新增公开类型、初始化入口或 JSB 算法。两个 Native-only legacy 文件保持对应共享源码的字节相同快照，供旧播放器及关闭配置使用。只有 NATIVE 构建添加模块替换，共享 System/IDGenerator、序列化和 Web 实现不改。

### 构造与可观察顺序

System 是基类构造器，C++ 先按实际 newTarget.prototype 创建对象，再依次写 `_id=''`、`_priority=0`、`_executeInEditMode=false`。写入沿用当前 Native 产物中的赋值语义，保留继承 setter、只读字段错误及之前已发生的写入。修改构造器的静态父链不会让基类构造器变成派生构造器，因此不额外调用替换后的父函数。

IDGenerator 同样先按 newTarget 分配对象，再取得当前全局 Math 和实际 random，以 Math 为接收者进行零参数调用。乘以 998 使用现有原生 ToNumeric 运算服务，支持真实 Symbol.toPrimitive/valueOf，保留混合 BigInt/Symbol 的错误；之后按 Int32 转换写 id，最后以默认 hint 处理 category 与 `'.'` 的加法并写 prefix。用户随机函数、getter、数值转换或前缀转换抛出的原值直接传播。category 转换失败时，之前的 id 写入仍存在。

构造代理保留原有类名、length、prototype、静态成员和全局实例身份；prototype.constructor 在原描述符仍匹配时指向公开代理。用户派生类的构造函数、字段和返回值继续按语言规则执行。两个公开类以普通函数方式调用仍抛 TypeError。newTarget.prototype 的 getter 只读取一次，非对象 prototype 使用当前 Realm 的 Object.prototype。

构造 trap 的参数数组只在实有首参数时读取下标 0，避免无参数调用错误地触发 Array.prototype[0]。专项同时校准该边界、实际随机 getter、转换 hint/顺序、只读字段、错误后的部分对象以及派生类和实例回收。

### 启动与状态边界

本批签收运行时公开构造入口。legacy 类声明仍用于原型、静态成员和回退，IDGenerator.global 仍在该模块的启动初始化中构造；保留其已有身份与计数，没有替换成新的全局生成器或回拨计数。启动零脚本门禁保持未通过。System 默认方法和系统回调继续使用已有 Scheduler 元数据接入；全部字段状态权威、独立模块支持和原生启动初始化仍须后续收敛。

这些边界不影响本批运行区间的实际执行验证，也不等同于完整 System/IDGenerator、Director 或整帧已经完成。C++ 没有实现 serialize/deserialize，没有新增智能指针。

### 验收与后续

普通/getter 各两次 VM、38 个具名区间均无非 main.js 引擎脚本。前一播放器配新包、当前播放器配旧包、关闭和仅组件开启各校准 38 个区间，保留真实旧构造函数的执行来源。新路径校验类名/静态/原型身份、派生与 newTarget、随机值及 category 的边界语料、原始 Symbol 异常、实际 getter/setter、部分写入和弱引用回收。[本批验收与指纹](acceptance/native-2d-20261128/native-base-constructors.json)

115 组继承回归、三配置 Camera/Canvas、60 帧与 gap 的实际执行、普通 Release ON → OFF → ON、TSC、15 套/115 项 Jest、Native/HTML5 构建和一个改动 C++ 文件的 native/.clang-format / clang-format 12.0.1 检查纳入验收。Web 产物哈希不变；无 VM 核心与历史启动负例明确继承，未记为重跑。

后续继续迁移启动全局初始化、Director 构造与初始化、默认加载/URL 和渲染管线，同时收敛原生状态和内部导出。整帧和默认推广保持未通过；历史 `0xC0000008` 启动风险、性能、Editor、非 JIT、其他平台/后端和物理触摸等范围继续保留。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-base-constructors.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-base-constructors.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-base-constructors.cjs <previous-player.exe> <exported-data> <before.json> BEFORE
node native/tests/2d-poc/run-base-constructors-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-base-constructors.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-base-constructors.json
```

## 第六十七批：Director 运行时构造与内部初始化

本批以 `a621957152` 为基线。NATIVE 构建将 Director 模块映射到导出选择薄壳，原模块的字节相同 legacy 快照保留原单例与回退；共享 Director、组件调度器、激活器、iterator 及 Web 源码不改。JSB 仅交接已有类型/原型/函数身份与选择公开 Director，保留 DirectorEvent、原单例、静态成员和五个命名空间类型。没有新增内部类、声明、脚本绑定入口或 JSB 运行算法。

### 原生构造职责

C++ 按 Director 的实际静态父链调用 super，以真实 newTarget 构造基对象；父函数返回对象、抛错以及原型 getter 的行为保持原顺序。然后依次建立组件调度器、激活器、标志/场景字段、独立 Scheduler、系统数组与常驻节点对象。赋值仍经过实际 setter，只读字段或中途异常保留已完成的写入。不会因是单例类型而把新实例替换成全局 director，也不会重置全局帧调度器。

默认组件调度器的 deferred 数组、三个 invoker、九个 iterator 及回调身份在 C++ 构造时完成；激活器同时建立空激活栈。没有将初始化推迟到后续访问。现有内部原型只用于保持兼容对象的身份与方法合同，真实场景生命周期仍由既有 C++ 核心服务执行，不增加脚本内部构造器导出。实例和内部容器互不共享。

C++ 保留实际 unscheduleAll/reset getter 和覆写、invoker 的动态父构造器，以及 iterator 字段 setter。规范方法身份在脚本修改 getter 之前以描述符交接，不在初始化中探测用户 getter；仅保存必要的类型、原型和函数，不保存原单例的调度器实例或完整描述符快照。

原组件调度器的 JSB 帧适配通过实际 Function.call 调用 reset。该内建方法被显式覆写时继续走原调用路径，不能为零计数而跳过用户观察；此区间仍有 MutableForwardIterator、LifeCycleInvoker、ReusableInvoker、unscheduleAll 和旧适配闭包，按源码指纹与前一播放器同包结果比较，没有新增来源或增加执行次数。

### 派生类回收负例与修复

专项先临时替换 ReusableInvoker 的父构造器，再恢复并创建规范实例。原手工分配路径保持了字段行为，但 V8 的 `initial_map.constructor` 仍指向临时父函数，经其闭包保留测试上下文和 Derived 类。堆快照的强引用路径已定位，前一播放器同夹具能够回收，未把该问题归为观察器或直接放宽 GC 门禁。

规范 invoker 分配改用未导出的原生空构造函数刷新 V8 派生映射，再由 C++ 写入完整状态；实际自定义父构造器仍按原路径调用。修复后普通/getter 各两次 VM 的派生类、实例、内部调度器及激活器均可回收。临时堆诊断探针已恢复为原文件，最终三个诊断播放器检查不包含该诊断入口；负例保留二进制、日志、堆摘要指纹及强引用路径，不进入产品绑定。

### 验收与剩余边界

普通/getter 各两次 VM、17 个区间中 16 个无非 main.js 脚本；显式 call 覆写区间单独保留上述五个来源。前一播放器配新包、当前播放器配旧包、关闭及仅组件开启各校准 17 个区间。关闭配置显式解除测试监听器，遵守旧回调池的保活行为；Native EventTarget 的自引用监听器不解除也可以随实例回收。[验收、负例与归因](acceptance/native-2d-20261128/native-director-constructors.json)

117 组继承回归、三配置 Camera/Canvas、60 帧及 gap、普通 Release ON → OFF → ON、TSC、15 套/115 项 Jest、Native/HTML5 构建和一个改动 C++ 文件的 native/.clang-format / clang-format 12.0.1 检查纳入验收。Web 产物哈希一致，无 VM 核心和历史启动负例明确继承而非重跑。

本批只签收运行时构造及默认内部初始化。单例仍在 legacy 模块中先完成启动，之后交接公开构造代理；非单例 Director 的运行 API、完整内部服务 API、通用 iterator API、原生状态权威和内部隐藏继续迁移。没有把兼容对象视为新的核心调度权威，也没有签收完整 Director 或整帧。下一批继续启动初始化、这些运行接口及加载/渲染管线；历史启动风险、性能、Editor/非 JIT、其他平台/后端和物理触摸范围保持未通过。没有新增智能指针或 C++ 序列化。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-director-constructors.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-director-constructors.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-director-constructors-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-director-constructors.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-director-constructors.json
```

## 第六十八批：Director 单例与全局生成器启动构造

本批以 `f514d3c3ba` 为基线，继续迁移上两批保留的启动构造。改动限于 Native-only legacy 模块、已有绑定的可选身份元数据及 C++ 实现，不改共享 Director、IDGenerator、组件调度器或 Web。没有新增内部类、用户导出、初始化绑定入口或智能指针。

### 私有服务身份与单例构造

Native 专用组件调度器快照仅在末尾交接已有 OneOff/LifeCycle/ReusableInvoker、iterator 和三个 invoke 函数的身份，不导出额外符号。C++ 只保存这些必要身份，不要求临时构造 ComponentScheduler 或 Director 来获取默认形状。实际调度、激活、invoker/iterator 初始状态仍由上一批 C++ 实现建立。

Director 的 Native legacy 模块在原单例创建位置请求 C++ 构造器，然后只选择该构造器或旧实现。状态在该位置完整建立，之后才写 Director.instance 和 cclegacy.director。公开导出阶段复用同一构造代理，原型的 constructor、Director.instance、公开 Director 与 cclegacy.Director 保持一致；缓存挂在原类型的 V8 私有键上，VM 清理时释放键和服务身份，不新增面向用户的缓存接口。

旧播放器忽略新的可选元数据时仍使用原构造器；新播放器加载旧包时仍从原模板路径建立运行时构造。两个方向继续可用，没有同时推进两个 Director 或帧驱动。

### 全局生成器初始化

IDGenerator 的 Native-only 快照在类声明前取得私有 C++ 初始化函数，静态 global 字段在原来的求值位置选择该函数或原构造器。C++ 按当前类原型分配实例，复用运行时构造的 Math.random、ToNumeric、Int32 与 prefix 写入实现。没有创建替代生成器、额外消耗随机数、重建已有实例或回拨计数。

类定义和静态字段的绑定选择仍由模块求值完成；本批只移走构造函数体，不把整个应用启动或所有模块求值签收为零引擎脚本。C++ 仍不实现 serialize/deserialize。

### 实际启动观测与验收

观察器在 System.import('cc') 之前安装，在模块实际选择的构造器外包裹夹具代理，只记录其同步执行范围，未另行创建测试实例或延后初始化。普通/getter 各两次 VM 中，idGlobal → director 各构造一次，两个区间均无非 main.js 脚本；实际随机 getter 读取一次，组件 reset 与 activator reset getter 各读取一次，初始化元数据期间没有预读。

构造返回时，Director 标志/场景字段、独立 Scheduler、系统和常驻数组、三个 invoker 的九个 iterator、deferred 数组与激活栈均已完整就绪。观察器保存的对象与最终公开单例严格相同；全局生成器验证初始种子范围、prefix、当前计数连续性和后续 getNewId。VM 重启后重新建立相同职责。

前一播放器配新包保留两个真实 legacy 构造的正向校准。旧包、关闭与仅组件开启缺少这些启动观测点，只比较已有公开身份和运行行为，不把“没有记录区间”作为零脚本证据。[本批验收与归因](acceptance/native-2d-20261128/native-bootstrap.json)

119 组继承回归、三配置 Camera/Canvas、60 帧及 gap、普通 Release ON → OFF → ON、TSC、15 套/115 项 Jest、Native/HTML5 构建和一个 C++ 文件的 native/.clang-format / clang-format 12.0.1 检查纳入验收。Web 产物哈希不变，无 VM 核心、历史堆负例和启动风险明确继承，不记作本轮重跑；当前 Director 构造专项重查派生类及实例回收。

下一步继续非单例 Director 与私有服务运行 API、状态权威、默认加载/URL 和渲染管线，并清理不必要的内部接口。模块整体启动零脚本、所有内部隐藏、完整整帧和默认推广仍未通过。CPU/分配/GC 性能、Editor/非 JIT、其他平台/后端、物理触摸及历史 `0xC0000008` 风险继续保留。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-native-bootstrap.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-native-bootstrap.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-native-bootstrap.cjs <previous-player.exe> <exported-data> <before.json> BEFORE
node native/tests/2d-poc/run-native-bootstrap-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-native-bootstrap.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-bootstrap.json
```

## 第六十九批：Director 初始化与管线监听登记

本批基于 `8c14c12514`，C++ 接管 `Director.init` 和 `setupRenderPipelineBuilder`。JSB 只导入 Root/deviceManager 并登记现有类型、设备服务、macro、cclegacy 和事件身份；没有增加脚本类型、绑定入口或薄壳算法。共享 Director、Root、System、Web 源码及模块映射不改。

初始化依次重置帧数/暂停状态，以当前 Scheduler 和优先级 200 登记系统，创建 Root、写入接收者并以新建空 rootInfo 调用实际 initialize，然后调用实际管线设置方法。系统循环按每次读取的 `_systems.length` 和 `_systems[i]` 推进，初始化中追加的系统继续执行，getter、替换、异常及此前写入保留原语义。完成后以一个 INIT 参数调用实际 emit；各步骤的返回值不改变流程。管线登记保持宏名严格比较、缺失 rendering/root 的短路、两次 Root 读取和三次 rendering 读取，以及实际 on/forceResizeAllWindows 的访问顺序、参数和接收者。

观察器在应用真实调用 init 时同步采样，普通/getter 各两个 VM。前一播放器配新包、当前播放器配旧包提供旧 init/setup 的正校准；两个关闭配置验证借用 API 行为，缺少实际启动观察时不记作启动零脚本。专项覆盖系统追加、空系统、rootInfo 独立性、实际方法 getter、异常身份和部分状态、无管线/无 rendering/无 Root 及监听器登记。借用 init 的 Root 分配仅由 main.js 的测试 Proxy 创建兼容对象，避免重复原生 Root 构造改写 `Root::instance`；应用实际 Root 仍完整构造。

实际启动范围内仍执行 Root `_ctor`/initialize、设备 getter、PipelineEventProcessor、设置、动态图集 init/空 enabled setter、Widget 的 INIT 监听闭包和管线 getter；验收保留全部来源及引擎函数的产物偏移/源码指纹，没有以排除子调用或延后执行宣称启动零脚本。借用 init 在测试 Root 下仍执行真实 gfxDevice getter；五个管线/短路区间和登记前异常区间没有非 main.js 脚本，不能据此签收 Root 本身。[完整采样与验收](acceptance/native-2d-20261128/native-director-initialization.json)

121 组继承回归、三配置 Camera/Canvas、60 帧及 gap、普通 Release ON → OFF → ON、TSC、15 套/115 项 Jest、Native/HTML5 构建纳入本批。C++ 修改按 `native/.clang-format` / clang-format 12.0.1 校验，保存一个文件的检查日志；Web 产物哈希与上一批相同。无 VM 核心和历史负例明确继承，不记作重跑。

下一批继续 Root 构造、设备/设置访问、渲染初始化及管线，再补齐非单例和私有服务 API、状态权威与内部隐藏。实际启动零引擎脚本、完整管线、整帧和默认推广门禁保持未通过，其他平台/后端及历史启动风险不变。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-director-initialization.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-director-initialization.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-director-initialization.cjs <previous-player.exe> <exported-data> <before.json> BEFORE
node native/tests/2d-poc/run-director-initialization-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-director-initialization.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-director-initialization.json
```

## 第七十批：Root 构造、初始化与查询依赖

本批以 `90a1138b7b` 为基线。Root 已由 C++ 创建真实对象，本次将 `_ctor` 与 initialize 的运行流程迁入 C++，同时接管其 dataPoolManager/pipelineEvent 视图、DeviceManager 的两个 getter、Settings.querySettings 和私有 PipelineEventProcessor 的 on/once 包装。JSB 只向原有初始化入口增加现有类型、服务、原型和描述符身份，没有新算法、新脚本绑定或内部类导出；共享及 Web 实现和模块映射不改。

### 构造、初始化和查询顺序

C++ 先写设备，再按实际两次 DataPoolManager 读取决定构造，保留 `&&` 的原始 falsy 结果。两个 Map 在各自实际构造时读取全局类，随后写 batcher、构造完整管线事件对象并调用实际监听登记。管线事件保持原类型和原型，调用当前静态父构造器并传递原 newTarget，接收父构造器返回的替换对象；两个方法别名按各自 lexical super 原型及实际接收者读取，再经实际 setter 写入。不会先构造 TS PipelineEventProcessor 或创建额外的原生 Root。

initialize 保留 `_initialize` 方法读取、swapchain getter、设置方法与 Category.ANIMATION、布局 fallback 和数据池访问的原顺序。传入的 info 与各步骤返回值不改变流程；falsy 布局每次生成独立空数组，optional chain 只跳过 null/undefined 数据池，其他无效值继续产生 TypeError。querySettings 保留 override 优先级、存在但为 undefined 的值、null 返回、继承属性、`in` 与后续 `get` 的重复字段读取、symbol/对象键转换、Proxy 和用户异常身份。设置加载及存储权威仍沿用既有模块，未把查询迁移等同于完整 Settings 迁移。

### 复现的边界与回收

专项让 eventTargetOn setter 改变 PipelineEventProcessor.prototype 的父原型，再检查 super.once。首版 C++ 仅缓存一次父原型，新用例在保存的播放器中失败；修复改为每次别名读取前重新取得 lexical home 原型，保留 setter 之后的可观察顺序。最终普通/getter 和旧实现校准均覆盖此边界，负例保留播放器、入口、日志及指纹，不放宽断言。

另一个夹具负例来自在模块加载期间安装公共 EventTarget.on getter，阻断了其他引擎对象的方法赋值；该夹具改为只在同步 Root 调用内安装/恢复 getter，初始化元数据的提前读取用独立的 DataPoolManager getter 检查。此夹具修复不涉及产品代码；与上述真实 super 读取修复分开记录。

每个 Root 的两个 Map 和管线事件状态在 `_ctor` 返回前完整建立。原生默认事件测试覆盖 on/off/once/emit、固定转发参数、原始返回值及自引用监听器循环；恢复真实父构造器后，临时父函数也必须回收。关闭配置显式移除旧监听器再回收，遵守旧回调池的约定。C++ 只保留必要的类型/服务身份，不保存整个描述符快照或临时 Root 实例；没有新增智能指针。

### 验收和后续

普通/getter 各两个 VM 的 31 个区间均无非 main.js 脚本，其中两个区间围绕应用真实 Root `_ctor` 与 initialize 同步采样，没有转移工作到观察范围之外。其他 API 用普通对象借用方法，避免改写 `Root::instance`。前一播放器配新包、当前播放器配旧包是旧 Root/设备/设置执行的正校准；两个关闭配置缺少真实启动观察，不据此签收启动零脚本。[完整区间、负例及指纹](acceptance/native-2d-20261128/native-root-initialization.json)

123 组继承回归、三配置 Camera/Canvas、60 稳态帧及 gap、普通 Release ON → OFF → ON、TSC、15 套/115 项 Jest、Native/HTML5 构建和一个 C++ 文件的 clang-format 12.0.1 / `native/.clang-format` 检查纳入本批。Web 产物哈希不变，无 VM 核心和历史负例明确继承而非重跑。

零脚本结论限定于当前 richtext 构建的两个 Root 启动区间。可选骨骼 DataPoolManager/纹理池方法没有签收；Root 的模型/灯光/池 API、全部状态权威和管线创建仍待处理。外层 Director.init 实测余下四个引擎函数为动态图集 init/空 enabled setter、Widget 的 INIT 闭包及 forceResizeAllWindows 导出 getter，另有适配层画布 width/height getter；验收分别保存两份脚本的指纹和函数偏移。下一批继续这些实际启动残留与渲染管线。整个 Director 启动零引擎脚本、完整 Root/管线、内部隐藏、整帧和默认推广仍未通过，其他平台/后端及历史启动风险保持开放。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-root-initialization.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-root-initialization.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-root-initialization.cjs <previous-player.exe> <exported-data> <before.json> BEFORE
node native/tests/2d-poc/run-root-initialization-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-root-initialization.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-root-initialization.json
```

## 第七十一批：Director 初始化启动残留

本批基于 `52c6cf2b31`，迁移上批实际 Director.init 中剩余的四个引擎函数和两个适配层 getter。Widget INIT 入口、DynamicAtlasManager.init/原生 enabled 访问、只读 forceResizeAllWindows 导出 getter 的原生读取，以及已识别内置 HTMLCanvasElement 宽高 getter 均由 C++ 执行。没有新增脚本类型、绑定入口、智能指针或序列化算法；Web 和共享源文件不改。

### 原生职责与薄壳边界

Widget 模块的 Native-only 快照只在原登记位置选择 C++ 回调或原箭头函数，保留 INIT 监听器的插入顺序。C++ 回调动态读取 manager.init，以 manager 为接收者、零参数调用，忽略事件参数和方法返回值，保留 getter/方法异常；回调不能被 new。临时回调与 manager 由普通 VM 函数数据关联，不进入全局强根表，专项验证二者可以同时回收。

动态图集 Native-only 快照保留原算法，只在末尾交接原型和 macro。C++ init 保留 CLEANUP_IMAGE_CACHE 的实际 getter 和布尔取反，再通过实际 enabled setter 写入；当前原生 setter 保持原本的空实现，不读取 this 或转换参数。enabled getter 保留 `_enabled` 原始值。本批未签收动态图集的完整构造、其他 API 或全部状态。

Native 管线导出薄壳保留原来的 rendering 导出和 cclegacy 赋值，只增加只读 getter 身份和实际选中函数的交接。C++ 对原 getter 作私有标记，原生调用按相同身份读取选中值，不执行该薄壳 getter；原模块属性、只读描述符和脚本直接读取行为不变。没有跳过用户替换的其他 getter。

Root 薄壳只交接画布类身份，来源识别、原型检查和 getter 适配全部在 C++。仅接受内置适配脚本来源及已识别的 `_width`/`_height` 直接读取形式；使用 V8 的内建 FunctionProtoToString，不调用用户 toString。保留 setter 身份、原始字段值、借用接收者和错误行为。用户 getter、类型代理及未知适配层实现保留实际调用，不对它们声明零引擎脚本。专项将适配 getter 改为等价的 Reflect.get 形式，验证它仍执行并出现在采样中，而非被错误地按旧 schema 代替。

### 实际启动验收与管线清单

普通/getter 各两个 VM 的完整实际 Director.init 区间无非 main.js 脚本；用户预先安装的画布 getter 仍调用，实际 Widget init 与 macro getter 次数和异常身份经过验证。11 个 API/失败区间覆盖 getter/setter、原始值、空 setter、不可构造回调、用户类型不探测与回收。另一个真实区间同步采样 Root.setRenderPipeline；该区间仍有五个引擎函数，保留全部调用与源码偏移，没有通过移出观察范围签收管线创建。[完整记录与指纹](acceptance/native-2d-20261128/native-director-startup.json)

当前配置的管线残留为 createCustomPipeline、Root.setRenderPipeline 包装、`_createBatcher2D` 适配、debug 转发与空 ccDebug 后端，各一次。后续应同时处理真实工厂调用/状态保活、原生管线安装及 Batcher 接入，并保留诊断后端选择和用户覆写；不能为零脚本直接删去可观察工作。

前一播放器配新包、当前播放器配旧包、关闭和仅组件开启分别校准实际选择。新版播放器配旧包仍可响应单独请求的私有工厂，这与旧包是否选择新实现分开记录。两个夹具问题（观察器保留临时 manager、把假 Root 元数据当真实 Root）已修正并留档，不归为产品回收缺陷。最终普通/getter/未知适配层和新旧包全部重跑。

125 组继承回归、三配置 Camera/Canvas、60 稳态帧及 gap、普通 Release ON → OFF → ON、TSC、15 套/115 项 Jest、Native/HTML5 构建和一个 C++ 文件的 `native/.clang-format` / clang-format 12.0.1 检查纳入本批。两个 Native-only 快照按归一化还原共享源文件，Web 产物哈希保持一致；无 VM 核心和历史负例明确继承而非重跑。

零脚本结论限定于当前 Windows/V8/richtext 配置的 Director.init。未知适配层变体有意保留引擎 getter，不能据此推广为零脚本配置。应用整体启动、完整渲染管线、Root/私有 API 和状态权威、可选骨骼模块、内部隐藏、其他平台/后端及整帧默认推广仍未通过；CPU/分配/GC 性能和历史启动风险未重新签收。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-director-startup.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-director-startup.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-director-startup.cjs <diagnostic-player.exe> <exported-data> <unknown.json> ON --unknown-canvas
node native/tests/2d-poc/run-director-startup-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-director-startup.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-director-startup.json
```

## 第七十二批：管线创建、安装与诊断入口

本批基于 `39878bd472`，迁移上批真实 setRenderPipeline 中的五个引擎函数。C++ 实现 Root 的管线安装流程、自定义管线工厂、Batcher 适配，以及 debug/log 入口和原生空后端。原生 JSB 只增加身份元数据和导出选择；共享/Web 实现不改，没有新增脚本类型、绑定入口、智能指针或 C++ 序列化。

### 安装、工厂与 Batcher

自定义分支保留 rendering/factory 访问、实际 oldSetPipeline.call、宏名的 string-hint 转换、debug 与 Batcher 顺序。Symbol 宏名仍在原生管线调用之后、Batcher 之前抛 TypeError。旧管线分支保留 legacy_rendering 的两次读取、实际工厂和 init，init 的 false 返回值不改变流程；缺失旧管线仍输出原诊断并建立 Batcher。最终返回原生安装的原始值，保留所有实际 getter、接收者、参数和异常。

工厂直接调用当前 render.Factory.createPipeline。每个模块工厂的私有 VM 数据保有最后一次原始返回值，与原 `_pipeline` 变量的保活期一致；替换后释放旧值，工厂本身回收时释放其私有状态。没有全局追加管线对象根或公开新资源类型。专项在只保留工厂时跨帧 GC 确认旧值仍活着，再替换并释放工厂，确认值和工厂都可回收。

Batcher 优先路径保留 `_getNativeBatcher2D` 的两次读取和 `_batcher` 赋值。回退路径保留构造、先赋值再 initialize、失败后清空并 destroy、原生对象取得以及屏幕适配。addScreen 继续调用实际 includes，并通过原方法的实际 call 去重转发；sortScreens 先按实际比较器排序，再调用原生根排序，保留严格接收者和忽略返回值的行为。

实例 add/sort 适配器使用不进入全局快速调用缓存的严格 Native Proxy；原方法可能捕获实例，不能为了 C++ 快速查找而让这些环变成全局强根。专项覆盖屏幕去重/排序、初始化失败、null 接收者，以及实例与两个适配函数共同回收。既有静态方法继续沿用原缓存方式。

### 诊断状态与兼容边界

Native-only debug 快照将五个原私有后端变量接入私有状态对象，保留原模式选择、格式化和错误处理算法；函数标识符调用经逗号表达式保持 undefined 接收者。Native 薄壳选择 C++ debug/log 入口，C++ 先读取实际后端，再展开新的 rest 数组，保留用户 Array iterator、原始参数、返回值、读取顺序与异常。

原无日志 reset 分支选择新生成的 C++ 空函数，五个后端仍共享该次选择，下一次 reset 重新生成。未删掉 debug/log 工作或跳过参数展开：即使后端为空，用户 iterator 仍执行。模式选择函数、verbose/web-page 等脚本后端和其他诊断 API 继续保留，完整诊断模块及全部模式尚未签收。快照按字段/调用接线和空后端选择归一化后必须逐字还原共享 debug.ts。

### 验收与下一步

普通/getter 各两个 VM 的 20 个区间均无非 main.js 脚本，含完整真实 Director.init、完整真实 Root.setRenderPipeline，以及 18 个 API/顺序/失败区间。旧播放器配新包和当前播放器配旧包提供管线/Batcher 旧路径正校准；关闭和仅组件开启验证行为，新版私有工厂能力与旧包实际选择继续分别记录。自定义后端、参数 iterator 和宏 getter 仍能执行用户脚本，不会被空后端优化吞掉。[完整区间与保活/回收记录](acceptance/native-2d-20261128/native-pipeline-setup.json)

128 组继承回归、三配置 Camera/Canvas、60 稳态帧及 gap、普通 Release ON → OFF → ON、TSC、15 套/115 项 Jest、既有 logging 测试、Native/HTML5 构建及一个 C++ 文件的 clang-format 12.0.1 / `native/.clang-format` 检查纳入验收。诊断和工厂接线按源码归一化校验，Web 产物哈希保持不变。核心无 VM 和历史负例明确继承，不计为本轮重跑。

打包器将快照内的诊断包装函数改名为 log$1/debug$1。验收按准确的函数位置及完整正文识别这两个别名，接线归一化后必须与上一包函数正文一致；保留新旧源码指纹、实际名称和原始次数，再比较已执行范围。没有将未知同名函数或新增调用合并进该规则。

零脚本结论限定于当前 Windows/V8/richtext/DebugMode.NONE 配置和上述两个真实启动阶段。管线 builder/init/destroy 等剩余 API、其他诊断模式、全部 Root/私有服务 API 与状态权威、可选骨骼模块、内部隐藏及其他平台/后端仍未完成；完整应用启动、整帧和默认推广门禁保持未通过。下一批继续实际管线服务和诊断模式选择，保留发布回退与原有 C++ 风格。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-pipeline-setup.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-pipeline-setup.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-pipeline-setup.cjs <previous-player.exe> <exported-data> <before.json> BEFORE
node native/tests/2d-poc/run-pipeline-setup-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-pipeline-setup.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-pipeline-setup.json
```

## 第七十三批：管线服务入口与模块私有状态

本批以 `58c4c1ef94` 为基线。C++ 接管 `setCustomPipeline/getCustomPipeline/init/destroy/getPassID/getSubpassID/getPhaseID/completePhaseName` 八个服务入口，沿用已有私有安装协议，不新增玩家类型、绑定入口、智能指针或序列化。Native JSB 仅登记 namespace、Map、已有 resize/codec 身份，选择原生导出并登记命名空间 getter；Web 和共享实现不改，原 Native TS 算法保留为回退。

### 状态、调用顺序与回收

每组服务函数共享一个不可从脚本接口取得的 V8 私有模块槽位。初值显式为 undefined，避免继承 Object.prototype 上的同名属性。Factory.init 成功返回后才替换；返回任意原始值也不转换。失败保留旧值。destroy 传递最后一个值并忽略后端返回值，不清空原槽位，保持原实现语义。状态随函数捕获数据保活，没有追加全局强根；测试只保留 init 时跨帧 GC 确认模块存活，随后释放函数，确认模块、函数和配置对象共同回收。

builder 继续使用公开的同一个 Map。set 后再调用实际 resize；get 的结果为假值时再次动态读取 get，查询 Forward。保留覆写的 Map 方法、实际接收者、原始 key/value、返回值和异常。phase 的数字名称调用实际 Number.prototype.toString，保留严格原始 receiver 和任意返回值，先读取模块查询方法再转换参数。complete 不对非 string/number 强制转换，返回 default。

init 保留 byteLength 的关系比较及其数值提示转换，按原位置构造实际 DataView，读取默认大端头。短/空布局先选取 Factory.init，再求值 new ArrayBuffer(0)。压缩布局先选 Inflate 构造器，再构造 Uint8Array 参数并解码；**随后先读取 Factory.init，再读取解码结果.buffer**。新旧实现的自定义构造器、getter、原始 Symbol 失败及动态调用顺序经过同一组断言，未把 buffer 读取提前。

### 验收范围与残留

普通/getter 各两个 VM，每个 VM 观测真实启动 init 加 24 个隔离区间；其中 23 个隔离区间没有非 main.js 脚本。真实启动使用压缩布局，和默认压缩专项一样仍执行原 JS zlib 解码器，记录保留完整实际函数，不能签收初始化零引擎脚本或完整管线。[执行、保活/回收与发布记录](acceptance/native-2d-20261128/native-pipeline-services.json)

隔离测试使用假的 Factory，避免清空实际 Root 的渲染模块。关闭/旧播放器的隔离回退由原 Native TS 函数原样提取后编译到 main.js：它们用于行为对照，不能当作引擎执行归零的正校准；真实公开入口的原生选择另行断言。当前播放器/旧包可支持新私有协议，但旧包仍选择旧公开入口，这两个结论分别记录。

本轮验收运行 130 组继承回归、三个 Camera/Canvas 配置、普通 Release 同资源 ON → OFF → ON、TSC、15 套/115 项 Jest、Native/HTML5 构建和一个 C++ 文件的 clang-format 12.0.1 / native/.clang-format。Web 产物指纹与旧基线相同，八个回退函数恢复 export 后逐字还原上一版文件。无 VM 核心实现未改，其历史检查明确继承、不计本轮重跑。

下一批先迁移压缩布局解码，覆盖默认旧解码器的缓冲区容量、校验行为、错误及自定义覆盖，再接入 Director.buildRenderPipeline、窗口 resize 派发和 Root 管线状态通知。完整管线、Root/Director/私有服务状态权威、其他诊断模式、可选模块、内部接口隐藏、其他平台/后端以及性能均继续保留门禁；整帧和默认推广仍未通过。C++ 持续遵循相邻原有命名、声明及对象管理习惯，格式检查与功能门禁分别记录。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-pipeline-services.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-pipeline-services.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-pipeline-services-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-pipeline-services.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-pipeline-services.json
```

## 第七十四批：压缩布局解码

本批以 `d9b9e3581f` 为基线。将上一批真实启动 init 中的默认压缩布局解码接入 C++。新增绑定私有的 NativePipelineInflater 实现和头文件，不导出脚本类型或入口；NativeNodeRuntime 使用原有安装协议和公开 init，JSB 薄壳没有新增算法或元数据。TS/JSB/Web/config 源码与上一版完全相同，Native bundle 字节也相同。没有新增智能指针或 C++ serialize/deserialize。

### 解码与可观察的缓冲区

原实现从布局第 8 字节构造 Uint8Array，再创建内部 zlib Inflate，解码后把返回视图的整个 buffer 交给 Factory.init。逻辑长度和 buffer 容量不同，不能将 Native 输出直接缩成逻辑长度。原生 zlib 负责 raw DEFLATE 解码与验证；另一个不解码字节的容量扫描器复现旧实现的 bit look-ahead、块边界和扩容点，按旧容量补零。这样保留 32768 起始容量、存储块翻倍，以及 Huffman 路径根据输入位置决定的扩容倍率。

沿用旧默认模式：检查压缩方法、fcheck 和 fdict；跳过两字节包装头，以 raw inflate 解码，不增加默认 Adler 验证。正常、缺少 Adler 和 Adler 错误但内容完整的数据都和旧默认行为一致。原生不能处理或判为非法的流继续使用原构造/解码路径，以保持原错误类型、消息与时机；这些错误路径未签收 Native 化。

实际顺序保持为：读取 Inflate 构造器 → 读取并构造 Uint8Array 参数 → 解码 → 读取 Factory 和 init → 读取解码视图的实际 buffer getter → 调用选定的 init。没有把 buffer getter 提前，也没有把解码失败移到 Factory 查询之后。原生结果使用当前 VM 的 Uint8Array 原型，原始输入来自另一原型环境时保留回退。

### 环境检查与脚本覆写

仅识别当前 bundle 中构造器和 decompress 的完整源码身份及引擎来源，使用 V8 的源码 API，不调用用户 toString。通过描述符及原型检查 Uint8/16/32Array、Number、TypedArray 方法、length、constructor、species 和继承的构造/选项字段；不调用 getter 或 Proxy trap 来探测环境。未知版本、Proxy 构造器、TypedArray 方法/访问器或选项被覆写时，继续调用原实现。没有扩大已签收的支持范围。

专门测试实际 buffer getter、set/subarray/species、Number getter、decompress getter、继承 input setter/选项 getter、Proxy 构造器和不带引擎脚本来源的 Native 构造器。用户 getter/setter 仅在原路径应调用的位置执行。内部压缩库的 RawInflate 私有原型或词法状态经测试私有钩子被篡改，不属于当前签收的公开配置；不声明支持这些内部修改，也不以本批证明所有覆写路径零引擎脚本。

### 验收与后续

独立 C++ 测试不初始化 VM，使用同一原生实现与仓库 zlib 库。514 个确定性输入覆盖 fixed/dynamic/stored、压缩等级、随机/重复数据、容量边界、校验值缺失/错误、非法头和截断；473 个成功结果逐字节比较逻辑输出与整个 backing buffer，41 个回退输入全部对应旧解码器错误。无 VM 测试和播放器共享语料，播放器进一步对照完整容量、摘要及原错误消息。[完整证据](acceptance/native-2d-20261128/native-pipeline-decode.json)

普通/getter 各两个 VM，每个 VM 525 个区间：真实启动、514 个语料和 10 个覆写区间。476 个区间无非 main.js 脚本，包括实际启动、473 个成功解码、buffer getter 顺序和 Native 构造器失败；49 个区间仍可见引擎脚本，为 41 个非法输入和 8 个自定义环境回退。上一版 Native 播放器配同一个 bundle 提供旧解码器正校准；新播放器配上一包验证同字节资源兼容。OFF/仅组件开启使用从原源码复制到 main.js 的服务及解码器作行为对照，不作为引擎执行归零的正校准。

本轮重跑 132 组继承回归、三个 Camera/Canvas 配置、普通 Release 同资源 ON → OFF → ON，以及四个 C++/头文件的 clang-format 12.0.1 / native/.clang-format 检查。TS/Jest/Native bundle/HTML5 结果明确继承上一批，因为这些源码和产物字节均不变；无 VM 组件/事件历史检查也继承，新解码器无 VM 差分另行重跑。不签收 CPU、分配或 GC 性能。

下一步继续 Director.buildRenderPipeline、窗口 resize 派发与 Root 管线状态通知。非法/未知压缩和覆写环境回退仍需消除其引擎脚本，完整管线、Root/Director/私有服务状态权威、其他诊断模式、可选模块、内部隐藏及其他平台/后端继续保留门禁；整帧与默认推广保持未通过。

```powershell
node native/tests/2d-poc/run-pipeline-inflater.cjs <inflater.json>
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-pipeline-decode.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-pipeline-decode.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-pipeline-decode-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-pipeline-decode.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-pipeline-decode.json
```

## 第七十五批：管线构建控制、resize 与状态通知

本批以 `f6a036f6b1` 为基线。C++ 接管 Director.buildRenderPipeline、Root.onGlobalPipelineStateChanged，以及框架的 forceResizeAllWindows/setEditorPipelineSettings/getEditorPipelineSettings/defaultWindowResize/dispatchResizeEvents。JSB 只补充已有函数、原始绑定、常量和命名空间 getter 的身份元数据与导出选择。保留旧 windowResizeFunction 工厂握手，使新包仍能取得旧播放器的原生 force 函数；原框架 legacy、共享框架、Director 和格式辅助实现保持不变，供关闭/旧播放器回退；Web 不改，没有新增玩家类型、绑定入口、智能指针或 C++ 序列化。

### 管线顺序与通知

Director 保留三次 `_root` 读取、pipeline/camera 快照和 beginSetup → builder 查询 → resize 派发 → builder.setup → endSetup 顺序。每次 namespace、方法和宏仍在原位置读取；任一步失败直接传播原错误，不额外调用 endSetup 或补 finally。Root 先读取并调用原绑定函数的实际 call，再查询 builder；非函数状态通知不调用，但 builder 为真时仍强制 resize，缺失 builder 时不强制。自定义 getter、原始 Symbol 返回/异常和实际接收者经过新旧播放器同一组断言。

### resize 队列与私有状态

每个框架服务工厂的私有 VM 数据保有 editor 值和待处理窗口数组，函数保活这些数据；没有追加全局队列根。真实模块通过既有 force 访问器对接 C++ 的强制标记。editor 值初始 null，set 先存储原值再设 force，get 原样返回。只保留读取函数跨帧 GC 时，值仍存活；释放读取函数后值和函数共同回收。

派发先检查实际 builder.windowResize，再迭代 cameras。仅在窗口未标记 resize 时读取 force；依原顺序读取实际 Math.max/Math.floor、窗口和尺寸，并保留严格接收者、参数和原始结果。回调成功后才再次读取窗口并调用实际数组 push。随后迭代同一个待处理数组，逐个调用 handled，全部成功后清空数组，最后清 force。

因此回调失败会关闭 camera iterator，保留已成功入队的窗口及 force；handled 失败同样保留队列。下次即使 cameras 为空，也能继续处理残留窗口。重入派发共享同一队列，内层处理/清空的结果对外层可见。专项覆盖 callback/reset 两种失败和恢复、IteratorClose、重入及 Math 覆写，不通过提前清标记或丢弃队列获得零脚本。

### 默认窗口资源与常量

默认资源调整继续建立 color/depth 和 shadow 目标，重复读取 shadow size 的 x/y，按原位置对窗口 ID 使用 string hint 转换并保留 Symbol 失败。读取 addRenderTarget 后才转换 ShadowMap 名称；ShadowDepth 再转换一次。

实际 bundle 已将 Format、FormatFeatureBit 和 API 成员折叠为数值常量。Native 薄壳传递这些常量的快照，C++ 不重新读取可变的公开枚举对象。格式能力辅助函数由原生实现接管 C++ 调用路径，保留 getFormatFeatures、ToInt32、gfxAPI 短路及原始错误。专项包含数值回绕、NaN/Infinity、对象 number-hint 转换、BigInt/Symbol TypeError 和后端原始异常。资源包直接从脚本调用原共享辅助函数的情况仍记录为脚本残留。

### 实际执行范围与后续

普通/getter 各两个 VM，每个 VM 36 个区间，其中 35 个无非 main.js 脚本。真实 Root 状态通知已为零；实际 Director.buildRenderPipeline 返回行为保持一致，但仍执行 cc.js 的 Vec2.set、管线数据 getter/_data 和 supportsR32FloatTexture，以及 src/chunks/bundle.js 中 builtin-pipeline 的 setupPipelineConfigs/setup/_initMaterials。验收保存这些实际函数的准确范围、正文、次数和源码指纹，不把同名函数合并或忽略。[执行及状态/回收记录](acceptance/native-2d-20261128/native-pipeline-build.json)

资源包明确包含 chunks:///_virtual/builtin-pipeline.js 等内置模块，对应仓库 editor/assets/default_renderpipeline/builtin-pipeline.ts 及其 types/settings 依赖；这些回调没有作为任意玩家脚本获得豁免。完整内置 builder、其管线数据视图和数学/格式依赖继续迁移。当前只签收管线控制流程和上述框架方法，不签收真实构建全过程零脚本。

134 组继承回归、三个 Camera/Canvas 配置、60 帧稳态及 gap、普通 Release 同资源 ON → OFF → ON、TSC、15 套/115 项 Jest、Native/HTML5 构建和一个 C++ 文件的 clang-format 12.0.1 / native/.clang-format 纳入本轮验收。Web bundle 指纹相同，旧播放器/旧包和两个关闭配置保留；新版播放器配旧包可接管 Director 控制，Root/框架仍按旧包元数据选择原实现。无 VM 核心/压缩差分源未改，其旧检查明确继承，不计为重跑。

下一步优先迁移资源包内置 builder 及其真实依赖，并继续清除压缩错误/覆写回退。完整管线、全部数学/Root/Director/私有服务 API 与状态权威、其他诊断模式、可选模块、内部隐藏、其他平台/后端及性能仍保留门禁；整帧与默认推广保持未通过。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-pipeline-build.cjs <diagnostic-player.exe> <exported-data> <on.json> ON
node native/tests/2d-poc/run-pipeline-build.cjs <diagnostic-player.exe> <exported-data> <getter.json> ON --prototype-getter
node native/tests/2d-poc/run-pipeline-build-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-pipeline-build.cjs <evidence-directory> docs/acceptance/native-2d-20261128/native-pipeline-build.json
```

## 第七十六批：内置管线初始化与数学视图

本批继续阶段 5 的真实 Director 构建链路。资源包中的 `builtin-pipeline` 属于引擎实现，不能归入用户脚本例外。Native 平台由 C++ 执行下列行为：

| 范围 | C++ 职责 | JSB 职责与保留边界 |
| --- | --- | --- |
| Builtin setup | 材质就绪判断、相机迭代、无效相机过滤、相机配置调用、BEGIN/END 事件与 forward/simple 分支顺序 | 不新增脚本类或实现细节导出；实际相机配置和 pass builder 暂仍调用原方法 |
| 配置与材质初始化 | 设备/API、HDR、阴影格式及尺寸、深度采样能力、平台符号配置、材质 UUID/initialize/效果就绪状态 | 使用原项目模块的类型和事件身份，保留动态属性读取、实际覆写与部分写入后的原始异常 |
| Vec2.set | 对象与标量重载、假值默认值、逐字段赋值及返回原接收者 | Native-only 元数据登记原型和描述符，Web 实现不变 |
| Native 数学视图 | Vec2/Vec3/Vec4/Quat/Mat3/Mat4 的 `_data`、字段 getter/setter、底层缓冲区缓存 | 沿用既有类型、字段及缓冲区所有权，不更改旧 view lease 语义，不宣称完整数学 API 已原生化 |
| rendering 命名空间 | 创建保持键、原型、属性描述符及可扩展性的视图，替换实际格式能力辅助函数 | 保留原 index.jsb.ts 的 Native InstancedBuffer/PipelineStateManager 及其已有适配，不改为共享/Web 入口 |

内置 builder 的识别在 V8 原有脚本编译后、执行前登记，不新增 eval、脚本执行或脚本侧详情 API。只有完整已知模块字节指纹、实际编译脚本 ID、函数源位置及原方法正文全部符合时，才替换其 prototype 上两个方法。仅匹配类名、函数名、sourceURL 或方法正文均不足够；同一 bundle 内位于内置模块范围以外、具有相同方法正文的用户组件/管线对象也保持原调用。未知版本、重新生成或压缩后的模块、字节码没有足够身份信息时保留脚本路径，继续列为未签收配置。指纹是迁移期版本选择机制，不作为处理恶意脚本的安全边界。

ScriptEngine.cpp 需在 CC_NATIVE_DIRECTOR 的逐文件编译定义清单中启用该登记，否则条件代码不会进入播放器。观察记录随 VM 清理，重启后重新登记；命名空间元数据尚未安装的旧包不进行替换。C++ native 函数只捕获原有模块身份和私有状态，不以全局根保有 builder 实例。内部支持代码不新增面向玩家的类型或 binding。

配置中的项目脚本 enum 对象仍按原访问顺序读取；它们与上一批 cc.js 内被打包器折叠的格式常量不同。C++ 位运算保持先左后右的 ToNumeric、Number 的 Int32 语义、任意精度有符号 BigInt 的 AND/OR 及混合类型错误。专项对照包含负数和 100 位掩码，不能将这些值统一收窄到固定宽度整数。

真实 Director 构建与就绪相机测试分别记录。当前已导出的测试场景在 tone mapping effect 未就绪时返回；该实际路径零引擎脚本只证明配置/材质初始化链路下沉。就绪夹具明确执行 forward 和 simple 回调，并覆盖无效相机、错误原样传播及 IteratorClose；夹具中的回调用于验证控制职责，不能替代真实 `_setupCameraConfigs`、光照和渲染通道迁移。完整 builtin、完整数学 API、全部版本/字节码、整帧和默认启用门禁仍为 false。

[本批验收记录](acceptance/native-2d-20261128/native-builtin-control.json)已通过。六种新旧/关闭/未知模块配置、两个 VM、86 个当前配置隔离区间、136 组继承回归、三个 Camera/Canvas 配置和普通 Release ON → OFF → ON 对照全部完成；类型检查、15 套/115 项 Jest、Native/HTML5 构建通过，Web 产物指纹相同。普通/getter 的上一批完整构建测试各两个 VM、每个 VM 36 个区间也全部无非 main.js 脚本。五个修改的 C++/头文件使用 clang-format 12.0.1 与 `native/.clang-format` 检查，格式与功能结果分别记录。共享/Web 和 editor 内置管线源码不改，无新增智能指针、C++ 序列化或脚本实现细节导出。

验收曾发现触摸兼容路径在替换 Vec2.set 后多一次 V8 调用：旧向量方法身份缓存失配，使已原生化的方法再次经 Function::Call 进入 VM。新旧播放器/包交叉校准证明 fakeEntry 多一次、duplicate 多两次，实际引擎脚本覆盖相同。指针向量适配现复用已有的内部 Native 方法识别，严格接收者的 Native Proxy 也可在 C++ 中直接调用；用户 Proxy 或其他覆写保持实际调用。修复后两个 VM 的计数逐项恢复旧基线，不以放宽计数门禁签收。

下一批先迁移实际相机配置及尺寸/目标初始化，随后按 simple → forward → 各 pass builder 的真实依赖补齐 C++ 行为。每个分支都需证明实际创建/提交工作未被跳过，并保留有引擎脚本的正校准；资源/效果就绪的渲染、像素、关闭回退和不进 JS 的逐帧观测全部通过后，才扩大完整管线签收范围。

下一批的依赖顺序与门禁进一步明确如下，全部复用现有 Native-only 接入，不修改 editor/Web 源码：

| 顺序 | 实际调用及依赖 | 必须保留与验证的行为 |
| --- | --- | --- |
| 1 | `_setupPipelinePreview`、默认 settings、编辑器 settings、camera.pipelineSettings | GAME/SCENE_VIEW/PREVIEW 分支、假值回退、重复 getter 和原对象身份；默认设置不另建不一致副本 |
| 2 | `_preparePipelinePasses`、配置顺序排序及内置 getConfigOrder | 原数组清空/追加、可选效果和自定义 `_passes`、稳定排序、实际 push/sort/比较器及异常；用户 pass 的比较与配置回调按需交付 |
| 3 | `_setupBuiltinCameraConfigs`、`_setupCameraConfigs` 及各 pass.configCamera | 窗口/相机身份、visibility、profiler、HDR、缩放及 Math 查找顺序、原始逻辑运算结果、剩余 pass 数量和配置回调顺序 |
| 4 | `windowResize`、RenderWindow/深度/颜色目标初始化 | 复用本批配置算法，保持目标命名、尺寸、格式与实际资源登记；覆盖缩放开关、主窗口、离屏相机和用户 windowResize，不以空相机列表验收 |
| 5 | `_buildSimplePipeline` → `_buildForwardPipeline` → 内置 pass setup | 逐个接管实际 render pass/queue/scene 创建及提交；加载可用效果，比较真实画面、绘制工作与提交次数，再签收相应分支的零引擎脚本 |

## 第七十七批：内置相机配置与窗口资源调整

本批按第七十六批确定的依赖顺序接管实际相机配置和资源登记，不再只验证材质未就绪的提前返回。Native-only 接入沿用同一完整内置模块字节指纹、编译脚本 ID、函数范围和原方法正文门禁；JSB 只补充 Layers、TextureType、assert 等已有身份及导出选择。C++ 不增加面向玩家的实现细节类，不新增 binding 或序列化职责，Web/editor 源码不变。

| 范围 | 已接入 C++ 的行为 | 验证与保留语义 |
| --- | --- | --- |
| `_setupPipelinePreview` | GAME/SCENE_VIEW/PREVIEW、editor settings、camera.pipelineSettings 与原默认 settings | 保持默认对象身份；第二次 getter 返回假值时仍赋该值，不误回退默认设置 |
| `_preparePipelinePasses` 与排序 | 原 pass 数组清空/追加、用户 `_passes`、效果开关、稳定排序与内置顺序方法 | 调用真实 push/sort/比较器；比较器不可构造，保留长度/名称；Forward 顺序读取已识别的原构造器静态字段，拒绝被替换的 constructor |
| `_setupBuiltinCameraConfigs` / `_setupCameraConfigs` | window/camera 字段、visibility、profiler、HDR、缩放与尺寸、原生 pass.configCamera | 保持 Math 取值及调用顺序、重复属性读取、原始逻辑运算值、剩余 pass 计数、用户 configCamera 回调及异常 |
| 内置 pass.configCamera | Forward 的阴影/MSAA/单 pass、Bloom、ToneMapping/颜色分级、FXAA、FSR | 各自复用实际设置/枚举对象；按原顺序组合条件和增加 remainingPasses，保留自定义 pass 的原方法 |
| 主 `windowResize` | RenderWindow、场景深度、Radiance/Ldr/UI 颜色目标及缩放分支 | 保持真实名称、格式、原始/缩放尺寸及回调参数，不跳过资源登记 |
| pass.windowResize / Bloom.createTexture | MSAA 与主光/聚光阴影、Kawase/Mipmap Bloom、颜色分级材质绑定 | 验证 texture 参数、降采样/升采样数组和描述对象、实际资源调用及顺序 |
| assert 实际依赖 | 公开 Native 入口、动态后端选择、condition/message 与 optionalParams 展开 | 无参数仍传两个 undefined；保留真实 rest-array 迭代器、后端接收者、原始返回与异常。已识别后端在真条件时无工作，由 C++ 处理；假条件的原错误格式化仍执行脚本并单独记录 |

CameraUsage 来自已识别的只读核心命名空间 getter，在安装时取得原对象；该身份读取不放入逐帧逻辑。BloomType 使用已加载 builtin-pipeline-types 模块的实际枚举对象，保留后续枚举属性读取。Native 仅接受已识别的标准 loader.get 和一个已执行的普通模块记录，在安装期核对 loader 返回的命名空间身份，不导入或执行新模块。未知 loader、Proxy/getter 记录或不一致命名空间不主动执行用户 lookup，Bloom 对应方法保持原实现。这个适配是迁移期支持范围门禁，不是任意 loader 的兼容承诺或安全隔离机制；未知内置模块、重新生成/压缩版本及字节码继续回退。

专项使用真实 C++ Camera 组件和 RenderWindow，实际调用 native custom pipeline 的 beginSetup/windowResize/endSetup，再以 containsResource 验证颜色、深度、Radiance 和 UI 共七项资源已登记。每个 VM 核对实际窗口身份及尺寸，不把跨 VM 递增的窗口 ID 误判为行为不一致。相机字段与 pass 配置还用原 TS 方法对照普通值、缩放、Math 覆写、重复 getter、稳定排序、用户回调和原始异常；Bloom 覆盖两类算法及 0/1/3 次迭代、描述数组和资源调用。

正常配置两个 VM 各 63 个区间，62 个无非 main.js 脚本；剩余一项为显式的假断言错误格式化正校准。未知模块、未知 loader、旧播放器、新播放器配旧包，以及两个关闭配置另行验证；未知 loader 的用户 get 回调在 Native 身份探测中调用次数为 0。当前实际资源登记不等于完整 pass setup/绘制：`_buildSimplePipeline`、`_buildForwardPipeline` 和各 pass.setup 仍需下沉，并在效果可用时验证实际队列、场景、提交、像素与逐帧观测。完整管线、全部诊断错误/模式、内部隐藏、完整状态权威、整帧与默认推广门禁继续为 false。

[本批完整验收记录](acceptance/native-2d-20261129/native-builtin-camera.json)已通过。七种专项配置、138 组继承回归、三个 Camera/Canvas 配置、普通 Release ON → OFF → ON、TSC、15 套/115 项 Jest、Native/HTML5 构建、Web 同指纹及 MSVC 栈大小门禁均已完成。修改的 C++ 文件使用 clang-format 12.0.1 / native/.clang-format 检查；Native-only debug 快照只追加 assert 身份字段，其余正文逐字还原旧版本。不新增智能指针或 JSB 算法。

完整回归第一次到 Camera/Canvas 时发现 Windows 栈溢出。受影响的是正常的 Image reset → URL/bundle/config 查询嵌套链，新相机分支加入同一个大型分派函数后，MSVC 为每次调用分配了过大的栈帧。相机与 pass 处理已移入独立的 C++ 内部函数，未增加链接器栈大小或运行时深度限制，所有临时诊断已移除。相同 Release 参数编译并解析 x64 COFF 序言后，通用分派帧由失败版的 109,912 字节降至 25,896 字节，旧基线为 25,880 字节；相机处理函数单独使用 4,896 字节。`run-native-dispatch-stack.cjs` 将旧基线与失败版源码按当前对象的同一组参数编译，门禁限制通用分派帧不超过基线加 256 字节、相机帧小于 16 KiB。修复后的真实 Camera/Canvas 用例及完整回归均已通过，所有记录绑定修复后的二进制，未继承失败版的结果。

下一批从实际 `_buildSimplePipeline` 及其 clear/viewport/UI 队列依赖开始，再迁移 Forward 和其内置 pass.setup。需要加载可用效果并保留真实渲染工作量的对照，禁止以材质提前返回、空相机列表或只调用夹具回调代替完整渲染门禁。

本轮核对也修正了验证器的新旧 bundle 归一化：日志包装函数正文和调用次数相同，但新增导出使其字节偏移发生变化。每个记录现按所属 bundle 使用各自已校验的函数范围及名称，记录两套指纹；脚本调用次数不增加及静默区间为零的比较条件未放宽。

## 第七十八批：Simple 实际绘制与 Forward 提交流程

本批继续阶段 5，已通过[完整验收](acceptance/native-2d-20261129/native-builtin-render.json)。实现提交为 `6229281d87`。C++ 接管已识别内置模块的 `_buildSimplePipeline`、`_buildForwardPipeline` 调用流程和 `BuiltinUiPassBuilder.setup`，以及原 `jsb.buildRenderPipeline` 的框架回调。JSB 只登记已有枚举、原属性描述符和能力元数据，没有新增脚本算法、玩家类型或 binding。共享/Web 和 editor 管线源码不变。

Simple 在 C++ 创建真实 render pass、viewport、颜色及深度目标、OPAQUE/BLEND 队列和 scene 提交，保持 Rect.width/height、实际 Math 查找和调用顺序、clear mask 转换、重复 getter、统计开关、原始异常及部分写入。Forward 的稳定排序和迭代、每次 setup 方法读取、同一个 context、上一 pass 传递及 IteratorClose 由 C++ 处理；实际用户 pass 回调仍按顺序调用。UI pass 保持原断言、flags、profiler 和队列参数。

专项加载真实 Sprite Prefab 和 tone-mapping effect，先用具名夹具 builder 隔离 Simple 提交，再恢复真实默认 Builtin builder，执行实际材质初始化和相机/通道构建。没有替换 effect、强制 initialized 或以材质未就绪返回代替绘制；默认管线下改变 Sprite 颜色，实际离屏有效像素为 256 → 0 → 256。普通配置两个 VM 各 24 个隔离区间，验证实际绘制与访问器、异常、排序、迭代关闭等行为，同时保留旧播放器/未知模块执行 TS 的正校准。

C++ 使用 `native/.clang-format` 与 clang-format 12.0.1 检查。新增渲染处理放在独立内部函数，MSVC Release COFF 序言显示通用分派帧 25,928 字节、相机帧 4,896 字节、渲染帧 888 字节，继续满足旧基线加 256 字节及辅助函数小于 16 KiB 的门禁；不增加链接器栈或运行时深度限制。

本批完整回归已通过七种专项配置、140 组继承配置、三个 Camera/Canvas 配置及普通 Release ON → OFF → ON，类型检查、15 套/115 项 Jest、Native/HTML5 构建和 Web 同指纹也已校验。正常配置和未知 loader 配置各重启两次，每个 VM 的 24 个区间均无引擎脚本；未知 loader 的用户 lookup 调用为 0。记录绑定本次实际播放器、资源包、源码、夹具、日志和栈对象指纹；无 VM 核心旧检查明确继承，不计为重跑。Forward 及后处理各 pass.setup、光照/反射依赖、全部状态权威与内部隐藏仍待实现；完整管线、整帧和默认启用不随本批推广。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-builtin-render-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-builtin-render.cjs <evidence-directory> docs/acceptance/native-2d-20261129/native-builtin-render.json
```

## 第七十九批：Forward 提交、光照队列与后处理状态

本批继续阶段 5，已通过[完整验收](acceptance/native-2d-20261129/native-builtin-forward.json)，实现提交为 `df6fa492d0`。沿用已知内置模块字节指纹、实际编译脚本 ID、模块范围和原方法正文门禁，不改共享/Web 或 editor 管线源码，不新增玩家类型、binding、智能指针或 C++ 序列化。JSB 只追加 forward/warn 身份元数据与既有 RenderScene 原型/描述符，运行算法全部放在 C++。

| 范围 | C++ 接管的职责 | 保留与验证 |
| --- | --- | --- |
| Forward setup | 全局常量、真实 camera/window/scene/mainLight、remainingPasses、裁剪/阴影/反射调用、context 目标选择与缩放后的复制 | 原始数值递减、重复 getter、动态方法、部分写入及原始异常；不能只替换 setup 入口而跳过工作 |
| Radiance 与主通道 | clearColor、Rect viewport、单通道/MSAA/多通道选择、颜色/深度目标、主光源/透明/平面阴影队列 | 正确使用 Rect.width/height；Math 查找、MSAA resolve、深度 store、原始掩码转换和实际回调顺序 |
| ForwardLighting | 四类光照遍历、baked 过滤、Sphere/AABB 调用、可见光照分组、聚光排序、逐光队列与聚光阴影通道 | 原数组身份、稳定排序、每次属性读取、动态几何函数、ShadowMap 资源/队列参数及数量上限 |
| 平面反射编排 | manager/probes 查询、needRender、面积、目标资源、pass 创建和原 reflection helper 调用 | 实际 ProbeType 对象、最多四项、continue 的计数边界及 break/异常时 IteratorClose；真正的 reflection helper 尚未迁移 |
| 后处理 setup | ToneMapping/FXAA/FSR 的 enable、计数、ping-pong 名称、context 和 helper 参数、缩放复制 | 未启用时返回原 prevRenderPass；不以空方法代替启用分支。实际绘制 helper 继续调用原方法并列为待迁移 |
| RenderScene.mainLight | C++ 动态查找及调用原 getMainLight | JSB 只交接既有描述符；保留借用接收者、用户 getter/方法覆写、返回身份和原始异常 |

实际默认 Builtin 的 Forward 分支已经用效果就绪的 Sprite/Prefab 运行；真实相机 visibility 为 DEFAULT|UI_2D，HDR=false、single=false、MSAA=false。先核对 enableFullPipeline，再观测 Director.tick，Sprite 颜色变化的离屏有效像素为 256 → 0 → 256，三个真实绘制区间均无引擎脚本。此前 Simple 的真实画面继续回归；没有替换效果、强制 initialized、空相机或材质提前返回。隔离的 MSAA、局部光源和反射对象验证完整调用参数与顺序，不能据此外推这些 GPU 配置已全部签收。

普通与未知 loader 配置各两个 VM，每个 VM 77 个隔离区间，其中 75 个无非 main.js 脚本。两项非空光照裁剪保留 Sphere/AABB、intersect 与向量函数的真实引擎脚本；排序夹具含两个阴影聚光，确实执行 squaredDistance 比较器。验收器按源码范围、正文指纹与次数记录这些依赖，并与旧实现逐项比较，不将它们归为用户脚本。未知 loader 的用户 lookup 调用次数为 0。

Native 只在已识别的核心命名空间 getter 上登记私有常量适配，保持实际 enum 对象和原属性描述符，未知 getter 保持实际调用。ReflectionProbeManager.getProbes 仅在原正文与 cc.js 来源符合时换为 C++ 字段读取，未增加内部类导出。迭代器辅助函数增加正常 break 的 return 调用，现有异常关闭语义保持；聚光上限及四项反射限制分别覆盖真实关闭行为。

C++ 通过 clang-format 12.0.1 / native/.clang-format 检查。MSVC Release 栈帧为：通用分派 25,944 字节，Camera 4,896 字节，Render 888 字节，Forward 5,488 字节，Lighting 640 字节。通用分派继续不超过旧基线 25,880 字节加 256 字节，各独立处理函数小于 16 KiB；不增大链接器栈或设置运行时深度限制。

七种专项配置、142 组继承配置、三个 Camera/Canvas 配置、普通 Release ON → OFF → ON、类型检查、15 套/115 项 Jest、Native/HTML5 构建、Web 同指纹与栈门禁均已通过。记录绑定实际播放器、资源包、源码、夹具、日志与编译对象指纹；无 VM 核心旧检查明确继承，不计为重跑。下一批优先清除非空裁剪中的几何依赖，再补齐级联阴影、反射实际提交、ToneMapping/FXAA/FSR 绘制 helper 与 Bloom setup；完整状态权威、内部隐藏、整帧和默认推广门禁保持未通过。

后续覆写对照还需覆盖默认参数中 StoreOp 枚举 getter 与函数体 getter 的先后，以及内部 Color 初始化受原型 setter 影响的行为。当前专项覆盖的是相机/config/context/Math/方法读取等已列出的顺序，不宣称所有枚举和原型覆写均已完成。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-builtin-forward-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-builtin-forward.cjs <evidence-directory> docs/acceptance/native-2d-20261129/native-builtin-forward.json
```

## 第八十批：光照裁剪几何依赖与颜色覆写修复

本批继续阶段 5，已通过[完整验收](acceptance/native-2d-20261129/native-builtin-geometry.json)，实现提交为 `db814e66b0`。先用上一批播放器重现已列出的 Color 原型覆写边界，再清除非空光照裁剪中的实际几何依赖。共享/Web、editor 管线、Native CMake 和玩家导出均不改；JSB 只追加一个几何能力字段，算法、内部临时矩阵及选择逻辑均在 C++，不新增智能指针、C++ 序列化或脚本实现细节类。

| 范围 | C++ 接管的行为 | 保留与验证 |
| --- | --- | --- |
| Sphere | set、center/radius getter/setter | 逐字段和重复 center 查找、原输出身份、原型/借用接收者及动态私有字段访问 |
| Vec3 | dot、squaredDistance、实例 length、静态 transformMat3/transformMat4 | 原算术/读取次序、Number/BigInt 转换、Double、非有限值、rhw 回退、输出别名和部分写入 |
| AABB | 静态及实例 transform、绝对矩阵变换 extent | 原 Vec3 动态方法查找及参数，C++ 初始化的 Mat3 兼容临时对象由两种调用共用，不另调用 TS 构造器 |
| intersect | spherePlane/aabbPlane、sphereFrustum/aabbFrustum | 原内部 plane/dot 函数身份、法线 length 动态调用、实时 planes.length、转换、提前返回及分类值 |
| Shadow Color | 新颜色对象依序赋 x/y/z/w | C++ 原先 CreateDataProperty 绕过原型 setter；改为普通赋值，旧播放器明确复现差异，新播放器与原构造行为一致 |
| 默认参数 | StoreOp.DISCARD 与函数体读取顺序 | 默认值在函数体前取得；当前 SDK 的 QueueHint 属性不可配置，实际可观察的 discard/camera getter 顺序单独对照，不虚构可覆写命名空间 |

几何安装要求整个实际编译 SDK 的 UTF-8 字节数为 2,542,977，FNV-1a64 为 `6d9f9024845785a0`，且函数脚本 ID、原资源名、方法及 accessor 正文、普通描述符均匹配。它补足 AABB/intersect 私有自由函数的版本选择，不能只凭公开方法名或局部正文假定私有辅助函数相同。观察记录随 VM 清理；不同 SDK、压缩/字节码和未知数学环境保留原路径，明确列为未签收配置。这个指纹机制只用于迁移期支持范围选择，不是安全边界或最终绑定架构；完整状态权威仍需按总计划迁移。

Math/数学属性只做被动数据属性读取，accessor 不在探测期求值；新几何选择以 V8 FunctionProtoToString 检查原始函数正文，避免执行用户自定义 toString。未知 SDK、自定义 sqrt、sqrt getter 及抛错的自定义 toString 分别校准，用户 lookup、getter 和 toString 的额外探测调用均为 0。原数学函数若被覆写，既有脚本路径保留其行为，本批不声明这类配置已为零脚本。

普通及未知 loader 配置各重启两次，每个 VM 的 90 个隔离区间均无非 main.js 脚本，包括上一批真正执行 Sphere/AABB/frustum 与排序的非空裁剪。原 14/15 项函数正文、范围和次数保留在前一份证据中，本批验证残留消除，不将其改称用户代码。107 组向量输入包含随机有限值、-0、NaN/Infinity、极大/极小值、字符串、null/undefined 和 BigInt；使用 Object.is 与原方法进行精确对照。另覆盖四组矩阵 getter/ToPrimitive/部分写入、96 组 plane/frustum 分类、96 组 AABB 静态/实例变换、Sphere 赋值、私有 plane 别名以及实时 length 与提前返回。

真实默认 Simple/Forward 的效果就绪 Sprite 画面继续核对，像素仍为 256 → 0 → 256；当前真实 Forward 配置无局部光源且 HDR/MSAA 关闭。非空局部光照的隔离裁剪测试不能替代真正的局部光、阴影、反射 GPU 及内置组件生命周期验收。下一批继续这些实际路径、级联阴影/反射提交、ToneMapping/FXAA/FSR 绘制 helper 和 Bloom setup，并完成其他几何 API 与剩余状态/导出迁移。

C++ 使用 clang-format 12.0.1 / native/.clang-format 检查。MSVC Release 通用分派栈为 25,944 字节，Geometry 为 328 字节，Forward 为 5,472 字节；Camera 4,896、Render 888、Lighting 640 字节。通用分派仍不超过旧基线加 256 字节，独立处理函数小于 16 KiB；未提高链接器栈或加入深度限制。

类型检查、15 套/115 项 Jest、Native/HTML5 构建、10 种专项配置、144 组继承配置、三个 Camera/Canvas 配置、普通 Release ON → OFF → ON、Web 同指纹、格式及栈门禁均已通过。记录绑定实际播放器、SDK/资源包、源码、夹具、日志与编译对象指纹；无 VM 核心旧检查明确继承，不计重跑。完整几何 API、完整管线、整帧、内部隐藏和默认推广门禁保持未通过。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-builtin-geometry-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-builtin-geometry.cjs <evidence-directory> docs/acceptance/native-2d-20261129/native-builtin-geometry.json
```

## 第八十一批：后处理绘制与 UI Camera 常量

本批继续阶段 5，已通过[完整验收](acceptance/native-2d-20261129/native-builtin-post-draw.json)，实现提交为 `159ab71905`。C++ 接管 ToneMapping/颜色分级、FXAA、FSR EASU/RCAS 的 pass、纹理、常量、队列和全屏绘制编排。保持三类原方法的接收者、返回身份、重复属性读取、枚举 getter、动态方法、部分写入、原始异常及 FSR clamp 的 NaN/Infinity 行为。安装要求当前已识别 SDK、原模块脚本身份、普通方法描述符及正文匹配；不导出内部 pass builder，不改 JSB/Web，不添加智能指针或 C++ 序列化。

真实 HDR 验证揭示既存 Native 缺陷：addScene(UI) 将 UI 绘制节点置于独立的 default 队列，却只在原 Scene 节点设置 Camera 常量。原 Scene 与新 UI 节点是兄弟，Camera 常量不能沿祖先链传递；后处理 pass 中 UI 读取错误常量，原播放器将 64×64 目标填成红色。修复直接在 UI 绘制节点初始化原生 Camera/legacy 资源常量，并覆盖独立 addDraw2D 路径；尊重 NON_BUILTIN 分支。没有在 JSB 中补算法或修改 Web。

当前已通过 54 组真实原方法精确对照：默认/自定义 ToneMapping、两类 LUT、FXAA、FSR ping-pong、NaN/Infinity/越界 sharpness、属性/方法 getter、写入顺序及原始抛错。真实默认 Simple/Forward、RGBA16F HDR 以及直接 addDraw2D 均检查 Sprite 白色 → 黑色 → 恢复白色的 256 → 0 → 256 像素；HDR 显式编译并核对 CC_USE_FLOAT_OUTPUT1 的真实着色器。旧播放器的 HDR 4096 → 0 → 4096 红色失败单独校准，不能作为新播放器像素门禁的替代。

MSVC Release 当前通用分派栈 25,944 字节，独立 post draw 664 字节；未提高链接器栈。两份 C++ 改动通过 native/.clang-format 与 clang-format 12.0.1。10 种专项配置、146 组继承配置、三个 Camera/Canvas 组合与普通 Release ON → OFF → ON 均通过；普通和未知 loader 各两个 VM、每个 VM 的 150 个观测区间无非 main.js 脚本。TS/JSB/Web 源码及 SDK 不变，已通过的构建、类型、15 套/115 项 Jest 和 HTML5 检查按匹配源码、原日志和产物指纹明确继承，未将它们计为重跑；C++ 播放器、栈、格式及实际运行均重新验证。

真实 FXAA/FSR GPU 资源、局部光照/阴影/反射、Bloom、其余几何与内部状态/导出仍未签收；本批不宣称完整管线、整帧或默认推广完成。

```powershell
$env:CC_NATIVE_FRAME_COVERAGE = '1'
node native/tests/2d-poc/run-builtin-post-draw-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-builtin-post-draw.cjs <evidence-directory> docs/acceptance/native-2d-20261129/native-builtin-post-draw.json
```

## 第八十二批：真实后处理 GPU 与原生几何缓存

本批继续阶段 5，已通过[完整验收](acceptance/native-2d-20261129/native-builtin-post-gpu.json)，实现提交为 `9b48e6ca49`。测试项目通过已有 Cocos CLI、当前 v4 引擎和原始 effect 源码导出资源，使用对应内置管线 pass 的 fxaa-hq1/fsr1；没有手写替代着色器。SDK 与内置 builder 模块正文沿用前批指纹。已有 Native 场景 Model 在 Forward 阶段绘制网格，输出必须穿过实际后处理链；不新增、不使用 SpriteRenderer/ModelRenderer 组件。Forward、FXAA、半分辨率 FSR 和 HDR+FXAA+FSR 均验证 pass 名、黑色画面及恢复白色后的逐字节相等，当前 Windows 观测的白色像素分别为 256、256、277、244。

两个已有 Native PointLight 接入真实 Scene/Camera 后，裁剪数量为 2，并经过非空光源队列编排。当前真实配置在同一 Forward pass 内组织光源队列，未测量额外光照 pass 或局部光着色。真实路径揭示 Native Frustum.planes、Plane.n/d 的旧 TS 缓存适配仍运行。C++ 现接管已有 Line/Plane/Ray/Triangle/Sphere/AABB/Capsule/Frustum 上已识别的缓存 getter/setter、_arraybuffer、Float32Array/Int32Array 标量视图；保留对象和 buffer 身份、动态私有字段/构造器、字段 offset 访问、转换、部分写入及原始异常。

字段描述符由绑定私有 C++ 登记保存，随 VM 清理，不经脚本导出。安装要求原 SDK、脚本 ID、正文、描述符及字段来源相符。为校验 accessor 的闭包键，启动安装阶段将已验证的旧 SDK 函数用于 C++ 创建的隔离 Proxy；其缓存分支只触发原生 trap，不访问用户对象、构造器或字段 getter。复制到其他属性的 getter、用户覆写或被替换的字段记录保留原路径。该选择仍是迁移期协议，不宣称启动零脚本或最终内部状态隐藏完成。

普通配置两个 VM 各 52 个区间无非 main.js 脚本；40 组缓存/buffer/标量对照覆盖身份、cold/warm 读取、Float32/Int32、-0、NaN/Infinity、整数溢出、BigInt/Symbol 与抛错顺序。复制 getter、用户 getter 和字段元数据替换均有两次 VM 校准，额外用户源码/元数据探测调用为 0；旧播放器保持全部 52 项的引擎脚本正校准。JSB/TS/Web 源码未改，CMake 仅将几何手工绑定文件接入现有 Director 条件编译定义。

通用分派栈仍为 25,944 字节，独立几何缓存处理函数为 200 字节。三个 C++/头文件均使用 clang-format 12.0.1 与 native/.clang-format 检查，保持 Cocos Native 原有样式。12 种专项、148 组继承配置、三个 Camera/Canvas 组合及普通 Release ON → OFF → ON 通过；共 163 种不同配置。普通 Release 未启用执行观测，只验收实际像素与行为，不据此声明零脚本。TS/JSB/Web 与 SDK 未变，前批类型、15 套/115 项 Jest、Native/HTML5 构建检查按源码、日志和产物指纹明确继承；本批重新导出真实后处理资源，并重新构建全部五种 C++ 播放器。

最终核验发现专项 Release 与继承 release-runtime 使用同名输出，且覆盖率开关按同名前缀误选。已将专项名称改为 gpu-release-ON/OFF；单独重跑两个专项及两个继承配置，共四次补跑，原始串行日志及两份补跑日志均保留并校验。核验器要求所有继承执行记录数量和函数执行次数满足前批基线，不接受缺失覆盖率。完整原始结果用于像素逐字节和执行记录断言，提交的报告只去除 main.js 覆盖率并将已验证像素数组记录为 SHA256，保留引擎执行范围及图像统计。

当前网格使用 unlit 材质，真实 PointLight 裁剪/队列并不等于已验收局部光着色；局部光着色、阴影/反射 GPU、Bloom、其余内部状态/类型隐藏和整帧默认启用继续保留未通过状态。

```powershell
node native/tests/2d-poc/run-builtin-post-gpu-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-builtin-post-gpu.cjs <evidence-directory> docs/acceptance/native-2d-20261129/native-builtin-post-gpu.json
```

## 第八十三批：Bloom 编排与真实双滤波绘制

本批继续阶段 5，已通过[完整验收](acceptance/native-2d-20261129/native-builtin-bloom.json)，实现提交为 `3c9c8efdbf`，私有 loader 修复为 `bcbd84d095`。C++ 接管已有 Builtin Bloom 的 setup、通用 _addPass、Kawase Dual Filter 与 Mipmap Filter 绘制编排，不新增脚本导出类型或 JSB 算法，Web 与序列化实现不变。按现有 SDK、完整内置模块、原方法正文及描述符选择；未知 SDK/模块保留原路径，用户改写的方法保持原调用。SDK 选择也约束模块内透明色常量的初始化来源。

58 组原方法对照覆盖 pass/队列和纹理顺序、默认/显式参数、尺寸与参数部分写入、getter/方法抛错、停用、未知类型、最后一项的复制到屏幕，以及对象迭代数的转换次数。Mipmap 原实现两次连续写入 _bloomParams.x 的次序保持不变；Kawase 的 i-- > 0 使用递减前已经转换的数值，不重复执行用户转换。共享 C++ 数值操作增加可选的原数值输出，其他调用保持原行为。

loader 变体首次完整回归暴露旧枚举查询门禁的限制，运行已停止并保留失败日志。修复在原有私有管线服务初始化时保存已验证的 System/get 闭包，VM 清理仍随原服务释放；查询已执行的普通模块记录时不调用用户 loader。System 对象身份、原函数来源与正文、记录状态和返回 namespace 身份均继续核对。此初始化查询可执行已验证的 loader 函数，不宣称启动零脚本。相机夹具中原先 loader 导致 Bloom config/resize 回退的预期明确更新为 Native；行为结果及执行次数仍须与旧基线对照，不能放宽其余门禁。

真实资源沿用第八十二批通过 CLI 导出的 Bloom Kawase/Mipmap 材质。已有原生 Model、Camera 和离屏窗口验证两类 Bloom 的 LDR/HDR 及 HDR+FXAA+FSR 链，同时保留四种前批绘制配置；白色、黑色与恢复画面逐字节核对。十种配置在全部专项播放器中均与前批播放器完全一致，LDR 两类 Bloom 的像素均区别于无 Bloom 输出，HDR 白色亮像素由 Forward 的 256 扩展为 Kawase 的 672 与 Mipmap 的 608。普通与 loader 配置各重启两个 VM，每个 VM 均为 128 个区间，包含 58 组对照；除故意触发断言的 bloom-parity-2 保留原 formatString、匿名函数、formatStr 各一次外，其余 127 个区间无非 main.js 脚本。该诊断不是用户脚本例外，报告单独保留实际执行。

三个 C++ 文件通过 clang-format 12.0.1 与 Cocos Native 格式配置检查；MSVC Release 通用分派栈为 25,944 字节，Bloom 独立处理函数为 888 字节。10 种专项、150 组继承配置和三个 Camera/Canvas 组合共 163 组配置，以及普通 Release ON → OFF → ON 均通过。五种 C++ 播放器、格式、栈与运行门禁均重新验证。普通 Release 未启用执行观测，只签收实际像素和行为，不声明其零脚本；未改变的 TS/JSB/Web、SDK 与资源导出、类型/Jest/HTML5 检查按原日志和产物指纹明确继承。前批复制几何访问器与字段元数据替换的负例证据继续继承，不计为本批新增运行。

实际局部光着色、阴影/反射、其他内部状态与导出隐藏、整帧和默认推广仍未通过。后续继续 CSM、反射实际提交和局部光着色，并完成 Native 状态权威及实现细节隐藏。

```powershell
node native/tests/2d-poc/run-builtin-bloom-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-builtin-bloom.cjs <evidence-directory> docs/acceptance/native-2d-20261129/native-builtin-bloom.json
```

## 第八十四批：CSM、反射提交与斜近平面投影

本批继续阶段 5，已通过[完整验收](acceptance/native-2d-20261129/native-builtin-shadow.json)，实现提交为 `b06a49fdd2`。C++ 接管已有 CSM pass、级联 viewport 计算及反射 pass，连同 RGBE、所需 Vec3 操作和 LightInfo 构造一起执行。不新增脚本导出类、JSB 算法、智能指针或 C++ 序列化，Web 不变。保持实际 Math/getter、向量关系比较、部分写入及用户覆写；源码选择仍受已识别 SDK/内置模块约束。当前 2D SDK 未装载 TS ReflectionProbeManager 时，原生管线直接读取已有 C++ ReflectionProbeManager 登记表，不要求创建脚本管理器。

54 组 CSM/反射精确对照覆盖级联数、固定范围、屏幕 Y 符号、WebGPU 分支、浮点尺寸、清屏/深度/MSAA、阴影纹理、RGBE 边界、getter/Math 顺序和原始异常。夹具准备与观测分开，参考调用暂时恢复原 Vec3.toString，避免新辅助方法掩盖参考差异。真实 builtin-standard 材质通过原 CLI 导出，SDK 和内置 builder 正文沿用前批指纹；未使用 SpriteRenderer/ModelRenderer 或实验组件。

真实点光由零照度的 RGB 总和 0 变为 174,348；关闭及恢复均逐字节一致。真实四级 CSM 使用 512×512 阴影图，在同一个遮挡物保持可见时切换 castShadow，当前产生 69 个不同字节，移除与恢复一致。原生平面探针使用实际镜面相机和离屏纹理，C++ 登记表可在无脚本管理器时提交；材质颜色变化影响纹理，恢复结果一致。旧播放器缺少此登记表入口，夹具明确提供仅用于旧/回退路径校准的最小 getProbes 适配，不将其计入新路径实现。

实际反射揭示已有 Camera::calculateObliqueMat 对正交投影使用了透视矩阵的固定第四行，且没有同步派生缓存。修复使用齐次远角、实际第四行及后端 clipSpaceMinZ，更新 projection inverse、view-projection、其逆矩阵和 frustum。当前 Windows GL 的六组非退化正交/透视用例核对近平面、远角与缓存一致性；旧播放器六组均失败，实际镜面目标只剩背景，新播放器均通过。此处不声称其他图形后端已验收，也不将退化裁剪平面计入可逆矩阵门禁。

普通与 loader 配置各重启两个 VM，每个 VM 的 200 个区间中，除前批故意断言的 formatString、匿名函数、formatStr 各一次外，其余 199 个区间无非 main.js 脚本。通用分派栈 25,944 字节，shadow/reflection 808 字节、reflection math 664 字节；两个 C++ 文件通过 clang-format 12.0.1 / native/.clang-format 检查。10 种专项、152 组继承配置、三个 Camera/Canvas 组合共 165 组配置及普通 Release ON → OFF → ON 均通过，五种最终播放器均重新构建。普通 Release 只验收像素和行为，不声明未观测的零脚本。类型、Jest、SDK、HTML5、Web 与未变的无 VM 核心检查按源码和原日志指纹明确继承，真实光照资源本批重新导出；完整原始像素用于断言，提交报告以 SHA256 保留图像结果。

完整回归首次在 OFF 配置暴露夹具依赖 Native 元数据回调的错误；关闭路径现从现有全局 legacy 对象取得准备数据，未修改运行时 JSB。失败日志保留，最终五种构建完成后以修正夹具重新运行整批并通过核验，专项和核验器提交为 `92b4883c66`。

本批仅签收已测的实际点光着色、四级 CSM、原生登记表与平面反射提交，以及 Windows GL 非退化斜近平面投影。完整探针组件/管理器生命周期、其他内部状态与隐藏、整帧和默认启用仍未签收；下一步继续 Native 状态权威与实现细节隐藏，不能将函数体下沉等同于完整 C++ 对象模型。

```powershell
node native/tests/2d-poc/run-builtin-shadow-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-builtin-shadow.cjs <evidence-directory> docs/acceptance/native-2d-20261129/native-builtin-shadow.json
```

## 第八十五批：Director 加载状态权威

本批实现提交为 `b1b9996952`，专项及回归工具提交为 `6b26cd5914`，171 种 Windows 配置已通过[最终核验](acceptance/native-2d-20261129/native-director-state.json)。`cc::Director` 直接持有正在加载的场景标识，正常 Native 单例的 `_loadingScene` 仅保留原生访问器，不再保留 VM 数据字段。C++ 存储使用 `std::u16string`，无损保留空字符、非 BMP 字符及单独的代理码元；这是运行时状态，不承担序列化职责。

私有绑定只在初始化元数据与当前对象描述符一致、原字段是可写且可配置的字符串数据字段时接管。检查不执行字段 getter。已有用户访问器或不同薄壳保留原边界行为，不作为完整 Native 状态模型已完成的依据。未新增 `jsb.Director.getLoadingScene`、`setLoadingScene` 或其他脚本导出；`.jsb.ts`、Web 及资源包均未修改。

场景加载仍保留既有顺序：先检查忙状态，查找资源包，派发加载前事件，再记录场景名并调用资源包加载；完成回调先结束计时、清空状态，再切换场景或交付失败。资源包同步抛出异常时保留原有部分状态，不在此次迁移中新增取消或重试策略。正常公开 API 的字符串场景名行为不变；直接向私有字段写入非字符串会抛出 `TypeError`，且不改变 C++ 状态。借用原型方法的普通对象继续使用自身状态。

`Director::shutdown` 在 VM 清理时清空场景名。无 VM 测试覆盖完整 UTF-16 内容、清理及重新初始化；实际播放器覆盖空值/Unicode/长字符串往返、无效内部写入、忙状态、成功、异步失败、同步异常、缺失场景以及两个 VM。加载诊断的四类区间仍执行既有引擎日志脚本，验收会保留实际函数记录，不能因此宣称加载链路完全零脚本。

验证沿用上一批 165 种 Windows 配置，增加六种状态专项配置；播放器串行运行。既有回归脚本增加可选产物前缀，避免覆盖历史证据。普通 Release 只核验行为和像素，不作未观测的零脚本声明。栈检查使用当前发布对象，MSVC 主分发栈为 26056 字节，基线为 25880 字节，仍在既定增量上限内；同时修复测试工具重新编译历史对象时的 Windows 命令行引号问题。四个改动的 C++/头文件按 `native/.clang-format` 与 clang-format 12.0.1 检查。

维护和相机布局专项的绝对启动帧号会随实际加载耗时浮动。对照保留原始帧号，校验每个 VM 的同步观测组仍位于同一帧，再归一化绝对编号；Batcher 查询/排序与第二次 VM 的销毁之间仍严格保持原来的三个帧间隔。五秒采样窗口完成的总帧数分别为原版 158 帧、当前版 155 帧，这项计数只验证至少完成 60 帧并保留原值，不作为性能比较；60 个连续稳态帧、校准回调与随后 10 帧继续逐项核验。操作、脚本身份、函数范围与执行次数均逐项比较，不将诊断记录整体忽略。三种相机配置分别核对各自产物指纹，避免将组件单独开启误配为全开启播放器。

Root 的创建/销毁所有权、管线状态及内部接口隐藏仍需继续迁移。本批只使加载状态的实际所有者进入 C++，不签收完整 Director/Root 对象模型、整帧或默认推广。

```powershell
node native/tests/2d-poc/run-director-state-regressions.cjs <evidence-directory>
node native/tests/2d-poc/verify-director-state.cjs <evidence-directory> docs/acceptance/native-2d-20261129/native-director-state.json
```

## 第八十六批：Root 原生强引用

本批实现提交为 `da05ef427b`，回归编排与核验器提交为 `720cc7014a`、`01f676a8e7`，177 种 Windows 配置已通过[最终核验](acceptance/native-2d-20261129/native-root-owner.json)。Root 复用现有 `RefCounted` 对象模型，Director 的当前 Root 由 C++ 裸指针和手工 `addRef/release` 管理；不新增智能指针。先保留新对象、更新当前指针及绑定关联，再释放旧对象，重复设置同一对象不改变引用。场景切换重置时间和帧渲染优先使用这个原生指针。VM 清理在场景和持久节点释放之后清空 Root，并移除绑定关联回调。

正常 Native 单例的 `_root` 是私有访问视图。C++ 绑定关联保留已有脚本实例及其暂存元数据的身份，不再以脚本字段决定原生对象的生存期。绑定不执行 Root 调度算法，未增加 Director 的脚本 `getRoot/setRoot` 或引用计数接口，`.jsb.ts` 和 Web 未改。私有写入只接受实际 Native Root 或 null，拒绝普通对象、伪原型对象、其他原生类型及 Proxy，不探测用户 getter；借用公开 Director 原型方法的普通对象仍走其原有字段语义。

Root 的析构只在自身是当前实例时更新静态指针，避免旧对象销毁破坏新实例；临时实例销毁后恢复 Director 仍持有的 Root。无 VM 测试覆盖重复保留、替换、旧对象释放、临时实例销毁、回调看到的新状态以及 shutdown。实际播放器覆盖两个 VM、循环 GC、实例及 pipelineEvent 元数据身份、不合法写入和公开面；20 个观测区间均无引擎脚本。初始化及 getter、管线构建 getter、真实场景切换、Camera/Canvas 五项配置与上一批逐项对照通过，六个 C++ 文件符合 clang-format 12.0.1。

上述只签收正常 Native 构建下的对象保活与当前实例归属。六种 Root 专项及既有 171 种 Windows 配置、三种 Camera/Canvas 像素、普通 Release ON → OFF → ON、格式及栈门禁通过；主分发栈保持 26056 字节，Root 独立处理函数为 40 字节。初始化仍沿用现有公开绑定创建入口，Root 内其他池、动画服务与管线配置状态尚未全部迁移，整帧默认推广仍未签收。

完整对照发现关闭、仅组件开启和刻意改变 SDK 指纹的绘制配置中，几何缓冲区缓存的首次初始化会落在不同观测区间；同一 SDK 配置的两次 VM 也复现了相同六次调用在不同区间出现的情况。核验器只对这三种配置的实际绘制区间、已知 SDK 字节及特定 `_arraybuffer` 缓存函数正文指纹归一化 0/6 次初始化，并记录变动前后的完整执行列表。显式缓存 API 专项、其余函数次数、业务结果和像素仍严格比较。正常 Native 配置和新增 Root 专项不应用这项归一化，继续要求观测区间零引擎脚本；回退与未知 SDK 配置不据此声明零脚本或性能改善。

整批在最后一个 `camera-components-only` 配置复制 `v8.dll` 时因磁盘空间耗尽中断，未启动该场景。只清理测试构建目录中 100 份与保留的播放器逐字节相同的临时 `v8.dll`，释放 2,873,804,800 字节；运行时源码、日志、资源与基线播放器均保留。原日志、清理清单的路径/字节/指纹和续跑日志进入证据，编排新增显式续跑入口，仅补跑最后相机配置和发布回退。核验器重新检查全部 177 份结果及各自播放器指纹，未将中断当作场景通过。

```powershell
node native/tests/2d-poc/run-root-owner-regressions.cjs <evidence-directory>
# Only after the recorded disk-space interruption at the final camera case:
node native/tests/2d-poc/run-root-owner-regressions.cjs <evidence-directory> --from-camera-components-only
node native/tests/2d-poc/verify-root-owner.cjs <evidence-directory> docs/acceptance/native-2d-20261129/native-root-owner.json
```

## 第八十七批：Root 原生池与工厂基础层

本批实施中。C++ Root 的模板工厂按实际 C++ 类型持有模型/光源池，现有 UIModelProxy、Batcher2d 与 Skybox 调用点直接使用池。模型每批 10 个、光源每批 4 个，分配按 LIFO；`destroyModel` 先归还后移除场景并销毁，`destroyLight` 移除场景并销毁但不归还，`recycleLight` 归还并移除场景但不销毁。既有公开 Root 工厂已接入未覆写的 Model、DirectionalLight、SphereLight、SpotLight、PointLight 与 RangedDirectionalLight 构造器；未知构造器和变化的原型仍走原 TS 回退，不能将默认工厂检查点当作完整 Root 工厂下沉。

私有 `RootObjectPool` 使用原生指针和手工引用，每个 backing 槽位都持有引用，包含已分配区间以外的槽位；槽位覆盖、截断和 Root 释放时逐项释放，保留原数组的对象保活语义。池会按原阈值计算缩容数量，并接入当前 Native 帧末维护时钟。该类型不导出到脚本，Root 的内部缩容入口对绑定生成器隐藏，JSB/Web 和序列化职责不变。

无 VM 测试使用真实 Model/Light，验证预分配、LIFO、第二批扩容、缩容时的销毁/引用数量、光源回收与销毁区别、Root 显式销毁/再次析构，以及部分构造失败后的引用释放。既有 Root 所有权和事件核心测试继续通过。实际 Camera/Canvas 的 UI、渲染组件、复合组件和相机像素与上一批一致；实际光照/阴影/反射和维护专项继续验证。旧维护文件的纯格式整理独立提交为 `a1d2baff5a`，功能改动按 Cocos Native 原有格式单独记录。

默认原生构造不再借用脚本构造函数。绑定使用已有类直接创建实例视图，并补充 Model 的 `_device`；已有视图复用时不再运行薄壳构造，也不覆盖用户保存的字段。Root 的私有 VM Map 保留池槽位对应的视图，包含自定义元数据；槽位覆盖/截断在释放原生引用之前通知绑定失效，Root 销毁先移除池登记再释放，避免失效通知遍历已释放的池。视图关联随 Root/VM 清理，不使用全局强引用保留模型，也不导出池和内部维护接口。

公开 API 专项在两个 VM 验证六种默认类型、GC 身份、LIFO、光源销毁不回收、用户 initialize/destroy 顺序和原始异常；全部观测区间无引擎 TS，旧播放器同一专项会观测到 TS 池与 Model 薄壳构造，提供校准。默认工厂未向原 VM Map 添加池。Camera/Canvas、实际 PointLight/CSM/反射像素与基础层逐项一致，既有维护专项通过。首次接入错误使用惰性 `_getCtor` 缓存，造成原生模块注册中断；改为在注册时保存原生原型的公开 constructor。通用对象转换仍调用 TS `_ctor` 的问题也由实际覆盖率检出并修复，保留失败日志。[实施检查点](acceptance/native-2d-20261129/native-root-factory-checkpoint.json) 不代表整批验收。

缩容检查点进一步将原生池登记到现有维护序列，保留与普通池之间的注册顺序及遍历时快删的行为，移除“全部普通池之后再缩容 Root”的处理。登记视图仅携带私有原生关联和维护函数，不导出池类型或新增 Root 脚本接口。原生池复用现有 RefCounted，Root 所有引用、维护登记引用和执行期间临时引用均显式配对；用户回调期间当前元素也保留引用。缩容读取当前端点并调用实际 destroy，失败立即停止，不先扣减空闲数或维护时钟。已识别 SDK 的普通回调桥改为 C++ 直接使用实际 Reflect.apply，未知桥保留原路径，JSB 不增加算法。

专项揭示扩容后 checked-out 对象不一定仍在 backing 槽位中。此前绑定用槽位成员关系判断是否能归还，导致旧批次光源漏回收；现改为查询对应类型的池，槽位成员关系只用于实例视图保活。两个 VM 和旧播放器对照覆盖混合注册顺序、回调删除较早的普通池、原始 Symbol 失败、失败重试和重入分配，顺序与时钟逐项相同。混合维护、重试及重入分配区间无引擎 TS；主动调用普通 Pool.destroy 的对照保留原 TS 执行，未将其纳入零脚本结论。无 VM 核心另覆盖回调失败、回调销毁池/Root 的元素及池保活、无效截断结果，以及绑定登记失败不影响 C++ 创建、登记可重试。PointLight 在临时无管线 Root 中只使用夹具初始化覆写；真实初始化由默认工厂与 PointLight/CSM/反射 GPU 专项验证。[缩容检查点](acceptance/native-2d-20261129/native-root-shrink-checkpoint.json) 仍不代表整批验收。

池生命周期检查点将默认 `Pool.destroy`、`ScalableContainer.destroy`、管理器 addContainer/removeContainer 接到 C++；只替换已识别 SDK 中未改动的方法，保留类方法描述符、实际父类方法、回调的无绑定 this、实时端点/存储读取、异常前部分状态和快删顺序。发现池原型通过现有维护参数和登记实例完成，不增加 JSB 元数据协议或运行算法，也不导出管理器实现类。显式传入真值析构器的弃用重载暂保留原诊断路径；其他池操作也不据此宣称已原生化。

20 个公开生命周期观测区间与旧播放器在两个 VM 中对照，覆盖重复销毁、借用方法、端点变化、原始 Symbol 异常、重试、实际 super 覆写和管理器重复登记/移除；全部无引擎 TS。此前 Root 回调中调用普通 Pool.destroy 的四个 TS 方法也已消除，8 个混合维护区间无引擎 TS。私有原生池视图的函数改为读取 V8 实际接收者，避免将普通视图当作具有 Native internal field 的实例，并直接重抛原始回调异常；实际测试覆盖存活视图的直接调用、原始 Symbol、Root 回收后保留视图的调用。

**更正上一检查点的 GC 推断：** 实际 Windows/V8 测试中，未显式 destroy 的临时 Root 被 GC 回收后，维护视图已立即移除；在 GC 之后、下一次维护之前新增普通池，仍保持 A/B/C 的顺序。原因为当前 Root 的 SWIG finalize 回调为空，`jsbFinalizeWrapper` 先复位 GC 标志，随后 `Object` 的析构释放 RefCounted private object 才触发 Root 析构。因此上一检查点“GC 分支跳过 VM 数组修改就必然留下视图”的推断不成立，未将它作为实际复现的缺陷修复。当前和旧播放器均通过这一 GC 对照；这一结论限于已测 Windows/V8 路径，不推及其他所有权/平台。[本轮核验](acceptance/native-2d-20261129/native-pool-lifecycle-checkpoint.json)

下一步补齐用户工厂/原型变化和 VM 池移除，继续迁移其他普通池操作与弃用诊断路径。VM 中回调销毁 Root 的契约仍未签收，无 VM 的保活验证不能代替这一门禁。随后验证当前源码的开关、发布回退和完整继承配置。其他平台/回退配置的维护行为仍需单列核验，不据现阶段通过项签收完整对象模型或整帧目标。

本轮测试空间不足前清理 18 份已结束 Root 专项中、与保留播放器哈希相同的临时 v8.dll，释放 517,284,864 字节；只删除经解析路径确认位于测试构建目录的普通文件，保留基线、源码、资源和日志，清单进入检查点证据。

池生命周期专项继续运行时，又按相同路径与哈希规则清理 100 份已结束场景的临时 v8.dll，释放 2,873,804,800 字节；保留本轮及旧基线、源码、资源和日志，独立清单进入池生命周期检查点。

用户工厂检查点建立按构造器身份键区分的 C++ Model/Light 池，键与默认 C++ 类型池分开，批次仍为 10/4。Root 的有序池列表保有实际对象和部分构造失败/重入产生的池，构造成功后才发布键映射；同键重入后外层映射覆盖内层，但两池仍由 Root 管理。槽位成员查询包含这些尚未发布或不再作为当前映射的池，用于保存实例视图；失败、Root 销毁及回调执行期间的池/元素引用由 C++ 配对处理。无 VM 测试覆盖独立键、LIFO、部分失败、重试、同键重入、Light 4 个一批、构造期间销毁 Root 及最终引用释放。

用户构造器身份与实例元数据保存在 Root 的私有 VM Map；原生工厂只捕获 Root 指针和整数键，不以全局强根持有脚本构造器。绑定使用实际构造器与 newTarget 创建用户实例，将返回的 Native Model/Light 交给 C++ 池；只在初始化和实际用户方法处执行脚本。34 个区间在两个 VM 中与旧播放器对照，包含两个模型子类、光源子类、Proxy 构造器、constructor getter 一次读取、部分构造的原始 Symbol、重试和同键重入，行为逐项一致、无引擎 TS；新增工厂未进入原 VM 池 Map。独立函数夹具验证 Root、工厂闭包和实例互相引用的循环可回收，避免把 async 活动帧保留的局部变量误判为泄漏。

实际覆盖率最初仍观测到模型薄壳 `_ctor`。模型模块晚于 Root 元数据安装，因此仅在安装时标记构造函数不够；现于用户模型工厂调用前准备已识别的默认函数及绑定实际缓存。适配放在已有 Native Director 编译范围内的 Native 构造包装器，保留 `_getCtor` 的选择，仅替换已识别的默认设备字段适配，不引入通用函数调用拦截或 JSB 算法。最初将条件代码放在未启用该源文件宏的通用 Object.cpp，导致适配没有进入执行路径，已移至实际构造入口并由覆盖率复测消除残留。

此检查点限定于有效 Native Model/Light 实例返回值。原 TS 在运行时未验证的普通对象返回值现在会被原生类型检查拒绝，非法输入和完整兼容契约仍需独立签收；不将它们混入已对照的有效子类结果。该检查点尚未完成的默认构造器缓存和池别名由下面的后续检查点补充。VM 内销毁重入、剩余普通池操作与弃用诊断、完整 Windows 配置和发布回退仍未通过。[用户工厂检查点](acceptance/native-2d-20261129/native-root-user-factory-checkpoint.json)

### 默认构造器缓存与池别名检查点

C++ 默认工厂现在采用绑定实际缓存的 `_ctor`，首次直接原生创建也建立相同缓存。Model 已缓存的默认构造不会因随后替换原型 `_ctor` 而改变；Light 已缓存的空构造同样保持为空。首次用户 Light 构造会缓存实际回调，恢复原型后仍保留该选择。创建入口不再依据 `prototype.constructor` 是否仍指向自身来选择旧 TS 池。

设备 getter 被用户覆盖时，Root 将现有原生 Model 池关联到同一构造器键，保留空闲槽位、LIFO 身份和批次；只有实际扩容才调用用户构造。恢复 getter 后继续使用同一池，不拆成第二份存储。池填充每次先保留当前工厂副本，确保回调中替换工厂不会销毁正在执行的回调，随后槽位读取新工厂。Root 销毁会移除该池的所有构造器别名。实现仍使用裸指针及配对引用，不新增脚本导出或 JSB 算法。

实际 Windows/V8 对照使用仍保留 TS Root 工厂的 `root-pools-signed-ON`，四组用例共 39 个操作：Model 缓存/constructor 属性、设备 getter 变更与恢复、Light 空缓存、首次用户 Light 缓存。当前两个 VM 的 78 个区间行为一致且无引擎 TS；默认工厂 76、用户工厂 34、混合缩容 8 个区间也无引擎 TS，用户工厂循环可回收。临时 Root 的光源用例覆写 initialize，不承担真实管线初始化验证；真实默认工厂、Camera/Canvas 和 PointLight/CSM/反射 GPU 像素分别回归，与上一检查点一致。无 VM 核心覆盖别名复用/扩容/清理及填充中工厂替换；五个 C++ 文件通过仓库 clang-format 12.0.1 检查。

这些是诊断 Release ON 的实施证据，不是整批验收或性能结论。原生与脚本混合创建的完整支持矩阵、非法工厂/原型契约、VM 销毁重入、其余回退表和普通池操作、当前源码的全部开关/发布/继承配置仍待验证。[本轮检查点](acceptance/native-2d-20261129/native-root-factory-mutation-checkpoint.json)

```powershell
node native/tests/2d-poc/verify-root-factory-mutation-checkpoint.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261129/native-root-factory-mutation-checkpoint.json
```

### Root 池关闭配置与发布检查点

测试工具在关闭配置中不再创建不存在的 `_installFrameMaintenance` 或 `_installNativeShell`，避免改变 SDK 原有能力选择。普通池和缩容夹具只在 OFF 的临时资源中暴露已有管理器；正常 ON 仍通过实际安装入口观察，SDK 字节保持不变，产物同时记录原 SDK、实际暂存 SDK 和工具指纹。OFF 缩容通过原 TS 管理器 update 执行，并在对应回调边界采样；ON 继续采样 C++ 帧末维护。Root 原生维护视图的 GC 专项明确只接受原生池配置。

当前源码的五组 API 专项分别在诊断 ON、诊断 OFF、组件单独开启、普通 Release ON/OFF 运行，共 25 组配置通过。专项包含默认工厂、用户工厂、混合缩容、普通池生命周期和默认构造器变化；操作结果和回调顺序对齐。诊断 ON 的 216 个区间无引擎 TS，两个诊断回退配置各 108 个区间保留实际 TS 执行作为正校准；普通 Release 不作零脚本声明。原 TS 工厂基线另复测缩容、普通池生命周期和构造器变化。

循环回收不纳入无差别的跨配置相等判断：原生用户池在诊断 ON、普通 Release ON 的两个 VM 中均回收 Root/工厂/实例循环；OFF 和组件单独开启保持原 TS 工厂的不可回收循环，与保留的迁移前专项校准一致。该差异独立保留，不能宣称回退配置满足最终原生所有权目标。

普通 Release OFF 复制第四组场景 DLL 时空间耗尽，前三组已完成且未重跑；核对进程、路径和保留播放器哈希后，只清理已结束临时目录中相同的 v8.dll，保留源码、基线、资源和日志，再续跑余下两组。两份独立清单为构建目录下的 `root-pools-rollback-duplicate-cleanup.json` 和 `root-pools-rollback-duplicate-cleanup-2.json`，各清理 40 份副本。

本轮没有 C++、JSB 或 Web 实现改动；C++ 格式证据沿用构造器缓存与池别名检查点。本轮仅签收上述 API 配置，完整继承 Windows 配置、当前渲染和发布切换门禁、剩余池状态及整帧目标仍未通过。[核验记录](acceptance/native-2d-20261129/native-root-pool-rollback-checkpoint.json)

```powershell
node native/tests/2d-poc/verify-root-pool-rollback-checkpoint.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261129/native-root-pool-rollback-checkpoint.json
```

### Root 场景移除顺序检查点

继续核对 VM 池回退前，实际发现 Native `destroyLight` 额外读取了 constructor，并把池存在性作为快路径条件；原 API 直接移除光源并销毁，不依赖构造器和池。现在 C++ 对有效 Native Light 直接执行该流程，包含未进入 Root 池的光源。用户在 constructor 上设置抛异常 getter 时，destroyLight 也不读取它。

Model 销毁和 Light 销毁/回收在判断 scene 后，会在实际移除处再次读取 scene；Light 在第二次读取前先读取 type。此前 C++ 保存第一次 scene 并直接调用，导致用户 getter 的次数和接收者不同。现保持原求值顺序，使用第二次 getter 返回的实际对象作为移除回调的 this，保留第一次 scene、type 或第二次 scene 抛出的原始 Symbol，并在失败处停止，不调用后续 destroy。未知光源类型和无场景路径不会额外读取 scene/type。

专项覆盖五类光源的移除入口、无场景、非池内光源、未知类型、三个 getter 失败点、Model 销毁及 Light 回收，共 13 个操作。原 TS 基线通过；修复前 Native 播放器由同一夹具检出 `destroyLight unexpectedly read constructor`；当前两个 VM 的 26 个区间与 TS 操作结果一致且无引擎 TS。默认工厂、用户工厂、混合缩容、普通池生命周期和构造器变更的 216 个区间复测通过且无引擎 TS；用户工厂循环回收、Camera/Canvas 和光照 GPU 像素对照通过。一个改动的 C++ 文件通过 clang-format 12.0.1 检查，JSB、Web、脚本导出和对象引用方式未改。

本轮只签收该求值与回调顺序；Native Root 初始化仍创建两张空 VM 回退表，未将它们误称为已删除。剩余归还/告警契约需要先原生化，再移除这些表。完整配置、发布切换、非法工厂和销毁重入等仍保持门禁。[核验记录](acceptance/native-2d-20261129/native-root-detach-checkpoint.json)

```powershell
node native/tests/2d-poc/verify-root-detach-checkpoint.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261129/native-root-detach-checkpoint.json
```

### Native Root 移除 VM 池表检查点

正常 Native Root 的 `_ctor` 已不再创建 `_modelPools`、`_lightPools`，Model/Light 的创建、归还与复用使用 C++ 所有的池。有效 Native 对象的缺池路径也不再调用 TS Root 方法：recycleLight 在构造器键未登记时直接返回，不读取 scene 或调用 destroy；destroyModel 重新读取一次 constructor.name，告警成功后才调用 destroy，不读取 scene。保留构造器 getter 的实际次数、name getter、参数字符串转换和告警后端的求值顺序，失败处传播原异常。

告警适配复用已有私有 diagnosticsState，不新增 JSB 协议或脚本导出；C++ 格式化当前 Windows Release SDK 的 1300 文本，按实际诊断后端执行，因此后端关闭、用户覆盖或抛异常仍生效，VM 清理时释放该关联。DEBUG 和其他 SDK 的告警格式仍需独立验证，不能将当前 Release 结果推广到全部构建。绑定中的私有构造器身份与实例视图 Map 是脚本元数据，仍按需保留，不承担池分配或生命周期算法。

借用普通对象调用 Root.prototype._ctor 的兼容路径仍创建旧字段，以保留已有 getter/setter、构造顺序和部分失败契约；这不是正常 Native Root 的运行状态。Native Root 销毁/归还 API 要求对应的 Native Model/Light 实例，普通对象和包裹实例的 Proxy 会被类型检查拒绝；完整非法输入兼容门禁仍未签收。Web 和关闭配置的 root.jsb.ts 原实现未改。

新增专项给旧池字段安装抛异常的原型 getter/setter，在构造、创建、归还和复用全过程访问次数为 0；实际实例不含两张表。七种缺模型池的成功/异常路径、三种缺光源池的构造器值，以及用户模型复用共 13 个操作，与保留的 TS 基线对齐，两个 VM 的 26 个区间无引擎 TS。默认/用户工厂、混合缩容、普通池生命周期、构造器变更、场景移除及普通/getter 初始化专项复测，共 392 个区间无引擎 TS；用户工厂循环回收通过。

首次 GPU 组在初始化 getter 任务尚未确认退出时启动，违反串行约束，其报告以 `*-unaccepted-overlap.json` 保留并排除。两个任务均确认终态后，Camera/Canvas 和光照专项按序重跑，像素与上一检查点一致。一个 C++ 文件按仓库 clang-format 12.0.1 严格检查。本轮仅签收上述状态与行为，当前源码的完整 Windows、发布切换、混合创建、VM 销毁重入、其余普通池及 Root 服务仍需继续。[核验记录](acceptance/native-2d-20261129/native-root-pool-state-checkpoint.json)

```powershell
node native/tests/2d-poc/verify-root-pool-state-checkpoint.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261129/native-root-pool-state-checkpoint.json
```

### 普通 Pool 分配与归还检查点

已有公开 Pool.prototype 的 alloc、free、freeArray 在 SDK 方法身份和函数体未变化时由 C++ 替换，沿用原类方法的长度、描述符和不可构造性质；不导出新的池实现类，也不新增 JSB 协议。登记阶段只检查属性描述符，遇到用户方法 getter 或覆盖时保留它，不提前调用 getter。

alloc 保留每次读取批次数、存储和工厂的顺序，扩容工厂的 this 仍为 Pool；用户工厂重入、替换存储或改变批次数时，当前赋值仍写入先前求值的目标，下一步读取实际状态。free 保留前置自增，alloc 保留后置自减的数字转换、写回与取槽位顺序；BigInt、Symbol 和用户转换保留原边界。freeArray 先截断存储，再读取实际 Array.prototype.push.apply 并调用，最后按实时输入长度修改端点；自别名、用户 apply、部分参数读取失败和推入后失败都按原状态保留。

24 项实际 API 操作与上一播放器对照，覆盖 LIFO/扩容、工厂接收者与重入、实时 getter、BigInt、批量自别名、动态 apply、多个原始 Symbol 失败点及用户 alloc getter。当前两个 VM 的 48 个区间无引擎 TS；旧版每个区间均保留引擎执行作为正校准。Root 池状态、默认/用户工厂、缩容、生命周期、构造器变化、移除顺序和普通/getter 初始化复测后，共 440 个区间无引擎 TS。帧末维护、用户工厂循环回收、Camera/Canvas 和光照像素回归通过。

MSVC 栈门禁初次发现主分发函数为 26,472 字节，超过 25,880 + 256 的既定上限；失败日志保留，未放宽门禁。将原有 Root 构造/initialize 分支拆到绑定内部 C++ 函数后，主分发降至 25,944 字节，Pool 算法和 Root 初始化函数分别为 256、360 字节，全部通过。拆分后的初始化路径已用最终播放器重跑。一个改动的 C++ 文件按 clang-format 12.0.1 与 native/.clang-format 严格检查。

普通公开 Pool 当前仍使用既有 VM 存储和构造函数，本轮迁移的是操作算法，不能把它等同于 Root 所有的 C++ 对象池。直接调用公共 tryShrink、普通 Pool 构造和显式析构器的弃用告警仍需继续迁移；完整 Windows 配置、发布切换与整帧门禁保持未通过。Web、JSB 和智能指针使用方式未改。[核验记录](acceptance/native-2d-20261129/native-pool-operations-checkpoint.json)

```powershell
node native/tests/2d-poc/verify-pool-operations-checkpoint.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261129/native-pool-operations-checkpoint.json
```

### Pool 公开缩容、显式析构与维护适配检查点

公开 Pool.tryShrink 已接到 C++。它保留实际端点/阈值读取、带符号右移、实际 Math.floor 的 getter/调用顺序和逐次读取的析构器；缩容析构器的 this 仍为 Pool。回调修改端点时按新端点结束遍历，最终从实时端点扣减原缩容数；参数转换、槽位读取、回调或数组长度失败时保留已发生的状态和原始异常。

显式传入真值析构器的 Pool.destroy 不再调用 TS 回退。C++ 复用私有诊断状态，格式化当前 Release SDK 的 14100 告警，再调用无绑定 this 的显式析构器；真值参数不会读取缓存 _dtor，假值参数不告警并保留原缓存路径。告警后端抛异常时不继续读取池字段，非可调用参数只有实际遍历调用时才报错，空池仍可完成清理。Root 的 1300 告警也复用该 Release 格式化器，DEBUG/其他 SDK 格式仍需单列门禁。

维护遍历能识别原生方法并直接进入 C++ 缩容，不通过脚本调用桥。实际异常/重试测试进一步检出 manager.update 的两层 JSB 箭头适配仍在执行，现将已识别的 update/tryShrink 适配接到既有 C++ NativeEventScope，并交接新的默认方法身份，使普通帧继续直接推进 C++ 时钟与维护。适配保持词法管理器语义、实际 jsb.Director._frameMaintenance getter、原始参数和异常；原调用会丢弃 FFI 返回值，C++ 也保持这一行为。额外用例验证默认帧不会因 FFI 被用户覆盖而绕回适配入口。

25 项新操作与旧播放器对照，覆盖半缩容、阈值/舍入、实时 getter、Math.floor 覆盖、原始 Symbol、重试、动态 FFI 和显式析构。两个 VM 的 50 个 API 区间及 4 个真实维护区间无引擎 TS；既有 Pool/Root 和初始化专项复测后，共 490 个 API 区间无引擎 TS。用户工厂循环回收、维护、Camera/Canvas 和光照像素回归通过。主分发栈 25,704 字节；缩容、析构、Release 告警、维护适配函数分别为 208、280、224、112 字节，原有栈门禁未放宽。三个 C++ 文件通过仓库 clang-format 12.0.1 检查。

编排时间戳发现首次维护回归尚未结束，新基线已开始；只将这两份报告标为 `*-unaccepted-overlap.json` 并保留。确认所有运行句柄终态后，两项按序重跑，最终核验只读取重跑产物；GPU 使用另行串行完成的一组报告。

本轮没有新增脚本导出、JSB 算法或 Web 修改。公开普通 Pool 的构造函数和 VM 存储仍保留；不能据方法下沉宣称该工具类已具备完整 C++ 对象模型。完整配置、发布切换、混合创建与 VM 销毁重入、其他 Root 服务及整帧目标继续保留门禁。[核验记录](acceptance/native-2d-20261129/native-pool-shrink-checkpoint.json)

```powershell
node native/tests/2d-poc/verify-pool-shrink-checkpoint.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261129/native-pool-shrink-checkpoint.json
```

### Pool Native 构造入口检查点

Native 配置新增 pool.jsb.ts，只交付原类型、ScalableContainer、管理器和 max 的身份元数据，并选择返回的既有公开 Pool 类型。原 Web pool.ts 未修改，Native 的 pool.legacy.ts 与该文件字节一致；cc.config.json 只新增 NATIVE 条件下的一个模块替换。JSB 不执行初始化算法，不新增 jsb.Pool 或其他脚本导出。公开泛型类型、继承写法与构造签名通过 TypeScript 使用样例检查。

C++ 构造代理保留 Pool 名称、四参数长度、原型 constructor 描述符、instanceof 和实际 newTarget。默认父类由 C++ 分配对象、设置 _poolHandle 并调用实际登记方法；动态替换父类时调用实际父构造器，允许它返回替代对象。随后按原顺序初始化字段、调用实际 Math.max、计算阈值、设置端点并预分配。初始工厂仍不绑定 this，工厂前先取得实际存储和 push；登记/字段/数值转换/工厂失败保留已发生的部分状态。缺省参数不会读取代理参数数组的继承槽位。构造后的对象和工厂循环在 destroy 后可回收。

生成的新 Release SDK 为 2,543,689 字节，FNV64 为 2236eee8246f7e6e。C++ 保留原 SDK 签名并加入该精确签名，不放宽为任意 SDK；构造适配同时检查已识别的完整类体。早期安装使维护参数可能直接持有原生 tryShrink，因此维护遍历优先识别 C++ 方法，再走原 SDK 的旧方法匹配，避免回到旧数值快路径。

同一份新 SDK 在旧、新播放器中完成 21 项构造操作对照，覆盖默认/分数批次、缺省参数、用户子类、代理 newTarget、动态父类、继承 setter、注册和工厂的原始 Symbol 失败、实际 Math getter 与多次数值转换。当前两个 VM 的 42 个区间无引擎 TS；连同 Root/Pool、两种初始化专项，共 532 个 API 区间无引擎 TS。维护、循环回收、Camera/Canvas 和光照像素与上一检查点对齐。当前播放器使用原 SDK 的 48 个分配/归还区间和 50 个缩容/析构区间也无引擎 TS；新 SDK 在保留的旧 OFF 播放器上通过分配/归还回退烟测，此项不替代当前源码 OFF 构建及完整发布门禁。

主分发栈仍为 25,704 字节，构造处理函数为 272 字节，未放宽原有门禁。两个 C++ 文件按仓库 clang-format 12.0.1 检查，Web 源码和仅限 Native 的配置差异由核验器分别比对。

公开普通 Pool 仍是带原有 VM 字段/存储的对象，本轮接管构造和运行算法，不能据此宣称该工具类已具有完整 C++ 存储与对象模型。其余 Root 服务、混合创建与 VM 销毁、DEBUG/其他 SDK、当前源码全部 Windows 配置、新 SDK 打包及发布切换和内部导出隐藏仍保留门禁。[核验记录](acceptance/native-2d-20261129/native-pool-constructor-checkpoint.json)

```powershell
node native/tests/2d-poc/verify-pool-constructor-checkpoint.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261129/native-pool-constructor-checkpoint.json
```

### 当前源码与新 SDK 的 Windows 回归检查点

以 `75c5572e21` 的 Native 源码和 Pool 薄壳生成的同一份新 SDK，重新构建并核对五种 Windows MSVC x64/V8 Release 播放器：观测 ON、OFF、仅组件开启，以及不带观测代码的普通 Release ON/OFF。六种 Root 所有权配置、六种 Director 加载状态配置及原有 165 种配置均通过，共 177 种；普通 Release ON → OFF → ON 的行为、像素和同包回退通过。保留原始报告和播放器，新结果写入独立目录，不覆盖第八十六批证据。该结果只签收当前 Windows Release 检查点，不签收第八十七批或整帧目标。

首次整组执行在历史播放器对照处失败：旧播放器与新 SDK 搭配时，精确 SDK 守卫正确保留旧路径，无法满足该历史配置要求的原生 helper 选择。失败日志保留。验收脚本为历史播放器单独指定原 SDK/资源包，当前五种播放器继续使用新 SDK；修正配套关系后从头串行重跑，完整通过。资源树逐文件核对表明三个当前资源包仅替换 SDK，旧 SDK 校准包及历史资源保持原样；发布回退的资源树指纹与当前测试包一致。

逐项对照第八十六批行为、像素、操作顺序和执行记录。正常 Native 零引擎脚本要求不变；关闭、未知 SDK/模块绘制校准中的同一缓存函数允许既有的首次初始化 0/6 次差异，逐项保留原值并校验函数源码 SHA256，新增涉及 point-restored 和未知模块配置的记录单列保存。维护与相机覆盖率的 SDK 位置随薄壳更新而偏移时，按真实测试包重建注入代码，核对每个函数/区间的源码指纹、相对范围和次数，不直接忽略脚本记录。帧号只按既有同步区间与相对交付顺序归一化。

维护登记表比第八十六批多一个 Native Root 池的私有 Object 视图，与 Pool 构造入口检查点的完整样本一致；其余样本字段及原五项登记顺序一致，不新增公开类型。无 VM 的池、Root 所有权、Director 状态和事件核心检查通过。全部十个本阶段改动的 C++/头文件按 `native/.clang-format` 和 clang-format 12.0.1 严格检查，并保存各文件指纹；Web 源码、仅限 Native 的配置差异、未新增智能指针和 Native 序列化分别由核验器检查。

Root 其他服务与管线状态、混合创建及完整 VM 销毁重入、非法工厂返回值、当前源码的完整池 API 多配置矩阵、DEBUG/其他 SDK 与其他平台、内部导出隐藏及整帧默认推广仍保留门禁。[核验记录](acceptance/native-2d-20261129/native-root-runtime-cohort-checkpoint.json)

```powershell
node native/tests/2d-poc/run-root-runtime-regressions.cjs native/tests/2d-poc/build/native-director-stage3/pool-runtime-cohort
node native/tests/2d-poc/verify-root-runtime-cohort.cjs native/tests/2d-poc/build/native-director-stage3/pool-runtime-cohort docs/acceptance/native-2d-20261129/native-root-runtime-cohort-checkpoint.json
```

### 当前源码的 Pool/Root API 五配置矩阵

在上述五种当前源码播放器和同一新 SDK 上，逐项重跑 Pool 构造、分配/归还、公开缩容/析构、Root 缺池与状态、默认工厂、用户工厂、混合缩容、普通池生命周期、构造器缓存/别名变更及场景移除，共十个专项、50 种配置。Native ON 两个 VM 的 408 个 API 区间及四个真实维护区间无引擎 TS；OFF 与仅组件开启各有 202 个区间执行实际 TS 回退。构造器不带 new 的调用在 VM 进入函数体前抛错，单列校准，其余回退区间均检出引擎脚本。普通 Release ON/OFF 只签收行为及回收结果，不使用它们宣称脚本计数或性能。

关闭配置没有原生安装/诊断钩子。新增的测试资源准备器只在复制的 SDK 中暴露原 ScalableContainerManager、Pool 构造元数据和 diagnosticState；不伪造 Native 钩子、不替换算法、不修改正式 SDK、JSB 或 Web 实现。公开缩容专项在 OFF 调用真实 manager.update；两个覆盖 Native FFI getter/调用/异常的操作没有 OFF 对应项，仍在 Native 配置完整执行。两条路径的其余 23 项操作及结果逐项对照，Native 的完整 25 项样本同时与原构造检查点对照，未删除 Native 门禁。

构造器/工厂身份、部分初始化、原始异常、告警格式与后端、析构顺序、Getter/Proxy、别名池、归还后重用、维护重试及实例回收均保持原专项结果。用户工厂与 Root 的循环在 Native 配置回收；关闭路径保留原 TS 基线中的未回收校准结果。新增的 CJS 和夹具通过语法及差异检查，本轮没有 C++ 改动，格式证据沿用当前源码十文件检查点。

此项补齐当前源码与新 SDK 的池 API 多配置矩阵，不签收通用 Pool 的 C++ 存储、Root 其他服务、完整混合创建/VM 销毁重入、非法工厂返回值、DEBUG/其他 SDK/平台、内部隐藏或整帧目标。Button、Layout、ProgressBar、Slider、Toggle/ToggleContainer、ScrollView 及 EditBox 的组件实现仍需按整帧计划逐项迁移，不能以当前仅含已迁移组件的回归代替全部 UI 控件验收。[核验记录](acceptance/native-2d-20261129/native-pool-runtime-matrix-checkpoint.json)

```powershell
node native/tests/2d-poc/run-pool-runtime-matrix.cjs native/tests/2d-poc/build/native-director-stage3/pool-runtime-cohort
node native/tests/2d-poc/verify-pool-runtime-matrix.cjs native/tests/2d-poc/build/native-director-stage3/pool-runtime-cohort docs/acceptance/native-2d-20261129/native-pool-runtime-matrix-checkpoint.json
```

## 第八十八批：Native Button 对象、状态与节点事件核心（实施中）

重新核对 UI 组件后，Button、Layout 等仍是 TS 组件，不能用当前仅包含已迁移组件的帧样本代表完整 UI 构建。本批转向阶段 2/4/5 中这一实际缺口。首个检查点增加 `cc::Button : Component`，复用 Node 的组件数组、Native 激活和 update 调度；没有接入公开 JSB 构造器或改变正式脚本导出，Web 仍使用原 Button。C++ Button 保留 Native 派生能力供 Toggle 使用；脚本层不能继承 Native 组件的约束仍由后续直接绑定执行。

状态、可交互开关、四种过渡、目标变换监听、节点触摸/鼠标响应和点击顺序进入 C++。SpriteFrame 使用裸指针及配对引用计数，目标节点复用现有弱关联辅助组件，销毁时清理监听和资源。颜色插值按 Uint8ClampedArray 的夹取及 ties-to-even 规则计算；UIRenderer 的颜色入口改为虚函数，使 Sprite、Label、Graphics 各自更新其实际渲染数据。点击先调用 Native 处理器登记表，再派发 Node 的 click，原始事件只在同步调用期间借用。

RuntimeEventTarget 增加原始 NodeEvent 参数类型；绑定只有选中实际脚本监听器后才创建/复用事件视图，并回写传播状态。此参数适配已编译，VM 内的身份、异常、参数及销毁重入尚未签收。新增核心异常测试同时检查监听器最终全部释放，修复了 RuntimeEventTarget 中 C++ 监听器抛异常时漏释放当前引用、未恢复派发深度的问题，保持 bool 失败和正常调用顺序。

Windows Release 无 VM 核心测试通过：Native preload/启停/update、Sprite 颜色与精灵状态、缩放及 Z 保留、点击处理器先于 Node 点击、禁用/取消、目标销毁、资源引用、回调抛异常和回调中销毁组件。测试前后都断言 ScriptEngine 未初始化。现有事件、Root 池和 Widget 核心回归通过，Widget 的 1,152 项数值样本继续通过；十一个 C++/头文件按仓库 clang-format 12.0.1 检查。既有 177/50 配置绑定其原 Native 源码，不能继承为本次改动后的完整 Windows 或像素证明。

本检查点直接派发 Node 事件，**不签收平台输入登记**。下一步需要复用唯一节点指针处理器，并验证纯 Native 先创建、随后脚本订阅时不会重复派发，取消/触摸声明和移除语义保持一致。随后实现 Button 的公开直接绑定与薄壳、序列化 clickEvents 到实际 ScriptComponent 回调、完整 TS/Native 行为和像素对照。目标类型查询、变换精度及事件边界、XR 和各平台仍保留门禁。[核心核验记录](acceptance/native-2d-20261129/native-button-core-checkpoint.json)

下表是当前 UI 组件迁移依赖，不替代其他模块与平台清单。仅淘汰旧接口不意味着整个现行组件废弃；继续排除整类已废弃/兼容/实验组件及用户明确排除的 SpriteRenderer、ModelRenderer。

| 组件 | 主要前置依赖 | 当前 Native 迁移状态 |
| --- | --- | --- |
| Button | UITransform、Sprite/UIRenderer、Node 输入与事件 | C++ 核心、绑定、实际 JSB 路由交接与启停检查点已完成；OFF 销毁异常、OS、像素和完整配置待验收 |
| BlockInputEvents | Node 捕获/冒泡、输入传播标志 | TS；接入共享原生输入后迁移 |
| SafeArea | Widget、窗口安全区与分辨率通知 | TS；需各平台安全区事件门禁 |
| Layout | UITransform、子节点顺序、尺寸与激活通知 | TS；先完成布局算法与变更登记 |
| ProgressBar | Sprite、UITransform、填充/尺寸修改 | TS；可与布局迁移并行 |
| Slider | Button、UITransform、节点输入与用户事件 | TS；复用手柄和共享指针登记 |
| Toggle / ToggleContainer | Native Button、子节点组件查询与激活 | C++、绑定及混合子节点顺序检查点已完成；Toggle 继承 C++ Button，薄壳只适配元数据；完整销毁/重入与配置验收待完成 |
| ScrollBar | Sprite、UIOpacity、UITransform、ScrollView 通知 | TS；与 ScrollView 按数据契约一起接入 |
| ScrollView | 布局、节点输入、滚动边界、惯性/弹性及用户事件 | TS；C++ 管理状态、update 与触摸声明 |
| PageView | Native ScrollView、页面布局 | TS；在 C++ 继承 ScrollView |
| PageViewIndicator | Layout、Sprite、PageView | TS；Native 创建和维护指示节点 |
| EditBox | Label/Sprite、平台文本输入、焦点和键盘通知 | TS 组件，已有 Native 平台文本后端；需组件与平台入口直连 |

```powershell
node native/tests/2d-poc/verify-button-core-checkpoint.cjs native/tests/2d-poc/build/native-director-stage3/button-core docs/acceptance/native-2d-20261129/native-button-core-checkpoint.json
```

### Native Button 共享指针登记检查点

Button 的 Native enable/disable/detach 现在直接登记和释放所属 Node 的原生输入需求。PointerEventDispatcher 为同一 Node 合并原生控件登记，并以现有 NodePointerProcessor 提供默认路由；适配处理器接入时只保留它作为节点路由，移除后恢复默认路由，触摸声明和悬停状态继续由 Node 持有。独立的 C++ 输入处理器保留其原有登记，不会错误替代节点事件路由。登记、派发中的排队增删、整节点移除及服务清理均由 C++ 管理，不新增脚本接口或 JSB 算法。

组件复用 Node 已有的输入服务；释放时读取当前弱关联，不保留可能已析构的服务指针。默认处理器使用裸指针与配对引用计数，即使暂时由适配处理器接管，也保留恢复路由所需的原生对象。ScriptProcessor 的接受判断包含 Native 控件的事件需求，避免只有脚本鼠标订阅时丢失 Native 触摸响应；该改动已编译，真实 VM 中的交接仍设独立门禁。

Windows Release 无 VM 测试使用真实 Camera 和现有 GLES 设备进行命中测试。验证自动登记、先 Native 后适配、先适配后 Native、手势中途及派发中交接、排队添加后立即移除、多原生使用者、暂停恢复、鼠标悬停、越界与显式取消、重置后重新启用、节点销毁和已有输入服务清理。Cpp PointerInput 的鼠标模拟触摸和触摸包队列共同完成九次点击；最终 Node、Touch 和自定义服务引用计数恢复到唯一测试持有者。适配处理器是 C++ 测试替身，不据此签收实际 JSB 处理器。

Button 核心、通用指针派发、节点指针和原生事件四项既有核心回归继续通过；五个 C++/头文件通过仓库 clang-format 12.0.1 检查。PointerEventDispatcher 文件中的既有紧凑排版随本次改动统一到仓库格式。公开 Native Button/薄壳、VM 原始事件身份及异常、序列化用户回调、实际 OS 前端、GPU 像素和当前源码完整 Windows 配置仍未签收。[输入核验记录](acceptance/native-2d-20261129/native-button-input-checkpoint.json)

后续直接绑定复用现有 `registerNativeDeclaration` 的元数据适配入口，与 Widget 一样在 Native Node 初始化时登记；不修改 Web Button 声明。需要同时加入 C++ 工厂/类型识别和绑定配置，确保其 Native 选择依赖已启用的原生输入服务；关闭配置沿用原路径。薄壳不再单独建立继承 Component 的实现类，C++ 完成生命周期与运行算法，JSB 只补公开属性、类型、序列化与脚本身份。

```powershell
node native/tests/2d-poc/verify-button-input-checkpoint.cjs native/tests/2d-poc/build/native-director-stage3/button-input docs/acceptance/native-2d-20261129/native-button-input-checkpoint.json
```

### Native Toggle 依赖与 Button 颜色存储检查点

Button 的公开 Native 选择必须同时处理其现行子类 Toggle，避免 TS Toggle 继承 Native Button 与“脚本不能继承 Native 组件”的对象模型冲突。本检查点先完成 C++ Toggle 和 ToggleContainer；Toggle 继承 C++ Button，ToggleContainer 直接继承 Component。三个类型最终都复用 Native Node 唯一组件数组、激活器和调度器，不增加 NativeComponent 或脚本继承例外。

Toggle 在 C++ 完成选中状态、所属父节点容器查询、标记 Sprite 节点激活和原生点击处理。容器只查询直接子节点上本地 enabled 的 Toggle，保留对未激活子节点的现有查询行为；互斥切换期间每轮重新查询，查询快照和回调接收者使用裸指针配对引用计数。静默切换抑制 Toggle 通知，仍保留原 TS 的容器 checkEvents 通知；不能取消最后一个选项时仍按原顺序触发事件。子节点变化目前通过 Native 类型事件处理，无 VM 测试已覆盖添加、移除、启停及重新规范多选状态；与脚本 child-added/removed 监听器的相对顺序仍须在直接绑定时验证。

Button 四个颜色迁入独立引用计数存储，为后续公开 Color 视图提供组件销毁后的存储寿命；没有新增智能指针。颜色过渡每帧读取其目标颜色，保留 TS `_toColor` 引用指向可变 Color 对象的语义。核心测试验证过渡中修改颜色会影响最终结果，并验证组件销毁后外部持有的颜色存储仍有效。本批尚未导出颜色存储类或公开视图，实际 ArrayBuffer/GC 路径仍待 JSB 接入。

Windows MSVC x64 Release 串行运行 `cc2d_toggle_core`、`cc2d_button_core`、`cc2d_button_input`，均通过；输入回归仍完成九次原生点击。独立比较器转译并执行仓库实际 TS Toggle/ToggleContainer 算法，五组初始、切换、必选、静默及允许全关样本的选中状态、标记状态与事件顺序完全一致；宿主 Component、Button、Node 和 EventHandler 使用测试替身，该对照不等同于真实 VM 验收。全部九个本批 C++/头文件通过 `native/.clang-format` 的 clang-format 12.0.1 检查。正式 Web、JSB 与脚本导出未修改。[本批核验记录](acceptance/native-2d-20261129/native-toggle-core-checkpoint.json)

下一步通过现有声明适配入口同时接入 Button、Toggle 和 ToggleContainer 的直接绑定及序列化薄壳；选择条件与 Native Director/输入服务一致，关闭配置沿用原路径。生命周期、输入、状态和序列化事件的运行派发由 C++ 实现，薄壳只登记公开类型、原型与序列化元数据。随后验证真实用户回调、原始事件身份、异常/销毁重入、脚本子节点监听器顺序、JSB 路由交接和各开关配置。当前检查点未签收公开 Native 选择、OS 输入、像素、完整 Windows 配置、第八十八批或整帧目标。

```powershell
node native/tests/2d-poc/compare-toggle-core.cjs native/tests/2d-poc/build/native-director-stage3/toggle-core/cc2d_toggle_core.log native/tests/2d-poc/build/native-director-stage3/toggle-core/parity.json
node native/tests/2d-poc/verify-toggle-core-checkpoint.cjs native/tests/2d-poc/build/native-director-stage3/toggle-core native/tests/2d-poc/build/component-enable-release docs/acceptance/native-2d-20261129/native-toggle-core-checkpoint.json
```

### Native Button/Toggle 直接绑定检查点

Button、Toggle 和 ToggleContainer 同时接入生成绑定、Native 组件工厂、接收者识别和现有声明适配入口。Native Director/输入配置开启且播放器包含三个类型时，公开 `cc` 类型直接对应 C++ 对象；OFF 和仅组件开启的配置保留原 TS 声明。C++ Toggle 继承 C++ Button，C++ ToggleContainer 继承 Component，三者都复用 Native Node 的唯一组件数组及生命周期。脚本 `extends` 在既有 V8 Native 构造边界拒绝，普通访问和组件查询保持身份。本轮最初发现构造白名单漏掉新类型，已纳入统一检查；没有保留单独的生成构造器绕行检查。

三个 `XXX.jsb.ts` 文件只交接声明、原型、公开字段和序列化元数据，不声明另一套继承 Component 的实现类。公共薄壳注册器保存原生成描述符，供 Native 派生类型使用；新增可关闭门面的选项，三个控件实例不再添加 `_native`。颜色存储、状态枚举、回调登记、内部生命周期等类型/方法不生成脚本导出；原始 Color 指针访问器也不导出。C++ 负责安装稳定的四个 Color 视图、执行属性写入后的过渡、转发公开 Node 事件 API、处理实际序列化用户回调；JSB 不加入可在 Native 实现的运行算法。C++ 不实现 serialize/deserialize。

用户配置的 clickEvents/checkEvents 数组留在所属包装对象上；Native 回调只借用所属组件指针，不新增逐组件的全局脚本强根。派发保留正常解析路径、事件处理器筛选、用户 emit 覆写、共用参数数组、自定义数据、用户组件接收者和节点事件的顺序。原始 NodeEvent 视图复用现有派发身份，并同步用户修改后的传播字段；原始 Symbol 异常经过 Native 事件错误通道保留身份，后续输入可恢复。颜色视图通过 external ArrayBuffer 持有独立颜色存储，GC 测试确认保留 Color 不会反向保活组件，组件回收后 Color 仍可读写。

Windows MSVC x64 instrumented Release 的 Native ON、OFF、仅组件开启分别完成 40、20、20 个实际 API 观测区间。ON 的两个 VM 各 20 项，公开类型、构造、颜色、点击、单选、静默/必选/允许全关、异常和 GC 行为一致；三配置结果完全一致，Prefab 反序列化、克隆及 target/checkMark 引用重映射通过。ON 的 38 个区间没有引擎脚本；另两个明确包含实际 `new Color` 的 ValueType/Color 构造，保留精确源码范围和 SDK 指纹作为正校准，不算作零脚本。新的 SDK 只增加完整字节指纹，旧 SDK 门禁继续保留，未知版本不获豁免。

共享薄壳注册器改动后重新运行 Widget 两个 VM 的 1152 项数值/生命周期/序列化/GC 回归，以及 Camera/Canvas 与其 UI/渲染器/复合组件回归。三个无 VM 核心继续通过；TypeScript 检查、Button 与 UI 注册两个 Jest 套件的七项测试、五个 C++/头文件的仓库 clang-format 12.0.1 检查通过。Web 实现不改，没有新增智能指针。[本批核验记录](acceptance/native-2d-20261129/native-button-bindings-checkpoint.json)

本检查点不签收整个第八十八批。下一步先统一 ToggleContainer 的 Native 子节点事件与脚本监听器登记顺序，连同 targetOff 语义验证；再用公开控件验证真实 JSB 指针处理器接管、频繁启停/销毁重入与平台输入。序列化 EventHandler 的全部解析器/getter/原型覆写、RichText 作为 Button target 的类型查询、Color 构造依赖、控件 GPU 像素、普通 Release 回退、当前源码完整 Windows 队列以及其余 UI/整帧/平台门禁继续开放。当前窄夹具通过 Node.dispatchEvent 触发输入，不代表共享指针路由或实际 OS 前端已经验收。

```powershell
node native/tests/2d-poc/run-button-bindings.cjs <player.exe> <data目录> <新SDK目录> <输出.json> ON
node native/tests/2d-poc/run-button-bindings.cjs <player.exe> <data目录> <新SDK目录> <输出.json> OFF
node native/tests/2d-poc/verify-button-bindings-checkpoint.cjs native/tests/2d-poc/build/native-director-stage3/button-bindings docs/acceptance/native-2d-20261129/native-button-bindings-checkpoint.json
```

### 原生子节点顺序与实际 JSB 指针交接检查点

实际 ON/OFF 对照发现，ToggleContainer 原来订阅 C++ 类型事件，脚本订阅原生运行时列表，两者无法按登记顺序交错，targetOff(group) 也未移除容器监听。现在 Node 在 C++ 子节点变更后先完成已有脚本视图投影，再向同一 RuntimeEventTarget 列表发布 child-added/removed；容器与脚本共享该列表。投影观察者只交接已有视图，在 VM 清理时注销，不导出脚本接口。纯 Native 节点无需脚本包装对象。默认 Native Node 构造入口和容器均启用这一路径，避免仅有控件测试监听器时才生效；自定义 MaskGraphics 子节点挂载已通过既有复合组件回归。

层级 API 使用原生事件错误作用域，保留原始 Symbol 异常，监听失败后停止当前子节点派发。parent 属性与 addChild 的原有简单转发也由 C++ 接管。对照进一步发现 TS CallbacksInvoker 抛错后保留 isInvoking，因此后续 off 留下取消占位；Node 事件表显式采用这种顺序策略，实际派发深度与引用计数仍正常归还，完整 clear 会复位。普通 C++ 事件表保留原策略。添加、移除、targetOff、重新启用、失败及恢复轨迹，在 ON/OFF/仅组件开启三个配置逐项一致。

真实 JSB 输入测试还发现：Native Button 已提供触摸/鼠标监听时，脚本端“已有监听器”的判断会跳过适配处理器登记；Button 禁用后默认 Native 路由移除，用户脚本触摸事件随之丢失。现在 C++ 根据实际已登记、排队添加和排队移除的 ScriptProcessor 状态决定是否交接。测试用真实 Camera 命中和 C++ 指针派发，覆盖纯 Native、仅脚本鼠标订阅、混合触摸订阅、禁用后保留脚本路由、重新启用后的回调顺序、移除脚本订阅后恢复默认路由、越界和取消。空 clickEvents/checkEvents 数组不再创建事件与参数视图；公开静态 emitEvents 被用户覆写时仍实际调用用户方法，即使数组为空。

Native 双 VM 共 14 个子节点事件区间和 38 个指针区间，无引擎脚本执行；无用户回调的指针操作 BeforeCall API 计数也为零。既有公开绑定专项三配置共 80 个区间继续通过，Native 仍保留两个实际 ValueType/Color 构造区间，不予豁免。旧 Node 回退视图增加 Native 渲染器引用映射，完全关闭组件 API 时 Sprite 薄壳补充、清除其兼容对象引用，颜色状态在三个配置一致；这些是 Native 专用回退文件，Web 不改，HTML5 实际重建前后 SHA-256 相同。三个 UI/Node 构造 Jest 套件十项、TypeScript、六个无 VM 核心、Widget 1152 项、Camera/Canvas/复合渲染器，以及十五个 C++/头文件的仓库 clang-format 12.0.1 检查通过。既有紧凑排版随改动按仓库格式展开。

本检查点仍未签收整个第八十八批。OFF 测试已记录：同节点 Sprite 先于 Button 销毁时，Button 重置颜色会访问已销毁的渲染器并抛出 TypeError；报告显式标记此项失败，没有把输入颜色一致当作完整销毁通过。Native ON 与仅组件开启的相同顺序未出现该异常，下一步先修复 OFF 的销毁路径并补充回调重入。序列化解析器/getter 的完整覆写语义、Color 构造、真实 OS 输入、控件像素、普通 Release 发布回退、当前源码完整 Windows 队列、其余 UI 与整帧平台门禁继续开放。[本批核验](acceptance/native-2d-20261129/native-toggle-child-pointer-checkpoint.json)

```powershell
node native/tests/2d-poc/run-toggle-child-events.cjs <player.exe> <data目录> <输出.json> ON
node native/tests/2d-poc/run-button-pointer.cjs <player.exe> <data目录> <输出.json> ON
node native/tests/2d-poc/verify-toggle-child-pointer.cjs native/tests/2d-poc/build/native-director-stage3/toggle-child-events docs/acceptance/native-2d-20261129/native-toggle-child-pointer-checkpoint.json
```

### Native 回退组件查询与销毁检查点

前一检查点的 OFF 销毁失败已定位：Node 在销毁期间保留 TS 组件数组，Sprite 先完成销毁并清空字段，随后 Button.onDisable 重置颜色仍从该数组查询到已销毁的 Sprite。Native-only 回退的 first/all 组件查询现由 C++ 内核执行，在构造器匹配后跳过 DESTROYED 项；其余匹配顺序、sealed 的精确构造器语义、输出 push 调用和原始异常保持。没有先批量禁用组件，也不延长已销毁渲染器字段的寿命来规避问题。

新内核仅在未启用 Native Director 的 V8 配置注册，复用原有私有 shell 元数据入口，入口的 length 为 0，不能误选完整 Node 事件或 children-view 路径。Node JSB 交接原声明描述符、配置及类型，并按实际 children-view 能力选择既有投影分支，不增加查询循环、公开类或用户接口。Native Director 配置沿用原有 C++ Node 唯一组件数组与查询，不经过此回退内核。C++ 不增加智能指针或序列化实现，Web 源码不改。

Windows MSVC x64 instrumented Release ON、OFF、仅组件开启三配置均通过 Sprite/Button 两种挂载顺序，用户 onDisable → onDestroy 次序保持，onDestroy 内 first/all 查询不返回已销毁的 Sprite。回退专项验证首项和全部项结果、继承匹配、sealed 精确匹配，以及输出 push 和 flags getter 抛出的原始 Symbol。旧 OFF 可执行文件使用同一新 SDK 和最终夹具仍在 Sprite-first 销毁断言失败；保留该校准日志，避免仅把不再执行场景误判为修复。

原有三配置子节点事件、19 项指针操作和公开绑定全部复测。ON 两个 VM 的 14 个子节点及 38 个指针区间无引擎脚本，无用户回调的指针操作 VM API 进入仍为零；两个 Color 构造区间仍执行 TS，不豁免。Widget 两 VM/1152 数值用例、Camera/Canvas、UI、复合渲染、GC/VM 重启回归通过。TypeScript、3 套/10 项 Jest、4 个 C++/头文件 clang-format 12.0.1 通过；HTML5 重建 SHA-256 仍为 `44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db`。

该检查点关闭具体的 OFF Sprite-first 销毁失败。销毁专项目前是行为及用户重入验证，不声称整个销毁过程零引擎执行。完整公开解析器/getter 覆写、Native Color 构造、真实 OS 输入、控件像素、普通 Release ON/OFF 回退、当前源码完整 Windows 队列、其余 UI、Root 服务、内部隐藏和最终平台门禁继续开放。[核验记录](acceptance/native-2d-20261129/native-legacy-component-query-checkpoint.json)

```powershell
node native/tests/2d-poc/run-button-pointer.cjs <player.exe> <data目录> <输出.json> ON
# OFF 与仅组件开启使用 OFF 参数，均执行销毁和查询断言。
node native/tests/2d-poc/verify-legacy-component-queries.cjs native/tests/2d-poc/build/native-director-stage3/legacy-component-queries docs/acceptance/native-2d-20261129/native-legacy-component-query-checkpoint.json
```

### 公开 Native Color 构造检查点

控件公开 API 上原先两个 `color-write` 残留来自用户回调内的 `new cc.Color(...)`，实际执行了 ValueType 与 Color 构造函数。只更换组件颜色视图或 set 方法不能消除此调用。本轮增加 Native 专用数学出口，选择 C++ 安装的 Color 构造代理与 color 工厂；共享 `color.ts`、`index.ts` 和 `value-type.ts` 不改。OFF、仅组件开启和旧播放器保留原构造声明，Native 选择仍由已有完整运行时能力决定，不新增独立脚本接口。

两份薄壳只声明同等数学公开出口，并交接 Color、ValueType、原型/静态描述符、类注册表及既有 legacy 命名空间。原生构造代理复用原共享类的原型、静态属性和声明元数据，更新原型 constructor 和原有 cc.Color 注册身份；不导出构造处理器或颜色存储实现类型。C++ 完成分配、可变 super/newTarget、四通道缓冲区初始化、重载分支与工厂构造，拒绝无 new 的类调用，保留原 color 函数可被 new 调用的行为。用户改变父构造器、覆写 set/fromHEX 或返回冻结对象时，按原顺序调用并保留原始异常。

HEX 默认方法迁入 C++，保留短字符串展开、Number 与 substring 的动态覆写、数值对象的重复转换和通道写入次序。专项还发现既有 Native Color.set 对 `_data` 只读取一次，而原 TS 的条件测试和复制调用各读一次；已恢复两次读取，验证 getter 每次返回不同缓冲区时采用第二个结果。C++ 没有新增智能指针、序列化实现或脚本公开实现类。

Windows MSVC x64 instrumented Release ON、OFF、仅组件开启的 61 项操作结果逐项相同。覆盖缺省/通道/对象/缓冲区/字符串重载、截断钳位、无效输入、HEX、派生类、额外实参、动态 super、冻结对象、方法覆写、原始 Symbol、getter 次数、Number/substring 覆写、类注册、GC 和 VM 重启。Native 两个 VM 的 122 个 Color 区间无引擎脚本；原有 40 个控件 API 和38 个指针区间也全部无引擎脚本。旧 ON 可执行文件使用同一新 SDK 仍有两个 ValueType/Color 构造区间，构成未关闭观察器的正校准。OFF 和仅组件开启的每次 61 个区间中各有60 个实际执行引擎脚本，保留真实回退证据。

Widget 双 VM/1152 数值用例、Camera/Canvas、UI/复合渲染、GC/VM 重启回归通过。原有五套 Color/UI/Node Jest 共36 项通过，新增数学公开出口对齐检查一项通过；TypeScript、仓库 clang-format 12.0.1 通过。Native 模块替换仅在 NATIVE 条件下生效，HTML5 实际重建 SHA-256 保持 `44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db`。

本检查点关闭已观测的公开构造残留，不代表整个数学模块已迁移：内部直接 import 共享 Color 的代码仍持有原 lexical 构造引用，其他 Color/数学方法也待迁移；已下沉的默认 Native 组件值创建继续使用 C++ 分配路径。完整事件解析器/getter 覆写、其他控件 API、普通 Release 回退、当前源码完整 Windows 队列、OS 输入与控件像素、其余 UI/Root、内部隐藏和最终平台门禁保持开放。[核验记录](acceptance/native-2d-20261129/native-color-constructor-checkpoint.json)

```powershell
node native/tests/2d-poc/run-color-constructor.cjs <player.exe> <data目录> <输出.json> ON
# OFF 和仅组件开启使用 OFF 参数，仍执行同一行为矩阵。
node native/tests/2d-poc/verify-color-constructor.cjs native/tests/2d-poc/build/native-director-stage3/color-constructor docs/acceptance/native-2d-20261129/native-color-constructor-checkpoint.json
```

### Native 控件事件动态解析检查点

原 C++ EventHandler.emit 直接从注册表求类 ID，并读取 target/组件的标记，绕过了 TS 实际调用的 `_genCompIdIfNeeded`、`_componentName` setter、`_compName2Id`、动态 legacyCC.isValid 和 legacyCC.js 方法。默认事件能调用用户脚本并不证明覆写语义正确。本轮在 C++ 接管这些现有辅助方法和属性，恢复同样的调用边界；薄壳只交接原函数身份、声明描述符、注册表及既有命名空间，不新增运行算法或公开实现类型。

默认生成器仍通过当前 `_componentName` setter 写入，再清空 component；名称转换分别重新读取当前 legacyCC.js 和方法。emit 先查目标有效性，再调用当前生成器，随后在读取 `_componentId` 之前求取 getClassById 方法，保留 getter 的求值顺序。组件查询、组件有效性、handler 属性、customEventData 的三次可观察读取、slice/push 和 handler.apply 均保留动态覆写及原始异常。默认注册表查询、类 ID/名称算法在 C++ 执行；对象名称的递归通过私有 V8 Native 回调保留 VM 栈检查，不执行原 getClassName 脚本。旧 SDK 缺少完整身份元数据时保留先前解析路径，其常规绑定基线单独验收，不据此声明新覆写语义已向旧 SDK 推广。

Windows MSVC x64 instrumented Release ON、OFF、仅组件开启，23 项操作的状态和访问轨迹完全相同。覆盖生成器、名称/ID 方法与 setter、isValid getter/短路、动态注册表/方法、方法查找与 ID getter 先后、参数 getter/复制/追加、handler.apply、原始 Symbol、失效目标、静态列表长度和回调修改列表、实例类名、构造器 getter 链、可调用 Proxy 的 prototype/ID 读取，以及实际 Button 点击。ON 两个 VM 的46 个解析区间中36 个无引擎脚本。旧 ON 可执行文件配合同一新 SDK 和夹具，在生成器覆写被绕过的断言失败，保留反例校准。

其余10 个区间属于五种操作在两个 VM 重复出现：用户覆写主动调用原 isValid、getClassByName/getClassId/getClassById/getClassName，以及静态列表回调中 new EventHandler。它们确实执行引擎脚本，报告把完整解析零脚本、公开工具 Native 化及 EventHandler 构造门禁保持为 false，不以“来自用户回调”豁免。这些原公开方法和构造器是紧随其后的迁移依赖。

既有 Color 122 个、控件 API 40 个、指针38 个区间继续全部无引擎脚本，合计200 个；加上本批解析36 个，共236 个通过区间，不能代替剩余10 个失败区间。旧 SDK 常规绑定40 个区间通过，Widget 双 VM/1152 数值用例、Camera/Canvas、UI/复合渲染、GC/VM 重启、六套/37 项 Jest、TypeScript 和仓库 clang-format 12.0.1 通过。HTML5 实际重建 SHA-256 仍为 `44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db`。C++ 不新增智能指针或序列化，Web 源码不改。[核验记录](acceptance/native-2d-20261129/native-control-event-resolver-checkpoint.json)

下一步按依赖迁移公开有效性与类查询工具，再接入 EventHandler 原生构造及匹配薄壳，继续用同一夹具复测五种残留操作。完整控件 API、其他数学/内部 lexical 构造、OS/控件像素、普通 Release 回退、当前源码完整 Windows 队列、其余 UI/Root、内部隐藏和最终平台门禁继续开放。

```powershell
node native/tests/2d-poc/run-control-event-resolver.cjs <player.exe> <data目录> <输出.json> ON
# OFF 与仅组件开启使用 OFF 参数，保留实际脚本回退轨迹。
node native/tests/2d-poc/verify-control-event-resolver.cjs native/tests/2d-poc/build/native-director-stage3/control-event-resolver docs/acceptance/native-2d-20261129/native-control-event-resolver-checkpoint.json
```

### Native 公开查询与有效性检查点

前一检查点的八个解析残留来自用户覆写主动调用公开 isValid、getClassById/getClassByName/getClassId/getClassName。这些调用仍属于引擎工作，不能因为处于用户回调内部而豁免。本轮沿用既有 Native utils 出口交接四个查询函数，并增加 Native 专用 internal-index 和有效性声明薄壳；原 object.ts、js.ts、js-typed.ts、internal-index.ts 和 Web 不改，现有公开导出集合通过测试对齐。

C++ 接管普通/严格有效性、类表查询、类 ID 与类名称、动态属性/方法和正则回退。默认严格模式同时检查 Destroyed 与 ToDestroy；函数、原始值、null/undefined 按原 typeof 分支处理。查询继续访问同一注册表对象，不建立另一份类索引。JSB 只交接表、声明函数、描述符和 DEV/EDITOR 策略，不加入查询算法或新公开类型。

最初直接创建 V8 Native 函数的方案在实际属性比较中暴露出额外的 caller/arguments 自有属性。最终以原声明函数为代理目标，由 C++ apply/construct 处理器接管执行，保留原 name、length、自有属性描述符、prototype 及构造返回对象/原始值的规则，并同步 prototype.constructor 和公开/legacy 身份。C++ 内部调用复用既有稳定方法缓存，避免默认解析再绕行代理回桥；缓存仅持有每 VM 的公开函数，沿现有清理流程释放，不增加逐组件根或智能指针。

Windows MSVC x64 instrumented Release ON、OFF、仅组件开启，40 项共同查询/有效性操作的结果、函数描述符和 getter 轨迹相同。覆盖所有原始值、对象标记、严格模式、原始 Symbol 异常、BigInt 标记失败、真实 Node 销毁请求/完成、注册与缺失查询、键转换、可调用 Proxy、构造器 getter 链、匿名类名/正则及 exec 覆写、函数签名/构造、公共身份。Native 另有每 VM 三项强制临时 ID 策略检查，验证过滤临时字符串、保留稳定 ID 和排除非字符串；该检查通过私有测试元数据启用，实际 DEBUG/Editor SDK 仍列为未验收。

Native 两个 VM 共86 个查询区间无引擎脚本；OFF 与仅组件开启各40 个区间均实际执行 TS，保留观察器校准。原解析夹具仍有23 项操作，三个配置状态/访问轨迹一致；Native 的46 个区间中44 个无引擎脚本，剩余两个均为 static-live-list 回调内 new EventHandler 及其初始化器。旧 ON 播放器配合同一新 SDK 仍记录先前10 个残留，证明已消除的八项没有被移出测量。

Color 122 个、控件 API 40 个和指针38 个既有区间继续全部通过；与本批查询/解析共330 个通过区间，仍不代替两个构造失败区间。旧 SDK 常规绑定40 个区间、Widget 双 VM/1152 数值用例、Camera/Canvas、UI/复合渲染、GC/VM 重启、六套/38 项 Jest、TypeScript 和仓库 clang-format 12.0.1 通过。HTML5 实际重建 SHA-256 保持 `44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db`。[核验记录](acceptance/native-2d-20261129/native-public-class-query-checkpoint.json)

下一步接管 EventHandler 公开构造并保持所有 Native 导入的类型身份与静态调用语义。注册表写入/兼容别名、共享模块内部 lexical 函数引用、其余数学/控件、实际 DEBUG、OS/控件像素、普通 Release 回退、当前源码完整 Windows 队列、其余 UI/Root、内部隐藏和最终平台门禁继续开放。该批只签收公开查询和有效性路径，不将整个注册表或整帧目标标为完成。

```powershell
node native/tests/2d-poc/run-public-class-queries.cjs <player.exe> <data目录> <输出.json> ON
# OFF 和仅组件开启使用 OFF 参数，执行同样的40 项共同操作。
node native/tests/2d-poc/verify-public-class-queries.cjs native/tests/2d-poc/build/native-director-stage3/public-class-queries docs/acceptance/native-2d-20261129/native-public-class-query-checkpoint.json
```

### Native EventHandler 构造检查点

上一检查点的两个 static-live-list 残留来自回调内 new EventHandler 和五个字段初始化器。只改 Component.EventHandler 的静态别名会使其他 UI 模块仍持有另一份导入，影响静态方法 this、instanceof 和类型注册。本轮使用 Native-only 模块映射，使所有 EventHandler 导入经过同一薄壳；原 Web 声明不改，Native 回退声明与原文件逐字节相同，并加入同步检查测试。回退声明同时提供原型、装饰器及序列化元数据，OFF、仅组件开启和旧播放器继续选择该声明。

C++ 构造代理沿用原类的函数属性与原型，按 target、component、_componentId、handler、customEventData 顺序严格写入默认值。保持 newTarget、派生类、继承 setter、Reflect.construct 的原型与回退、原始异常，以及只读字段失败前的部分状态。EventHandler 是没有 extends 的普通基类，因此改变构造函数的静态父对象也不调用 super；没有把它当作 Native Component，也没有新增脚本继承限制或智能指针。

类注册表和 prototype.constructor 同步到公开代理，schema 与序列化仍由 TS/JSB 负责。事件派发方法在 EventHandler 薄壳交接时安装，复用同一 C++ 解析器；Button 等后续登记同一类型时保留已经安装的函数，避免覆盖用户修改。静态方法、所有 Native 导入、Component.EventHandler、cc.EventHandler 和 cc.ClickEvent 的注册身份保持一致，不暴露构造实现类或另一个玩家 API。

Windows MSVC x64 instrumented Release ON、OFF、仅组件开启，十二项构造/相关操作的结果、字段描述符和访问轨迹相同。覆盖默认/多余参数、无 new 拒绝、派生类、继承 setter、无 super 语义、Reflect newTarget、非对象 prototype、原始 Symbol、只读部分写入、静态 instanceof，以及序列化/克隆类型身份；独立实例在 GC 后释放，Native 双 VM 重启通过。原解析夹具23 项操作在三配置一致，Native 两个 VM 的46 个区间全部无引擎脚本。旧 ON 配合同一新 SDK 仍在 static-live-list 的两个区间执行 EventHandler 及初始化器，保留正校准。

新增构造专项的24 个区间中22 个无引擎脚本；另两个是刻意新增测量的 cc.instantiate(EventHandler)，记录到通用 doInstantiate、enumerateCCClass、enumerateObject、分类和后处理 TS。这两个区间没有 EventHandler 构造函数执行，说明构造已下沉，但通用运行时对象图克隆尚未下沉。报告分别关闭构造/原解析门禁，保持通用克隆及全部观测零脚本门禁失败，不将新失败移出测量或增加 EventHandler 专用捷径。序列化互操作本身按职责在构造区间之外检查，C++ 不实现 serialize/deserialize。

其他公开查询86 个、Color 122 个、控件 API 40 个、指针38 个区间仍全部无引擎脚本；与本批构造/解析合计354 个通过区间，不能代替两个新克隆失败区间。旧 SDK 绑定40 个区间、Widget 双 VM/1152 数值用例、Camera/Canvas、UI/复合渲染、GC/VM 重启、七套/39 项 Jest、TypeScript、仓库 clang-format 12.0.1 通过。HTML5 实际重建 SHA-256 保持 `44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db`。[核验记录](acceptance/native-2d-20261129/native-event-handler-constructor-checkpoint.json)

下一步按通用 CCClass 对象图克隆处理引用共享/循环、属性读取、构造器、Native 对象引用和既有后处理，继续保持序列化职责在薄壳。注册表写入/别名、内部 lexical 引用、其他数学/控件与 UI、OS/像素、普通 Release 回退、当前源码完整 Windows 队列、Root 其他服务、内部隐藏和 DEBUG/其他平台最终门禁继续开放。

```powershell
node native/tests/2d-poc/run-event-handler-constructor.cjs <player.exe> <data目录> <输出.json> ON
# OFF 与仅组件开启使用 OFF 参数，仍执行十二项共同操作及 GC。
node native/tests/2d-poc/verify-event-handler-constructor.cjs native/tests/2d-poc/build/native-director-stage3/event-handler-constructor docs/acceptance/native-2d-20261129/native-event-handler-constructor-checkpoint.json
```

### Native 通用运行时对象图克隆检查点

上一检查点测量 cc.instantiate(EventHandler) 时发现通用 CCClass 克隆仍执行 TS。本轮迁移通用内核，不增加 EventHandler 专用捷径。Native 模块映射选择 instantiate.jsb.ts，薄壳只提供原函数、类型、属性表和构建策略；instantiate.legacy.ts 与未改动的共享 instantiate.ts 逐字节相同，关闭配置和旧播放器继续使用原声明。C++ 沿用原函数代理、函数描述符和公开/legacy 身份，不新增玩家类型或智能指针。

C++ 接管根对象校验、普通对象/CCClass 枚举、构造、ValueType 初始值复用、循环与共享引用、稀疏数组及类型化数组、Asset/未知类型保留、已销毁引用、外部 Node/Component 筛选和已有子节点投影。这是运行时对象图复制，不解析序列化数据，也不实现 serialize/deserialize；用户构造器、覆写和自定义根钩子仍按实际调用位置执行。

保持原实现的 `_iN$t` 标记、严格写入、共享清理表和 `_isCloning` 状态，包括异常后保留临时状态及嵌套克隆导致的非重入结果。成功后按原顺序清理，不增加 finally。普通对象与 Proxy 在 V8 for-in 中对枚举性动态变化的行为不同，使用专用 C++ 枚举路径逐项对照真实回退轨迹，不改变其他功能使用的枚举实现。递归经过私有 Native 回调保留 VM 栈检查，不进入引擎脚本。

Windows MSVC x64 instrumented Release ON、OFF、仅组件开启，24 项操作的结果和访问轨迹一致，覆盖动态 CCClass 属性表、引用共享/循环、ValueType、数组空洞、BigInt 类型化数组、调用方目标、构造器 getter、Proxy、枚举性变化、原始 Symbol、异常恢复、共享清理表重入、根 Asset 错误、自定义根钩子、子节点投影及外部节点筛选。Native 双 VM 共48 个区间，46 个无引擎脚本；另外两个真实 Node 克隆仍执行 readComponents、mountComponent、commitComponents 和相关默认桥接访问器，但不再执行 doInstantiate、enumerateCCClass 或 enumerateObject。Node 克隆零引擎脚本及完整克隆 API 门禁保持失败。

EventHandler 构造专项24 个区间现在全部无引擎脚本，其中包含上一批失败的两个通用克隆区间。旧播放器配合同一新 SDK 仍记录这两个通用克隆残留。解析46 个、查询86 个、Color 122 个、控件 API 40 个、指针38 个既有区间全部通过，与对象图/构造共402 个通过区间，不代替两个 Node 桥接失败区间。旧 SDK 绑定、双 VM/GC、Widget 1152 用例、Camera/Canvas 与复合渲染、八套/40 项 Jest、TypeScript 和仓库 clang-format 12.0.1 通过。实际 HTML5 重建 SHA-256 保持 `44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db`。[核验记录](acceptance/native-2d-20261129/native-object-graph-clone-checkpoint.json)

下一步接管 Node 组件恢复、挂载和提交桥接，保持 Native 对象所有权与用户脚本组件身份，再验证默认 Node/Prefab 钩子。实际 DEBUG/Editor、普通 Release 回退、完整 Windows 队列、其余 UI/Root、注册表和内部 lexical 引用、实现类隐藏及其他平台最终门禁继续开放，整帧目标未完成。

```powershell
node native/tests/2d-poc/run-object-graph-clone.cjs <player.exe> <data目录> <输出.json> ON
# OFF 与仅组件开启使用 OFF 参数，执行同样的24 项操作。
node native/tests/2d-poc/verify-object-graph-clone.cjs native/tests/2d-poc/build/native-director-stage3/object-graph-clone docs/acceptance/native-2d-20261129/native-object-graph-clone-checkpoint.json
```

### Native Node 组件恢复与挂载检查点

上一检查点实际 Node 克隆中的 readComponents、mountComponent、commitComponents 等残留，本轮由 C++ 接管。仍由 Node 的 C++ Component 数组持有组件，JS 可见数组是暂存或快照视图；不另建权威组件数组。快照版本、暂存读写、共同前缀、校验与重排、Native 属性恢复的调用位置、ScriptComponent 钩子位登记、Canvas 依赖补齐和失败回滚均保持既有顺序。回滚使用原捕获钩子重新挂载，不重复执行用户 getter；回滚自身异常仍替代原异常。

`_withComponentRestore` 只管理运行时挂载事务，不解析序列化数据。每次调用有独立恢复表，嵌套调用保留外层表；回调或提交失败时按原顺序撤销，finally 恢复外层上下文和 `_isCloning`。Set/Map、some/every、数组迭代器、条目解构和原始异常继续使用实际对象的行为，不把用户覆写替换为另一套逻辑。C++ 在 VM 清理时释放本批元数据和恢复状态；专项验证已销毁的临时节点可被 GC 收集。

JSB 仅登记原函数、类型/排除表和声明身份，选择 C++ 返回的方法。私有 `_installNativeShell` 同时登记壳层 getter 时也返回配置结果，使本地 read/mount/commit 引用同步切换；旧播放器忽略新元数据后继续原实现。Native 类型名称查询与禁止脚本继承的边界也由 C++ 执行，包含动态能力 getter、原始名称异常及15 个既有类型，不新增玩家类型或接口。没有新增 NativeComponent、智能指针或借用 Node 接口，也不修改 Web 源实现。

默认 Node._instantiate、Node `_layer`/`_active` 和 Vec3/Quat/Size.set 的剩余执行一并接入 C++。保持 ValueType 对象读取与写入顺序、标量默认值、返回身份及函数元数据，Size 对象重载先写 height 再写 width。首次完整控件回归在 Button/Toggle Prefab 克隆中出现 Windows `0xC00000FD`；将新增恢复/数值分派从原大型分派函数独立后，原夹具恢复通过。失败播放器及同一 SDK 的失败运行日志保留，正式二进制重新验收，临时诊断代码已移除，没有增加线程栈或改变克隆结果来绕过此问题。

Windows MSVC x64 instrumented Release 的共同34 项恢复操作，以及 Native 追加的4 项类型边界操作通过；Native 与上一播放器均重启 VM，结果/访问轨迹相同，关闭 Director 的组件配置执行原 TS 校准。覆盖快照/暂存身份、重排/移除、重复/外部所有者/非法条目、some 与 owner getter、脚本钩子扫描、挂载失败及回滚异常优先级、多节点和嵌套事务、条目迭代器关闭、可写 push/splice、函数描述符、原始异常、GC、实际 Node 和12 层 Node 克隆。

Native 恢复专项76 个区间中74 个无引擎脚本；新增 Camera/Canvas 克隆的两个区间仍执行 Camera 特殊访问器/属性恢复、Rect.set/equals 和 Color.toUint32，没有 readComponents/mountComponent/commitComponents 或通用克隆函数残留。原对象图48 个区间现在全部无引擎脚本，先前两个 Node 失败区间关闭。构造/解析/查询/Color/控件/指针既有356 个区间仍通过，合计478 个通过区间，不代替两个 Camera 失败区间。Button/Toggle 夹具的 Prefab 克隆在 API 测量区间之外，因此本轮只签收其行为与栈安全，不宣称该 Prefab 路径零脚本。[核验记录](acceptance/native-2d-20261129/native-node-component-restore-checkpoint.json)

ON、OFF、仅组件开启的对象图结果一致；旧 SDK 绑定40 个区间、Widget 数值夹具双 VM/1152 用例、Camera/Canvas 与复合渲染、八套/40 项 Jest、TypeScript 和两个 C++ 文件的 clang-format 12.0.1 通过。HTML5 实际重建 SHA-256 仍为 `44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db`。

额外旧壳层检查：`run-widget-native-operations.cjs` 与上述 `run-frame-baseline.cjs --widgets` 是不同夹具。前者冻结 Native 子节点视图后，addChild 抛出 `Native Node hierarchy view is not writable`，未满足其“仅报告错误”断言；当前播放器、新 SDK 配旧播放器、旧 SDK 配旧播放器均复现。记录三组二进制/SDK/日志身份，保留 `legacyShellFrozenView=false`；需确认公开调用与帧内维护的错误交付合同并修复实现或过时断言，不能据数值夹具通过签收完整壳层队列。

下一步按依赖迁移 Camera 特殊访问器与恢复方法、Rect/Color 运算，再覆盖其他默认渲染器恢复、Prefab 钩子与 ScriptComponent 构造。实际 DEBUG/Editor、普通 Release 回退、当前源码完整 Windows 队列、其余 UI/Root、注册表与内部引用、实现类隐藏及其他平台门禁继续开放，整帧目标仍未完成。

```powershell
node native/tests/2d-poc/run-node-component-restore.cjs <player.exe> <data目录> <输出.json> ON
# 仅组件开启使用 OFF 参数；关闭所有组件 API 的配置使用原对象图夹具验证回退。
node native/tests/2d-poc/verify-node-component-restore.cjs native/tests/2d-poc/build/native-director-stage3/node-component-restore docs/acceptance/native-2d-20261129/native-node-component-restore-checkpoint.json
```

### Native Camera 特殊视图与 Rect 构造检查点

上批 Camera/Canvas 克隆仍执行 Camera 薄壳访问器、恢复方法及 Rect/Color 运算。本轮由 C++ 接管 visibility/_visibility、camera/_camera、颜色/视口缓存和别名、目标纹理、postProcess/usePostProcess、创建/目标纹理事件/属性恢复/相机创建后的交接。JSB 只提供原声明、描述符和默认函数身份；不可重配置的属性在首次 Object.defineProperties 前直接选择 C++ 描述符，保留原 configurable/enumerable、getter/setter 名称与参数个数，以及两个 visibility 属性共享函数的身份。

visibility 保留用户写入值的正负表示，后端仍存储32 位掩码。比较、状态写入、mask.set.call 选择和无符号转换按原顺序进行；BigInt 转换失败后保留原部分状态。位运算使用既有 C++ 运算语义，保持 getter/valueOf 的顺序、混合 BigInt 的错误消息和原始异常。颜色与 Rect 视图延续缓存身份、原值比较、重复字段读取和动态 set/equals/fromUint32/toUint32；可选 `_native`、借用接收者、用户覆写和方法选择时机均与回退对照。

专项把调用者在测量区间内 new Rect 的行为也纳入后，接管公开 Rect 构造与 rect 工厂。Native math 出口选择 rect.jsb.ts 的声明薄壳，沿用共享 Rect 原型、静态字段、类注册及序列化 schema；C++ 代理保留构造器/工厂的属性形状、派生、Reflect newTarget、非对象 prototype、继承 setter、严格写入的部分状态和动态父构造器。Rect.clone 与公开构造保持一致的 newTarget；内部直接导入原类的其他引用仍列入后续迁移，不把公开出口完成扩展为所有 Rect 代码已下沉。

构造代理接入时暴露了运行时值构造及屏幕适配直接读取 V8 Proxy 原型的问题。两处改为通过保存的 Reflect.getPrototypeOf 获取代理的实际父构造器，普通构造器保持原路径；屏幕适配同时覆盖其 Size/Rect 分支，新增句柄沿现有 VM 清理流程释放。最终二进制重新验证启动、窗口/对齐数值、渲染和双 VM，临时诊断代码已移除。不新增智能指针、玩家类型或内部实现类导出，Web 及共享 Rect/Color/Camera 源实现不改。

Windows MSVC x64 instrumented Release 的 Native 与仅组件开启配置均执行55 项操作；Native 重启 VM 后共110 个区间全部无引擎脚本。覆盖位打包与数值转换、BigInt/原始异常、Rect 构造/工厂/派生/newTarget/动态父类、字段和函数元数据、短路比较/部分写入、Camera 描述符/缓存/别名、动态方法及 getter、可选接收者、真实 Camera 创建、创建后回调、postProcess 交接、实际 Camera/Canvas 克隆和 GC。只读取安装元数据的观察器包装在测量区间内没有执行。关闭全部组件 API 的配置没有直接 Camera 薄壳，执行20 项共同数学操作；三个配置的数学结果一致，Native 与仅组件开启的 Camera 结果/访问轨迹一致。旧播放器配同一新 SDK 的110 个区间仍有106 个引擎脚本残留，结果与当前一致，保留正校准。

原组件恢复76 个区间现在全部无引擎脚本，上一批 Camera/Canvas 克隆的两个残留关闭；原对象图48 个和构造/解析/查询/Color/控件/指针356 个区间继续通过，加上本批110 个，合计590 个通过区间。ON/OFF/仅组件配置的对象图结果相同；旧 SDK 绑定40 个区间、Widget 数值双 VM/1152 用例、Camera/Canvas 与复合渲染、八套/40 项 Jest、TypeScript、两个 C++ 文件的 clang-format 12.0.1 通过。实际 HTML5 重建 SHA-256 保持 `44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db`。[核验记录](acceptance/native-2d-20261129/native-camera-special-views-checkpoint.json)

反序列化与注册身份在 API 测量区间之外验证；C++ 不实现 serialize/deserialize。下一步迁移 Camera 坐标转换等其余入口，再覆盖其他默认渲染器恢复、Prefab 钩子、ScriptComponent 构造及其余数学/内部 lexical 引用。此前旧壳层冻结子节点视图检查尚未关闭，当前源码完整 Windows 队列、普通 Release 回退、OS/像素、其余 UI/Root/注册表、内部隐藏及 DEBUG/其他平台继续开放；本批 API 验收不代表整帧目标完成。

```powershell
node native/tests/2d-poc/run-camera-special-views.cjs <player.exe> <data目录> <输出.json> ON
# 仅组件与全部关闭配置使用 OFF 参数；全部关闭配置执行共同数学 API。
node native/tests/2d-poc/verify-camera-special-views.cjs native/tests/2d-poc/build/native-director-stage3/camera-special-views docs/acceptance/native-2d-20261129/native-camera-special-views-checkpoint.json
```

### PoC build 重复运行时清理

用户要求腾出构建空间后，检查发现旧临时运行目录的 DLL 副本约占 629 GiB。本次按保留快照逐文件核对名称、大小和 SHA-256，仅删除旧临时运行目录中的重复普通 DLL；跳过链接、活动播放器、当前控件测试目录、CMake 缓存及正式基线目录。共删除 47,776 个文件，释放 74.39 GiB，结束时可用 80.01 GiB。逐个删除路径复核不存在，41 个保留参照文件哈希不变，SDK、资源、可执行文件及日志均保留。

清理工具提供 DryRun 并保存逐文件日志。旧临时执行目录如需直接重启，须从对应保留快照恢复 DLL；正常测试命令仍从完整快照建立新运行目录，不受影响。不要清空整个 build，也不要删除基线、SDK 或验收日志。[核验记录](acceptance/native-2d-20261129/native-poc-build-cleanup.json)

用户再次提醒空间不足后，本轮以 object-graph-clone/signed-ON 为完整参照，额外删除7,667 个重复 DLL，释放12.22 GiB，结束时可用80.04 GiB。删除清单逐路径检查通过，41 个参照文件哈希未变；两轮累计释放86.61 GiB。[后续清理记录](acceptance/native-2d-20261129/native-poc-build-cleanup-followup.json) 后续再按要求清理16,031 个重复 DLL 和44,042 个历史对象，共71.56 GiB，结束时可用144.20 GiB；当前构建缓存、基线及资源保留。构建前空间检查规则更新为低于80 GiB 先清理，优先恢复至150 GiB，详见[下一轮清理记录](acceptance/native-2d-20261129/native-poc-build-cleanup-next-round.json)与[迁移计划](native-frame-runtime-plan.md)。

```powershell
& native/tests/2d-poc/cleanup-duplicate-runtime-dlls.ps1 -ReferenceDirectory native/tests/2d-poc/build/native-director-stage3/button-bindings/signed-ON -TargetFreeGiB 80 -DryRun
# 确认清单后，去掉 -DryRun 执行同样的重复文件清理。
```

### Native Camera 坐标转换检查点

本批继续第八十八批，接管 Camera 的 `screenPointToRay`、`screenToWorld`、`worldToScreen`、`convertToUINode`。C++ 保留源实现的默认输出选择和动态方法查找；例如 `screenToWorld` 无输出参数时先调用节点的 `getWorldPosition`，之后才读取相机，后端转换的返回值不替换输出对象。UI 转换仍按相机宽高、可见设计尺寸及缩放计算位置，所有实例共享一个临时向量，嵌套调用保持原有共享状态和顺序。

实际转换链的依赖一并下沉：Node 世界坐标读取、UITransform 的局部/世界空间转换、渲染相机的三个向量/射线入口及 `worldMatrixToScreen`、Ray 的默认工厂和 type getter、Vec3/Mat4 的静态 set。底层投影计算继续调用现有原生相机接口；C++ 完成共享缓冲区读写。默认 Ray 工厂方向为正 Z，保留原实现与公开 Ray 构造默认负 Z 的区别；公开 `new Ray` 本身不属于本批范围。Vec3/Mat4 静态 set 及实例输出 set 的动态覆写仍可观察，分别保留原调用点对返回值的处理。

真实 Camera → UI 测量发现 `View.getVisibleSize` 仍进入 TS，并构造 Size；本批将此入口接入现有 Native 屏幕适配服务，同时补齐 Size 对象重载，保持两次 `_visibleRect` 查找、字段写入及动态父构造顺序。JSB 只补充原声明、描述符、原始后端方法和共享缓冲区引用，不增加运行时计算或公开实现类型。未改共享 TS/Web 实现，不新增智能指针或 C++ 序列化职责；关闭功能或旧播放器继续使用原 fallback 正文。

Windows MSVC x64 instrumented Release 的 ON、OFF、仅组件开启配置各执行62 项操作，结果与上一版播放器运行同一新 SDK 完全一致。覆盖真实正交/透视相机、默认射线与世界坐标、真实 UITransform/Camera → UI、矩阵变换、函数元数据、动态 getter/方法/工厂/数学静态方法、部分写入、原始异常与 BigInt，以及共享向量重入。真实 UI 节点通过正常场景激活完成 onLoad，使三个配置均具有已初始化的 Native UI 后端；夹具还单独覆盖无后端的原有回退行为。

Native 重启 VM 后共124 个新区间无引擎脚本，旧播放器配同一 SDK 的124 个区间均观察到引擎脚本，保留正校准；关闭与仅组件开启配置各62 个区间保留原路径。原 Camera110、Node 恢复76、对象图48 及构造/解析/查询/Color/控件/指针356 个区间继续全部无引擎脚本，合计714 个。旧 SDK 另有40 个绑定区间通过。Widget 双 VM/1152 用例、Camera/Canvas 与复合渲染、八套/40 项 Jest、TypeScript、两个 C++ 文件的 clang-format 12.0.1 与 MSVC 分派器/独立转换处理函数栈检查通过。HTML5 实际重建 SHA-256 仍为 `44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db`。[核验记录](acceptance/native-2d-20261129/native-camera-coordinate-checkpoint.json)

本批验证限定为 API 区间和既有渲染夹具。剩余 Camera/数学 API、内部 lexical 构造、其他默认渲染器恢复、Prefab 钩子、ScriptComponent 构造、UI/Root/注册表、实现隐藏、旧壳层冻结子节点视图、当前源码完整 Windows 队列、普通 Release 回退、OS/像素及实际 DEBUG/Editor/其他平台继续开放；整帧目标未签收。

```powershell
node native/tests/2d-poc/run-camera-coordinate.cjs <player.exe> <data目录> <输出.json> ON
# 仅组件开启与全部关闭配置使用 OFF 参数，结果仍按同一62项清单比较。
node native/tests/2d-poc/run-native-dispatch-stack.cjs native/tests/2d-poc/build/native-director-stage3/camera-coordinate native/tests/2d-poc/build/component-lifecycle-player-release native/tests/2d-poc/build/native-director-stage3/camera-coordinate/stack.json
node native/tests/2d-poc/verify-camera-coordinate.cjs native/tests/2d-poc/build/native-director-stage3/camera-coordinate docs/acceptance/native-2d-20261129/native-camera-coordinate-checkpoint.json
```

### Native Node 壳层错误与冻结视图检查点

本批先重现旧 `run-widget-native-operations.cjs` 的冻结视图失败，再核对既有 NativeEventScope 与层级 API。同步的脚本层级调用在 C++ 建立错误作用域，失败应抛回调用者；无该调用作用域的原生操作才交给实际 `_throw` 报告器。旧夹具错误地要求 `root.addChild` 只报告错误，已改为检查同步 TypeError、没有重复报告，以及 Native 层已发生的变更与被冻结数组的部分状态。修正后的完整夹具在前一播放器和当前播放器均通过，保留原失败与两组结果，关闭旧冻结视图检查项。

产品实现还有两处真实问题：壳层错误经 `se::Value` 再进入 JSB 的 `failureCallback`，会改变 Symbol 与超过64位的 BigInt；数组 length 不可写时，V8 可能已经抛出异常，旧路径又报告一个合成错误，仍留下原异常。现在壳层直接构造内部错误信封交给现有 NativeEventScope，不再读取、保留或调用该 TS 回调。父引用和子数组发布操作用局部 TryCatch 取得实际 V8 错误，先清除异常状态，再按当前调用边界转交。没有 V8 异常而发布失败时仍生成原 TypeError；报告器自身抛出的原始值继续传播。JSB 的既有 fallback 声明未改，以便旧播放器继续工作；没有新增公开实现类型或 C++ 序列化。

新增29项操作在两个 VM 中共58 个区间无引擎脚本，覆盖冻结/不可扩展数组、只读 length、父引用失败、替换视图后恢复、同步抛回、原生宿主报告一次、报告器 getter/不可调用/重入/抛错、清理 getter 的七类原始值与异常后的正常操作。新旧播放器共同的15项操作另做对照：旧播放器30 个区间中22 个仍进入引擎脚本，Symbol 和超大 BigInt 身份明确失败；当前版本全部保持身份。只读 length 现在保留实际 V8 TypeError 文本，替代旧合成错误，属于有意修复。新增原生起源分支由诊断宿主直接调用 C++，绕开公开脚本层级作用域，验证该错误边界；它不是 OS 或自然帧事件验收。

最终二进制重跑既有714 个 API 区间，全部无引擎脚本；完整 Widget 夹具的26 个原生操作区间实际 coverage 为空，API 进入为0，其激活、输入、壳层 GC、清理与 sibling 结果和旧版本一致。新测试宿主命令仅用于测试，不进入产品绑定；旧版本校准显式指定其原测试宿主源码，避免把当前源码哈希误记为旧二进制的来源。旧 SDK 的58 个错误区间、OFF 的62 项坐标转换，以及双 VM Camera/Canvas/复合渲染通过。产品 C++ 与测试宿主头文件使用 clang-format 12.0.1 检查通过。TS、JSB、Web、Jest 测试和分派器源码未变，类型/40项 Jest、Web 构建和分派器栈证据按上一检查点的实际文件哈希继承；新壳层处理函数由本批 Windows 运行验证。[核验记录](acceptance/native-2d-20261129/native-node-shell-errors-checkpoint.json)

当前合计772 个 API 区间、26 个原生操作区间通过零引擎脚本检查，共798 个。该结果关闭冻结视图项，不能替代完整 Windows 队列或整帧验收。下一步以当前源版本重跑完整队列和普通 Release ON/OFF 回退，再处理其他默认渲染器恢复、Prefab/ScriptComponent 构造、剩余数学/内部引用、UI/Root/注册表状态和实现隐藏；实际 DEBUG/Editor、OS/像素与其他平台仍开放。

```powershell
node native/tests/2d-poc/run-node-shell-errors.cjs <player.exe> <data目录> <输出.json> ON
# 旧测试宿主没有新的直接 C++ 诊断命令，仅校准共同操作：
node native/tests/2d-poc/run-node-shell-errors.cjs <旧player.exe> <同一data目录> <旧输出.json> ON --legacy-host
node native/tests/2d-poc/run-widget-native-operations.cjs <player.exe> <data目录> <输出.json> [该player对应的widget-native-probe.h]
node native/tests/2d-poc/verify-node-shell-errors.cjs native/tests/2d-poc/build/native-director-stage3/node-shell-errors docs/acceptance/native-2d-20261129/native-node-shell-errors-checkpoint.json
```

### 完整 Windows 队列恢复与 Color 克隆构造身份

新增独立 staging 和队列入口，复用原阴影队列的完整配置列表，以受限 dry-run 收集原命令参数，再串行执行12项 Root/加载配置、165项继承配置和普通 Release 回退任务。保存任务清单、五种播放器/缓存指纹、资源逐文件哈希，并支持从具名失败项续跑；审核工具只报告差异，不自动批准门禁。当前资源包只替换 SDK，历史 GPU 校准、前一 Root/加载校准和旧 forward SDK 保持各自原配对。

初次以 `6fbf35011f` 建立五种播放器，12 个无 VM 核心测试通过。前30个队列配置通过，包含三种功能配置、普通 Release 的 Root/加载入口及阴影/Bloom/后处理/几何配置；语义样本与上一177配置基线一致。第31项 `parent-ON` 在对象提交夹具的 `actual new target` 断言失败，原始日志与初次 staging 保留。此时没有运行完整队列后的 ON/OFF/ON 回退，不能签收完整 Windows。

公开 Color 已通过 Native 构造代理导出，但 C++ 默认颜色创建仍缓存旧声明构造器。修改公开 Color 的父构造后，Color.clone 用旧声明作为 newTarget；公开类型身份和 Rect.clone 的行为不一致。现仅将持有引用更新为公开 Color 代理，既有反射构造与对象初始化逻辑不变，没有向 JSB 添加运行时算法，也未改 Web。

修复后以同一 SDK 串行复测普通与属性覆写对象提交，两组各610个区间、两个 VM，样本与之前成功的基线完全一致，Color/Rect 动态父构造均无引擎脚本。每组610个区间中仍保留 materialApplyOverride、textureApplyOverride、assetNamedURL 三种操作各两个引擎脚本区间；它们不是本批零脚本签收项。Color122、Camera110、组件恢复76 个区间全部无引擎脚本，C++ 格式检查通过。对象提交报告补充原始日志路径和 SHA-256，便于直接核验。[核验记录](acceptance/native-2d-20261129/native-color-clone-target-checkpoint.json)

产品源码已发生修复，初次队列结果仍属于修复前版本；需重建五种播放器、使用新目录重新跑完整队列与普通 Release ON/OFF/ON 回退。修复验证不代替完整 Windows、其他平台或整帧门禁。

```powershell
node native/tests/2d-poc/stage-frame-runtime-cohort.cjs <新队列目录> <当前ON/OFF快照所在目录名>
# 将其余三种已终止成功的构建产物放入 frame-runtime-signed-components-only、frame-runtime-release-ON/OFF。
node native/tests/2d-poc/run-frame-runtime-cohort.cjs <新队列目录>
# 仅在先前成功项仍属于相同源码/播放器/SDK时续跑：
node native/tests/2d-poc/run-frame-runtime-cohort.cjs <新队列目录> --from=parent-ON
node native/tests/2d-poc/audit-frame-runtime-cohort.cjs <新队列目录>
node native/tests/2d-poc/verify-color-clone-target.cjs native/tests/2d-poc/build/native-director-stage3/color-clone-target docs/acceptance/native-2d-20261129/native-color-clone-target-checkpoint.json
```

### 当前源码完整 Windows 队列与普通 Release 回退

Color 克隆修复提交 `60cd699861` 后，重建 instrumented ON/OFF/仅组件开启与普通 Release ON/OFF 五种播放器，在 `frame-runtime-cohort-after-color` 完成177种配置及额外的发布回退任务。每个 GL 进程终止后才启动下一项，保存完整任务与日志。当前三组资源只替换 SDK；历史 Root/加载校准仍使用上一轮 SDK，GPU 校准和旧 forward 包保留原配对。普通 Release 不带 RECORD_JSB_INVOKING，检查 Release/CC_DEBUG_FORCE 和功能开关配置，并通过运行时 release JS 校验。

177项的行为样本和既有基线一致，包括 Root 所有权与加载、阴影/Bloom/后处理/几何、输入与指针/触摸、事件/调用器、系统/调度/场景、资源/材质、默认组件构造与恢复、窗口/分辨率/UI、60帧采样、Widget和三种 Camera/Canvas 组合。发布回退使用同一资源目录执行 ON → OFF → ON，分别验证存档、VM重启、Prefab、渲染/UI/销毁输出、资源不变和有意的销毁异常；实际测量及三次启动记录与基线一致。另以当前源码重新构建并串行执行12个无 VM 核心测试，覆盖 Root池/所有权、Director、事件、指针/触摸/认领、Widget、Button与Toggle，全部通过。

验收器逐项核对播放器、CMake缓存、原始日志、SDK/观察用 SDK/项目脚本、夹具与执行器哈希，并核对完整配置集合、操作顺序、脚本函数名/调用次数及嵌套帧约束。60帧样本只移除经过连续性检查的绝对帧号；维护、批处理和布局保留分组、相对帧与调用签名约束。原始 coverage 及偏移仍在产物中，核验不会据计数相等推断整帧最终目标完成。

两类覆盖差异有单独证据。第一类是 OFF、仅组件、未知 SDK/模块等显式回退工况中的数学视图延迟缓存，同一函数正文 SHA-256 为 `91832d69c56c7e87c367525877adea374b096b121d40344607dfca649c6e17b2`，每个具名区间仅允许0或6次。当前记录26处冷缓存分布差异，其中仅组件 point-removed 使用同一正文新增一处观察范围；完整清单保留原计数，不豁免正常 Native 配置。

第二类是 OFF 的 portableConstruct 少一次 Node._findComponent 脚本调用。源码与运行时复核确定，这是先前 `e5ea6580e1` 的 NativeLegacyNodeQueries：关闭 Director 时仍使用 C++ 查询，以正确过滤已销毁组件。当前函数反射为原生，旧播放器配新、旧 SDK 都是原脚本正文；三组都从 UIOpacity 补齐 UITransform 与 RenderRoot2D。诊断在测量区间外读取函数身份，原操作未替换。旧查询正文 SHA-256 `5aaf730d5907a8584004b3e29c1e541c61f022d71c22990118318ee3b622307d`、单次移除记录、原始日志及三组依赖状态共同核验；没有放宽其他函数变化。

当前 `fullWindowsCohort`、`ordinaryReleaseRollback` 通过，`fullFrame`、其他平台和实现隐藏保持未通过。该队列验证177种已有工况，不涵盖所有API、所有组件或全部自然帧变化；既有故意诊断/覆写路径继续显式保留。Windows通过后，继续迁移其他默认渲染器恢复、Prefab/ScriptComponent 构造、其余数学/内部引用，以及 UI/Root/注册表的原生状态权威与实现隐藏，随后补齐实际 DEBUG/Editor、OS/像素和其他平台支持门禁。[完整核验记录](acceptance/native-2d-20261129/native-frame-runtime-cohort-checkpoint.json)

```powershell
node native/tests/2d-poc/run-frame-runtime-cohort.cjs native/tests/2d-poc/build/native-director-stage3/frame-runtime-cohort-after-color
node native/tests/2d-poc/run-legacy-query-identity.cjs <player.exe> <data目录> <输出.json>
# 队列执行结束后校准当前/旧播放器与其SDK；所有播放器串行。
node native/tests/2d-poc/verify-frame-runtime-cohort.cjs native/tests/2d-poc/build/native-director-stage3/frame-runtime-cohort-after-color docs/acceptance/native-2d-20261129/native-frame-runtime-cohort-checkpoint.json
```

## 2D 组件恢复、挂载与字符串字段

2026-11-30 检查点继续消除真实组件恢复中的引擎脚本，职责仍遵循整帧计划：C++ 执行运行时算法，JSB 提供原声明、原型、描述符及序列化元数据，用户覆写按需进入脚本。没有增加用户公开类型或安装入口，不修改 Web，不新增智能指针，也不在 C++ 实现 serialize/deserialize。

`NativeNodeRuntime.cpp` 的独立 `rendererRestoreCall` 分派器接管以下函数。安装沿用既有描述符核对，保留函数名、长度、访问器和普通函数的构造属性；字符串字段安装还逐项检查当前 get/set 身份及 configurable，避免覆盖已替换的属性。

| 类型 | 本批 C++ 职责 |
| --- | --- |
| Sprite | 恢复颜色、材质、trim/grayscale、填充参数、中心视图、尺寸模式、混合因子、优先级及 SpriteFrame；接管 `_updateColor` 和 `_syncFrame`。中心默认参数按原顺序分别读取 x/y，显式 null 保留。 |
| Label | 恢复系统字体缺省值、内容宽度、优先级、材质、字体资源、实际字号、颜色、描边/阴影与缓存模式；接管 `_syncFont`、`_updateColor`、字符纹理获取/释放。 |
| Graphics | 恢复优先级、填充色、描边色、RGBA 和材质。 |
| RichText | 恢复字体资源和字体颜色；接管 `_syncFont`。仅组件及 OFF 保留各自旧路径，OFF 继续设置 imageAtlas。 |
| UIRenderer / Mask | UIRenderer 的恢复在 C++ 绑定材质；Mask 没有新增独立恢复流程，直接恢复调用沿用继承方法，挂载仍按已有原生字段处理。 |
| Sprite / Label / Graphics | 优先级 get/set 从原声明的 home prototype 动态读取 super，保留父访问器覆写及错误，再按原顺序调用可选 native.setPriority。 |
| Label / RichText | `string`、`_string` setter 在 C++ 执行原来的 `value == null ? '' : String(value)`，保留全局 String 的动态读取及已选 write.call 的接收者、参数和返回忽略行为。 |

Label 的 BitmapFont 判定、CHAR 模式和 LetterRenderTexture 声明通过私有初始化元数据交接。获取纹理先遵守 `_native`、既有纹理、缓存模式和字体的短路顺序；已有后端纹理复用，否则直接构造 LetterRenderTexture 的父构造器并保持原 newTarget，再登记后端纹理和 addRef。该类没有显式 TS 构造函数，因此无需执行空的默认派生构造体。释放先清空 `_letterTexture`，再 `decRef(false)`，只有严格数值零才 destroy。LetterRenderTexture 的其他资产 API 尚不在本批迁移范围内。

恢复的可观察行为仍来自实际接收者。后端方法在参数属性之前选中，颜色/阴影坐标按原有次数读取；覆盖 `_updateColor`、`_syncFrame`、`_syncFont`、`_bindFillCenter` 或纹理辅助方法时，C++ 调用实际选中的用户函数。保留 Symbol/BigInt、转换错误、原始 getter/回调错误及已发生的部分写入，不把用户覆写排除在计数之外。材质恢复复用已有 C++ 材质服务。

Windows MSVC x64 / V8 Release 的最终证据保存在 `native/tests/2d-poc/build/native-director-stage3/renderer-restoration`，并由 [检查点核验器](../native/tests/2d-poc/verify-renderer-restoration.cjs) 校验播放器、缓存、SDK、日志和源码指纹：

- 93 项操作、两次 VM，共186 个区间，覆盖借用方法、默认参数、属性/方法覆写、super、原始异常、字体转换、字符纹理、真实恢复/挂载/克隆。全部无引擎脚本执行；同一 SDK/夹具配合产品源码 `60cd699861` 的旧播放器，有182 个区间执行引擎脚本，结果与轨迹完全一致。
- 仅组件配置172 个区间和 OFF 配置58 个区间验证共享行为。UIRenderer/Mask 的部分旧恢复接口不存在，OFF RichText 仍应用 imageAtlas，均按旧路径记录；这些配置不声称零引擎脚本。
- 十二项相关 API/原生操作夹具共846 个区间全部无引擎脚本。Widget 每次 VM 的1,152 项数值用例，以及 UI、渲染、组合和 Camera/Canvas 回归通过。
- 对象提交普通/getter 两组各610 个区间通过，仍各有六个历史残留：两次 VM 的 `materialApplyOverride`、`textureApplyOverride`、`assetNamedURL`。本批未新增豁免。
- 普通 Release 包不含 RECORD_JSB_INVOKING 覆盖率探针，显式使用 `--no-coverage` 验证同包 ON → OFF → ON 的行为一致性；它不提供逐函数零执行证据。带探针的 ON 包负责零执行门禁。
- 恢复分派器 COFF 栈分配816 字节，主分派器72 字节；clang-format 12.0.1、类型检查和8 套／40 项 Jest 通过。HTML5 重建 SHA-256 仍为 `44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db`。

新 Native SDK 为2,557,185 字节，FNV-1a `f8919e245d23cd6f`，SHA-256 `f19f4f40fbc0f97858140308e766f83e28b3353c5925ab5c6c7b417f397a2ecb`；继续使用精确签名登记，不放宽未知 SDK 的门禁。专项结果写入 writable JSON，避免平台单行日志长度截断完整轨迹；原始失败和成功运行目录均保留。

复现专项及已生成证据核验时，播放器必须先构建完成，全部 GL 播放器串行执行：

```powershell
node native/tests/2d-poc/run-renderer-restoration.cjs <带探针ON播放器.exe> <本批data目录> <ON.json> ON
node native/tests/2d-poc/run-renderer-restoration.cjs <旧ON播放器.exe> <同一data目录> <before.json> ON
node native/tests/2d-poc/run-renderer-restoration.cjs <普通Release播放器.exe> <同一data目录> <输出.json> ON --no-coverage
node native/tests/2d-poc/verify-renderer-restoration.cjs native/tests/2d-poc/build/native-director-stage3/renderer-restoration docs/acceptance/native-2d-20261130/native-renderer-restoration-checkpoint.json
```

这是恢复路径的检查点。完整177 配置队列的既有签收仍只对应产品源码 `60cd699861`；本批源码须后续重新建立整队列基线。其余组件 API、Prefab/ScriptComponent 构造、UI/Root/登记表状态权威、内部类型隐藏、Editor/DEBUG、真实 OS 输入与像素及其他平台继续实施，整帧最终目标和默认推广没有据此签收。

## 2D 恢复后的完整 Windows 队列

2026-11-30，产品源码 `9357765e80` 的独立队列 `native/tests/2d-poc/build/native-director-stage3/frame-runtime-cohort-after-renderer` 完成177 配置及额外普通 Release ON → OFF → ON 回退，覆盖既有 Root/场景加载、渲染管线、输入/事件、调度/清理、资产/组件、窗口/UI 和帧采样用例。五种播放器来自本批已完成构建的 ON、OFF、仅组件、普通 Release ON/OFF 产物；三个当前资源目录使用新 SDK `f19f4f40fbc0f97858140308e766f83e28b3353c5925ab5c6c7b417f397a2ecb`，历史校准资源及播放器继续保持原配对。

主队列进程正常退出后，串行执行12 项重新构建的核心测试和三组查询身份对照。核心测试的归档目录只保存产物，增量构建使用其 CMakeCache 记录的 `component-enable-release` 原缓存；初次误用归档路径的失败日志单独保留为 `core-build-staging-attempt.log`，有效构建日志为 `core-build.log`。未启动并行 GL 播放器。

最终核验逐项检查配置集合、样本行为、嵌套帧约束、实际执行函数名称/次数、播放器和缓存、资源清单、观察用 SDK/项目包、原始日志及当前测试来源。结果为177 配置齐全、行为差异0、未解释的引擎执行差异0，12 个核心测试通过。原有26 项冷缓存0/6 次数变化仍只对应指定回退配置中的同一精确正文；没有放宽 Native ON 的零脚本要求。

`parent-OFF / portableConstruct` 的原始函数列表从23 项降到22 项，唯一缺少的是 SHA-256 为 `5aaf730d5907a8584004b3e29c1e541c61f022d71c22990118318ee3b622307d` 的旧 `_findComponent` 正文，其执行次数为1。新 OFF 播放器、新 SDK 的实际查询函数为原生函数；旧播放器配旧/新 SDK 都为脚本函数。三组依赖结果均为 `[UIOpacity, UITransform, RenderRoot2D]`，因而沿用此前已有的这一项精确校准，不新增执行豁免。

`stage-frame-runtime-cohort.cjs` 新增可选 SDK 路径，只接受已核对的两份 SDK 签名，保留原默认入口。`run-frame-runtime-core.cjs` 统一核心测试的串行执行，并要求主队列成功结束；核验器同时记录其源码哈希。当前 [完整检查点](acceptance/native-2d-20261130/native-frame-runtime-cohort-checkpoint.json) 对应本批产品源码，不替代恢复专项的186 个区间、相关 API 的846 个区间及各自异常/覆写证据。

```powershell
# 新目录初次暂存；其他三种播放器也须按清单从本批已完成的构建产物暂存。
node native/tests/2d-poc/stage-frame-runtime-cohort.cjs <新队列目录> renderer-restoration renderer-restoration/engine/cc.js
node native/tests/2d-poc/run-frame-runtime-cohort.cjs <新队列目录>
# 主队列进程正常结束后，以下 GL 测试同样串行运行。
node native/tests/2d-poc/run-frame-runtime-core.cjs <新队列目录>
node native/tests/2d-poc/run-legacy-query-identity.cjs <播放器.exe> <对应资源目录> <查询身份.json>
node native/tests/2d-poc/verify-frame-runtime-cohort.cjs native/tests/2d-poc/build/native-director-stage3/frame-runtime-cohort-after-renderer docs/acceptance/native-2d-20261130/native-frame-runtime-cohort-checkpoint.json
```

此次仅推进当前源码的 Windows 既有配置和普通 Release 回退签收。其余组件公开 API、Prefab/ScriptComponent 构造、状态权威、实现隐藏、Editor/DEBUG、真实 OS/像素和其他平台仍保持开放，整帧最终目标没有完成。

## 公开渲染组件 API 失败基线

2026-11-30，完整 Windows 队列提交 `c8074eb079` 后，使用同一产品源码 `9357765e80` 的播放器与 SDK，运行 [实际 API 夹具](../native/tests/2d-poc/renderer-public-api-fixture.js)。85 项操作包括 Sprite 填充/帧/图集、Label 字体/缓存/阴影、Graphics 路径、RichText 与 Mask 字段，并把 SpriteFrame/SpriteAtlas 构造、实际 Vec2 构造和用户 atlas 覆写保持在测量区间内。借用原有 Native 指针回调宿主观察实际引擎脚本执行，三个开启配置各执行两次 VM，OFF 一次。结果与顺序在四组之间一致。

| 配置 | 区间 | 执行引擎脚本的区间 |
| --- | --- | --- |
| 当前 Native ON | 170 | 102 |
| 旧 ON 播放器配同一新 SDK | 170 | 106 |
| 仅组件开启 | 170 | 110 |
| OFF | 85 | 85 |

当前 ON 每次 VM 的残留为28 个 Sprite、7 个 Label、16 个 Graphics 区间。除其访问器、方法和辅助函数外，真实 Sprite.fillCenter/Label.shadowOffset 调用中的 `new Vec2` 还执行 ValueType 和 Vec2 构造；必须迁移这一依赖，不能把构造移出测量来获得零计数。用户 atlas 回调及抛出的原始 Symbol 已在区间内验证。

原型上函数的 `[native code]` 标志仅作清单诊断：它不能证明调用链不执行引擎脚本，也不能把尚未实际调用的成员当作已验收。现有用例中的部分 RichText/Mask 字段已走 Native 入口，但完整公开面、生命周期辅助面与实现隐藏仍须分别审查。下一步按 Vec2/ValueType → Sprite → Label → Graphics 的依赖顺序迁移并扩充覆写、异常及真实几何/渲染验证；Web 不改，JSB 仅交接必要元数据。

[基线核验器](../native/tests/2d-poc/verify-renderer-public-api-baseline.cjs) 核对四种播放器、SDK、实际日志、夹具、结果与顺序，并将 `zeroEngineExecutionGate` 明确记录为 false；其成功退出仅表示失败基线已完整记录，不表示 API 门禁通过。

```powershell
node native/tests/2d-poc/run-renderer-public-api.cjs <带探针播放器.exe> <同一data目录> <输出.json> ON
node native/tests/2d-poc/verify-renderer-public-api-baseline.cjs native/tests/2d-poc/build/native-director-stage3/renderer-public-api docs/acceptance/native-2d-20261130/native-renderer-public-api-baseline.json
```

## 公开 Vec2 构造依赖

2026-11-30，`math/index.jsb.ts` 通过新的 `vec2.jsb.ts` 元数据适配公开 Vec2/v2，沿用 Color/Rect 的构造代理方式。共享 `vec2.ts` 和 ValueType 声明不改。C++ `vec2ConstructorCall` 分别处理构造、工厂和 clone；通用 `initializeVec2` 复用构造与既有 set 的字段初始化规则，不新增用户类型、导出名称、绑定安装入口或智能指针。

默认父构造为原声明 ValueType 时，由 C++ 分配带实际 newTarget.prototype 的 V8 值对象，跳过空的 ValueType 构造体；父构造被替换时，通过实际父构造执行空参数 super，并保持 newTarget。随后按 `typeof x === 'object'` 的原规则处理 null/对象与标量：对象顺序读取并写入 x/y，标量保留 `x || 0`、`y || 0` 的类型和值语义，包含 Symbol、BigInt、NaN 和负零。缺省形式参数不读取新建参数数组原型上的不存在索引。字段写入保持严格模式失败与部分状态。

clone 先按原顺序读取接收者 x/y，再用公开 Vec2 构造引用创建声明类型，保留动态父构造和构造归一化，派生实例的 clone 仍返回 Vec2。工厂保留可调用、可构造及原声明属性；原型 constructor、legacyCC 和类名/类 ID 注册表只在仍匹配原声明时更新。公开 ValueType 类型没有替换；内部直接引用共享 Vec2 声明的构造与其余数学 API 均未据此视为全部迁移。

实际组件创建最初暴露了 UI 数学视图使用 V8 GetPrototype 直接读取代理父类型的问题，表现为 `null is not a constructor`。C++ `uiMath` 现在对代理使用已保存的 Reflect.getPrototypeOf，对普通声明沿用既有路径；真实 Sprite/Label/Graphics/RichText/Mask 创建、挂载、克隆和 Widget 回归已验证修复。重建期间一次过早复制测试资源被文件锁中止，没有启动播放器；后续测试均在构建句柄确认正常退出后重跑。失败运行目录保留。

[专项夹具](../native/tests/2d-poc/vec2-constructor-fixture.js) 在两次 VM 中执行70 项操作，共140 个区间，涵盖构造/工厂重载、构造身份与注册表、派生/替代 newTarget、getter/写入顺序、原始异常、动态父构造、冻结返回值、clone、Array 原型干扰和 GC 后值保持。所有区间无引擎脚本；旧播放器配同一 SDK 有136 个区间执行引擎脚本。旧、当前、仅组件和 OFF 的结果与操作顺序一致；普通 Release 无覆盖率探针，只比较完整行为样本。

相关836 个 API/原生操作区间无引擎脚本，包含恢复、对象图、Camera、Color、Node 错误/查询和 Widget 原生操作。Widget 每 VM 的1,152 项数值用例、Camera/Canvas/渲染/组合组件通过。对象提交普通/getter 两组各610 个区间仍各有原来的六个残留。Vec2 分派器栈分配144 字节，主分派器72 字节；clang-format 12.0.1、类型检查和8 套／40 项 Jest 通过，HTML5 SHA-256 仍为 `44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db`。

Native SDK 为2,558,036 字节，FNV-1a `f1d21fa1ad2d70e1`，SHA-256 `7ca7b74f42195686ca5a95bd3a49372e80ed63e6f54dee9b020ee4ac76b7776e`，按精确签名登记。原公开渲染 API 的170 个区间仍有102 个残留；四个真实 setter 区间中的 ValueType/Vec2 构造函数已消失，剩余实际函数分别为 `set fillCenter` 和 `set shadowOffset`，不将区间仍有脚本包装的情况报告成零执行。

```powershell
node native/tests/2d-poc/run-vec2-constructor.cjs <带探针播放器.exe> <本批data目录> <输出.json> ON
node native/tests/2d-poc/run-vec2-constructor.cjs <普通Release播放器.exe> <同一data目录> <输出.json> ON --no-coverage
node native/tests/2d-poc/verify-vec2-constructor.cjs native/tests/2d-poc/build/native-director-stage3/vec2-constructor docs/acceptance/native-2d-20261130/native-vec2-constructor-checkpoint.json
```

[检查点](acceptance/native-2d-20261130/native-vec2-constructor-checkpoint.json) 只签收这一构造依赖及相关回归。完整177 配置与发布回退仍签收于产品源码 `9357765e80`；下一批继续 Sprite、Label、Graphics 的实际 API，再推进其他数学 API、Prefab/ScriptComponent 构造、状态权威、内部隐藏及平台门禁。整帧最终目标没有完成。

## Sprite 公开访问器与图集材质

2026-11-30，C++ `spritePublicCall` 接管 Sprite 的 spriteAtlas、trim、grayscale、type、fillType、fillStart、fillRange、sizeMode、srcBlendFactor、dstBlendFactor、spriteFrame、fillCenter、customMaterial 共13 组访问器，以及图集选帧、材质同步和原有刷新入口。安装核对原型描述符，沿用既有名字、长度、可构造性及属性标志。没有增加公开类型或安装接口，没有修改 Web、serialize/deserialize 职责或对象所有权模型，也没有引入智能指针。

JSB 仅在原初始化元数据中增加 EDITOR/DEBUG 常量、SpriteEventType 枚举对象和既有 warnID 引用。没有新添运行算法。缺少该元数据的旧 SDK 保持原公开 API；仅组件和 OFF 继续各自的旧路径。

- 普通 setter 先写私有字段，再按 null/undefined 的可选调用语义读取后端，保留 false/0 后端的错误及已发生的部分写入。spriteAtlas 只保存引用，不额外访问后端。
- fillStart/fillRange 保留 `Math.min(1, Math.max(lower, value))` 的两次全局 Math 读取、min/max 方法选择、接收者和求值顺序。后端方法选中后再读取私有字段，所以后端 getter 的重入修改仍能改变传入值；钳制失败不写字段。
- spriteFrame 先比较严格相等，改变时写原字段。Native 组件路径按原逻辑跳过旧 `_syncFrame`；OFF 保留该分支。EDITOR 分支保留节点 emit 与动态事件枚举读取，但本批不据此签收 Editor 配置。
- fillCenter getter 调用实际 `_bindFillCenter`；setter 保留真值判断、后端二次读取、x/y 读取顺序以及无后端时的实际 `center.set(value)`。所有原来忽略的返回值仍忽略。
- 图集选择保留两次 `_atlas` 读取、实际 getSpriteFrame 调用以及最终 spriteFrame 赋值。空图集的 Release 警告复用 C++ 诊断服务，读取当前 ccWarn，验证了默认日志后端、用户日志覆写及原始抛错。DEBUG 继续使用原 warnID 行为，尚未视为零脚本完成。
- customMaterial 先写字段，再调用实际 `_syncMaterial`。默认 C++ 同步按原顺序设置后端材质、重读当前引用、可选设置 mask 类型3，再刷新材质槽；保留用户覆写和 mask 错误。真实 Material 构造、Sprite 设置/读取/清除和刷新也在测量区间内验证。

[专项夹具](../native/tests/2d-poc/sprite-public-api-fixture.js) 在两次 VM 中执行160 项操作，共320 个区间，全部无引擎脚本；同一 SDK 配合产品源码 `1f12a9c572` 的旧播放器，有302 个区间执行引擎脚本，完整结果和轨迹相同。仅组件314 个区间、OFF 157 个区间验证共享行为；这两种配置没有供诊断夹具捕获的 Native 日志状态，OFF 还执行原来的 frame-sync 分支，核验器逐项记录这些明确差异，不宣称它们零脚本。普通 Release 无覆盖率探针，仅验证同一行为样本。

原公开 API 清单170 个区间中，Sprite 的56 个残留已消除，总残留由102 降到46，仍为 Label 的14 个和 Graphics 的32 个区间。Sprite 原型的四个剩余脚本成员是 onLoad、onEnable、onDisable、onDestroy；实际 Native 生命周期由 C++ 执行，但这些旧接口仍可见，实现隐藏门禁继续开放。其他原型函数的 native 标志只作诊断，不替代实际调用证据。

相关976 个 API/原生操作区间无引擎脚本；Widget 每 VM 的1,152 项、Camera/Canvas/渲染/组合组件通过。对象提交普通/getter 两组各610 个区间仍各有原来的六个残留。使用旧 SDK `7ca7b74f…6b7776e` 时，公开 API 行为、顺序和原型清单与既有基线一致。Sprite 分派器栈分配272 字节，主分派器72 字节；clang-format 12.0.1、类型检查、8 套／40 项 Jest 及 HTML5 重建哈希通过。

当前 Native SDK 为2,558,242 字节，FNV-1a `5f506ddb40ca623e`，SHA-256 `05412aaefffd0327a4149f4e1797a3359013a5697825de6b7899dd0ad5c68de5`，继续按精确签名登记，不放宽未知 SDK。

```powershell
node native/tests/2d-poc/run-sprite-public-api.cjs <带探针播放器.exe> <本批data目录> <输出.json> ON
node native/tests/2d-poc/run-sprite-public-api.cjs <普通Release播放器.exe> <同一data目录> <输出.json> ON --no-coverage
node native/tests/2d-poc/verify-sprite-public-api.cjs native/tests/2d-poc/build/native-director-stage3/sprite-public-api docs/acceptance/native-2d-20261130/native-sprite-public-api-checkpoint.json
```

[检查点](acceptance/native-2d-20261130/native-sprite-public-api-checkpoint.json) 只签收本批 Release 访问器与方法及相关回归。完整177 配置与发布回退仍签收于产品源码 `9357765e80`；下一批继续 Label/Graphics，随后推进更广的 API、状态权威、内部隐藏、Editor/DEBUG 和其他平台。整帧最终目标没有完成。

## Label 公开 API 与 BitmapFont 查询依赖

2026-11-30，C++ `labelPublicCall` 接管 Label 的 fontAtlas、assemblerData、ttfSpriteFrame、spriteFrame、contentWidth、actualFontSize、text、font、useSystemFont、cacheMode、customMaterial、outlineColor、shadowColor、shadowOffset，以及 updateRenderData、原有 setEntityColor 和字体尺寸兼容查询。普通标量属性继续使用已有直接绑定。JSB 仅增加 EDITOR 常量元数据；没有增加公开类型或安装接口，没有修改 Web、序列化职责和对象所有权，也没有新增智能指针。

- text 继续委托实际 string setter，沿用原生平台既有的字符串归一化与用户覆写。后端尺寸、字体帧查询保留可选调用和 nullish 回退，false、0、NaN 等非空返回值原样保留。
- 字体切换按原顺序比较引用、写入字体、清空 atlas、更新系统字体标志，再动态调用字体同步、渲染数据更新和字符纹理获取。缓存切换先释放旧纹理，再写缓存模式、调用实际后端方法、更新和获取。异常保留原始值和已经发生的部分写入。
- 颜色和阴影视图保留严格相等短路、私有字段二次读取、实际 set 覆写及后端方法选择；shadowOffset 在选择后端方法后按 x/y 顺序求值。实体颜色在后端存在时才按 r/g/b/a 顺序读取参数。customMaterial 保留真值判断、后端重读和材质槽同步。
- spriteFrame 与字体尺寸查询保留实际 `instanceof BitmapFont`、字体字段重读，以及字符缓存或 TTF 的动态属性选择。真实 BitmapFont 查询最初仍进入 Asset 脚本访问器，故同时由 C++ 接管 BitmapFont 的 spriteFrame/fontSize 两组访问器，动态调用原 get/set 方法并保留用户覆写、忽略的 setter 返回值及原始错误。其他 Asset 接口未据此视为完成。

[专项夹具](../native/tests/2d-poc/label-public-api-fixture.js) 每次 VM 执行199 项操作，两次 VM 共398 个区间，全部无引擎脚本。包括借用接收者、nullish/真值差异、getter/方法覆写、字段与参数重读、原始 Symbol 异常、部分状态，以及真实 Label、Material、BitmapFont/SpriteFrame、TTF Font 和系统字体切换。产品源码 `5a430cb660` 的旧播放器配合同一新 SDK 有396 个区间执行引擎脚本，完整结果和轨迹相同；仅组件398 个区间、OFF 199 个区间验证相同行为。OFF 未激活 Label 没有后端，不获取 CHAR 纹理，夹具显式按后端可用性检查这一既有差异，不宣称回退配置零脚本。

普通 Release 使用同一 SDK 完成 ON → OFF → ON 回退，完整样本与带探针配置一致。它不含逐函数覆盖率探针，仅作为行为回退证据。原公开 API 清单的170 个区间中，Label 的14 个残留已消除，总残留从46 降到32，全部属于 Graphics。Label 当前原型清单中的脚本成员为零，仅作诊断，不能据此签收实现隐藏或未调用的接口。

相关1,296 个 API/原生操作区间无引擎脚本；Widget 每 VM 的1,152 项、Camera/Canvas/渲染/组合组件通过。对象提交普通/getter 两组各610 个区间仍各有六个既有残留。旧 SDK `05412aae…c68de5` 的公开 API 样本、顺序和原型清单与上一检查点一致。Label 分派器栈分配304 字节，主分派器72 字节；clang-format 12.0.1、类型检查和8 套／40 项 Jest 通过，HTML5 重建 SHA-256 保持 `44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db`。

Native SDK 为2,558,311 字节，FNV-1a `7e6a755571a92aaa`，SHA-256 `1cc0a5cedb4418a4828dc1ae792d9e2c1a9a2629f5273016b523fc960dbe3bca`，继续按精确签名登记。未增加未知 SDK 的匹配豁免。

```powershell
node native/tests/2d-poc/run-label-public-api.cjs <带探针播放器.exe> <本批data目录> <输出.json> ON
node native/tests/2d-poc/run-label-public-api.cjs <普通Release播放器.exe> <同一data目录> <输出.json> ON --no-coverage
node native/tests/2d-poc/verify-label-public-api.cjs native/tests/2d-poc/build/native-director-stage3/label-public-api docs/acceptance/native-2d-20261130/native-label-public-api-checkpoint.json
```

[检查点](acceptance/native-2d-20261130/native-label-public-api-checkpoint.json) 只签收本批 Release API 及依赖。Editor 的用户字体恢复、其他 Asset/数学 API、Prefab/ScriptComponent 构造、UI/Root/注册表状态权威、实现隐藏、真实 OS/像素及其他平台仍开放。完整 Windows 队列仍签收于产品源码 `9357765e80`。下一批接管 Graphics 路径与 impl 获取，随后重新审计完整门禁；整帧最终目标尚未完成。

## Graphics 公开 API 与路径依赖

2026-11-30，C++ `graphicsPublicCall` 接管 Graphics 的 impl、color、fillColor、strokeColor、customMaterial 访问器，路径与绘制方法、样式/材质同步、延迟后端创建、onRestore 和既有刷新/诊断入口。JSB 仅在既有注册元数据中交接 n2d 命名空间、DEBUG 常量和 warnID 引用；原字段直接绑定及几何内核继续复用。没有新增公开类、绑定接口、智能指针或 C++ 序列化逻辑，Web 不改。

- impl getter 对非 undefined 的覆盖值重读字段，默认路径动态调用 `_ensureNative`；setter 保留销毁状态短路和将当前后端引用归一化为 undefined。默认后端创建依次检查销毁/有效状态、动态选择原生 Graphics 构造、发布后端、关闭渲染、同步样式与材质、连接 Mask，并重读最终后端引用；构造失败不写引用，样式失败保留已创建后端。
- 路径调用读取实际 impl，按原签名传递参数，忽略多余参数及后端返回值。arc 保留缺省起点、终点和方向，显式 null 不被默认值覆盖。可选调用只跳过 null/undefined，false/0 仍产生原来的错误。
- clear 在默认路径直接使用已有后端，不创建新后端；覆盖路径重读实际覆盖值。fill/stroke 仅在覆盖值严格为 null 时禁用，其他状态调用实际 `_ensureNative`。fillRect 默认路径使用后端方法；覆盖路径依次动态调用公开 rect 与 fill，保留 rect 抛错短路以及重入时对 fill 的替换。
- 样式同步保持后端方法选择、字段读取和每个颜色通道的 color 重读。颜色视图先调用实际 set，再选择后端方法与读取输入通道。材质 setter 先写字段，再调用实际 updateMaterial；默认同步保留后端二次读取和材质槽刷新。Release 诊断复用 C++ 日志服务，验证默认日志、用户 ccWarn 覆写和原始错误；DEBUG 仍使用原 warnID，另行验收。

[专项夹具](../native/tests/2d-poc/graphics-public-api-fixture.js) 每次 VM 执行160 项操作，共320 个区间，全部无引擎脚本。覆盖借用接收者、方法签名、原始错误、字段/方法重读、后端构造与部分状态、公开方法重入、颜色/材质，以及真实 Graphics 路径、描边、填充和 Material 操作。产品源码 `70011f85ae` 的旧播放器配同一新 SDK 有298 个区间执行引擎脚本，完整结果和轨迹相同。仅组件314 个区间、OFF 157 个区间的共享结果与顺序一致；这两种配置没有夹具捕获的 Native 诊断状态，明确省去三项日志诊断操作，不宣称它们零脚本。真实操作标签独立编号，避免诊断分支造成的标签偏移；完整夹具已按固定标签重跑。

普通 Release 使用同一 SDK 完成 ON → OFF → ON 行为回退，无逐函数覆盖率探针。原公开渲染 API 清单的170 个区间现已全部无引擎脚本，结果与原失败基线一致。Graphics 原型清单中的脚本成员为零，仅作诊断；未调用的接口、内部实现隐藏和其他运行路径不能据此视为完成。

相关1,694 个 API/原生操作区间无引擎脚本；Widget 每 VM 的1,152 项、Camera/Canvas/渲染/组合组件通过。对象提交普通/getter 两组各610 个区间仍各保留六个历史残留。旧 SDK `1cc0a5ce…be3bca` 的公开 API 行为、顺序和原型清单与上一检查点一致。Graphics 分派器栈分配472 字节，主分派器72 字节；clang-format 12.0.1、类型检查、8 套／40 项 Jest 及 HTML5 重建哈希通过。

Native SDK 为2,558,453 字节，FNV-1a `ba36312a95a9ca36`，SHA-256 `d478c3252c6d9d40ec5382d59c5d994902d53afc72235e8d59c672aeb5149e08`，按精确签名登记；HTML5 SHA-256 保持 `44a29b4929165bc92e8616c07053375812b2334cf2be8c05deb141d08fea72db`。

```powershell
node native/tests/2d-poc/run-graphics-public-api.cjs <带探针播放器.exe> <本批data目录> <输出.json> ON
node native/tests/2d-poc/run-graphics-public-api.cjs <普通Release播放器.exe> <同一data目录> <输出.json> ON --no-coverage
node native/tests/2d-poc/verify-graphics-public-api.cjs native/tests/2d-poc/build/native-director-stage3/graphics-public-api docs/acceptance/native-2d-20261130/native-graphics-public-api-checkpoint.json
```

[检查点](acceptance/native-2d-20261130/native-graphics-public-api-checkpoint.json) 关闭这一已测公开 API 清单的零执行门禁。完整 Windows 队列仍签收于产品源码 `9357765e80`，须按当前源码重建完整队列再推进签收。更广的 Asset/数学/组件接口、Prefab/ScriptComponent 构造、UI/Root/注册表状态权威、实现隐藏、DEBUG/Editor、真实 OS/像素和其他平台仍开放，整帧最终目标未完成。

## 指针输入回退与 Vec2 构造代理

2026-11-30，产品源码 `15b1511f16` 和 SDK `d478c325…149e08` 的完整 Windows 队列完成前43 项后，在 pointer-source 的 opaqueState 路径失败。该用例把先前鼠标 x 写为字符串，迫使输入服务进入已有的完整语义适配路径；回退中的原生向量工厂直接对公开 Vec2 代理调用 V8 GetPrototype，取得 null，随后构造失败。原始队列、播放器、日志及错误已保留在 `build/native-director-stage3/frame-runtime-cohort-after-graphics`。旧 `9357765e80` 播放器配新 SDK、新播放器配旧 SDK 均通过，证明回归与新构造代理的配合有关，未修改原夹具断言。

C++ 在自身 Vec2 构造代理的 handler 上保存私有标记，绑定内部的 `get_native_vec2_constructor_target` 只识别该标记，向指针输入服务提供实际声明类。默认父构造直接读取原声明的原型并分配数值视图，不执行额外的 Reflect 调用，保留原输入 API 进入次数。未知代理直接调用实际构造陷阱；父构造被用户替换时也调用实际 Vec2 构造，保留 newTarget、原始异常及冻结返回对象的严格字段写入。内部 helper 没有导出到脚本，不新增类、JSB 算法、智能指针或序列化职责。

[向量专项](../native/tests/2d-poc/pointer-source-vector-fixture.js) 在两个 VM 中覆盖鼠标/触摸默认坐标、父构造覆写、冻结返回值、原始错误、继承的代理陷阱、未知构造代理和恢复，共28 个区间无引擎脚本。仅组件24 个区间、OFF 12 个区间验证共享行为；这两种配置没有 Native 源元数据，显式省去未知代理重配置用例。旧原始 Vec2 声明 SDK 与新代理 SDK 的完整结果一致，仅对当前 SDK 声明零执行。普通 Release 同包 ON → OFF → ON 行为回退通过。

已有 pointer-source 和 touch-source 两组输入夹具的完整行为、API 进入次数、操作顺序与实际函数执行形状均和 `9357765e80` 的已验收队列一致；旧 SDK 输入同样通过。最初直接使用 Reflect 读取父类型能恢复行为，但增加了 Native API 进入，最终实现以私有代理识别避免这项变化，没有放宽原计数门禁。新增向量用例还验证了父构造返回冻结对象时必须抛 TypeError，不能静默忽略字段写入。Vec2 构造140 个区间和公开渲染 API 清单170 个区间继续无引擎脚本。

三个 C++/头文件通过 clang-format 12.0.1，当前 Release 主分派器栈仍为72 字节，8 套／40 项 Jest 通过。JSB/Web 产品源未改，Native SDK 与上批 Graphics 的哈希相同；TS 类型和 HTML5 构建证据按未变的产品源及产物哈希继承。此前43 项来自失败源码，不用于宣称修复后完整队列已通过。

```powershell
node native/tests/2d-poc/run-pointer-source-vector.cjs <带探针播放器.exe> <本批data目录> <输出.json> ON
node native/tests/2d-poc/run-pointer-source-vector.cjs <普通Release播放器.exe> <同一data目录> <输出.json> ON --no-coverage
node native/tests/2d-poc/verify-pointer-source-proxy.cjs native/tests/2d-poc/build/native-director-stage3/pointer-source-proxy docs/acceptance/native-2d-20261130/native-pointer-source-proxy-checkpoint.json
```

[修复检查点](acceptance/native-2d-20261130/native-pointer-source-proxy-checkpoint.json) 只签收该回归修复及相关用例。完整 Windows 队列须使用修复后五种播放器从头重跑177 配置、普通 Release 回退和12 项无 VM 核心测试，并复核三组查询身份；随后继续 Prefab/ScriptComponent 构造、状态权威、内部隐藏及平台门禁。整帧最终目标尚未完成。

## 公开构造与组件 API 迁移后的完整 Windows 队列

2026-11-30，以产品源码 `1a534084857874c663ca5e1a8fb55c97c2ff9d50` 和 Native SDK `d478c3252c6d9d40ec5382d59c5d994902d53afc72235e8d59c672aeb5149e08`，在独立目录 `build/native-director-stage3/frame-runtime-cohort-after-source-proxy` 从头执行完整 Windows 队列。使用修复后重建的带探针 ON/OFF、仅组件开启、普通 Release ON/OFF 五种播放器；普通 Release 未启用逐函数计数探针。此前 `15b1511f16` 的失败队列和原始错误继续保留，未用其前43 项抵作新源码结果。

177 项配置及额外的普通 Release ON → OFF → ON 回退均通过，队列进程正常退出后才开始核心测试与查询探针。12 项当前源码无 VM 测试覆盖 Root 对象池、Director、运行时事件、指针处理、Node 输入、触点/认领、Widget、Button 与 Toggle，全部正常退出。GLES 测试与播放器测试保持串行。

完整核验器逐项检查播放器、编译缓存、SDK/项目资源、夹具/探针来源和原始日志；最终行为差异、未解释的引擎执行差异和缺失输出均为零。原有精确正文 SHA-256 `91832d69…e17b2` 的惰性数学 getter，在原有具名兼容配置中本轮出现29 项0/6变化；没有扩大适用工况，也没有将该规则用于正常 Native 零执行区间。

OFF portableConstruct 缺少一次旧脚本查询的差异，仍以三个真实运行验证：当前 OFF 的 Node._findComponent 为 Native；旧播放器分别配旧、新 SDK 均为原脚本函数，且旧函数的精确源码指纹与此前记录一致。三组均按相同依赖生成 UIOpacity、UITransform、RenderRoot2D。该差异由实际原生实现替代解释，未作为未知执行差异忽略。

```powershell
node native/tests/2d-poc/run-frame-runtime-cohort.cjs native/tests/2d-poc/build/native-director-stage3/frame-runtime-cohort-after-source-proxy
node native/tests/2d-poc/run-frame-runtime-core.cjs native/tests/2d-poc/build/native-director-stage3/frame-runtime-cohort-after-source-proxy
node native/tests/2d-poc/run-legacy-query-identity.cjs <对应播放器.exe> <对应资源目录> <legacy-query输出.json>
node native/tests/2d-poc/verify-frame-runtime-cohort.cjs native/tests/2d-poc/build/native-director-stage3/frame-runtime-cohort-after-source-proxy docs/acceptance/native-2d-20261130/native-frame-runtime-after-source-proxy-checkpoint.json
```

[检查点](acceptance/native-2d-20261130/native-frame-runtime-after-source-proxy-checkpoint.json) 只推进本批源码的 Windows 既有配置和普通 Release 回退签收。组件执行清单零脚本与完整对象模型是不同要求：[对象模型审计](native-component-object-model-audit.md) 已记录当前 Component 的 managed/借用分支、RichText 内部组件所有权、Node 核心复制入口和 Prefab/用户组件基类构造。下一批依次建立实际构造基线、收口组件所有权和原生复制能力，再继续 UI/Root/注册表状态权威与内部导出。更广的 API、DEBUG/Editor、真实平台输入/像素和其他平台保持各自门禁，整帧最终目标没有完成。

## Prefab/用户组件构造失败基线

2026-11-30，使用已签收的产品源码 `1a53408485` 和同一 Native SDK，运行[实际构造夹具](../native/tests/2d-poc/prefab-script-construction-fixture.js)。25 项操作包含注册、匿名和派生用户脚本构造、用户构造抛出原始 Symbol、Node 克隆与脚本字段/自引用重定向、Prefab 构造/验证、SINGLE_INSTANCE/MULTI_INSTANCE/AUTO 各四次实例化、createNode 回调及数据 getter 抛错。用户构造体和回调保持在 main.js 的测量区间内；引擎基类、辅助函数和 JIT 生成代码均计为引擎工作。

| 配置 | 实际区间 | 有引擎脚本的区间 |
| --- | --- | --- |
| Native ON，两个 VM | 50 | 50 |
| 仅组件开启，两个 VM | 50 | 50 |
| OFF，一个 VM | 25 | 25 |
| 普通 Release ON | 无覆盖率探针 | 只验证与 ON 相同的行为样本 |

四种配置的完整结果、操作顺序和用户构造/回调轨迹一致。每种策略使用新的公开 Prefab，不重置私有计数或缓存。现有 `_createFunction` 状态只作诊断：SINGLE_INSTANCE 没有脚本缓存，MULTI_INSTANCE 与 AUTO 出现缓存。测试不要求未来原生实现继续导出这些内部字段。

原始执行记录证明以下依赖仍未完成：

- 直接 new 用户脚本执行 Component、ScriptInstance、getClassId、排除类型校验及相关初始化；Node.addComponent 还执行 getSuper/isChildClassOf 等类型检查。这些函数属于引擎，不能因用户触发构造而排除。
- Node 克隆和 Prefab 实例化仍进入上述基类构造以及 PrefabInfo 元数据构造。运行时复制中的元数据对象构造不能归入加载/反序列化例外，也不应因此新增面向玩家的实现类薄壳。
- MULTI_INSTANCE 首次、AUTO 第三次实例化执行 compileCreateFunction、compile/Parser、默认值比较与 Vec3/Quat/ValueType 等依赖；后续仍执行 `_doInstantiate`、`_instantiate` 和缓存生成函数。只迁移外层 Prefab 方法不能消除这些调用链。

初次 OFF 运行在夹具清理阶段对未挂载脚本对象调用了旧私有销毁入口，该入口假定有 owner Node。失败日志保留；最终夹具将未挂载值交给 VM 清理，重新跑完四种配置。记录只签收构造行为与执行基线，不声称已验证孤立脚本对象的 GC/引用释放。

```powershell
node native/tests/2d-poc/run-prefab-script-construction.cjs <对应播放器.exe> <同一data目录> <输出.json> ON
node native/tests/2d-poc/run-prefab-script-construction.cjs <普通Release播放器.exe> <同一data目录> <输出.json> ON --no-coverage
node native/tests/2d-poc/verify-prefab-script-construction-baseline.cjs native/tests/2d-poc/build/native-director-stage3/prefab-script-construction docs/acceptance/native-2d-20261130/native-prefab-script-construction-baseline.json
```

[基线核验器](../native/tests/2d-poc/verify-prefab-script-construction-baseline.cjs) 成功仅代表失败基线完整，`constructionZeroEngineExecution` 明确为 false。后续按[对象模型审计](native-component-object-model-audit.md)推进内部组件所有权、原生复制和构造边界，保留 JSB 的序列化职责，不改 Web，不通过扩大执行豁免或固化私有脚本字段缩小目标。完整 Windows 已签收的范围不变，整帧最终目标仍未完成。

## RichText 原生输入与销毁

产品提交 `d567457a17`。RichText 的监听登记、原生输入路由引用、点击命中和组件遍历在 C++ 执行。启用、停用、handleTouchEvent 变更、卸载和销毁负责同步监听，旧 Director 配置保留原有脚本监听服务，避免两套路由重复注册。点击元数据在用户回调前复制，组件快照使用原始指针及成对引用；布局重建、GC、停用或销毁不会继续读取已回收的段索引。

`NativeRichTextInput` 是私有 C++ 参数/用户回调适配器，不向脚本导出实现服务。它保留先读取处理器、再读取 enabledInHierarchy 的顺序，支持用户 getter、原型代理、动态 handler.call、Unicode 名称与参数、原始异常及事件对象身份；已有包装对象在派发期间临时保活。原生事件直到实际用户回调才建立脚本事件视图。Native 默认组件不因缺少点击方法而无条件建立包装对象。

本批还将 RichText/Label 的销毁 finally、Component.enabledInHierarchy、Node 的层级激活视图及 UITransform 的两个包围盒包装方法移至 C++。JSB 序列化职责不变；没有 TS 产品修改、新脚本导出或智能指针。测试中的 super/清理异常四种组合同时检查顺序、原始异常身份和部分写入，防止用未执行清理的空操作满足零脚本判据。

| 验证范围 | 结果 |
| --- | --- |
| 两次 VM 输入夹具 | 64 区间无引擎脚本；旧播放器同包夹具有62 区间执行引擎脚本，可观察结果一致 |
| 原生触摸包 | 8 区间无引擎脚本；每次 VM 前三包不执行任何脚本，第四包执行用户处理器；命中、EventTouch/Touch、停止传播、身份和 GC 通过 |
| RichText 所有权夹具 | 32 区间无引擎脚本，原8 区间残留已清零 |
| 相关公开 API | 1,350 区间无引擎脚本 |
| 原生核心 | 14 项通过；新输入核心在 ON/OFF 两种组件配置均不启动 VM；所有权核心50 轮通过 |
| 压力与回退 | 两种核心配置各100 轮、12,800 个 Node/布局包装对象、10 次 GC；完整旧路径 PoC、仅组件输入行为、旧 SDK、普通 Release ON → OFF → ON 通过 |
| 其他检查 | 47 项 Jest、clang-format 12.0.1、分发器72 字节栈、HTML5 SDK 哈希不变 |

V8 的 BeforeCallEntered 计数也包含 C++ 原生函数，本夹具无处理器的 touch-end 仍记录4 次这类进入，但精确覆盖率没有任何脚本函数执行，不将它误称为零 VM 进入或用户回调。纯 C++ 无 VM 核心测试独立证明输入算法不依赖脚本。触摸包通过测试宿主注入，不能替代真实 Windows 触摸消息或其他平台验收。普通 Release 只证明行为回退，脚本执行证明来自带探针播放器。通用 JSB 字符串转换仍在 NUL 处截断；新旧播放器一致，本批没有宣称支持嵌入 NUL。

```powershell
node native/tests/2d-poc/run-richtext-native-input.cjs <NativeDirector播放器.exe> <data目录> <输出.json> ON
node native/tests/2d-poc/run-richtext-native-input.cjs <仅组件播放器.exe> <data目录> <输出.json> ON --legacy-input
node native/tests/2d-poc/run-richtext-native-input.cjs <普通Release播放器.exe> <data目录> <输出.json> ON --no-coverage
node native/tests/2d-poc/verify-richtext-native-input.cjs
```

核验器逐项复核播放器、编译配置、SDK、夹具/运行器、原始日志、覆盖区间、核心二进制及当前源码哈希。原始产物在 `native/tests/2d-poc/build/native-director-stage3/richtext-native-input`，沿用未改动的 `ad0a66f2…45f` SDK，另测 `d478c325…49e08` 旧 SDK。[检查点](acceptance/native-2d-20261130/native-richtext-input-checkpoint.json)

此检查点不签收整帧最终目标。下一步继续 Label 内嵌 Sprite 所有权和 managed-component 清理，再推进原生复制、Prefab、ScriptComponent 引擎构造、状态权威及实现隐藏；完整当前源码 Windows 队列、Debug/Editor、真实输入/像素及其他支持平台仍须分别验收。

## Label 自持渲染数据与 Node 变换通知

产品提交 `0419088271`。Label 保持 `Label → UIRenderer → Component`，由 Node 的组件数组持有。原来的内嵌 Sprite 被移除，Label 直接持有 RenderEntity、帧/纹理观察引用、字形四边形和网格缓冲区。材质使用 Label 的 UIRenderer 状态，渲染数据不再占用另一个组件身份、Node UI 槽或脏队列注册。没有新增内部实现类脚本导出，JSB 薄壳及序列化职责保持不变，Web 不改。

TTF 与 CHAR 使用自身四边形；位图字体使用每块最多16,383 个字形的缓冲区。Sprite 中原先仅供 Label 使用的字形分块方法同步删除。Frame、Texture 和 RenderEntity 使用裸指针及明确的引用增减；资产变更监听在替换/释放前注销。DrawInfo 借用缓冲区的指针，在清空、替换和卸载前先失效。保留 RenderEntity 或 Label 的脚本/原生引用不能延长已销毁组件的渲染任务。

Node 原先只通知旧 UI 后端列表世界变换失效；本批同时通知其自持组件数组，以引用快照保护回调期间的组件和节点。Label 据此更新世界空间提交顶点，锚点变化也使网格失效，颜色更新单独进入自身渲染脏队列。大文本首次同步可能留下下一次重建任务；核心测试先完成该任务，再验证独立实体着色，保持“后续文本重建恢复组件颜色”的既有行为。

| 验证范围 | 结果 |
| --- | --- |
| 新增无 VM Label 核心 | ON/OFF 各50 轮；验证 Node 组件数组中无隐藏 Sprite、实体身份、真实四边形、稳定后的变换、锚点、透明度、缓存切换、17,000 字形分块、着色、启停和资源释放 |
| 其他原生核心 | 14 项既有核心通过；两种配置各50 轮 RichText 所有权及100 轮／12,800 包装对象压力测试通过 |
| 既有数值及 GPU 测试 | 完整旧路径 PoC 通过，包含资产重建/UV/采样器、70,000 字形溢出槽和大文本清空、字体与文字绘制检查 |
| Native 执行覆盖 | 1,350 API 区间和96 个 RichText 输入/所有权区间继续无引擎脚本，API 样本与前一产品检查点一致；8 个原生触摸包区间无引擎脚本 |
| 播放器与回退 | 旧 SDK、仅组件输入行为、组合绘制、Camera/Canvas、每 VM 1,152 项 Widget 数值用例、普通 Release ON → OFF → ON 通过 |
| 其他检查 | 47 项 Jest、clang-format 12.0.1、分发器72 字节栈、HTML5 SDK 哈希保持不变 |

初次完整 OFF 核心测试与仅组件播放器发生过重叠，该次结果未纳入最终验收；两个进程结束后已严格串行重跑，最终记录引用重跑日志。测试宿主注入的触摸包、诊断覆盖和旧路径基准日志，均不替代新的完整 Windows 性能/像素队列或真实平台输入验收。

```powershell
cmake --build native/tests/2d-poc/build/component-enable-release --target cc2d_label_component_core
# 在带所需 GLES DLL 的暂存目录运行 cc2d_label_component_core.exe。
# ON/OFF 构建和图形测试均按验收记录的配置、顺序分别执行。
node native/tests/2d-poc/verify-label-render-ownership.cjs
```

[核验器](../native/tests/2d-poc/verify-label-render-ownership.cjs) 复核播放器/配置、SDK、原始日志、覆盖记录、前批 API 样本、核心二进制和源码哈希；原始产物位于 `native/tests/2d-poc/build/native-director-stage3/label-render-ownership`。[检查点](acceptance/native-2d-20261130/native-label-render-ownership-checkpoint.json)

后续先继续默认 Component 构造/挂载与旧绑定回退接入，删除 isManagedComponent 区分；不新增同义状态位、NativeComponent 或 setBorrowedNode。随后推进原生复制/Prefab、ScriptComponent 引擎基类构造、状态权威及实现隐藏，并复验完整当前源码 Windows 队列。整帧最终目标和其他支持平台门禁继续开放。

## Mask 自持模板数据与私有网格提交

产品提交 `34263590d0`。Mask 不再内嵌 Graphics 组件，其矩形、椭圆和圆角直接写入 GraphicsGeometry。Graphics 与 Mask 各自持有私有 GraphicsMesh，复用分块和提交算法；该数据类用原始指针明确持有 RenderEntity 和稳定地址的网格块，替换或释放存储前先移除动态 DrawInfo。数据类没有 Component 身份、Node 组件登记、独立生命周期或材质槽，生成的2D 绑定中没有 GraphicsMesh。

自定义路径源仍是独立 Node 持有的公开 Graphics。Mask 直接观察其几何/材质变化；源逻辑销毁时解除关系并清空消费者网格，旧材质引用随之释放。材质刷新保留几何缓冲区，重新提交所选材质。图片模板仍使用 Mask 所在 Node 持有的 Sprite，切换形状模式时销毁所选模板 Sprite。JSB 薄壳、序列化接入及 Web 实现未改。

| 验证范围 | 结果 |
| --- | --- |
| 新增无 VM Mask 核心 | ON/OFF 各50 轮；无隐藏 Graphics，模板实体/局部变换、矩形/椭圆、反转、启停、自定义路径、材质和源清空/重建、跨16 位顶点限制分块、源逻辑销毁、图片/形状切换及保留实体退役通过 |
| 原生与旧路径 | 16 项核心通过；Label/RichText 所有权核心 ON/OFF 各50 轮、100 轮／12,800 包装对象压力测试和完整旧路径 PoC 通过 |
| Native 执行覆盖 | 1,350 API 区间、96 个 RichText 输入/所有权区间、8 个原生触摸包区间继续无引擎脚本；API 样本与 Label 检查点一致 |
| 播放器与回退 | 旧 SDK、仅组件输入、普通 Release ON → OFF → ON、组合绘制、Camera/Canvas 和每 VM 1,152 项 Widget 数值用例通过 |
| 其他检查 | 47 项 Jest、clang-format 12.0.1、最终 ON 分发器72 字节栈、HTML5 SDK 哈希不变 |

首次栈检查与构建开关切换交叉，读到了 OFF 对象，未纳入验收；恢复 ON 构建并确认完成后重新执行，最终记录引用复验产物。无 VM 核心的图片模式只验证模板组件关系与实体切换；实际模板绘制由播放器组合场景验证。本批不声明新的性能基线，不替代完整当前源码 Windows 队列或真实平台验收。

```powershell
cmake --build native/tests/2d-poc/build/component-enable-release --target cc2d_mask_component_core
# 在已暂存 GLES DLL 的目录运行 cc2d_mask_component_core.exe；按记录分别构建/运行 ON 和 OFF。
node native/tests/2d-poc/verify-mask-render-ownership.cjs
```

[核验器](../native/tests/2d-poc/verify-mask-render-ownership.cjs) 校验播放器、开关、SDK、原始覆盖/绘制日志、前批 API 样本、核心二进制、源码和无额外脚本绑定。产物在 `native/tests/2d-poc/build/native-director-stage3/mask-render-ownership`。[检查点](acceptance/native-2d-20261130/native-mask-render-ownership-checkpoint.json)

后续先替换 Batcher2d::RootNodeEntry、Widget::TargetLink 和 Button::TargetLink 的 Component 借用职责，验证节点失效、目标退订、根节点排序和重入；再统一默认组件构造/挂载并移除 isManagedComponent。原生复制/Prefab、ScriptComponent 引擎基类构造、状态权威、实现隐藏与其他整帧门禁继续开放。

## 节点生命周期观察关系

产品提交 `a2555f1335`。原先 Batcher2d 根条目、Widget/Button TargetLink 借用 Component 的 UI 列表接收节点释放通知，现在由私有 NodeLifetimeObserver 承担。原始双向链接由观察器析构解除，Node 不保有观察器或它的宿主，也不新增 Node 强引用。通知按登记顺序进行，在调用前清空链接；回调重定向、删除和新登记到正在物理析构的 Node 都有明确边界。通知位于事件处理器释放之前，Widget/Button 可以安全解除目标变换监听。外部引用仍保有的逻辑销毁目标直到物理释放才失效。

新核心在组件 ON/OFF 各100 轮无 VM 覆盖弱引用、无隐藏组件、通知顺序、重入、自删除、栈 Node、目标先销毁和宿主先销毁，以及 Batcher 弱根登记、排序、同步和释放。原先依赖类型0假组件槽位的两个测试同步改为断言没有槽位，根释放回调还实际执行排序、移除和重新登记，继续证明回调时存储有效。17 项原生核心和旧路径完整 PoC 通过，RichText 所有权仍完成100 轮、12,800 个保留包装对象及10 个 GC 检查点。

真实播放器的64 个输入、32 个所有权、1,350 个相关公开 API，以及根访问20、Widget 原生操作26、Button 输入38、Button 绑定40 个区间，共1,570 个区间均无引擎脚本执行。另8 个原生触摸包只在存在用户处理器时执行用户函数。Widget 的13 类实际原生操作在两个 VM 中 API 进入计数也均为0；这不将其他纯 V8 管理入口或用户回调算作零进入。普通 Release ON → OFF → ON、旧 SDK、仅组件配置、组合绘制、Camera/Canvas、Widget 每 VM 1,152 项数值、47 项 Jest、clang-format 12.0.1 和最终 ON 栈检查通过。普通 Release 不提供覆盖率或新性能基线。

复验：`node native/tests/2d-poc/verify-node-lifetime-observers.cjs`。检查点绑定六种播放器与配置、SDK、原始日志、源文件、核心可执行文件及生成绑定的哈希；生成 scene/2d 绑定没有观察器或私有辅助类型导出。Windows GL 测试严格串行，构建返回终态成功后才运行；最终栈检查期间不切换其缓存配置。当前辅助观察对象不再阻塞对象模型收口，但默认 Component、旧 JSB 后端、原生复制/Prefab、ScriptComponent 引擎基类构造、完整当前源码 Windows 队列及其他整帧门禁仍需完成。[专项检查点](acceptance/native-2d-20261130/native-node-lifetime-observers-checkpoint.json) · [对象模型审计](native-component-object-model-audit.md)

## 默认 Native Component 对象模型

产品提交 `b8d8d087a8`。默认 Native API 的 Component 构造函数直接分配身份；Node::attachComponent 接受调用方已保有引用的完整对象，Node 的裸指针数组增加一份强引用。工厂不再给实例补一种身份或生命周期模式。启停、重挂载和逻辑销毁统一走 C++ 激活器及调度器，外部引用只延长物理生命周期。UITransform 在逻辑销毁时释放尺寸回调，外部包装对象不再延长回调捕获的资源。旧借用后端、索引和判断只在 OFF 回退构建中编译；默认 Native 的旧适配 setter 不建立挂载。没有新增实例状态别名、智能指针或脚本类型。

编译开关此前只作用于少数绑定文件，不能用于本批改变公开头文件的对象模型。最初构建混用了类布局，播放器退出且新核心探针实际编译成 OFF，这些结果全部排除。开关已改为 PUBLIC，冻结 Ninja 清单逐项检查全部引擎 C++ 编译单元及实际链接引擎的调用方；播放器为515+2 个单元，核心配置为636+34 个单元。真实编译器预处理的 Component、Node 和绑定在 ON 中没有 isManagedComponent 或 _uiComponents，OFF 保留旧定义。ON/OFF 的对象和库必须随头文件整体重编译。

新增核心在 ON/OFF 各100 轮无 VM 验证实际分支，Native 编译期断言确认基类没有 managed 方法。普通 new 的对象、工厂实例及 ScriptComponent 的数组顺序、引用、构造中拒绝挂载、一次 load、多次启停、重挂载、逻辑与物理销毁都通过。18 项 ON 核心、9 项 OFF 核心及完整旧路径 PoC 通过。Native 集成模式 `cc2d_native_poc.exe --component-object-model` 同时运行既有数组、激活、帧调度、脚本混合与延迟销毁测试，再运行原有材质、RichText 布局断言和100 轮／12,800 包装对象／10 次 GC 检查。夹具使用 Node 所有的组件，并在首次激活前配置文本，保持原有20 文本+10 图片池断言，而非降低断言绕过模型变化。

1,570 个专项/API 区间及8 个原生触摸包区间继续无引擎脚本；Widget 原生操作的 API 进入计数也为0。旧 SDK、仅组件配置、Camera/Canvas、Widget 每 VM 1,152 项数值、组合绘制、普通 Release ON → OFF → ON、47 项 Jest、clang-format 12.0.1 和最终 ON 栈72 字节通过。普通 Release 只提供行为证据，没有新增性能签收。

仅组件所有权夹具有一次 `0xc0000008` 启动退出，原始日志为0字节，没有获取到故障模块证据。同一可执行文件随后重跑通过，额外三次串行复测和上一里程碑对照也通过；失败与复测均保留，根因未定，不能据此宣称启动问题已修复。完整当前源码 Windows 队列和稳定性、原生复制/Prefab、ScriptComponent 引擎基类构造、状态权威、内部隐藏及其他平台门禁继续开放。

复验：`node native/tests/2d-poc/verify-component-default-model.cjs`。检查点绑定源码、六组播放器及其配置、核心二进制、SDK、原始覆盖日志、编译清单与 ON/OFF 预处理文件的哈希。Windows GL 测试串行，所有播放器均在对应构建终态成功后运行；最终栈检查期间未切换其缓存配置。[检查点](acceptance/native-2d-20261130/native-component-default-model-checkpoint.json) · [架构后续](native-component-object-model-audit.md)

## Native Node.addComponent 编排

`2c28a46703` 将类型/继承检查、依赖遍历、构造、恢复事务、挂载、通知和激活接入 C++。用户依赖遍历覆盖与保留回调、部分失败、原始 getter/构造错误、通知重入、Canvas 根组件、错误构造器覆盖和参数字符串转换均有同包旧实现对照。默认 activateComp 复用 C++ 激活事务，Web 不改，不新增类型导出、智能指针或 C++ 序列化。

新专项两次 VM 共52个区间，行为一致，引擎脚本区间从52个降至4个，均为未知名称诊断的 requiring-frame.peek；加载期错误输出继续设门禁。构造专项30个区间已全部无引擎脚本，克隆仍有6/36个残留。最终源码的1,570个既有区间、8个触摸包、旧 SDK、组合绘制、Camera/Canvas、Widget、七份播放器配置、普通 Release 回退、47项 Jest、完整 tsc、格式及最终栈检查通过。

复验：`node native/tests/2d-poc/verify-node-add-component.cjs`。[职责、栈失败修复和限制](native-node-add-component.md) · [专项检查点](acceptance/native-2d-20261130/native-node-add-component-checkpoint.json)。完整当前源码 Windows 队列、性能、启动稳定性、其他平台及整帧目标没有据此签收。

## 用户组件默认基类构造

`951686c7ea` 将 Native 公开 Component 的默认构造、状态安装和 uuid 读取交给 C++。用户构造获得唯一的实际 ScriptComponent，保留派生、新 target、原始异常及注册身份，JSB 只提交声明、注册表与序列化相关标签。Native 场景图改用 JSB 导出的公开 Component，Web/共享实现不改，没有新增脚本类型、智能指针或 C++ 序列化。

两次实际 VM 共30个构造区间与旧播放器同包行为一致，引擎脚本区间从28个降至2个；剩余为 Node.addComponent 检查。1,570个既有区间和8个触摸包无引擎脚本，克隆36区间、原 Prefab 构造50区间及组合绘制/Camera/Canvas/Widget 通过。七份播放器配置完成对应回退及行为复验，47项 Jest、完整 tsc、格式及最终 ON 栈通过。无 VM 核心源码与对象布局未改，保留上一批核心证据并明确未重跑。

复验：`node native/tests/2d-poc/verify-script-component-constructor.cjs`。[职责与边界](native-script-component-constructor.md) · [专项检查点](acceptance/native-2d-20261130/native-script-component-constructor-checkpoint.json)。显式更换基类、旧 SDK、其他 Component 方法、Node.addComponent、Canvas、Graphics/Mask、Native Prefab、Scene/SceneGlobals 和完整当前源码 Windows 队列继续设门禁，未签收整帧最终目标或性能。

## 公开 Node 克隆与真实用户组件适配

`7b610ed0c7` 已将 Native Node 的新建克隆路径接入 C++ 图复制核心。真实用户构造返回唯一的 ScriptComponent 身份，C++ 复制内置配置并负责强引用数组、层级、内部引用重映射、构造默认拓扑处理和失败退休；JSB 保留用户字段及序列化元数据职责。进入复制前提交已反序列化的层级/组件引用，过期缓存不能覆盖实际 Native 变更。SpriteAtlas 由 Sprite 以裸指针成对持有并在逻辑退休释放。内部协议与辅助函数不生成脚本导出，不增加 C++ 序列化、智能指针或 Web 改动。

两份核心配置各50轮克隆、各19项核心及原 PoC 压力断言通过。两次 VM 的36个新克隆区间中，内置复制、资产/样式、原生字段权威、事件交付、匿名 Node 及克隆 Button 点击共12个区间无引擎脚本；另24个仍有引擎基类构造、注册用户 Node 元数据、Canvas 视图或 Graphics/Mask 清理函数，明确继续设门禁。既有1,570个区间及8个触摸包无引擎脚本，原50个构造区间行为一致。七份播放器覆盖诊断 ON/OFF、仅组件、普通 Release ON → OFF → ON 和恢复后的诊断 ON，旧 SDK、47项 Jest、14个 C++/头文件格式和最终 ON 栈复核通过。

复验：`node native/tests/2d-poc/verify-script-clone-bridge.cjs`。[职责、失败修复及限制](native-script-clone-bridge.md) · [252项证据检查点](acceptance/native-2d-20261130/native-script-clone-bridge-checkpoint.json)。整帧、当前源码完整 Windows 队列、构造/getter 跨阶段交错、Scene/SceneGlobals、Native Prefab、启动稳定性、发布性能和其他平台门禁继续开放。以下为上一批 C++ 核心的历史范围。

## C++ 节点与内置组件复制核心

`43b094d8a0` 将 Node 的 C++ instantiate/onBatchCreated 接入私有图复制核心，支持普通 Node 与15种内置组件；Node 持有复制后的组件数组，原生配置、图内引用、共享资产、顺序和未激活状态均由 C++ 处理。RichText 的真实运行时段子节点在激活时重建，作者节点保留；Mask 自持路径辅助图重映射并保有独立引用。复制不包含运行时监听、缓存或 Graphics 绘图命令，不实现 C++ 序列化，也不新增脚本导出、智能指针或 Web 产品改动。

ON/OFF 各50轮无 VM 克隆、19项核心测试、Native 模型 PoC、完整旧路径 PoC 与原有100轮/12,800包装对象/10次GC断言通过。Windows 原有1,570个专项/API区间与8个触摸包继续无引擎脚本，Widget 实际原生操作的 API 进入计数也为0；旧 SDK、普通 Release ON、Camera/Canvas、Widget、组合绘制、47项 Jest、clang-format 12.0.1 与72字节栈检查通过。

复验：`node native/tests/2d-poc/verify-node-clone-core.cjs`。[专项检查点](acceptance/native-2d-20261130/native-node-clone-core-checkpoint.json)绑定实际源码、二进制、编译清单、原始日志、SDK 和生成绑定。当前私有脚本适配协议只有 C++ 测试，JSB 通用克隆入口尚未切换；真实用户构造/字段、Scene/SceneGlobals、Prefab 和脚本引擎基类构造仍待接入。本批未重跑完整 Windows 队列或 ON → OFF → ON 发布回退，不新增性能结论，启动稳定性及其他平台门禁继续开放。[详细职责与下一步](native-component-object-model-audit.md#c-节点与内置组件复制核心检查点)
