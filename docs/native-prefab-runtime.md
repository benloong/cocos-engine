# Native Prefab 迁移

产品提交 `ee6d6c459d` 建立 `cc::Prefab : Asset` 的 C++ 对象和克隆事务。初始核心检查点尚未导出到脚本；后续公开绑定、缓存与嵌套进展及未关闭门禁见下文。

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

## 公开绑定与薄壳检查点

产品提交 `a7a5ee2186` 将公开 Prefab 接到 `jsb.Prefab`，通过原生构造代理保持必须使用 new、实际派生原型及唯一类注册。Native 专用 `prefab.jsb.ts` 只补充 data、optimizationPolicy、persistent 的序列化/编辑器元数据和运行时引用；旧播放器及 Director OFF 使用与共享源码逐字节一致的 Native 专用兼容快照。Web 的 Prefab 源码不改。

C++ 接管构造、模板数据访问、计数、validate、createNode、compileCreateFunction、_doInstantiate、_instantiate、initDefault 和 onLoaded 的控制。默认数据是原生 Node 强引用；V8 私有槽保留对应包装对象和原接口允许的非 Node 兼容值。原生模板变更通知使旧包装缓存失效。生成绑定只增加玩家可见的 Prefab 与三个属性，图上下文、计数访问器和变更回调均不导出。

本批尚未替换 JIT 编译器/生成函数、PrefabInfo 构造、嵌套展开和目标覆盖。它们仍按实际进入引擎脚本计数，不能因为控制方法已经在 C++ 就标为完整 Native。单独保留原生构造、数据、策略、借用 validate、分支控制和异常路径的零脚本断言；加载与序列化区间不混入这些零区间。

GC 对照确认，原生缓存持有期间模板包装对象与用户字段保持身份；清空 data、移除缓存及无组件的 Asset/Node 元数据环可回收。但带 ScriptComponent.peer 回指 Node 的环在旧、新播放器都被现有 mountedReceivers 保活表保留。这是未关闭的生命周期问题；当前没有接受该 GC 门禁，也没有将这些组件当作用户脚本执行例外。

后续先修复模板的脚本组件保活关系，验证原生与脚本所有权、解绑、场景重挂和 VM 重启，再推进 Native 缓存计划与嵌套算法。仅原生 C++ Asset 指针持有期间的脚本字段追踪也须单独证明，不能由原生缓存持有包装对象的通过结果代替。

后续所有权检查点已将挂载接收者接入 Node/组件私有可达图，并按图外原生引用更新脚本根。同一 SDK 的脚本组件环现已在两个 VM 中回收；原始 C++ Prefab、Node、Component 引用保活和释放、模板解绑、重挂及 VM 清理另有11组专项。排查中发现的 V8 弱回调物理析构崩溃已修复并保留失败证据。此结论更新上述公开绑定检查点的局部 GC 状态；完整平台、稳定性、性能及整帧门禁继续开放，见[所有权职责与检查点](native-component-ownership.md)。

30个专项区间与旧播放器的完整行为一致，执行引擎脚本的区间由26个降至6个，余下为 initDefault 的 PrefabInfo、onLoaded 和反序列化。既有50个 Prefab/脚本构造区间由38个降至26个，包含模板元数据复制与缓存函数，继续计入。已有1,570个区间及8个触摸包保持零引擎脚本执行；Core ON/OFF 各四项测试、克隆、Component API、Canvas、旧 SDK、普通 Release 及关闭配置回归另有证据。处理函数栈帧296字节，主体仍为27,496字节、外层64字节；47项 Jest、tsc 与 clang-format 12.0.1 分别记录。

本轮还保留一次日志为空、退出 `0xc0000008` 的启动失败；相同冻结播放器随后通过完整添加组件专项。没有据重跑通过关闭启动稳定性门禁，诊断启动的环境与正式探针运行也不等同。完整原始证据见[绑定检查点](acceptance/native-2d-20261130/native-prefab-binding-checkpoint.json)，复验命令为 `node native/tests/2d-poc/verify-prefab-binding.cjs`。这些证据仅签收类型绑定与已验证控制路径，不签收完整 Native Prefab、脚本环 GC 或整帧发布。
