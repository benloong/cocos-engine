# Native Component 默认访问与组件查询

**历史归档。** 下文保留对应提交、配置、实现和实测结果。文中的未完成项和后续顺序均为对应检查点的记录。现行 Native 工作见[R7 退场清单](native-binding-convergence-plan.md#r7-c-与-jsb-过渡文件退场清单)及[R8 纯内置发布验收](native-binding-convergence-plan.md#r8-纯内置发布验收)。

产品提交 `23a82aa9ee` 接续 `327fb085ea`，将 Component 的默认名称、原型 enabled 访问、五个 Node 查询/添加转发和七个生命周期访问器迁入 C++。既有 internalOnDestroy、实例启停、调度与销毁路径继续复用原生实现。兼容保留的脚本资源占位、onLoad 状态掩码及渲染场景查询也不再执行默认 TS 方法。JSB 只增加能力元数据；共享 Component 和 Web 实现不变。

## 对象与调用职责

Node 仍以原有强引用数组持有 Component。查询返回同一原生组件的脚本薄壳，ScriptComponent 保留真实用户类身份；本批不增加组件类型、数组或所有权模型。

C++ 名称访问保留 `_name` 的短路和重读、实际类名查询、点号裁剪、Node 重读及模板字符串的转换顺序。原生字符串字段沿用原有类型校验；借用原型访问器的普通对象仍保留实际字段值，不强制转成字符串。

五个转发方法读取实际 `node` 和其实际方法，以 Node 为接收者，仅转发一个参数，并返回原始结果。不会绕过用户对 Node 方法或 getter 的覆写。单个子组件查询沿用只查子节点的行为；多个子组件查询沿用包含当前节点的行为。

生命周期访问器返回实际字段，不绑定、不缓存，也不主动调用回调。原型 enabled setter 保留严格比较、写入后再查询层级状态、实际调度器方法选择和 undefined 返回值；已安装的实例访问器仍由原有 C++ 激活事务驱动。getter、setter、用户方法抛出的原始值继续传播，失败前的写入与回调顺序不变。

本批没有新增生成绑定方法或实现类型导出，没有智能指针、NativeComponent、setBorrowedNode 或 C++ 序列化。`_instantiate` 仍由后续 Prefab/克隆路径一起处理，旧 SDK 和 Director OFF 保留默认 TS 路径并计入脚本执行统计。

## 证据与复验

专项覆盖39种操作、两次 VM，共78个区间。同一 SDK 的新旧播放器完整行为样本一致；有引擎脚本的区间由76个降至0。旧 SDK 为76个、仅组件 Native/Director OFF 为78个，保留正校准；普通 Release 没有执行探针，只比较行为。带探针的 Native ON/OFF、仅组件 Native，以及普通 Release ON → OFF → ON 和恢复后的 ON 分别归档。

既有1,570个区间、8个触摸包、Canvas 清理52个区间、构造、添加组件、克隆、Prefab、组合绘制、Camera/Canvas 和 Widget 回归通过。添加组件的空/未知类名仍有 requiring-frame 诊断残留，没有从计数中豁免。47项 Jest、完整 tsc、clang-format 12.0.1 改动范围及 MSVC 栈检查分别通过。新处理函数栈帧为200字节，派发主体仍为27,496字节、外层64字节；未改变链接器栈或限制调用深度。

Native SDK SHA-256 为 `6f26fc9caa29edbf8cf1e3ae5824ac4cf674bcc9404e0edec75ce774ca24cd1e`；Web 包哈希不变。C++ 核心类、布局和无 VM 测试源码未改，沿用前批核心检查点，不声称重新运行核心测试。

复验：`node native/tests/2d-poc/verify-component-public-api.cjs`。最终源码、播放器、SDK、构建终态、编译宏、生成绑定清单与原始日志见[专项检查点](acceptance/native-2d-20261130/native-component-public-api-checkpoint.json)。对象模型宏按全部引擎与消费方编译单元校验；Director 宏按现有 CMake 的源文件清单校验。GL 测试使用既有互斥锁串行运行，构建真实退出0后才使用快照。

本批不关闭整帧发布门禁。下一步接 requiring-frame/加载诊断、Component._instantiate、Native Prefab 和 Scene/SceneGlobals。实现类型与接口的隐藏审计、完整当前源码 Windows 队列、启动稳定性、性能及 Debug/Editor/其他平台支持仍需完成。
