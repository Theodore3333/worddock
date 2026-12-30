# 词坞 WordDock

**选中英文，落到词坞。**

一个吸附在屏幕左右侧的阅读单词本：在浏览器文章里选中或复制英文，浮框可以直接调用免费神经网络人声朗读，也可以点一下完成翻译并收进侧边本。桌面面板始终置顶、可换边、可调宽、可收起为 56px 墨绿小书签；拖住顶部可以移动到其他显示器，松手后自动贴到那块屏幕的右侧。浏览器最大化时仍留在屏幕边缘。

> 🎮 **[在线交互演示（内嵌真实神经语音，打开即玩）](https://willbeboss.com/worddock/demo/)** · 🎬 **[40 秒高清带声演示视频（MP4）](https://willbeboss.com/worddock/worddock-demo.mp4)** · 🌐 **[产品主页](https://willbeboss.com/worddock/)** · ⬇️ **[下载 macOS 版（v1.0.4）](https://github.com/Theodore3333/worddock/releases/latest)**

## 产品演示视频

[![词坞 WordDock 40 秒产品演示（点击观看带神经网络人声的高清完整视频）](docs/screenshots/demo-preview.gif)](https://willbeboss.com/worddock/worddock-demo.mp4)

> 点击上方动图观看 **40 秒带真实神经网络人声的高清 MP4 演示**（[在线播放](https://willbeboss.com/worddock/worddock-demo.mp4) ｜ [GitHub Release 下载](https://github.com/Theodore3333/worddock/releases/download/v1.0.4/worddock-demo.mp4)），或直接打开 **[在线交互演示](https://willbeboss.com/worddock/demo/)** 自己动手划词试听。

## 产品截图

![词坞桌面效果示意](docs/screenshots/00-desktop-preview.png)

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/09-extension-bubble.png" alt="划词浮框" /><br />
      <sub><b>① 划词浮框</b>：选中或 ⌘C 复制英文，上方弹出深绿浮框</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/10-extension-result.png" alt="翻译结果卡" /><br />
      <sub><b>② 翻译结果卡</b>：就地显示译文并自动收进右侧词坞</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/02-list.png" alt="侧边单词本与词卡朗读" width="320" /><br />
      <sub><b>③ 侧边单词本（v1.0.4）</b>：搜索、收藏、词卡朗读、来源追溯</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/15-tts-settings.png" alt="v1.0.4 神经网络语音设置" width="320" /><br />
      <sub><b>④ 免费神经网络朗读（v1.0.4）</b>：美音/英音 8 音色 + 语速 + OpenAI TTS</sub>
    </td>
  </tr>
</table>

> 完整截图集（含左侧停靠、56px 边缘小书签、AI 翻译设置、扩展弹窗等）均在 [`docs/screenshots/`](docs/screenshots/) 中。

## 立即体验

- **在线交互演示**：https://willbeboss.com/worddock/demo/（无需安装，内嵌真实神经网络语音，直接在网页里体验划词、朗读与侧边入本）
- **产品介绍页**：https://willbeboss.com/worddock/
- **安装包（macOS Apple Silicon）**：在 [GitHub Releases](https://github.com/Theodore3333/worddock/releases/latest) 下载 `WordDock-1.0.4-darwin-arm64.zip`

1. 解压后把 `WordDock.app` 拖进「应用程序」，或在当前目录直接打开它。
2. 这是未签名、未公证的本地构建。如果 macOS 拦截，请右键应用 → 打开，再确认一次。
3. 打开后 Dock 不显示图标：词坞常驻在菜单栏（词坞的小书签图标），菜单里有显示、换边、收起、设置和退出；面板本身会直接贴在屏幕右侧。按住顶部栏（非按钮区域）可以拖到其他显示器，松手后自动吸附到该屏幕右侧。
4. 安装扩展：压缩包根目录自带一个可直接选择的 `extension` 文件夹；也可以在面板里点「安装浏览器扩展」，应用会把扩展复制到 `~/Library/Application Support/WordDock/extension`，引导里提供「打开扩展文件夹」和「复制路径」。**请选择这个 `extension` 文件夹，不要选 `WordDock.app`。**
5. 在 Chrome / Edge 的「加载已解压的扩展程序」选择窗口里，macOS 按 `⌘⇧G` 粘贴路径后回车，Windows 在地址栏粘贴；也可以从已经打开的 Finder/资源管理器直接拖入文件夹。
6. 刷新已经打开的文章页，选中或复制英文；浮框里可以点「朗读」听发音，或点「发送到词坞」翻译入本。

> 压缩包内同时包含 `WordDock.app` 和应用可加载的 `extension` 文件夹。`.app` 是应用包，不能被 Chrome 当作「已解压的扩展程序」选择；应用内的引导会指向数据目录里的普通文件夹。

**从源码运行**

```bash
npm install          # 首次会下载 Electron
npm start            # 启动桌面面板
```

需要 Node.js 20+ 和 macOS（当前安装包为 arm64）。Windows / Linux 的代码路径已预留，但本次没有在对应系统上打包验证。

**浏览器扩展**

扩展是 Chrome/Edge Manifest V3，源码在 [`extension/`](extension/manifest.json)。加载方式：

1. Chrome 打开 `chrome://extensions`（Edge 打开 `edge://extensions`）。
2. 打开右上角「开发者模式」。
3. 点「加载已解压的扩展程序」，选择 `extension` 文件夹。应用首次启动会把一份可直接选择的副本放到 `~/Library/Application Support/WordDock/extension`；面板引导里的「打开扩展文件夹」和「复制路径」就是指向它。也可以直接选择压缩包根目录里的 `extension` 文件夹。
4. 安装或更新扩展后，刷新已经打开的文章页。

> Chrome / Edge 的选择文件夹窗口不能进入 macOS 的 `.app` 包。请选择带 `manifest.json` 的普通 `extension` 文件夹，不要选择 `WordDock.app` 本身。
>
> 判断有没有选对：正确的文件夹打开后应直接看到 `manifest.json`、`background.js`、`content.js`、`popup.html` 和 `icons/`。如果看到的是 `WordDock.app`、`INSTALL.txt`、`LICENSE`，说明选到了解压后的上一层；进入 `extension` 子文件夹再选。

> 只需要加载一个词坞扩展副本（应用数据目录版和 zip 里的 `extension` 是等价的二选一）。重复加载多个路径会出现多个浮框；如果之前已经装过，先在 `chrome://extensions` 里移除旧副本，再加载新的。

> Chrome 137+ 对本地加载扩展要求开发者模式；扩展更新后也需要在扩展管理页重新加载并刷新文章页。

## 它怎么工作

```text
浏览器文章页
  content.js（选中 / 复制 / 浮框 / 结果卡）
        │ chrome.runtime.sendMessage
        ▼
  background.js（连接本机端口 37621–37630，发送 /api/capture）
        │ HTTP 127.0.0.1
        ▼
  词坞主进程（Electron）
        ├─ 翻译：MyMemory 免费通道 / DeepSeek / OpenAI / 自定义直连
        ├─ 存储：entries.json / settings.json（仅本机）
        └─ 通过 IPC 通知侧边面板；窗口始终吸附、可调宽、可收起
```

**安全边界**

- 本地桥接只绑定 `127.0.0.1`，只接受无 Origin（本机工具）或浏览器扩展来源；普通网页的跨域请求会被拒绝。
- 请求体有大小限制，`/api/capture` 只接受 JSON 和英文文本，来源 URL 只保留 `http/https`。
- 翻译内容会发送给你选择的翻译服务：免费模式发送给 MyMemory，AI 模式发送给你配置的 DeepSeek / OpenAI / 自定义接口。翻译服务由用户自行选择。
- 桌面端没有遥测，也没有云端账号。API Key 保存在本机 `settings.json`，文件权限为 `0600`，但没有做系统钥匙串加密；请不要在共享 Mac 账号上保存敏感 Key。
- 扩展只在你点击浮框时向本机发送当前选中的文本和页面标题/URL，不会在后台读取其他页面内容。

数据目录：

- macOS：`~/Library/Application Support/WordDock/`（扩展副本在其下的 `extension/`）
- Windows：`%APPDATA%\WordDock\`（扩展副本在其下的 `extension\`）
- 设置里的「打开数据文件夹」可直接打开。
- `entries.json`：单词、译文、来源、时间、错误状态和每个条目的 `starred` 收藏标记。
- `settings.json`：停靠侧、宽度、收起状态、当前引擎、API Key 等设置。

### 升级安装包与备份

单词本存储在应用的**用户数据目录**里，不在 `WordDock.app` 内部；更新安装包不会替换或清空它。

升级步骤：

1. 从菜单栏退出正在运行的旧版。
2. 打开新版 `WordDock.app`（解压到哪个目录都可以，不需要覆盖旧目录）。
3. 不要删除 `~/Library/Application Support/WordDock/`；新版启动时会读取同一份 `entries.json` / `settings.json`，单词、译文、来源、收藏和设置都会保留。

手动备份（更新前想更保险时）：

1. 退出词坞，打开设置 → 数据 → 打开数据文件夹。
2. 复制其中的 `entries.json`（词条和收藏）和 `settings.json`（设置）到其他位置，或复制整个 `WordDock` 文件夹。
3. 恢复时退出词坞，把备份文件放回该目录，再启动。只恢复单词和收藏时，`entries.json` 就足够；要保留引擎和 API Key 才需要 `settings.json`。

`settings.json` 里可能存有 API Key；把备份发给别人前请先清除 Key。不要使用会清理「Application Support / AppData」的第三方卸载工具来“升级”词坞，否则这些本地数据会被删掉。

浏览器扩展是独立的：升级桌面端不需要重新加载扩展；但请保留 Chrome 里加载扩展时使用的那个 `extension` 文件夹，不要删除它。

## 功能

### 划词与复制

- 选中或复制英文后，文字上方出现深绿色「发送到词坞」浮框，旁边有「朗读」按钮。
- 支持鼠标选择、`Shift + 方向键` 等键盘选择、以及页面 `copy` 事件（例如 Cmd/Ctrl+C）。
- 只对包含足够拉丁字母的文本弹出（至少 2 个字母、字母占比 ≥ 35%），避免在中文正文里误触发；最多 2000 字符，超过时提示分段。
- 朗读按钮默认通过本机桌面端调用**免费神经网络人声（Edge TTS）**（内置美音 Emma / Andrew / Aria / Jenny、英音 Sonia / Ryan 等 8 种音色与语速滑块，同句自动缓存）；也支持在设置里切换 **OpenAI 兼容 TTS**（`/audio/speech`，可复用 OpenAI 翻译 Key）或纯离线**浏览器语音**（优先 Google US/UK English 与 macOS Premium/Enhanced 音色）。断网或桌面端未启动时自动平滑回退到浏览器语音。播放中切换为「停止」，结果卡、翻译失败卡和侧边单词本每条词卡均支持随时重听。
- 点击发送后浮框先显示「正在翻译…」，完成后切换为结果卡：译文、原文摘录、收藏状态（已存入 / 已在词坞）、朗读原文和复制译文按钮。
- 同一段文本（规范化空白后完全一致）再次发送会复用已有条目，并把浮框标记为「已在词坞」，不会重复入本。
- 词坞未启动时浮框会给出提示和重试按钮；关闭浮框、滚动页面、按 Esc 都能收起。
- 浮框和卡片使用 Shadow DOM 与构造样式表，样式和页面 CSS 隔离；内容全部通过 DOM API 创建，避免注入 HTML/脚本。

![划词浮框](docs/screenshots/09-extension-bubble.png)

![翻译结果卡](docs/screenshots/10-extension-result.png)

### 侧边单词本

- 翻译完成的条目自动落进列表；显示英文、中文译文、来源域名、时间和收藏状态。
- 搜索英文、译文、来源标题或域名；按「全部 / 收藏」筛选。
- 收藏、朗读原文、复制译文、重新翻译失败条目、两步确认删除、点来源域名打开原文。
- 按天分组（今天 / 昨天 / 更早），单词使用更大的衬线字，新条目有轻微入场动效。
- 空状态直接给出安装扩展的三步引导；首次启动不打断阅读。

![单词本列表](docs/screenshots/02-list.png)

![空状态与安装引导入口](docs/screenshots/01-empty.png)

### 吸附、置顶、换边、调宽、收起

| 行为 | 实现与验证 |
| --- | --- |
| 一定吸附 | 窗口本身 `movable: false`；用户通过顶部栏自绘拖拽换屏，松手后必吸附，不存在脱离吸附的最终状态；被系统或程序改变位置也会回吸。 |
| 跨屏拖动 | 按住顶部非按钮区域可拖到其他显示器；松手自动吸附到落点屏幕右侧，并记住该屏幕。 |
| 浏览器最大化不受影响 | `alwaysOnTop`（floating）并设置所有桌面 / 全屏空间可见；桌面端独立于浏览器窗口。 |
| 左右停靠 | 顶部栏右侧的停靠图标一键切换；跨屏落下时默认吸附右侧，之后仍可切到左侧。默认宽度与条目状态保留。 |
| 调整宽度 | 拖动面板内侧边缘；左右方向键 ±20px（Shift ±60px）；双击手柄恢复 392px。默认 392px，范围 320–720px，且不超过工作区宽度的 60%。 |
| 收起 | 点击顶部栏的收起按钮，变为 56×208 的边缘书签，只显示图标、条目数和展开箭头；窗口位置仍贴合边缘。 |
| 多屏 | 顶部拖拽跨屏、松手吸附右侧；托盘菜单「移到当前屏幕」也可移动；屏幕变化会自动重新贴边。 |
| 数据持久化 | 侧别、宽度、收起状态、翻译引擎、条目、收藏全部跨重启保留。 |
| 托盘 / 应用菜单 | 显示词坞、停靠切换、收起/展开、设置、安装扩展、退出；菜单栏应用图标采用模板样式。 |
| 显示与退出 | 托盘菜单可显示面板、切换停靠、收起/展开、设置和退出；macOS 的隐藏应用（Cmd+H）后可用托盘「显示词坞」找回。 |

![左侧停靠](docs/screenshots/06-left-dock.png)

![收起为书签](docs/screenshots/07-collapsed.png)

宽度拖动、键盘调整、系统移走后重新吸附、顶部跨屏拖动、收起与重启恢复都由端到端测试覆盖；测试用的文章 fixture 在 [`scripts/fixtures/article.html`](scripts/fixtures/article.html)。

### 翻译引擎

- **免费翻译（默认）**：MyMemory，无需密钥；每次查询自动按 420 字符分块（低于其 500 字符上限），串行请求，日额度约 5000 字符。适合短句与日常阅读。
- **DeepSeek**：OpenAI 兼容 `/chat/completions`，默认模型 `deepseek-chat`。
- **OpenAI**：默认 `gpt-4o-mini`，可改 Base URL 和模型名。
- **自定义**：任意 OpenAI 兼容接口，可接本地模型（如 Ollama）；API Key 可留空。
- 单词输入会得到简洁的中文释义，句子 / 段落会保留换行；AI 返回被截断时会提示缩短内容。
- 设置里可一键测试翻译；引擎、Base URL、模型和 Key 自动保存。
- 单条失败会保留为可重试状态；常见错误会转换成中文操作提示（Key 无效、额度不足、网络失败、接口或模型不存在、超时等）。

![设置-免费翻译](docs/screenshots/03-settings.png)

![设置-AI 引擎](docs/screenshots/04-settings-ai.png)

### 安装引导与扩展状态

- 面板内自带 Chrome/Edge 扩展安装引导，包含 `chrome://extensions`、开发者模式、加载文件夹的步骤。
- 「打开 Chrome 扩展页」和「打开扩展文件夹」可直接操作；扩展弹窗会显示词坞连接状态和本机端口。

![扩展安装引导](docs/screenshots/05-extension-guide.png)

![扩展弹窗](docs/screenshots/12-extension-popup.png)

## 项目结构

```text
worddock/
├─ src/
│  ├─ main/
│  │  ├─ index.js          窗口、吸附、IPC、托盘、菜单、生命周期
│  │  ├─ bridge.js         127.0.0.1 本地桥接（/health、/api/capture、/api/tts）
│  │  ├─ translator.js     MyMemory / OpenAI 兼容翻译
│  │  ├─ tts.js            Edge 免费神经语音 / OpenAI 兼容 TTS 与本地缓存
│  │  ├─ store.js          条目与设置持久化
│  │  ├─ dock.js           吸附边界与宽度规则
│  │  ├─ text.js           文本规范化、来源清洗
│  │  └─ constants.js      默认设置与常量
│  ├─ preload.js           contextIsolation 下的 IPC 白名单
│  └─ renderer/            app.js / styles.css / index.html
├─ extension/              MV3 扩展（manifest、content、background、popup）
├─ assets/                 应用图标、托盘图标
├─ scripts/                图标生成、打包、桌面/扩展/打包版端到端测试
├─ test/                   单元测试（node --test，47 项）
├─ docs/
│  ├─ PRD.md               产品定义与路线图
│  ├─ demo/index.html      可离线运行的单文件交互式产品演示
│  └─ screenshots/         产品截图与示意拼合图
└─ dist/                   打包后的应用与 zip
```

## 产品决策与验收映射

| 需求 | 验收点 | 实现 |
| --- | --- | --- |
| 浏览文章时选中英文，上方出现浮框 | 浮框必须位于所选文本上方（空间不足时才回落）；点击可发送 | `extension/content.js` + Shadow DOM 浮框；E2E 断言几何位置在文本上方 |
| 复制英文也能触发 | 页面 copy 事件触发同一浮框 | E2E 用真实 Cmd+C 触发并通过 |
| 朗读选中内容 | 浮框内点击朗读即可发声；再次点击停止；结果卡/失败卡可重读原文 | 浏览器 `speechSynthesis` + 自然音色优先级；Chrome 实测选中 Samantha，可开始/停止和自然结束 |
| 发送后完成翻译 | 浮框等待翻译，返回译文并标记已存入 | background → 本地桥接 → 翻译引擎 → 结果卡；E2E 验证 DOM 与桌面端数据 |
| 翻译并入单词本 | 条目包含英文、译文、来源、时间；重复不重复入本 | 条目存储 + 文本去重；E2E 检查状态文件与列表 |
| 吸附屏幕左右侧 | 左右贴边，移动到别处会弹回 | `computeDockBounds` / `moved` 回吸测试 |
| 跨屏拖动 | 拖住顶部可移动到其他显示器，松手吸附到该屏右侧 | 顶部自绘拖拽 + `screen.getDisplayNearestPoint`；E2E 在 3 显示器环境验证落点 |
| 可调整宽度 | 拖动 / 键盘 / 双击恢复，始终贴边 | 窗口宽 320–720，E2E 覆盖拖动和键盘 |
| 浏览器最大化不影响 | 始终置顶，跨工作区和全屏可见 | `setAlwaysOnTop` / `setVisibleOnAllWorkspaces`，E2E 断言置顶标志 |
| 可以收起 | 收起为边缘书签，点击恢复，计数可见 | 56×208 收起窗与 rail UI；E2E 覆盖 |
| 数据保留 | 重启后恢复引擎、宽度、侧别、收起与条目 | 持久化读写 + 重启 E2E |

更完整的产品定义、指标、风险与路线图见 [docs/PRD.md](docs/PRD.md)。

## 测试

```bash
npm test                    # 47 个单元测试，不访问真实翻译/TTS 网络（部分仅本地 mock）
npm run e2e:desktop         # Electron 面板：吸附/调宽/收起/重启/设置/搜索/删除
npm run e2e:packaged        # 检查打包后的 .app 能启动、找到扩展、桥接与 /api/tts 可用
npm run e2e:extension       # 真浏览器 + MV3 扩展：划词、复制、翻译、去重、弹窗
npm run e2e                 # 上述三项按顺序运行
```

**自动化环境说明**

- 扩展端到端测试使用 Playwright 提供的 Chromium（Chrome for Testing），因为新版品牌 Chrome 已移除命令行侧载扩展所需的启动参数。普通使用不受影响，仍然可以在扩展管理页手动「加载已解压的扩展程序」。
- 提供测试浏览器路径：

```bash
# 方式一：Playwright 自动安装
PLAYWRIGHT_BROWSERS_PATH="$PWD/.playwright-browsers" \
  node node_modules/playwright-core/cli.js install chromium

# 如果脚本没有自动定位到浏览器，直接指定
WORDDOCK_CHROME_PATH="/path/to/Google Chrome for Testing" npm run e2e:extension
```

- 本机测试脚本会为 Chromium/Electron 传入 `--no-sandbox`、`--disable-gpu`，这是为了在当前的代理/自动化沙箱中运行；正常桌面启动不需要这些参数。
- 端到端测试会真实调用 MyMemory 免费翻译，可能消耗免费额度。测试数据写在 `.test-userdata/`，不会进入产品数据目录。
- 本次构建（WordDock 1.0.3 / 扩展 1.0.2，macOS 26 / Apple Silicon / Electron 45.8.2）验证结果：38 个单元测试通过；桌面端 E2E 通过（含 3 显示器环境下的顶部跨屏拖拽落点）；打包版 E2E 通过（验证应用会把扩展复制到数据目录）；真实 Chrome 扩展 E2E 通过（划词/复制/翻译/去重/朗读开始停止/弹窗/离线）；系统 Chrome 中实测朗读选中了自然英文音色 Samantha，并验证可开始、停止和自然结束。扩展 E2E 为避免干扰正在运行的词坞，使用了独立端口配置；扩展内容脚本、弹窗和页面行为与发布版一致。

## 排查

- **浮框没有出现**：确认当前网页是普通 `http/https` 页面并由顶层文档加载；Chrome 自带 PDF 阅读器、Canvas 文本、跨域 iframe 和 Chrome 内部页面不会注入。安装/更新扩展后要刷新文章页；如果标签页是在安装前就打开的，必须手动刷新（macOS `⌘R` / Windows `F5`）。X 这类单页应用在站内点击链接不会重新加载页面，所以光点击站内链接不算刷新。
- **加载扩展时报 `Manifest file is missing or unreadable`**：说明选错了文件夹（通常是选了 `WordDock.app` 或上层目录）。请重新点「加载已解压的扩展程序」，选择含 `manifest.json` 的 `extension` 文件夹；最稳妥的是在引导里点「复制路径」，再在 Chrome 的选择文件夹窗口按 `⌘⇧G` 粘贴后回车。
- **浮框提示无法连接词坞**：先确认桌面端已经打开且没有退出；面板底部应显示绿色「本机桥接」状态。若公司代理拦截了 `127.0.0.1`，把本机回环绕过代理即可。
- **翻译失败**：免费 MyMemory 通道可能有日额度或单次字符限制，可在设置中换 DeepSeek / OpenAI；AI 引擎报错时先点「测试翻译」，再检查 Base URL、模型和 Key。
- **朗读按钮显示「准备中」或「朗读失败」**：浏览器第一次加载本地语音列表需要一两秒，按钮会短暂显示「准备中」；如果最终显示失败，请在系统里确认已启用英文语音（macOS 可在「系统设置 → 辅助功能 → 朗读内容 → 系统声音」中安装/启用）。词坞会优先选用 Samantha、Daniel、Karen 等自然英文音色，避开系统里的搞怪音色。
- **重启后找不到面板**：看菜单栏托盘图标，或再次打开 WordDock（单实例会把已有窗口显示出来）；也可以用托盘菜单确认是否已收起。
- **macOS 提示无法验证开发者**：这是未签名构建的预期行为，右键应用 → 打开即可；正式分发前应做签名与公证。
- **在受限自动化/沙箱终端里 Electron 报 `sandbox initialization failed`**：这是外层环境禁止 Chromium 初始化自身沙箱，不是词坞逻辑问题。可临时用 `WORDDOCK_ELECTRON_FLAGS='--no-sandbox --disable-gpu' npm start`；正常从 Finder 打开应用不需要这个参数。

## 已知限制

- 这是本地 MVP：扩展尚未上架 Chrome Web Store / Edge Add-ons，需要开发者模式手动加载；正式分发需要商店审核或企业分发方案。
- Chrome 自带 PDF 阅读器、Canvas 文本、部分跨域 iframe 中无法注入内容脚本；目前不出现浮框。下一步可加系统剪贴板监听作为 PDF / 跨应用兜底。
- MyMemory 免费通道按字符限额且质量有限；长段落或重要译文建议切换到 DeepSeek / OpenAI。
- 暂无账号、云同步、音标、遗忘曲线复习、导出 Anki / CSV。
- macOS 安装包未签名、未公证；首次打开可能需要在「隐私与安全性」里放行，或右键打开。
- 当前只打包并验证了 macOS arm64。Windows / Linux 的窗口和托盘代码已经考虑，但没有相应安装包与实机测试。

## 后续建议

1. 把扩展上架 Chrome Web Store / Edge Add-ons，提供一键安装；桌面端做签名和自动更新。
2. 增加 PDF / 系统级剪贴板监听与悬浮入口，覆盖浏览器插件进不去的阅读场景。
3. 在侧边本中加入音标、词性、例句和间隔复习；朗读增加语速/音色选择。
4. 导出 Markdown / Anki / CSV，支持按文章聚合和标签。
5. 接入流式翻译、术语表和自定义提示词；把 API Key 迁移到系统钥匙串 / 加密存储。

## License

MIT。见 [LICENSE](LICENSE)。
