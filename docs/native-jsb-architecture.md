# 引擎 Native 架构

Native 引擎由引擎脚本层、JSB 薄壳与绑定层、Native C++ 对象与业务层，以及平台和底层后端组成。脚本层负责帧循环、资源加载和场景编排；C++ 持有运行时对象与资源，执行内置组件业务和渲染；JSB 连接两者的类型、API 与对象身份。

## 1. 整体架构

```mermaid
flowchart TB
    subgraph SCRIPT["引擎脚本层"]
        LOAD["AssetManager / Bundle<br/>资源加载 · 序列化 · Scene / Prefab 组装"]
        FRAME["Pacer → Game → Director<br/>输入 · 组件阶段 · 系统 / Scheduler<br/>延迟销毁 · 帧末维护"]
        SCENE["Director 场景管理<br/>场景切换 · 常驻节点交接 · 激活编排"]
        SHELL["JSB 类型薄壳<br/>原型 · 类 ID · 元数据 · API 适配"]
        ROOTS["Root 薄壳"]
    end
    subgraph NATIVE["Native C++"]
        BIND["SWIG 生成绑定<br/>公开类型 · 继承 · 方法与属性"]
        ADAPT["窄 manual 适配<br/>值转换 · 包装 · 脚本调用边界"]
        SE["se 运行时交互<br/>ScriptEngine / Object / Value"]
        OBJ["CCObject · Scene / Node / Component · Asset<br/>对象身份 · 引用 · 状态 · 拓扑"]
        BIZ["内置组件及对象子系统<br/>生命周期阶段 · 队列 · 算法"]
        RENDER["Root / Batcher / RenderEntity<br/>原生渲染与绘制提交"]
    end
    PLATFORM["Platform<br/>节拍 · 窗口 · 输入 · 文件 · 网络"]
    GFX["GFX 后端"]
    VM["脚本引擎后端"]
    PLATFORM -->|"Tick / EventDispatcher / gameTick"| FRAME
    FRAME --> SCENE
    LOAD -->|"未激活的 Scene"| SCENE
    LOAD --> SHELL
    SCENE --> SHELL
    FRAME -->|"绘制阶段"| ROOTS
    SHELL --> BIND
    ROOTS --> BIND
    BIND --> OBJ
    BIND --> RENDER
    BIND -.-> SE
    BIND -.-> ADAPT
    ADAPT -.-> SE
    ADAPT --> OBJ
    OBJ <-->|"包装身份与共享缓冲区协作"| SE
    OBJ --> BIZ
    BIZ --> RENDER
    RENDER --> GFX
    OBJ -->|"平台服务"| PLATFORM
    SE --> VM
```

实线表示主要调用或运行时交互，虚线表示绑定依赖。分层是职责划分，se 与 Native 对象通过包装身份和共享缓冲区协作，不要求物理隔离。

## 2. 各层职责

| 层次 | 职责 | 边界 |
| --- | --- | --- |
| 引擎脚本层 | `Game`、Director、Scheduler、资源加载、序列化、Scene／Prefab 组装及场景切换 | 编排执行阶段，不重复维护 Native 组件的业务状态和算法 |
| JSB 类型薄壳 | 将实际 Native 绑定类型接入引擎 API，适配原型、参数、类 ID、装饰器及序列化字段／值视图 | 不创建第二个组件实例，不实现几何、文本、材质等 Native 业务算法 |
| SWIG 生成绑定 | 注册公开类型及继承，将构造、方法和属性访问转发到 C++，复用值转换规则 | 只暴露公开 API，不承担对象业务与场景组装 |
| se 与窄 manual 适配 | 对象包装、身份复用、值转换、脚本回调、异常传播和 VM 清理 | 适配跨语言语义，不承载组件算法或业务调度 |
| Native 对象与业务层 | 对象创建、引用计数、有效性、运行时状态、拓扑操作、内置组件、内部队列和渲染 | 接收运行时值和对象操作，不解析 Scene／Prefab 包数据 |
| Platform 与底层后端 | 提供节拍、窗口、输入、文件和网络服务；由 GFX 提交绘制，由脚本引擎后端执行脚本 | 提供底层能力，不承担引擎场景与组件业务 |

### 2.1 引擎脚本层

脚本 Director 是唯一的整帧驱动者，按阶段推进输入、组件、系统、延迟销毁、绘制和帧末维护。脚本 Scheduler 在系统阶段运行；C++ 组件及对象子系统在对应阶段执行自身业务。

Director 创建、初始化并持有 Native Root，绘制时经 Root 薄壳调用 C++ `Root::frameMove()`。场景切换、常驻节点交接和新场景激活由脚本 Director 编排。

`AssetManager`／`Bundle` 负责资源请求、依赖处理与加载调度。TS 序列化器及 JSB 负责把资源数据恢复为 Native 对象图。Web／编辑器使用 TS 实现，Native 通过专用薄壳接入 C++ 类型，两者保持一致的公开 API 和运行时语义。

### 2.2 Native 对象与业务层

C++ 持有场景图、组件和资源的运行时状态，执行拓扑变更、组件生命周期阶段、几何装配、文本排版、材质处理及渲染。内部注册、队列、排序和状态变更由所属 Native 子系统管理。

Root 与渲染子系统负责原生帧绘制。组件产生的 RenderEntity／RenderDrawInfo 进入 Batcher 等渲染对象，由 GFX 后端提交绘制命令。自定义渲染管线通过引擎的渲染入口接入。

### 2.3 JSB、SWIG 与 se

JSB 类型薄壳直接适配并导出实际绑定类型，而不是另建一个 TS 组件来持有 Native 组件实现。Asset、Node、Component 及其公开子类通过对应薄壳提供 API 和序列化元数据；其他运行支撑对象使用相应的聚合绑定与适配入口。

CMake 根据 [SWIG 配置目录](../native/tools/swig-config/)中的 `.i` 规则生成 C++ 绑定。公开构造、方法、属性及继承关系通过生成绑定接入；manual 仅处理必要的参数、包装和脚本调用边界。

内部激活器、组件调度器、监听列表及运行时缓存池保持 Native 私有。以 `_` 开头的 Native 方法、属性、静态成员及绑定辅助方法不作为脚本 API 导出。序列化字段键与类元数据属于数据合同，带下划线的键不意味着存在同名 Native 访问器。

`se::ScriptEngine`、`se::Object` 和 `se::Value` 提供脚本引擎交互。对象层保留 CCObject 的 se 身份，以及 Node、RenderDrawInfo、RenderEntity 的共享缓冲区与 actor 归属；ArrayBuffer／TypedArray 视图连接脚本 API 与 Native 存储。

## 3. 对象模型与所有权

运行时遵循：**一个 Native 对象、一份状态权威、一套调度与销毁提交。** 脚本包装和序列化暂存字段不构成第二套业务状态。

| 对象 | 职责与所有权 |
| --- | --- |
| `CCObject` | 提供有效性、销毁请求、销毁状态和延迟销毁机制，是对象生命周期的公共基础 |
| `Scene`／`Node` | 表示场景根、父子关系、变换及组件归属；C++ 持有实际场景图并执行拓扑操作 |
| `Component` | 由所属 Node 强持有；组件到 Node 的反向指针为非 owning 裸指针 |
| `Asset` | 持有资源运行时状态及底层资源；加载与自动释放策略由脚本资源系统编排 |
| `Root` | 由脚本 Director 创建、初始化并持有，组织 Native 渲染对象与绘制提交 |

Node 按挂载顺序以 `ccstd::vector<cc::IntrusivePtr<Component>>` 保存组件。构造、挂载、恢复和销毁作用于同一个组件实例。C++ `UIRenderer` 直接继承 `Component`，`Sprite`、`Label`、`Mask`、`Graphics` 继承 `UIRenderer`；Native 组件使用实际 C++ 继承链。

RefCounted 对象的 owning 引用使用引擎 `IntrusivePtr`，不再由 `shared_ptr` 包装同一引用计数。弱关系和查询索引不持有对象；发生回调、重入、移除或销毁时，通过稳定快照或显式临时引用保证访问期间的寿命。

### 包装身份与 VM 生命周期

同一 Native 实例按 se 的映射规则复用脚本包装。Node 挂载引用、资源引用、包装保活和事务临时引用分别管理，不因脚本可见性而改变对象归属。

VM 清理前停止脚本交付并释放回调与句柄；VM 重建后不复用旧 VM 的包装身份或句柄。共享资源及循环引用的恢复由组装层处理，不通过复制资源或建立全局脚本强根替代引用关系。

## 4. 运行链路

### 4.1 帧循环

```text
Native Engine::tick()
  → Tick / EventDispatcher 发布 gameTick
  → Pacer → Game._updateCallback()
  → 脚本 Director.tick(dt)
      1. 帧开始事件与输入处理
      2. 组件 start / update
      3. 系统 update（含脚本 Scheduler）
      4. 组件 lateUpdate
      5. 延迟销毁
      6. 系统 postUpdate
      7. 绘制 → Root 薄壳 → C++ Root::frameMove()
      8. 帧末维护与帧结束
```

`Game.step()` 使用同一个 Director 入口。`Game.pause()` 停止自动驱动；Director 自身暂停时跳过逻辑更新，但保留绘制。

平台输入和窗口事件通过相应入口交付，Director 在帧内推进输入处理阶段；平台事件不必全部经过帧输入队列。Native 子系统在对应阶段更新对象状态，绘制阶段统一进入 Root。

代表性入口：[Game](../cocos/game/game.ts)、[Director](../cocos/game/director.ts)、[Scheduler](../cocos/core/scheduler.ts)、[Root 薄壳](../cocos/root.jsb.ts)及[平台事件桥](../native/cocos/bindings/event/EventDispatcher.cpp)。

### 4.2 资源与 Scene 加载

1. `AssetManager`／`Bundle` 解析资源请求和依赖，调度文件、网络读取及解码，Native 提供底层服务。
2. TS 序列化器与 JSB 类型薄壳解析类 ID、字段和 UUID 依赖，恢复共享引用及循环引用。
3. JSB 编排对象创建、嵌套 Prefab 展开、覆盖及图组装，经 SWIG 写入 Native 对象并建立父子和组件关系。
4. 准备完成后交付**未激活的 Scene**，由脚本 Director 编排常驻节点交接、旧场景销毁、新场景发布及激活。

加载、组装、切换和激活是独立边界。C++ 负责对象及已提交关系，不实现 Scene／Prefab 的 `serialize`／`deserialize`。

### 4.3 对象与 Prefab 实例化

`instantiate` 在 TS／JSB 引擎脚本层实现。对象图遍历、实例创建编排、字段复制、图内引用映射，以及 Prefab 的嵌套展开、覆盖、根重定向和缓存工厂均由该层负责，经生成绑定逐项创建和组装 Native 对象。Node／Prefab 实例化返回**未挂载的实例根**，由调用方决定何时接入运行时层级。

直接实例化和缓存命中使用相同的组装边界：实例化工厂、复制逻辑和准备回滚均在 TS／JSB 执行。C++ 只提供单个对象创建、属性与引用写入、父子关系和组件挂载等基础操作，并管理对象寿命；**不提供对象图复制能力，也不实现实例化缓存工厂或复制事务。**

## 5. 生命周期与错误处理

Native 对象与 Web 运行时保持一致的可观察生命周期语义，涵盖构造、恢复、有效性、激活启停、帧调度、立即／延迟销毁、字段与资源清理，以及重入和失败后的行为。

- **逻辑销毁与物理释放分离。** 外部引用可以延长存储寿命，但不能推迟逻辑清理或改变对象的有效性与归属语义。
- **失败通过显式结果传递。** 成功、未进入、取消和失败分别处理，调用方根据结果推进或保留状态和队列，不回放已执行的回调。
- **JS 异常由 se 传播。** 脚本调用返回 `false` 表示调用失败，可能伴有挂起异常；调用方沿原调用链返回，由引擎传播异常。C++ 不保存、重抛或转换异常值，挂起异常时不再次进入脚本。入口已捕获、上报并继续的行为遵循该入口的语义。
- **清理责任跟随事务边界。** 成功、失败及重入退出时均释放各自的临时引用。未激活图的准备回滚由 JSB 编排；运行中对象保留各阶段已发生的副作用，不把所有失败统一处理为全量回滚。

## 6. 运行环境与类型边界

Native 运行环境包含引擎脚本、脚本引擎和 Native 对象系统，并非无 JS 运行时。资源包包含引擎启动代码、受支持的内置组件及资源数据，不包含用户脚本模块、自定义组件或指向用户脚本的事件绑定。

内置对象通过公开绑定供脚本操作；组件构造、注册、挂载和恢复仅接受受支持的 C++ 内置类型，不支持脚本派生组件。公开 API 的调用能力与用户组件的扩展能力是不同边界。
