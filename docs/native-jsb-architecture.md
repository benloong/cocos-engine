# Native 与 JSB 分层架构

审查简版 · 依据 2026-12-08 现行设计。本文描述目标分层，源码文件用于说明当前接线和代表性入口。

## 分层架构图

```mermaid
flowchart TB
    TS["TS 层<br/>帧循环 · 资源加载 · 场景编排"]
    JSB["JSB 薄壳层<br/>*.jsb.ts · 原型 · 元数据 · API 适配"]
    B["SWIG 生成绑定层<br/>公开类型注册 · 调用转发"]
    SE["se 运行时交互层<br/>对象包装 · 值转换 · 脚本回调"]
    N["Native C++ 层<br/>CCObject · Scene / Node / Component · Asset<br/>生命周期 · 内置组件 · 渲染"]
    P["Platform 层<br/>节拍 · 窗口 · 输入 · 文件 · 网络"]
    TS --> JSB
    JSB -->|"调用 jsb 公开 API"| B
    B -->|"调用构造、方法和属性"| N
    B -->|"使用包装和值转换"| SE
    N <-->|"包装身份、共享缓冲区与回调"| SE
    N -->|"平台服务"| P
    P -->|"Tick / gameTick / Pacer"| TS
```

## 各层职责

### Platform 层

接入操作系统，提供窗口、输入、文件、网络和平台节拍。节拍经 Native `Engine::tick()` 与现有 `Tick`／`EventDispatcher` 发出 `gameTick`，再由 Pacer 交给 `Game`。Native 渲染通过 GFX 后端提交绘制命令，`se` 接入配置的脚本引擎后端。

### Native C++ 层

持有运行时对象和资源，负责引用计数、状态、生命周期及底层业务。

- **Object（`CCObject`）** 提供有效性、销毁状态和延迟销毁的公共机制。
- **场景图（`Scene`／`Node`）** 表示场景根、父子关系、节点变换和组件归属。C++ 执行拓扑变更及已接入的对象操作。
- **`Component`** 由挂载它的 Node 持有。原生组件及其子系统在既有阶段执行实际的激活、更新和清理。Sprite、Label、Graphics 是已接入的内置组件示例。
- **`Asset`** 表示原生资源对象，负责已接入类型的运行时状态及底层资源寿命。资源加载和场景数据组装由脚本侧编排。
- **`Root` 与渲染子系统** 执行原生渲染、批处理和绘制提交。

### SWIG 生成绑定层

CMake 在构建时使用 SWIG 及 `.i` 配置生成 C++ 绑定。生成绑定将获准公开的类型和继承关系注册到 `jsb`，将脚本 API 调用转发给 Native 构造函数、方法和属性访问器，并通过 `se` 处理对象包装和值转换。图中箭头表示调用方向。

### `se` 运行时交互层

`se::ScriptEngine`、`se::Object` 和 `se::Value` 提供脚本引擎接入、对象包装、身份复用、值转换和脚本回调。Native 对象层通过现有 `se` 入口调用脚本回调，双方保留既有的包装身份和共享缓冲区协作。图中的双向箭头表示运行时交互。

### JSB 薄壳层

公开 Native 类型通过对应薄壳接入引擎脚本 API。薄壳负责原型与参数适配，提供类 ID、装饰器等元数据和 TS 序列化接入。例如 `node.jsb.ts`、`scene.jsb.ts` 和 `asset.jsb.ts` 分别接入 `jsb.Node`、`jsb.Scene` 和 `jsb.Asset`。SWIG 生成的 C++ 绑定与仓库中的 TS 薄壳共同形成这条调用链。

### TS 层

`Game` 接收节拍并调用 `Director.tick(dt)`。脚本 Director 负责整帧编排，脚本 `Scheduler` 在既有系统阶段运行。脚本 Director 创建、初始化并持有 Native Root。`AssetManager`／`Bundle` 编排资源加载，TS 序列化器与 JSB 共同处理 Scene／Prefab 的反序列化、实例化、引用恢复和组装。Director 编排场景切换、常驻节点交接及新场景激活。

## 两条运行链路

- **一帧**　平台节拍 → `Game` → `Director.tick(dt)` → 输入、组件阶段、系统更新、延迟销毁 → `root.jsb.ts` → C++ `Root::frameMove()` → Director 帧末维护。
- **一次场景加载**　`AssetManager`／`Bundle` → TS 序列化器与 JSB 组装 → 经 SWIG 创建 Native 对象、写入字段和建立引用 → 交付未激活的 Scene → 脚本 Director 切换并激活。Prefab 实例化交付未挂载的实例根。

依据 [Native 对象系统、脚本抽象与 SWIG 实施计划](native-binding-convergence-plan.md#最终目标与当前基线)及[原生平台帧循环现行设计](native-frame-runtime-plan.md#现行帧循环设计2026-12-08)。
