# 词坞 WordDock Android

原生 Kotlin 打造的 Android 手机端词坞：常驻屏幕边缘的墨绿悬浮球 + 系统划词翻译/免费神经语音朗读 + 悬浮历史词本。

## 核心体验
- **常驻悬浮球**：打开软件授权一次悬浮窗权限后，自动贴附在屏幕左/右侧边缘（可上下拖动、松手自动吸边、实时显示词条数）。
- **点开悬浮球 → 悬浮历史词本**：在当前阅读 App 上方直接弹出词本卡片，支持**搜索、收藏、词卡朗读、复制译文、重试、两步删除**，顶部提供**剪贴板一键查词**与手动输入翻译。
- **任意 App 选中文字 → 翻译或朗读**：注册系统原生 `ACTION_PROCESS_TEXT` 菜单——在 Chrome、Kindle、X、微信、PDF 阅读器里选中英文，弹出菜单直接点 **「词坞翻译」**（原地弹出译文结果卡并自动入本）或 **「词坞朗读」**（立即播放免费 Edge 神经人声）。
- **免费 + AI 引擎 & 100% 本地隐私**：默认免费翻译（MyMemory）+ 免费神经语音（Edge TTS 8 种美/英音色 + 语速调节 + 离线自动回退系统语音）；支持在设置中配置 DeepSeek / OpenAI / 自定义接口，所有词条与 Key 仅存于本机私有存储。

## 本地构建（需要 JDK 17 + Android SDK API 35）
```bash
cd android
gradle testDebugUnitTest assembleDebug
# 输出 APK: android/app/build/outputs/apk/debug/app-debug.apk
```

## 云端自动构建
仓库已配置 `.github/workflows/android-build.yml`：每次推送到 `feat/android-app` 或 `main`（改动 `android/**`）会自动运行全部单元测试并产出可安装的 `worddock-android-debug.apk` Artifact。
