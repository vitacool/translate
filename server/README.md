# NexAD 本地渲染服务（画幅延展 + 多语翻译）

把原型里两件事做成真的：

1. **画幅延展**：上传一个视频 → 按勾选的画幅用 FFmpeg 真渲染 → 预览与下载换成本地产物。
2. **多语翻译**：Whisper 识别语音 → NLLB 翻译 → 生成 ASS 并烧进画面 → 每种语言一条成片 + SRT。

**纯本地、零密钥**：只需 FFmpeg 二进制 + 两个本地模型，不需要 PyTorch，也不调用任何在线 API。

## 启动

```bat
:: 项目根目录（含 index.html 的那层）下执行
server\start.cmd
```

或者手动：

```bat
server\.venv\Scripts\python.exe server\app.py --port 8123
```

然后打开 <http://127.0.0.1:8123/>（这个服务同时托管前端页面和 API，端口就是站点端口）。

> 之前用 `python -m http.server` 只能看静态页面、上传按钮是假的。换成这个服务后，上传、生成、预览、下载才真正可用。静态页面本身仍可直接双击 `index.html` 打开（此时上传功能不可用）。

## 依赖

| 依赖 | 说明 |
| --- | --- |
| Python 3.10+ | 已在 `server/.venv` 里建好虚拟环境 |
| `imageio-ffmpeg` | 提供一个自带 FFmpeg 二进制（9.0.2），无需单独装 FFmpeg |
| `opencv-python-headless` | 主体跟随裁切用（4.10 版本，自带 Haar 级联）；装不上时会自动退回中心裁切 |
| FFmpeg | 优先找 `FFMPEG_BIN` 环境变量，其次 `2/tools/**/bin/ffmpeg.exe`，再次 `imageio-ffmpeg`，最后 PATH |

重新安装依赖：

```bat
server\.venv\Scripts\python.exe -m pip install imageio-ffmpeg opencv-python-headless==4.10.0.84
```

（`playwright` 只用于端到端自测，不装也能跑。）

## 多语翻译（模型与流程）

```bat
:: 一次性下载模型（走 hf-mirror，约 3 GB）
server\.venv\Scripts\python.exe server\fetch_models.py asrbest
server\.venv\Scripts\python.exe server\fetch_models.py mtbig
```

| 环节 | 实现 | 体积 |
| --- | --- | --- |
| 语音识别 | `faster-whisper-large-v3-turbo`（CT2 int8） | 1.6 GB |
| 翻译 | NLLB-200 distilled **1.3B**（CT2 int8） | 1.4 GB |
| 字幕烧录 | FFmpeg `ass` 滤镜 | — |

**参考原文（重要）**：中文口播 + 背景音乐时，纯 ASR 会出错（例如"最抚凡人心"被听成"醉腑烦人心"）。翻译页提供「参考原文」输入框，把原片文案粘进去后，系统用**事后对齐**把识别结果校正成你的原文（时间轴仍取 ASR 的），准确率接近 100%，译文质量也随之提升。不要用 hotwords 直接偏置解码——实测会引发"岁岁岁岁"复读。

- 模型放 `server/models/`，下载缓存放 `server/.hf/`（沙箱里用户缓存目录不可写）。
- **全流程 CPU**（本项目定位）：编码用 `libx264`（`-threads 0` 自动吃满核），ASR/翻译用 CTranslate2 CPU int8。实测 8 秒素材：渲染数秒、识别约 20 秒、单语言翻译+烧字幕约 30 秒。
- 想改 GPU 需显式开关：编码 `NEXAD_NVENC=1`（且装好 NVENC）、AI `NEXAD_CUDA=1`（且装好 cuBLAS/cuDNN）。默认一律 CPU，不会尝试使用显卡。
- `GET /api/health` 会回报实际用的算力：`{ffmpeg:{encoder:libx264,compute:cpu},ai:{device:cpu,threads:16}}`。
- 字幕字体按语种自动选：中日韩用微软雅黑、阿拉伯语 Segoe UI、泰语 Leelawadee UI。
- 基于已完成的 16:9 成片（没有则用源素材）烧字幕，音频不动；同时产出可单独下载的 `sub.srt`。
- 反例参考：8 秒素材、4 种语言，CPU 上约 1 分钟（识别一次，逐语言翻译并各烧一遍）。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 返回 FFmpeg 路径、版本、是否可用 NVENC |
| POST | `/api/jobs/upload` | body = 视频原始字节，文件名放 `X-Filename`（URI 编码）头；返回 job 与探测信息 |
| POST | `/api/jobs/{id}/render` | `{"ratios": ["16:9","9:16"], "quality": "preview"\|"master", "track": true}` |
| GET | `/api/jobs/{id}` | `status` / `stage` / `progress` / `outputs` / `track_coverage` |
| POST | `/api/jobs/{id}/cancel` | 请求取消（当前画幅编完后停止） |
| POST | `/api/jobs/{id}/translate` | `{"languages": ["en","ja"]}`；每种语言出一条带字幕成片 + SRT |
| POST | `/api/jobs/{id}/translate/cancel` | 请求取消多语生成 |
| GET | `/api/jobs/{id}/i18n.zip` | 打包下载：每个语言的成片 + SRT + 封面 |
| GET | `/api/jobs/{id}/zip` | 打包下载：封面 + 源素材 + 各画幅成片与首帧（首次请求时生成并缓存） |
| DELETE | `/api/jobs/{id}` | 删除任务及产物 |
| GET | `/media/{id}/{ratio}/out.mp4` | 成片（支持 Range，可在浏览器里直接播放） |
| GET | `/media/{id}/{ratio}/poster.jpg` | 封面帧 |
| GET | `/media/...?download=1` | 同一文件改为附件下载（`Content-Disposition`） |

## 渲染规则

- 画幅：`16:9` `9:16` `4:3` `3:4` `1:1`。
- **封面即时预览**：上传完成的瞬间，服务端把**素材封面帧**（约 25% 处，与源素材缩略图同一帧）按 5 个画幅各裁一张图（`/media/{id}/preview/*.jpg`），前端直接铺到右侧预览墙与左侧画幅缩略图上，不用等渲染。点「生成」后逐个被真实成片封面替换。
- **主体跟随裁切（默认开启）**：先用 OpenCV 逐帧找人脸（YuNet 模型存在时优先用 YuNet，否则用 OpenCV 自带的 Haar 级联），把路径平滑成 10–24 个关键帧，再编译成 ffmpeg `crop` 的 `x/y` 时间表达式，**一次编码内完成运镜**，不做多次转码。没有检测到主体时自动退回中心裁切。前端「输出画幅」下方的开关就是它的总开关，渲染完成后会提示覆盖率（例如"主体跟随已生效（覆盖率 83%）"）。
- 质量档：`preview` 长边 1920，`master` 长边 3840；源视频比目标小时不放大。
- 编码：启动时自检 NVENC，可用则 `h264_nvenc`，否则回退 `libx264`（软件）。
- 音频：统一转 AAC 192k。
- 产物目录：`server/data/{job_id}/{16x9,9x16,4x3,3x4,1x1}/{out.mp4,poster.jpg}`。

## 任务与文件

- **持久化**：每个任务目录里写一份 `job.json`（状态、进度、画幅、预览、追踪覆盖率）。服务启动时扫描 `server/data/*/job.json` 恢复任务列表，**刷新页面也能拿回上一次的任务**（前端记在 `localStorage`）。
- **中断处理**：重启时仍处于 `rendering` / `queued` 的任务会被标记为失败（"服务重启，渲染已中断"），不会卡在假进度。
- **自动清理**：启动时与每次渲染成功后按最近修改时间保留最新 12 个任务，其余目录删除；正在渲染的任务不会被清理。
- **下载**：底部"下载全部"走 `/zip`（打包封面、源素材、成片、首帧）；每张成片卡右上角有单独的下载按钮，单文件走 `?download=1`。

## 已知限制 / 下一步

1. **只跟踪人脸**：人脸检测不到的镜头（背影、产品特写、远景）会退回中心裁切。下一步可加显著图/人形检测作为补充信号。
2. **窗口高度方向通常没有余量**：横屏转 9:16 时裁切窗口已经是满高，垂直方向无法再调整，只能保证人脸不被切在左右。
3. **没有"智能补全"**（生成式外扩）：9:16 只是裁切，不会补出画面内容。
4. 只做 `preview` 1080p 默认；4K 档（`quality: "master"`）接口已通，但耗时明显更长。
5. 多任务并发上限 2（`SEMAPHORE`），没有队列持久化。
6. **字幕是硬烧**，不做配音与口型同步（界面上"配音 / 口型"仍是演示）。
7. 只翻译中文源；换源语言需改 `translate.py` 里的 `SOURCE_NLLB`。


## 自测

```bat
:: 端到端：真实上传 sample → 点生成 → 校验 5 个画幅产物（需要 playwright）
server\.venv\Scripts\python.exe server\_test\e2e.py
```

生成测试素材：

```bat
server\.venv\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe ^
  -f lavfi -i "testsrc2=size=1920x1080:rate=30:duration=6" ^
  -f lavfi -i "sine=frequency=440:duration=6" ^
  -c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac -shortest server\_test\sample.mp4
```