# NexAD · 多语翻译

把"一条中文口播视频生成多语言字幕版"做成可用工具：Whisper 识别 → NLLB 翻译 → 字幕烧进画面 → 每种语言一条成片 + SRT。

![界面截图](docs/screenshot-main.png)

**全流程 CPU 运行**，不需要显卡，也不需要联网（模型下载完成后）。

## 快速开始（第一次安装）

需要 **Python 3.10+**（[下载](https://www.python.org/downloads/)，安装时勾选 *Add Python to PATH*）。

```bat
git clone <本仓库地址>
cd NexAD-translate
setup.bat
```

`setup.bat` 会自动做四件事：建虚拟环境 → 装依赖 → 装对齐用的 CPU 版 torch → 下载模型（约 2.9 GB，走 `hf-mirror.com` 国内可直连）。

**电脑配置较低**时用轻量模型，体积约省一半（识别与译文质量略降）：

```bat
setup.bat lite
```

装完后启动：

```bat
server\_run_server.cmd
```

然后用浏览器打开 <http://127.0.0.1:8124/>。

> 启动后**不会**留下命令行窗口——服务在后台跑（`pythonw` 无控制台），日志写在 `server/_server.log`。
> 要停止服务：任务管理器里结束 `pythonw.exe`。

### 手动安装（不用 setup.bat）

```bat
python -m venv server\.venv
server\.venv\Scripts\python.exe -m pip install -r requirements.txt
server\.venv\Scripts\python.exe -m pip install --index-url https://download.pytorch.org/whl/cpu torch
server\.venv\Scripts\python.exe -m pip install --no-deps stable-ts
server\.venv\Scripts\python.exe server\fetch_models.py asrbest mtbig
```

### 仓库里为什么没有模型和虚拟环境

| 不包含 | 原因 |
| --- | --- |
| `server/models/`（2.9 GB） | 体积太大，由 `fetch_models.py` 按需下载 |
| `server/.venv/`（1.2 GB） | `pyvenv.cfg` 写死了本机绝对路径，换台机器必然失效，必须重建 |
| `server/data/` | 使用者自己上传的素材与成片 |

所以 clone 下来只有 **3 MB 左右**。

## 启动

```bat
server\start.cmd
```

打开 <http://127.0.0.1:8124/>。端口可用参数改：`server\start.cmd 8124`。

## 依赖

| 依赖 | 说明 |
| --- | --- |
| Python 3.10+ | 已建好 `server/.venv` |
| `imageio-ffmpeg` | 自带 FFmpeg 二进制 |
| `faster-whisper` + `transformers` + `sentencepiece` | ASR 与 NLLB tokenizer |
| `zhconv` | 繁体转简体 |
| `torch` + `stable-ts` | 参考原文对齐（见下）；缺了会自动退回纯 ASR |

```bat
server\.venv\Scripts\python.exe -m pip install imageio-ffmpeg faster-whisper transformers sentencepiece zhconv
rem 对齐用的 torch 从 CPU 索引装（PyPI 默认会去解析 CUDA 轮子）
server\.venv\Scripts\python.exe -m pip install --index-url https://download.pytorch.org/whl/cpu torch
server\.venv\Scripts\python.exe -m pip install --no-deps stable-ts
```

`stable-ts` 只用它的对齐功能，所以 `--no-deps`：`openai-whisper` 可以不装，它在缺
`whisper` 包时会退回内置的音频常量。

## 模型（首次使用前下载一次）

```bat
server\.venv\Scripts\python.exe server\fetch_models.py asrbest
server\.venv\Scripts\python.exe server\fetch_models.py mtbig
```

| 环节 | 模型 | 体积 |
| --- | --- | --- |
| 语音识别 | `faster-whisper-large-v3-turbo`（CT2 int8） | 1.6 GB |
| 翻译 | NLLB-200 distilled 1.3B（CT2 int8） | 1.4 GB |

下载走 `hf-mirror.com`（直连 huggingface 不通），缓存在 `server/.hf/`。

## 功能

- 上传/拖入一条视频（本项目自带上传，不依赖延展项目）。
- 选择目标语言（**48 种**，英/日/韩/西/法/德/阿/泰 默认展示，「全部 48 种」展开完整列表），每种语言输出带烧录字幕的成片 + 封面 + `sub.srt`。字幕字体按语种自动选：拉丁/西里尔/希腊/希伯来用 Segoe UI，中日韩用微软雅黑，泰/老挝用 Leelawadee UI，印度诸语用 Nirmala UI，缅甸语 Myanmar Text，高棉语 Khmer UI。
- **参考原文**输入框：把原片文案粘进去，就用 stable-ts 把这句话**强制对齐**到音频上，每句的起止直接取该句首末词的真实时间，而不是靠 ASR 猜。这是本项目最重要的一项——纯 ASR 在"口播 + 背景音乐"上容易听错，时间也偏。没填原文、或对齐装不上时，仍走原来的 ASR + 原文模糊校正（`_align_to_script`）作为兜底。
  实测（8 句受控中文语音，逐句真值已知）：填原文后起点误差中位 0.049 s、终点误差中位 0.089 s，8 句里 7 句两端进 300 ms；纯 ASR 分别是 0.142 / 0.659，且只有 1 句进 300 ms，还会在尾部静音上幻觉出一段不存在的字幕。
- **时间轴按词落位**：两条路径都用词级时间戳（对齐路径来自 stable-ts，纯 ASR 路径来自 Whisper 的词级时间），一条字幕的起止取它首末词的真实时间，并在**真实停顿**处断句，不再按字数比例切分。这样在有背景音乐、VAD 分不出停顿的口播上，字幕不会提前出现或赖在画面上。实测同一支 36 秒带 BGM 的广告：原来 4 条（其中一条长达 9.5 秒、覆盖两句之间 5.8 秒的音乐空档），现在 7 条，逐条贴着人声。纯 ASR 路径的终点误差也因此从均值 0.581 s 降到 0.103 s。
- **编辑时间轴**：字幕轨右上点「编辑时间轴」，或**直接点字幕轨里任意一条**跳到那条。弹窗里有：
  - **实时预览**：预览用的是**未烧字幕的原始上传素材**（`/media/{id}/source.mp4`），叠一层按当前播放位置取的字幕，字号与位置按 ASS 的 54/1080、marginV 64 换算——所以看到的就是保存后的效果，不会和旧成片里的字幕叠成两层。改动立刻可见（不用先重烧）。
  - **可拖播放头**：时间轨上的亮绿竖线带握把，拖动即定位；点刻度、点空轨道也能跳。播放头上方有个绿色气泡，**实时显示当前位置的 `分:秒.百分秒`**。
  - **刻度**：每秒一根短刻度，每 5 秒一个带 `mm:ss` 的标签，整分钟用亮绿强调。
  - **拖动字幕块**：整体平移，或拖左右边缘改变起止（时长可随意拉长，只受片长限制）。
  - **选中弹出文本编辑器**：卡片里直接改译文（只影响当前语言）和原文（影响所有语言），改完回车/Focus 移开即生效。
  - 底部 `重置`（回到打开时的样子）、`取消`（不保存，成片保持原样）、`保存并应用`（重排 ASS/SRT 并重烧所有已完成语言，成功后自动关闭）。
  - 有未保存改动时，保存按钮会闪烁、状态栏会提示；点 ✕ 或背景关闭会弹确认。
- 重新渲染后的成片不会被浏览器缓存住：`/media/.../i18n/...` 走 `no-cache`，前端视频地址也带时间戳。
- **字幕样式**（面板 03）：字号、加粗、字色、描边色、描边宽度、位置（底部/居中/顶部）、**背景条**（ASS `BorderStyle 3`，可设背景色与透明度）。带四个预设（默认 / 品牌绿 / 白底黑边 / 大字冲击），左侧实时预览。**应用范围**可选「全部语言」或某一种语言——选单语种时只覆盖它，其他语言保持原样。改完点「应用字幕样式」重烧；样式随任务存在 `job.json` 的 `subtitle_style` / `subtitle_style_by_lang`，编辑器的实时预览也用同一份。
- **双语 / 单语自动判定**：生成前会检测原片**是否自带烧死的字幕**（抽 12 帧，量底部居中区域的「亮字+暗描边」特征，并排除边角水印）。检测到自带字幕 → **只烧译文**，避免两层中文叠在一起；没有字幕 → 自动烧**「原文在上（小一号）+ 译文在下」**两行。面板 03 的「字幕」一项可选 自动 / 原文+译文 / 仅译文，下面会显示检测结果（如「检测：原片自带字幕 → 自动模式只烧译文」）。
  - 实测标定（本项目自己的素材）：有硬字幕的广告均值 0.79、6–8/12 帧命中；无字幕口播 0.00、0/12；只有右下角抖音水印的片子 0.15、1/12——判断阈值取「均值 ≥ 0.45 且命中率 ≥ 35%」。
- 语言卡片悬停即播放、点击全屏，右上 `↓` 单条下载；底部按钮打包下载全部语言 ZIP。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | FFmpeg + 算力 + 模型信息 |
| POST | `/api/jobs/upload` | 上传视频（同延展项目） |
| POST | `/api/jobs/import` | `{"url": "http://…/a.mp4", "filename": "a.mp4"}` 让宿主平台把已生成的视频直接交过来，不用重新上传；只接受 http/https，上限 4 GB |
| POST | `/api/jobs/{id}/translate` | `{"languages": ["en","ja"], "script": "参考原文"}` |
| POST | `/api/jobs/{id}/timeline` | `{"cues": [{"index": 0, "start": 3.12, "end": 5.78, "src": "原文", "tgt": "译文"}], "language": "en"}` 保存时间轴与文字并重烧（`language` 指明 `tgt` 属于哪个语言） |
| POST | `/api/jobs/{id}/translate/cancel` | 取消 |
| POST | `/api/jobs/{id}/style` | `{"style": {…}, "language": "en"}` 改字幕样式；省略 `language` 即全部语种 |
| POST | `/api/jobs/{id}/align-source` | 把 cue 对齐到原片自带字幕的切换时刻（原片无硬字幕时拒绝） |
| GET | `/api/jobs/{id}` | 状态 / `translations[]` / `lines[]` |
| GET | `/api/jobs/{id}/i18n.zip` | 打包全部语言 |
| GET | `/media/{id}/i18n/{lang}/...` | 成片 / 封面 / SRT |

## 说明

- **全流程 CPU**（CTranslate2 int8）；`NEXAD_CUDA=1` 且装好 cuBLAS/cuDNN 才走 GPU。
- 字幕字体按语种自动选：中日韩微软雅黑、阿拉伯语 Segoe UI、泰语 Leelawadee UI。
- 只做**字幕**，不做配音与口型同步。
- 只支持中文源；换源语言需改 `server/translate.py` 的 `SOURCE_NLLB`。
- 若原片自带硬字幕，会自动检测并**只烧译文**（避免两层中文叠在一起）；没有硬字幕才烧「原文 + 译文」。检测按底部居中区域的「亮字 + 暗描边」特征判定，边角水印不算。

## 嵌入宿主平台

整个工具可以作为一个入口挂到别的产品里（例如侧边栏「素材库」下面）。

```html
<iframe src="http://127.0.0.1:8124/?embed=1&token=密钥"
        style="width:100%;height:100%;border:0"
        allow="fullscreen; clipboard-write"></iframe>
```

| 能力 | 开关 | 说明 |
| --- | --- | --- |
| 嵌入模式 | `?embed=1` | 隐藏自己的顶部导航与大标题，只留工具区，避免和宿主出现两套导航 |
| 跨域调用 | `--cors http://宿主来源` | 发出 CORS 头并响应 OPTIONS 预检 |
| 访问令牌 | `--token 密钥` | `/api/*` 要求 `X-NexAD-Token`；页面可用 `?token=` 或宿主注入 `window.__NEXAD_TOKEN__`，前端会自动带上 |
| 交付视频 | `POST /api/jobs/import` | 宿主生成完直接把视频地址抛过来，用户无需下载再上传 |

启动器支持透传参数：`server\_run_server.cmd --cors http://host:3000 --token 密钥`。不带这些参数时行为与独立使用完全一致。
