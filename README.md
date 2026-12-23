# LocalTools · 纯本地工具站

一组**完全在浏览器本地运行**的实用工具：文件不上传、不等待、无水印、免注册。纯静态、零构建，可直接部署到 Cloudflare Pages 或任意静态服务器。断网也能用（首次加载后）。

## 工具清单

| 分类 | 工具 |
|---|---|
| 图片 | 图片压缩、格式转换、图片缩放、去除 EXIF、AI 图片识别、AI 元数据清除、图片裁剪、旋转与翻转、图片加水印、九宫格切图 |
| PDF | PDF 合并、PDF 拆分、图片转 PDF、PDF 转图片、PDF 压缩、PDF 旋转、删除 PDF 页面、PDF 添加水印、PDF 提取文字、PDF 转 Word、PDF 转 Excel、PDF 转 PPT、Word 转 PDF、Excel 转 PDF、PDF 元数据清理 |
| 音频与视频 | AI 音频识别、AI 视频识别 |
| 程序员 | JSON 格式化、Base64 编解码、哈希计算（SHA-1/256/384/512）、二维码生成、UUID 生成、时间戳转换、URL 编解码、正则测试器、文本 Diff、JWT 解码、颜色转换、安全随机生成、JSON 转 TS、HTML 转义、进制转换 |

## 多语言

默认语言为**英语**，顶栏可切换 **English / 中文 / Русский**；语言偏好保存在本地 `localStorage`（`lt-lang`）。首页、42 个工具界面、提示与错误信息均已本地化，源文案仍为中文，通过 `assets/i18n-dict.js` 词典与 `assets/i18n.js` 运行时切换，无需联网。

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
│   ├── i18n-dict.js        # 中 / 英 / 俄 词典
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
│   └── tools9.js           # AI 音频/视频识别（ID3/Vorbis/MP4/WebM 元数据取证）
└── vendor/                 # 本地依赖（离线可用）
    ├── pdf-lib.min.js      # PDF 生成/合并/拆分
    ├── pdf.min.js          # pdf.js 渲染引擎（转图片/压缩/提字）
    ├── pdf.worker.min.js   # pdf.js Worker
    ├── jszip.min.js        # 批量打包下载
    ├── qrcode.js           # 二维码生成
    ├── qrcode_utf8.js      # 二维码 UTF-8（中文）支持
    ├── docx.iife.js        # DOCX 生成（按需加载）
    ├── xlsx.full.min.js    # XLSX 读写（按需加载）
    ├── mammoth.browser.min.js # DOCX 解析（按需加载）
    ├── html2canvas.min.js  # HTML 渲染成画布（按需加载）
    └── pptxgen.min.js      # PPTX 生成（按需加载）
```

## Office 互转说明

- 转换均在浏览器本地完成，大依赖在打开对应工具时按需加载，不影响首屏速度。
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

## 隐私说明

所有文件处理都通过浏览器 API（Canvas、Web Crypto、FileReader）和本地 WASM/JS 库完成，**不会发送到任何服务器**。唯一的外部请求发生在首次加载页面时读取本地静态资源；运行期间无上传行为。

## 依赖许可

pdf-lib (MIT)、pdf.js (Apache-2.0)、JSZip (MIT)、qrcode-generator (MIT)、docx (MIT)、SheetJS xlsx (Apache-2.0)、mammoth (BSD-2-Clause)、html2canvas (MIT)、PptxGenJS (MIT)、lamejs (LGPL-3.0，MP3 编码)、gif.js (MIT，GIF 编码)。详见各库许可证。
