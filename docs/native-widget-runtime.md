# Widget 原生运行时

**历史归档。** 下文保留对应提交、配置、实现和实测结果。文中的未完成项和后续顺序均为对应检查点的记录。现行 Native 工作见[R7 退场清单](native-binding-convergence-plan.md#r7-c-与-jsb-过渡文件退场清单)及[R8 纯内置发布验收](native-binding-convergence-plan.md#r8-纯内置发布验收)。

**原始版本统一（2026-12-02）。** 本文及其后续实施、约束/越界对比统一以 `d0a2554f5` 为原始版本，遵守[总计划的对比口径](native-binding-convergence-plan.md#原始版本与对比口径2026-12-02-统一)。原文阶段、审计快照、实际被测与签收提交保留真实值，不作为其他原始版本；后续执行以总计划当前约束为准。

本计划仅对 `d0a2554f5` 后新增的 C++ 代码禁用 RTTI 和 C++ 异常，原始代码沿用既有实现与编译选项。各阶段按[新增代码的验收口径](native-binding-convergence-plan.md#新增代码的语言约束)核对差分。

本项属于整帧计划的内置组件和逐帧 JS 入口迁移。W1 的 C++ 对象模型及 W2 的 JSB 实例、管理器切换已完成 Windows Release 验收；W3 的原生操作区间与平台尺寸服务仍待实施。C++ 不实现 serialize/deserialize，不修改 Web Widget，也不新增智能指针。

## C++ 职责与所有权

`Widget final : Component` 使用类型 ID 12、执行顺序 110，直接存入 Node 的强引用组件数组。没有新增 NativeComponent 类。LOAD 确保 UITransform 依赖，ENABLE 登记管理器及原生通知，DISABLE 退出活动列表，销毁和脱离宿主释放通知登记。默认模式、ONCE 标记、启停时机和禁用期间的 ParentChanged 观察沿用 TS 行为。

Director 拥有一个 WidgetManager。管理器在指定初始化位置安装 AFTER_UPDATE 和 AFTER_SCENE_LAUNCH 原生监听器；重复安装幂等，shutdown 解除监听和清空活动列表。它保留原有深度优先收集、按需重建和共享迭代游标。遍历中的组件拥有显式引用；移除当前元素修正游标。同步布局回调可以销毁当前 Widget 或重入对齐。W1 尚未接入前端；W2 已由 JSB 在原 INIT 回调位置安装原生监听，Native Director 配置不再登记 TS refreshScene。

Widget 的显式 target 通过私有的零类型 Component 登记借用 Node 的生命周期通知，不保有 target Node，避免“祖先拥有子节点，子节点的 Widget 又拥有祖先”的引用环。Node 销毁自动解除该登记。W2 的属性监听绑定 Node 事件表，替换 UITransform 后继续接收同一节点的信号；保留只在登记时已有 UITransform 的目标上安装目标监听的规则。管理器的活动数组只保有 Widget，Widget 不反向保有宿主 Node。跨同步回调所需的 Node、布局和组件临时保活使用成对 addRef/release。

Node 新增独立的原生变换监听计数。Widget 的原生监听无需依赖脚本事件掩码；脚本 on/off 不会关闭原生观察。没有原生消费者时继续使用既有条件。新增字段位于共享内存前缀之后。保留既有 C++ 变换通知和脚本缓存更新顺序；没有为 Widget 改动所有 Node setter 的回调可见值。

无 VM 测试暴露并修复了两个所有权边界：仅由旧父数组拥有的 Node 在 reparent 移除和插入之间必须保活；立即销毁的 Node 也必须活到 DESTROYED 标记提交完成。重挂接同时保活旧、新父节点，异常退出释放临时引用，栈上零引用对象仍由调用者管理。原生 EventTarget 的 off/offAll 在同类型派发期间先取消监听，最外层派发退出后再回收监听器；嵌套派发立即跳过被取消者，异常退出也恢复派发深度。这样布局回调可以销毁当前 Widget，并安全解除其原生通知。

## 对齐行为与验证口径

C++ 接管边缘/中心对齐、百分比偏移、双边拉伸、原尺寸恢复、负/零缩放、跨层 target 逆变换、可见矩形及保持位置的偏移换算。保留现有竖直中心绝对值切换的不对称行为和共享临时坐标导致的重入行为，避免迁移时改变已有内容。

无 VM、无 GPU 的 `cc2d_widget_core` 链接真实 cocos_engine，覆盖生命周期、窗口通知、原生变换标脏、ONCE 重新启用、禁用期间重挂接、弱 target 失效、移除当前元素、原生事件取消/重入/异常，以及管理器钩子顺序和销毁。数值矩阵为 3 种 target × 64 种标志 × 6 种缩放，共 1,152 组。

`compare-widget-core.cjs` 执行仓库中原样取得的 TS Widget 类和 WidgetManager.align 函数，去除宿主导入与装饰器，替换存储/服务适配。逐项比对原生位置、布局尺寸、未舍入的 lastPos/lastSize。原生位置适配包含现有 Node::setPositionInternal 的 float32 存储及 approxEquals 去重；TS 脚本缓存仍保留双精度值，不把两者混为一项。本批矩阵输入来自原生 float32 数据；高精度 JS 输入、脚本变换视图及对齐期间回调可见值必须在 JSB 阶段另行验收。

复现核心测试：先在配置好的 MSVC Release 终端构建 `native/tests/2d-poc/native/out-release2` 中的 `cc2d_widget_core`，将可执行文件输出保存至日志，再执行：

```powershell
node native/tests/2d-poc/compare-widget-core.cjs <native-unit.log> <parity.json>
```

## 分批门禁

| 批次 | 内容 | 门禁 |
| --- | --- | --- |
| W1 · C++ 对象模型，已验收 | Component 派生类、管理器、对齐、原生通知和所有权修复 | 无 VM 测试与 1,152 组实际 TS 算法比对；Windows 三配置绘制、场景驱动、变换缓存和发布回退；该批未移除 TS Widget |
| W2 · JSB 实例与管理器切换，已验收 | 具体 Widget 直接绑定；新增 widget.jsb.ts，仅适配属性、元数据、序列化和原型；恢复字段使用原始存储入口，公开 setter 保持转换语义；管理器在原 init 插入点切换为 C++ | 脚本不可派生 Native Widget；构造/addComponent/恢复/克隆身份一致；高精度输入、脚本变换缓存、布局/变换回调时序、异常、重入、GC、两次 VM；默认组件 ON/Director OFF 及 OFF/OFF 保留原路径 |
| W3 · 原生操作与整帧复测 | 原生夹具创建和连续修改 Widget，驱动启停、窗口参数、目标替换及销毁；删除对应 TS 自动帧监听 | 纯原生 Widget 操作区间实际 JS 执行为零；有用户监听器时只交付应有回调；同包像素/回退及稳态帧执行清单复测；未迁移的输入仍计入整帧 |

窗口和设计分辨率职责不以直接调用 setVisibleRect/onResized 代替迁移。W2 可以在现有 JSB 窗口通知处适配，W3 及整帧输入阶段还须把真实平台尺寸变化接入原生服务，检查 Canvas、Camera、Widget 的先后关系。此前不得声明平台窗口路径零 JS。

第一批验收和准确支持范围保存于 [Widget C++ 验收记录](acceptance/native-2d-20261126/native-widget-core.json)。整帧目标仍受 [主计划](native-frame-runtime-plan.md) 的零执行门禁约束，Native Director 默认开关保持关闭。

W1 已通过上述核心测试，1,152 组位置、尺寸及未舍入结果的最大相对误差为 0。Windows Component/Director 的 ON/ON、OFF/OFF、ON/OFF 三配置绘制及适用的两次 VM 通过；原生驱动、变换缓存精度/回调时序/克隆/GC、原生事件单测及 2D 冒烟通过。未启用诊断计数的普通 Release ON → OFF → ON 发布回退通过。SWIG 忽略原生监听计数方法，生成注册表检查确认未向脚本导出这些内部接口。

最终包的空场景仍为 ON 每帧 2 次 API 进入、19 次脚本函数调用，OFF 为 1 次进入、54 次调用；各采集 60 帧和后续 10 帧，gap 为零。这仅证明第一批未改变已有前端路径，不是 Widget 原生操作或性能改善的签收。验收聚合可复现为：

```powershell
node native/tests/2d-poc/verify-widget-core.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261126/native-widget-core.json
```

## W2 的绑定与事件顺序

`widget.jsb.ts` 在原 Widget 声明的装饰器位置消费一次适配器，将导出的类替换为 n2d.Widget，并把原型连接到公共 Component。原声明继续提供 AlignMode、序列化字段及 requireComponent 等元数据。薄壳不创建第二个 Component，不保留 TS 生命周期或对齐方法。V8 构造边界、addComponent 和类注册共同拒绝脚本派生；生成的原始属性方法保存在私有 backend，公开原型只保留组件 API。

偏移、模式、对齐开关委托 C++。`_isAbs...` 和 `_target` 等恢复字段使用不执行单位转换/事件登记的原始入口；公开属性继续执行相应转换与登记。Prefab 在失活状态反序列化并克隆，激活后拉伸，取消拉伸恢复原宽度。`_lastPos` 和 `_lastSize` 保持 Vec3/Size 类型和引用身份，共享独立的双精度原生存储；存储以显式原子引用计数保活，视图不会反向保活 Widget。保留视图、回收独立组件及两次 VM 已验证。

对齐读取已经存在的 Node 双精度脚本视图，包括祖先的位移和缩放；纯 C++ 节点继续读取原生值。对齐写回时先发布脚本视图，再以原 JS setter 的方式更新 float 变换及其事件。保留 float 近似去重与双精度视图之间的区别，普通 C++ Node setter 的既有回调缓存时序不变。真实播放器的 1,152 组结果、跨层高精度 target 和回调内读取值，与迁移前 Native Director 的 TS Widget 逐项一致。

W1 的 LayoutChanged 提前观察不能用于最终绑定：先注册的用户尺寸回调可能禁用 Widget，从而取消它本次标脏；提前标脏会改变重新启用后的布局。W2 改用与脚本相同的 RuntimeEventTarget。Node 在 C++ 中按需、幂等安装变换及父变化信号路由，UITransform 向 C++ 节点表交付尺寸/锚点，再按旧配置决定是否调用旧薄壳；无 VM 的 Widget 也能接收这些信号。Widget 的登记、取消、重挂接后的重新登记及监听顺序均在同一表中完成。

测试覆盖目标尺寸/变换、自身尺寸/锚点的先注册回调禁用 Widget、targetOff(widget)、显式 target 在 reparent 后的重新登记，以及脚本手工发射父变化事件时的 oldParent。JSB 在保留原脚本参数身份的同时，为 C++ 监听者适配基本类型和 Node 参数。targetOff 可同时移除 Widget 的脚本监听和原生订阅；旧 Native Director 包仍使用原三参数桥接约定。直接对齐期间的异常用例对照迁移前的 Native 节点事件配置，保留同一错误对象的报告方式；不把该结果扩展到使用不同异常边界的旧事件配置。

`widget-manager.jsb.ts` 替换原对象的 init 与查询/操作入口。Native 的 UI 聚合模块仅改走这个管理器适配文件，公开导出清单保持相同。设计分辨率、canvas-resize 和 window-resize 目前仍由现有 View/screenAdapter 通知薄壳同步可见矩形；它们未被声明为原生平台服务。W3 继续验证原生操作及真实窗口链路。

## W2 验收

Windows Release 三配置与迁移前对应配置分别对照。Native Widget 两次 VM 的结果一致，OFF/OFF 和组件 ON/Director OFF 保持原 TS Widget 行为；原始恢复字段、精度、回调顺序、窗口设计分辨率、共享视图 GC 和像素回归通过。原生节点事件、变换缓存、帧驱动、无 VM 核心、2D 冒烟、TypeScript、11 套/54 项 Jest 及 HTML5 构建通过。普通 Release ON → OFF → ON 同包发布回退通过。Web Widget/管理器源码未改动。

60 个稳态帧及后续 10 帧的 Native 采样均为 **1 次 API 进入、12 次实际 JS 调用**，gap 为零；执行清单没有 Widget/refreshScene。此前为 2 次进入、19 次调用。OFF 仍为 1 次进入、54 次调用。剩余 TS 输入必须继续迁移，此数据不构成整帧零 JS 或性能验收，也不替代 C++ 起源 Widget 操作区间的执行观测。

详见 [W2 验收记录](acceptance/native-2d-20261127/native-widget-binding.json)。复现聚合校验：

```powershell
node native/tests/2d-poc/verify-widget-binding.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261127/native-widget-binding.json
```

## W3 首批：原生操作清单与激活公开信号

本批不签收完整 W3。测试宿主直接创建 C++ 节点和 Widget，依次驱动 13 种操作，检查原生坐标、组件数量、活动列表、父节点和场景所有权；每种操作前后在 C++ 中采集 V8 precise coverage。记录两次进程内 VM，结果一致。产品没有新增测试导出，测试应用以专用 CMake 宏编译探针。

API 进入计数器在 before 检查点之后安装、after 检查点之前移除。外层观测窗口包含 Inspector 和结果对象构造，不能作为运行时回桥次数；记录同时保留它以说明差别。旧参考探针只有这个外层计数，因此只对照它的实际函数执行和原生结果，不从外层计数推算旧运行时 API 次数。precise coverage 数据只用于执行观测，不用于性能结论。

| C++ 操作 | 当前 API 进入 | 当前实际 JS 调用 | 判定 |
| --- | ---: | ---: | --- |
| 创建整棵节点树和 Widget | 17 | 140 | 未通过：子节点同步强制创建 Node 薄壳并执行构造/层级适配 |
| 激活节点树 | 4 | 56 | 未通过：四个节点的事件处理器启用、遮罩/输入顺序及渲染标脏仍经 TS |
| 修改偏移 | 0 | 0 | 该操作区间通过 |
| 修改父节点尺寸 | 0 | 0 | 该操作区间通过 |
| 修改缩放及锚点 | 0 | 0 | 该操作区间通过 |
| 禁用 Widget 并修改节点 | 0 | 0 | 该操作区间通过 |
| 重新启用 Widget | 0 | 0 | 该操作区间通过 |
| 重挂节点 | 4 | 19 | 未通过：children、父引用、输入遮罩缓存等同步仍经 TS |
| 更换合法祖先 target | 0 | 0 | 该操作区间通过 |
| C++ 标记窗口模式脏状态并对齐 | 0 | 0 | 该操作区间通过；不是平台窗口通知验收 |
| ONCE 及重新启用 | 0 | 0 | 该操作区间通过 |
| 销毁没有脚本包装对象的 Widget | 0 | 0 | 该操作区间通过；不扩展到任意已包装组件 |
| 销毁整棵节点树 | 9 | 90 | 未通过：Node 薄壳、事件处理器和字段清理仍经 TS |

由 NodeActivator 在原 postActivate 位置直接向 C++ 节点表派发 active-changed；Node 的 ActiveNode 通知直接派发 active-in-hierarchy-changed。Native Director 绑定不再登记 `_onActiveNode` 转发；薄壳以能力标记决定是否跳过 `_onPostActivated` 的公开事件部分。原 TS 输入同步仍保留，未将它当作可忽略的用户回调。旧能力包、组件默认配置及全 OFF 继续原有薄壳路径。

同一激活操作的实际 JS 调用从 66 次降至 56 次，坐标、激活状态、参数身份/五参数约定、once、父子事件及用户 ScriptComponent 启停顺序与旧实现一致。C++ 无 VM 用例另验证事件顺序与不变值去重；节点事件处理器只保活已有引用的节点，避免派发将零引用、调用者所有的栈对象删除。这个内部通知入口未通过 SWIG 导出。

创建、激活、重挂与整树销毁是下一批的实际依赖，不能仅移除对应 TS 函数：必须一起接管 Node 包装对象/children/scene/父引用的所有权同步，以及指针输入的启用状态、遮罩和排序缓存，保留脚本字段、数组身份、GC 与回调顺序。整树销毁还需要原生事件清理和薄壳失效，不得为销毁纯原生对象创建包装对象。真实平台尺寸变化仍按整帧输入/窗口服务计划迁移。

三配置绘制及适用的两次 VM、Widget 行为、节点事件、帧驱动、无 VM 核心、2D 冒烟、TypeScript、11 套/54 项 Jest、HTML5 和普通 Release ON → OFF → ON 回退通过。空场景仍为 1 次 API 进入、12 次实际 JS 调用，整帧门禁保持未通过。详见[W3 首批记录](acceptance/native-2d-20261127/native-widget-operations-inventory.json)。

```powershell
node native/tests/2d-poc/run-widget-native-operations.cjs <diagnostic-player.exe> <exported-data> <operations.json>
node native/tests/2d-poc/verify-widget-operations-inventory.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261127/native-widget-operations-inventory.json
```

## W3 第二批：节点激活与输入状态

C++ `NodeEventProcessor` 持有输入启用状态；`Node::pauseSystemEvents/resumeSystemEvents` 执行递归切换，保持父状态未变时立即返回、不继续递归的行为。公开 active-changed 仍先于该节点的输入恢复，子节点 postActivate 仍先于父节点，ScriptComponent 启用阶段仍在整个访问批次之后执行。Native Director 的 JSB 激活连接不再调用 `_onPostActivated`；C++ 在相同位置完成输入恢复、TRS 失效及 UIRenderer 脏队列登记。原生渲染器重建自己的数据，不创建旧 TS renderData。

输入顺序版本在原生启停、重挂、兄弟顺序及组件数组变化时失效；激活时即使输入状态已被用户回调改成目标值也会失效。Native 专用 `2d/event/index.jsb.ts` 使现有指针分发器按需读取此版本，保留原有排序和事件消费流程。没有把 MARK_LIST_DIRTY 回调延迟到测量区间之外，也未把指针分发认作用户脚本：该部分仍是待迁移、计入整帧的 TS 引擎工作。Web 文件保持原实现。

Native UITransform 的命中测试已经直接遍历当前 C++ 父链，读取 Mask 的启用状态；因此激活和重挂不再执行 TS 的 `_attachMask/reattach` 缓存重建。JSB 的 `eventProcessor.maskList` 只在脚本查询时生成版本化快照，保留节点深度和组件包装身份；它不参与运行时命中测试。旧 Native Mask 薄壳没有登记 TS `_maskComp`，该历史字段为 null；本批查询视图补足此信息，不把它当作旧平台输入缓存一致性的证据。无 VM 用例覆盖 Mask 禁用、节点重挂及 Mask 销毁后的实际命中结果。

同一份新 JS 包对照上一批播放器和本批播放器，结果如下。实际 JS 使用 V8 precise coverage，API 计数只覆盖 C++ 操作体，均在两次 VM 中复现；这些诊断结果不作为性能计时。

| 原生操作 | API 进入：之前 → 本批 | 实际 JS 调用：之前 → 本批 | 状态 |
| --- | --- | --- | --- |
| 创建节点树与 Widget | 17 → 13 | 144 → 124 | 未通过 |
| 激活整树 | 4 → 0 | 56 → 0 | 区间通过 |
| 修改偏移、目标尺寸、缩放/锚点 | 各 0 → 0 | 各 0 → 0 | 区间通过 |
| 禁用、启用、替换目标、窗口参数通知、ONCE、销毁组件 | 各 0 → 0 | 各 0 → 0 | 区间通过 |
| 重挂接节点 | 4 → 3 | 19 → 14 | 未通过 |
| 销毁整树 | 9 → 9 | 90 → 94 | 未通过，保留新增查询视图的析构调用成本 |

同包基线包含新增薄壳构造函数，创建调用数与上一份历史包的 140 不同；不能跨包直接相减。激活的公开参数/once/父子信号及 ScriptComponent 启停轨迹保持一致。输入回归通过真实指针分发器验证递归暂停、独立恢复、父状态不变时停止递归、兄弟排序变化，以及公开激活回调先恢复再递归暂停子树的行为。它替换命中处理钩子以隔离排序与资格检查；实际命中另由 C++ 无 VM 用例验证。

本批支持范围仍为 Windows MSVC x64/V8 Release 的显式 Native Director 配置。三配置绘制、Widget 对照、节点事件/变换、帧驱动、1,152 组对齐、TypeScript、11 套/54 项 Jest、HTML5、两次 VM 与普通 Release 回退的结果见[本批验收记录](acceptance/native-2d-20261127/native-node-input-state.json)。空场景 60 个稳态帧和后续 10 帧仍为 1 次 API 进入、12 次实际 JS 调用，帧间零执行。

W3 仍未签收。下一批接管 Node 包装、children/scene/父引用同步和销毁清理；之后继续指针事件的原生注册、排序、命中及派发和真实窗口尺寸通知。创建、重挂、整树销毁以及实际平台输入/窗口操作不能因本批激活零执行而豁免。

```powershell
node native/tests/2d-poc/run-widget-native-operations.cjs <diagnostic-player.exe> <exported-data> <operations.json>
node native/tests/2d-poc/verify-node-input-state.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261127/native-node-input-state.json
```

## W3 第三批：Node 原生薄壳与层级同步

`jsb_node_shell` 在 Native Director 配置中接管原生创建的 Node/Scene 包装初始化。通用 native_ptr_to_seval 在已建立 native private data 和指针映射后调用该类专用初始化器，其他类型和配置继续原来的构造路径。原生节点仍只有一个 C++ Node；包装对象不创建第二个 TS Node。绑定初始化默认字段与层级镜像，不执行 TS `_ctor`，也不实现序列化或反序列化。

C++ 先发布节点私有的真实 JS children 数组，再递归暴露已有 C++ 父子关系，避免首次暴露父子相互引用时重复包装。公开 children 与内部 `_children` 访问同一个数组；TS 恢复字段的赋值可替换该视图，原 `_setChildren` 仍在恢复提交点写入 C++。ChildAdded/Removed、Reattach、SceneUpdated 和兄弟顺序同步直接更新镜像，在更新后向原生节点事件表交付公开通知。没有用快照替代已被用户保留的实时数组，也没有改成 Proxy。

镜像以 V8 私有字段和节点的父/场景引用形成可追踪的 JS 对象图，C++ 指针映射保持弱语义；没有新增全局节点强根或智能指针。销毁释放镜像自身引用，外部保留的旧数组仍保持原对象。无需为默认排序通知执行 TS；若用户覆盖了输入处理器的 onUpdatingSiblingIndex，仍按原位置交付该方法并保留异常身份。只读或被冻结的子数组更新失败时报告 TypeError，不使 C++ 运行时中止。

原生创建的包装对象按需初始化数学值视图、共享 flags 缓冲区、NodeUIProperties 和脚本输入处理器，使用与脚本构造路径相同的 `initializeNodeRuntimeViews`。这些适配不参与默认 C++ 层级操作；脚本首次访问时仍取得实际原生变换值和原有 Vec3/Quat 类型。ScriptComponent 与 Native Component 的挂载数组、继承限制及生命周期职责不变，Web 产品文件未修改。

同步激活监听可能移除节点的最后一个父所有者。Node.setActive 和 NodeActivator 在原有调用范围内显式配对引用计数，保护访问批次和后续层级通知；零引用的栈/内部节点继续由调用者负责。无 VM 用例验证最后一个父引用被回调移除后安全释放。

同一个新 JS 包对照上一批 `a6f14afc81` 播放器，两个 VM 中均得到以下结果；计数区间只覆盖 C++ 操作体。

| 原生操作 | API 进入：之前 → 本批 | 实际 JS：之前 → 本批 | 状态 |
| --- | --- | --- | --- |
| 创建节点树与 Widget | 13 → 0 | 128 → 0 | 区间通过 |
| 重挂接节点 | 3 → 0 | 14 → 0 | 区间通过 |
| 激活及其余九种已通过操作 | 各 0 → 0 | 各 0 → 0 | 区间通过 |
| 销毁整树 | 9 → 8 | 94 → 184 | 未通过 |

创建基线包含本批提取的公共视图初始化函数，不能与上一份旧 JS 包的 124 直接比较。销毁增加来自旧 TS 清理访问尚未初始化的惰性字段；必须迁移清理职责并消除这条初始化路径，不能只以 API 进入数下降签收。本批数据用于执行诊断，不代表性能计时。

新增原生宿主用例在每个 VM 中创建并回收七个带析构计数的 C++ Node，验证 retained children 数组、子节点回调的参数身份及更新顺序、父链脚本属性保活、数学视图和克隆、冻结数组失败，以及无 ScriptComponent 的孤立 JS/Native 节点环可被回收。另暴露已经由 C++ load 的 Scene，验证 Node/Scene 类型、父/scene 引用、globals 身份和最终包装对象回收。该 Scene 用例没有宣称场景加载区间零 JS，也未证明 RenderScene 全部资源已销毁；孤立树用例不覆盖 ScriptComponent 的循环引用，后续须分别审计。

三配置绘制、Widget 行为与 1,152 组对齐、节点事件/变换、帧驱动、原生无 VM、TypeScript、11 套/54 项 Jest、HTML5、两次 VM、上一批 JS 包兼容及普通 Release ON → OFF → ON 回退见[本批验收](acceptance/native-2d-20261127/native-node-shell.json)。空场景 60 个稳态帧和后续 10 帧仍为每帧 1 次 API 进入、12 次实际 JS，帧间零执行。

本检查点未签收 W3 整体。Node 和事件处理器销毁、包装清理、指针分发及真实窗口通知在当时仍有独立验收项。用户组件的销毁回调与所有权环仅保留为当时的观察范围。

```powershell
node native/tests/2d-poc/verify-node-shell.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261127/native-node-shell.json
```

## W3 第四批：Node 默认销毁与字段释放

C++ Node 在原位置派发 node-destroyed，然后执行输入清理、子树销毁、组件销毁和薄壳释放。无 VM 也走相同的节点级联和已加载组件 onDestroy，不依赖 JSB 安装的延迟销毁适配器。纯物理引用回收单独释放资源与定时器，不在已经断开的组件上调用用户生命周期。原始指针保有、移除和释放继续显式配对；不新增智能指针。

默认薄壳清理移到绑定 C++。先失效恢复中的组件列表和组件快照，再交付用户 destruct，最后执行字段释放。状态保存在节点 V8 私有字段内，替代该配置的两份 TS WeakMap，不新增全局节点强根。字段规则按实际构造函数缓存，保留 string 清空、object/function 置 null、number/boolean 保留、跳过 `_id` 及已有构造函数缓存的语义；显式 `__destruct__` 和实例/原型清理覆盖仍按原顺序交付。规则只用于析构，不实现或接管序列化。

默认运行时访问器通过身份和每节点登记的访问器描述识别，不读取惰性字段来判断类型，也不执行默认数学视图 setter。已经持有的 Vec3/Quat 视图继续保持身份和值；未访问的数学视图在需要时只补充数学适配。自定义 getter、setter 和清理钩子仍可执行并保留错误对象身份。元数据查询和字段赋值使用直接描述符操作，避免 V8 通用 Set/Has 的内建进入；宿主另记录六种原始对象操作以校准 API 计数。普通数据对象的 Set 也可产生一次 API 进入，原始 Get 又可能执行 getter 而未触发该计数，故仍必须独立验证执行级 coverage。

销毁清理并未假定“脚本输入处理器存在就必须执行 TS”。没有实际指针登记或进行中触摸时，C++ 直接清空事件表、更新输入顺序版本并释放悬停引用；悬停引用已移到绑定 C++，Native 专用鼠标适配保持原进入/离开顺序，Web 原处理器不变。若存在实际注册的鼠标/触摸处理或进行中的触摸，当前仍交付原输入清理适配，以保持注销、清除本节点监听和向祖先派发取消事件的顺序。这仍是待迁移的引擎工作，不属于已签收的零执行输入路径。

默认原生析构同时清除弱父引用，避免销毁后保留危险父指针。活动事件派发仅在销毁发生时保有所需祖先快照：捕获和目标回调完成后仍按实时父链确定冒泡路径，已销毁节点上被清掉的父链通过该次派发快照补足。无 VM 用例覆盖祖先连同目标被销毁后继续向幸存祖先冒泡；真实播放器继续验证既有捕获快照与冒泡顺序。兄弟重排还保护临时移出父数组的节点及父对象，并恢复上一批遗漏的 setSiblingIndex 用户排序通知；对照更早 `a6f14afc81` 的结果一致。

同一新 JS 包在 `20e027b2f7` 与本批播放器上各运行两次 VM：前十二种操作继续保持零 API 进入、零实际 JS；整树销毁由 8 次 API 进入、188 次实际 JS 降为两个计数均零。新包提取了数学视图初始化函数，因此该同包基线为 188，不能与上一份旧包的 184 直接相减。宿主测量区间排除了结果构造、Inspector 观测和后续功能用例，不把清理推迟到区间之外。

用户字段类别、数字键、构造函数缓存、自定义访问器/清理顺序、清理异常身份、保留的数学视图、触摸开始 → 节点销毁通知 → 祖先取消 → ScriptComponent.onDestroy，以及悬停引用释放，与上一批和更早实现对照。旧能力的 JS 包保留其原清理路径，新包在旧播放器上也保留兼容分支。三配置绘制、1,152 组对齐、节点事件/变换、帧驱动、两次 VM、无 VM、TypeScript、11 套/54 项 Jest、HTML5 及普通 Release 回退见[本批验收](acceptance/native-2d-20261127/native-node-cleanup.json)。空场景 60 个稳态帧与后续 10 帧仍为每帧 1 次 API 进入、12 次实际 JS，帧间零执行。

该检查点通过了 13 个原生 Widget 操作区间。签收当时未覆盖实际指针登记及触摸取消、已访问组件的包装清理、真实窗口尺寸、Scene／RenderScene 资源释放及其余平台。用户组件所有权环保留为历史记录，当前 Widget 验收随纯内置发布矩阵执行。

```powershell
node native/tests/2d-poc/verify-node-cleanup.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261127/native-node-cleanup.json
```
