# Native Canvas 视图与渲染组件清理

产品提交 `327fb085ea` 接续 `2c28a46703`，将 Canvas 的默认视图同步，以及 Graphics/Mask 的薄壳清理编排交给 C++。JSB 只交接已有公开原型、描述符与运行时引用；旧 SDK 和 Director 关闭配置保留原路径。共享 TS/Web 实现不变。

## 职责与可观察顺序

Canvas 在 C++ 对象中持有视图监听状态。预加载先对齐 Widget，再设置屏幕与可见高度；启用和停用按既有顺序登记或移除两种视图通知，并保留重复启停时的短路行为。默认 `_syncCanvasView` 和 `_onResizeCamera` 在 C++ 执行；实际用户覆写、getter 和事件方法仍在调用时读取。原始异常、失败后的部分状态、严格阶段比较，以及比例数值转换顺序均沿用原行为。已有视图服务与公开参数继续复用，不新增脚本服务或类型。

监听状态属于运行中的 Canvas，不复制到新克隆。无 VM 克隆测试检查原对象保留监听状态、克隆从未监听状态开始；播放器同时检查激活、克隆、停用和销毁。

Graphics/Mask 的 `_onPreDestroy` 保留声明所在原型的 `super` 查询语义，并始终执行实际 `_destroyNative`。父类异常继续传播；清理也抛错时，清理异常替代父类异常。Graphics 先设置退休标志、清空路径覆盖、解除 Mask 连接、释放材质投影，再解除后端引用。直接绑定的 Mask 连接参数是 Graphics 组件本身。Mask 按原链式赋值顺序先清空 SpriteFrame，再清空后端引用。重复清理、getter/setter、用户覆写和部分失败均保留原顺序。

公开薄壳不新增 `onDestroy` 生命周期入口。监听状态访问器和 C++ 调用桥不进入生成绑定清单；未新增智能指针、NativeComponent 或 C++ 序列化逻辑。旧实现仅作为受支持回退配置的兼容路径保留，其脚本执行继续计入统计。

## 验证范围

专项包含 26 种操作、两次 VM，共 52 个区间；同一 SDK 使用旧播放器和新播放器，比较完整行为及顺序。有引擎脚本的区间由 48 个降到 0。原克隆专项的 6 个 Canvas/Graphics/Mask 残留消除，达到 0/36。异常测试覆盖登记、取消登记、父类清理和 `finally` 清理的原始异常身份与部分状态。

检查点同时验证带执行探针的 Native ON、OFF、仅组件 Native，以及相同最终源码的普通 Release ON → OFF → ON；普通 Release 仅比较行为，不作零脚本执行的计数证据。包含旧 SDK 兼容、恢复 ON、1,570 个既有区间、8 个触摸包、构造/添加组件/Prefab、组合绘制、Camera/Canvas、Widget，以及 ON/OFF 各 19 项核心测试和 PoC。完整 tsc、47 项 Jest、clang-format 12.0.1 改动范围和 MSVC 栈检查分别记录。

新增视图与清理处理函数各占 248 字节栈帧；派发主体仍为 27,496 字节、外层 64 字节。未提高链接器栈或限制调用深度。Native SDK SHA-256 为 `ea12a566a8c1c6bc9829f1920870bff1c66a021df7d4b8a3209f3157609bcaef`；Web 包哈希保持不变。

复验：`node native/tests/2d-poc/verify-canvas-shell-cleanup.cjs`。最终源码、七份播放器、SDK、构建终态、编译宏和原始运行日志以[检查点](acceptance/native-2d-20261130/native-canvas-shell-cleanup-checkpoint.json)为准。所有播放器和无 VM GL 测试串行运行，使用 `Local\CocosNativePocValidation` 互斥锁。

本批是定向检查点。requiring-frame/加载诊断、其他 Component 默认方法、显式更换基类的兼容路径、Native Prefab、Scene/SceneGlobals 仍需推进。完整当前源码 Windows 队列、启动稳定性、性能及 Debug/Editor/其他平台门禁尚未关闭；不能由本批零区间结果推导整帧目标已经完成。
