# 巨骨猎场 (`beast-lode`)

> **一句话卖点**：绕侧击碎巨兽护甲、抢收掉落零件并诱敌撞岩硬直，在倒计时归零前冲进运输点极限撤离的俯视狩猎动作游戏。

- **当前版本**：`1.0.0`（与 [status.json](./status.json) 及页面内版本号 `v1.0.0` 一致）
- **在线试玩**：https://3shisan3.github.io/beast-lode/
- **源码仓库**：https://github.com/3shisan3/beast-lode
- **技术栈**：TypeScript + Vite + Canvas 2D（纯本地静态产物，运行时零外链 CDN）

---

## 宣传素材（可直接用于发布）

所有宣传截图与发布文案统一存放在 [`docs/`](./docs/) 目录（已从运行时体量排除）：

- 发布文案与卖点卡片：[docs/PROMO.md](./docs/PROMO.md)
- 标题与四猎区总览：[docs/screenshots/01-title-stages.png](./docs/screenshots/01-title-stages.png)
- 赤骨荒原破甲激战：[docs/screenshots/02-combat-rustbone.png](./docs/screenshots/02-combat-rustbone.png)
- 霜盐母巢终极狩猎：[docs/screenshots/03-combat-frostsalt.png](./docs/screenshots/03-combat-frostsalt.png)
- 手机横屏双指触控：[docs/screenshots/04-mobile-landscape.png](./docs/screenshots/04-mobile-landscape.png)

![赤骨荒原破甲激战](./docs/screenshots/02-combat-rustbone.png)

---

## 核心玩法与四猎区曲线

瞄准射击巨兽并破坏其发光护甲部位，靠近吸附掉落零件（顺手拾取绿色体力补给），集齐目标数量后沿绿色指南针箭头冲入运输圈坚守登机；**体力耗尽或倒计时归零即任务失败**。

- **战术破甲与连击倍率**：连续命中护甲或击毁护卫机可叠加连击倍率（`x1.0 → x1.25 → x1.5 → x2.0`）；受击清零连击。
- **诱敌撞岩晕眩**：巨兽蓄力直线冲锋时，引导其撞向场景岩石掩体可触发晕眩硬直与额外战术加分。
- **战术小雷达与目标指南针**：右上小雷达实时标出巨兽、掉落零件与撤离点；视野外自动显示距离箭头。
- **四猎区渐进难度**：

| 猎区 | 巨兽代号 | 护甲部位 | 护卫机 | 撤离目标 | 时限 |
| --- | --- | ---: | ---: | ---: | ---: |
| 第一猎区 · 赤骨荒原 | 赤骨掘地兽 | 3 | 0 | 3 零件 | 75s |
| 第二猎区 · 晶矿裂谷 | 晶棘暴君 | 4 | 1 | 4 零件 | 72s |
| 第三猎区 · 废墟货场 | 重炮骨甲王 | 5 | 2 | 5 零件 | 70s |
| 第四猎区 · 霜盐母巢 | 巨骨母皇 | 6 | 3 | 6 零件 | 68s |

---

## 操作说明

### 桌面端（键鼠）
- **移动**：`W A S D` 或方向键
- **瞄准与射击**：鼠标瞄准 + 左键射击；或按住 `Space` / `J` 自动锁定最近护甲部位连射
- **翻滚闪避**：`Shift` / 鼠标右键 / `K`（带短暂无敌帧与残影）
- **暂停 / 继续**：`P` 或 `Esc`（切后台或窗口失焦自动暂停）
- **静音开关**：`M` 或顶部音效按钮
- **结算快捷重开**：`R`

### 移动端（竖屏 `390×844` / 横屏 `844×390` 全量触控）
- **左下虚拟摇杆**：全向移动，自动适配竖屏与横屏视野缩放
- **右下红色射击键**：按住自动锁定最近护甲连射；在按钮上拖动可无缝切为手动方向瞄准，滑回中心恢复自动锁射
- **蓝色闪避键**：点击翻滚闪避，外圈实时显示冷却进度环
- **新手引导**：首次进入提供 15 秒三步行动简报，局内顶部/底部实时提示胶囊支持一键关闭

---

## 本地运行与构建

### 方式一：零依赖静态预览（与线上 GitHub Pages 完全一致）

```bash
python -m http.server 8000
# 浏览器访问 http://127.0.0.1:8000/
```

### 方式二：TypeScript + Vite 开发与生产构建

需要 Node.js 18+：

```bash
npm install
npm run dev        # 启动本地热更新开发服务器（打开 /dev.html）
npm run typecheck  # 仅执行 TypeScript 类型检查
npm run build      # 类型检查并构建 ./build/game.js 与 ./build/game.css
```

### 方式三：运行自动化端到端验收脚本

需要 Python 3.10+ 与 Playwright（Chromium）：

```bash
python scripts/verify_game.py p2
# 或指定线上地址执行最终回归：
python scripts/verify_game.py p3-live "https://3shisan3.github.io/beast-lode/"
```

---

## 项目结构与文档

- `index.html` / `build/`：线上入口与生产构建产物
- `src/`：TypeScript 源码（`engine.ts` 核心引擎、`stages.ts` 四猎区配置、`main.ts` 界面与触控、`audio.ts` 21 音效管理、`assets.ts` 分包资源加载、`storage.ts` 本地持久化、`styles.css` 响应式样式）
- `assets/`：126 个本地 CC0 精灵、图标与非音乐音效文件
- `docs/`：宣传截图与发布文案（[docs/PROMO.md](./docs/PROMO.md)）
- `PLAN.md`：全阶段开发计划与验收清单（[PLAN.md](./PLAN.md)）
- `status.json`：当前版本与归档状态（[status.json](./status.json)）
- `verify/`：各阶段自动化验证证据（[p0-verify.json](./verify/p0-verify.json)、[p1-verify.json](./verify/p1-verify.json)、[p2-verify.json](./verify/p2-verify.json)、[p3-live-verify.json](./verify/p3-live-verify.json)）

---

## 许可声明

- **原创代码**：本项目全部 TypeScript / HTML / CSS 源码均为原创，采用 MIT License。
- **第三方素材与构建依赖**：本项目复用的 126 个图形与非音乐音效素材均来自白名单 CC0 1.0 资源包（Kenney Sci-Fi RTS、Kenney Game Icons、512 Sound Effects、Kenney RPG Audio、Kenney Interface Sounds），不含音乐文件、不含第三方外链 CDN；逐文件来源、作者、许可与 SHA-256 校验详见 [LICENSES.md](./LICENSES.md)。
