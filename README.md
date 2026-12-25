# 巨骨猎场 (`beast-lode`)

瞄准射击巨兽并破坏其护甲部位，收集掉落零件后在倒计时结束前抵达运输点登机撤离，体力耗尽或超时即任务失败。

- **技术栈**：TypeScript + Vite + Canvas 2D
- **初始化日期**：2026-12-25
- **线上地址**：https://3shisan3.github.io/beast-lode/

## 本地运行与构建

### 方式一：静态预览（与线上一致）

```bash
python -m http.server 8000
# 浏览器打开 http://127.0.0.1:8000/
```

### 方式二：TypeScript + Vite 开发与构建

```bash
npm install
npm run dev      # 本地热更新开发（打开 /dev.html）
npm run build    # 类型检查并产出 ./build/game.js 与 ./build/game.css
```

## 操作说明

- **移动**：`WASD` / 方向键（触屏使用左下虚拟摇杆）
- **瞄准与射击**：鼠标瞄准 + 左键，或 `Space` / `J` 自动锁定最近护甲部位射击（触屏按住右下射击键）
- **翻滚闪避**：`Shift` / 鼠标右键 / `K`（触屏点击闪避键）
- **暂停 / 继续**：`P` / `Esc`

## 项目文档与许可

- 开发阶段与验收清单：[PLAN.md](./PLAN.md)
- 当前进度状态：[status.json](./status.json)
- 第三方素材与依赖许可：[LICENSES.md](./LICENSES.md)
