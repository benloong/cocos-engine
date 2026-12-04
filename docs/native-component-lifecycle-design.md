# Native Component 生命周期统一管理设计与实施计划

**原始版本统一（2026-12-02）。** 本文及其后续实施、约束/越界对比统一以 `d0a2554f5` 为原始版本，遵守[总计划的对比口径](native-binding-convergence-plan.md#原始版本与对比口径2026-12-02-统一)。原文阶段、审计快照、实际被测与签收提交保留真实值，不作为其他原始版本；后续执行以总计划当前约束为准。

本计划仅对 `d0a2554f5` 后新增的 C++ 代码禁用 RTTI 和 C++ 异常，原始代码沿用既有实现与编译选项。各阶段按[新增代码的验收口径](native-binding-convergence-plan.md#新增代码的语言约束)核对差分。

初稿于 2026-11-16，2026-12-01 按后端无关核心、脚本抽象与 SWIG 重定后续计划。

**当前重定计划。** 按[Native 对象系统、脚本抽象与 SWIG 实施计划](native-binding-convergence-plan.md)的 R0–R8 推进，先定义核心侧脚本任务契约，沿用原始 se 现有功能（不新增），再完成核心及生成绑定。se 与 Native C++ 对象保持原有融合，原有共享缓冲区、actor、se 包装身份与包含关系不做隔离重构；新增调用复用原始 se，不扩展具体 VM 业务；JSB 保留元数据与序列化接入。已有组件及零脚本检查点保留原范围，Windows/V8 不能外推后端无关性。R1 已完成[结果合同验收](acceptance/native-r1-20261202/r1-closeout.json)，R2 已完成[Object/Node/Component 核心验收](acceptance/native-r2-20261202/incremental-object-lifecycle.json)。R3 现按生成绑定和 se 依赖门禁推进。

状态：Windows 2D M0–M6 已签收。P1 已建立 Node 与 Component 的 C++ 对象模型。P2 的 JSB 实例与 API 已在受控 Windows/V8 播放器验证。P3 的 C++ 激活与启停已接入同一受控路径。P4 已在 Windows/V8 Release 验证 C++ 帧调度。P5 已在同一配置验证从创建到销毁的完整生命周期。P4、P5 的提交为 `803d9ee19e`。P6 已在 Windows/V8 验收 UITransform、UIOpacity、Label、Graphics、Mask 和 RichText。第四批已在同一配置接入 Camera、RenderRoot2D 和 Canvas。

### 状态矩阵（唯一来源）

下表是各阶段在各配置下的当前状态，其余章节和其他计划文档引用此处，不再各自维护"完成"表述。"受控验收"指在冻结资源和指定播放器上用 `tests/2d-poc` 的脚本验证，从 git 检出不能直接复现。

| 项 | Windows MSVC x64 / V8 / Release（ON） | OFF 回退 | Windows Debug、其他配置与平台 | 非 V8 后端 | 编辑器 |
| --- | --- | --- | --- | --- | --- |
| P0 行为基线 | 已记录 | — | Debug 已记录（与 Release 的 29 次回调逐条相同），其余未做 | 未做 | 未做 |
| P1 对象与存储 | 已实现 | — | 未验 | 未验 | — |
| P2–P5 实例、激活、帧调度、销毁 | 受控验收通过 | Release ON→OFF→ON 回退验证通过 | 仅 M0–M6 渲染基线含 Debug，生命周期验收未单独记录其余配置 | 未验 | 未验 |
| P6 10 个组件 | 四批验收通过 | 同上 | 未验 | 未验 | 保存重载未验 |
| P7 默认启用 | 已签收 | 回退包保留 | 默认关闭 | 默认关闭 | 默认关闭 |

目标设计门禁（对应 R0–R8，与上表分开记录，不能由上表推出）：

| 门禁 | 状态 |
| --- | --- |
| 生命周期调用结果合同（R1） | 已完成：查询、调用、取消、清理、显式注册及失败后续在可用真实V8后端通过；原se融合/共享缓冲区保留。[记录](acceptance/native-r1-20261202/r1-closeout.json)。本表其他项是完整目标门禁，不能据R1完成将其重标通过。 |
| Node 组件数组使用 `IntrusivePtr` | R2 已验收挂载、卸载、遍历快照、克隆回滚及销毁期间的引用交接。实际槽位为 `ccstd::vector<IntrusivePtr<Component>>`。[合同记录](acceptance/native-r2-20261202/incremental-object-lifecycle.json) |
| 新增 C++ 代码无 RTTI、无 C++ Exception | R2 核心通过增量核验。六个新增翻译单元定向编译通过，混合单元保留原始查询。其余阶段按 `d0a2554f5` 继续核实新增行。[差分清单](acceptance/native-r2-20261202/language-delta.json) |
| 保持原有 se/Native 融合与共享缓冲区 | b0fb946ac3 已撤回；原有 se/绑定包含边仅诊断，不作清零或无 VM SDK/库门禁；R1 保留生命周期结果合同 |
| 生成绑定为主，manual 仅窄适配 | 未满足，R3 起 |
| 生成绑定与 se 依赖（R3） | 已验证 Component 真实继承和 Sprite 生成构造。Node 查询及生命周期旧分派逐段替换。 |
| 可复跑的回归套件 | 未满足：`native/tests/unit-test/src/component_test.cpp` 仍整体在注释块中，2d-poc 用例依赖冻结材料且未接入仓库的 ON/OFF 持续验证 |
| 整个 CCObject 对象系统生命周期与 Web 一致 | R2 已验收基类与 Node/Component 核心。Windows Release 主表 65 同 / 4 异 / 3 双方入口不可用，仅组件配置为 62 / 7 / 3。实际激活栈专项一致，Asset、Mask 及后续配置继续按所属阶段验收。[用例与差异字段](acceptance/native-r2-20261202/incremental-object-lifecycle.json) |

P2 实现基线为 v4 提交 `52f799d64d`（2026-11-25）。P3 本地验收记录见第 11 节。第 2 节记录当前运行路径，第 3–10 节描述目标职责，第 11 节列出各阶段的交付与验收。整帧目标及阶段依赖见[总计划](native-frame-runtime-plan.md)。

适用范围：Native 平台运行时。所有下沉阶段均保留 Web 端现有 TS 实现、公开 API、组件继承规则和序列化行为。平台差异通过 Native 专用 C++、JSB 薄壳和 Native 构建条件接入。编辑器继续使用现有 TS 生命周期。

## 1. 设计结论与约束

**最终目标。** 在原生平台，C++ 持有运行中的 Scene、Node 和组件，执行场景切换、节点树激活与销毁，以及所有受支持内置组件的生命周期和业务逻辑。用户脚本实例的业务代码在 JS 虚拟机执行，回调时机由 C++ 决定。Scene、Prefab 和 Asset 的数据读写继续由 TS 序列化器及 JSB 薄壳完成，恢复就绪的对象图交给 C++ 激活。本期以第 11 节的组件批次验收。

Native 运行时由 C++ 统一管理所有组件的生命周期。Node 持有统一的 Component 数组；UIRenderer 和 ScriptComponent 直接继承 Component。Sprite、Label、Mask、Graphics 继承 UIRenderer，所有组件共享激活规则、执行顺序、帧调度和销毁流程。不增加 NativeComponent 中间基类。

确定的约束：

1. Component 生命周期状态以 C++ 为唯一权威。
2. Native 组件的生命周期逻辑由 C++ 实现，脚本层只能访问，不能继承或覆盖。每个 Native 组件类型具有一一对应的 JSB 薄壳模块，直接适配 SWIG 生成的原生绑定类型及其原型，不再定义一个继承 JS Component 的包装类。
3. 用户脚本继续继承 JSB Component 薄壳，每个实例对应一个 C++ ScriptComponent。
4. ScriptComponent 由 C++ 决定调用时机，通过 JSB 执行 JS 回调；不要求将用户脚本编译成 C++。
5. Node 的 C++ Component 数组是运行时组件集合的唯一权威，JS 不维护独立可写副本。
6. 同一个组件不能同时被 TS 与 C++ 两套生命周期系统调度。
7. Native 平台通过 JSB 接入现有 TS 加载器和序列化系统，保留类 ID、装饰器、用户属性和数据格式。JSB 编排 Scene 加载和 Prefab 实例化，在未激活的对象图上完成组装与准备失败后的清理。C++ 提供对象工厂、运行时属性、挂载和场景提交接口，不实现 `serialize` 或 `deserialize`。 [加载与提交合同](#91-序列化prefab-实例化与场景提交)
8. 按类提供 JSB 薄壳的范围限定为需要公开给脚本的 Asset、Node、Component 及其子类。不要求数学、几何、事件、渲染后端和管理器等全部公开类各自提供薄壳；同一类的兼容别名复用同一个薄壳。
9. 只有用户脚本 API 需要的类型才导出；ScriptComponent、激活器、调度器等内部实现类留在 Native。JSB 不新增可在 C++ 实现的运行逻辑，绑定初始化入口也不成为用户 API。后续提交遵守[脚本公开面与 JSB 职责门禁](native-frame-runtime-plan.md#脚本公开面与-jsb-职责门禁2026-11-27-确认)。
10. Node 组件数组采用引擎 IntrusivePtr；RefCounted 子类优先使用 IntrusivePtr，不使用 shared_ptr。标准库智能指针不再全面禁止，非 RefCounted 对象按实际所有权选择。新增 C++ 代码禁用 RTTI 与 C++ Exception；类型识别使用显式元数据/工厂，失败通过结果状态交付。JS 异常沿用原始 se 协议（`false` 返回、引擎挂起异常并向上传播），不新增 se 功能。
11. 整个 C++ CCObject 对象系统的生命周期对齐 Web 运行时，涵盖基类与受支持子类的正常、异常、重入和重复调用路径。不能只对齐 onDestroy；已记录的 Native 特有行为须重新按 Web 实测审查，不再以“更安全”豁免。

## 2. 现有实现与差距

| 职责 | Native 默认路径（开关 OFF） | Windows/V8 P5（开关 ON） | 下一次移交 |
| --- | --- | --- | --- |
| 创建与挂载 | Node 的 JSB 实现构造公开组件，写入 JS 数组。Sprite 在 onLoad 创建渲染后端 | Sprite 从 C++ 工厂取得绑定实例；脚本构造期间分配 ScriptComponent。构造和引用恢复完成后挂载，C++ Node 以 `Component *` 有序持有，挂载和移除配对管理引用 | 保留既有行为；R2 迁为 `IntrusivePtr<Component>` 数组并验证引用交接 |
| 查询与身份 | 按 TS 构造器和类名查询 JS 数组 | C++ 提供数组及版本，JSB 匹配构造器或类名并返回原实例。脚本可继承公共 Component，直接绑定的 Sprite 执行禁止继承校验 | P6 对其余直接绑定类型复用这一契约 |
| 生命周期状态 | TS 判断加载、有效启停、开始与销毁 | C++ NodeActivator 遍历 Node、分批加载并管理有效启停。JSB 对外读取 C++ 标志，ScriptComponent 用挂载时保活的 JS 接收者执行脚本方法。C++ ComponentScheduler 维护 start/update/lateUpdate 队列和 start 标志，TS 通用调度器继续管理用户定时器，C++ 在提交销毁时取消组件定时器、执行 onDestroy 并移除组件 | P6 复用此路径 |
| Prefab 与资源 | TS 序列化器恢复类 ID、字段和引用 | Native 专用入口复用 TS 序列化器；Node 在恢复或克隆边界提交组件列表，恢复失败可回滚。Sprite 与脚本字段可指向同一资源 | P3 把恢复完成作为激活前置条件；后续资产格式持续沿用 JSB/TS |
| 场景与整帧 | 平台 Tick 经 gameTick 进入 TS Director；Root 提交主要渲染工作 | TS Director 在原有渲染前和切场景位置提交 C++ 销毁队列 | 按整帧计划接入 C++ Director、输入和事件服务 |

C++ `Component : CCObject` 和有序强引用数组在 P1 就已落地。工厂对象通过 `Node::attachComponent` 挂载，此操作只建立所有权及 node 反向指针。旧渲染后端与内部借用对象使用既有 `setNode`；它可触发渲染 attach/enable。两条入口的调用时机不能互换。对象资格检查集中在工厂、所有权与绑定边界，具体渲染组件按虚函数执行。[Component](../native/cocos/core/component/Component.cpp) · [Node](../native/cocos/core/scene-graph/Node.cpp) · [JSB 挂载与保活](../native/cocos/bindings/manual/jsb_scene_manual.cpp)

### 2.1 2D 签收后的可行性判断

**可行。** C++ 已能持有节点树、执行 2D 渲染并响应启停。完整接管还要迁移决定“哪个组件在何时收到哪次回调”的代码，涉及 Node、NodeActivator、ComponentScheduler、Director 和 CCObject。Windows Debug、Release 的 M0–M6 签收可用作渲染回归基线。各配置已跑过 1000 次场景切换和 20 项生命周期检查，14 个稳态窗口的组件直接 JSB 调用均为零。新方案的性能收益不在当前计划范围内（见[总计划不变约束13](native-binding-convergence-plan.md)）。[Windows 签收范围](native-2d-m6-gate.md#windows-overall)

| 调用路径 | 已核对的实现与迁移判据 |
| --- | --- |
| 创建、挂载与查询 | P2 已对失活节点、磁盘 Prefab、克隆和 GC 验证脚本与 Sprite 身份。后续切换执行器时继续核对查询顺序和事件参数。[Node JSB](../cocos/scene-graph/node.jsb.ts) · [播放器夹具](../native/tests/2d-poc/component-lifecycle-fixture.js) |
| 激活与重入 | TS 对子树收集任务，再分批执行 preload、onLoad、onEnable。P3 已验证活动节点上的禁用组件仍完成加载，以及 onLoad 停用父节点后取消未执行任务的行为。[TS NodeActivator](../cocos/scene-graph/node-activator.ts) |
| 帧更新、排序与定时器 | TS 区分一次性和重复回调，按执行顺序分组，维护帧内新启用组件的待登记队列。update 中新增的组件可在 lateUpdate 阶段结束后收到 start，首次 update 在后续帧。C++ 调度器应保留这些边界和用户系统 update 的插入位置，只为实际提供对应回调的组件登记队列。通用脚本定时器随组件启停暂停、恢复，销毁时取消。[TS 调度器](../cocos/scene-graph/component-scheduler.ts) · [Director](../cocos/game/director.ts) |
| 销毁时点与所有权 | TS 对活动且已启用的组件发起销毁时立即停用，在 AFTER_UPDATE 后、系统 postUpdate 前提交延迟销毁。只有完成加载阶段的组件才分发 onDestroy，回调时仍可访问 Node。C++ CCObject 已有延迟队列，正常绘制路径在 Root::frameMove 入口才清理。应为组件保留原提交点，每个逻辑对象只入队一次，并覆盖父节点递归销毁和 onDestroy 中再次请求销毁。[TS Component](../cocos/scene-graph/component.ts) · [CCObject](../native/cocos/core/data/Object.cpp) · [Root](../native/cocos/core/Root.cpp) |

**启停和借用对象。** `Component::setEnabled` 已改为虚函数，Sprite、Label、Graphics、Mask 和 RenderRoot2D 显式覆盖。经基类设置 enabled 也会更新实际绘制对象，RenderRoot2D 重复启用时仍可向已就绪的 batcher 补登记。P3 在直接绑定的 Sprite 上区分自身 enabled 和层级启停，通过 C++ 回调更新 RenderEntity 及渲染登记。RichText 段池对脚本提供借用对象，段被释放时已有绑定失效处理。新的 Node 强引用和脚本保活都要区分公开挂载组件与内部绘制对象。[RenderRoot2D](../native/cocos/2d/framework/RenderRoot2D.cpp) · [Mask](../native/cocos/2d/components/Mask.cpp) · [现有所有权验收](native-2d-m6.4-ownership.md)

**首个验收场景。** 在失活节点上挂载一个直接绑定的 Sprite 和一个用户脚本，还原同一个 Prefab 的字段与资源引用，再激活、更新、停用、销毁并触发 GC。逐项对照 TS 的回调顺序、次数、执行帧和对象身份。C++ 直接执行 Sprite 逻辑，ScriptComponent 只为脚本已实现的回调跨入 JS。随后覆盖重入、同序组件、父子节点销毁和场景切换。通过后再迁移后续组件和场景驱动。[TS 生命周期用例](../tests/core/test-component-scheduler.js) · [实施阶段](#11-分阶段实施计划)

## 3. 架构与职责

```text
C++ CCObject
└── Component
    ├── UIRenderer
    │   └── Sprite / Label / Mask / Graphics / ...
    ├── 其他已迁移的 Native 内置组件
    └── ScriptComponent
        ├── 用户脚本实例的桥接
        └── 过渡期仍由 TS 实现的内置组件实例的桥接

C++ Node
└── components: 强引用 Component 数组

JS Component 薄壳 ← 用户脚本继承
        ↕ 一对一关联 ScriptComponent

sprite.jsb.ts / label.jsb.ts / ... ← 禁止脚本继承
        └── 适配 n2d.Sprite / n2d.Label / ... 的原型与序列化元数据
                ↕ 原生绑定实例，一对一关联相应 C++ 组件

C++ NodeActivator + ComponentScheduler
└── 统一调度 Component，调用 Native 实现或 Script 桥接
```

迁移期间，未完成 C++ 实现的内置组件可以临时经 ScriptComponent 执行 TS 回调。原生平台达到最终目标时，ScriptComponent 只承载用户脚本。可通过组件工厂注册和帧回调轨迹核对：所有已启用的内置组件均构造为对应的 C++ 类型，其启停与逐帧更新直接进入 C++ 实现。

这里有两种不同的对应关系：Native 类型按 `sprite.jsb.ts ↔ Sprite.h/.cpp` 一一对应，实例使用已有绑定身份映射；脚本类型无需生成对应 C++ 类，多个用户脚本类型共用 ScriptComponent。两条路径都不创建“JS 包装对象再持有另一个 Sprite 对象”的双实例结构。

| 对象 | 主要职责 | 不承担的职责 |
| --- | --- | --- |
| Component | Node 关联、enabled、有效性、一次性标志、实例 ID、执行元数据 | JS 字段、脚本类型反射 |
| Sprite、Label、Mask、Graphics | 通过 UIRenderer 继承 Component，复用渲染属性和脏队列；具体组件实现业务逻辑 | NativeComponent 中间基类、JS 生命周期覆盖 |
| ScriptComponent | JS 实例关联、回调检测和调用、异常桥接、引用清理 | 独立的生命周期状态机 |
| Node | 组件所有权、增删和查询、挂载入口 | 自行决定 start/update 顺序 |
| NodeActivator | 节点层级激活、批次初始化、嵌套激活/停用 | 每帧更新队列 |
| ComponentScheduler | 启停登记、一次性与持续回调队列、排序、帧内延迟入队 | JS 类构造和反序列化 |
| Native 组件 JSB 薄壳 | 直接导出绑定类型，适配原型与属性，接入 TS 序列化器并补齐类特有的读写逻辑 | 单独继承 JS Component、额外 Native 实例、生命周期调度 |
| Native 专用 JSB 加载入口 | 复用 TS 加载和反序列化，通过生成绑定组装未激活的 Scene 或 Prefab 实例并提交 | 维护运行时场景图、组件数组或帧调度 |
| 脚本 Component 薄壳 | 用户继承入口、公共 API、ScriptComponent 实例桥接 | Native 组件的包装基类、另一套调度器 |

所有生命周期操作在引擎脚本/场景主线程执行。其他线程必须提交命令到该线程；不得直接修改组件数组或调用脚本。

## 4. C++ 对象模型

### 4.1 Component 基类

P1 的 Component 已继承 CCObject，复用引用计数和对象状态。P3 已将 preload、load、enable 的阶段标志交给 C++。P4 已接管 start 标志和帧队列，P5 已接管销毁请求、队列与提交。[现有 C++ 接口](../native/cocos/core/component/Component.h)

概念接口如下，不是可直接编译的头文件：

```cpp
enum class ComponentKind { Native, Script };

class Component : public CCObject {
public:
    Node* getNode() const;
    bool isEnabled() const;
    void setEnabled(bool value);
    bool isEnabledInHierarchy() const;
    ComponentKind getKind() const;
    bool destroy() override;

protected:
    // 仅生命周期管理器可分发；不导出为脚本可调用 API。
    virtual void invokePreload();
    virtual void invokeOnLoad();
    virtual void invokeOnEnable();
    virtual void invokeStart();
    virtual void invokeUpdate(float dt);
    virtual void invokeLateUpdate(float dt);
    virtual void invokeOnDisable();
    virtual void invokeOnDestroy();

    Node* _node{nullptr};                 // 非 owning
    bool _enabled{true};
    // 生命周期标志使用 CCObject 的同一份存储。
    // 执行顺序、回调能力、调度登记信息由 Native 管理。
};
```

分发接口与业务实现入口分离，具体可使用 protected 虚函数和 friend 管理器。派生类只实现回调，不能自行维护 load/start/enable 完成状态或登记队列。

生命周期能力使用位掩码表达，至少包含 Preload、OnLoad、OnEnable、Start、Update、LateUpdate、OnDisable、OnDestroy。没有 update 的组件不进入 update 队列；不能因基类有空虚函数就把全部组件逐帧调度。

Sprite 等 C++ 组件显式声明能力；ScriptComponent 检测 JS 实例及原型链上的实际方法。初次检测在用户构造完成后、激活之前进行。可保留 ComponentKind 作为元数据或诊断信息，但不以它替代虚函数分发，也不引入 NativeComponent 类。

### 4.2 身份与类型

区分三类信息，不能共用一个整数：

- 实例身份：稳定 Component ID；映射现有 `_id/uuid` 和序列化引用。
- Native 类型：注册表分配的类型 ID、基类关系、工厂与能力元数据。
- Script 类型：JS 构造函数/类 ID 及继承关系；多个脚本类型可以共用一个 C++ ScriptComponent 类。

执行顺序在实例登记时从类型元数据读取。持续调度队列的同序比较需保留旧 `_id` 字符串比较语义，不能未经验证改为数值递增序号。

## 5. Node 组件数组与 API

### 5.1 所有权

目标存储为 `ccstd::vector<cc::IntrusivePtr<Component>>`。Node 内部位于 cc 命名空间时可写为 `ccstd::vector<IntrusivePtr<Component>>`。数组元素管理其强引用，Component 到 Node 的反向裸指针不增加节点引用，避免环。

2026-12-01 审计发现 Node 使用 `ccstd::vector<Component *>` 和手工引用管理。R2 已在 `c886b62c7a` 迁为 `IntrusivePtr` 数组，并验证查询、快照、挂载/移除、克隆与销毁中的引用交接。工厂返回引用、Node 槽位及事务临时引用分别验证。[阶段验收](acceptance/native-r2-20261202/incremental-object-lifecycle.json)

激活任务、更新遍历和延迟销毁任务必须保证待调用对象在使用期间存活，RefCounted 子类优先使用引擎 IntrusivePtr，不使用 shared_ptr。回调期间可能修改数组时采用稳定保活快照；逻辑销毁和从数组移除仍在规定阶段完成，不能因外部引用延后。物理析构由剩余引用决定。非 RefCounted 对象可以按实际所有权使用标准库智能指针；查询与弱关联使用借用裸指针。

原 `_uiComponents` 不再作为第二份 owning 集合。迁移期可保留按类型访问的非 owning 索引，添加/移除统一从 Component 数组入口维护；纯 Native 组件也必须进入主数组。2026-12-01 核对：OFF 回退构建（`CC_NATIVE_COMPONENT_API` 关闭）仍保留借用式 `_uiComponents` 和 `Node.cpp`、`Component.h` 中的 `#if !defined(CC_NATIVE_COMPONENT_API)` 分支；它们只服务 OFF，随 OFF 路径一并移除，见 §13。ON 路径不得新增对它们的依赖。

类型查询、基类匹配及克隆工厂不得使用 dynamic_cast/typeid，采用明确的 Native 类型 ID 与继承元数据；脚本继承关系通过脚本抽象处理。挂载/恢复/克隆的可恢复失败通过结果状态返回并清理，不依赖 C++ throw/try/catch。原始 JS 异常与清理错误优先级继续按 R1 合同验证。

JSB 组装期间由 Native 临时持有新对象。创建成功后把引用交给父 Node、组件数组、待提交场景请求或未挂载对象的 Native 所有者；失败时释放本次取得的引用。JSB 可以暂存模板到实例的映射，运行时父子关系与组件顺序由 C++ 记录。与包装证据有关的严格非持有引用方案仍单列讨论。 [JSB 引用设计讨论稿](native-node-component-reference-design.md)

### 5.2 创建与挂载

统一流程：

1. 解析类型，校验已注册的 jsb 原生绑定类型或 JS Component 派生类。
2. 按现有规则处理 requireComponent、重复组件限制及错误报告。
3. Native 路径通过注册工厂创建实际 C++ 类型，并返回其唯一 jsb 绑定实例；脚本路径创建 JS 实例并关联一个 ScriptComponent。
4. 完成构造、默认属性和必要绑定；反序列化走批量恢复流程。
5. 设置 Node 关联，加入 C++ 数组，建立查询与包装映射。
6. 按兼容顺序发出 COMPONENT_ADDED；若节点已激活且组件已就绪，进入 C++ 激活流程。

构造或绑定失败必须回滚，不能留下半挂载组件。公开 API 不支持将同一个组件实例直接改挂另一 Node；跨 Node 的组件迁移不属于本设计。

挂载不自动等价于 onEnable。attach/detach 是内部关联动作，不作为公开生命周期回调，不能触发另一条启停路径。

### 5.3 查询与脚本视图

| 调用 | 目标行为 |
| --- | --- |
| `addComponent(Sprite)` | Native 工厂创建 C++ Sprite，返回对应的 n2d.Sprite 绑定实例 |
| `addComponent(PlayerController)` | 创建 JS 用户实例和 ScriptComponent，返回原用户实例 |
| `getComponent(Sprite)` | 依 Native 类型及继承关系查询 |
| `getComponent(PlayerController)` | 依 JS 类型及继承关系查询 ScriptComponent |
| `getComponent(Component)` | 按统一数组顺序查询两种组件 |
| `getComponents(...)` | 保留统一挂载顺序，映射为 JS 对象 |
| `node.components` | 只读视图或版本化快照，不暴露可写 Native 容器 |

数组包装可按组件集合版本缓存；不能每帧为调度构造 JS 数组。`getWritableComponents()` 等内部入口需逐项迁移，不能让调用方继续通过 push/splice 改变旁路集合。

## 6. 生命周期状态与语义

### 6.0 全对象系统的行为基准

d0a2554f5 的 Web 运行时 TS 实现是原始行为基准，覆盖 CCObject 基类及本计划支持的全部子类：Node、Scene、Component（内置组件及 ScriptComponent）、Asset 及相关公开子类。后续扩展到其他 CCObject 子类时沿用同一门禁。既定废弃、兼容、实验类型及 SpriteRenderer、ModelRenderer 的排除范围不变。

沿用总计划 R1–R8：R1 建立 Web 实测期望和当前 Native 差异；R2 先基类后 Node/Component，R3 验证生成绑定，R4–R6 完成 Asset、Scene 和 Director 交接，R7/R8 完成旧路径移除后的回归与发布验证。下文已有的队列、清理、异常规则均受 Web 基准约束，尚未实测的描述不能视为已兼容结论。

对齐的是整个生命周期中的可观察行为，包括返回值、状态和集合、回调与事件顺序、执行帧、错误传播及失败后的后续操作。不得只对齐正常路径或组件钩子，也不得把当前 Native OFF/旧 JSB 路径当作 Web 等价基准。Web 原有边界行为即使不理想，也不能在迁移时静默修正。

基线必须记录源码提交、构建常量、环境与入口。主基准使用 Web 播放器运行时（`JSB=false`、非编辑器）；Release/Debug、TEST/NODEJS 和编辑器条件分支分别说明。测试框架开启的条件不能冒充播放器语义，编辑器 Undo/RealDestroyed 等专属流程单列，不将其搬入 Native 播放器。

C++ 使用引用计数而 Web 使用 GC，物理析构机制不要求相同；逻辑销毁、对外有效性、清理时点及回调可见引用必须相同。外部 IntrusivePtr 或脚本引用只能延长物理存活，不能恢复已销毁对象或使其再次调度。C++ 不实现序列化/反序列化，恢复与克隆后的运行时状态仍须满足相同生命周期规则。

| 范围 | Web 源码基准 | 必须记录并对齐的行为 |
| --- | --- | --- |
| 构造、初始状态与恢复交接 | `cocos/core/data/object.ts`、Node/Component/Asset 构造入口 | 初始标志、对象身份、默认有效性；创建或挂载失败后的可见状态；恢复/克隆完成前不提前激活，生命周期位不能从源对象误带入新对象。 |
| 标志与有效性 | `object.ts` 的 CCObjectFlags、isValid | `_objFlags` 与生命周期位、普通/严格 isValid、ToDestroy/Destroying/Destroyed 的写入时点；RealDestroyed 仅按实际适用环境核对。公开视图与 Native 权威状态一致。 |
| destroy 请求 | `object.ts`、`node.ts`、`component.ts`、`asset.ts` | 首次/重复请求和已销毁请求的返回值、诊断、入队去重；即时停用、层级状态、资源特有动作的执行顺序。 |
| 延迟与立即销毁 | `object.ts` 的 `_deferredDestroy`、`_destroyImmediate` | 提交时点、固定批次边界、回调新增销毁项、已销毁项跳过、嵌套提交、异常时队列保留及下一次重试。不能预先假定取走批次或禁止重入与 Web 等价。 |
| 清理与最终状态 | `object.ts` 的 `_onPreDestroy` 调用、`_destruct`；各子类钩子 | 前置清理、字段/引用清理、Destroyed 置位的相对顺序；清理失败时哪些动作已发生、哪些不得继续；脚本字段和原生资源释放分别验证。 |
| Node 与 Scene 对象图 | `cocos/scene-graph/node.ts`、`scene.ts` | 父子树、组件和事件处理器的销毁顺序；关联及数组移除时点；回调可见的 parent/node/components/children；重入增删、常驻节点、场景替换和异常后图状态。 |
| 激活与启停 | `node-activator.ts`、`component.ts`、`node.ts` | active/enabled 与有效状态、preload/onLoad/onEnable/onDisable 的批量和直接路径；任务栈、完成标志、取消、嵌套激活及失败后再次操作。 |
| start 与帧调度 | `component-scheduler.ts`、`cocos/game/director.ts` | start/update/lateUpdate 顺序、分组、登记/移除、新组件首次运行帧、暂停恢复、定时器联动；回调修改集合与异常后的继续或中止。 |
| Asset 与资源子类 | `cocos/asset/assets/asset.ts` 及受支持子类、资源管理入口 | destroy 与 addRef/decRef、资源管理器释放的关系；共享资源、缓存及原生资源清理；Node/组件销毁不能擅自销毁仍共享的 Asset。 |
| 包装、保活与退出 | 上述 Web 对象行为；Native 包装/VM 退出合同单列 | 同一对象身份、销毁后脚本仍持有时的行为、失效包装、跨语言环；reset/purge/VM 退出不重复执行业务销毁，重启不复用旧包装。物理回收与逻辑销毁分别报告。 |

此表是待验证范围，不表示已证明每一项 Web 行为；具体期望必须来自基准执行。资源管理器和 Director 仅纳入影响对象生命周期的交接，不扩大到重写全部模块。

每个阶段同时覆盖正常、重复调用、回调修改对象图、重入和失败路径。异常注入包括用户构造、钩子查询/getter、preload、onLoad、onEnable、onDisable、start、update、lateUpdate、onDestroy、节点事件与清理入口。不是每条路径都应中止：Web 捕获并上报后继续的路径仍须如此，Web 向调用者传播的路径必须停止后续业务操作。

Web 的返回/错误、标志、图状态、队列和后续帧行为共同构成期望。已有 `onDestroy` 吞掉异常继续销毁、批量 onEnable 失败后额外恢复激活栈、销毁期忽略 onDisable 失败，以及先取走延迟批次/无条件阻止嵌套提交，均列为待核实或待修正项，不能以“更安全”或历史验收豁免。纯 C++ 临时引用可安全释放，但不得改变 Web 可观察状态与重试路径。

核心新增 C++ 实现不使用 RTTI/Exception，也不检查或保存 JS 异常值。适配仅复用原始 se：未被 Web 等价边界捕获的 JS 异常以 `false` 和引擎挂起状态向上返回，核心据结果在对应阶段停止。必须捕获/上报的用户回调边界遵循 Web 规则；JSB 只承担实际跨语言语义，不承接生命周期状态机或队列算法。现有 se 无法表达的行为登记为未满足项，不能改后端、扩大 se 或降低对齐门禁来宣布通过。

每批先让用例在 Web 得到可复现期望，再记录 Native 的失败差异，然后修改实现并复跑。不得要求修复前 Native 已全部通过，也不得仅凭正常路径或回调计数签收。记录至少包括步骤/帧、返回值或错误、生命周期标志、回调/事件序列、对象图和队列可观察结果、再次操作/下一次提交结果；Native 额外记录引用归属与物理释放。

**总门禁：** 支持范围内的 CCObject 全生命周期对齐项全部有实测证据、无未解释或未修正的行为差异，才能宣称对象系统生命周期对齐完成。能力限制保留开放，只签收已满足的配置；性能不是此计划的目标或门禁。Web、Platform 和脚本引擎后端实现均不改。

### 6.1 状态存储

复用 CCObject 的 IsPreloadStarted、IsOnLoadStarted、IsOnLoadCalled、IsOnEnableCalled、IsStartCalled、ToDestroy、Destroying、Destroyed 等标志，保持与现有 JS 位值的兼容映射。

JS 的 `_objFlags`、`_enabled`、`_isOnLoadCalled` 兼容接口必须读写同一权威状态。普通调用方只能通过 enabled/destroy 改变生命周期；反序列化及复制使用专门的恢复入口，避免恢复字段时提前启用。公共标志兼容 setter 必须隔离生命周期位，不能允许 JS 意外覆盖 Native 调度状态。

区分：

- `enabled`：组件自身配置。
- `enabledInHierarchy`：按现有 API 由自身 enabled 和节点层级 active 计算。
- 已启用调度状态：以 IsOnEnableCalled 及队列登记信息判断。
- 待销毁：ToDestroy；普通 isValid 与严格 isValid 的结果不同。

这些概念不可合并成一个 bool。例如调用 destroy 后，enabled 属性不必变为 false，但组件已退出调度。

### 6.2 激活

节点第一次激活时，即使组件 enabled 为 false，仍按现有语义处理 preload/onLoad；onEnable、start 和持续更新受启用条件约束。

一次子树激活任务先递归收集，随后分阶段执行 preload、onLoad、onEnable。不能改成逐组件执行全部回调。动态 addComponent 在活动节点上的立即激活继续保留其现有行为，不能将批次屏障解释为跨所有重入操作的绝对屏障。

维护激活任务栈。回调停用节点时，取消各层未执行且失活的任务，并按旧实现清理相应 started 标志。保留 Deactivating 防护、原始组件数量边界、子树遍历和事件通知顺序。

### 6.3 启停与回调重入

enable/disable 由管理器统一操作，联动生命周期回调、定时器 pause/resume 和调度队列。启停回调返回后重新核对对象、节点和待执行任务，不继续使用回调前的状态假设。

现有 enable 代码在 onEnable 返回后设置完成标志，部分自禁用、异常和嵌套启停行为存在细节。P0 必须先记录行为；迁移保持已验证语义。若要修正现有缺陷，应单列行为变更与测试，不在移植时静默更改。尤其不能直接用一个“更合理”的新状态机替代当前规则而声称完全兼容。

### 6.4 执行顺序与队列修改

- preload 使用原遍历顺序，不引入执行顺序排序。
- onLoad/onEnable/start 使用负、零、正执行顺序分组；非零组按现有规则排序。
- update/lateUpdate 的非零组保留执行顺序与实例 ID 比较规则。
- 零顺序组保留原登记及快速移除行为，不额外承诺稳定顺序。
- Native 与 Script 必须在同一顺序体系中交错执行，不能按组件种类分两批。
- 回调新增、禁用、销毁组件时，迭代位置和待执行任务随之调整；使用可变迭代器或等价安全机制。
- 延迟入队去重，并可在停用/销毁时取消；不能留下旧任务导致再次启用后重复执行。

### 6.5 帧阶段

保持 Director 当前相对顺序：

```text
BEFORE_UPDATE
  Native ComponentScheduler.startPhase()
  Native ComponentScheduler.updatePhase(dt)
  systems.update(dt)
  Native ComponentScheduler.lateUpdatePhase(dt)
AFTER_UPDATE
  组件/对象延迟销毁提交
  systems.postUpdate(dt)
BEFORE_DRAW → 渲染
```

startPhase 保留当前补调新组件 start 的处理边界；不能随意改为无限排空新增任务。update/lateUpdate 中新启用的组件在 lateUpdate 结束后登记并执行对应 start，其 update/lateUpdate 从后续帧开始。更深层嵌套新增情况以 P0 trace 和现有实现为准。

迁移期间由 TS Director 在现有阶段调用 C++ 调度器，保留暂停、reset、场景切换和 purge 的行为。最终由 C++ 推进场景切换、激活及组件帧阶段，脚本通过 Director API 发起操作、订阅事件。切换驱动方时须同时替换旧入口，保持每帧只推进一次，并维持系统更新、脚本事件与绘制的相对顺序。

### 6.6 异常

**约束。** 沿用原始 se 协议（[R1 文档](native-r1-script-contract.md)）：JS 异常由引擎挂起，适配调用返回 `false`，C++ 不新增 se 类型来区分"调用失败"与"脚本异常"，也不保存或重抛异常值。因此"哪些 hook 吞掉异常继续、哪些中止并向调用方传播"由 JS 适配层（[component.jsb.ts](../cocos/scene-graph/component.jsb.ts) 的 dispatch）和 C++ 对返回值的处理共同决定，必须逐 hook 对照原 TS 行为，不能一律重试或一律吞掉。C++ 回调不依赖跨 JSB 栈展开 C++ 异常；临时引用必须安全释放，激活栈、迭代状态、标志和部分清理结果按 Web 实际路径保留或恢复，不能无条件复原业务状态。

**逐 hook 对照（2026-12-01 源码比对，2026-12-02 以 [R1 运行时基线](native-r1-script-contract.md)补实测）。** TS 列指非 EDITOR/NODEJS 的运行时路径：[node-activator.ts](../cocos/scene-graph/node-activator.ts) 的 `tryCatchFunctor_EDITOR` 保护只在 `EDITOR || NODEJS` 下生效，[component-scheduler.ts](../cocos/scene-graph/component-scheduler.ts) 的 `createInvokeImpl` 保护对批量队列始终生效。实测覆盖具体用例，不替代所有入口验收。

| hook / 路径 | TS 运行时 | Native 现状 | 判定 |
| --- | --- | --- | --- |
| start、update、lateUpdate（帧队列） | `createInvokeImpl` 捕获，`cc._throw` 上报，start 补写 IsStartCalled，继续下一个组件 | 适配 dispatch/`invokeBatch` 内捕获并 `cc._throw`，C++ 已传递实际调用/批次结果；已有报告成功的 start 标志仍由调度器写入 | 一致 |
| 批量 preload、onLoad | invoker 捕获并上报，onLoad 补写 IsOnLoadCalled，继续 | dispatch 在批量标志为真时捕获、`cc._throw`、返回 `true`；`NodeActivator` 在返回成功后补写 IsOnLoadCalled | 一致 |
| 直接（非批量）preload、onLoad | 不捕获，异常传给调用方，onLoad 不补写标志 | dispatch 记录到调用方的错误槽并返回 `false`；C++ 中止并向上返回，标志不补写 | 对应直接调用异常用例已相同；其他上下文继续按逐入口门禁验证 |
| 批量 onEnable | 不捕获，异常中止剩余任务并传给调用方 | R1 复测已传播原 sentinel 并停止后续事件；ON 的 TS 激活栈深度为0、Web为1，不能把未使用的 TS 栈当作 C++ 栈状态 | **仍有诊断差异**；错误/回调轨迹已相同，实际 Native 栈与恢复语义留待 R2 复核 |
| 直接 onEnable、onDisable | 不捕获 | 返回 false 并传播；销毁请求及立即销毁的 onDisable 失败均已停止并保留原异常 | 本轮对应2项公开用例已相同；其他入口仍须逐项验证 |
| onDestroy | 不捕获。`_onPreDestroy` 内 `destroyComp` 抛出后，组件未从节点移除、未设 Destroyed、仍留在延迟队列；`_deferredDestroy` 循环中止，队列不清空，异常传给调用提交的一方，下次提交会再次尝试该对象（冻结 Web 用例已确认重试会再次调用 onDestroy） | R1 已移除该报告后继续规则及清理 C++ catch，false 中止提交，保留原异常与队列；实际薄壳和 Native 快路径均验证 | 对应公开异常/重试用例已与 Web 相同；完整阶段/对象图语义继续由 R2 对齐 |

执行规则：

1. 上表每一行在 R2 改动 `NodeActivator`、`ComponentScheduler` 的 `catch(...)` 之前，先补异常注入用例，覆盖调用者、完成标志和后续组件的行为（见 P0 的注入异常表）。
2. 核心里现有的 C++ `catch(...)` 不属于上表任何一行：JS 异常以 `bool` 传回，不会成为 C++ 异常。先核对基准，仅对新增用法区分纯防御、行为规则或回滚后再替换，不能机械删除。`NodeActivator::setEffectiveEnabled` 的销毁期容错也须先对照 Web，不能预先要求保留当前吞错行为。
3. **onDestroy 与 Web 一致（结果传播已实现，完整生命周期仍未签收）。** 下列要求继续适用，当前结果见 [R1 最终复核](acceptance/native-r1-20261202/r1-query-cleanup-verification.json)：
   - 适配 dispatch 对 `Destroy` 事件不再捕获后继续，改为与直接 onLoad 相同的路径：把挂起的异常留给引擎，返回 `false`。
   - `Component::onPreDestroy` 去掉 C++ `catch(...)`，收到 `false` 后立即返回，不执行后续的 `releaseResources`、从 Node 数组移除和 `RELEASE` 清理，也不设置 Destroyed。
   - 延迟销毁提交遇到该失败时中止，剩余项和失败项留在队列，不清空，不要求本帧继续；异常沿引擎传播给调用提交的一方（Director 帧阶段）。
   - 保持 Web 的重试语义：下次提交再次尝试该对象，onDisable 不重复，onDestroy 是否重复由注入用例以 Web 实际行为为准。
   - 必须先有注入用例：onDestroy 抛出时，同一提交里排在后面的对象、节点上的其他组件、Node 组件数组、Destroyed 标志、下一次提交的重试，先在 Web 固化实测期望并记录 Native 差异，再改代码使其逐项一致；不要求修复前 Native 已通过。
4. **对齐决策适用于整个 CCObject 对象系统，已确定。** 其他偏离项均按 §6.0 及总计划 R1–R8 补实测、修正及回归，不再等待逐 hook 决定是否对齐。上表“一致”只代表此前源码判断，仍须补全证据；能力限制保留开放，不能自动转为获准差异。

## 7. 销毁与跨语言引用

### 7.1 逻辑销毁和内存释放分离

组件 destroy 请求由 C++ 接收：去重、设置待销毁、按现有时机 disable 并退出调度，再进入权威延迟队列。普通和严格 isValid 保持现有差异。

提交销毁时：

1. 幂等防护，确保已退出激活/更新/延迟登记任务。
2. 取消该组件定时器。
3. 按现有规则保证 onDisable；仅在 IsOnLoadCalled 时执行 onDestroy。
4. 回调执行期间保留 Node 关联、JS 实例和所需 Native 资源。
5. 从 Node 数组及索引移除，解除关联，完成对象标志和 JS 字段清理。
6. 释放桥接保活及任务引用；最终析构由剩余引用决定。

节点销毁继续保留当前 children/components 的处理相对顺序以及 Node 事件顺序。内部销毁遍历应有稳定引用，不能因回调移除元素而跳过下一个组件。

onDestroy 中再次 destroy 其他对象时，遵守延迟队列本次提交边界；不因为容器增长而自动处理所有新对象。Node 内部立即销毁是显式路径，需要与普通延迟队列区分并保证去重。

### 7.2 与现有 CCObject 的集成

默认路径保留原有 TS 延迟队列，以及 CCObject 对 TS 已设置 ToDestroy 的兼容处理。

P5 开启时，Component 和 Node 的 destroy 直接委托 C++ 置位和入队。Asset 等其他 CCObject 沿用各自的清理钩子，绑定层将其接收者与待执行清理登记到同一个 C++ 队列。

现有 P5 在 Director 提交时取走队列当前批次，回调中重复提交直接返回。该实现尚未证明与 Web 等价，R2 必须对照 Web 的固定长度遍历、异常时队列保留及嵌套提交行为改造；不能先丢失失败项，也不能无条件禁止 Web 允许的重入。普通新增请求遵循 Web 本次提交边界；R6 同时核对 Director/Root 的唯一提交点，避免额外排空。

P5 的子树遍历和组件立即销毁均由 C++ Node 执行。JSB 在节点销毁事件、脚本回调和清理包装字段时取得接收者。VM 关闭前撤销桥接并释放根引用，物理析构只处理所有权。

### 7.3 引用与 GC

- ScriptComponent 在组件有效挂载、等待回调或待销毁期间保活 JS 实例；不可只保存无保护的裸 `se::Object*`。
- JS 包装关联 Native 对象时遵循现有私有对象和引用计数约定；全程维持一对一身份映射。
- 明确 JS→Native 与 Native→JS 可能形成的引用环，在逻辑销毁时断开，而非等待 GC 自动打破。
- 创建失败、反序列化回滚、场景切换、引擎 reset 和 VM shutdown 均必须释放保活和回调缓存。
- 有 JS 引用的已销毁包装可以继续存在，但保持无效状态；不得访问已经释放的 Node 或恢复调度。
- Native 包装由既有 se 映射复用和惰性创建。Node 强持有的是 C++ 组件。脚本读取组件数组时，生成绑定逐项返回 se 包装对象。包装可独立回收，后续查询会为存活的 C++ 组件重建包装，继续读取 Native 字段。

## 8. JSB 薄壳与禁止 Native 继承

### 8.1 脚本入口

P2 在 Native 专用模块中加载 `component.jsb.ts`，保留公共 `cc.Component` 的构造器、类 ID 和装饰器入口。在启用 P2 的播放器内，脚本构造关联到 C++ ScriptComponent，`node` 和 `_enabled` 经绑定访问。Sprite 的薄壳直接导出 `n2d.Sprite`。P3 已实现 ScriptComponent 的激活与启停回调转发。P4 和 P5 已分别接入帧回调和销毁回调。[Component 薄壳](../cocos/scene-graph/component.jsb.ts)

```ts
class PlayerController extends Component {
    update (dt: number) { /* 用户逻辑 */ }
}

const sprite = node.addComponent(Sprite);
sprite.color = color;

// Native 目标禁止：
class CustomSprite extends Sprite {}
```

用户构造函数执行期间只分配未就绪的 Native 代理；不能调用用户生命周期。构造后再检测能力并挂载。若支持直接 `new Component()`，也必须保持未挂载状态，不得自动进入更新。

### 8.2 Native 组件薄壳：沿用 Asset/Material 绑定适配模式

参考当前实现：

- `cocos/asset/assets/asset.jsb.ts` 直接操作 `jsb.Asset.prototype`，通过 `_ctor`、属性描述符和 mixin 适配 JS 行为，导出 `Asset = jsb.Asset`，调用 `patch_cc_Asset` 注入元数据。
- `cocos/asset/assets/material.jsb.ts` 直接操作 `jsb.Material.prototype`，导出 `Material = jsb.Material`，在 `_ctor` 中调用 Asset 的 JS 初始化并通过 `patch_cc_Material` 注入元数据。
- `native/cocos/core/assets/Asset.h` 的 Asset 继承 CCObject；`Material.h` 的 Material 继承 Asset。对象和继承由 Native 实现，JS 文件不重新声明一套对应类。

组件沿用这种“绑定类型即导出类型”的模式。上述 Asset/Material 文件使用的是原型增补和元数据 patch，并非直接提供现成的 Component 原型重接代码；组件继承链适配需要按实际生成绑定单独实现。

`sprite.jsb.ts` 的概念结构如下。`patch_cc_Sprite` 由组件元数据生成器提供，所需参数以实际生成结果为准。

```ts
import type { Sprite as TSSprite } from './sprite';
// 导入公共 Component 适配，保证原型及元数据初始化顺序。
import '../../scene-graph/component';

const spriteProto = n2d.Sprite.prototype;
// 在现有绑定原型链上适配公共 API、属性描述符、JS 缓存和序列化。
// 不声明 class Sprite extends Component，不持有另一个 _native Sprite。
// 原型重接保留所有实际 Native 基类的绑定方法与类型信息。

export type Sprite = TSSprite;
export const Sprite: typeof TSSprite = n2d.Sprite;
// patch_cc_Sprite({ Sprite, ...序列化依赖类型 });
```

原型适配要求：

1. 保留绑定对象的 private native 指针、finalizer 和类型转换信息；不能通过替换原型丢失原生基类方法。
2. 将公共 Component API、类 ID、属性装饰器及序列化元数据接入绑定原型链；若绑定已建立正确链，只增补所需成员，不重复重接。
3. JS `_ctor` 只初始化序列化辅助字段、事件/资源适配和缓存，按继承链恰好执行一次；不创建第二个 C++ 实例，不维护第二份 enabled/node/flags。
4. 从 C++ 创建后首次暴露给 JS 的组件同样完成幂等的薄壳初始化，不能假定一定经过 JS 构造入口。
5. 元数据 patch 绑定到实际导出的 jsb 类型。不得将完整 TS Component 原型整体复制进来，以免重新引入 TS 调度和销毁。
6. `node.getComponent(Sprite)` 返回的对象与序列化引用、事件参数及先前查询返回的对象保持一致。

公共 API/元数据的原型适配与允许脚本派生是两件事：Native 组件可具备 Component 的实例关系，但它仍不是合法的用户脚本基类。`instanceof Component`、`instanceof Sprite`、`Constructor<T>` 声明及类注册应在 P0/P2 结合绑定验证。公共 Component 类型的构造入口根据实际脚本派生类型创建 ScriptComponent，不能因为重接原型而为 n2d.Sprite 分配 ScriptComponent。

脚本 API 不公开 Native 生命周期执行入口，也不读取绑定实例上的同名 JS 方法来分发生命周期；修改原型不能改变 C++ 生命周期分发。

禁止继承采用多层校验：

1. Native 绑定类型在注册表标记为禁止脚本继承；实际 C++ 类型元数据作为依据，不依赖可篡改的 JS 字段。
2. JSB 构造入口拒绝派生构造，Node 工厂只接受精确注册的绑定类型。反序列化允许构建未挂载绑定实例，但不能绕过派生检查。
3. JS 类注册、装饰器和 addComponent 检查构造/原型链，拒绝将 Native 类型的脚本派生类登记为 ScriptComponent。
4. 反序列化按受控注册表创建，校验类 ID 与绑定类型一致。
5. 类型声明和构建检查尽早诊断非法 extends；TS 不能可靠表达所有 final class 约束时，以构建检查和运行时拒绝兜底，不为此引入另一套 Native 类型令牌对象。
6. 错误包含 Native 类型名、用户类名和“改用组合访问”的迁移建议。

JavaScript 可能允许执行一条 class 声明而未实例化；要求是在可检测的注册/构造/挂载边界确定拒绝，不能仅依赖 TS 的编译期限制。

### 8.3 动态脚本方法

不在 Native 每帧遍历中查找全部 JS 属性。回调能力在构造完成及必要的类型变更时刷新；实际调用须保留当前 this 与方法替换语义。

现有测试会在实例创建后赋值生命周期方法。P0 明确原型/实例方法替换的支持边界；支持范围内通过变更通知、能力刷新或等价机制更新登记。不能直接永久缓存初始函数而静默破坏已有行为。未迁移测试框架前不得以关闭这些测试作为完成条件。

### 8.4 薄壳覆盖范围：Asset、Node、Component 体系

2D 渲染及相关依赖清单见 [2D 渲染对象与依赖范围](native-2d-class-scope.md)。原 [对外类盘点](native-public-class-inventory.md) 及 [inventory JSON](native-public-class-inventory.json) 保留作通用 API 索引，不再作为所有类都要补薄壳的任务清单；可通过 `node scripts/audit-public-classes.cjs` 重新生成。

需要薄壳的对象按继承体系识别，而非仅看是否从 exports 导出：Asset 及资源子类、Node 及 Scene 等子类、Component 及渲染/布局/用户脚本组件。脚本组件仍通过公共 Component 薄壳与 ScriptComponent 桥接，不为每个用户脚本生成引擎 `.jsb.ts` 文件。

上述体系中纳入本期的公开引擎类提供对应薄壳模块。已废弃组件、兼容组件及别名、实验性组件均排除在迁移和验收范围之外。M0 的 `NativeUITransformPoc` 和 `NativeSpritePoc` 属于实验性组件，正式的 UITransform 和 Sprite 仍按第 11 节迁移。已有聚合 `index.jsb.ts` 可以保留为重导出入口；同一类的多个导出名不重复分配 Native 类型或实例。内部渲染类、gfx 对象、数学与事件类型继续使用现有绑定或 TS 实现，不因是依赖对象就强制增加独立薄壳。EventHandler 等参与序列化但不属于上述继承体系的辅助对象保留现有适配即可。

有 C++ 实现的类沿用 Asset/Material 的绑定原型适配方式。仍由 TS 实现的类可以在过渡薄壳中显式复用 TS 实现，不虚构 `jsb.XXX` 或宣称已 Native 化。薄壳存在、Native 替换配置已接入、Native 实现存在和符合目标设计，是四个不同的验收项。Native 组件禁止脚本继承；其他类的继承能力按各自 API 契约定义。

## 9. 序列化、Prefab、定时器和平台边界

### 9.1 序列化、Prefab 实例化与场景提交

**保存。** 对公开的 Native Asset、Node、Component 及其子类，各自的 `.jsb.ts` 在绑定类型上注册现有类 ID、属性名和序列化元数据。TS 序列化器按这些元数据读取薄壳暴露的属性。Node 薄壳按 C++ 组件数组的顺序提供组件引用，组件与资源沿用现有实例 ID 和资源引用格式。普通字段复用通用读写逻辑。类有自定义格式时，在薄壳原型补齐 `_serialize`、`_deserialize`，可参照 [SpriteFrame 薄壳](../cocos/2d/assets/sprite-frame.jsb.ts)。用户脚本的装饰字段仍由 TS 序列化器读写。

**组装。** JSB 复用 TS 加载器和反序列化器，经生成绑定创建实际对象，解析引用，展开嵌套 Prefab 并应用覆盖。节点和组件挂载按记录顺序提交给 C++。组装期间保持对象图未激活，写入 `enabled` 不触发 `onEnable`。实例化或克隆时重新建立生命周期状态、队列登记和脚本句柄。 [当前序列化入口](../cocos/serialization/index.jsb.ts) · [当前实例化入口](../cocos/serialization/instantiate.jsb.ts)

**Prefab。** `instantiate(prefab)` 保持同步，返回未挂到场景的实例根。JSB 编排模板到实例的映射、字段恢复和引用修复，可复用 C++ 的对象创建、复制以及批量挂载能力。调用方挂到目标父节点后，由 Native 根据层级状态决定是否激活；Prefab 实例化不提前启动组件。

**场景。** JSB 从 Bundle 取得 `SceneAsset`，完成未激活对象图的准备后将新场景交给 Native。Native 在等待提交期间持有该场景，按现有同步或帧末入口约定切换，并按基线顺序处理常驻节点、旧场景销毁、新场景激活和事件。Director 负责帧驱动与提交时机。资源查找、反序列化和 Prefab 展开留在加载入口。

**失败。** JSB 捕获创建、字段读取和恢复中抛出的原始值，按已完成的步骤撤销本次准备并传播对应异常。Native 挂载和撤销入口应能报告失败，保留从该脚本调用栈传播的异常。提交前的准备失败保留当前场景；提交后发生的回调异常、重入或部分状态变更沿用 Web 实测合同。已发布节点的组件替换及回滚仍作为独立入口验证。

**Camera 与 Canvas。** Camera 薄壳负责相机配置及 `targetTexture` 资源引用的读写，Canvas 薄壳负责 `cameraComponent` 的可空组件引用。先恢复引用，再允许 Canvas 的 preload 使用相机。仅因 Canvas 依赖而自动补齐的 RenderRoot2D 不生成独立记录，由加载流程重建。显式添加的 RenderRoot2D 正常保存并在加载时复用。

未知类型、缺失脚本、恢复异常必须沿用缺失组件处理策略并回滚 Native 引用，不能部分激活场景。

### 9.2 定时器

`schedule/scheduleOnce/unschedule` 在 Native Director 路径由 C++ 的 Scheduler 持有（`jsb._installScheduler`，[scheduler.jsb.ts](../cocos/core/scheduler.jsb.ts)），定时器未到期不进入 JS，到期只调用目标用户回调；该回调是用户工作，不计入"零 JS"（口径见[总计划执行门禁](native-binding-convergence-plan.md)）。C++ 对 ScriptComponent 启停和销毁通过窄桥接执行 resume/pause/unschedule，Native 组件的 jsb 绑定实例使用同样的目标身份适配，防止公共定时器 API 出现两种行为。没有 `_installScheduler` 的旧播放器和 OFF 回退继续使用 JS Scheduler，这属于兼容路径，不在零 JS 验收范围内。

Native Scheduler 不能替代 ComponentScheduler 的阶段和排序规则，两者职责分开。JS 回调身份、取消和引用管理沿用现有适配。

### 9.3 平台与继承兼容性

Web 和编辑器继续使用 TS 存储及调度；Native 构建替换入口不得污染 Web 路径。编辑器到 Native 的构建校验应提前报告继承目标 Native 类型的脚本，而非只在真机加载时失败。

Native 类型清单必须显式维护，并用于工厂、声明和构建诊断。首期只将 Sprite 加入直接绑定清单。后续按第 10 节逐项加入剩余 9 个目标组件，仍由 TS 实现生命周期的内置组件继续经 ScriptComponent 执行。若某 TS 内置组件在脚本继承链上依赖已 Native 化基类，则必须一并 Native 化或改为组合；不能借“引擎内置”豁免脚本不可继承约束。

禁止继承属于明确的兼容性变更：已有 `extends Sprite/Label/...` 用户代码改为独立 Component，在 onLoad 中获取被访问组件。组合组件需要的初始化先后关系通过执行顺序或业务就绪接口表达。

## 10. 组件分类与文件改动清单

### 10.1 直接导出原生绑定

本期暂缓 SpriteRenderer 和 ModelRenderer。Sprite 使用的纹理、图集和材质随 Sprite 试点验证，字体随 Label 验证。资源由 Asset 体系管理引用和释放，Node 的组件数组只登记 Component。资源的类元数据和必要的自定义读写由 JSB 薄壳提供。[资源逐类清单](native-2d-implementation-matrix.md#纹理图集字体与材质)

P2 已完成 Sprite 的受控直接绑定，P3 已接入激活与启停，P4、P5 分别接入帧更新与销毁。P6 迁移 UITransform、UIOpacity、Label、Graphics、Mask、RichText、RenderRoot2D，并新增 Camera、Canvas 两个组件的 C++ 实现。前八个 2D 类型已有 `n2d` 绑定。Camera 组件使用 `jsb.CameraComponent` 绑定，供 `cc.Camera` 使用。 Canvas 绑定到 `n2d.Canvas`，以 `cc.Canvas` 公开。

| 组件 | Native 直接导出 | TS 薄壳文件 | C++ 文件及迁移重点 |
| --- | --- | --- | --- |
| Sprite | `n2d.Sprite` | `cocos/2d/components/sprite.jsb.ts` | `native/cocos/2d/components/Sprite.h/.cpp`。用统一工厂创建，迁移节点、材质、SpriteFrame 和渲染登记逻辑 |
| UITransform | `n2d.UITransform` | `cocos/2d/framework/ui-transform.jsb.ts` | `native/cocos/2d/framework/UITransform.h/.cpp`。接通尺寸、锚点、变更事件及 Node UI 属性查询 |
| UIOpacity | `n2d.UIOpacity` | `cocos/2d/components/ui-opacity.jsb.ts` | `native/cocos/2d/framework/UIOpacity.h/.cpp`。将应用和清除透明度状态纳入启停与销毁 |
| Label | `n2d.Label` | `cocos/2d/components/label.jsb.ts` | `native/cocos/2d/components/Label.h/.cpp`。在激活前恢复字体及材质状态，销毁时释放渲染资源 |
| Graphics | `n2d.Graphics` | `cocos/2d/components/graphics.jsb.ts` | `native/cocos/2d/components/Graphics.h/.cpp`。组件实例在属性恢复前创建，几何数据仍可按需分配 |
| Mask | `n2d.Mask` | `cocos/2d/components/mask.jsb.ts` | `native/cocos/2d/components/Mask.h/.cpp`。通过统一查询关联 UITransform 与 Graphics，清理 stencil 状态及内部渲染数据 |
| RichText | `n2d.RichText` | `cocos/2d/components/rich-text.jsb.ts` | `native/cocos/2d/components/RichText.h/.cpp`。接通布局、字体及图片资源，审计内部 Label/Sprite 对象池的所有权与复用 |
| RenderRoot2D | `n2d.RenderRoot2D` | `cocos/2d/framework/render-root-2d.jsb.ts` | `native/cocos/2d/framework/RenderRoot2D.h/.cpp`。由 C++ 生命周期管理 Batcher2d 根节点注册，与 Canvas 组合改造同批落地 |
| Camera | `jsb.CameraComponent` | `cocos/misc/camera-component.jsb.ts`（新增） | 新增 `cc::CameraComponent : public Component` 及工厂注册。组件持有 `cc::scene::Camera`，供 Node 挂载并接受统一生命周期调度 |
| Canvas | `n2d.Canvas` | `cocos/2d/framework/canvas.jsb.ts`（新增） | 新增 `native/cocos/2d/framework/Canvas.h/.cpp`，实现 `cc::Canvas : public Component`。相机对齐、依赖装配和生命周期在 C++ 执行 |

每个目标组件按其 C++ 继承链接入 Component，并登记工厂、回调能力与类型元数据。TS 薄壳复用绑定构造器并补齐原型、幂等 `_ctor` 和序列化元数据。移除旧包装类的 `_native` 或 `_nativeRoot`、TS 生命周期转发及旁路挂载。资源恢复在 onLoad 前完成，依赖 JS 的资源操作经明确的服务入口执行。`getUIComponent(typeId)` 由统一组件查询或其维护的索引提供。

首期 Sprite 依赖尚未直接迁移的 UITransform，应经统一查询及过渡适配取得其原生数据。P6 迁移前需复核 Mask 内嵌的 Graphics、Mask 按类型从节点查询的模板 Sprite，以及 RichText 池化的 Label/Sprite。内部渲染对象由所属组件管理，需随 Component 所有权迁移调整存储方式。只有作为真实 Node 组件挂载的对象才进入统一组件数组和调度，避免内部渲染对象因复用组件实现重复登记。

### 10.2 ScriptComponent 的最终职责与过渡接入

Native 平台最终由 C++ 统一调度所有组件。只有用户脚本对应的 `ScriptComponent` 需要查询和调用 JS 生命周期钩子。Native 内置组件的激活、启停、帧更新和销毁全部由 C++ 执行。组件薄壳负责公开 API、原型和序列化适配；Native 专用 JSB 加载入口负责加载和实例化编排。 [加载与提交合同](#91-序列化prefab-实例化与场景提交)

迁移期间，生命周期仍由 TS 实现的内置组件可暂时通过 C++ `ScriptComponent` 接入统一调度。JS 实例保留类名、类 ID、装饰器和业务字段。组件完成 C++ 迁移后，移除该类型的过渡适配。Web 继续沿用现有 TS 实现。

| 类型 | 接入方式及需要检查的文件 |
| --- | --- |
| 用户脚本 | `cocos/scene-graph/component.jsb.ts` 提供公共 `cc.Component` 继承和桥接入口，核对 `cocos/scene-graph/index.jsb.ts` 的出口。直接或间接继承已 Native 化组件的脚本应改为继承 Component，并通过查询访问目标组件。 |
| TS 内置组件的过渡接入 | 初始清单包括迁移前的 `Layout`、`Widget`、`Button`、`Toggle`，以及仍由 TS 实现的动画、音频、物理组件。经公共入口统一桥接，逐项审计直接读取旧生命周期标志、写入 Node 组件数组或手动调度的调用点。 |
| TS UIRenderer 及派生类的过渡接入 | `MotionStreak`、`ParticleSystem2D`、Spine `Skeleton`、DragonBones `ArmatureDisplay`、`TiledLayer` 在迁移前可经 TS UIRenderer 接入 `ScriptComponent`。共享渲染能力及查询兼容按第 10.4 节处理。 |
| 缺失脚本 | `cocos/misc/missing-script.ts` 接入缺失类型恢复规则。 |

P5 期间仍采用旧 JSB 包装的组件，也按过渡方案登记。其内部 `n2d` 对象提供渲染和数据能力。C++ 调度器只登记对应的 `ScriptComponent`，每个逻辑组件只有一份生命周期调度记录。

### 10.3 C++ Canvas 对 Camera 和 RenderRoot2D 的依赖

Web 侧 `Canvas extends RenderRoot2D`。Native 侧沿用同节点组合约定，新增 `cc::Canvas`，在组件工厂和 `native/tools/swig-config/2d.i` 注册。`canvas.jsb.ts` 直接导出 `n2d.Canvas`，通过原型与元数据适配保留 `cc.Canvas`、`cameraComponent`、`alignCanvasWithScreen`、执行顺序 100、单实例约束及旧场景字段。`cc.config.json` 的 Native 替换与 RenderRoot2D 切换一起启用。

- Canvas 通过统一依赖装配入口取得同节点的 RenderRoot2D。动态添加和旧场景、Prefab 恢复使用同一装配规则，在激活前复用已有显式组件或补齐一个运行时依赖。补齐的依赖进入 Node 的 C++ 组件数组，可由组件查询取得。保存时沿用 Canvas 的序列化记录，加载时据此重建运行时依赖。显式 RenderRoot2D 按原格式保存。
- RenderRoot2D 负责 Batcher2d 的根登记。Canvas 的 C++ 启停和销毁只联动由它补齐的根。显式根保留自身 enabled 和所有权。切换前验证根登记按 Node 去重。
- CameraComponent 是可空的序列化引用，允许位于其他节点。恢复该引用后，Canvas 在 preload 按需触发幂等的相机创建。替换或释放引用时解除旧相机订阅。销毁 Canvas 后，相机仍按其自身生命周期运行。
- 将对齐逻辑移至 C++。当相机存在且启用屏幕对齐时，屏幕输出使用 `screen.windowSize.height / view.getScaleY() / 2` 计算正交半高，RenderTexture 输出使用 `visibleRect.height / 2`。相机节点的世界坐标取 Canvas 的 x、y 和当前约定的 z=1000。保留 renderMode 对 Camera.priority 的兼容行为。
- 通过窄接口读取 view/screen 的度量并接收窗口、设计分辨率变化。已有 Widget 时，preload 调用其 updateAlignment。目标纹理变化复用 Camera 的通知，订阅从 preload 到 enable 须幂等，停用、换相机和销毁均按订阅所有权清理。Canvas 薄壳负责类型及序列化适配。
- 验证旧场景仅有 Canvas、Canvas 与显式根共存、空相机、跨节点相机以及 Prefab 克隆。原 Canvas 引用仍指向 Canvas，`getComponent(RenderRoot2D)` 返回组合中的根组件。

### 10.4 UIRenderer 的共享实现与查询

C++ UIRenderer 继承 Component，集中维护颜色、材质、priority、混合参数和脏渲染队列。Sprite、Label、Mask、Graphics 保留各自的 UIRenderer 派生关系。Node 可通过 C++ 类型查询找到具体组件或其 UIRenderer 基类。Native 组件在脚本层的访问与继承限制由 JSB 薄壳实现。

- 为已迁移 Native 渲染组件适配公开渲染 API 和 Node UI 属性。重点检查 `cocos/2d/framework/native-ui-materials.ts`、`cocos/scene-graph/node-ui-properties.ts`、2D assembler 和渲染数据调用点。
- 在统一组件类型匹配中维护 TS UIRenderer 对这些 Native 具体类型的查询兼容，覆盖按构造器或类名查询与 `requireComponent(UIRenderer)`。用 `cocos/ui/button.ts`、`cocos/sorting/sorting-2d.ts` 及 TS UIRenderer 的子节点查询验证。P2 已验证 Sprite 的基类查询。P6 扩展直接绑定清单时，逐类验证 `instanceof UIRenderer`、声明类型和构建诊断的兼容边界。

### 10.5 后续改动入口

| 范围 | 接入位置与边界 |
| --- | --- |
| 对象与桥接 | 扩展已有 [Component](../native/cocos/core/component/Component.h) 和 [ScriptComponent](../native/cocos/core/component/ScriptComponent.h)。Node/Component 核心管理挂载、解绑与生命周期；SWIG 绑定公开接口，窄 manual 适配器处理用户构造/回调、包装保活、异常和 VM 清理，不承载状态机或第二套组件数组。 |
| 激活与调度 | 在 C++ 场景/组件模块实现 NodeActivator、ComponentScheduler。通过 Native 专用 Node、Scene 和 Director 入口切换阶段所有者。Web 的同名 TS 类用作语义对照。 |
| 公开 API 与序列化 | 先按真实头文件与用户 API 更新 `scene.i`、`2d.i`、`assets.i` 等 SWIG 配置及必要 typemap，再补充 Native 专用[类注册](../cocos/core/utils/index.jsb.ts)、[反序列化入口](../cocos/serialization/index.jsb.ts)、[Node 薄壳](../cocos/scene-graph/node.jsb.ts)和逐类元数据。构造、字段恢复与引用修复完成后再激活；不全量取消内部方法的 `%ignore`，不手改生成文件。 |
| 定时器、销毁与旧调用点 | P3 适配组件启停对应的定时器暂停与恢复；P5 统一提交销毁并取消定时器。审查快照、借用渲染对象、旧销毁循环及混合对象队列。整帧阶段 5 再迁移通用定时服务的到期判断。 |

## 11. 分阶段实施计划

P0–P7 记录原功能验收范围，当前按 [R0–R8](native-binding-convergence-plan.md#实施顺序与阶段门禁)执行。R0 清点职责、合同及后端，R1 完成生命周期调用结果合同并保持原有 se 融合，R2 补齐 Native 对象核心。R3 纯内置线及 R4–R7 的组件验收使用纯内置场景。剩余 33 项主表、纯用户场景和全部用户组件与内置组件的混合用例统一归入 [ScriptComponent 最终实现](native-binding-convergence-plan.md#scriptcomponent-最终实现与混合验收)。每批验证后删除对应手写业务，完整发布沿用最终实现节点的验收记录。

P0–P7 验收组件生命周期。Director 的原生帧驱动、输入与事件派发、系统更新和渲染提交按[原生平台整帧执行迁移计划](native-frame-runtime-plan.md)继续推进。该计划以“零 JS”为最终验收条件：没有用户自定义 ScriptComponent 的场景每帧在 Native 层运行，事件派发和系统更新也不进入 JS；ScriptComponent 转发的用户脚本事件不计入（口径见[总计划执行门禁](native-binding-convergence-plan.md)）。

当前入口是 CMake 选项 `CC_NATIVE_COMPONENT_API`。P7 已签收 Windows MSVC x64/V8 单配置 Release 播放器的新缓存默认开启，编辑器和其余配置默认关闭，显式值与已有缓存优先。它同时启用 P2 实例 API、P3 激活器和 P4 帧调度器。执行器按构建验证，回退时重新加载场景。

| 阶段 | 前置 | 主要交付 | 验收门槛 |
| --- | --- | --- | --- |
| P0 行为基线与边界确认 · Windows/V8 已记录 | 无 | 生命周期 trace、类型/继承依赖清单、API 与绑定验证 | 已知语义及差异均可复现；关闭开关无行为变化 |
| P1 C++ 对象与 Node 存储 · 已实现 | P0 | Component/ScriptComponent、UIRenderer 派生链、强引用数组、工厂及查询 | 纯 C++ 创建/挂载/移除/失败回滚和引用测试通过 |
| P2 JSB 实例与 API · Windows/V8 受控验收通过 | P1 | Component 薄壳、Sprite 原型适配、稳定绑定身份、禁止继承、属性恢复 | 两类组件 API、脚本继承、序列化身份及拒绝路径通过 |
| P3 C++ 激活与启停 · Windows/V8 受控验收通过 | P2 | NodeActivator、激活栈、事件及定时器桥接 | preload/load/enable/disable trace 对齐，无重复回调 |
| P4 C++ 帧调度 · Windows/V8 受控验收通过 | P3 | 排序队列、延迟登记、Director 适配 | 混合组件顺序、start 边界、暂停/reset 和异常行为通过 |
| P5 销毁与首期验收 · Windows/V8 受控验收通过 | P4 | 销毁协调、GC 清理、同节点 Sprite 与普通脚本集成 | Sprite 直接绑定和普通脚本经 ScriptComponent 进入同一 C++ 生命周期，从创建到销毁验证通过 |
| P6 从 Sprite 扩至 10 个组件 · Windows/V8 四批已验收，跨平台门禁待验 | P5 | 直接绑定清单扩展、Canvas 组合、UIRenderer 兼容、平台报告 | 10 个目标组件全部通过，Web/编辑器回归通过 |
| P7 默认启用与发布 · Windows MSVC x64/V8 单配置 Release 已签收 | P6 | 默认配置、迁移说明、发布回退与验收记录 | 已验证配置按签收范围默认开启；兼容路径保留到发布稳定期结束 |

### P0：基线和最小验证

2026-11-25，已在整帧基线提交 `5a54544726` 的 Windows x64/V8 播放器上运行首个混合 Prefab 场景。Debug 与 Release 的 29 次组件回调、2 次节点事件、10 项检查和结束标记逐条相同。记录包含相对帧号、调度阶段、节点与组件标识、回调入口的 flags、启用状态和两种有效性检查。[Debug 记录](acceptance/native-2d-20261125/component-lifecycle-debug.json) · [Release 记录](acceptance/native-2d-20261125/component-lifecycle-release.json)

| 操作 | Windows 旧路径实测语义 |
| --- | --- |
| 复制失活 Prefab | 脚本的装饰器字段指向副本上的 Sprite。放下测试端对组件的强引用并调用 V8 GC 后，按类型查询仍返回同一对实例。脚本 onLoad 读取到该 Sprite 时，Sprite 自身的 onLoad 尚未执行。 |
| 在 onEnable 中激活子节点 | 子脚本的 onLoad、onEnable 同步完成后，父节点上排在后面的 Sprite 才执行 onEnable。 |
| 在 update 中新增脚本并禁用自身 | COMPONENT_ADDED 发生在新脚本可查询之后、onLoad 之前。新脚本在同帧 lateUpdatePhase 末尾收到 start，下一帧首次 update。原脚本跳过当帧 lateUpdate，再启用时只执行一次 onEnable。 |
| 替换已登记脚本的 update | 下一次调度命中新方法。ScriptComponent 的桥接需要保留这一行为。 |
| 分别销毁组件和节点 | 显式销毁组件会立即 onDisable，普通有效性仍为真，严格有效性为假。AFTER_UPDATE 后先 onDestroy，再移出数组并通知 COMPONENT_REMOVED。销毁整棵节点树时，子脚本先于父组件 onDestroy。 |

JSB 能力检查对真实 `n2d.Sprite.prototype` 临时插入适配原型，验证同一接收者仍可调用继承的 Native 方法，并在检查结束后恢复原型。另将 JS 派生的 `cc.Material` 写入 Native Sprite 材质槽，再经 C++ 读回同一个 JS 派生实例。这两项为后续绑定设计提供依据。这些探针保留为 P0 证据；实际 ScriptComponent 与 Sprite 的受控播放器结果见本节 P2 记录。

复跑使用[整帧基线中的 Windows 播放器与导出工程](native-frame-baseline.md#复跑)。在原 PowerShell 循环中使用下列命令生成组件报告。

```powershell
node "$probe/run-frame-baseline.cjs" "$build/native-2d-m6-gpu.exe" "$export/data" "$build/component-lifecycle.json" --component-lifecycle
```

**磁盘 Prefab 与异常回归。** 在 `af91bc5586` 的混合场景基础上，夹具从资源目录读取文本 Prefab，经 TS 的 `deserialize` 恢复后再实例化。它检查节点反向引用、脚本指向的 Sprite、非默认 fillRange，并在脚本 onLoad 时再次检查实例和字段。基线 Debug、Release 以及重新编译的 Release 播放器的 14 项检查和全部记录一致，原 29 次回调与 2 次节点事件逐项保留。这次使用的资源没有外部 UUID 依赖。[Prefab 文件](../native/tests/2d-poc/fixtures/component-lifecycle.prefab) · [三种构建的哈希及共同记录](acceptance/native-2d-20261125/component-lifecycle-disk.json)

| 注入异常的位置 | 调用者、完成标志与后续组件的行为 |
| --- | --- |
| 活动节点 addComponent 时直接进入 onLoad | 调用者收到原异常，仍能查询到已挂载实例。IsOnLoadCalled 保持为零，销毁节点时跳过该组件的 onDestroy。 |
| 激活子树时批量执行 onLoad | 报告异常后补写 IsOnLoadCalled，同批的后续脚本继续加载。销毁时执行该组件的 onDestroy。 |
| 调度器批量执行 start | 报告异常后补写 IsStartCalled，随后脚本在同一帧正常 start。 |

原生 Release 组件测试还通过 `Component&` 启停 Sprite、Graphics、Label 和 Mask，检查实际 RenderEntity 的启用位，以及 Sprite stencil 的清除与恢复。夹具在销毁后再推进一帧才结束播放器。早期版本在销毁帧直接结束时曾出现一次 Debug 进程关闭异常；调整后的 Debug 连续两次正常退出，关闭异常的根因尚未定位。跨后端、资源泄漏和新执行器的对照仍待验证。[原生测试](../native/tests/2d-poc/native/main.cpp) · [场景夹具](../native/tests/2d-poc/component-lifecycle-fixture.js) · [回归断言](../native/tests/2d-poc/verify-component-lifecycle.cjs)

- 复用 `tests/core/test-component-scheduler.js`、`test-component.js` 和 requireComponent 测试，形成可在 JS/Native 两端运行的场景描述与回调日志。
- 日志至少包含帧号、阶段、稳定组件 ID、节点 ID、回调、关键 flags、启用/有效状态与事件。
- 覆盖直接调用和批量调用的异常差异、自禁用、嵌套激活、动态方法替换及混合销毁顺序。
- 对照 Asset/Material 验证 JSB 脚本派生代理、n2d.Sprite 原型适配、元数据 patch 和稳定身份。确认公共 API 声明与不可继承检查的实现方式。
- 列出原 `_components/getWritableComponents/_uiComponents` 的所有写入口与目标组件的脚本派生链。记录 Sprite 对 UITransform 的依赖、Mask/RichText 的内部渲染对象、Canvas 的继承依赖以及 UIRenderer 的兼容查询。
- 性能基线仅作历史记录，不作为本计划的验收阈值。

### P1：对象与存储

Native 工厂与存储入口现已实现。Component 继承 CCObject，复用既有引用计数、有效性和生命周期标志。UIRenderer 与 ScriptComponent 直接继承 Component，Sprite、Label、Mask、Graphics 通过 UIRenderer 复用材质、渲染属性和脏队列。渲染组件使用挂载与卸载钩子更新后端；所有权检查集中在 Node、Component 和 JSB 引用转换处。ScriptComponent 的脚本类 ID、执行顺序和回调能力与每个实例的稳定 ID 分开保存。[Component](../native/cocos/core/component/Component.h) · [ScriptComponent](../native/cocos/core/component/ScriptComponent.h) · [Sprite](../native/cocos/2d/components/Sprite.h)

| C++ 入口 | 引用与行为 |
| --- | --- |
| `Component::create<T>()`、`Node::attachComponent(p)` | 工厂返回调用方持有的一份引用。挂载成功时 Node 再持有一份；调用方随后可 release。重复挂载、跨节点误挂、借用对象和失效对象均被拒绝。失败保持集合版本和引用计数。 |
| `Node::addComponent<T>()`、`addScriptComponent(classId, hooks, order)` | 创建并挂载，返回值借用 Node 的引用。挂载时建立 node 关联，不执行 preload、onLoad 或 onEnable。旧 2D 后端继续使用既有 setNode 入口。 |
| `getComponent<T>()`、`getScriptComponent(classId)`、`getComponents()` | 查询返回首个匹配，数组维持挂载顺序；getComponentVersion 可检测结构变更。调用方若需在可能修改数组的回调后使用同一实例，须预先 addRef，使用结束后 release。 |
| `removeComponent(p)`、节点销毁 | 移除时先解除双向关联，再释放 Node 的引用。节点销毁时清空集合并处理所持组件。已进入 CCObject 延迟队列的组件即使提前销毁，队列仍会释放其持有的引用。 |

本阶段的产品 JSB 仍由旧 TS 路径创建和调度组件，P2 接入脚本实例身份。C++ 工厂、数组与回调登记信息仅供 Native 使用。脚本资源和 Prefab 继续经 JSB/TS 反序列化。验证入口为 Windows 原生测试中的 `testOwnedComponents`，以及前述混合 Prefab 播放器回归。[Node 实现](../native/cocos/core/scene-graph/Node.cpp) · [原生回归](../native/tests/2d-poc/native/main.cpp)

Windows x64 的 Debug 和 Release 原生回归均通过。Release 播放器的混合 Prefab 产生 47 条与磁盘基线逐项一致的记录，71 帧整帧回归通过。对照生成的绑定，Component、UIRenderer、Sprite、Label、Mask、Graphics、UITransform、UIOpacity、RichText 和 RenderRoot2D 的 JSB 原型父类及可调用实例方法集合与基线一致。[混合场景基线](acceptance/native-2d-20261125/component-lifecycle-disk.json)

- 改造 `native/cocos/core/component/Component.h/.cpp`，新增 ScriptComponent 定义及模块构建配置，让 Sprite 经 UIRenderer 进入 Component 继承体系。
- 为 Node 增加权威数组、内部 attach/remove/query、集合版本和安全销毁遍历。
- 准备 CCObject 标志映射及生命周期元数据，验证旧 2D 对象的所有权过渡。
- 本阶段不开启产品运行时替换；通过独立 Native 测试验证新对象模型。

### P2：薄壳和实例身份

**平台边界。** P2 仅修改 C++、Native 专用 JSB 薄壳和 Native 构建入口。Web 继续使用现有的 `component.ts`、`node.ts`、`sprite.ts`、类注册与序列化实现。Native 需要复用这些接口时，在 `.jsb.ts` 或仅对 Native 生效的模块替换处接入。共享 TS 源文件中不添加 P2 分支，也不为 Native 拆分或搬迁 Web 类。

**验收。** 检查变更清单及模块替换条件，确认 Web 源文件与基线一致，Web 构建选择原 TS 模块。Native 开关关闭时回归既有 JSB 路径，开启时单独验证绑定身份、继承限制、组件查询和 Prefab 恢复。

- Native 的 `node.jsb.ts` 和 `sprite.jsb.ts` 加载 `component.jsb.ts`。薄壳保留原 `cc.Component` 构造器与类 ID，只在启用 P2 的运行时接入 ScriptComponent 工厂。`cc.config.json` 的 Native 模块替换为公开反序列化入口选用 `serialization/index.jsb.ts`。
- 按 Asset/Material 模式建立 Sprite 薄壳，适配原型、直接导出 n2d.Sprite、接入幂等 `_ctor` 和装饰器/序列化 patch。验证 Sprite 工厂和 Node 查询返回同一个 JS 绑定实例。
- 修改 `node.jsb.ts`，通过 Native 数组读取组件；实现工厂、JS 实例登记和失败回滚。
- P2 已验证 Sprite 的脚本派生注册、构造拒绝及 Prefab 恢复失败回滚。Native 专用类型声明与构建期诊断仍需在扩大直接绑定范围时验证。
- 为未迁移 TS 内置组件接入 ScriptComponent，保证其 JS 字段和方法仍在原实例上。
- 开关关闭时，现有类型导出和构建结果保持原行为。

**运行与验证。** Windows/V8 播放器用 CMake 选项 `-DCC_NATIVE_COMPONENT_API=ON` 启用 P2，默认值为 `OFF`。同一份 Native JSB 构建根据播放器是否注册组件工厂选择路径。通过 `node.addComponent(Sprite)` 暴露 C++ 工厂创建的实例，通过脚本构造器创建未挂载的 ScriptComponent，挂载时采集实例回调。Node 按 C++ 数组版本提供只读快照。节点解绑和 VM 关闭分别释放绑定保活引用。P2 的启停和帧回调仍由原调度器触发，C++ 激活与调度分别属于 P3、P4。

播放器验收使用 `native/tests/2d-poc/run-frame-baseline.cjs <播放器> <导出数据目录> <报告路径> --component-api`。关闭开关后用 `--component-lifecycle` 重跑同一个磁盘 Prefab。两条路径都核对激活前的字段与引用、脚本回调顺序、节点销毁和 GC。

2026-11-25 的 Windows/V8 验收通过了 14 项 P2 API 断言，覆盖同一绑定实例、基类查询、类名注册与构造拒绝、Prefab 增删、SpriteFrame 引用复用、构造失败和恢复失败回滚。混合 Prefab 的回调与事件顺序沿用 P0 验收器。[播放器夹具](../native/tests/2d-poc/component-lifecycle-fixture.js) · [断言与顺序基线](../native/tests/2d-poc/verify-component-lifecycle.cjs)

### P3：C++ 激活与启停

| 顺序 | 工作与责任 | 通过条件 |
| --- | --- | --- |
| 1. 接入状态和入口 | 将 Node 层级激活、活动节点 addComponent 以及 Component.enabled 的变化送给同一 C++ 激活器。自身 enabled、节点层级状态和有效启用分别记录。JSB 读取 C++ 的阶段标志，反序列化暂存期间只写属性。 | 失活节点挂载时回调为零；首次激活可在脚本 onLoad 读取恢复后的 Sprite 和资源；初始 disabled 组件完成加载，启用后只调用一次 onEnable。 |
| 2. 分发 Native 与脚本回调 | C++ 按任务批次执行 preload、load、enable。Sprite 的渲染登记和启停由其 C++ 实现执行。ScriptComponent 用已采集的能力位选择方法，取挂载时保活的原 JS 实例作接收者；按原调用路径处理异常。 | 同一节点上的 Sprite 与脚本共用一条顺序记录。Native Sprite 通过 C++ 探针观测，脚本核对 this、次数、先后及抛错后的兄弟组件行为。 |
| 3. 处理重入并切换入口 | 在回调可能增删组件、停用祖先或改挂子树时保护待执行对象，重新检查任务有效性。启停影响的定时器与更新登记通过过渡适配接入；P4 前仍由原帧调度器执行更新。 | 活动节点直接挂载、批量恢复后激活、onLoad 中停用父节点、onEnable 中增删组件均与基线相符。受控路径中旧 TS 激活器对这些对象的分发次数为零。 |

先以“失活节点上的 Sprite 和普通脚本，恢复后首次激活”为纵向用例。P2 夹具曾通过包装 Sprite 的 JS 方法记录回调；P3 验收要在 C++ 虚函数入口记录同名阶段，与现有脚本轨迹按帧合并。受控构建和默认构建分别运行，防止两个执行器对同一对象重复分发。[激活基线](../cocos/scene-graph/node-activator.ts) · [顺序断言](../native/tests/2d-poc/verify-component-lifecycle.cjs)

**Windows x64 / V8 Release 验收。** 使用与 P2 相同的 CMake 开关。C++ Node 的层级变化、活动节点添加组件以及 Component.enabled 写入均进入 NodeActivator。激活器先遍历子树，再分批执行 preload、load、enable。ScriptComponent 通过 JSB 在原实例上调用对应脚本方法。在 P3 提交 `40c0c7b64a` 中，TS 调度器处理定时器暂停恢复和帧队列登记，节点事件沿用原有派发路径。[C++ 激活器](../native/cocos/core/component/NodeActivator.cpp) · [JSB 适配](../cocos/scene-graph/component.jsb.ts)

复跑播放器时将 `run-frame-baseline.cjs` 的场景参数设为 `--component-activation`，使用开启 `RECORD_JSB_INVOKING` 的播放器。夹具遇到 Sprite 的 JS 激活或启停回调会报错，验证器从 C++ 探针读取这四次分发并与脚本记录合并。共 47 条记录，逐项对照 P0 磁盘基线。新增用例覆盖失活挂载、取消待加载任务、禁用组件首次加载、定时器暂停与恢复、重复启用、回调内增删和 onEnable 内自禁用。默认路径与受控路径均已验证：onEnable 内将自身 enabled 置为 false 时，若节点仍活动，则本次回调返回后仍写入 IsOnEnableCalled。默认构建另跑 `--component-lifecycle` 和 71 帧整帧基线。[P3 验收记录](acceptance/native-2d-20261125/component-activation.json)

### P4：C++ 帧调度

在现有 Director 阶段位置调用 C++ 的 start、update、lateUpdate，保持系统 update 的插入点。按负、零、正执行顺序分组，沿用同序比较规则和帧内延迟登记。Native 走虚函数，脚本以原实例接收 dt；已登记的方法被用户替换后，下一次调度应命中新方法。验收覆盖 start 一次、帧内新增或移除、动态替换、异常、暂停和 reset，以及无 update 能力的组件不入更新队列。C++ Director 的整帧接管见总计划阶段 3。[调度基线](../cocos/scene-graph/component-scheduler.ts) · [帧阶段基线](../cocos/game/director.ts)

**Windows x64 / V8 Release 验收。** C++ ComponentScheduler 在 P3 的启停结果上登记和移除组件。start 非零组按执行顺序稳定排序，重复更新的非零组以执行顺序和组件稳定 ID 排序，零组沿用快速移除语义。队列及执行中的回调使用配对的引用计数。重新启用会使旧登记失效，reset 会取消当前遍历剩余的回调并释放队列引用。脚本回调在原实例上按当前方法执行，start 不传参，update 和 lateUpdate 接收 Director 的原始 dt。[原生调度器](../native/cocos/core/component/ComponentScheduler.cpp)

使用与 P3 相同的播放器及导出资源，开启开关时运行 `run-frame-baseline.cjs <player> <data> <report> --component-scheduler`，默认构建运行 `--component-scheduler-reference`。测试通过 Director.tick 检查暂停、系统插入点、异常续跑、帧内新增、方法替换和 reset 后切场景，并继续逐项对照磁盘 Prefab 的 47 条记录。纯 C++ 测试让原生组件与 ScriptComponent 同队列执行，覆盖回调内 reset、引用释放及延迟登记期间的重新启用。[P4 验收记录](acceptance/native-2d-20261125/component-scheduler.json)

### P5 销毁与 Sprite 加普通脚本首期验收

- 完成 Component destroy、CCObject 协调提交和 Node 递归销毁，移除旧 JS 组件销毁循环。
- 完成 ScriptComponent 保活、销毁解绑、异常退出和 VM shutdown 清理。
- 使用两个 Sprite 引用同一 SpriteFrame，并从 SpriteAtlas 按名称取帧。场景或 Prefab 重载后，三处应指向同一资源实例；销毁其中一个 Sprite 后，另一个仍应正确绘制。
- 在真实 Native JSB 运行时，同一 Node 挂载直接导出的 Sprite 和一个普通 `extends Component` 的测试脚本。脚本具备 onLoad、start、update、lateUpdate、启停和销毁回调，使用现有 UITransform 兼容路径提供 Sprite 的渲染依赖。
- 对照 C++ 与 JS 回调日志，验证同一组件集合和调度器、符合基线的激活及执行顺序、每次转换的回调次数。验证直接绑定与脚本实例均保持查询和 Prefab 引用身份，序列化恢复先于激活。
- 覆盖暂停、启停切换、组件和节点销毁、场景切换及 GC。验证渲染与资源恢复，以及销毁后的调度、引用和资源清理。P5 验收通过后再启动 P6。

**2026-11-26 Windows x64 / V8 Release 验收通过。** 开启 `CC_NATIVE_COMPONENT_API` 后，Node 和 Component 的公开销毁入口直接进入 C++。普通 CCObject 的 JS 清理操作与原生对象按请求顺序进入同一个 FIFO。Director 在渲染前和切场景时提交当前批次，回调中新入队的请求保留到下一次提交。Node 遍历其子节点和组件，组件回调返回后解除挂载、使 JS 查询快照失效并释放 VM 根引用。JSB 负责节点事件、脚本字段与资源视图清理。VM 退出时解除回调并释放尚未执行的脚本请求。[销毁协调器](../native/cocos/core/data/Object.cpp) · [JSB 实现](../native/cocos/bindings/manual/jsb_scene_manual.cpp)

复跑 P4 的混合 Prefab 和空场景，再用同一播放器及导出资源运行 `run-frame-baseline.cjs <player> <data> <report> --component-destruction`，关闭开关时使用 `--component-destruction-reference`。测试重载磁盘中的 AtlasSprite Prefab，验证两个实例与图集按名称取得的帧具有相同身份，再通过 RenderTexture 像素回读确认销毁第一个 Sprite 后第二个仍然绘制。原生路径另验证重入提交、回调异常后继续、WeakRef 回收及进程内重启 V8 后重新加载场景。[验收记录](acceptance/native-2d-20261126/component-destruction.json)

### P6 迁移剩余 9 个组件

1. UITransform、UIOpacity 已直接绑定。Sprite 通过 Node 的 C++ 组件数组取得 UITransform，组件挂载、移除和替换会通知渲染器更新引用。
2. Label、Graphics 已直接绑定。两者通过 UIRenderer 继承 Component。Node 按具体类、类名和 UIRenderer 基类查询均返回原挂载实例。三个导入的字体 Prefab 已验证字体类型、位图帧引用、布局宽度与绘制结果。
3. Mask、RichText 已直接绑定。C++ Mask 管理模板形状和公开的绘制源，C++ RichText 管理布局、图文段池及有效启停。
4. 新增 Camera 组件与直接绑定。按 `camera-component.ts` 移植投影、视口、角度转换、裁剪面、清屏、可见层、优先级、曝光、后处理、RenderTexture 切换及坐标转换 API。C++ 在 onLoad 创建后端，在启停时挂入或移出 RenderScene，在销毁时解除纹理订阅并释放后端。Canvas 可能提前调用 `_createCamera()`，该入口与 onLoad 复用同一个后端实例。
5. 在 `cc.config.json` 登记 Native 替换。薄壳直接导出新增绑定，注册 `cc.Camera` 元数据、静态枚举和 `CameraEvent`，保留 `camera` getter 对既有 `jsb.Camera` 后端的访问。验证 Prefab 恢复和 `getComponent(Camera)` 的实例身份，以及禁止脚本继承。
6. 完成 RenderRoot2D 的直接绑定、同节点根装配及去重验证。它和 CameraComponent 可分别验收。两项通过后新增 C++ Canvas 和直接绑定，并在同一构建切换 Canvas 与 RenderRoot2D。对照第 10.3 节验证屏幕/离屏对齐、引用替换、连续启停及场景切换。

**P6 首批验收（Windows x64 / V8 Release）。** 开启 `CC_NATIVE_COMPONENT_API` 后，脚本导出的 `cc.UITransform` 和 `cc.UIOpacity` 分别就是对应的 n2d 构造器。Node 工厂创建并持有 C++ 对象，类名查询和 Prefab 克隆返回相同类型的绑定实例。脚本派生类在注册、构造和挂载时均被拒绝。薄壳提供类元数据与序列化适配。Size、Vec2 视图读取原生尺寸和锚点，Node 事件桥接至脚本监听器，priority 的兄弟排序保留在 Director 的 AFTER_UPDATE 阶段。UIOpacity 的 C++ 启停回调负责写入及复位 Node 的局部透明度。

复跑时使用 P5 同一导出资源。开启开关的播放器运行 `run-frame-baseline.cjs <player> <data> <report> --ui-components`，关闭开关时用 `--ui-components-reference`。两侧都在真实 RenderTexture 上核对 Sprite 的面积及颜色，原生路径另验证进程内 VM 重启后重复执行。纯 C++ 回归覆盖先挂 Sprite 再添加、移除和替换 UITransform，以及 UIOpacity 失活期间写入与重新激活。[首批验收记录](acceptance/native-2d-20261126/ui-components.json)

**P6 第二批验收（Windows x64 / V8 Release）。** 开启组件开关后，`cc.Label === n2d.Label` 和 `cc.Graphics === n2d.Graphics`。文本、字号、对齐以及线宽、端点和连接样式等标量的公开属性与序列化字段共用 C++ 存储。薄壳在激活前恢复字体、材质、颜色等序列化引用和值。C++ 启停回调控制 Label 的内嵌 Sprite 与 Graphics 的 RenderEntity，移除后可将保留的组件挂载到另一个 Node。销毁时释放字体订阅、纹理引用、路径及几何借用关系。

用同一份导出数据运行 `--renderer-components` 或对照模式 `--renderer-components-reference`。用例包含首批 UI 回归、三种字体 Prefab、Graphics 填充与描边、Mask 借用几何、RichText 段复用和 CHAR 共享纹理。两侧对比离屏像素数与文字宽度。开启开关的播放器在 V8 重启后重复执行。[第二批验收记录](acceptance/native-2d-20261126/renderer-components.json)

**P6 第三批验收（Windows x64 / V8 Release）。** 打开组件开关，`cc.Mask` 和 `cc.RichText` 分别直接导出 n2d 对应类。Mask 通过 UIRenderer 继承 Component。矩形、椭圆和路径模板使用 Mask 内嵌的 Graphics；脚本访问的路径源挂载在隐藏子节点上。图片模板复用或创建同节点的 Sprite。C++ 在切换模式时更新绘制源，在销毁时释放模板引用与辅助节点。

RichText 在 C++ 的有效启停回调中激活或隐藏段节点。节点失活期间的文本改动在重新启用时排版。文字段与图片段分别复用内部 Label 和 Sprite。JSB 恢复字体、图集及序列化字段，并按 C++ 通知增删现有 Node 触摸监听器。输入事件到达时，C++ 做段命中测试，JSB 调用命中段指定的脚本方法。输入派发和 Director 的迁移仍属于整帧计划的后续阶段。

复跑 `--composite-components` 和 `--composite-components-reference`，对照嵌套与反向遮罩的像素、模板类型切换、富文本 Prefab、图文点击、段复用以及切场景后的引用有效性。[第三批验收记录](acceptance/native-2d-20261126/composite-components.json)

第四批在 Windows x64 / V8 Release 中使用同一份场景数据运行 `--camera-canvas` 和 `--camera-canvas-reference`。原生构建在类声明注册时选择对应 JSB 薄壳，保留原始注册顺序和属性元数据。开关关闭时使用原声明的实现。

CameraComponent 持有渲染相机，按 C++ 生命周期挂入和移出 RenderScene。组件后端借用宿主 Node，宿主释放后，脚本保留的渲染相机的 node 为空。独立创建的渲染相机继续持有其 Node。Canvas 持有可空的 CameraComponent 引用，在 C++ 中响应目标变化并对齐。显式 RenderRoot2D 独立启停；Canvas 自动创建的根进入 Node 的组件数组，序列化和克隆时略过该根，由恢复流程重新装配。已有 Widget 的初次对齐、view/screen 的尺寸通知、脚本后处理属性以及脚本订阅的纹理变更事件通过薄壳与现有系统交互。[第四批验收记录](acceptance/native-2d-20261126/camera-canvas.json)

每组迁移复用 P5 的混合场景验收，加入对应资源和依赖回归，并移除已迁移组件的旧包装路径。
- 在项目支持的桌面及移动 Native 平台上执行正确性、GC、泄漏和构建验证；实际平台集合记录在报告中。
- 检查 Web/编辑器未被 Native 替换规则和声明变更破坏。

### P7 默认启用与发布

达到门槛后默认开启，保留发布级构建回退，稳定后再移除过渡兼容代码。

**Windows x64 / V8 发布回退已验证。** 基于 P6 提交 `ca445e78b1` 构建两个 Release 播放器，分别设置 `CC_NATIVE_COMPONENT_API=ON` 和 `OFF`，使用 `DEBUG=false` 的同一份引擎 JS。三次冷启动按 ON → OFF → ON 运行，只替换播放器及其 DLL。导出资源、注入的验收脚本和应用存档路径在三次运行中相同。两次 ON 运行分别额外重启一次 V8，覆盖组件与资源销毁。[发布回退验收记录](acceptance/native-2d-20261126/component-release-rollback.json)

首轮 ON 通过 UIOpacity 的公开属性写入透明度 0、enabled=false 的应用存档。OFF 加载这两个值并保存透明度 1、enabled=true，最后一轮 ON 读回了更新。三次运行从资源包加载同一 Sprite Prefab，销毁左侧 Sprite 前、后的亮像素数均为 `[64,64] → [0,64]`。字体、遮罩、RichText、相机目标切换的观测值也逐项一致。这里验证的持久化边界是已有导出资源和应用 JSON 存档；编辑器保存与重载属于单独的门禁。

**复跑方法。** 使用同一份 M6 graphics GPU 工程，在两个构建目录用 Ninja 配置 `CMAKE_BUILD_TYPE=Release`、`CC_DEBUG_FORCE=OFF`，分别传入 `-DCC_NATIVE_COMPONENT_API=ON` 和 `OFF`，构建目标 `native-2d-m6-gpu`。使用普通 Release 编译参数。保留每份 exe 同目录下的运行时 DLL 和对应的 `CMakeCache.txt`。将工程导出的 Windows `data` 复制到独立目录，然后在仓库根目录执行下列命令，将尖括号参数换成实际路径。

```text
node native/tests/2d-poc/build-graphics-gpu-engine.cjs WINDOWS graphics --release-out "<data副本>/src/cocos-js"
node native/tests/2d-poc/run-component-release-rollback.cjs "<ON目录>/native-2d-m6-gpu.exe" "<OFF目录>/native-2d-m6-gpu.exe" "<data副本>" "<验收输出.json>"
```

**项目迁移与发布。** 按第 10 节的组件清单检查用户脚本的继承链，包括经项目基类间接继承的情况。例如，原本继承 `Sprite` 的脚本改为继承 `Component`，在同一节点挂载 `Sprite`，通过 `getComponent(Sprite)` 访问渲染属性。已有场景和 Prefab 中，将原脚本持有的 SpriteFrame、颜色、材质等渲染字段迁到 Sprite，保留自定义脚本字段，复核其他对象对原组件的引用。新建节点可用 `@requireComponent(Sprite)` 声明依赖。发布时保留同一版本的 OFF 构建及匹配的运行库；回退时退出进程、部署 OFF 播放器、保留资源与存档并重新启动。恢复 ON 使用相同步骤。

**Windows 脚本帧回调。** 性能基线 `8f36815758` 记录了逐个分派 update 和 lateUpdate 的开销。C++ 调度器现在从当前顺序组取连续的有效 ScriptComponent，每次最多传递 256 个接收者。原生回调、无效组件和顺序组都是批次边界。JSB 依次读取实例当时的生命周期方法并调用，start 仍按原路径执行。遇到队列变更、销毁或阶段重入，C++ 先中止当前批次并取得已经进入的回调数，再按既有游标规则修改队列。旧薄壳可继续使用逐个分派。

**Windows 启停通知。** JSB 激活分派器用 `_activationEventProtocol = 1` 显式声明接受七个数字事件码，避免每次通知创建事件名字符串。未声明或不支持的版本继续走字符串协议，新薄壳也接受旧播放器的字符串。V8 同步调用接受栈上的借用参数数组，逐次调用独立存储，不共享重入可覆盖的参数。此优化不合并通知，不跳过 schedule、postActivate 或脚本钩子，也不修改 C++ 的激活遍历、调度和回调次序；Web 实现不变。

**定时任务通知需求。** 支持 `_trackComponentTimers` 的播放器由 JSB 在 Scheduler.schedule 和 scheduleUpdate 首次接触组件目标时登记需求。Component 保存一个对象生命周期内有效的布尔标记，任务仍由 JS Scheduler 持有。C++ 激活器对尚未登记任务的目标略过空的 pauseTarget/resumeTarget 通知，仍执行原有脚本钩子、帧调度登记和节点通知。取消后标记继续保留，后续登记使用同一路径。登记发生在原 schedule 入口之前，覆盖 onEnable/onDisable 内首次登记、两种参数顺序及 Director 更换 Scheduler 前已经创建的任务。新旧播放器与薄壳通过显式能力声明选择完整通知或按需通知。

**默认启用已签收。** `native/cmake/native-component-api.cmake` 对 Windows、64 位指针、MSVC x64 编译器目标、单配置 Release、V8 且关闭其余脚本后端、非 CC_EDITOR 的交集默认开启。其余配置默认关闭。已保存的 OFF 缓存继续关闭，显式传入 `-DCC_NATIVE_COMPONENT_API=OFF` 可生成回退播放器。测试覆盖 14 种配置，实际 Windows 导出工程删除该缓存键后配置得到 ON，并完成 Release 链接和 ON → OFF → ON 冷启动回退。[签收记录](acceptance/native-2d-20261126/component-default-release.json)

**2026-11-26 用户签收。** 用户以“验收P7”确认当前 Windows MSVC x64/V8 单配置 Release 的默认启用与发布验收。签收包含已记录负载中纯脚本实际启停帧相对 OFF 约 28% 的回退，OFF 为 0.6625 ms、ON 为 0.8695 ms，配对变化为 27.5635%。自动回归包括 7 个套件的 41 项测试、TypeScript 检查和 HTML5 引擎构建。该性能签收适用于本次报告中的配置和负载。[Windows 性能基线、复测与复跑方法](native-component-release-performance.md)

**后续推广验证。** 编辑器交互式保存重载、项目代表场景、其余目标平台及绑定后端继续保留为待验证项。各配置在取得对应证据后扩大默认启用范围。兼容执行器保留到已签收配置的发布稳定期结束。

**配置与回退命令。** 从同一导出工程配置 Windows x64 Release 播放器，新构建使用首条命令选择默认路径。已有 OFF 缓存如要切换，显式传入 ON，或用 `-UCC_NATIVE_COMPONENT_API` 仅移除该键后重新配置。回退包使用第二条命令，再分别构建对应的应用目标。

```text
cmake -S <导出工程>/native/engine/win64 -B <ON构建目录> -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake -S <导出工程>/native/engine/win64 -B <OFF构建目录> -G Ninja -DCMAKE_BUILD_TYPE=Release -DCC_NATIVE_COMPONENT_API=OFF
cmake --build <构建目录> --target <应用目标>
cmake -P native/tests/2d-poc/test-component-defaults.cmake
```

发布包携带对应播放器、运行库及资源，核对验收记录中的哈希。切换版本前退出进程，保留应用存档，启动后重新加载场景。回退包保留到该配置发布稳定期结束。

## 12. 测试矩阵与完成标准

| 分类 | 必测案例 |
| --- | --- |
| 首次激活 | 活动/失活节点添加；disabled 组件首次 load；子树分批阶段；无回调组件 |
| 启停重入 | onLoad 禁用自身/节点；onEnable 修改 enabled；onDisable 改父子关系；嵌套激活取消 |
| 更新 | start 一次；无 start 组件正常 update；start/update/lateUpdate 新增和删除；混合顺序 |
| 排序 | 负/零/正执行顺序；同序 ID 比较；零组移除；Native/Script 交错 |
| JS 桥接 | this、异常续跑、方法替换、用户脚本多层继承、绑定身份、无回调能力 |
| Native 薄壳 | 导出类型等于 jsb 类型；Component 原型关系；元数据 patch；C++ 创建后首次包装；`_ctor` 幂等；无额外 Native/ScriptComponent 实例 |
| 禁止继承 | 直接/间接 extends Native；绕过装饰器；Reflect.construct；伪造绑定类型；反序列化非法类 |
| 序列化往返与恢复 | 用旧场景及 Prefab 验证加载、保存、重载后的字段、组件顺序及引用身份。覆盖脚本字段、克隆、enabled 恢复、缺失脚本、失败回滚和 requireComponent，并检查首次生命周期回调看到完整对象图 |
| 销毁 | load 前销毁；重复 destroy；回调内销毁；组件与节点混合队列；onDestroy 访问 Node |
| 内存 | GC 压力；Node 唯一所有者；持有已销毁包装；场景反复切换；VM 退出 |
| 定时器 | 启停 pause/resume、onEnable 内 schedule、scheduleOnce、按回调取消、销毁清理 |
| 生命周期集成 | P5 同节点 Sprite 和普通脚本全链路，Director 暂停、reset/purge、场景切换、节点事件、渲染前资源释放 |
| 内置组件兼容 | P6 目标 9 个组件资源恢复与启停，UIRenderer 查询和 requireComponent，Canvas 旧场景与 Prefab 恢复、根登记去重 |
| 平台 | Web/编辑器原路径；Native 新路径和回退构建；目标绑定后端 |

现有 `native/tests/unit-test/src/component_test.cpp` 整个测试（`TEST(ComponentTest, isOnLoadCalled)`）处于注释块，不能作为已有可运行覆盖。`tests/2d-poc` 下已有可执行的核心和 JSB 用例，但依赖冻结资源与历史播放器，从 git 检出不能复现。要求：把可脱离冻结材料的核心用例（对象模型、激活、调度、销毁、引用交接，以及 §6.6 的异常注入表）迁入仓库内可复跑的测试目标，并接入 ON/OFF 的持续验证；需要真实 VM 的用例（GC、跨语言回调）单列，写明所需播放器和资源的来源。纯 C++ 测试之外必须有真实 JSB 集成测试，才能覆盖 GC 和跨语言回调。

完成标准：

1. 除已明确批准的禁止 Native 脚本继承等变更外，生命周期与事件 trace 对齐；差异逐项说明。
2. 生命周期标志、Node 组件集合、调度登记和延迟销毁均无双重权威。
3. Native 生命周期没有 JS 包装转发；脚本生命周期不被重复调用。
4. 有效挂载的脚本组件不被 GC，销毁后引用可释放，无悬挂 Node 和循环保活泄漏。
5. 目标 Native 组件无需 JS 用户对象也能完成 C++ 生命周期；需要资源服务的依赖有明确接口。
6. Web、编辑器和 Native 构建/运行验证通过，兼容性迁移提示可提前发现非法继承。
7. 性能不在当前计划的验收范围内，不设阈值。已有的 Windows/V8 性能数据只作历史记录。

## 13. 风险与回退

| 风险 | 应对 |
| --- | --- |
| 激活/重入语义变化 | P0 trace 基线，按阶段差分，修复与移植分开 |
| 双重回调或销毁 | 单执行器模式、调试断言、迁移后删除原入口 |
| JS/Native 引用环 | 逻辑销毁显式解绑，GC/退出测试，统计未释放实例 |
| Native 禁止继承破坏旧代码 | 类型清单、构建诊断、组合访问迁移示例 |
| TS 内置组件继承已 Native 化基类 | 迁移前扫描依赖闭包，一并迁移或改为组合 |
| flags/数组旁路写入 | Native 权威、写入口收口、调用点审计 |
| 脚本 update 桥接成本 | 无回调不登记，减少额外 getter/桥接，按场景测量 |
| 平台替换影响编辑器 | 构建范围隔离，分别验证导出、声明和数据格式 |

回退以构建/启动模式为单位，重新加载场景；不迁移正在运行的 Component 实例。新旧构建都读取同一序列化格式。

**OFF 路径的维护与退出。** OFF 保留旧调度器和借用式挂载，是第二套生命周期实现，维护成本和行为漂移风险都真实存在。要求：

1. 在 OFF 存续期间，同一源码的 ON 和 OFF 两种配置都要持续构建并运行回退用例（至少 ON→OFF→ON 冷启动和存档读写）。仓库的 `.github` 中没有引用 `CC_NATIVE_COMPONENT_API` 或 `tests/2d-poc` 的任务，须补上；在补上之前，不得把 OFF 视为已维护的配置。
2. 新功能默认只做 ON 路径，OFF 不跟进，除非发布回退需要；因此 OFF 只能回退到已签收版本的行为，不承诺新功能。
3. 退出条件：被签收配置的发布稳定期结束，且其回退包已不再需要时，一并删除 OFF 分支、借用式 `_uiComponents`、`isManagedComponent` 兼容和相关 `#if`。删除前先列出仍依赖它们的调用点。

P2 的默认 OFF 构建沿用既有脚本继承行为。P7 发布时明确各配置对 Native 具体组件的继承限制。回退到旧调度器需要完整可运行的兼容实现；已移除旧实现的配置应回退到对应发布版本并重新加载场景。

## 14. 非目标与待验证事项

非目标：用户脚本 C++ 编译、Web 生命周期下沉、完整编辑器重写、通用 Scheduler 全量下沉、活动场景热切换执行器，以及 Native 组件的脚本继承支持。

后续仍需取得以下证据：

- P6 在其余平台的类型声明兼容、UIRenderer 的 TS 派生类型查询、编辑器保存以及其余配置的序列化往返。
- P7 后续推广的平台与后端覆盖、编辑器、项目代表场景及对应配置的发布回退。Windows MSVC x64/V8 单配置 Release 已完成当前范围的 P7 签收，整帧计划继续验证原生 Director、输入和稳态 JS 进入次数。
- **性能（历史记录）。** P7 签收时记录的纯脚本实际启停帧约 28% 回退（OFF 0.6625 ms、ON 0.8695 ms，见[性能基线](native-component-release-performance.md)）保留为历史数据。当前计划不考虑性能收益，该数据既不用于否决已有签收，也不要求补纯 Native/混合场景的收益测量。需要性能结论时另行立项。
- **"零 JS"口径（已明确）。** 没有用户自定义 ScriptComponent 的场景，每帧在 Native 层运行，不触发 JS 调用；事件派发和系统更新也不进入 JS，输入由 Native 路由直接交给内置组件（如 UI Button）响应。有用户自定义 ScriptComponent 时，Native 的 ScriptComponent 把对应的脚本事件转发给用户脚本，这些转发是用户工作，不计入 JS 调用。完整定义见[总计划执行门禁](native-binding-convergence-plan.md)。此前把定时器单列为"张力"的说法撤销：Native Scheduler 已持有定时器，到期才进入用户回调（见 §9.2）。

上述事项应产生可审查的验证结果；不能在未验证时将接口草图标记为已实现能力。
