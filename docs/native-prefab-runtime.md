# Native Prefab 迁移

**原始版本统一（2026-12-02）。** 本文及其后续实施、约束/越界对比统一以 `d0a2554f5` 为原始版本，遵守[总计划的对比口径](native-binding-convergence-plan.md#原始版本与对比口径2026-12-02-统一)。原文阶段、审计快照、实际被测与签收提交保留真实值，不作为其他原始版本；后续执行以总计划当前约束为准。

本计划仅对 `d0a2554f5` 后新增的 C++ 代码禁用 RTTI 和 C++ 异常，原始代码沿用既有实现与编译选项。各阶段按[新增代码的验收口径](native-binding-convergence-plan.md#新增代码的语言约束)核对差分。

产品提交 `ee6d6c459d` 建立 `cc::Prefab : Asset` 的 C++ 对象和克隆事务。初始核心检查点尚未导出到脚本；后续公开绑定、缓存与嵌套进展及未关闭门禁见下文。

**现行发布范围（2026-12-07）。** JSB 继续负责受支持的内置 Prefab 的序列化、实例化编排和引用恢复。普通脚本可调用公开 Prefab 与对象 API。含用户自定义组件、未支持内置组件或用户组件事件绑定的图，在准备阶段报告失败并回滚。下文涉及用户组件、缓存中的脚本构造及混合图的记录保留历史范围。[纯内置发布验收](native-binding-convergence-plan.md#r8-纯内置发布验收)

## 2026-12-01 架构收口修订

后续按总计划执行。保留已有 C++ Prefab、Node 复制、缓存和专项结果。Native 专用 JSB 入口复用 TS 加载与反序列化，编排 Prefab 实例化、目标映射、嵌套展开、字段与引用恢复及准备回滚。按需要复用 C++ 创建、复制和缓存能力，经 SWIG 生成绑定写入未激活的 Native 对象图。运行时图与激活由 C++ 持有和提交。 [R5 组装与提交节点](native-binding-convergence-plan.md#r3r5-和-r6-的组装与提交交接)

下文“原生执行/零引擎 JS”只签收对应范围，不据此宣布完整状态权威或后端无关性。当前按 R0 清点职责/合同/后端，R1 完成脚本抽象，R2/R3 完成核心及基于 se 的生成绑定，R5 收口非空 Prefab/Scene 图。V8 manual 中的元数据遍历、函数分派和工具投影须拆解，不能靠扩充投影、源码指纹或简单将 v8 替换为 se 类型完成目标。

## 普通工具调用与冻结工具视图

十个已迁移算法接入普通调用：createNodeWithPrefab、generateTargetMap、getTarget、四个挂载/移除/属性覆盖函数、applyTargetOverrides、expandPrefabInstanceNode 和 expandNestedPrefabInstanceNode。C++ 在校验并标记原引擎函数之后，从已有私有调用数据生成实际 Native 函数；原生事件入口与普通函数调用复用同一算法和捕获状态。未知源码不生成对应替换，仍调用真实脚本函数，不以空操作代替回退。

Native 专用 utils 模块只增加初始化阶段的导出重绑元数据。独立 utils-bindings.jsb.ts 保存私有传输对象，Prefab JSB 仅提供该对象引用；没有新增玩家 API、内部类型导出、对象模型、智能指针或 C++ serialize/deserialize。Web utils.ts、共享 Prefab 实现及模块覆盖条件不改。该传输对象不出现在 cc、jsb 或 Prefab._utils 中。

重绑使构建器为内部模块命名空间生成 get <export> 脚本 getter。首轮函数体已 Native 化，但直接通过该对象取函数仍执行 getter；五份初版报告和原始日志保留。C++ 随后生成冻结工具投影，将这些 getter 替换为返回相同导出值的 Native getter，保留原型、属性描述符、getter 名称、函数名称/长度/构造原型和构造行为。Prefab._utils 现在是该投影，不再与内部 Rollup 命名空间为同一个对象；实际类与函数导出身份一致。其他内部模块命名空间的属性读取仍可能执行构建器 getter，不能将本轮签收扩大到全部模块入口。

与冻结 8d5567534a 播放器使用同一新 SDK 对照，两个 VM 的普通调用专项42、挂载/覆盖78、创建40、展开52、目标覆盖72个区间，共284个，完整结果/轨迹一致，引擎 JS 由284降至0。直接调用覆盖非空 Native Node/ScriptComponent 图、嵌套实例、目标映射、挂载/移除、动态 getter/方法/键转换、异常停止、重入及 GC；专项另覆盖 getTarget 的真实对象返回、空路径、Symbol、动态 localID、原始异常和 new 构造返回。冻结对象/描述符和函数形状与同 SDK 的原实现一致。

真实非 JIT SDK 的42个普通工具和40个创建区间也为零；非 JIT 创建与同 SDK 的旧播放器逐项比较，保留该分支特有的 clone 接收者轨迹，不与 JIT 轨迹混同。未知 map helper 的正校准保留40个脚本区间，结果一致；旧 SDK 的42个专项仍执行原函数体，函数形状和结果一致，其静态命名空间描述符按该 SDK 原状保留。OFF 各专项均执行脚本，普通 Release 验证相同结果。现有事件入口、onLoaded、组件视图、资源所有权与循环/VM 回归通过；deserialize 两个区间和废弃别名两个正校准区间继续保留脚本执行。

最终 ON、OFF、普通 Release 构建均实际退出0，TypeScript、双 SDK、clang-format 12.0.1 和局部栈检查通过。安装函数360字节、分派外层80字节、主体27,192字节；不据此签收完整调用栈或性能。[检查点证据](acceptance/native-2d-20261201/native-prefab-entrypoints.json)，复验：`node native/tests/2d-poc/verify-prefab-entrypoints.cjs`。直接调用运行器 `run-prefab-direct.cjs <player> <data> <output> ON|OFF <suite> [profile] [JIT]` 保留原夹具，只将指定事件/onLoaded 调用替换为普通工具调用，保存原夹具、注入文本和 main.js 哈希。

applyNodeAndComponentId、其余内部命名空间属性入口、targetMap/expanded 状态权威、完整 Prefab 图、Scene/SceneGlobals 和内部导出隐藏仍未完成。完整当前 Windows 队列仍以 1a53408485 为基线；七配置回退、启动稳定性、性能、其他平台与整帧发布门禁保持开放。

## 组件视图与默认元数据构造的原生执行

C++ 接管 Node.components 的公开只读视图、setter-only Node.id 和原始 Int32 siblingIndex 访问器。components 复用原有 WeakMap，按原始组件快照身份缓存冻结副本，保留动态 get/set、truthy 缓存命中，以及先选择 Object.freeze 再读取和调用 slice 的顺序。旧副本不随原数组修改，新快照生成新副本；严格 receiver、异常、函数名称/长度和属性描述符与原实现一致。siblingIndex 仅读写共享整数缓冲，不额外重排子节点。JSB 只增加 componentsView 引用元数据，旧 SDK 缺少该元数据时保留原 getter。

Prefab JSB 只补充已有 CompPrefabInfo 类引用。C++ 在安装阶段校验实际引擎构造器源码和来源，克隆时仅对同一构造器的零参数默认构造直接分配并写入 fileId，保留原型 setter、原始异常和代理/用户构造器调用。VM 清理和重新配置解除捕获；直接脚本 new CompPrefabInfo 仍执行脚本构造器。本轮没有新增公开类型/API、智能指针或 C++ 序列化，Web 实现不改。

以冻结 3795e3684b 播放器对照同一新版 SDK，两个 VM 共64个访问器/元数据区间结果、轨迹和描述符相同，引擎 JS 区间由60降至0。实际非 JIT SDK 也通过64个区间；修改默认构造器源码的正校准保留6个脚本区间。旧 SDK 下仍有32个组件 getter/元数据构造区间，结果一致。WeakMap 键和值构成的环在 GC 后回收，存活 Native 对象仍可访问，另有实际 Prefab 资源所有权、分离引用和循环对象两次 VM 验证。

52个嵌套展开区间、JIT/non-JIT 各40个创建区间均降为零引擎 JS；既有挂载78、目标72、C++ 实例化72和脚本实例化66个区间也全零，结果与上轮逐项一致。绑定专项30个区间仍有2个 deserialize 脚本区间，缓存专项66个仍有2个废弃别名正校准区间，不计作全零。普通 Release 验证相同结果；OFF 使用真实创建和展开夹具验证脚本回退，两个 JIT 配置各20个创建和26个展开区间均仍执行脚本。新的借用只读视图夹具限 Native API ON，OFF 本就公开原始数组，不强行对齐只读语义。

最终三种播放器构建均退出0；普通 Release 的原终态输出在上下文压缩时丢失，重新配置/增量构建至实际退出0后再暂存和复测。ON 批量进程句柄已过期，逐项 runner PASS、实际玩家退出0断言、原始日志和最终源码/播放器哈希保留。TypeScript、真实双 SDK、clang-format 12.0.1 通过；分派外层80字节、主体27,192字节、独立视图处理224字节、默认构造240字节，仅为局部栈诊断。[证据](acceptance/native-2d-20261201/native-prefab-views.json)，复验：`node native/tests/2d-poc/verify-prefab-views.cjs`。

以上只签收选定入口和夹具。全部工具公开入口、map/expanded 状态权威、完整 Prefab 图、Scene/SceneGlobals 与内部类型隐藏仍需推进；完整 Windows 队列仍以 1a53408485 为基线，七配置回退、启动稳定性、性能、其他平台和整帧发布门禁保持开放。

## 模板创建与根重定向的原生执行

C++ 接管已捕获 Native 入口的 createNodeWithPrefab，覆盖 JIT 的实际 Prefab._doInstantiate 与非 JIT 的根标记/instantiate._clone 分支，保存并恢复根 flags、parent、id 和原实例引用。保留 asset 的再次读取、非 Editor 下仍执行 editorExtrasTag 取值、动态方法/诊断调用，以及最终 node.prefab 的条件读取和再次取值。Prefab JSB 仅补充 errorID 与 editorExtrasTag 引用元数据，不承载创建算法，不新增公开类型或 API、智能指针及 C++ 序列化。

同时修复了原实现的克隆状态问题：旧函数总在成功时写 false，异常时留下 true，重入时也会清除外层状态。C++ 复用已有 withNativeCloneState，恢复进入时的原始值并保留原始克隆异常。Native 模块覆盖使用 utils.native.ts 的专用兼容实现，在 OFF/未接管路径提供同样的状态保护；Web utils.ts 完全不改，其他 utils 算法与原文件后缀逐字节一致。恢复 setter 本身抛错时保留主异常，不宣称该用户 setter 仍能完成状态写入。模板创建失败不额外恢复已经可见的根副作用，保持原有异常停止位置。

用真实构建的 Windows Release SDK 分别设置 SUPPORT_JIT ON/OFF，两份 SDK 独立验证；构建器 `build-prefab-create-engine.cjs <output> ON|OFF` 已保存。每份 SDK 在两个 VM 中各40个创建区间，与冻结 `b6fe936e64` 播放器使用同一新 SDK 的完整结果和轨迹一致。TS 创建函数的区间由40降至0，但实际 Node.id setter 各保留两个脚本区间；不能将全部创建区间标为零引擎 JS。真实 Node/ScriptComponent 模板的根引用重定向、父节点、UUID、flags 及实例身份在两分支都通过。

专项还验证缺失数据、诊断抛错后不解除实例、extras/parent getter 原始异常、parent 恢复失败、动态 asset/instance、外层状态、嵌套重入、主异常与恢复异常的优先级、GC/VM 重建。旧 SDK 使用相同夹具实际复现外层 true/原始值丢失、失败后 true 残留及重入后的外层 false；这些差异属于明确修复的 Native 状态行为，不作为无差异归一化。新 SDK 的 Native OFF 两分支各20个区间仍全部执行脚本回退，状态和结果与 ON 一致。未知 helper 保留新 Native 兼容实现，旧 SDK 保留旧行为；普通 Release 只验证结果，不声称未观测的零执行。

本轮诊断夹具先误用了调试重置接口并覆盖诊断输出，导致单个 PoC 进程未正常退出，已按确切路径停止；另一次 OFF 运行不能读取 Native 私有诊断观察状态。两份失败日志和注入入口保留，最终夹具改用公共诊断参数转换抛错，全部矩阵重跑通过。这些属于测试夹具错误，不当作 Native 启动稳定性故障或签收依据。

既有展开/挂载/绑定/目标/缓存/C++ 与脚本实例化结果保持基线。52个展开区间的引擎残留由46降至12，余下是访问器、CompPrefabInfo 构造等；78个挂载/覆盖区间仍全零。下一步迁移 id/组件视图等访问器、元数据构造、map/expanded 状态权威和全部实际工具入口，再联调 Scene/SceneGlobals；完整 Prefab/场景与整帧门禁仍开放。

最终 ON/OFF 与普通 Release 构建均实际退出0；TypeScript 和 clang-format 12.0.1 改动范围检查通过，两份最终 SDK 重建后与测试资源逐字节一致。模板创建处理函数288字节，既有状态保护112字节，分派外层80字节、主体27,192字节，为局部栈诊断，不签收完整调用栈或性能。证据见[模板创建检查点](acceptance/native-2d-20261201/native-prefab-create.json)，复验：`node native/tests/2d-poc/verify-prefab-create.cjs`。

两份 SDK 的本批创建范围不代表完整非 JIT 发行矩阵。完整当前 Windows 队列仍以 `1a53408485` 为基线，七配置回退、启动稳定性、性能、其他平台、状态/隐藏和整帧发布门禁继续开放。

## 挂载移除与属性覆盖的原生算法

C++ 接管已捕获 Native 调用入口的 applyMountedChildren、applyMountedComponents、applyRemovedComponents 和 applyPropertyOverrides。挂载子节点后的映射生成与递归展开也接到已有 C++ 实现，消除前一检查点中由 TS 挂载 helper 重新进入词法映射/展开函数的路径。仍调用实际 Node/Component API、动态数组方法和用户覆写，不创建第二套组件或节点模型，不增加脚本导出、JSB 算法、序列化或智能指针。

保留 targetInfo、nodes/components、target.node 的重复读取，以及 includes/push、modifyParent、siblingIndex、getWritableComponents/splice 的接收者和顺序。父节点修改前的 push、siblingIndex 抛错前的映射、组件 push 抛错前的 node 赋值均按原实现保持可见，异常后停止后续操作，不擅自回滚既有副作用。移除时 indexOf 的原始返回值先比较，再原样传给 splice，保留用户转换及覆写。

属性覆盖保留实际 Array.isArray、Number.parseInt/isInteger 的动态全局读取、原有数组长度/索引规则、路径 slice/pop、ValueType 的第二次取值和真实 set 调用，支持用户 Symbol.hasInstance。普通赋值的 RHS value getter 在最终属性键转换之前执行；差分实际发现初版将两者颠倒，已修复并保留初版 C++、播放器、夹具、报告及日志。新增用例证明 value getter 改变键后，写入使用改变后的键，而非只比较无副作用的转换次数。

两个 VM 共78个专项区间，执行引擎 JS 的由78降至0；全部结果、数组快照及用户回调轨迹与冻结 `b6a4145a2e` 播放器一致。范围含对象/Symbol 键、数组边界、ValueType 身份与第二次读取、动态 Array/Number 及 hasInstance、原始 Symbol 异常、可见部分写入、重复读取、GC 和 VM 重建。未知 helper 校准仍有78个区间执行原脚本，结果一致；OFF 的39个区间全部执行脚本回退，普通 Release 两个 VM 的公开结果一致。普通 Release 不用于执行覆盖或性能结论。

既有52个真实嵌套/递归区间的结果与前一检查点一致，包括实际挂载节点、挂载/移除脚本组件、父子所有权、重入和5000层映射 RangeError 恢复。先前剩余的 generateTargetMap/expandPrefabInstanceNode 两个挂载区间已消除，四个本批 helper 及其查找/映射/展开依赖均不再出现 TS 执行；但52个区间仍有46个包含 createNodeWithPrefab、访问器、CompPrefabInfo 构造等引擎脚本，完整嵌套流程仍未签收。

绑定、目标覆盖、缓存、C++/脚本实例化及默认值的公开结果保持基线。专项与选定回归合计314个区间零引擎 JS，缓存旧 Mask 别名两个正校准继续计数。TypeScript/JSB/Web 未改，复用同一冻结 SDK，未重复未改变源码的 SDK/TypeScript 构建。最终 Windows ON/OFF 与普通 Release 均实际构建退出0；clang-format 12.0.1 改动范围检查通过，局部挂载/属性覆盖/赋值栈分别552/408/80字节，分派主体27,192字节，不签收完整调用栈或性能。

入口范围仍是原生事件回调和 Native Prefab.onLoaded 所调用的已捕获 helper，普通 JS 直接调用内部 utils 函数仍执行其原函数体。map/expanded 的状态权威与内部隐藏尚未完成。下一步迁移 createNodeWithPrefab 的真实模板创建与根重定向/恢复，再处理访问器和元数据构造、状态权威与 Scene/SceneGlobals。证据见[挂载覆盖检查点](acceptance/native-2d-20261201/native-prefab-operations.json)，复验：`node native/tests/2d-poc/verify-prefab-operations.cjs`。

完整 Prefab/场景、当前完整 Windows 队列、七配置回退、启动稳定性、性能、其他平台及整帧门禁继续开放；完整队列基线仍为 `1a53408485`。

## 嵌套展开控制与目标映射生成

C++ 接管已捕获 Native 调用入口的嵌套根遍历、实例展开控制和目标映射生成。通过既有私有方法标记接入 Prefab.onLoaded；原生事件调用已捕获的 expandPrefabInstanceNode 回调时也使用该实现。普通 JS 直接调用内部 utils 函数仍执行原函数体。目标映射的 Node/Component 值保持现有原生包装身份，按非根实例 fileId 建立子映射；组件和子节点仍使用实际 forEach 方法、接收者与一个参数的回调，保留动态覆盖、稀疏数组及异常语义。

展开控制先执行真实 createNodeWithPrefab，再按递归参数展开后代，创建映射，依次处理挂载子节点、移除组件、挂载组件、属性覆盖，最后标记 expanded。已经展开或没有实例的节点在递归模式下仍处理后代。初始实例对象和本次映射保持原局部身份，用户 setter 重入另一实例不会覆盖当前调用状态。条件属性的重复读取、组件 __prefab 的两次读取、fileId 的再次取值、单次键转换及无效 map 接收者先于键转换报错均有差分覆盖。

本批保留真实模板复制、挂载/移除与属性覆盖 helper 的 TS 实现，不用空列表快速返回代替这些算法。特别是 TS applyMountedChildren 内部对其词法 generateTargetMap/expandPrefabInstanceNode 的调用仍执行 TS；真实挂载嵌套实例专项明确观察到并继续计数。map/expanded 状态仍写入既有加载元数据，尚未签收完整 C++ 状态权威、全部工具入口或内部隐藏门禁。新增私有状态只捕获引擎函数引用；临时映射由回调数据和现有实例元数据保留，没有新增脚本导出、JSB 算法、智能指针或第二套节点/组件对象。

两个 VM 共52个专项区间，完整结果与用户回调轨迹与冻结 `e3dfc3c26f` 播放器一致。真实 Node/ScriptComponent 的非空嵌套映射、父子所有权、挂载节点/脚本组件和组件移除均通过；递归原生事件入口验证子实例属性先于父实例覆盖、已展开父节点仍递归、动态 forEach、Symbol/对象键、原始异常、setter 重入及 GC/VM 重建。5000层元数据图遍历在旧、新路径都报告脚本 RangeError，失败不标记 expanded，修复图后可重试；这不代表完整原生图在该深度的所有操作均已签收。

专项中出现 TS generateTargetMap 的区间由42降至2，expandPrefabInstanceNode 由52降至2，expandNestedPrefabInstanceNode 由6降至0；前两者的剩余区间均为真实挂载嵌套实例用例。52个区间中仍有46个包含其他引擎 JS，不能据本批签收完整 Native 嵌套/加载。未知映射 helper 的源码校准保留原执行，52个区间全部含引擎 JS且结果一致。OFF 的26个区间全部执行脚本回退，公开结果一致；普通 Release 两个 VM 结果一致，不用于执行覆盖或性能结论。

既有 Prefab 绑定、目标覆盖、缓存、C++/脚本实例化与默认值的公开结果保持上一检查点；目标覆盖72个区间仍有60个组件视图脚本残留，旧 Mask 别名两个缓存正校准继续计数。下一步迁移模板创建、挂载子节点/组件、组件移除与属性覆盖，统一其内部词法调用，再接组件视图、状态权威及 Scene/SceneGlobals。不能以控制层已经迁移替代完整图/场景门禁。

最终 Windows ON/OFF 与普通 Release 构建均实际退出0。复用相同冻结 Native SDK，TS/JSB/Web 未改，未重建 SDK 或重复未改变的 TypeScript 检查。clang-format 12.0.1 改动范围检查通过；MSVC 分派外层80字节、主体27,192字节，映射/实例展开/展开分派分别224/264/192字节，仅为局部栈诊断。证据见[展开控制检查点](acceptance/native-2d-20261201/native-prefab-expansion.json)，复验：`node native/tests/2d-poc/verify-prefab-expansion.cjs`。

完整 Prefab/场景、当前完整 Windows 队列、七配置回退、启动稳定性、性能、其他平台及整帧门禁保持开放；完整队列基线仍为 `1a53408485`。

## onLoaded 目标引用覆盖的原生执行

C++ 接管 `Prefab.onLoaded` 调用的完整 applyTargetOverrides 算法及其 getTarget 查找：解析 source 实例映射和目标实例映射、逐级 localID、克隆/弹出属性路径、查找实际赋值对象并写入目标引用。使用真实 Node/ScriptComponent 包装身份和现有序列化元数据，不创建第二套节点/组件模型，也不增加 C++ 序列化、脚本导出、JSB 算法或智能指针。targetMap 的生成与权威归属仍属于后续工作，本批沿用加载元数据中的映射。

Native 配置入口检查两个实际 helper 的被动函数源码及同一脚本来源，再使用已有私有方法标记接入 C++ 调用器。不会执行用户 toString，不新增公开 helper，不改原函数形状。未知 helper 保留原 TS 调用；通过只修改 getTarget 源码注释的实际 SDK 校准验证该回退。当前入口范围是 Native Prefab.onLoaded，脚本直接调用已有内部 utils 导出时仍执行其原函数体，尚未签收所有工具入口 Native 化。

保留 source 的二次读取、source/targetMap 的条件读取与再次取值、localID 的动态 length/索引、路径 slice/pop 的真实方法与接收者、逐级 getter、Symbol/对象属性键转换和严格 setter。缺少源/目标、空路径、falsy 中间 owner 按原顺序跳过；最终路径名为 falsy 时退出整个覆盖列表；setter 异常立即停止后续项。循环每次重新检查 length，用户 setter 缩短列表或重入另一 Prefab 的 onLoaded 均按原顺序执行。

专项使用真实跨节点、ScriptComponent 及源实例映射的非空引用图。两个 VM 共72个区间，完整公开结果和回调轨迹与冻结 `f4964428c0` 播放器一致；原来72个区间出现 applyTargetOverrides、56个出现 getTarget，本批这两个函数均不再执行 TS。另有 getter/键转换/原始 Symbol 异常、冻结对象 TypeError、GC、VM 重建、未知 helper 校准、OFF 和普通 Release 对照。TypeError 验证错误类型，不宣称平台错误消息逐字相同。

差分验证实际发现初版通过通用写入辅助函数将对象属性键转换两次；本路径修复为先转换一次再写入。初版播放器、C++ 源码、运行器、报告与原始日志保留，检查点同时验证失败的两次转换和最终的一次转换，未覆盖失败证据。

**onLoaded 尚未完整 Native 化。** 72个区间仍全部包含原有 expandNestedPrefabInstanceNode 和组件视图 getter 的引擎 JS，继续如实计数，不能因为两个 helper 消失而标为零脚本区间。下一步实现目标映射生成、嵌套实例先于父实例展开、挂载/移除与属性覆盖，以及组件视图读取，再接 Scene/SceneGlobals。直接工具调用和未知 SDK 支持范围也须单独验证。

Windows ON/OFF 与普通 Release 的最终播放器均实际构建退出0；本批复用相同冻结 Native SDK，未改 TS/JSB/Web，未重建 SDK 或重跑未改变源码的 TypeScript 检查。既有绑定的全部结果一致，选定 C++/脚本 Prefab、默认值、组件字段和非废弃缓存回归另274个区间保持零引擎 JS；缓存旧别名两个正校准区间仍计数。clang-format 12.0.1 改动范围检查通过；MSVC 分派外层80字节、主体27,192字节、目标覆盖336字节、目标查找64字节，属于局部栈诊断，不签收完整调用栈或性能。

证据见[目标覆盖检查点](acceptance/native-2d-20261201/native-prefab-target-overrides.json)，复验：`node native/tests/2d-poc/verify-prefab-target-overrides.cjs`。完整图/场景、完整当前 Windows 队列、七配置回退、启动稳定性、性能、其他平台及整帧门禁仍开放；完整队列基线仍为 `1a53408485`。

## 缓存剩余区间的范围纠正

Vec2 检查点仍记录的两个缓存脚本区间已定位到测试夹具 `builtins-copy` 断言中的 `Mask.Type.ELLIPSE`。该枚举名在 `components/deprecated.ts` 中通过 replaceProperty 指向 `GRAPHICS_ELLIPSE`；覆盖记录中的 `get` 和 `replacePropertyLog` 是这次读取触发的。既定实施范围排除废弃/兼容项，因此不为消除测试残留而扩展 Native 兼容层。

新增独立夹具保留原夹具不变：正常设置与断言使用 `GRAPHICS_ELLIPSE`，另设 `legacy-mask-alias` 区间验证旧别名等价，并继续计入其实际引擎 JS。两个 VM 共66个区间，64个非废弃区间全部无引擎 JS；两个旧别名区间明确包含 get/replacePropertyLog。移除新增的观察项后，全部公开结果、异常、用户回调轨迹、GC 与 VM 重启观察与原64区间报告完全一致，未删除原有断言或放宽正常路径门禁。

冻结 `08df488b17` 与 `f4964428c0` 播放器使用相同 SDK 得到相同结果，证明支持范围内的缓存零脚本路径已经存在，而不是本批新迁移。普通 Release 两个 VM 公开结果一致；OFF 的33个区间全部实际执行脚本回退，公开结果与 ON 一致。本批不改产品源码、不重编 C++/SDK，也不把普通 Release 未观测的执行情况当作零脚本证据。

下一步实际产品工作转到 `Prefab.onLoaded`：现有 C++ 控制仍通过 setup.utils 调用 TS `expandNestedPrefabInstanceNode` 与 `applyTargetOverrides`。先把完整目标查找/映射和目标覆盖接入 Native，再实现嵌套实例先于父实例展开、挂载/移除组件与子节点、属性覆盖，最后联调 Scene/SceneGlobals。验证须包含真实非空嵌套图、跨实例引用、用户 getter/setter/方法覆写、异常停止、重入、GC/VM 重建和原生所有权；不能以空列表快速返回或普通缓存复制通过代替完整图协议。

证据见[缓存范围检查点](acceptance/native-2d-20261201/native-prefab-cache-scope.json)，复验：`node native/tests/2d-poc/verify-prefab-cache-scope.cjs`。此前报告中的两个区间保留历史原值；本检查点纠正其归属，不追改旧证据。完整 Prefab/场景、当前完整 Windows 队列、七配置回退、启动稳定性、性能、其他平台及整帧门禁仍开放；完整队列基线仍为 `1a53408485`。

## Vec2 比较与统一 Native 导入

Native 模块覆盖将公开和内部 Vec2 导入统一到 `vec2.jsb.ts`；原 Web `vec2.ts` 不改，`vec2.legacy.ts` 是其逐字节相同的兼容快照。薄壳只增加静态描述符声明，C++ 在既有入口安装静态/实例 `equals`、`strictEquals` 四个方法，没有新玩家 API、内部类型导出、智能指针或 C++ 序列化。旧 SDK 没有静态声明时保留原比较族，避免只替换一半而改变词法接收者。

近似比较依次执行 x 的减法读取和转换、x 的两次绝对值读取、epsilon 转换和比较；失败即停止，不预先读取 y。严格比较逐轴短路，实例版本还保留 falsy 参数的原始返回值。函数形状、任意调用接收者、用户 getter、原始异常、BigInt/Symbol、NaN/Infinity、负零、字符串与数字转换、动态静态覆写、GC 和 VM 重启都有实际专项。捕获的 Math 别名不受运行中替换 Math.abs/max 影响。

冻结 `08df488b17` 与当前播放器使用同一新 SDK，250个专项区间中执行引擎 JS 的由242降至0，其余8个为原本就不进入函数体的禁止构造检查。除明确修正的公开接收者身份外，结果、转换/getter 轨迹和函数形状一致。实例 equals 现在以公开 Vec2 构造器调用真实静态覆写；Prefab 默认值两项覆写观察与 OFF 完全一致。统一内部导入还使 Sprite._fillCenter 默认工厂的父类 newTarget 指向公开 Vec2，旧快照的两个 false 观察变为 true，逐项记录，不作为无差异归一化。

ON/OFF 与普通 Release 三种 Windows x64/V8 播放器均实际构建退出0。OFF 的125个专项区间中121个执行引擎兼容脚本，公开结果与 ON 一致；普通 Release 两个 VM 的结果一致，不用于执行覆盖或性能结论。旧 SDK 的250个区间仍有242个引擎脚本区间，与冻结播放器结果一致，明确保留兼容残留。

构造专项、默认值、C++/脚本 Prefab、Widget 字段、Camera 坐标/视图、内置工厂/字段、Vec3 构造与异常恢复回归共1,472个区间为零引擎 JS。除了上述两处身份修正，选定既有回归的公开轨迹不变；缓存仍有两个兼容属性残留，未豁免。该数字只表示本批实际测试范围，不代表此前全部区间或整帧通过。TypeScript 与 clang-format 12.0.1 改动范围检查通过，MSVC 局部分派外层80字节、主体27,192字节、Vec2 处理函数456字节；不签收完整调用栈或性能。

证据见[Vec2 比较检查点](acceptance/native-2d-20261201/native-vec2-values.json)，复验：`node native/tests/2d-poc/verify-vec2-values.cjs`。全部 Vec2 API、完整图/场景、整帧、完整当前 Windows 队列、七配置回退、启动稳定性、性能及其他平台门禁继续开放；完整队列基线仍为 `1a53408485`。

按磁盘空间要求，本轮检查2,309个旧运行目录，清理4,469个哈希相同的 DLL，删除文件体积7,650,690,162字节，清理结束时可用空间约600.02 GiB。保留构建缓存、冻结播放器、SDK、资源与验收日志；逐项复核删除路径已不存在、恢复来源哈希及本批保护产物哈希。原始清理报告与删除日志纳入同一检查点。

## Native OFF JIT 失败恢复

上一诊断检查点保留的 OFF `ReferenceError: v1 is not defined` 已定位为编译失败后遗留的 `_iN$t` 遍历标记。下一次 Parser 使用前一次的变量名，当前生成函数却没有对应声明。Native 专用 `instantiate-jit.legacy.ts` 将遍历、生成与编译置于 try/finally，成功和失败都清理本次已标记对象。通过 Native 模块覆盖选择该兼容实现，Web 原文件不改；C++ ON 的权威图执行路径不改，也没有把算法加进 JSB 薄壳。

恢复后暴露的函数坐标身份问题也在 Native 回退实现修复：值类型的函数成员通过既有函数引用表生成引用，避免拼接函数源码生成新函数。用户覆写 `CCClass.getNewValueTypeCode` 时继续执行真实覆写，保留接收者和返回值。冻结旧 SDK 实际复现标记泄漏、v1 和函数身份丢失；修复过程中的函数身份失败 SDK 与日志另行保留。

专项在两个 VM 中覆盖原始 Symbol getter 异常、每 VM 四次失败与重试、共享引用/环、GC、函数身份；OFF 另覆盖代码生成本身抛错后的清理和重试、用户值类型 helper 覆写。ON 26个区间没有引擎 JS，OFF 32个区间全部实际执行兼容脚本。完整默认值专项 OFF 的17个区间通过；ON 两个 VM 的34个区间保持零引擎 JS。普通 Release 行为与 ON 一致，不用于执行覆盖或性能结论。

ON/OFF 默认值对比仍明确保留既有 Vec2 差异：static equals 覆写及 getter 的接收者在 OFF 是公开构造器，在 ON 是词法构造器，两个身份观察分别为 true/false。其余轨迹一致；不得据本批关闭全部 ON/OFF 行为一致性门禁。选定 C++/脚本 Prefab、Vec3 构造、诊断及默认值回归加上新专项共420个区间为零引擎 JS，只代表本批实际运行范围，没有重验前批全部2,490个区间。缓存两个残留继续计数。

本批复用 `08df488b17` 已完成的三种 Windows 播放器，重新构建 Native Release SDK 并通过 TypeScript 检查；没有重编 C++，没有重测 DEBUG SDK。最终 SDK SHA-256 为 `0c27b32b46fa377d11d60ad8b42fe3fcc5f898ec67735a349e132df81a774413`。完整 Windows 队列基线仍为 `1a53408485`，完整 Prefab/场景、整帧、七配置回退、启动稳定性、性能及其他平台门禁保持开放。

证据见[Native JIT 恢复检查点](acceptance/native-2d-20261201/native-jit-cleanup.json)，复验：`node native/tests/2d-poc/verify-jit-cleanup.cjs`。最终专项三份报告与成功日志已恢复；聚合进程句柄已失效，未补造其终态标识。

## C++ 对象与所有权

Prefab 用一个原始 `Node*` 强引用模板根节点。赋值时先保留新节点，再替换字段、释放旧节点；相同指针不增减引用。逻辑销毁、destruct 和析构均解除模板引用，不主动销毁仍由其他调用者持有的模板。

`instantiate()` 复用 `NodeCloneContext`，成功返回一个调用者拥有的引用。带上下文的重载允许脚本适配器参与同一图事务，没有创建第二套组件或节点克隆算法。失败不推进成功计数；异常沿原路径传播，由上下文回滚部分图。

堆上 Asset 在整个事务中额外保留一个引用，防止脚本构造或适配器回调释放最后一个外部引用，造成返回前访问已释放对象。零引用计数的栈 Asset 不转换为堆所有权。图服务独立持有已捕获的源图，因此回调中替换模板后，当前事务仍完成原模板的克隆，后续事务使用新模板。

默认节点、UUID、数据校验、优化策略字段、persistent 字段与成功次数存放在 C++。原生入口已接入快照缓存与策略选择，并支持显式捕获脚本配置后通过真实构造适配器执行；JSB 字段适配和缓存统一尚未接入，范围见后文。没有新增智能指针、序列化或反序列化实现。

## 按依赖推进

1. **原生对象与事务。** 完成模板所有权、默认节点、普通图复制、脚本适配、异常与重入。通过 ON/OFF 无 VM 核心验证，保留实际构建终态、编译宏和引用平衡证据。
2. **公开身份与薄壳。** 增加 Prefab 的生成绑定及 `prefab.jsb.ts`，只导出玩家可访问的 Prefab；NodeCloneContext、缓存计划和适配器不导出。统一公开构造器、类注册、Asset 继承、序列化字段与旧播放器回退。验证原生 Asset 持有模板期间，用户脚本字段及已有 Node 包装对象跨 GC 保持身份，释放或 VM 重启后不残留强根。单独覆盖 `data → _prefab.asset → 自身` 的环，以及仅原生持有、仅脚本持有和解绑后的回收，避免保活形成不可回收的根。
3. **实例化与缓存策略。** 将 createNode、compileCreateFunction、_doInstantiate、_instantiate 的默认控制与缓存计划交给 C++，复用真实用户构造与图复制。对照 SINGLE_INSTANCE、MULTI_INSTANCE、AUTO 阈值、重新编译后的模板变化，以及 rootToRedirect 的引用重映射。Windows 当前 SUPPORT_JIT 开启，不能跳过缓存对照或用普通复制的通过结果代替。
4. **嵌套与覆盖。** 把 onLoaded 的展开和目标覆盖、嵌套根重定向、挂载的子节点/组件及属性覆盖接到 Native。JSB 补充序列化元数据，不承载这些算法。Component._instantiate 一并接入正确的单组件复制及 Node 脱离语义。
5. **场景与整帧验收。** 与 Scene/SceneGlobals、场景加载和 Asset 回收联调，覆盖持久节点、失败、取消、重入和 VM 重启。完成同机 Windows Release 纯内置/纯脚本/混合场景、发布回退、启动稳定性、完整当前源码队列与实现隐藏审计后，再签收整帧目标；Debug/Editor 和其他平台按支持门禁单独验证。

第一步的 Native 用例在 ON/OFF 两侧分别通过50次图复制、跨节点引用、组件身份、模板替换/销毁、缺失脚本适配器、失败计数、异常恢复及事务内 Asset 释放。另运行现有 Node 克隆、Component 模型及 Node 寿命回归。用例开始和结束都确认没有创建脚本 VM。新播放器通过既有 Prefab、克隆、Component 默认 API、Canvas 清理、构造、Root 所有权及组合绘制/Camera-Canvas 回归；SDK 与 Web 包未改，生成资产绑定确认未新增 Prefab 导出。源码及逐配置证据见[核心检查点](acceptance/native-2d-20261130/native-prefab-core-checkpoint.json)，复验命令为 `node native/tests/2d-poc/verify-prefab-core.cjs`。

现有脚本 Prefab、缓存生成和嵌套算法在这一步仍执行 TS，后续继续统计其残留，不作为用户脚本或薄壳例外。

## 缓存指令捕获与执行首批

Native 公开 Prefab 的 `compileCreateFunction` 已接入内部 C++ `NativePrefabPlan`。它捕获编译时的字段、构造引用和对象图，返回由 C++ 执行的私有回调计划，替代 TS JIT Parser 及其生成的 JavaScript 函数。JSB 薄壳、Web 源码和冻结 SDK 不改，没有新增玩家接口或智能指针，也没有加入序列化编解码。

普通 Node 复制继续使用 NodeCloneContext。缓存路径需要保留编译时快照、重复编译刷新、默认值省略和已有根重定向，不能替换为每次复制当前模板。C++ 计划复用现有真实构造、原生属性桥和组件还原提交；Node/Component 的权威对象、数组和生命周期仍在 C++。计划不建立第二套节点或组件对象模型。

指令、外部引用和构造函数保存在 V8 私有回调数据中，不建立全局脚本强根。捕获期间的身份表也放在 V8 容器中，避免跨递归回调保存已失效的局部句柄。实际执行通过迭代工作栈保持构造及赋值顺序；递归捕获经过私有 VM 边界，让 V8 把栈耗尽报告为 RangeError。正常异常保留原始对象，失败编译不替换已有函数，失败实例化不增加成功计数。

同一 SDK、相同专项在两个 VM 中覆盖64个区间，与原实现完整轨迹一致：三种策略及 AUTO 阈值、属性快照/刷新、根重定向和默认字段保留、循环和共享引用、空数组和稀疏数组、TypedArray、原始 getter/构造异常、默认工厂、Proxy 读取顺序、无原型对象、原始值错误、深层复制、2D 组件配置和 Canvas/Camera 关联。另验证计划环回收、单独保留函数、原模板解绑回收和 VM 重启。普通 Release 的同组行为一致。

有引擎脚本执行的区间从64个降为44个。剩余默认工厂、数学构造/比较、PrefabInfo、属性访问和兼容访问仍如实计数；不将这些引擎代码归为用户脚本。同批构建的既有1,570个区间及8个触摸包回归、Prefab/组件/克隆及所有权专项另有记录；最后将捕获身份查找改为 V8 Map 后，再复测缓存、Root 与 Prefab 专项。C++ 格式使用 clang-format 12.0.1；调度外层64字节、主体27,496字节，捕获处理656字节、执行主体248字节。Director OFF 两种组件开关的新增编译单元保护检查通过，不据此替代完整关闭配置播放器验收。

缓存首批检查点时，C++ `Prefab::instantiate()` 仍使用原生普通图复制；后续默认值和原生快照基础见下文。脚本缓存与核心统一、根重定向、完整内置组件缓存范围、嵌套/覆盖及 Scene/SceneGlobals 仍待接入。完整当前源码 Windows 队列、七配置回退、启动稳定性、性能和其他平台继续开放。

完整证据见[缓存首批检查点](acceptance/native-2d-20261130/native-prefab-cache-checkpoint.json)，复验命令为 `node native/tests/2d-poc/verify-prefab-cache.cjs`。本记录不签收 Native Prefab 完成或整帧发布。

## 默认值、数学比较与元数据构造

缓存捕获的 Node 默认工厂、Vec2/Vec3/Quat/Size 数学比较、已登记数学类型和 PrefabInfo 的内部构造继续迁入 C++。JSB 只增加两处元数据引用：Node 默认值所属类型和数学类型，以及原 PrefabInfo 类型；没有新增玩家接口。默认工厂按原始函数身份匹配，用户替换的工厂仍实际调用；修改过的构造父类、实例或静态 equals、getter、setter 和构造异常保留原行为。函数坐标使用标量构造分支，避免将 JavaScript 的函数误判成对象重载。C++ 不承担 serialize/deserialize，Web 和共享数学源码未改。

数学比较保留短路、相对误差、NaN 和数值转换；Vec3 先捕获全部坐标，Vec2/Quat 按原顺序重复读取坐标。静态调用保持原方法的词法类接收者；Vec2 公开构造代理与实际词法类不同，不能把代理当作 this。构造补全使用原型上的正常赋值，保留 PrefabInfo 的用户 setter。三组元数据引用只保留引擎类型和定义，在 VM 清理时释放，不增加实例全局强根。旧 SDK 缺少这些元数据时保留计数可见的原路径。

新增17种操作、两个 VM 共34个区间，与旧播放器完整轨迹一致，普通 Release 同组行为一致；有引擎脚本的区间由30个降至8个。原64个缓存区间由44个降至6个，50个 Prefab/脚本构造区间及36个 Node 克隆区间均为零引擎脚本；绑定30个区间余4个，分别是 onLoaded 和反序列化。其余组件工厂、公开数学构造/比较、Widget 和兼容访问继续计入残留，没有增加统计豁免。

同批最终构建复测既有1,570个零引擎脚本区间及8个触摸包、11组组件包装所有权、Root 所有权、组合绘制、Camera/Canvas、Widget 和旧 SDK。类型检查、7套47项 Jest 使用本批 JSB/SDK；C++ 末次修正后重跑专项、既有回归及栈检查。调度外层64字节、主体27,496字节，构造/工厂/比较处理分别224/184/456字节，格式符合 clang-format 12.0.1。

这里接管的是已有绑定内部的默认处理。公开数学 API、其他组件默认工厂、原生核心缓存、无 VM 缓存执行、嵌套/覆盖和 Scene/SceneGlobals 尚未完成。完整当前源码 Windows 队列、七配置回退、启动稳定性、性能及其他平台门禁仍开放。下一步把编译时快照与根重定向接入原生 Prefab/NodeCloneContext 核心，保持唯一原生对象和真实用户脚本构造，再推进嵌套场景。本批证据与复验见[默认值检查点](acceptance/native-2d-20261130/native-prefab-defaults-checkpoint.json)和 `node native/tests/2d-poc/verify-prefab-defaults.cjs`。

## 原生核心快照基础

无脚本适配器的 `Prefab::instantiate()` 已在 C++ 选择 SINGLE_INSTANCE、MULTI_INSTANCE 和 AUTO。SINGLE_INSTANCE 复制当前模板；MULTI_INSTANCE 使用首次捕获的图；AUTO 前两次复制当前图，第三次开始使用当时的快照。显式 `compileCreateFunction()` 重新捕获，只有完整成功后才替换旧快照，编译不改变成功实例次数。替换 data 后已有快照保留，需显式重新编译刷新；无效当前模板仍拒绝实例化。失败刷新保留旧快照及成功计数。

原生快照由 NodeCloneContext 使用原来的节点、组件状态复制和引用重映射捕获，不建立第二套组件类型。快照不执行 onBatchCreated，保持脱离场景；实际实例仍执行正常批次初始化。Prefab 用一个裸 Node 指针和成对引用持有快照，模板所有权与快照所有权独立，逻辑销毁、destruct 和析构均清理快照。没有导出缓存、上下文或新的内部方法到脚本层，没有改 JSB、Web 或 C++ 编解码职责。

该基础检查点只支持不需要脚本适配器的原生图；后续显式脚本捕获协议见下文。没有捕获适配器时，遇到 ScriptComponent 仍明确失败。现有 JSB V8 缓存继续保留脚本字段、编译时默认值省略及 rootToRedirect 语义，没有将普通复制作为这些语义的替代。内部两条缓存的统一是后续必需工作。

Windows Release 的组件/Director ON 与 OFF 两侧分别通过四项核心测试。新增每侧三种策略共150次快照实例，覆盖 UIOpacity、Button 的内部节点重映射、连续源修改、重新编译、失败刷新原子性、模板替换、引用平衡和 ScriptComponent 拒绝；既有50次图复制、100次组件及100次节点寿命回归同时通过。开始和结束均断言脚本 VM 未创建。Native 图复制回归覆盖更广的 2D 类型和 Asset，但不能据此宣称所有这些类型的缓存均已验证。

同批实际探针播放器的64个缓存区间、50个脚本构造区间、36个克隆区间、20个 Root 所有权区间与上一检查点完整行为一致，脚本残留分别保持6/0/0/0；11组包装所有权、组合绘制、Camera/Canvas 和 Widget 回归通过。首次关闭配置测试因暂存过滤遗漏 DLL 退出 `0xc0000135`，已保留诊断、修正过滤并复测；这是测试部署故障，不据此关闭原有启动稳定性门禁。最终 C++ 改动范围使用 clang-format 12.0.1 检查。

下一步补齐脚本字段快照适配与真实构造，再将 JSB 与原生入口接到同一策略和缓存所有权，接入已有根的默认值省略与引用重定向；随后扩展完整 2D 缓存矩阵、嵌套/覆盖和 Scene/SceneGlobals。当前只签收原生核心快照基础；完整 Native Prefab、当前源码全队列、七配置回退、稳定性、性能、其他平台和整帧发布继续开放。证据见[原生核心快照检查点](acceptance/native-2d-20261130/native-prefab-native-cache-checkpoint.json)，复验命令为 `node native/tests/2d-poc/verify-prefab-native-cache.cjs`。

## 脚本快照协议与缓存寿命

NodeCloneContext 的 Adapter 增加显式 capture 写入回调。捕获模式跳过 create 和 createNode，即使调用者提供这两个构造适配器也不执行；ScriptComponent 仅创建内部配置快照，不创建用户 JS 实例、不注册生命周期调度。捕获回调在原生图与所有引用映射齐备后写入字段，和普通实例化的 copy 回调分开。prepare 与节点/组件元数据回调可用于捕获适配，但必须由引擎提供捕获所需的实现。无显式 capture 时继续拒绝脚本快照。

Prefab 缓存改用不导出的 C++ Cache 句柄，使用普通引用计数和裸指针，同时持有原生配置图、适配器元数据及 noexcept 清理回调。元数据在成功、失败或异常路径都有唯一所有者；完整捕获成功后才替换旧缓存。Prefab、独立保留的创建函数和正在进行的实例化分别持有缓存引用。最后一个引用释放时清理元数据并销毁配置图，支持旧创建函数在 Prefab 释放后继续使用。

实际实例化仍通过原 create/createNode 构造适配器创建唯一目标身份。getSnapshotMetadata 只在该缓存的克隆回调期间提供对应元数据；正常返回和原始异常退出都会恢复先前值。正在执行的缓存额外保留自身，用户构造期间释放或清空 Prefab 不会提前退休源配置。显式编译后的脚本缓存可由三种原生策略选择；尚无缓存的脚本适配器入口继续普通复制，自动捕获编译器的接入仍待完成。

ON/OFF 两侧的 C++ 协议测试各执行50轮，覆盖子节点先于父节点的两次构造、编译时字段值、源修改、内部节点引用重映射、布尔失败与原始 C++ 异常、失败后旧缓存保留、元数据作用域、构造期间退休 Prefab，以及独立缓存句柄寿命。每侧另通过150次纯内置缓存复制及既有四项核心回归，均未创建 VM。这里的脚本构造适配器由 C++ 测试模拟，不能据此宣称用户 JS 组件已经接入此协议。

同批探针播放器继续通过64个缓存、50个实际用户脚本构造、36个克隆、20个 Root 所有权区间、11组包装所有权及组合绘制/Camera/Canvas/Widget 回归；既有 JSB V8 路径行为和残留不变。本批不改 JSB 或 Web，不导出 Cache、捕获回调或元数据接口。最终 C++ 改动范围符合 clang-format 12.0.1。

下一步由 C++ JSB 适配器捕获字段和构造引用，按已有私有可达图管理 V8 元数据，接入自动编译与同一 Cache 所有权，验证独立函数、原生引用、脚本环和 VM 重启的 GC；随后接入已有根默认值省略/引用重定向、完整缓存矩阵、嵌套和场景。V8 字段适配、自动脚本捕获、脚本元数据 GC、两条缓存统一及整帧发布均未签收。证据见[脚本缓存核心协议检查点](acceptance/native-2d-20261130/native-prefab-script-cache-core-checkpoint.json)，复验命令为 `node native/tests/2d-poc/verify-prefab-script-cache-core.cjs`。

## V8 计划的原生 Cache 所有权

真实 JSB 创建函数已使用 C++ Cache 资源管理计划寿命。C++ 编译器继续捕获字段、构造引用、默认值省略和引用指令，创建函数的私有 callback data 持有这些 V8 指令；Core Cache 的元数据持有器只保存弱函数句柄，不建立全局脚本强根。函数自身、原生保留者和进行中的调用分别持有普通 C++ 引用，保持用户构造与字段赋值顺序。

GC 前只在存在额外原生引用时保活函数，包括正在进行的调用；仅有函数自身的原生引用时恢复弱句柄，脚本环可回收。弱回调释放函数的 Cache 引用，最后一个引用退休持有器。VM 清理移除 GC 回调、清空弱句柄及函数引用；跨 VM 保留的原生 Cache 句柄仍可安全释放，但旧 VM 元数据不可再调用。没有把 se::Value 或 V8 私有数组放进全局强根。

探针与普通 Windows Release 的真实用户脚本专项均跨两个 VM 验证：捕获不执行用户构造，原生独立持有的创建函数可调用，字段保持编译时值，节点/组件引用和循环正确；原模板可独立回收，构造异常保持原始 Symbol，构造中 GC 后引用平衡。成功或失败的用户实例不被缓存保留；释放原生句柄后完整脚本/缓存环可回收。另保留一个原生句柄跨 VM 清理，在新 VM 确认旧数据失效且最终释放安全。测试探针仅编入测量应用，不是产品 JSB 接口。

同批64个缓存区间与上一检查点完整行为一致，残留仍为6个；50个实际用户脚本构造、36个克隆、20个 Root 所有权区间维持零引擎脚本，11组组件包装所有权通过。既有1,570个零引擎脚本区间、8个触摸包及组合绘制/Camera/Canvas/Widget 回归通过。Cpp 调度外层64字节、主体27,496字节，计划编译处理352字节、执行主体248字节；格式使用 clang-format 12.0.1。原生核心回归按本批 ON/OFF 构建单独记录。

本批接入的是共享 Cache 资源的所有权和 VM 生命周期。V8 创建函数使用只有元数据、没有原生配置图的 Cache 资源，通过 V8 计划的 C++ 执行器运行；它尚未挂入 Prefab 的原生图缓存字段。纯原生配置图仍由 NodeCloneContext 执行，未把 V8 计划改成普通图复制。无原生配置图的 Cache 不可通过原生图实例化入口执行。因此不能据此宣称两个执行内核、自动脚本捕获或 NodeCloneContext 的 V8 字段适配已经统一。

下一步将指令中的 Node/Component 行对应到原生克隆事务的唯一实例，脚本行复用真实构造适配器，补齐默认字段省略的原生配置补丁；用户构造可改变默认状态，不能用无条件配置复制覆盖这些状态。随后统一自动编译、策略、已有根重定向及缓存所有权，扩展完整 2D/Asset 矩阵、嵌套/覆盖和场景。完整 Native Prefab、当前源码全队列、七配置回退、启动稳定性、性能及其他平台继续开放。证据见[V8 计划所有权检查点](acceptance/native-2d-20261130/native-prefab-plan-ownership-checkpoint.json)，复验命令为 `node native/tests/2d-poc/verify-prefab-plan-ownership.cjs`。

## 原生配置默认字段补丁

原生快照现在记录 Node 与 Component 基础字段的写入位图。位图按捕获时的配置计算，随 Cache 的原生图一起持有；实际缓存实例化只写入标记的字段。普通 Node 克隆和捕获本身继续完整复制，不应用这些省略规则。补丁指针与元数据指针一样仅在当前实例化期间有效，正常返回和异常均恢复原值。

Node 的名称、flags、激活、层级层、mobility、静态/倾斜配置和本地变换按原生基础默认值决定是否写入。向量/四元数组先按相对误差1e-6判断是否整体等于默认值；非默认组只写入严格不同的分量。因此源 position=(5,0,0) 与构造 position=(13,17,19) 得到(5,17,19)，而整体落在默认误差内的组完全省略。旋转补丁使原生 Euler 派生缓存失效。V8 数学镜像、动态默认工厂及自定义元数据仍须由后续适配器补齐，不据此签收这些范围。

Component 基础 name、enabled 和 flags 同样省略默认值，避免源 enabled=true 覆盖真实构造设置的 false。flags 的写入标记在剥离瞬态位之前计算：源 flags 含瞬态位时，即使持久掩码结果为零，仍必须写入零。空的已收集 children/components 配置省略，保留构造产生的拓扑；非空配置仍替换它们。构造的根继续脱离父节点。Node 的构造默认名“New Node”不等于序列化默认空字符串，因此该名称应写入，而不是被省略。

ON/OFF 的 C++ 核心用例分别覆盖默认字段与非默认补丁两组、普通复制对照，以及50轮脚本缓存构造状态保留；每侧另通过150次内置缓存和原有四项核心回归，始末均无 VM。真实 JSB 的新增12个区间在旧播放器和新播放器间完整一致，覆盖动态 Node/ScriptComponent 构造、数学分量和拓扑规则。真实 V8 指令路径仍然独立执行；这份参考不代替 NodeCloneContext 的 V8 适配验收。

同批1,570个既有零引擎脚本区间、8个触摸包、64个缓存区间（残留6个）、50个实际脚本构造、36个克隆、20个 Root 所有权、11组组件包装所有权、计划 GC/VM 和组合绘制回归通过。普通 Release 的参考及计划所有权单独记录。首次编译的强类型 Flags 比较错误和首次用例的名称默认值假设错误均保留诊断，修正后复测。C++ 改动范围符合 clang-format 12.0.1；调度外层64字节、主体27,496字节。

本批补齐原生基础配置的默认值省略，未新增 JSB/Web 实现或 C++ 编解码。已有根重定向、V8 可修改默认值/字段适配、原生图与 V8 指令内核合并、完整缓存矩阵、嵌套和 Scene/SceneGlobals 继续开放；发布回退、稳定性、性能和其他平台尚未签收。证据见[默认配置补丁检查点](acceptance/native-2d-20261130/native-prefab-default-patches-checkpoint.json)，复验命令为 `node native/tests/2d-poc/verify-prefab-default-patches.cjs`。

## 未激活根的原生重定向

核心 `Prefab::instantiateCache` 增加可选 rootToRedirect。已有根首先登记到原生引用映射，不执行该根的构造适配器；新子节点和组件仍各自构造一次，脚本字段中的根引用解析到调用者的实际根。默认配置补丁继续生效，空数组保留已有拓扑，非空配置替换拓扑；已有根的父节点和对象身份保留。成功结果额外返回一个调用者引用，事务自己的临时引用在上下文退出时释放。

此入口要求已有根具有原生引用、逻辑有效且层级未激活；拒绝栈上零引用对象、源配置图内的对象、会覆盖源图的祖先关系、不兼容原生类型及活跃根。普通 Node 配置允许投影到已有 Node 派生对象，其余源派生类型需匹配。构造回调后再次检查有效性和激活状态，防止回调改变前置条件。产品脚本接口没有新增导出，JSB/Web 实现未改。

根的原有拓扑在构造阶段保留，到新对象构造成功后才替换。失败清理跳过已有根，只退休本事务分配的新节点和组件；第一项子脚本构造失败时，旧 children/components 保留。字段复制阶段失败可能已写入部分根状态或移除旧拓扑，本批不提供完整回滚；独立持有的旧节点和组件被解绑而不会被事务逻辑销毁。用户自己销毁根的行为也不会被覆盖配置重新复活。

ON/OFF 核心各50轮验证身份、父关系、默认字段与数组省略及返回引用平衡；另覆盖栈对象/已销毁/活跃根拒绝、第一项子构造异常、字段异常、重定向脚本引用、跳过根构造、旧拓扑独立寿命和根由调用者最终退休。既有150次内置缓存、50轮脚本协议及四项核心回归按配置单独记录。真实 JSB 对照新增根身份、跳过根构造、父关系与引用重定向，旧/新播放器14个区间一致；它仍执行原有 V8 指令路径。

本批只接入核心的未激活根范围，未将该入口切换到 JSB。NodeCloneContext 当前保留先构造对象再复制配置的原生事务阶段；JSB 字段写入与构造的交错顺序仍需在合并执行内核时校准。因此活跃根的启停顺序、完整字段/构造顺序、V8 动态默认值和缓存统一均未签收。当前实际播放器回归及一次空日志退出 `0xc0000008` 的启动失败都保留原始记录；重跑通过不关闭启动稳定性门禁。完整证据见[未激活根检查点](acceptance/native-2d-20261130/native-prefab-root-redirect-checkpoint.json)，复验命令为 `node native/tests/2d-poc/verify-prefab-root-redirect.cjs`。

## 缓存构造与字段写入的核心调度

实际 JSB 创建函数的顺序控制现由 `Prefab::Cache` 执行。捕获结束时，绑定适配器把私有字段表达式中的依赖索引交给核心 Cache；字段值、用户构造函数和脚本元数据仍由 VM 的私有回调数据保存。核心计划不包含序列化格式，也不新增脚本类型或玩家接口。

执行时先构造根。每个字段先准备接收者，再依次处理补丁成员；首次遇到引用时构造并填写依赖对象，随后继续原字段赋值。已构造对象立即可用于循环引用，重复引用不重复构造。补丁字段接收者只读取一次，并跨依赖构造保持原身份。迭代工作栈和构造状态属于每次调用，重入创建不共享实例表；进行中的原生 Cache 引用覆盖准备、构造、赋值和异常退出。

`NativePrefabPlan` 不再维护依赖遍历和继续位置。它提供构造、字段准备和赋值适配器；用户构造、getter、setter 及原异常语义保留。JSB 薄壳、Web、Node/Component 对象模型和生命周期调度没有改动。核心不保存 V8 值，不增加智能指针。

ON/OFF 各四项核心测试通过，包含50轮顺序执行、循环与共享引用、补丁接收者只准备一次、构造/准备/赋值失败、原异常、重入和回调中释放最后一个外部 Cache 引用。真实用户脚本的旧/新播放器16个区间轨迹一致，普通 Release 同样通过；原64个缓存区间保留6个引擎脚本残留，50个构造、36个克隆、20个 Root 区间继续为零。探针和普通 Release 跨两个 VM 的独立原生 Cache 保留、GC、异常及旧元数据清理通过。既有1,570个零引擎脚本区间和8个输入包通过。核心调度栈128字节，V8 适配主体112字节，帧调度外层64字节。复验命令为 `node native/tests/2d-poc/verify-prefab-ordered-cache.cjs`。

本检查点只合并实际缓存路径的顺序控制，原生 NodeCloneContext 配置图仍使用已有分阶段复制。原生字段写入器、唯一实例映射、动态默认值适配、自动缓存归属、活跃根和完整图执行内核仍需接入；不能据此签收 `graphKernelUnified` 或整帧目标。验收与构建证据见[核心顺序调度检查点](acceptance/native-2d-20261130/native-prefab-ordered-cache-checkpoint.json)。

## 核心实例映射与 Node 标量写入

核心 Cache 的每次执行现在拥有独立 `CacheContext`。适配器将真实构造返回的 Node 或 Component 登记到计划索引，不按声明类型再构造原生对象；普通脚本对象仍由 VM 保存。登记只接受已有引用的堆对象，重复登记同一索引不增加引用，也不能替换其身份。临时原生引用在成功和异常退出时按相反顺序释放，不存入 Cache 或全局根。子依赖可在构造时查询实际根，脚本引用继续指向同一 ScriptComponent。

核心写入器直接设置 Node 的 active、static、layer、skew type/x/y 配置，不经过公开 setter 或激活流程，与原共享内存配置赋值一致。缓存保存捕获后的布尔、Uint32 和浮点值；先解析依赖再在原位置写字段。Uint8 截断、Float32 存储和默认字段省略保留。这里没有存储格式、序列化或反序列化职责。

实际 JSB 缓存路径在每次赋值前验证原生对象、有效 setter 的私有标记、捕获参数、共享视图类型、原生缓冲区、偏移与长度。检查只读取描述符，不调用 getter 或 Proxy trap。用户自己的 setter、数据属性、访问器视图、代理视图、外部缓冲区及错误偏移继续执行原属性语义；构造过程中添加的覆盖也在赋值时重新判断。`_static`、`_skewType` 及已有 `_getSkewX/Y`、`_setSkewX/Y` 方法改为 C++ 处理，不给 Node 增加 `_skewX/Y` 属性。明确使用这些原生方法的属性可以进入核心写入器，同名用户字段保留原身份。

针对性验证还发现并修复了缓存的原生访问器异常边界：内部 getter 抛错后，V8 Set 可能仍给出非空 Maybe，旧外层异常捕获直到整次执行结束才转抛。捕获/执行的属性访问现在用局部异常边界立即转抛，核心停止后续构造和写入，保留原 Symbol。失败前已经写入的字段不回滚；新增用例直接读取失败根，确认后续 static 和 skew 字段尚未写入。

ON/OFF 各四项无 VM 核心测试通过，新增各50轮实际 Node/ScriptComponent 映射、六种原生标量写入、引用平衡、覆盖回退与构造异常验证。真实用户脚本的旧/新播放器28个区间调用轨迹一致，新播放器另确认112次实际核心写入；普通 Release 同组通过。64个缓存区间、16个顺序区间、克隆、用户构造以及探针/普通 Release 的 GC、原生独立保留和 VM 清理专项通过。既有1,570个零引擎脚本区间及8个输入包保持通过。核心调度栈224字节，V8 适配主体128字节，外层64字节、主体27,496字节保持不变。完整证据见[原生字段检查点](acceptance/native-2d-20261130/native-prefab-native-fields-checkpoint.json)，复验命令为 `node native/tests/2d-poc/verify-prefab-native-fields.cjs`。

本批只覆盖这些 Node 标量和构造所得的索引映射。其余 Node 配置、组件基础及派生配置、Asset、数学对象和拓扑字段的原生写入、NodeCloneContext 源图映射合并、自动缓存归属及活跃根仍需推进。绑定仍承载 VM 值和用户属性适配，完整原生图执行内核、嵌套/覆盖、Scene/SceneGlobals 以及整帧发布门禁没有签收。JSB 薄壳与 Web 源码未改，未新增智能指针或玩家导出。

## Component enabled 与 flags 的核心写入

Component 增加不导出到脚本的 `setObjectFlags`，统一维护运行时拥有的标志位。preload/load/enable 位始终保留；start 位由当前原生帧调度器决定，销毁位由当前延迟销毁运行时决定。普通 JSB flags setter 和缓存写入都调用这一核心方法，绑定层不再实现另一份所有权位掩码。启用状态继续调用真实组件的虚函数 `setEnabled`，保留 Sprite、Label 等派生行为和 C++ 激活器的职责。

缓存对 `_enabled` 的布尔值及 `_objFlags` 的 Uint32 值生成原生写入指令。进入核心前确认真实 Component 身份、原生 setter 的私有标记，以及 enabled setter 使用的原生方法、`Function.call` 和 `Boolean` 是否仍为原实现。描述符检查不会执行 getter。用户覆盖属性、原生方法、`.call`、全局 `Boolean` 或这些位置的 getter 时，继续按原顺序执行原属性语义。flags 的生命周期保护不受这些适配分支影响。

活跃组件也直接通过核心虚函数执行启停；需要的用户生命周期回调仍由 C++ 激活器调用。每次原生写入后，VM 适配器反馈当前异常状态；异常已抛出时核心立即停止后续字段和依赖构造，再转抛原对象。运行时已按原策略报告而没有转抛的错误不会被改为新的失败模式。该反馈接口不包含 VM 类型，纯原生调用可以提供自己的结果检查或省略它。

ON/OFF 的无 VM 核心测试分别覆盖50轮 Native/ScriptComponent 状态写入、一次真实虚函数调用、全部运行时标志位保护、调度器/延迟销毁切换、投影覆盖回退、原生回调失败后的停止和引用平衡。真实 JSB 对照覆盖38个区间、17种脚本场景和14个内置组件类型，旧/新播放器的回调轨迹与结果一致；新播放器记录98次实际 enabled/flags 核心写入。活跃构造实例保持 load → enable → disable 顺序，原始 Symbol 经生命周期错误转抛后，后续 peer 字段保持未写；仅报告错误的分支仍完成字段复制。普通 Release 同组通过。证据见[组件配置检查点](acceptance/native-2d-20261130/native-prefab-component-fields-checkpoint.json)，复验命令为 `node native/tests/2d-poc/verify-prefab-component-fields.cjs`。

既有28个 Node 字段、16个构造/赋值顺序、64个缓存区间、用户构造、克隆和探针/普通 Release 的 GC 与 VM 清理专项通过；缓存仍保留6个引擎脚本残留区间。1,570个既有零引擎脚本区间和8个输入包保持通过。核心执行栈176字节，V8 适配主体192字节，外层64字节、主体27,496字节保持不变。生成绑定确认没有导出新的 Component flags 方法或 Cache 执行接口，C++ 最终改动按 clang-format 12.0.1 复核。

该检查点没有合并 NodeCloneContext 源图与缓存索引表，也没有接管 Component 名称、owner/拓扑及派生配置的全部写入。活跃组件启停通过不等于完整活跃根重定向验收；自动缓存归属、完整内核合并、嵌套 Prefab、Scene/SceneGlobals 与整帧发布门禁仍然开放。JSB 薄壳、Web 和编解码职责不变，未新增智能指针或玩家导出。

## Prefab 与创建函数共享缓存归属

JSB 编译产生的创建函数现在与原生 Prefab 持有同一个 `Prefab::Cache`。核心记录不增加资源引用的 owner 列表，资源替换、清空、逻辑销毁和物理析构均撤销其缓存引用；独立原生句柄及正在执行的调用另持引用。GC 判定外部根时排除资源图内的 owner 引用，避免 Prefab、模板、ScriptComponent 回指和创建函数组成的环永久存活。只有 C++ 独立持有 Prefab 时，既有资源包装对象追踪继续保留创建函数及脚本字段；释放后完整环可回收。

`_createFunction` 保持普通可写属性。编译、实际 JSB 调用、原生缓存访问和 GC 前同步其当前归属；被动同步只读取普通对象的属性描述符，不执行用户 getter，也不穿透 Proxy。用户换成普通函数、清空或定义 getter 后撤销旧 owner，用户调用时的原有取值、接收者和异常语义保持。VM 清理先撤销资源 owner，再释放函数持有；跨 VM 的独立原生 Cache 句柄只保留可安全释放的失效元数据。

已编译缓存的 C++ `Prefab::instantiate` 默认入口复用同一执行后端，还原脚本实例与编译快照，导入真实 Node/Component 拓扑，再由 C++ 执行 `onBatchCreated`。成功才增加实例计数，用户构造抛出的原对象保持不变。新增无 VM 测试覆盖每配置50轮缓存后端及共享归属；真实播放器专项覆盖 C++ 入口、共享/解绑、描述符覆盖、独立原生资源持有及完整环回收，均在两个 VM 和普通 Release 验证。证据见[缓存归属检查点](acceptance/native-2d-20261130/native-prefab-cache-owner-checkpoint.json)，复验命令为 `node native/tests/2d-poc/verify-prefab-cache-owner.cjs`。

本批统一的是 JSB 缓存与原生资源的归属。显式 C++ 图编译到 JSB 函数的投影、SINGLE/AUTO 未编译阶段的自动用户脚本适配、自定义 C++ adapter 与缓存快照的合并、完整图内核和活跃根重定向仍未完成。已有显式原生图缓存保留其投影；自定义 adapter 保留原有实时源图路径。未改 Web、JSB 薄壳、序列化或玩家导出，未新增智能指针。整帧发布、完整 Windows 配置、启动稳定性、性能和其他平台门禁继续开放。

## 默认 C++ 入口的脚本实例适配

`Prefab::instantiate(NodeCloneContext&)` 现在对 SINGLE、MULTI 和 AUTO 三种策略自动适配已有脚本投影，调用者无需另传 JSB adapter。核心决定缓存阈值、有效性、成功计数和批次创建；绑定只提供 VM 作用域、实际用户构造、属性投影和异常转交。未编译的 SINGLE/AUTO 路径在调用者的同一个 `NodeCloneContext` 上临时安装 adapter，结束或抛错后恢复；独立嵌套实例化使用自己的事务。显式自定义 adapter 仍按既有实时源图路径执行，尚未与缓存快照合并。没有脚本包装对象的纯原生图继续使用原生路径，不为适配而创建包装对象。

默认 `compileCreateFunction()` 也可捕获已有 Node 脚本投影。存在 Prefab 包装对象时，创建函数与资源仍通过普通 `_createFunction` 属性共享 Cache；仅 C++ 持有的堆或栈 Prefab 无需包装对象，其 Cache 归属提供脚本函数的原生根。GC 区分这类归属与脚本资源图内的引用，释放最后一个原生归属后，源 Node、ScriptComponent、原脚本 Prefab 和函数环可回收。VM 清理撤销服务与元数据，跨 VM 的原生资源不能执行旧函数。

缓存后端返回实际构造所得的图后，核心先校验并保留节点，再按子节点到父节点的顺序请求有效脚本值投影，最后执行原生 `onBatchCreated`。VM 适配读取有效 `_lpos/_lscale/_lrot/_euler` 和原有同步方法，保留用户覆盖；遍历、有效性、结果保活和失败回滚均在核心。专项直接查询 C++ `getPosition()`，避免只检查 JS 视图导致缓存值尚未提交也被判为通过。

验证发现并修正两个旧问题。复用已结束的事务现在在任何策略判断和用户调用前拒绝，避免失败调用提前触发 AUTO 编译。普通原生配置复制同步已经存在的变换镜像；补丁复制只同步被选中的坐标，不覆盖用户构造器的省略字段。旧冻结播放器中，提前创建镜像的用户 Node 在 SINGLE 及 AUTO 前两次实例化后位置错误地回到 0；本批同一专项每 VM 的12项位置值恢复为5–8，其余计数、缓存状态、默认工厂、异常与回调轨迹保持一致。

实际执行采样还定位到 Node.position、UITransform.width/height、UIOpacity.opacity 及 UITransform 原始尺寸/锚点默认工厂。其执行改由原生绑定完成，保留借用 getter、动态私有属性、Proxy、描述符、原始异常和用户替换工厂。默认工厂只按启动时保存的原始函数身份匹配；替换函数照常调用用户代码。初始化兼顾 Prefab 与 UITransform 模块加载先后，VM 清理释放对应根。实现没有移入 `.jsb.ts`。

无 VM ON/OFF 核心测试增加每配置50轮三策略自动调度和50轮图投影顺序/失败/引用平衡验证。真实播放器对照覆盖两次 VM、33项共同结果，默认 C++ 入口另有栈资源、显式编译和跨 VM 原生资源三项，合计72个零引擎脚本执行区间；普通 Release 同组验证。范围与复验入口见[默认 C++ 入口检查点](acceptance/native-2d-20261130/native-prefab-cpp-runtime-checkpoint.json)及 `node native/tests/2d-poc/verify-prefab-cpp-runtime.cjs`。

既有缓存专项仍有6个引擎脚本执行区间，组件类型专项仍有2个；另一个字段补丁专项由8个降至4个。这些区间继续记录为残留。本批核心调度栈192字节、V8 执行适配主体192字节，公共分派主体由27,496降至27,304字节；这些诊断数据不代表性能验收。

这一步没有合并源图映射与 Cache 索引表，没有把显式 C++ 图缓存投影成 JSB 创建函数，也没有完成 Euler/全部派生字段、活跃根重定向、嵌套 Prefab/覆盖、Scene/SceneGlobals。Web、JSB 薄壳和序列化职责未改；无新增智能指针或玩家导出。完整 Windows 配置、回退、启动稳定性、性能、其他平台和整帧门禁继续开放。

## 源图与缓存共用目标对象登记表

普通 `NodeCloneContext` 克隆和有序 Cache 执行现在使用同一事务内的原生目标登记表。源 Node/Component 通过源地址映射到表索引，缓存指令通过当前执行段的索引访问表项。`Prefab::CacheContext` 只保留事务引用、段起点和长度，不再持有另一份目标数组或独立释放目标引用。不同执行段追加登记，不覆盖之前的源映射；VM 普通对象仍保留在 VM 投影数组中，不伪造为原生对象。

目标引用统一由事务管理。同一实际对象被多个源或缓存索引引用时，只保留一个事务引用；重复绑定同一索引不增引用，也不能换成另一个对象。源对象的保活与目标引用仍分开，零引用计数的栈对象不转成事务拥有的堆对象。缓存后端的结果准备也登记节点和组件，复用构造时已有的引用，直到批次创建与调用者事务结束才释放。

默认 C++ 缓存入口将调用者的 `NodeCloneContext` 传给实际执行器，并直接执行创建函数私有数据中的原生计划，去掉 C++ → V8 原生创建函数 → C++ 的中转。公开创建函数与原生调用共用 `executeProgram/executeBody`，保留真实用户构造、动态属性、异常、GC 和缓存执行期保活。私有计划数据随原创建函数可达，没有新增全局 VM 强根或玩家接口。

ON/OFF 每侧增加50轮共享登记专项，检查普通源映射、实际目标索引、跨执行段别名、重复引用、失败后的引用平衡和原始异常。两个 VM 的66个脚本入口、72个默认 C++ 入口和普通 Release 结果与上一检查点完全一致。既有核心、缓存、构造、所有权、输入和绘制回归另有记录。[共享登记检查点](acceptance/native-2d-20261201/native-prefab-shared-registry-checkpoint.json)的复验入口为 `node native/tests/2d-poc/verify-prefab-shared-registry.cjs`。

当前 MSVC 缓存执行帧由192增至736字节，V8 执行适配主体由192增至216字节；公共分派外层64字节、主体27,304字节不变。这是对象登记职责合并的诊断成本，尚未进行性能签收。

本批统一目标身份与事务引用，没有统一普通源图发现/分阶段复制与缓存的有序字段、拓扑调度。显式原生快照的脚本投影、活跃根、全部字段、嵌套/覆盖、Scene/SceneGlobals 及完整 Windows/回退/稳定性/性能/平台门禁仍开放。Web、JSB 薄壳、序列化职责未变，没有新增智能指针或内部类型导出。

## 普通图与缓存共用原生依赖执行器

`NodeCloneProgram` 是不导出的 C++ 内部执行器。Schema 只提供对象数、字段数、成员数和依赖索引；Adapter 提供实际构造、字段准备和赋值。执行器统一持有已构造状态、迭代工作栈和继续位置，保持字段接收者在依赖构造前只准备一次、依赖填充后再赋值、循环引用复用已构造对象。无效索引、空成员、回调失败立即停止，原始 C++/脚本异常沿调用者的既有清理边界传播。Schema 不持有 VM 值，不包含序列化格式，也不参与玩家类型导出。

普通 Node 克隆把原有顺序编为事务内的原生操作：构造全部 Node、按原有的子节点优先顺序构造组件、准备投影、检查源对象、清理重定向拓扑、复制 Node/Component 配置、连接子节点、挂载组件、复制元数据/脚本字段、验证目标。操作访问上一检查点的同一目标登记表，继续调用类型自己的原生虚函数；没有构造第二套对象或改变批次创建时点。原生快照捕获与普通复制都通过这一计划执行，已有根的类型与活跃状态前置检查仍保留。

Cache 通过 Schema 直接读取原有字段与依赖，不再维护自己的遍历循环。原生标量写入、动态属性覆盖检查与异常反馈在原来的原生字段适配中完成。两类 Schema 保留各自可观察的构造/赋值顺序，由同一个执行器驱动；没有把普通复制改为缓存的穿插顺序。JSB 不增加执行算法或薄壳代码。

ON/OFF 无 VM 核心测试新增每侧50轮通用执行器轨迹，覆盖非零根索引、循环、共享依赖、一次性准备、非法依赖、空成员、原始异常与构造前拒绝。既有原生快照、脚本协议、普通图、重定向、配置写入和对象引用测试同时运行。两次 VM 的72个 C++ 入口、66个脚本入口及普通 Release 与上一检查点完整结果一致；既有缓存、输入、所有权及绘制回归另有证据。[共享执行器检查点](acceptance/native-2d-20261201/native-prefab-shared-kernel-checkpoint.json)通过 `node native/tests/2d-poc/verify-prefab-shared-kernel.cjs` 复验。

实际 MSVC 栈帧：共享执行器128字节、普通图计划入口216字节、缓存包装712字节、V8 适配主体216字节；分派外层64字节和主体27,304字节不变。这些是独立函数帧，不代表累计调用栈或性能签收。普通克隆增加了事务内的平面操作描述，后续仍需实测构建与执行成本。

本批统一依赖调度和普通图的原生拓扑操作顺序。缓存仍需按有效脚本投影准备拓扑，尚未与普通图共用完整的拓扑提交协议；源图发现、显式原生缓存到 JSB 的投影、全部字段、活跃根、嵌套/覆盖和 Scene/SceneGlobals 继续推进。完整图内核、整帧、当前完整 Windows 配置、回退、稳定性、性能及其他平台门禁不因此签收。Web、序列化职责、公开 API 与 JSB 薄壳不变，无新增智能指针。

## 暂存拓扑导入与组件替换事务

`NodeCloneTopology` 接管普通克隆和缓存结果准备中原先位于绑定的子树导入。核心逐项请求有效的暂存子节点，立即验证空指针、重复节点、祖先回指及已有堆引用，再替换 Native 子数组并完成当前投影票据。重入时出现新票据会继续导入，完成后先提交当前节点的组件，再按原顺序访问子节点。遍历使用迭代栈，所有已借用的堆节点以裸指针和成对引用保活；根允许为栈对象，零引用计数的子节点不能进入拥有强引用的数组。

绑定只读取 VM 私有暂存值、单个数组元素、有效组件属性和原方法，并转交原始异常。重复子节点的检查在下一次元素读取前完成，保留后续 getter 不被调用的停止时点。原始暂存协议只替换 Native 子数组，不凭空补写 parent 字段；它不等同于公开 setParent 的事件流程。每个节点在组件提交后取得子节点遍历快照，期间移除兄弟节点仍有原生引用保护，避免原来递归遍历可变数组的迭代器失效。

组件列表的前缀选择、旧后缀卸载、新后缀挂载、收尾及失败后的逆序回滚由同一核心服务驱动。绑定保留脚本可观察的 Set、some、slice、迭代器、属性读取和用户方法覆盖。挂载或收尾失败时先保存当前 VM 异常，卸载已完成的新后缀并恢复旧后缀；恢复成功转抛原值，恢复失败保持既有的新异常替换规则。核心对 C++ 挂载异常也执行回滚后再抛出。验证或旧后缀卸载失败仍在原停止位置退出。Native Node 数组、组件 owner、生命周期钩子及 Canvas 依赖继续由原有原生方法维护。

子树导入保留已完成的原生变更，后续投影失败不会冒充整图原子回滚；新克隆的发布和失败清理由调用者事务处理。组件后缀替换的回滚范围同原协议，不修改 Web、JSB 薄壳或 serialize/deserialize 职责。新服务不导出到玩家脚本，没有新增智能指针或借用 Node 的 setter。

无 VM ON/OFF 每侧增加50轮拓扑导入和50轮组件替换，每轮后者覆盖正常、挂载返回失败、原始 C++ 异常和收尾失败。另检查重入暂存、读取停止、栈对象拒绝、原生引用平衡及移除兄弟节点时的保活。真实播放器的20个拓扑区间和既有76个组件恢复区间，与修改前冻结播放器在两个 VM 中完整结果一致，当前均无引擎 JS 执行；普通 Release 同组验证。[拓扑核心检查点](acceptance/native-2d-20261201/native-prefab-topology-core-checkpoint.json)通过 `node native/tests/2d-poc/verify-prefab-topology-core.cjs` 复验。

暂存遍历和组件后缀事务已在核心，但普通复制的连接操作、缓存投影、源图发现和全部原生字段还没有成为完整统一的图协议。显式原生缓存的脚本投影、活跃根、嵌套/覆盖、Scene/SceneGlobals 与整帧发布门禁仍开放。当前 MSVC 拓扑导入帧368字节、组件事务72字节；共享执行器128字节和公共分派主体27,304字节保持不变。这些局部验证不签收完整平台、稳定性、性能或发布回退。

## 源图发现与暂存导入共用遍历

普通源图发现和暂存图导入现在共用 `NodeCloneTopology` 的迭代遍历与临时引用保活。Visitor 描述进入、依赖阶段、逐边访问和退出；普通发现把已有身份视为别名，暂存导入保持重复节点报错。可见子边先于组件辅助图，辅助图按组件顺序逐阶段展开，退出时登记本节点的组件后序。因此 Mask 辅助图、提前通过辅助边遇到的可见节点及循环辅助引用，都继续映射到同一实际 Native 身份；可见层级环和重复可见子边在目标构造前拒绝。

组件的内部依赖接口改为枚举节点，不再通过 `includeNode` 递归进入另一层收集；Mask 的唯一现有实现已同步调整。该接口不导出到脚本。源对象在发现期间和后续构造期间分别由遍历与调用者事务保留；零引用计数的栈根仍由调用者负责。组件拥有的 RichText 运行时子图继续按原规则排除。普通发现的边仍在实际访问时登记，保留原来子树、辅助图、兄弟节点及后续拓扑连接的顺序。

新增用例还复现了共享执行器此前未覆盖的顺序问题：调用者先收集独立根 `earlier`，再请求克隆 `requested` 时，真实构造顺序错误地变成 requested → earlier。现在用不对应 Native 实例的控制入口驱动整个操作序列，真实节点按已收集顺序构造；控制入口不增加对象、目标表槽或引用。失败日志、当时的测试二进制和修复前源码随检查点保留。

`Node::onBatchCreated` 同时改为迭代帧，保留进入节点时设置变换标志、访问子节点前更新 siblingIndex 的原顺序，不增加公开接口。无 VM ON/OFF 各验证50轮辅助图别名/后序与预收集根顺序，以及20,000层源图发现和通过既有缓存后端触发的批次创建。深层用例不代表已经验证同深度的完整克隆、销毁或加载流程。真实播放器继续对照拓扑20区间、组件恢复76区间、C++入口72区间、脚本入口66区间和普通 Release；完整结果见[源图发现检查点](acceptance/native-2d-20261201/native-prefab-source-discovery-checkpoint.json)，复验为 `node native/tests/2d-poc/verify-prefab-source-discovery.cjs`。

源图与暂存 Native 拓扑的遍历已共用，V8 编译时字段捕获仍有自己的脚本投影 Schema，全部原生字段、显式 Native 缓存的脚本投影、活跃根、嵌套/覆盖及 Scene/SceneGlobals 尚未完成。缓存、组件类型与字段补丁专项中的6/2/4个引擎 JS 残留继续计数。完整图内核、整帧、Windows 完整队列、回退、稳定性、性能和其他平台门禁保持开放。Web、JSB 薄壳、序列化职责未改，未新增智能指针或内部类型导出。

## Vec3 工厂、克隆与比较

Native 数学入口为 `v3`、`Vec3.prototype.clone`、静态/实例 `equals` 和 `strictEquals` 提供 C++ 实现，继续复用已有原生 `set`。现有数学 JSB 入口只补充类型、方法描述符和工厂声明，没有新增玩家 API、内部类型或独立类薄壳。保留原 Vec3 类型对象、原型构造器和类登记身份，不修改 Web 的 `vec3.ts`。

相等比较保持不同求值顺序：严格比较逐轴读取并短路；近似比较先捕获 a 的三轴、再捕获 b 的三轴，然后逐轴转换并比较。覆盖数值对象的 `Symbol.toPrimitive` 次数/顺序、字符串、BigInt、Symbol、NaN/Infinity、默认/零/负 epsilon 和原始异常。实例 `equals` 仍动态调用原类的静态方法，保留用户静态 getter/替换、接收者与三个参数。`v3` 和 `clone` 保留对象重载、逐成员赋值、当前父构造器和 `new.target`；子类 clone 仍返回基类，工厂派生调用仍返回 Vec3。对照确认，空接收者的赋值也会先执行右侧 getter，既有 `set` 语义保持不变。

冻结 `ad9dd3a7b2` 播放器与当前播放器使用同一新 SDK；两个 VM 的248个专项区间，值、函数形状、getter/转换轨迹及错误结果一致。已迁移 API 的246个区间为零引擎 JS。另两个显式 `direct-constructor` 区间仍执行 `ValueType`/`Vec3`，独立记录为未关闭项，不计入迁移通过范围。连同默认工厂、组件类型、C++/脚本 Prefab 和组件视图回归共966个区间为零；缓存仍有4个残留，通用默认值专项由8降至6，均未新增豁免。

最终 Windows ON、OFF 与普通 Release 构建实际退出0。OFF 的124个专项观测保留完整 TS 路径，语义与 ON 首个 VM 一致；普通 Release 两个 VM 同样通过，执行覆盖和性能另行判断。TypeScript、clang-format 12.0.1 与局部栈门禁通过，分派外层64字节、主体27,368字节。Web SDK 校验值未变。证据见[Vec3 检查点](acceptance/native-2d-20261201/native-vec3-values.json)，复验：`node native/tests/2d-poc/verify-vec3-values.cjs`。

**构造器前置门禁保持开放。** 直接代理 Vec3 会改变公开类型与原类的身份关系；尚存的 `slerp`、`signedAngle`、`project/projectOnPlane`、`generateOrthogonal`、`v3.rotate*` 等路径使用词法 Vec3 调用静态方法。替换构造器前，须先统一这些调用的类型归属、用户静态覆写接收者及闭包缓存行为，再验证直接构造、继承、克隆、类登记和节点变换镜像。之后继续迁移其余 Vec3 API；不得将本批签收为完整 Vec3、完整图或整帧。当前完整 Windows 基线仍为 `1a53408485`，发布回退、启动稳定性、性能、其他平台及整帧门禁保持开放。

## 内置组件默认值工厂的原生创建

Camera、UIRenderer、Sprite、Label、Graphics、RichText、Button、Toggle、ToggleContainer 的18个独立默认工厂增加 Native 声明。JSB 薄壳只提供字段、构造器引用、参数或待克隆的颜色常量；原有序列化属性及工厂函数保持在脚本侧。C++ 绑定适配在初始化时读取已声明属性，按原工厂函数身份建立私有 Map，执行数组创建、值类型构造或动态常量克隆。没有新增玩家 API、内部类型导出、智能指针或 C++ serialize/deserialize 实现，Web 文件不变。

Node/UITransform 原有默认值快速路径优先，其他函数通过身份查找；没有在每个 Node 默认字段前线性扫描组件工厂。用户替换的工厂及 Proxy 不会因名称或函数文本相似而被替换。正常工厂每次创建新值；颜色常量及其 `clone`、构造器的当前父类、`set`/`fromHEX` 覆写仍动态读取。声明引用必须与原工厂一致，区分公开代理与原始构造器：Camera/Button/UIRenderer 使用相应公开颜色/矩形类型，Sprite 的原始 Vec2 和 Label 的公开 Vec2 保留各自的 `new.target`。

专项覆盖全部18个声明、实际复制、用户替换、错误与恢复、颜色 setter/HEX/clone、常量 getter 接收者以及四组父类/构造目标。比较过程中由用户 `equals` 直接检查 C++ 生成的默认值与原工厂值相同、正常默认值没有被跨次复用，避免仅凭最终复制结果掩盖默认值声明错误。数组默认值另核对原工厂的空数组契约。对照也保留原有错误路径中报告后继续或传播原始 Symbol 的结果及实际回调次数，没有更改其错误策略。

冻结 `7c3b7a7ebf` 播放器与当前播放器使用同一新 SDK；两个 VM 共206个专项区间，值、回调顺序和异常结果一致，含引擎 JS 的区间由98降至0。组件类型专项38个区间全部为零，原来两个默认工厂残留消除；连同 C++/脚本 Prefab、组件视图回归共720个区间为零。缓存专项的内置组件编译区间也为零，其他区间结果不变，剩余4个为公开 Vec3 使用及废弃属性日志路径。既有通用默认值专项的8个残留、旧 SDK 缓存路径的6个残留继续计数，没有新增豁免。

最终 Windows ON、OFF 与普通 Release 构建实际退出0。普通 Release 两个 VM 的专项及缓存结果一致，OFF 通过 Widget 回退场景；该范围不等于七配置发布回退。缓存归属/GC 和 VM 重启样本保持基线，TypeScript 与 clang-format 12.0.1 检查通过。原生分派外层64字节、主体27,368字节，默认值适配入口224字节；局部栈诊断不用于整帧性能或完整调用栈签收。

证据见[默认值工厂检查点](acceptance/native-2d-20261201/native-component-default-factories.json)，复验：`node native/tests/2d-poc/verify-component-default-factories.cjs`。后续继续处理公开值类型 API、其余字段与完整图协议，再推进活跃根、嵌套/覆盖及 Scene/SceneGlobals。完整 Windows 队列基线仍为 `1a53408485`；整帧、当前完整队列、发布回退、稳定性、性能及其他平台门禁保持开放。

## 默认断言失败的原生执行

C++ 在识别标准断言后端时，使用诊断状态上的 Native 私有键取得已有格式化状态，接管失败消息的格式化、动态 Error 构造和抛出。私有键随 VM 初始化和清理，不增加脚本属性、玩家接口或公开类型。JSB、Web 与已有兼容快照均未改，没有新增智能指针或 C++ 序列化职责。

断言真值分支先返回，不格式化参数。失败分支保留 rest 参数迭代、legacyCC.js.formatStr 与 apply 的动态覆写、消息转换后再读取全局 Error 的顺序。用户 Error 构造器的实际 newTarget、返回对象、构造器异常和不可构造错误均原样传播；普通后端 getter 和用户替换后端仍是实际调用，替换后端不触发默认格式化。仅匹配现有标准后端时接管，旧 SDK 没有格式声明时沿用原后端路径。

使用上一检查点冻结的真实 Release/DEBUG 两份 SDK，与冻结 `e7c1ba09bb` 播放器对照。每份 SDK 两个 VM、40个断言专项区间的结果与转换/构造轨迹一致，含引擎 JS 的区间均由36降至0。普通 Release 播放器在两份 SDK 下复核一致；OFF 的19个区间执行原 TS 路径，旧 SDK 的两个 VM 仍有36个引擎区间，明确未签收兼容路径零执行。

内置 Camera 专项原有两个 assert-default-failure 残留消除，126个区间全部为零引擎 JS。连同日志/ID、管线、数学、Camera、组件与 C++/脚本 Prefab 的选定回归，共2,490个区间为零。DEBUG 正则覆写的两个兼容区间及缓存属性的两个残留继续计数；OFF 默认值 v1 失败仍按上一检查点保留开放状态。

最终 Windows x64/V8 ON、OFF 与普通 Release 构建及串行正向批次实际退出0。C++ 格式使用 clang-format 12.0.1；失败处理局部栈112字节，转发224字节，分派外层80字节、主体27,192字节。该诊断不代表完整调用栈或性能。正常 Error 的消息、类型和构造行为有对照；移除引擎脚本帧后不声称异常栈文本逐字节相同。

证据见[默认断言检查点](acceptance/native-2d-20261201/native-diagnostic-assert.json)，复验：`node native/tests/2d-poc/verify-diagnostic-assert.cjs`。继续兼容属性计数/转发、覆写内建方法的格式化与完整图协议；完整 Windows 基线仍为 `1a53408485`，完整诊断模块、整帧、七配置回退、启动稳定性、性能及其他平台门禁继续开放。

## 原生日志转发与 ID 消息格式化

Native 平台的 debug 薄壳补充 warn、error、logID、debugID、warnID、errorID、assertID、getError 的既有函数声明与导出。兼容快照只增加状态、DEBUG 标志、消息表和 URL 的声明；C++ 接管普通日志转发与 ID 格式化。原 Web debug.ts 不改，没有新增玩家 API、内部类型导出、智能指针或 C++ 序列化职责。日志模式与后端选择仍由既有 Native 兼容快照配置，尚未声明整个诊断模块完成。

普通转发保留动态后端 getter、undefined 接收者、实际参数及后端返回值。ID 调用保留参数展开、断言真值短路、消息 ID 的重复转换、参数 join、原始异常和 ID 方法的无返回值语义。DEBUG 消息使用现有字典及动态 legacyCC.js.formatStr 入口；标准格式函数、apply 与相关正则/字符串内建方法保持原状时，由 C++ 执行格式替换。用户替换 formatter 或 apply 时仍调用实际用户方法。身份检查使用无副作用的 FunctionProtoToString，不执行用户的函数 toString 覆写。

覆写 RegExp.exec 等方法时，原私有正则对象的身份可被用户观察；该路径保留原格式函数，并继续计入引擎执行。没有将其改记为用户回调或零执行例外。开发中还冻结了函数名称不一致和格式函数源码匹配未命中的播放器/报告：新导出使用原声明的编译后名称，新增匹配条件使用规范化源码。名称、原型 constructor、长度和消息/回调轨迹均与冻结播放器对照。

Windows x64/V8 使用真实 Release 和 DEBUG 两份 SDK。每份 SDK 两个 VM、114个日志专项区间，与冻结 `2f410e63f7` 播放器的结果及函数形状一致；冻结播放器每份有108个区间执行引擎 JS。当前 Release 为零，DEBUG 为两个 format-exec-override 兼容区间，其余112个为零。普通 Release 播放器在两份 SDK 下复核同一结果。OFF 的八个公开格式化区间实际执行 TS，格式化结果一致；私有状态专用用例仅用于直接绑定配置。

Prefab 默认值专项原来两个 warnID 残留消除，34个区间全部为零；缓存仍有两个兼容属性 get/replacePropertyLog 残留。结合原构造、数学、Camera、组件字段与 C++/脚本 Prefab 回归，2,244个选定区间为零引擎 JS。管线设置另外40个区间为零。内置 Camera 专项126个区间中，两个默认断言失败区间仍执行原断言后端/格式代码，冻结播放器同样如此；它们没有计入上述零区间。

ON、OFF 与普通 Release 的最终 C++ 构建实际退出0，正向逐运行器检查均通过。额外 OFF 默认值用例在批次末尾报 ReferenceError: v1 is not defined，故该聚合批次退出1；同一 SDK 的冻结 OFF 播放器实际复现同样失败，日志保留。此项未签收，后续须处理 Native 兼容实例化/JIT 路径，不能据本批的 OFF 日志 API 通过签收完整回退。

TypeScript、Native SDK、DEBUG SDK 和 clang-format 12.0.1 检查分别记录。日志处理移出巨大分派主体：转发240字节、格式416字节、ID 处理336字节；分派外层80字节、主体27,192字节。局部栈诊断不代表完整调用栈或性能。

证据见[日志与 ID 检查点](acceptance/native-2d-20261201/native-diagnostic-ids.json)，复验：`node native/tests/2d-poc/verify-diagnostic-ids.cjs`。继续兼容属性计数/转发、默认断言失败、覆写内建方法的格式化及完整图协议；当前完整 Windows 基线仍为 `1a53408485`，整帧、七配置回退、启动稳定性、性能和其他平台门禁继续开放。

## Vec3 原生构造器与统一模块导入

Native 平台将 `vec3.ts` 的模块导入统一替换为 `vec3.jsb.ts`，math/index 也从该薄壳导出同一 Vec3/v3。薄壳只提供原类型、父类、描述符和类注册表声明，C++ 返回公开构造代理与工厂。原 Web 文件不改；`vec3.legacy.ts` 是与它逐字节相同的 Native 兼容快照，供关闭配置、旧播放器及尚未迁移的方法使用。没有新增玩家类型或接口、智能指针、C++ 序列化职责。

C++ 接管构造的父类调用、newTarget 原型、标量/对象重载和逐轴赋值。保留 null 对象重载异常、falsy 转零、函数参数使用标量分支、任意坐标值、继承 setter 与原始脚本异常。公开构造器、原型 constructor、类名/ID 查询和内置常量共享身份；用户派生类保留实际 newTarget，动态父类返回的对象和错误先于坐标读取处理。工厂和 clone 继续返回基类实例，并保留各自的父类/构造目标语义。

静态自调用和实例 equals 捕获公开构造器，保持用户覆写时的接收者身份。Prefab 默认值比较在保存声明时读取原生 equals 私有捕获的接收者；原 TS 方法仍使用其词法类，保留 Vec2/Quat 既有行为。声明与兼容判断均在 C++，薄壳没有增加运行时算法。

开发中保留了两处 V8 代理原型读取失败：工厂初始化和 Node/Scene 共用数学构造使用原对象接口得到空原型，现改用捕获的 Reflect.getPrototypeOf。另保留旧 SDK 类型身份失败，以及默认值静态比较接收者由 true 变 false 的实际对照证据。旧 SDK 未消费新构造返回值，因此只有提供新类注册声明时才启用构造代理；旧 SDK 保留原类型路径及两个直接构造的引擎 JS 区间，不签收兼容路径零执行。

相同新 SDK 下，冻结 `514af39277` 播放器与当前播放器的两个 VM、68个构造专项区间结果、形状和轨迹一致，含引擎 JS 的区间由56降为0；原248个值操作区间的两个直接构造残留也消除。普通 Release 两个 VM 的构造结果一致，OFF 的34个区间中30个实际执行引擎 JS，回退结果一致。保留/替换/独立释放后的私有缓存回收在 ON、普通 Release 和 OFF 延续通过。

Camera、插值、静态运算、组件字段及 C++/脚本 Prefab 回归合计后，1,984个选定区间为零引擎 JS。缓存残留由4降至2，其他默认值残留由6降至2；剩余分别为兼容属性警告和 warnID 路径，继续按引擎代码计数。完整 Vec3 方法仍未全部迁移。

最终 Windows x64/V8 ON、OFF 与普通 Release 构建及串行验收批次均实际退出0。Native SDK 从本批 TS/配置构建，staged SDK 逐字节核对；TypeScript 与 clang-format 12.0.1 检查通过。原生 Vec3 值/构造处理局部栈520字节，分派外层64字节、主体27,368字节；不据此签收完整调用栈或性能。

证据见[原生构造器检查点](acceptance/native-2d-20261201/native-vec3-constructor.json)，复验：`node native/tests/2d-poc/verify-vec3-constructor.cjs`。本批签收新 SDK 的构造入口和 Native 导入身份，更新此前直接构造门禁。继续清理实际残留引擎路径、剩余数学 API 和完整图协议；完整 Windows 基线仍为 `1a53408485`，整帧、七配置回退、启动稳定性、性能及其他平台门禁保持开放。

## Vec3 缓存随函数保留与释放

本检查点解决下节记录的 ON 缓存回收问题。独立夹具先保留原 signedAngle/slerp 函数并替换公开方法，验证原函数仍可调用；再只保留 signedAngle，最后释放全部函数。两种修改前播放器均保留已移除函数的缓存，实际堆快照显示强引用路径为 Global handles → Camera 坐标回调数据 → vectorDescriptors → Vec3 方法 → 私有缓存。这是安装声明快照被长期运行状态持有，和运算夹具局部作用域无关。

Camera 坐标绑定改为由 C++ 单独建立运行状态，只保留 vector、matrix 和 buffer 的原对象引用。prototype、方法描述符及向量/矩阵静态声明快照仅用于安装校验，不再随回调持有。后端方法仍分别捕获，动态 set、共享缓冲区、接收者、输出身份与读写顺序不变。JSB 声明和 Web 源码均未改，没有新增产品导出、智能指针或 C++ 序列化职责。

Windows x64/V8 ON 的两个 VM、普通 Release 的两个 VM 和 OFF 的一个 VM 均验证：保留函数时缓存可达；替换公开方法后保留的函数继续工作；仅保留 signedAngle 时 slerp 缓存回收；最后释放 signedAngle 后两个缓存均回收。保留阶段堆快照仅有 signedAngle 的标记对象，引用来自实际保留函数；释放后的 ON、普通 Release、OFF 快照均没有标记缓存。修改前快照中两个标记对象及 vectorDescriptors 引用链保留为负向证据。

堆快照写出与路径分析工具只编译到 PoC 探针播放器，不进入引擎导出接口。它们用于证明存活对象的引用来源和释放后对象消失，不作为性能数据。此处签收 Vec3 缓存的函数保留、替换、独立释放与 VM 重建范围；其他绑定快照的保活及完整运行时内存门禁仍须按各自证据验证。

最终 ON/OFF 与普通 Release 构建及串行验收批次实际退出0。Camera 坐标124个区间和视图110个区间与同 SDK 的冻结播放器结果一致；加上插值、静态运算、值操作及所选组件/Prefab 回归，共1,914个区间为零引擎 JS。OFF 的62个坐标区间实际执行引擎 JS，回退结果一致。局部栈仍为分派外层64字节、主体27,368字节、坐标处理568字节。直接构造的两个引擎 JS 区间、缓存4个残留及其他默认值6个残留不变。

证据见[缓存保留与释放检查点](acceptance/native-2d-20261201/native-vec3-cache-owner.json)，复验：`node native/tests/2d-poc/verify-vec3-cache-owner.cjs`。继续原生构造器的类型身份、派生和动态回调接收者验证，再接其余 Vec3 API。当前完整 Windows 队列仍以 `1a53408485` 为基线；完整 Vec3、图协议、整帧、七配置回退、启动稳定性、性能与其他平台门禁保持开放。

## Vec3 夹角、插值与私有缓存

C++ 接管 `angle`、`signedAngle`、`slerp` 和 `transformQuat`，沿用现有 Vec3 类型和元数据入口。`signedAngle` 的一个交叉积缓存，以及 `slerp` 的三个 Vec3 缓存和一个普通四元数字段对象，分别存放在对应绑定函数的私有状态中；不新增静态原生根、玩家可见缓存或 JSB 接口。缓存只在安装阶段创建，运行时共享缓存并保留原有重入行为。四个静态方法不读取调用者的 `this`，因此不接入用于严格实例接收者的永久代理登记。Web、JSB 源码与序列化职责不变，没有新增智能指针。

保留逐次 getter、逐项计算和输出别名，四元数变换不提前读取全部输入，也不提前转换用户对象。夹角按原次序重新读取坐标；有符号夹角动态取得 angle、cross、dot，正分支原样返回 angle，负分支保留 Number/BigInt 取负。插值保留零向量、同向、反向和一般分支，以及动态方法取得、用户数值转换和最终返回值的次序。反向分支的四元数缓存经 transformQuat 用户覆写可被观察和修改，仍在原位置逐字段更新，重入时复用同一对象。

冻结 `4444b6593d` 播放器与当前播放器使用同一 SDK。两个 VM 共298个专项区间，含引擎 JS 的区间由290降至0；其余8个为原本就不进入函数体的禁止构造检查。函数描述符、匿名函数名称、不可构造性、任意调用接收者、原始 Symbol 异常、类型转换和回调轨迹一致。三角函数与数值结果以小数点后10位比较，并单列 NaN、Infinity、BigInt 与负零，不声称跨数学库逐位相同。普通 Release 结果一致；OFF 的149个专项区间中145个实际执行引擎 JS，数值与调用顺序一致。与静态运算、默认工厂、组件字段及 C++/脚本 Prefab 回归合计，1,680个区间为零引擎 JS。

缓存跨调用、重入和 GC 的保活已观察通过。运算测试返回独立作用域后，额外验证仅保留 signedAngle、先释放 slerp，最后释放 signedAngle；ON 的旧、新播放器和普通 Release 中两个缓存仍可达，OFF 中两者均随各自函数释放后回收。删除函数后的 ON 回收未签收。这些 GC 观察单独记录，不作为数值回退失败或内存门禁通过。尚需排查既有声明/函数保活关系，验证释放和 VM 重建；不能据此关闭构造器的缓存归属前置门禁。

最终 Windows x64/V8 ON、OFF 与普通 Release 构建和串行运行批次均实际退出0。新增三个 Vec3 处理函数的独立栈诊断：值操作488字节、静态运算360字节、夹角/插值584字节；分派外层64字节、主体27,368字节。该诊断不代表完整调用栈或性能签收。直接 Vec3 构造的两个区间、缓存4个残留及其他默认值6个残留保持不变。

证据见[夹角与插值检查点](acceptance/native-2d-20261201/native-vec3-interpolation.json)，复验：`node native/tests/2d-poc/verify-vec3-interpolation.cjs`。完整 Windows 队列仍以 `1a53408485` 为基线；直接构造器、其他 Vec3 API、完整图、整帧、七配置发布回退、启动稳定性、性能与其他平台门禁继续开放。

## Vec3 静态运算与投影依赖

在保留原 Vec3 类型对象的前提下，C++ 接管16个静态方法：`copy`、`add`、`subtract`、`multiply`、`divide`、`multiplyScalar`、`scaleAndAdd`、`lerp`、`normalize`、`dot`、`cross`、`len`、`lengthSqr`、`project`、`projectOnPlane` 和 `generateOrthogonal`。既有静态 `set` 继续使用原生实现，不重复计入新增范围。绑定使用已有私有元数据和初始化入口，JSB 薄壳与 Web 源码均未修改，没有新增玩家接口、智能指针或 C++ 序列化。

适配保留输出与任一输入共用对象的逐轴读写顺序，以及 getter、类型转换、Symbol 异常和用户覆写。`lerp` 保留同一轴的第二次输入读取；投影先取得外层方法，再执行内层动态调用，原样返回用户覆写结果。正交向量生成先取得 `set`，再执行一元取负，最后动态取得 `normalize`。私有取负辅助函数保留 Number、负零和 BigInt 的转换行为，不导出到脚本。归一化的比较、零分支与开方也保留原始转换及异常顺序。

Windows x64/V8 的最终 ON、OFF 与普通 Release 构建均实际退出0。同一冻结 SDK 下，对照 `6da7daef67` 播放器，两个 VM 的416个专项区间具有一致的数值、函数形状、输出别名与回调轨迹；含引擎 JS 的区间由394降为0，其余22个原为原生 `set`。普通 Release 结果一致；OFF 的208个区间全部实际执行引擎 JS，回退结果一致。所选工厂、组件字段、C++/脚本 Prefab、Widget 与已迁移 Vec3 值操作回归合计后，1,382个区间为零引擎 JS。

直接 `new Vec3` 仍有两个明确记录的引擎 JS 区间；缓存残留仍为4，其他默认值残留仍为6。本批消除了投影及正交生成的静态自调用前置依赖，但尚未处理 `slerp`、`signedAngle` 的闭包缓存及其余角度、四元数和旋转辅助调用。继续保留原构造器，待缓存归属、重入和用户回调接收者验证完成后再迁移构造。MSVC 外层64字节、主体27,368字节的局部栈检查通过，未签收完整调用栈或性能。

证据见[静态运算检查点](acceptance/native-2d-20261201/native-vec3-static.json)，复验：`node native/tests/2d-poc/verify-vec3-static.cjs`。最终逐运行器报告与成功日志齐全，聚合运行进程的终态标识未恢复，记录中明确说明。完整 Windows 队列仍以 `1a53408485` 为基线；完整 Vec3、图协议、整帧、七配置发布回退、启动稳定性、性能与其他平台门禁继续开放。

## Widget 转发与组件视图读取

Widget 的 Native 薄壳在定义完成后，通过既有私有初始化入口提供原型与属性描述符。薄壳仅新增声明信息；26个公开/薄壳访问器和 `setDirty`、`updateAlignment` 的适配由 C++ 完成，继续调用已有原生 Widget API。原生状态、绝对值转换、对齐和脏标记仍由 Widget/WidgetManager 管理。没有新玩家 API、内部类型导出、智能指针或 C++ 序列化实现，Web 实现不变。

适配保留 `_target` 的存储写入与 `target` 的公开写入差异、六个 `_isAbs*` 别名、只读 stretch 属性、动态 `_native`/方法读取、方法接收者与参数、setter/方法的无返回值语义。用户替换、原始 Symbol 异常、严格接收者错误和函数的名称/长度/可构造性均对照冻结播放器。开发中原生代理版本的 setter `prototype.constructor` 身份问题以冻结二进制实际复现，修正后 setter 与普通方法的原型构造器均指向公开函数自身。

同时接管 Mask 的 `type` getter，以及 UITransform 的 `contentSize`、`anchorPoint`、`anchorX`、`anchorY` getter。保持 Size/Vec2 视图身份和动态字段语义，不预先复制或转换脚本值。组合场景原来由用户尺寸回调触发的两个引擎 `contentSize` 读取已消除；两个用户 `onSize` 回调仍实际执行。本批没有迁移这些属性尚存的其他 setter 或 Mask 的其余公开方法。

Windows x64/V8 的最终 ON、OFF 与普通 Release 构建均实际退出0。相同新 SDK 下，冻结 `15518f1714` 播放器与当前播放器的两个 VM、338个专项区间结果及函数形状一致，含引擎 JS 的区间由334降至0。选定渲染、颜色、Widget 操作、C++/脚本 Prefab 回归及组合尺寸观察另922个区间为零，共1,260个；实际 Widget 启停/重挂/目标/销毁、渲染与缓存结果保持基线。普通 Release 两个 VM 验证同样的公开语义与缓存结果，不用于执行覆盖或性能结论。OFF 验证实际组件状态、视图读取与覆写；原生 facade 的借用调用专项只用于直接绑定配置。

新 Native SDK 从最终源文件重新构建并逐字节核对。旧 SDK 没有 Widget 的末尾声明信息，仍兼容原转发路径；338个兼容区间中仍有304个执行引擎 TS，明确未签收零执行。缓存仍有6个残留区间，组件类型专项仍有2个默认工厂残留；不得把本批的局部零执行推广为完整图或整帧结论。MSVC 分派外层64字节，主体由27,304增为27,368字节；局部栈门禁通过，不代表完整调用栈、性能或平台签收。

证据见[字段访问检查点](acceptance/native-2d-20261201/native-widget-properties.json)，复验：`node native/tests/2d-poc/verify-widget-properties.cjs`。完整 Windows 队列基线仍为 `1a53408485`；全部字段/默认工厂、完整图协议、活跃根、嵌套/覆盖、Scene/SceneGlobals、启动稳定性、七配置回退、性能、其他平台及整帧发布门禁保持开放。

## 原生颜色默认值比较

`Color.equals` 在 Native Director 路径通过既有公开方法的原生绑定执行。没有新增脚本类型或 API，Web、JSB 薄壳和序列化职责不变。V8 适配层保留动态属性读取和原始异常；不把任意脚本输入预先转换成 `cc::Color`，避免改变 getter、短路和严格相等的行为。

与冻结的 `8f7244ad77` 播放器逐项对照：先读取一次接收者 `_data`，再检查参数；falsy 参数返回原值，包括 `undefined`、`null`、`-0`、`NaN` 和 `0n`。逐通道比较在首个不相等值停止，前一 getter 修改后续通道时读取修改后的值，替换接收者的 `_data` 不影响已经捕获的存储。严格接收者错误、用户 getter 的 Symbol 异常、方法描述符、继承、用户替换、GC 和 VM 重启均有专项覆盖。

Windows x64/V8 的 ON、OFF 与普通 Release 构建均实际完成。ON 两个 VM 共74个颜色比较区间没有引擎 JS，冻结播放器其中72个执行 TS `equals`；用户 getter 和用户替换仍按需执行。颜色构造/视图、Button 绑定/输入、原生字段、脚本构造和 C++ Prefab 的选定回归另外552个区间也保持零引擎 JS。普通 Release 验证同一比较、缓存与 C++ Prefab 的结果，不用于执行覆盖或性能结论。

Prefab 缓存的构造及复制结果与上一检查点一致。两个 VM 的4个内置组件编译/复制区间移除了 `Color.equals`，但仍有其他引擎 TS；缓存专项仍有6个残留区间，没有扩大零执行豁免。其余字段、默认工厂、完整图协议、活跃根、嵌套/覆盖、Scene/SceneGlobals 和整帧/发布门禁继续开放。MSVC 分派外层64字节、主体27,304字节保持不变，局部栈诊断不代表整帧性能或完整调用栈签收。

证据见[颜色比较检查点](acceptance/native-2d-20261201/native-color-equals.json)，复验：`node native/tests/2d-poc/verify-color-equals.cjs`。本批是选定路径验证，未重跑完整 Windows 配置及七配置发布回退，完整队列基线仍为 `1a53408485`。

## 变换值类型补丁的核心执行

Cache 字段可携带逐成员的原生数值写入指令。执行器仍先准备一次目标值类型对象，再按原有顺序逐个解析依赖、检查当前属性和赋值；前一成员中的用户 setter 可以覆盖后一成员，后者会重新检查。缺省成员没有指令，因此实际用户构造器写入的值不会被整个 Vec3/Quat 替换或覆盖。

`_lpos`、`_lrot`、`_lscale` 的十个数值成员直接写入 Node 已有的双精度原生变换镜像。该镜像与权威浮点变换分离，批次创建继续在原同步点提交，避免提前发出变换事件、取整或改变活跃对象的状态。VM 适配器只检查当前成员的 setter 是原生坐标 setter、其捕获偏移与轴索引一致，且 Float64Array 的实际后备内存属于这个 Node。用户 getter 在准备接收者时照常执行一次；坐标属性覆盖、Proxy、外部 Node 的缓冲区、数据属性和无法确认的值继续执行原属性赋值，不触发额外 getter 或 Proxy 探测。

无 VM 核心测试覆盖每配置50轮十个精确 double 写入、一次接收者准备、引用平衡、浮点变换提交时机及异常停止。真实 JSB 专项使用修改前冻结播放器对照完整结果和轨迹，并检查实际核心写入，涵盖用户 Node/ScriptComponent、坐标覆盖、成员间覆盖、目标 getter、Proxy、外部内存、GC、构造/取值/赋值异常及逐成员默认省略。检查点与复验入口见[变换成员证据](acceptance/native-2d-20261130/native-prefab-transform-members-checkpoint.json)和 `node native/tests/2d-poc/verify-prefab-transform-members.cjs`。

本批没有合并 NodeCloneContext 源图、缓存索引与拓扑执行，也没有接管 Euler、其余配置或非数值成员的全部写入。完整 Prefab、嵌套/覆盖、Scene/SceneGlobals 及整帧发布门禁仍开放；Web、JSB 薄壳、序列化和玩家导出不变。

缓存回归同时发现并修复了上一缓存归属检查点中的 GC 上下文问题。修改前播放器和本批初版都出现 `0xc0000005`；独立原生调试启动器捕获到同一 V8 故障地址，调用链为 GC 前回调 → `synchronizeNativePrefabCache` → 属性描述符查询。同步现在先确认当前 Context 存在并进入该作用域；Context 暂时为空时跳过属性查询，外部引用的根判定和函数弱回调清理仍执行，后续有 Context 的缓存访问继续同步。修正后的同一诊断路径连续五次正常退出，再由正式运行器重复验证缓存及 GC/VM 生命周期。失败日志、旧播放器、转储和诊断源码随检查点保留；该局部修复不关闭此前空日志启动失败及完整运行稳定性门禁。

## 公开绑定与薄壳检查点

产品提交 `a7a5ee2186` 将公开 Prefab 接到 `jsb.Prefab`，通过原生构造代理保持必须使用 new、实际派生原型及唯一类注册。Native 专用 `prefab.jsb.ts` 只补充 data、optimizationPolicy、persistent 的序列化/编辑器元数据和运行时引用；旧播放器及 Director OFF 使用与共享源码逐字节一致的 Native 专用兼容快照。Web 的 Prefab 源码不改。

C++ 接管构造、模板数据访问、计数、validate、createNode、compileCreateFunction、_doInstantiate、_instantiate、initDefault 和 onLoaded 的控制。默认数据是原生 Node 强引用；V8 私有槽保留对应包装对象和原接口允许的非 Node 兼容值。原生模板变更通知使旧包装缓存失效。生成绑定只增加玩家可见的 Prefab 与三个属性，图上下文、计数访问器和变更回调均不导出。

本批尚未替换 JIT 编译器/生成函数、PrefabInfo 构造、嵌套展开和目标覆盖。它们仍按实际进入引擎脚本计数，不能因为控制方法已经在 C++ 就标为完整 Native。单独保留原生构造、数据、策略、借用 validate、分支控制和异常路径的零脚本断言；加载与序列化区间不混入这些零区间。

GC 对照确认，原生缓存持有期间模板包装对象与用户字段保持身份；清空 data、移除缓存及无组件的 Asset/Node 元数据环可回收。但带 ScriptComponent.peer 回指 Node 的环在旧、新播放器都被现有 mountedReceivers 保活表保留。这是未关闭的生命周期问题；当前没有接受该 GC 门禁，也没有将这些组件当作用户脚本执行例外。

后续先修复模板的脚本组件保活关系，验证原生与脚本所有权、解绑、场景重挂和 VM 重启，再推进 Native 缓存计划与嵌套算法。仅原生 C++ Asset 指针持有期间的脚本字段追踪也须单独证明，不能由原生缓存持有包装对象的通过结果代替。

后续所有权检查点已将挂载接收者接入 Node/组件私有可达图，并按图外原生引用更新脚本根。同一 SDK 的脚本组件环现已在两个 VM 中回收；原始 C++ Prefab、Node、Component 引用保活和释放、模板解绑、重挂及 VM 清理另有11组专项。排查中发现的 V8 弱回调物理析构崩溃已修复并保留失败证据。此结论更新上述公开绑定检查点的局部 GC 状态；完整平台、稳定性、性能及整帧门禁继续开放，见[所有权职责与检查点](native-component-ownership.md)。

30个专项区间与旧播放器的完整行为一致，执行引擎脚本的区间由26个降至6个，余下为 initDefault 的 PrefabInfo、onLoaded 和反序列化。既有50个 Prefab/脚本构造区间由38个降至26个，包含模板元数据复制与缓存函数，继续计入。已有1,570个区间及8个触摸包保持零引擎脚本执行；Core ON/OFF 各四项测试、克隆、Component API、Canvas、旧 SDK、普通 Release 及关闭配置回归另有证据。处理函数栈帧296字节，主体仍为27,496字节、外层64字节；47项 Jest、tsc 与 clang-format 12.0.1 分别记录。

本轮还保留一次日志为空、退出 `0xc0000008` 的启动失败；相同冻结播放器随后通过完整添加组件专项。没有据重跑通过关闭启动稳定性门禁，诊断启动的环境与正式探针运行也不等同。完整原始证据见[绑定检查点](acceptance/native-2d-20261130/native-prefab-binding-checkpoint.json)，复验命令为 `node native/tests/2d-poc/verify-prefab-binding.cjs`。这些证据仅签收类型绑定与已验证控制路径，不签收完整 Native Prefab、脚本环 GC 或整帧发布。
