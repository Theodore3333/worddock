# 词坞 WordDock Android (v1.1.0)

原生 Kotlin 打造的 Android 手机端词坞：常驻屏幕边缘的墨绿悬浮球 + 拖球取词 / 自动浮框 + 免费神经语音朗读 + 悬浮历史词本。

## 核心体验
- **常驻悬浮球**：打开软件授权一次悬浮窗权限后，自动贴附在屏幕左/右侧边缘（可拖动吸边、实时显示词条数）。
- **大招 1 — 拖动悬浮球到任意英文上松手即查（支持 X / 微信 / Chrome / Kindle）**：开启「词坞快捷取词」无障碍服务后，把悬浮球直接拖到屏幕上的任意英文推文、微信消息或段落上，顶部实时显示预览，松手后悬浮球自动弹回侧边，原地弹出深绿快捷浮框 **「翻译入本 | 🔊 朗读」**。
- **大招 2 — Chrome 划词 & X/微信点「复制」自动弹深绿浮框**：无需再去 Chrome 系统菜单里点「⋮ 更多」找词坞，划词或点击「复制 / Copy」即刻自动弹出浮框，点击「翻译入本」原地展开暖纸译文卡并收入历史词本。
- **大招 3 — 零无障碍快用兜底**：不开启无障碍也能丝滑使用——复制英文后**长按悬浮球**直接翻译弹窗，或**轻点悬浮球**展开历史词本，顶部自动浮出「检测到刚复制的英文」快捷横幅（一键翻译入本或朗读）。
- **免费 + AI 引擎 & 100% 本地隐私**：默认免费翻译（MyMemory）+ 免费神经语音（Edge TTS 8 种美/英音色 + 语速调节 + 离线自动回退系统语音）；支持在设置中配置 DeepSeek / OpenAI / 自定义接口，所有词条与 Key 仅存于本机私有存储。

## 本地构建（需要 JDK 17 + Android SDK API 35）
```bash
cd android
gradle testDebugUnitTest assembleDebug
# 输出 APK: android/app/build/outputs/apk/debug/app-debug.apk
```

## 云端自动构建
仓库已配置 `.github/workflows/android-build.yml`：每次推送到 `feat/android-app` 或 `main`（改动 `android/**`）会自动运行全部单元测试并产出可安装的 `WordDock-Android-1.1.0-debug.apk` Artifact。
