# Widget 原生运行时

本项属于整帧计划的内置组件和逐帧 JS 入口迁移。第一批实现 C++ Widget 与 WidgetManager 对象模型，下一批接入 JSB。C++ 不实现 serialize/deserialize，不修改 Web Widget，也不新增智能指针。

## C++ 职责与所有权

`Widget final : Component` 使用类型 ID 12、执行顺序 110，直接存入 Node 的强引用组件数组。没有新增 NativeComponent 类。LOAD 确保 UITransform 依赖，ENABLE 登记管理器及原生通知，DISABLE 退出活动列表，销毁和脱离宿主释放通知登记。默认模式、ONCE 标记、启停时机和禁用期间的 ParentChanged 观察沿用 TS 行为。

Director 拥有一个 WidgetManager。管理器在指定初始化位置安装 AFTER_UPDATE 和 AFTER_SCENE_LAUNCH 原生监听器；重复安装幂等，shutdown 解除监听和清空活动列表。它保留原有深度优先收集、按需重建和共享迭代游标。遍历中的组件拥有显式引用；移除当前元素修正游标。同步布局回调可以销毁当前 Widget 或重入对齐。当前阶段尚未从 JSB 调用 install，因此线上播放器仍执行原 TS 管理器。

Widget 的显式 target 通过私有的零类型 Component 登记借用 Node 的生命周期通知，不保有 target Node，避免“祖先拥有子节点，子节点的 Widget 又拥有祖先”的引用环。Node 销毁自动解除该登记；布局组件替换时更新观察对象。管理器的活动数组只保有 Widget，Widget 不反向保有宿主 Node。跨同步回调所需的 Node、布局和组件临时保活使用成对 addRef/release。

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
| W1 · C++ 对象模型 | 本批的 Component 派生类、管理器、对齐、原生通知和所有权修复 | 无 VM 测试与 1,152 组实际 TS 算法比对；Windows 三配置绘制、场景驱动、变换缓存和发布回退；不宣称已移除 TS Widget |
| W2 · JSB 实例与管理器切换 | 具体 Widget 直接绑定；新增 Widget.jsb.ts，仅适配属性、元数据、序列化和原型；恢复字段使用原始存储入口，公开 setter 保持转换语义；管理器在原 init 插入点切换为 C++ | 脚本不可派生 Native Widget；构造/addComponent/恢复/克隆身份一致；高精度输入、脚本变换缓存、布局/变换回调时序、异常、重入、GC、两次 VM；默认组件 ON/Director OFF 及 OFF/OFF 保留原路径 |
| W3 · 原生操作与整帧复测 | 原生夹具创建和连续修改 Widget，驱动启停、窗口参数、目标替换及销毁；删除对应 TS 自动帧监听 | 纯原生 Widget 操作区间实际 JS 执行为零；有用户监听器时只交付应有回调；同包像素/回退及稳态帧执行清单复测；未迁移的输入仍计入整帧 |

窗口和设计分辨率职责不以直接调用 setVisibleRect/onResized 代替迁移。W2 可以在现有 JSB 窗口通知处适配，W3 及整帧输入阶段还须把真实平台尺寸变化接入原生服务，检查 Canvas、Camera、Widget 的先后关系。此前不得声明平台窗口路径零 JS。

第一批验收和准确支持范围保存于 [Widget C++ 验收记录](acceptance/native-2d-20261126/native-widget-core.json)。整帧目标仍受 [主计划](native-frame-runtime-plan.md) 的零执行门禁约束，Native Director 默认开关保持关闭。

W1 已通过上述核心测试，1,152 组位置、尺寸及未舍入结果的最大相对误差为 0。Windows Component/Director 的 ON/ON、OFF/OFF、ON/OFF 三配置绘制及适用的两次 VM 通过；原生驱动、变换缓存精度/回调时序/克隆/GC、原生事件单测及 2D 冒烟通过。未启用诊断计数的普通 Release ON → OFF → ON 发布回退通过。SWIG 忽略原生监听计数方法，生成注册表检查确认未向脚本导出这些内部接口。

最终包的空场景仍为 ON 每帧 2 次 API 进入、19 次脚本函数调用，OFF 为 1 次进入、54 次调用；各采集 60 帧和后续 10 帧，gap 为零。这仅证明第一批未改变已有前端路径，不是 Widget 原生操作或性能改善的签收。验收聚合可复现为：

```powershell
node native/tests/2d-poc/verify-widget-core.cjs native/tests/2d-poc/build/native-director-stage3 docs/acceptance/native-2d-20261126/native-widget-core.json
```
