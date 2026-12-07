# R0：C++ 所有权、RTTI 与异常使用审计

**历史归档。** 下文保留对应提交、配置、实现和实测结果。文中的未完成项和后续顺序均为对应检查点的记录。现行 Native 工作见[R7 退场清单](native-binding-convergence-plan.md#r7-c-与-jsb-过渡文件退场清单)及[R8 纯内置发布验收](native-binding-convergence-plan.md#r8-纯内置发布验收)。

**原始版本统一（2026-12-02）。** 本文及其后续实施、约束/越界对比统一以 `d0a2554f5` 为原始版本，遵守[总计划的对比口径](native-binding-convergence-plan.md#原始版本与对比口径2026-12-02-统一)。原文阶段、审计快照、实际被测与签收提交保留真实值，不作为其他原始版本；后续执行以总计划当前约束为准。

本计划仅对 `d0a2554f5` 后新增的 C++ 代码禁用 RTTI 和 C++ 异常，原始代码沿用既有实现与编译选项。各阶段按[新增代码的验收口径](native-binding-convergence-plan.md#新增代码的语言约束)核对差分。

2026-12-01，被审计源码快照 `b27d5b9733`。用户恢复实施后，先交付本清单及替代方案；本批未修改运行时、JSB 薄壳或 Web 实现。对应[实施总计划](native-binding-convergence-plan.md) R0 的所有权与语言约束子项，不代表整个 R0 或 R1/R2 已验收。

## 最新约束与审计口径

- Node 组件数组目标为 `ccstd::vector<cc::IntrusivePtr<Component>>`，Component 反向 Node 指针不保有节点。
- RefCounted 子类优先用 IntrusivePtr 管理引用计数，不使用 shared_ptr，包括加自定义 deleter 的二次包装。
- **已取消标准库智能指针的全面禁令。** 非 RefCounted 的独占、共享、弱关联按真实所有权选择 unique_ptr/shared_ptr/weak_ptr。下面的标准库指针统计是用途清单，不是违规数量或全部待替换数量。
- 仅禁止 `d0a2554f5` 后新增的 C++ 实现引入 RTTI 或 C++ Exception。下列 T1–T9、E1–E9 是全量候选清单；先核对来源，表内迁移方案仅适用于新增部分。JS 异常继续保留原值，通过后端无关任务结果传播；不把 JS 异常变成 C++ throw，也不统一改成字符串。
- Web 沿用原实现。C++ 提供对象及运行时操作，JSB 负责序列化和组装。现行支持范围以[总计划](native-binding-convergence-plan.md#最终目标与当前基线)为准。

复查命令：`node native/tests/2d-poc/audit-r0-cpp-constraints.cjs`。输出[逐文件、逐行候选清单](acceptance/native-r0-20261201/cpp-constraints-inventory.json)，包含源码哈希、分类、命中词及原行。[扫描工具](../native/tests/2d-poc/audit-r0-cpp-constraints.cjs)只读源码并写报告，不构建、不删除 PoC 产物。

扫描 Git 跟踪的 native C/C++/SWIG 源文件，另读取工作区已有 `native/build/generated/cocos/bindings/auto` 的34个 h/cpp；合计2,607个文件、356个文件包含候选。注释、普通/原始字符串已遮蔽，NativeNodeRuntime 内嵌 JS 的 try/catch 不计为 C++ Exception；Objective-C 的 @try/@catch 单独分类。所有预处理分支保留，未展开宏、模板或递归外部 include，未解析别名和实际继承，因此计数不等于生效路径数、实际实例数或编译结论。

| 范围 | RTTI 候选／文件 | C++ 异常候选／文件 | 标准库智能指针候选／文件 | IntrusivePtr 出现／文件 |
| --- | --- | --- | --- | --- |
| 引擎（含平台、渲染、扩展） | 115／36 | 195／32 | 408／128 | 518／131 |
| 通用脚本包装 | 1／1 | 0 | 12／1 | 10／1 |
| 具体脚本后端适配 | 14／6 | 0 | 61／15 | 6／3 |
| manual、sebind 等绑定 | 40／7 | 21／4 | 63／9 | 5／1 |
| 测试 | 10／5 | 76／10 | 31／4 | 88／3 |
| 工具／生成配置范围 | 5／3 | 0 | 0 | 16／1 |
| 已识别内嵌第三方 | 4／2 | 6／3 | 0 | 0 |
| 本地已有生成文件（来源未复验） | 0（直接词） | 0（直接词） | 13／3 | 54／4 |

另有 JavaScriptObjCBridge.mm 的2处 Objective-C 异常候选，不能当作 C++ EH 直接删除。内嵌第三方当前识别 DragonBones 库目录、TetGen 和 simulator 的 protobuf-lite；这是单列复核项，不是完整第三方依赖审计。外部仓库、子模块、未跟踪 SDK 及其他构建目录未纳入计数。

本地生成文件未重新生成，不能作为 R3 证据。即使生成 cpp 没有直接 typeid，它仍调用 `JSBClassType::registerClass/findClass` 等模板并包含 PrivateObject/转换器；必须检查实际展开与编译。新工具同样不能代替类型解析或所有权测试。

## IntrusivePtr 迁移清单与引用交接

[RefCounted](../native/cocos/base/RefCounted.h) 的计数初值为0；[Ptr.h](../native/cocos/base/Ptr.h) 的原始指针构造、reset 和复制都 addRef，移动不增计数，析构 release。不能根据 Ptr.h 的旧注释假设初始引用为1，也不能把 `IntrusivePtr(raw)` 当成 adopt。`Component::create<T>` 明确返回调用者拥有的一份引用；Node::addComponent 返回值则是借用结果。

| 编号／阶段 | 当前入口和所有权 | 迁移与替代方案 | 必须保持的行为 |
| --- | --- | --- | --- |
| O1／R2 | [Node.h](../native/cocos/core/scene-graph/Node.h) 的 `_components`、getComponents；getComponent 模板直接遍历裸指针 | 存储和内部只读访问改为 IntrusivePtr 数组；引用元素用 `.get()` 交付借用指针，不能依赖 `auto *` 推导自动适配 | 唯一数组、挂载顺序、包装身份与版本号；不导出新的内部存储 API |
| O2／R2 | [Node.cpp](../native/cocos/core/scene-graph/Node.cpp) attachComponent：push 裸指针后 addRef | 元素构造取得数组引用，删除对应 addRef；attach 的借用参数不能消费调用者引用 | 校验失败不挂载；onAttach/依赖根替换重入后仍核对实际挂载状态 |
| O3／R2 | Component::create + attachCreatedComponent：工厂先保有，末尾 release；catch 也 release | 明确工厂引用的接收/归还，使用作用域保活或受控引用交接；数组自己的引用另计 | 工厂失败、激活失败、自移除及 Canvas ensureRenderRoot 均不漏引用，不创建第二个对象 |
| O4／R2 | removeComponent 在回调后重新查找，再 erase，最后 release | **先以局部 IntrusivePtr 保活**，再交付失活/卸载；erase 释放数组份额，删除原数组 release；局部保活到全部收尾完成 | onDisable 自移除、onDetach、unmounted、UITransform 通知期间对象有效；移除只提交一次 |
| O5／R2 | clearOwnedComponents swap 裸数组；destroyOwnedComponents、notifyUITransformChanged、invalidateChildren 使用手工保活副本 | swap/副本改为 IntrusivePtr；去掉同一副本的手工 addRef/release；保留已有清理阶段次序 | GC/VM 清理不回脚本；逻辑销毁不受图外引用推迟，物理析构允许延后 |
| O6／R2 | [NodeActivator.cpp](../native/cocos/core/component/NodeActivator.cpp) Snapshot、Queue、Transition；[ComponentScheduler.cpp](../native/cocos/core/component/ComponentScheduler.cpp) Group、Deferred、当前调用的临时引用 | 激活快照/过渡保活优先 IntrusivePtr；区分注册引用和调用引用。调度器连续 Script 批次仍需借用 `Component **` 视图，不能把 IntrusivePtr 元素内存强转成指针数组 | 取消槽位、next 游标、generation/registration、稳定排序和逐批回调顺序；不额外每帧复制全部组件 |
| O7／R2、R5 | [NodeCloneContext](../native/cocos/core/scene-graph/NodeCloneContext.cpp) 的源图保活、目标分配账本、依赖数组、clearTargetTopology；[NodeCloneTopology](../native/cocos/core/scene-graph/NodeCloneTopology.cpp) 的替换事务 | owning 保活与借用映射分开；适配新数组类型；`retainClone` 当前会消费一份传入引用，不能直接再包 IntrusivePtr 增加一份后遗失旧引用 | 重用根、用户构造身份、失败回滚、源图自销毁、引用释放顺序与主错误优先级 |
| O8／R4 | [RichText.cpp](../native/cocos/2d/components/RichText.cpp) 触摸快照；RenderRoot2D、Canvas、Mask 遍历 getComponents | 保活快照优先 IntrusivePtr；传给脚本适配的裸指针列表为受该快照保护的借用视图；简单遍历显式解引用 | 触摸重入、段节点所有权、Canvas 隐式根去重、Mask 路径变化 |
| O9／R1、R3 | [jsb_scene_manual.cpp](../native/cocos/bindings/manual/jsb_scene_manual.cpp) 数组同步和激活快照；R0 基线时包装按 Native 引用数区分图内外根 | R3 移除这套根保护。转换经现有 se 映射返回包装，Native 快照持有范围仅覆盖转换 | 仍可达的包装身份、包装回收后的 Native 字段、可达环回收和 VM 重建 |
| O10／R2、R3 | component-model、node-clone-core、prefab-core、node-lifetime、native/main 等断言直接比较裸数组或推导元素指针 | 更新存储相关断言和夹具接入；保持原有生命周期轨迹、引用计数、失败和重入断言 | 挂入数组的 Component 必须来自受计数管理的对象；栈 Node 的既有非 owning 测试场景不能机械改成 owning IntrusivePtr<Node> |

R2 先完成 O1–O7 的一致迁移及所有直接调用方适配，不能让已启用的2D/绑定调用方留下编译断点；O8/O9 的后续职责拆分分别归 R4/R3。普通挂载一次只新增一份 Node 引用；快照、事务和包装是不同来源，不能因“已经在 Node 中”而删掉必要的临时保活。

## RTTI 清单与替代方案

逐处原行见 JSON 的 `rtti` 项；以下按调用语义归并，不能统一换成未检查的 static_cast。

| 编号／范围 | 当前用途与位置 | 替代方案／阶段 |
| --- | --- | --- |
| T1 组件/节点查询 | Node.h 的 getComponent/isNode；Node.cpp 的 Scene、UIRenderer、ScriptComponent 判断；Label、Sprite、Widget、RenderRoot2D 及 Director 的匹配 | R2 建立显式 Native 类型及基类元数据，区分 exact-type 与 is-a；ScriptComponent 已有 Kind 可用于受约束分类，但不能覆盖全部 Native 继承查询。保留 Sprite → UIRenderer → Component、Scene → Node 关系 |
| T2 克隆合法性 | Component::createCloneInstance、Node::createCloneInstance、NodeCloneContext 的 typeid 精确类型校验、脚本分类；Prefab 的 Node/Component 投影 | R2/R5 用注册工厂、明确的复制能力及类型校验；错误构造返回和未知派生类仍拒绝。现有 UI getTypeId 不是完整继承元数据，不能只比较现有编号就签收 |
| T3 Root 池与管线 | Root.h/cpp 的 type_index/typeid 池键、脚本池别名、getPipeline 和 Native/Deferred 管线转换 | R6 用显式模型/灯光类型与池注册键；用户池身份走抽象脚本类 ID；管线使用明确能力接口或种类。不能用 RTTI 名字哈希代替 type_index |
| T4 包装身份与保活 | NativeComponentOwnership、NativeNodeRuntime、jsb_scene_manual、jsb_pointer_dispatcher 的 dynamic_cast | R1/R3 复用同一 Native 元数据；业务类型分派移回核心，绑定只解析包装和用户任务。保活图不得复制业务类型状态 |
| T5 通用绑定类型注册 | [jsb_classtype.h](../native/cocos/bindings/manual/jsb_classtype.h) 按 `typeid(T)` 和 `typeid(*nativeObj)` 查注册类并缓存基类回退；PrivateObject::getName；V8/SM 的 SE_TYPE_NAME/get_type_name | R1/R3 用显式绑定类型记录、基类与转换函数；动态对象经基类返回仍找到最具体已注册包装。不用仅有静态 T 的 token 替代动态身份。诊断名来自注册元数据或编译期文本，不依赖 RTTI |
| T6 日志/容器基础设施 | RefCounted.cpp 的泄漏检测；Debug.cpp 使用 any.type + typeid 格式化；jsb_conversions 的模板错误消息；base/std/hash/hash.h 的 type_index 特化 | R1/R2 诊断改为明确类型名；日志采用标签值/类型化格式接口，移除对 any::type 的依赖；不需要的 type_index 特化从相关 include 闭包移出。Debug/泄漏检测只核对新增诊断逻辑，原始诊断实现沿用原配置 |
| T7 定时器/输入 | base/Scheduler.cpp 的 TimerTargetCallback 转换；PointerEventDispatcher 的 NodePointerProcessor 分类 | R6 用已有虚接口或显式 processor/timer kind，确认种类后转换；不改变派发顺序和重复注册规则 |
| T8 原生渲染 | NativeBuiltinUtils、NativeFactory、NativePipeline、NativeRenderGraph、NativeSceneCulling、details/JsbConversion、RenderWindow | R4/R6 沿现有灯光/管线枚举或明确虚接口查询；引用 dynamic_cast 的失败也改为显式结果。图中的 variant 访问使用已检查的分支，不能引入 bad_variant_access 路径 |
| T9 平台与可选模块 | BasePlatform::getInterface、Apple/OHOS/Android 等平台转换；DragonBones/Spine 支持层；simulator 的窗口/命令类型 | 保留基准平台接口及既有 RTTI；仅审计可选模块新增代码，不扩大本轮2D组件范围，也不宣称排除组件即可免除其公共头依赖。第三方库内部单列处理，不盲改 ABI |

**未知 C++ 派生类是待关闭设计点。** typeid 当前能识别“继承了基类实现却没有声明自身类型/复制能力”的对象；普通虚函数默认返回基类 ID 无法提供同等保证。R2 必须定义原生扩展注册和构造合同，并用未知派生类、错类型工厂返回、基类查询及根重定向验证；不能因删除 RTTI 而默默切片、按基类复制或接受错误实例。脚本类 ID 不承担 Native exact-type 校验。

## C++ Exception 清单与替代方案

| 编号／范围 | 当前保护的状态 | 替代方案／阶段 |
| --- | --- | --- |
| E1 Object/Component/Activator/Scheduler | Object.cpp 的销毁批次 catch 后继续；Component onDestroy 捕获、释放资源及卸载；NodeActivator 销毁失活与普通失活的不同规则；ComponentScheduler 单钩子失败日志及后续推进 | R1 定义失败状态与原始脚本错误句柄的归属，R2 以显式结果和作用域保活推进清理；分别保持“停止、记录继续、销毁期间继续”的原行为，保留 start 标志和注册顺序 |
| E2 Node 层级与挂载 | Node.cpp 多处 try/catch 保障父子变更、排序、组件创建、batch-created 回调后的 release | R2 正常返回路径的作用域引用/状态恢复；事件和用户任务返回结果。仅删除 catch 或仅将函数标为 noexcept 都不算替代 |
| E3 克隆/拓扑/Prefab | NodeCloneContext::retainClone、cloneWithAdapter；NodeCloneTopology 的源节点保活及替换回滚；Prefab.cpp 的缓存、快照、重入标记和结果引用；NativePrefabPlan、NativeNodeRuntime、jsb_scene_manual 的恢复事务 | R1/R2/R5 让事务明确持有输入/输出、适配器恢复和提交标记，失败走一个确定的清理出口；扩展现有 NodeCloneContext::Error，脚本原值由适配器保存。清理失败不得覆盖主错误；已重用根不能作为新建对象销毁 |
| E4 2D | RichText、Button、Toggle、ToggleContainer、UITransform、Widget、WidgetManager、GraphicsMesh 的临时引用、变更中标记或分配清理；Label::setFont 捕获 std::stof 解析失败 | R4 按函数使用 IntrusivePtr/栈作用域状态及显式返回；Label 改用无抛出解析，验证成功前缀、范围及失败时保留原字号等原语义；GraphicsMesh 可用非 RefCounted Chunk 的 unique_ptr 保护未提交分配。保持事件重入、资源回收与错误顺序 |
| E5 Root 与 RootObjectPool | 构造初始化、池 refill/shrink、slot 变更、对象创建、用户工厂失败和释放 | R6 区分工厂失败、用户回调失败、无效长度；结果状态与 scope cleanup 保证槽位、free 游标及临时引用一致；初始化可恢复失败在构造完成后显式报告 |
| E6 事件/输入 | EventTarget.h、RuntimeEventTarget.cpp 的派发深度、once/tombstone、interrupted；PointerEventDispatcher 与 NodePointerProcessor 的 processor/transform/hover 引用、触摸 claims、pending 列表清理 | R6 用结果状态及作用域收尾，保留失败后 interrupted 顺序与后续派发行为；不能改成失败时总清空或总继续 |
| E7 帧维护绑定 | jsb_frame_maintenance::shrinkNativePool 在 tryShrink 前 addRef、catch/返回路径 release，再将 INVALID_SIZE 转为 JS RangeError | R1/R6 用 IntrusivePtr 保活并处理明确 ShrinkResult；保留 RangeError 与回调原始异常的交付规则，后端内部处理 JS 捕获，不向 C++ 抛出 |
| E8 自定义渲染图 | FGDispatcherGraphs、LayoutGraphGraphs、RenderGraphGraphs、details/Map、LayoutGraphSerialization、NativeProgramLibrary 的越界、bad_variant_access、out_of_range 等 | R4/R6 调用前验证索引/variant/键；失败返回明确状态。若头文件来自生成器，应修改生成源并重生，不能只修一次产物；来源审计继续开放 |
| E9 平台/第三方/测试 | OpenHarmony NAPI_CPP_EXCEPTIONS 分支；Objective-C @catch；TetGen/protobuf；测试中 throw 注入失败 | 基准 NAPI、ObjC 和第三方保持原有异常处理与编译选项，已有 JS pending exception 语义沿用原协议。R2/R3 将核心夹具的 C++ throw 注入改为等价结果失败，真实 JS throw 用例继续保留 |

其中容器分配失败等不可恢复情况按引擎平台策略处理，不承诺 `-fno-exceptions` 后标准库会返回可恢复错误。需要可恢复的分配/边界操作必须有真实返回状态接口。std::function 的空调用、variant 的错误分支、容器 at 等隐含抛出也需要调用链审计；关键词扫描不能证明这些路径不存在。base/std/any.h 的 std/Boost any 分支与 any_cast、Debug.cpp 的 any::type 是已确认的间接依赖入口，需纳入 R1/R2 的 include 和模板实例化检查。

## 标准库智能指针用途清单与处置

完整文件/行号见 JSON 的 `std-smart-pointer` 项。当前不做统一替换，也不因“所属类继承 RefCounted”就判定其所有成员指针都必须改成 IntrusivePtr；应检查成员指向的实际类型。

| 用途与已核实入口 | 所有权判断及处置 |
| --- | --- |
| Node/Component 及跨回调保活 | RefCounted 对象，按 O1–O10 优先 IntrusivePtr；不引入 shared_ptr 计数域，也不以 shared_ptr 自定义 deleter 调用 release |
| [PrivateObject.h](../native/cocos/bindings/jswrapper/PrivateObject.h) | raw RefCounted 分支已创建 CCIntrusivePtrPrivateObject；shared_ptr_private_object 已有拒绝 RefCounted 的 static_assert。保留该分流，R1/R3 核对所有后端、converter 的入口和别名实例化，不删除非 RefCounted 包装用途 |
| Material.h/cpp、SubModel::SharedPassArray | `shared_ptr<vector<IntrusivePtr<Pass>>>`：共享的是普通容器，Pass 仍用 IntrusivePtr。可保留；同时保持 Material/SubModel 的容器共享、替换和包装身份 |
| FreeTypeFont::_allocator/_face；Label 字体绘制槽 context | GlyphAllocator、FTFace、CanvasRenderingContext2D 的独占生命周期；不因标准库类型而替换，复核构造失败与资源销毁即可 |
| Batcher2d::_rootNodes/_spriteMeshPages、RenderEntity::_staticOverflow | 独占 RootNodeEntry、SpriteMeshPage、RenderDrawInfo。保留 unique_ptr；RootNodeEntry 内的 Node 观察关系仍是弱关系，不能改成保有 Node |
| Root::_pipelineRuntime/_debugView | 独占 PipelineRuntime/DebugView，保留合适的 unique_ptr；移除 RTTI 时不能顺带改变管线/视图所有权 |
| GFXBuffer::_data、BufferAgent::_stagingBuffer 等 | 即使 Buffer 继承 RefCounted，成员指向的是 `uint8_t[]`，unique_ptr 数组可保留。不能机械按所属类替换 |
| NativePipelineTypes 的 ProgramLibrary/context/command、PmrUniquePtr | 普通对象共享或 PMR 独占；保留与实际分配器匹配的 deleter。别名不能脱离真实 pointee 判断，R6 核对扩展对象的继承及注销时机 |
| BaseEngine::Ptr、BaseEngine::SchedulerPtr、Application/OSInterface | 已核实 BaseEngine 采用 enable_shared_from_this；SchedulerPtr 指向 base/Scheduler.h 的 **cc::Scheduler final，未继承 RefCounted**。与 core::Scheduler : System : RefCounted 是两个类型，不能按同名误判。保留原模型，平台接口逐类核对 |
| V8/JSVM/NAPI 的 BackingStore、Inspector/coverage；se::Value 异步回调持有 | VM API 句柄/普通回调载荷，非 Component 引用计数。符合后端 API 的 shared_ptr 可保留；生命周期与 VM 清理、线程交付另验，不能泄漏到 Native 核心 |
| 下载、网络、物理事件、音频、线程池及其他平台 | 完整候选已记录；依 pointee、线程和回调关系逐类判断。不能按关键词认定违规，也不能将 RefCounted 对象转为 shared_ptr；本轮未完成这些模块所有类型的语义分类 |

R1/R3 需要以真实模板实例化/AST 核验 `shared_ptr<T>` 的 T、别名和工厂；源码扫描未证明全仓不存在 shared_ptr<RefCounted 子类>。已有拒绝规则是局部证据，不等于全局检查已通过。

## 编译与生成绑定门禁差距

| 已观察事实 | 必须补的证据 |
| --- | --- |
| native/cmake/predefine.cmake:185 在 Android 全局附加 `-frtti -fexceptions` | R1/R2 只对可单独编译的新增实现做定向禁用检查，并核对实际命令；不能将平台全局配置机械改掉后破坏未迁移模块 |
| 本地 native/build/CMakeCache.txt 记录 `/GR /EHsc`；cocos_engine.vcxproj 记录 RuntimeTypeInfo=true、ExceptionHandling=Sync | 这是旧工作区配置，来源/新鲜度未复验；已有 Windows 成功编译不能认证新禁令。报告保存相关行与文件哈希。R2/R3 记录新增实现的定向验证及原配置玩家的编译命令与结果 |
| spine-wasm 目标显式 `-fno-rtti -fno-exceptions`；gfx-wgpu 显式 `-fno-exceptions` | 只说明各目标配置，不能外推整个核心或 Native 发布 |
| scene.i 当前忽略 Node 组件增删/查询等内部方法；Component 公开继承与2D绑定需共同收口 | R3 用真实头文件/继承和共享 typemap，内部挂载/存储/ScriptComponent 不导出；用户 API 访问同一对象。不能直接全量取消 ignore |
| 本地 jsb_assets_auto.cpp 将 Material shared 容器写入生成签名，network/physics 也有合法用途；注册调用间接依赖 RTTI | 保留合适的非 RefCounted 智能指针签名，修注册/转换规则和实际约束，不手改生成 cpp。验证重生差分中的新增逻辑，并用原配置编译绑定 |

本批未运行编译、VM、渲染或性能队列，也未新建 build。验证范围是扫描工具语法、结果可重复性、抽样源码核对、文档链接与差分；新增实现仍需按基准验证，完整 Native 构建沿用原配置；原有 se/VM SDK 依赖不属于待隔离项。

## 接续顺序和未关闭项

1. 后续进展：R0 的 manual/脚本能力/工具链已补入[第二批审计](native-r0-script-boundary-audit.md)；候选补丁和当前源码的重建/执行采集见[第三批复核](native-r0-candidate-baseline-review.md)。旧队列差分、缓存释放观察变化、真实非 V8 及架构门禁未关闭，本清单不签收整个 R0。
2. R1 先确定结果/取消/清理优先级及句柄合同；通用包装类型注册的新增逻辑禁用 RTTI，保持 RefCounted/普通对象两套正确所有权分流。禁止用 V8 局部实现代替脚本抽象。
3. R2 一批完成 Node IntrusivePtr 存储、直接调用方适配、核心显式类型与失败清理；新增 C++ 代码禁用 RTTI/Exception，保留原有 se/Native 融合与共享缓冲区；按 2026-12-02 修订，不再要求核心不包含 VM SDK、不链接 VM 库。引用计数、未知派生类、错误工厂、自移除/重入、失败回滚、逻辑与物理销毁分别验证。
4. R3 再生绑定并在所选真实后端验证包装身份、公开继承/拒绝继承、原始异常、GC/VM 重启及混合组件轨迹。R3 按总计划核验绑定的 se 依赖。
5. R4–R6 按本清单归属扩展2D/Asset、Prefab/Scene、Root/事件/平台与渲染；各阶段仅核验新增 C++ 逻辑，完整引擎沿用正常构建配置。废弃、兼容、实验组件与 SpriteRenderer/ModelRenderer 继续排除。

历史验收保留原范围；本批没有重新签收完整 Windows 队列、性能、发布、SDK 指纹候选或跨后端支持。
