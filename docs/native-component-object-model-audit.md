# Native 组件对象模型收口审计

2026-11-30，源码基线 `1a53408485`。此文记录整帧最终目标仍未满足的对象模型要求，供完整 Windows 队列后的实施使用。执行覆盖率为零只说明已测路径没有引擎脚本，不能替代对象所有权和原生核心能力的验收。

## 当前源码证据

| 对象或入口 | 当前状态 | 尚未满足的最终要求 |
| --- | --- | --- |
| [Component](../native/cocos/core/component/Component.h) 与[实现](../native/cocos/core/component/Component.cpp) | Node 已持有组件强引用数组，但 Component 仍用组件 ID 是否为空区分两种路径；setNode、setEnabled、销毁和节点销毁仍判断 isManagedComponent。 | Native 默认路径不依赖这一判断，不保留一套游离于 Node 组件数组之外的组件生命周期。 |
| [RichText::Segment](../native/cocos/2d/components/RichText.cpp) | Segment 持有 Node，以及独立的 UITransform、Label 或 Sprite；这些组件以 unique_ptr 构造后直接 setNode。测量字体还持有一个独立 Label。 | 内置组件遵循统一组件模型；实现辅助对象留在 C++，不成为额外的脚本类型。修改这一范围时使用裸指针和显式引用管理。 |
| [Node::instantiate/onBatchCreated](../native/cocos/core/scene-graph/Node.cpp) | C++ 核心入口仍含 CC_ABORT 和未实现注释；当前脚本公开入口使用绑定中的 Native 克隆与恢复算法。 | 建立不经 JSB 构造内部对象的原生节点/内置组件复制能力，并以无 VM 测试证明；不能仅将绑定层零脚本当作核心入口已完成。 |
| [Prefab](../cocos/scene-graph/prefab/prefab.ts) | 仍是共享 TS Asset 子类，持有 data、策略、创建函数与次数；没有 Native 专用 Prefab 薄壳及原生 Prefab 类。 | 原生平台使用 C++ Prefab 对象与运行时实例化；JSB 保留公开类型、类元数据和序列化接入，Web 不改。 |
| [Component JSB](../cocos/scene-graph/component.jsb.ts) | 用户组件的 super 仍经过 TS ScriptInstance 和 Component 字段初始化。 | C++ 处理引擎基类构造、身份和状态安装；仅用户构造体、字段初始化及实际用户回调执行脚本。内部 ScriptComponent 不新增公开脚本构造器。 |

这些是源码审计发现，不是新完成的功能。现有生命周期、API 和渲染验收继续按原范围保留。

同日已完成[构造失败基线](acceptance/native-2d-20261130/native-prefab-script-construction-baseline.json)：Native ON 的50 个区间全部执行引擎脚本，四种配置行为一致。该基线覆盖用户基类构造、类型检查、PrefabInfo、JIT 首次编译与缓存函数；不依赖私有计数/缓存作为公开合同。完整 Windows 队列和12 项核心测试已在 `1a53408485` 上验收，后续从下列第三项开始收口对象模型。

## 实施约束与依赖

1. 先完成当前源码的完整 Windows 队列、普通 Release 回退、12 项无 VM 核心测试和查询身份验证。队列期间不改产品源码，保留失败队列和原始证据。
2. 建立 ScriptComponent/Prefab 实际构造基线：注册及匿名用户类、派生类、用户构造异常、Node 克隆、三种公开优化策略、引用重定向和 createNode 回调。私有缓存与计数只作诊断，不将它们固化为脚本公开接口。加载和反序列化单列，不能借此跳过运行时实例化的脚本执行。
3. 收口内部组件创建与所有权。RichText 的段节点使用 Node 所有的真实组件；测量服务等实现对象留在 C++，按职责复用渲染内核。逐项核对构造、挂载、启停、重建、释放和重入，消除默认 Native 组件对 isManagedComponent 的依赖。不能通过换一个同义状态位、添加 NativeComponent 或 setBorrowedNode 绕过要求。OFF 回退与历史后端仍须独立验证。
4. 完成原生节点/组件复制核心，再接入 C++ Prefab。复制原生运行时状态、子节点和组件引用，保持挂载顺序、资产引用及未激活状态；ScriptComponent 的用户构造与用户字段通过私有绑定回调接入。复制不实现 C++ serialize/deserialize，也不将引擎默认组件的构造交给 JSB。
5. C++ Prefab 继承 Asset，以裸指针及成对引用管理模板 Node；缓存和实例化计划为 Native 私有实现。公开 data、策略、persistent、validate、createNode、compileCreateFunction 等入口按现有语义验证；序列化字段由 Prefab.jsb.ts 接入。原生缓存不通过新增脚本类、构造器、字段或管理服务导出。
6. C++ 接管用户组件的引擎基类构造。保留公开 Component 的注册身份、用户继承、newTarget、字段初始化顺序和原始异常；内置 Native 组件仍只能访问，不能从脚本继承。随后再次核对 UI/Root/注册表的状态权威和内部导出清单。

## 必须提供的证据

- 无 VM 的组件数组唯一所有权、引用释放、克隆和 Prefab 实例化验证；内置组件复制不依赖脚本类型工厂。
- 真实 Native 播放器中的构造、克隆、重建、启停和销毁区间；用户构造体保持可观测，默认引擎构造与辅助函数没有脚本执行。
- 真实 RichText 文本/图片布局、字体和共享图集、点击、层级变更、重入与销毁，以及现有数值/像素回归。所有权调整不能仅以没有崩溃作为验收。
- 公开类及实例身份、序列化往返、GC 与 VM 重启，三配置及普通 Release 回退。Native 接口清单不得新增实现类或内部管理服务。
- 按当前源码重新验证完整 Windows 队列；DEBUG/Editor、真实平台输入与像素、其他平台保留各自门禁。全部通过前不签收整帧最终目标。
