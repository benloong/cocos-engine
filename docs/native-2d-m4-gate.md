# Native 2D M4 Mask + Graphics Gate

## 2026-12-05 当前验收

Windows Debug 和 Release 各与冻结 Web 基线逐字节比较 23 张 96×96 GPU 图像，最大通道差值为 0。四种 Mask、反向、嵌套、空模板、销毁后恢复、默认世界坐标命中以及 Graphics 曲线和 9 组端点／连接组合均通过。后继绿色图形用于检查 stencil 恢复。Sprite 和位图 Label 使用同一帧，销毁 Sprite 后 Label 仍能绘制。[逐图哈希、播放器和 SDK 指纹](acceptance/native-m4-20261205/windows-web-gpu.json)

786 组 Web 与原生 Graphics 几何对照、32 项 M2／M3／M4 定向测试通过。39 项纯内置生命周期主表中有 36 项与 Web 一致，3 项两端均无测试入口。当前 Debug 启动回归来自 Node 查询安装时读取缺省的生成绑定能力标志。修复用现有 `se` 检查标志类型，继续复用已生成的绑定。Windows Debug 使用本机已记录的 `/Z7` 构建配置。

当前复现入口沿用图形验收工程的 Windows 资源与冻结 Web SDK。每次运行使用新目录。Windows 运行启用 `--file-result`，完整 RGBA 经无损压缩写入样本文件。

```powershell
$p = 'native/tests/2d-poc'
$b = "$p/build"
$fixture = '--extension=m4-mask-graphics-fixture.js'
node "$p/run-ccobject-lifecycle-baseline.cjs" web "$b/m4-web" "$b/r1-lifecycle-20261202/web-release-sdk/engine/cc.js" $fixture
node "$p/run-ccobject-lifecycle-baseline.cjs" native "$b/m4-debug" $debugPlayer $debugData $fixture --file-result
node "$p/run-ccobject-lifecycle-baseline.cjs" native "$b/m4-release" $releasePlayer $releaseData $fixture --file-result
node "$p/compare-m4-mask-graphics.cjs" "$b/m4-web/results.json" "$b/m4-debug/results.json" "$b/m4-release/results.json"
```

M4 已关闭。GPU 几何、提交成本和平台范围继续见 [M6.3 与 M6.4](native-2d-m6-plan.md#m63-graphicsmask-完整性承接-m43)。

## 历史验收

2026-11-25 的 cocos-cli 新包在 Windows Debug、Release 均通过默认 Mask 的世界坐标命中及 Graphics.impl 的生命周期、路径绘制与遮罩像素门槛。[验收记录](./native-2d-m6-gate.md#2026-11-25-m0-位图宽度与-m4-公开接口签收)

> 结论：**Windows native M4 功能收口通过**。
> 跨平台矩阵、Web 像素对照和 native 三角化性能结论不在本次 Windows 收口范围，按计划留给 M6/M4.3。

> 2026-11-13 同步：以下为既有 Windows 验证记录，未重跑。M4 功能通过不等于终态通过；Graphics 三角化/描边/性能与 Web 对照承接到 [M6.3](./native-2d-m6-plan.md)，平台与稳定性归 M6.4。

## 1. 通过项

| 能力 | 状态 | 证据 |
|---|---|---|
| RECT Mask | 通过 | normal red=6400 |
| RECT inverted | 通过 | inverted red=44800 |
| ELLIPSE Mask | 通过 | ellipse red=5140（π/4≈5026） |
| SPRITE_STENCIL | 通过 | sprite red=3360（右半 alpha） |
| GRAPHICS_STENCIL | 通过 | red=1600（40×40） |
| 嵌套两层 Mask | 通过 | red=3600（60×60） |
| Graphics rect fill | 通过 | 80×80 → opaque=6400 |
| Graphics 路径 API | 基础通过 | moveTo/lineTo/rect/roundRect/circle/ellipse/arc/bezier/quadratic |
| Graphics fill/stroke | 基础通过 | 颜色、lineWidth |
| M2/M3 回归 | 通过 | M0 checks + Jest 20 |

## 2. 回归命令

```powershell
$env:CC_M2_APP_EXE='...\cocos-m1-test.exe'
pwsh -NoProfile -File v4\native\tests\2d-poc\run-m0-checks.ps1

pwsh -NoProfile -File v4\native\tests\2d-poc\run-m4-mask-probe.ps1
pwsh -NoProfile -File v4\native\tests\2d-poc\run-m4-extra-probe.ps1
```

结果：

```text
M2 pixel probe: PASS
M3 Label probe: PASS
M0 checks passed
Jest: 20 passed

M4 Mask probe: PASS
  normal red=6400, inverted red=44800
  ellipse red=5140, sprite red=3360
  Graphics opaque=6400

M4 extra probe: PASS
  GRAPHICS_STENCIL red=1600
  nested Mask red=3600
```

## 3. 明确不在本次阻断范围

- macOS / iOS / Android / OHOS 的 Mask/Graphics 像素矩阵（M6）；
- Web 与 native 的逐像素对照；
- native 三角化/GPU buffer：M4 采用 256×256 CPU 兼容栅格化；
- lineJoin/lineCap/miterLimit；
- Graphics 性能 KPI（CPU 光栅化成本）；
- Sprite/Graphics 合批统计。

## 4. 结论

Windows native M4 的 Mask 与 Graphics 功能栈已闭合：

- 四种 Mask 路径均有像素证据；
- 嵌套 stencil 正确；
- Graphics 基础 path/fill/stroke 可用；
- M2/M3 无回归。

上述非阻断项进入 M4.3/M6。M4 Windows 可以关闭。
