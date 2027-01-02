# 挖藕 本地工具站

一组**完全在浏览器本地运行**的实用工具：文件不上传、不等待、无水印、免注册。纯静态、零构建，可直接部署到 Cloudflare Pages 或任意静态服务器。断网也能用（首次加载后）。

官网入口：**[https://waoutools.com/](https://waoutools.com/)**，顶栏常驻「官网」按钮与首页主视觉主 CTA 均可直达（新标签页打开）。

## 工具清单

| 分类 | 工具 |
|---|---|
| 图片 | 图片压缩、格式转换、图片缩放、证件照处理器、图片裁剪、旋转与翻转、图片加水印、图片去水印、照片去手写、PNG / JPG 转 SVG（批量）、九宫格切图、图片拼接、图片打码、图片 Base64、HEIC 转换、SVG 转 PNG/ICO、图片取色调色板 |
| PDF 与 Office | PDF 合并、图片转 PDF、PDF 转图片、PDF 压缩、PDF 添加水印（文字 / 图片印章）、PDF 提取文字、PDF 与 Office 互转（PDF ↔ Word / Excel / PPT）、PDF 电子签名、PDF 添加页码、CSV ↔ Excel 互转、PDF 页面整理（含拆分 / 删除 / 旋转）、Excel 合并 / 拆分、Word 转 Markdown、HTML / Markdown 转 PDF 与长图 |
| 音频与视频 | AI 内容识别（图片 / 音频 / 视频）、视频取帧（九宫格拼图）、视频转 GIF、音频格式转换（含压缩到目标大小）、音频裁剪拼接、音量调整、音频降噪、音频元数据清除、视频提取音频、视频裁剪、视频压缩与转码、视频静音与替换音轨、图片合成视频、录音与录屏、字幕转换 |
| 文本 | 字数统计、文本加密（AES-256-GCM）、文本编码转换、Markdown 转 HTML、文本批量替换与行处理（含中文简繁 / 全半角规范化、去重排序） |
| 程序员 | JSON 格式化、Base64 编解码、哈希计算（SHA-1/256/384/512）、二维码生成、UUID 生成、时间戳转换、URL 编解码、正则测试器、文本 Diff、JWT 解码、颜色转换、安全随机生成、JSON 转 TS、HTML 转义、进制转换、JSON·CSV·YAML 转换、二维码识别、命名风格转换、SQL 格式化、Cron 表达式解析 |
| 文件打包 | ZIP 打包（多文件 / 文件夹批量打包，保留目录结构，可调压缩级别与 AES-256 加密）、ZIP 解包（批量导入多个压缩包，勾选提取，支持 ZipCrypto / AES 密码）、文件哈希校验（MD5 / SHA-1 / SHA-256 / SHA-384 / SHA-512 批量）、文件批量重命名、文件分割与合并、文件元数据清理（图片 / PDF / Office） |

## 多语言

默认语言为**英语**，顶栏可切换 **English / 中文 / Русский / 日本語 / 한국어 / Español / Français / Deutsch / Português**（共 9 种语言）；语言偏好保存在本地 `localStorage`（`lt-lang`）。首页、77 个工具界面、提示与错误信息均已本地化，源文案仍为中文，通过 `assets/i18n-dict.js` 词典与 `assets/i18n.js` 运行时切换，无需联网。

跨站跳转：与门户站 waoutools.com 互跳时，非默认语言会自动附带 `?lang=<id>`（默认英语保持干净链接）；到达后优先读取该参数并写入本域 `localStorage`（`lt-lang`），随后从地址栏移除参数，保证跳转前后语言一致、之后刷新仍保持。

## 本地运行

```bash
python -m http.server 8899
# 浏览器打开 http://127.0.0.1:8899
```

> 直接双击 `index.html` 也可打开；但部分浏览器对 `file://` 下的 Worker/Canvas 有限制，建议用本地服务器。

## 部署到 Cloudflare Pages

- **Build command**：留空
- **Build output directory**：`.`（站点文件在根目录）
- 连接 Git 仓库或把整个目录拖上去均可
- `_headers` 会被 Cloudflare 自动识别（安全响应头 + CSP）

## 目录结构

```
LocalTools/
├── index.html              # 单页入口（SPA，hash 路由）
├── _headers                # Cloudflare 安全响应头
├── assets/
│   ├── style.css           # 设计系统
│   ├── i18n-dict.js        # 9 语词典（源文案中文，8 个目标语）
│   ├── i18n.js             # 多语言运行时（默认英语）
│   ├── app.js              # 框架：路由、主题、通用能力
│   ├── tools.js            # 图片工具实现
│   ├── tools2.js           # PDF 基础 + 程序员工具实现
│   ├── tools3.js           # 常用 PDF 扩展工具实现
│   ├── tools4.js           # 扩展图片工具实现
│   ├── tools5.js           # PDF 与 Office 互转实现
│   ├── tools6.js           # 扩展程序员工具实现
│   ├── tools7.js           # 元数据无损检测与清除（图片容器 + PDF）
│   ├── tools8.js           # AI 图片识别（取证规则、生成参数解析与报告导出）
│   ├── tools9.js           # AI 音频/视频识别（ID3/Vorbis/MP4/WebM 元数据取证）
│   ├── tools10.js          # 视频取帧 / 九宫格拼图 与 视频转 GIF
│   ├── tools11.js          # 音频引擎（解码/重采样/WAV·MP3 编码/标签无损清除）+ 格式转换、裁剪拼接、压缩、音量调整、元数据清除
│   ├── tools12.js          # 字幕转换、录音与录屏、音频降噪（STFT 频谱门限）
│   ├── tools13.js          # 视频提取音频、视频裁剪、视频压缩、静音与替换音轨、图片合成视频
│   ├── tools14.js          # ZIP 打包（纯 JS，多文件 / 文件夹批量打包，支持 AES-256 加密）
│   ├── tools15.js          # ZIP 解包（批量压缩包、密码、勾选提取）
│   ├── tools16.js          # 文件哈希校验、字数统计、文本去重排序、文本 AES 加密
│   ├── tools17.js          # 图片拼接、图片打码（马赛克/模糊）、图片 Base64
│   ├── tools18.js          # JSON·CSV·YAML 转换、二维码识别
│   ├── tools19.js          # HEIC 转换（按需加载纯 JS 版 libheif）
│   ├── tools20.js          # 文件批量重命名、文件分割与合并、文本编码转换、Markdown 转 HTML
│   ├── tools21.js          # Office 元数据清除、CSV↔Excel 互转、PDF 添加页码
│   ├── tools22.js          # SVG 转 PNG/ICO、命名风格转换、SQL 格式化、Cron 解析
│   ├── tools23.js          # PDF 页面整理、Excel 合并/拆分、Word 转 Markdown、图片取色、文本批量替换与中文规范化
│   ├── tools24.js          # 5 组合并工作台、PDF 电子签名、证件照处理器
│   ├── tools25.js          # HTML / Markdown 转 PDF 与长图
│   ├── tools26.js          # 图片去水印（选区修复 + 自动手写笔迹检测，并暴露纯 JS 核心）
│   ├── tools27.js          # PNG / JPG 一键批量转 SVG（矢量追踪）
│   ├── tools28.js          # 照片去手写（一键自动检测与修复，最后加载并启动应用）
│   └── zhnorm.js           # 常用简繁词典（词组优先）、全半角、标点与零宽字符规范化
└── vendor/                 # 本地依赖（离线可用）
    ├── pdf-lib.min.js      # PDF 生成/合并/拆分
    ├── pdf.min.js          # pdf.js 渲染引擎（转图片/压缩/提字）
    ├── pdf.worker.min.js   # pdf.js Worker
    ├── jszip.min.js        # 批量打包下载（MIT）
    ├── zip-core.min.js      # zip.js：加密 ZIP 读写 / 解包（纯 JS，无 WASM）
    ├── zip.js-LICENSE.txt   # zip.js 许可证（BSD-3-Clause）
    ├── qrcode.js           # 二维码生成
    ├── qrcode_utf8.js      # 二维码 UTF-8（中文）支持
    ├── docx.iife.js        # DOCX 生成（按需加载）
    ├── xlsx.full.min.js    # XLSX 读写（按需加载）
    ├── mammoth.browser.min.js # DOCX 解析（按需加载）
    ├── html2canvas.min.js  # HTML 渲染成画布（按需加载）
    ├── pptxgen.min.js      # PPTX 生成（按需加载）
    ├── lame.min.js         # MP3 编码（按需加载，音频工具使用）
    ├── gif.js              # GIF 编码（视频转 GIF 按需加载）
    ├── gif.worker.js       # gif.js 编码 Worker
    ├── mp4-muxer.js        # MP4 封装（图片合成视频按需加载，配合 WebCodecs）
    ├── js-yaml.min.js      # YAML 解析 / 生成（按需加载，MIT）
    ├── js-yaml-LICENSE.txt # js-yaml 许可证（MIT）
    ├── jsQR.min.js         # 二维码识别（按需加载，Apache-2.0）
    ├── jsQR-LICENSE.txt    # jsQR 许可证（Apache-2.0）
    ├── libheif-asm.js      # HEIC/HEIF 解码（纯 JS asm.js 构建，按需加载，无 WASM）
    ├── libheif-LICENSE.txt # libheif-js 许可证（LGPL-3.0）
    ├── marked.min.js       # Markdown 解析（按需加载，MIT）
    ├── marked-LICENSE.txt  # marked 许可证（MIT）
    ├── purify.min.js       # HTML 安全净化（按需加载，Apache-2.0 / MPL-2.0）
    └── dompurify-LICENSE.txt # DOMPurify 许可证（Apache-2.0 / MPL-2.0）
```

## Office 互转说明

- 原先分散的「PDF 转 Word / Excel / PPT、Word 转 PDF、Excel 转 PDF」5 个工具已合并为单个 **PDF 与 Office 互转**（`pdf-office`）：拖入一个文件后自动识别源格式（PDF / DOCX / XLSX / XLS / CSV），只列出可用目标——PDF 可转 Word / Excel / PPT，DOCX 与 Excel / CSV 转 PDF；同一文件可在多个目标间切换，无需重新选择。
- 旧入口 `#/tool/pdf-to-word`、`pdf-to-excel`、`pdf-to-ppt`、`word-to-pdf`、`excel-to-pdf` 保留兼容，会自动重定向到 `#/tool/pdf-office?to=<目标>` 并预选对应方向。
- 大依赖在打开工具后按需加载，不影响首屏速度；全程主线程，不引入 WASM / Worker。
- PDF → Word / Excel 基于文本坐标重建，文本型 PDF 可编辑；扫描件（图片型 PDF）无文本层，需 OCR，暂不支持。
- PDF → PPT 为每页高清图片嵌入（视觉保真、文字不可编辑）；暂不支持 PPT → PDF。
- Word → PDF 仅支持 `.docx`，按内容重建排版，与 Word 原貌可能存在差异；Excel → PDF 支持 `.xlsx / .xls / .csv`，自动适配页宽与分页，不保留复杂样式与公式重算。

## 元数据检测与清除说明

- **AI 元数据清除**支持 JPG / PNG / WebP / GIF：直接解析容器字节并剥离 C2PA / JUMBF、XMP / IPTC 中的 AI 标签与生成参数（提示词、种子、工作流）、EXIF / GPS、注释；图片像素数据原样拷贝，**不重新编码、画质零损失**，并保留 JFIF、ICC 色彩配置与 Adobe APP14。
- 选择文件后先展示「检测清单」，清除后展示「已移除的内容」逐条明细、复检残留数与前后 SHA-256，支持批量 ZIP。
- **PDF 元数据清理**清除 Info 字典（标题、作者、主题、关键词、创建/修改时间等）与目录/页面级 XMP（含 C2PA 凭证），页面内容保持不变。
- 边界：SynthID 等嵌入在像素中的隐形水印不属于元数据，无法移除；移除元数据不保证社交平台一定不显示 AI 标签。HEIC / AVIF 暂不支持无损剥离。

## AI 图片识别说明

- 支持 JPG / PNG / WebP / GIF：只读分析容器与元数据，不修改原图；支持批量与导出 JSON 取证报告。
- 结论分为三级：**确认含 AI 生成/编辑信息**（硬证据）、**高度疑似**（强线索）、**无法判定**（无 AI 线索）。每条依据标注判定权重、命中的具体参数名、参数值、所在容器块与判定说明。
- 规则覆盖：IPTC `digitalSourceType`（`trainedAlgorithmicMedia` / `compositeWithTrainedAlgorithmicMedia`）、C2PA / JUMBF 清单（读取清单内 AI 标记与工具名）、PNG `parameters`（Automatic1111 / Forge）、ComfyUI `workflow` / `prompt` 节点图、NovelAI JSON 参数、AI 软件签名（Software / CreatorTool / Generator / EXIF）、Photoshop 生成式编辑历史、生成参数字段名等；典型生成尺寸仅列为参考特征，不参与定级。
- 解析生成参数：提示词、负面提示词、采样器、步数、种子、CFG Scale、模型 / 模型哈希、尺寸、版本与工作流节点数。
- 边界：仅基于元数据与容器结构取证，不做像素内容检测；截图、社交平台转存或二次导出会清除元数据，此时只能得出「无法判定」；无元数据不代表图片一定不是 AI 生成。

## AI 音频 / 视频识别说明

- 支持音频 MP3 / WAV / FLAC / M4A / OGG 与视频 MP4 / MOV / M4V / WebM / MKV：只读分析元数据与容器结构，支持批量与导出 JSON 报告。
- 解析范围：MP3 ID3v2/ID3v1、WAV RIFF INFO / bext、FLAC 与 OGG 的 Vorbis Comment / OpusTags、M4A ilst、MP4/MOV 的 ilst 与 `uuid` 盒（XMP、C2PA 清单）、WebM EBML（WritingApp、Tags）。
- 复用图片识别同一套取证判定规则，额外覆盖 Suno、Udio、ElevenLabs、RVC、Stable Audio、Runway、Sora、Veo、Kling / 可灵、Pika、Hailuo / 海螺、Vidu、Seedance、PixVerse 等生成或编辑工具签名；结论同样分为确认 / 高度疑似 / 无法判定。
- 边界：只做元数据层取证，不做声学频谱或视频画面内容检测；平台转码、上传转存、二次剪辑会清除元数据。

## 音频工具说明

- **音频格式转换**：MP3 / WAV / FLAC / OGG / M4A / AAC 等可被浏览器解码的音频互转，输出 MP3（可选码率 32–320 kbps）或 WAV（16-bit PCM 无损），支持采样率与单声道调整。解码时尽量按文件原始采样率保留（44.1 kHz 素材不会被改写成 48 kHz）。
- **音频裁剪拼接**：可一次添加多个文件，波形图上拖动选区或用秒数输入起止时间，支持试听选区、按队列顺序拼接、可选 20 ms 淡入淡出，输出单个剪辑或合并文件。
- **音频压缩**：直接按 MP3 码率或「目标大小 + 单位（KB/MB）」换算码率，可同时降采样与转单声道；目标过小时会夹到最低可用码率 24 kbps 并给出提示。
- **音量调整**：手动增益（−12 ~ +12 dB）或峰值标准化（−1 / −3 / −6 dBFS）、淡入淡出、倒放与 0.5×–2× 变速（变速会改变音调）。
- **音频降噪**：自写 STFT 频谱门限（噪声谱由能量最低的 20% 帧估计，可调强度 0–100），只保留原声与降噪后双轨对比试听，适合语音与环境录音；非 AI 分离，强噪声下可能有音乐噪声残留。
- **音频元数据清除**：查看并无损剥离 MP3（ID3v2 / ID3v1 / APE / Lyrics3）、WAV（RIFF INFO / bext / 其他非音频块）与 FLAC（VORBIS_COMMENT / PADDING / PICTURE）标签，不重新编码音频；清除后复检残留并展示前后 SHA-256 与已移除明细。OGG / M4A 暂不支持无损清除。
- **字幕转换**：SRT 与 WebVTT 互转，兼容 NOTE / STYLE / REGION 块、时间行附加参数（如 `line:80%`），支持时间轴整体偏移（秒）与倍率缩放，可下载或复制结果。
- **录音与录屏**：浏览器本地录制麦克风、摄像头（含麦克风）或屏幕（可带系统声音，取决于浏览器共享选项），支持暂停 / 继续与计时，导出 WebM（Opus / VP8·VP9）。需要授予浏览器权限；录屏需在弹窗中选择共享内容。`_headers` 的 Permissions-Policy 已允许同源页面使用摄像头与麦克风（`camera=(self), microphone=(self)`）。
- 所有音频处理使用 Web Audio 解码、自写 WAV 编码与 `lame.min.js`（按需加载）MP3 编码。

## 视频工具说明（tools13）

- **视频提取音频**：从 MP4 / MOV / M4V / WebM / MKV 中解码音轨，可按起止时间截取，导出 MP3 或 WAV（可选码率、采样率、单声道）。
- **视频裁剪**：滑块定位预览并设为起点 / 终点，或直接输入起止秒数；可选输出分辨率（原尺寸 / 1080p / 720p / 480p）、帧率与画质，保留或移除音频，支持进度显示与中途取消。
- **视频压缩与转码**：按「目标大小（KB/MB）」或「指定码率（0.5–8 Mbps）」换算并实时重编码为 WebM（VP9/VP8 + Opus），可降分辨率、降帧率、去音频；目标过小或超过上限时给出提示。
- **视频静音与替换音轨**：静音模式移除全部音轨；替换模式选择新的音频（可循环播放以覆盖更长视频）替换原音轨，导出 WebM。
- **图片合成视频**：多张图片按列表顺序合成视频（支持上移 / 下移 / 移除、每张时长 0.5–10 秒、直接切换或淡入淡出转场、多种输出尺寸、背景色与帧率）。优先用浏览器 WebCodecs（H.264）+ 本地 `mp4-muxer.js` 导出 **MP4**；浏览器不支持时自动回退为 MediaRecorder 实时录制 WebM 并给出提示。不添加音轨，可导出后再用「视频静音与替换音轨」加背景音乐。
- 视频裁剪 / 压缩 / 音轨替换均通过 Canvas 取帧 + MediaRecorder 实时重编码完成，处理耗时约等于所选片段时长（期间请保持页面在前台），输出为 WebM；这是因为浏览器端暂无免费、快速、合法的通用 MP4 重编码方案。
- 视频通过 `blob:` URL 在本地加载与播放，`_headers` 的 CSP 已包含 `media-src 'self' blob:` 与 `worker-src 'self'`。

## 视频取帧与 GIF 说明

- **视频取帧**：支持 MP4 / MOV / M4V / WebM / MKV，可按时间点抽取单帧，或按数量均匀抽帧（1–16 帧）；支持输出 PNG / JPG、选择输出宽度，多个帧可拼成 2–4 列网格图并标注时间戳，支持单帧下载与 ZIP 打包。拼图总宽 / 总高超过 4096px 或像素总量过大时会自动等比缩小。
- **视频转 GIF**：选择起止时间（可先用预览定位）、帧率（5–24 fps）、宽度、画质与循环方式，使用本地 `gif.js` 的 Web Worker 编码；支持进度显示与取消。为控制内存，单次最多 150 帧，且限制「帧数 × 宽 × 高」总量；GIF 最多 256 色，帧率 / 宽度越高文件越大。
- 视频通过 `blob:` URL 在本地加载；`_headers` 的 CSP 已补充 `media-src blob:` 与 `worker-src 'self'`。

## 文本与哈希工具说明（tools16）

- **文件哈希校验**：一次拖入多个文件（或选择文件），可选 MD5 / SHA-1 / SHA-256 / SHA-384 / SHA-512（默认 MD5 + SHA-256），逐文件展示体积与各算法十六进制摘要，可单项复制。填写「期望值」后自动比对（忽略大小写、空白与 `sha256:` 前缀），命中显示校验通过并标注命中的算法。SHA 系列用浏览器 Web Crypto，MD5 为内置纯 JS 实现，结果与 Node `crypto` 一致。
- **字数统计**：实时统计字符数（含 / 不含空白）、中文字符数、英文单词数、总行数、非空行、段落数、句子数、去重词数、UTF-8 字节数与预计阅读时长，支持复制结果。中文按汉字逐字计数，英文按 `[A-Za-z0-9]` 词块计数。
- **文本去重排序**：按行去重，可选忽略空行、忽略首尾空白、忽略大小写；排序支持保持原顺序 / 升序 / 降序 / 按长度升序 / 降序；展示「原始 → 输出」行数与移除统计，可复制或下载 TXT。
- **文本加密**：AES-256-GCM + PBKDF2-SHA256（25 万次迭代，16 字节随机盐 + 12 字节随机 IV），纯文本输出带 `LTENC1.` 前缀，可复制或下载；解密时密码错误或密文被改动会提示「密码错误或密文已损坏」。密钥只在本地内存派生，不保存；该格式为本站自定义，其他工具无法直接解密。

## 图片扩展与转换工具说明（tools17 / tools18 / tools19）

- **图片拼接**：批量添加多张图片，可调整顺序或移除；支持纵向 / 横向 / 网格（自定义列数）三种排布，可设间距、背景色、统一宽度（等比缩放）与输出 PNG / JPG（`stitch-<时间戳>.png|jpg`）。纵向按最大宽度居中、横向按最大高度居中；总尺寸超过 12000px 或 4000 万像素时提示缩小。仅一张图片时拒绝拼接。
- **图片打码**：在预览图上按住鼠标或手指拖动框选区域，松开即生效；支持「马赛克（像素化）」与「模糊」两种方式，强度 4–120 像素可调，可连续多次框选、整图打码、逐步撤销（最多 8 步）与重置；导出 PNG / JPG（`<原名>-mosaic.png|jpg`）。只修改内存中的副本，原文件不动；超过 4096 像素的图片会等比缩小后编辑。浏览器不支持 Canvas 滤镜时，模糊自动回退为马赛克。
- **图片 Base64**：选择图片即生成 Data URL 与纯 Base64，可选是否带 `data:image/...;base64,` 前缀，展示体积与字符数，支持复制与下载；反向可粘贴 Data URL 或 Base64 解析回图片预览并下载（自动识别 PNG / JPEG / WebP / GIF / BMP 等格式）。Base64 内容标为不翻译，切换语言不会改动数据。
- **JSON·CSV·YAML 转换**：输入 JSON / CSV / YAML，自动识别格式（仅看首个非空行判断是否为 CSV，支持逗号、分号、制表符分隔），输出支持 JSON（美化）、JSON（压缩）、CSV、YAML；可一键把结果放回输入区继续转换。CSV 按 RFC 4180 解析（引号、逗号、单元格内换行），首行为表头，空表头补 `columnN`、重名表头加 `_2`；对象数组转 CSV 时合并全部键，单元格按需加引号转义，行尾 CRLF，下载文件带 UTF-8 BOM（`data.csv`）。YAML 支持多文档（输出为数组）；非法 JSON / YAML 给出明确报错且不破坏页面。`js-yaml` 仅在首次执行转换时按需加载。
- **二维码识别**：批量拖入或选择含二维码的图片（PNG / JPG / WebP 等），逐张识别并展示内容，可单项复制；内容为 `http(s)://` 链接时提供「打开链接」。同时显示总数与识别成功数，未识别到二维码、读取失败分别标注。解码由 `jsQR`（纯 JS，按需加载）完成，识别前会把过大图片等比缩至最长边 ≤ 1600（必要时再以 ≤ 2600 重试）；暂不支持摄像头实时扫描，也不支持条形码。
- **HEIC 转换**：批量加入 `.heic` / `.heif` / `.heix` / `.hevc` / `.hif` 文件（按扩展名与 MIME 识别，兼容 `File.type` 为空的情况），可选输出 JPG / PNG / WebP 与质量（10–100%，PNG 忽略），逐项预览、单项下载或打包 ZIP。HEIC 常附带缩略图，自动选尺寸最大的一张；单边超过 8000px 或超过 2500 万像素拒绝解码，单文件上限 100 MB。首次转换时按需加载 `vendor/libheif-asm.js`（`libheif-js` 1.23.7 的纯 JS asm.js 构建，3.07 MB / gzip 约 772 KB），**不引入 WASM、不改 CSP**；仅支持 HEIC/HEIF 输入，不支持输出 HEIC（需 HEVC 编码器）。

## 文件打包说明（tools14 / tools15）

### ZIP 打包（tools14）

- **批量选择**：可一次多选文件、通过「选择文件夹」添加整个文件夹（含子文件夹），也可以把多个文件 / 文件夹直接拖入；多次添加会在列表里累加，逐项可移除或一键清空。另提供「选择文件」快捷入口（`accept="image/*,video/*,audio/*"`），一次可多选图片、视频、音频并累加；主拖放区不带 `accept`，可选任意类型。
- **iOS / iPadOS 适配**：WebKit 由 `accept` 决定系统选择器——不带 `accept` 时只提供「浏览」（文件 App），含图片 / 视频类型才会额外提供「照片图库」；iOS 不支持 `webkitdirectory`，会自动隐藏「选择文件夹」。
- **目录结构**：选择或拖入文件夹时按相对路径写入压缩包；重名文件自动追加 ` (1)`、` (2)` 后缀，解压不覆盖。
- **设置与结果**：压缩级别 0（仅打包 / STORE）到 9（极限），默认 5；压缩包名称可自定义，后缀固定 `.zip`；处理时显示进度百分比，完成后展示文件数、前后体积、体积变化与用时，并可直接下载。
- **密码加密**：填写密码后使用 `zip.js` 写 AES-256（AE-2）加密包，文件内容加密、文件名仍可见；密码只在本机内存使用，不保存，丢失无法找回。加密打包时压缩级别固定为标准。
- **实现**：双引擎——无密码复用 `vendor/jszip.min.js`（MIT，保留 0–9 压缩级别），有密码用 `vendor/zip-core.min.js`（BSD-3-Clause）。均为纯 JS，**不引入 WASM、不改 CSP、不启用 Worker**。

### ZIP 解包（tools15）

- **批量压缩包**：一次加入多个 ZIP、拖放或多次累加；逐包显示读取状态，可移除或清空。密码框对所有包生效。
- **清单与提取**：读取中央目录后列出文件名、体积与目录结构；支持全选、按文件名筛选、单项下载、把勾选项打包下载、以及全部提取；进度可中途取消。
- **加密格式**：支持标准 ZIP、ZipCrypto 与 WinZIP AES 加密包（由 `zip.js` 解密）；错误密码、损坏文件、非 ZIP 输入分别给出明确提示。
- **安全**：路径规范化防目录穿越（Zip Slip），声明体积上限防解压炸弹；单条目 > 512 MB 跳过，声明总量 > 512 MB 提示、> 2 GB 拒绝；密码不写入任何存储。

### 边界

- 受浏览器内存与 JSZip（无 ZIP64）限制，无密码打包单次总量超过 512 MB 会提示内存与耗时风险，超过 3.5 GB 直接拒绝并建议分批打包。
- zip.js 使用 `core` 纯 JS 构建（约 106 KB），依赖浏览器原生 `CompressionStream('deflate-raw')`（Chrome 80+ / Firefox 113+ / Safari 16.4+）；该构建不支持 Deflate64 解压与自定义压缩级别，因此无密码的级别选择仍由 JSZip 承担。
- **7z / RAR 生成**：不提供。7z 需引入 WASM 引擎（如 7z-wasm，约 1.7 MB），RAR 为专有格式，浏览器内只能解压、无法生成。
- 浏览器无法直接「解压到指定文件夹」，提取结果通过逐个下载或打包成 ZIP 下载。

## 文件、编码、Office 与开发扩展工具说明（tools20 / tools21 / tools22）

- **文件批量重命名**：按前缀、后缀、查找替换（支持正则 / 忽略大小写）、大小写转换、修改日期前缀与起始序号（可设位数与位置）批量生成新名称，实时预览「原名 → 新名」并标记重名；浏览器不能原地改写磁盘文件名，结果以改名副本下载（单文件直接下载，多文件 ZIP 打包）。
- **文件分割与合并**：按指定大小（KB / MB）用 `Blob.slice` 切片并打包下载；合并区按文件名自然顺序（`numeric` 排序）拼接还原，单文件与合并总量上限均为 500 MB。分片结果受统一命名规则约束，ZIP 内条目名带工具前缀与时间戳。
- **文本编码转换**：把 GBK / GB18030 / Big5 / Shift_JIS / EUC-KR / Windows-1252 等旧编码的文本文件解码为 UTF-8，支持一键自动检测编码（先 UTF-8 严格解码，再按候选编码逐一尝试），可输出无 BOM 或带 BOM 的 UTF-8（便于 Excel 识别中文）；也可粘贴文本直接转换。受浏览器原生 API 限制，**不支持反向编码为 GBK**。
- **Markdown 转 HTML**：按需加载 `marked.min.js` 与 `purify.min.js`，经 DOMPurify 净化后安全预览，可为所有链接补 `target="_blank" rel="noopener noreferrer"`；支持单换行转 `<br>`、导出片段或带内联样式的完整 HTML 文档。
- **Office 元数据清除**：直接解析 DOCX / XLSX / PPTX 的 OOXML ZIP 结构，列出并移除 `docProps/core.xml`、`app.xml`、`custom.xml`、缩略图与 `customXml/` 部件，同步清理 `_rels/.rels` 中的对应引用；其余条目字节原样保留，正文零改动，展示移除明细与前后 SHA-256。
- **CSV ↔ Excel 互转**：按需加载本地 SheetJS，CSV 按 RFC 4180 解析（可选逗号 / 分号 / 制表符），转 XLSX 时可指定工作表名；XLSX / XLS 转 CSV 时按工作表逐个导出（多表打包 ZIP），可选 UTF-8 BOM。
- **PDF 添加页码**：基于 `pdf-lib` 批量添加纯数字页码（支持 `1`、`1 / N`、`- 1 -` 与起始页码、6 种位置、奇偶页范围）及可选页眉页脚；内置标准字体不含中文字形，页眉页脚仅支持 ASCII 字符，页码不受影响。
- **SVG 转 PNG / ICO**：浏览器原生 SVG 解码后绘制到 Canvas，导出指定尺寸 PNG，或封装 16/32/48/64/128/256 六尺寸 PNG 图标为 Windows ICO；SVG 中引用的外部图片与字体受页面 CSP 限制不会加载。
- **命名风格转换**：自动拆分 camelCase / PascalCase / snake_case / kebab-case / 空格等标识符，互转为 camelCase、PascalCase、snake_case、SCREAMING_SNAKE_CASE、kebab-case、Title Case、dot.case。
- **SQL 格式化**：自写词法分析器保护字符串字面量与注释，统一关键字大小写、按主子句换行并依括号层级缩进，支持 2 / 4 空格缩进。
- **Cron 表达式解析**：支持 5 字段（分 时 日 月 周）与 6 字段（含秒）、`* , - / ?`、月份 / 星期英文缩写及 `@daily` 等别名；逐字段列出匹配值、给出中文含义并预测未来多次执行时间（本地时区）。日与周同时指定时按 OR 匹配（满足其一即执行）。

## 高频办公与取色工具说明（tools23）

- **PDF 页面整理**：读取 PDF 页数、尺寸与旋转角度，卡片展示页面尺寸与方向（不渲染正文，全程主线程，不加载 pdf.js Worker）；支持拖拽或箭头重排、勾选提取、删除、逐页旋转 90°、在选中页后插入空白页、多步撤销与恢复原始，导出整理后的 PDF 或把选中页分别导出为单页 PDF 并打包 ZIP。
- **Excel 合并 / 拆分**：复用本地 SheetJS，合并模式支持多文件按「每个文件一个工作表」或「汇总全部工作表」合并为单个 XLSX；拆分模式支持单个 XLSX 按工作表拆为多个文件，或按指定行数拆分每个工作表并打包 ZIP。
- **Word 转 Markdown**：按需加载本地 mammoth 解析 DOCX，批量转换为 Markdown 与 HTML 两种结果；保留标题、粗体、斜体、列表、引用、表格与图片（以 Data URL 内嵌），不依赖服务端。
- **图片取色调色板**：Canvas 悬停预览颜色、点击锁定 HEX / RGB / HSL 并一键复制；按颜色分桶统计提取主色（可忽略纯黑纯白、可调主色数量），支持点击色块复制，导出 CSS 变量、JSON 或 PNG 色卡。
- **文本批量替换与行处理**：普通或正则替换（忽略大小写）、去首尾空白、删空行、行去重、6 种排序（含自然排序、按长度与随机打乱）、反转行序、行首前缀 / 行尾后缀、添加行号与数字转人民币大写（先转换正文金额再加行号，避免影响行号）。

## 合并工作台与新增工具说明（tools24）

- 上一轮已把「PDF 与 Office 互转」5 个工具合并为 `pdf-office`；本轮继续把 5 组高重叠工具收拢，全站由 81 个精简为 **73 个**，旧内核以 `LT.registerPart` 挂载、逻辑不变：
  - `pdf-pages`（页面整理）← PDF 拆分 / 删除 PDF 页面 / PDF 旋转，提供 4 个模式标签；
  - `text-batch-replace` ← 文本去重排序；
  - `audio-convert` ← 音频压缩（按目标大小自动换算码率）；
  - `meta-clean`（文件元数据清理）← 去除 EXIF / AI 元数据清除 / PDF 元数据清理 / Office 元数据清除，按扩展名自动分流；
  - `ai-detect`（AI 内容识别）← 图片 / 音频 / 视频 AI 识别，按扩展名自动分流。
- 全部旧入口（如 `#/tool/pdf-split`、`#/tool/text-dedupe`、`#/tool/img-exif`、`#/tool/audio-ai-detect`）通过 `TOOL_ALIASES` 自动重定向到新工具并预选对应模式，旧搜索关键词保留在 `TOOL_META`。
- **PDF 电子签名**（`pdf-sign`）：手写画板、打字签名（行楷 / 宋体 / 手写体）或上传透明 PNG，拖动定位到指定页 / 全部页，可调宽度与不透明度；基于 pdf-lib 与 Canvas，零新依赖。
- **证件照处理器**（`id-photo`）：一寸 / 二寸 / 小二寸 / 身份证 / 护照 / 公考教资及自定义规格，居中裁剪并微调取景，四角连通域纯色换底（白 / 蓝 / 红 / 绿 / 透明，容差可调），按目标 KB 二分逼近 JPEG 质量，一键生成 A4 排版打印图。全程浏览器本地处理。
- 首页主视觉精简为单行文案，移除顶部小标签，字体缩小。

## 第一批新增与增强（tools25 / zhnorm）

- **HTML / Markdown 转 PDF 与长图**（`html-to-pdf`）：粘贴或拖入 `.md` / `.html` / `.txt`，`marked` + `DOMPurify` 安全渲染，可调内容宽度（794 / 1080px）、正文字号与 PDF 页边距；导出整页长图 PNG，或按 A4 分页导出 PDF（沿空白行智能分页、整页栅格化避免中文缺字）。依赖 `marked`、`DOMPurify`、`html2canvas`、`pdf-lib` 全部已在 `vendor/`，按需加载，零新增依赖。
- **PDF 图片 / 印章水印**：`pdf-watermark` 新增图片模式，支持上传透明 PNG / JPG 印章，设置位置（居中 / 四角）、大小、透明度与应用页码（全部页 / 最后一页）；沿用文字水印的中文 canvas 绘字方案，结果名统一为 `pdf-watermark-<时间戳>-<原主名>.pdf`。
- **中文文本规范化**：`text-batch-replace` 新增简↔繁、全↔半角、中英文标点统一与零宽字符清理，采用 `assets/zhnorm.js` 内置常用简繁字表与歧义词组优先匹配（如头发→頭髮、干净→乾淨、树干→樹幹、后面→後面、皇后→皇后），一次扫描不重复转换；同时补齐「忽略大小写去重」与「按长度排序」。全站工具数由 73 增至 **74 个**。

## 图片去水印与一键去手写（tools26 / tools28）

- **图片去水印**（`img-inpaint`）：矩形框选或笔刷涂抹水印、日期戳、Logo 与瑕疵区域，支持多次叠加选区、边缘羽化、撤销与清除。提供三种纯 JS 修复方式——快速扩散（多尺度 Laplace 松弛，适合纯色 / 渐变背景）、纹理匹配（由边界向内逐层块拷贝，适合重复纹理背景）、克隆取样（Alt+点击设取样点后拖动复制背景）。全部算法在浏览器主线程局部窗口内完成，零新增依赖、零 WASM、零上传。
- **自动检测手写笔迹**：`img-inpaint` 内置「检测手写笔迹」，用大核形态学闭运算估计纸面背景、差分阈值提取深色细笔画、连通域与密度筛选剔除噪点和色块，并可排除红色印章；生成掩码后可继续框选 / 笔刷微调或直接修复，支持撤销。
- **照片去手写**（`img-hand-remove`，一键工具）：拖入一张照片即自动完成「纸面背景估计 → 手写笔迹检测 → 局部扩散修复 → 输出下载」，无需手动框选或点击开始。复用 `tools26.js` 暴露的纯 JS 核心（`window.LT_INPAINT_CORE`）；检测在长边 ≤1400 px 的缩略图上进行并映射回原图，处理长边上限 1600 px，灵敏度、修复方式、羽化与排除红色印章收进可折叠高级设置，改动即自动重算；结果命名 `img-hand-remove-<时间戳>-<原主名>.png`，支持与原图滑动对比。适合白纸与空白表单上的深色手写；压在印刷文字或表格线上时建议改用 `img-inpaint` 手动涂抹。
- **能力边界与合规提示**：仅面向自有或已授权图片，不用于涂改签名、票据或凭证；对纯色 / 渐变 / 规则纹理背景上的角标与文字水印效果较好，复杂照片上的大面积水印会留涂抹感；像素级隐形水印（如 SynthID）与仅存在于 EXIF/XMP 中的元数据分别不在本工具或已由 `meta-clean` 处理。结果导出 PNG，命名 `img-inpaint-<时间戳>-<原主名>.png`，可直接与原图拖拽对比。

## PNG / JPG 一键批量转 SVG（tools27）

- **PNG 转 SVG**（`img-png-svg`）：拖入一张或多张 PNG / JPG / WebP 图片即自动转换并直接给出结果，无需点击「开始」；多张时逐项显示进度、缩略图预览、单独下载及「打包下载 (ZIP)」。纯 JS 实现 Median Cut 颜色量化、像素边缘轮廓追踪、RDP 路径简化与二次贝塞尔平滑，输出真正的 `<path>` 矢量文件，零新增依赖、零 WASM、零上传。提供彩色矢量追踪（2–16 色，可调简化与最大边长）、黑白线稿二值化（可调阈值）、保真内嵌（原图打包进 SVG 容器的照片兜底模式）三种模式，并可去除纯色背景；转换模式与参数收进可折叠高级设置，调整后自动重算整批结果。单张导出 `img-png-svg-<时间戳>-<原主名>.svg`，批量 ZIP 导出 `img-png-svg-<时间戳>-batch.zip`。
- **能力边界**：位图转矢量是轮廓近似拟合，适合 Logo、图标、线稿、印章与少色图；复杂照片建议选择「保真内嵌」，内嵌模式仍是位图、放大不会变清晰，也不等同于手工矢量化。全站工具数增至 **77 个**。

## 结果文件命名

所有工具下载的结果文件（含批量结果中的单个文件与打包 ZIP）统一采用 `<工具ID>-<YYYYMMDD-HHMMSS>-<原主名>.<扩展名>` 格式，例如 `img-heic-20261229-094812-example.jpg`、`text-batch-replace-20261229-094812-dedupe.txt`、`file-compress-20261229-094812-pack-zip.zip`。工具 ID 作为前缀让同类任务按名称聚合，秒级时间戳区分不同时间的运行，来源文件名便于核对；已带时间戳的名称不会重复添加，同一批次内的重名自动追加 `-2`、`-3` 序号，非法文件名字符会被清理，超长来源名截断至 80 字符。

## 反馈与客服

使用中遇到问题或有功能建议，欢迎通过客服 QQ：**3493396469** 或客服邮箱：**waoutools@163.com** 联系我们。页面顶栏 💬 按钮与页脚「反馈与客服」均可打开反馈弹窗，一键复制 QQ 号或邮箱地址（英文 / 俄文界面下品牌名为 WaOu Local Toolbox）。

## 隐私说明

所有文件处理都通过浏览器 API（Canvas、Web Crypto、FileReader、Compression Streams）和本地 JS 库完成，**不会发送到任何服务器**。唯一的外部请求发生在首次加载页面时读取本地静态资源；运行期间无上传行为。

## 依赖许可

pdf-lib (MIT)、pdf.js (Apache-2.0)、JSZip (MIT)、qrcode-generator (MIT)、docx (MIT)、SheetJS xlsx (Apache-2.0)、mammoth (BSD-2-Clause)、html2canvas (MIT)、PptxGenJS (MIT)、lamejs (LGPL-3.0，MP3 编码)、gif.js (MIT，GIF 编码)、mp4-muxer (MIT，MP4 封装)、zip.js (BSD-3-Clause，ZIP 加密读写与解包，许可证见 `vendor/zip.js-LICENSE.txt`)、js-yaml 5.6.1 (MIT，YAML 解析与生成，许可证见 `vendor/js-yaml-LICENSE.txt`)、jsQR 1.4.0 (Apache-2.0，二维码识别，许可证见 `vendor/jsQR-LICENSE.txt`)、libheif-js 1.23.7 (LGPL-3.0，HEIC/HEIF 解码的纯 JS asm.js 构建，许可证见 `vendor/libheif-LICENSE.txt`)、marked 12.0.2 (MIT，Markdown 解析)、DOMPurify 3.1.6 (Apache-2.0 / MPL-2.0，HTML 净化)。详见各库许可证。
