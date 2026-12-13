<div align="center">

<img src="assets/header.svg" alt="Rudra Bhardwaj | 言葉 — Computer Science • Edge AI • Android Developer" width="100%">

<img src="assets/typing.svg" alt="Kotoba · AKARI-1.5B · InkTwin · AgentDroid · OpenVision · Offline object detection · Native Android · 80+ Python projects" width="100%">

![Profile Views](https://komarev.com/ghpvc/?username=KaranKaliRoot&color=f4a7b9&style=flat-square&label=Profile+Views)
![Followers](https://img.shields.io/github/followers/KaranKaliRoot?style=flat-square&color=f4a7b9&labelColor=1b2044&label=Followers)
![JLPT Badge](https://img.shields.io/badge/%E6%97%A5%E6%9C%AC%E8%AA%9E-JLPT%20N4%20%E2%86%92%20N3-e2434b?style=flat-square&labelColor=1b2044)

*「 継続は力なり 」 — Continuity is strength • Architecting offline-first Android apps & on-device AI*

<img src="assets/sec-who.svg" alt="Who I Am | 自己紹介" width="100%">

</div>

```typescript
const rudra = {
  name: "Rudra Bhardwaj (KaranKaliRoot)",
  title: "Computer Science, Edge AI & Native Android Developer",
  philosophy: "一期一会 (Ichigo Ichie) · 継続は力なり (Continuity is Strength)",
  stack: [
    "Python", "Kotlin", "Jetpack Compose", "C++/NCNN",
    "Room / SQLite", "JavaScript", "Node.js", "HTML", "Linux", "Termux"
  ],
  launchedProjects: [
    "Kotoba (言葉) — Offline JLPT N5–N1 Android App",
    "AKARI-1.5B — Custom AI Model That Teaches Japanese",
    "Vision-V4 — 30 FPS Real-Time Android Object Detection",
    "InkTwin — Android App That Turns Typed Text Into Your Own Handwriting",
    "AgentDroid — MCP Server & Headless Android Runtime for AI Coding Agents",
    "OpenVision — Local-First Personal AI Assistant with Voice & Screen Insight",
    "80+ Independent Python Projects"
  ],
  humanLanguages: ["English", "Hindi", "日本語 (JLPT N4)"],
  status: "Building 100% offline mobile apps & edge AI inference engines on Android",
  openTo: ["Native Android (Kotlin/Compose)", "Computer Vision", "Edge / On-Device AI"]
};
```

<div align="center">

<img src="assets/divider.svg" alt="" width="100%">

<img src="assets/sec-live.svg" alt="Live Activity | 最近の活動" width="100%">

</div>

<!--LIVE:START-->
<!--LIVE:END-->

<div align="center">

<img src="assets/divider.svg" alt="" width="100%">

<img src="assets/sec-projects.svg" alt="Featured Projects | 代表作" width="100%">

<a href="https://github.com/KaranKaliRoot/Kotoba-japanese-"><img src="assets/card-kotoba.svg" alt="Kotoba (言葉) — Offline JLPT N5–N1 Japanese Learning Android App" width="100%"></a>

</div>

A 100% offline, native Android application built with **Kotlin** and **Jetpack Compose** covering **JLPT N5 through N1**. Designed around the structured study philosophy of *Nihongo Sou Matome* and *Shin Kanzen Master* with an editorial Japanese *Kinari* aesthetic and bento-grid dashboard.

| Layer | Technology & Mechanics |
| :--- | :--- |
| **UI & Architecture** | Kotlin, Jetpack Compose (Material 3), MVVM Clean Architecture, Editorial Bento UI |
| **Kanji Stroke Engine** | [KanjiVG](https://kanjivg.tagaini.net/) vector SVG path parser with directional cosine & corridor validation |
| **SRS & Curriculum** | Anki SM-2 Spaced Repetition Flashcards, N5–N1 Master Word List, Grammar Nuance Drills |
| **Reading & Widget** | Interactive Story Reader (Furigana + Tap-to-Lookup Dictionary) & Hourly Jetpack Glance Widget |
| **Local Persistence** | Room SQLite Database (`KotobaDatabase`), Preferences DataStore, WorkManager |

[💻 Source Code (`KaranKaliRoot/Kotoba-japanese-`)](https://github.com/KaranKaliRoot/Kotoba-japanese-)

<div align="center">

<a href="https://github.com/KaranKaliRoot/AKARI-1.5B"><img src="assets/card-akari.svg" alt="AKARI-1.5B — Custom AI Model That Teaches Japanese" width="100%"></a>

</div>

My own AI model built to teach Japanese, released as a GGUF file and published on GitHub.

| Layer | Technology |
| :--- | :--- |
| **Domain** | Japanese Language Learning, Conversational AI |
| **Model Format** | GGUF (tracked with Git LFS) |
| **Tooling** | Python (data seeding, migration & verification scripts) |

[💻 Source Code (`KaranKaliRoot/AKARI-1.5B`)](https://github.com/KaranKaliRoot/AKARI-1.5B)

<div align="center">

<a href="https://github.com/KaranKaliRoot/VisionV4"><img src="assets/card-vision.svg" alt="Vision-V4 — Real-Time Offline Object Detection on Android" width="100%"></a>

</div>

An offline object-detection system that runs directly on Android with no cloud inference. It uses an optimized NCNN pipeline to detect objects from a live camera feed at up to 30 FPS.

| Layer | Technology |
| :--- | :--- |
| **Languages** | Python, C++ |
| **Inference** | NCNN, YOLO |
| **Domain** | Computer Vision, Real-Time Edge Object Detection |
| **Environment** | Linux / Termux on Android |

[💻 Source Code (`KaranKaliRoot/VisionV4`)](https://github.com/KaranKaliRoot/VisionV4)

<div align="center">

<a href="https://github.com/KaranKaliRoot/InkTwin"><img src="assets/card-inktwin.svg" alt="InkTwin — Turns Computerized Text into Your Own Handwriting" width="100%"></a>

</div>

An Android application that turns computerized text into the user's own handwriting.

[💻 Source Code (`KaranKaliRoot/InkTwin`)](https://github.com/KaranKaliRoot/InkTwin)

<div align="center">

<a href="https://github.com/KaranKaliRoot/AgentDroid"><img src="assets/card-agentdroid.svg" alt="AgentDroid — MCP Server for Headless Android UI Testing" width="100%"></a>

</div>

A headless JVM Android runtime plus an **MCP server** that lets AI coding agents inspect Jetpack Compose UI trees, perform UI actions, capture crashes and logs, and generate Markdown test reports, all without an Android emulator.

| Layer | Technology & Mechanics |
| :--- | :--- |
| **MCP Server** | Node.js (ESM), `@modelcontextprotocol/sdk`, stdio transport, 10+ agent tools |
| **Runtime Daemon** | Gradle-driven Robolectric + Compose UI tests in a headless JVM, with a local HTTP bridge |
| **Agent Actions** | UI tree snapshots, click, type, scroll, back, time control, crash & log capture |
| **Reporting & Testing** | Auto-generated Markdown test reports, end-to-end test (login → crash → report) |

[💻 Source Code (`KaranKaliRoot/AgentDroid`)](https://github.com/KaranKaliRoot/AgentDroid)

<div align="center">

<a href="https://github.com/KaranKaliRoot/OpenVision"><img src="assets/card-openvision.svg" alt="OpenVision — Local-First Personal AI Assistant for Windows" width="100%"></a>

</div>

A personal AI assistant built in pure Python (uv, Python 3.11–3.13) with local-first privacy, voice and screen insight. It uses no PyTorch, Node or Rust, and runs on Windows 11.

| Layer | Technology & Mechanics |
| :--- | :--- |
| **Interface** | Self-contained 3-column sci-fi HUD (3D neural-mesh orb, transcript, system panel, voice command input), floating always-on-top desktop orb, system tray icon |
| **System Tools** | Volume, media, brightness, clipboard, app launch, workstation lock |
| **Stack** | Pure Python 3.11–3.13, `uv`, zero PyTorch / Node / Rust, Windows 11 |
| **Reliability** | `vision doctor` health checks, pytest test suite |

[💻 Source Code (`KaranKaliRoot/OpenVision`)](https://github.com/KaranKaliRoot/OpenVision)

<div align="center">

<img src="assets/divider.svg" alt="" width="100%">

<img src="assets/sec-tech.svg" alt="Tech Stack | 技術スタック" width="100%">

**Languages | プログラミング言語**

[![Languages](https://skillicons.dev/icons?i=py,kotlin,cpp,js,html&theme=dark)](https://github.com/KaranKaliRoot)

**Android, Backend & Systems | システム・基盤**

[![Infra](https://skillicons.dev/icons?i=androidstudio,gradle,nodejs,sqlite,linux,cmake,git,github&theme=dark)](https://github.com/KaranKaliRoot)

**Mobile & Edge AI Frameworks | フレームワーク・AI**

![Jetpack Compose](https://img.shields.io/badge/Jetpack%20Compose-0f172a?style=for-the-badge&logo=jetpackcompose&logoColor=7dd3fc&labelColor=0f172a&color=7dd3fc)
![Room SQLite](https://img.shields.io/badge/Room%20SQLite-0f172a?style=for-the-badge&logo=sqlite&logoColor=7dd3fc&labelColor=0f172a&color=7dd3fc)
![Jetpack Glance](https://img.shields.io/badge/Jetpack%20Glance-0f172a?style=for-the-badge&logo=android&logoColor=7dd3fc&labelColor=0f172a&color=7dd3fc)
![YOLO](https://img.shields.io/badge/YOLO-0f172a?style=for-the-badge&labelColor=0f172a&color=7dd3fc&logoColor=7dd3fc)
![NCNN](https://img.shields.io/badge/NCNN-0f172a?style=for-the-badge&labelColor=0f172a&color=7dd3fc)
![llama.cpp](https://img.shields.io/badge/llama.cpp-0f172a?style=for-the-badge&labelColor=0f172a&color=7dd3fc)
![Termux](https://img.shields.io/badge/Termux-0f172a?style=for-the-badge&labelColor=0f172a&color=7dd3fc)
![Robolectric](https://img.shields.io/badge/Robolectric-0f172a?style=for-the-badge&labelColor=0f172a&color=7dd3fc)
![MCP](https://img.shields.io/badge/MCP-0f172a?style=for-the-badge&labelColor=0f172a&color=7dd3fc)

<img src="assets/divider.svg" alt="" width="100%">

<img src="assets/sec-connect.svg" alt="Connect | 連絡先" width="100%">

<a href="mailto:rudrabhardwaj068@gmail.com"><img src="assets/btn-email.svg" alt="Email: rudrabhardwaj068@gmail.com" width="400"></a>
<a href="https://github.com/KaranKaliRoot"><img src="assets/btn-github.svg" alt="GitHub: KaranKaliRoot" width="400"></a>

<img src="assets/footer.svg" alt="今日も一歩ずつ — One step at a time, every day." width="100%">

</div>
