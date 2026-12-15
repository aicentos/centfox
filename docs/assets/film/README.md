# Centfox，让想法成为行动

30 秒，1920×1080，30 fps。用 QuickTime 打开 Centfox.mp4 预览普通话合成旁白版，Stage.mp4 保留配乐和音效，适合现场讲解。

## 分镜（秒）

- 0–3.4 输入睡眠追踪手表设计需求，按键声同步。
- 3.4–5.7 代码与脉冲光束交叠。
- 5.7–9.7 粒子卷成球面，拆解任务。
- 9.7–14.1 三条轨道示意智能体并行调用工具。
- 14.1–20.9 推近设计画布，展示手表设计样例。
- 20.9–25.3 手机连接桌面，客户端开源与插件生态。
- 25.3–30 粒子汇聚，桌面图标与品牌口号定格。

画布与手表图来自仓库 docs/assets，图标来自 apps/desktop/build/icon.png。画面为示意动画和仓库截图合成，未录制实时任务。

## 编辑与重渲染

在 macOS 上安装 uv、FFmpeg（含 libx264）、Swift 命令行工具，使用系统苹方和 Tingting。解压后进入工程目录运行以下命令。第一步渲染画面和封面，第二步合成音轨并覆盖两版输出。只修改声音时可复用第一步生成的 vision.mp4。

```sh
uv run --no-project --with numpy --with pillow --with opencv-python-headless film.py
uv run --no-project --with numpy sound.py
open Centfox.mp4
```

在 film.py 的 frame 中调整镜头与文字，在 sound.py 修改和弦、声效和旁白时间表。旁白时长超过镜头将触发断言。系统字体索引及语音版本可能因 macOS 版本而异。
