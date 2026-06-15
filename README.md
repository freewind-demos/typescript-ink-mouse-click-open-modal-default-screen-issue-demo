# typescript-ink-mouse-click-open-modal-default-screen-issue-demo

## 简介

这个 Demo 演示一件事：

在 Ink 里把一段看起来像链接的文字放到终端里，用鼠标左键点它，然后弹出一个 modal。

当前版本**不用** `alternateScreen`，渲染在 **primary screen buffer**（主屏幕缓冲区）里。启动后只占大约 5～6 行，不会一开始就占满整个终端。

它不是浏览器点击。

它走的是终端鼠标事件：

- 开启 terminal mouse tracking
- 监听 `stdin`
- 解析 SGR mouse escape
- 命中链接区域后切状态，渲染 modal

这个 Demo 的重点，是对照说明：**在 primary screen buffer 里做鼠标命中，经常会点不准**。

## 快速开始

### 环境要求

- Node.js >= 22
- pnpm >= 10
- 支持 SGR mouse 的终端

常见可用终端：

- iTerm2
- WezTerm
- Kitty
- Windows Terminal

### 运行

```bash
pnpm install
pnpm start
```

类型检查：

```bash
pnpm typecheck
```

## 概念讲解

### 第一部分：Ink 默认更偏键盘，不直接给你现成鼠标 click 组件

这个 Demo 没有靠浏览器 DOM。

当前入口是 primary screen buffer mode：

```tsx
render(<App />)
```

外层只渲染大约 6 行高，modal 打开时再扩到比内容略高一点。

### 为什么在 primary screen buffer 里会点不准

这个 Demo 故意不用 `alternateScreen: true`，是为了演示“只占几行、不抢整屏”的效果。

但**鼠标命中会明显变差**，这是预期现象，不是偶然 bug。

原因大致是：

- 终端鼠标上报给的是**整个 viewport 的绝对行列坐标**
- Ink 布局坐标来自 `getAbsoluteBounds()`，它相对的是当前这次渲染的 `ink-root`
- primary screen buffer 下，Ink 画在**普通 scrollback buffer**里，上面可能还有 shell 提示符、历史输出
- 每次重绘会移动光标、覆盖局部区域，视觉上你看到的位置，和程序算出来的矩形，很容易对不上
- 所以会出现“明明点在蓝字上，却没打开 modal”，或者 close 区域偏了

如果要做**稳定可点的鼠标交互**，更稳妥的是 alternate screen buffer mode：

```tsx
render(<App />, { alternateScreen: true })
```

alternate screen 会切到 **alternate screen buffer**，清出一块独立画布，鼠标坐标和 Ink 布局更容易对齐。

这个 Demo 保留 primary screen buffer mode，是为了对照说明：**省屏幕空间** 和 **鼠标命中准确** 在 Ink 里往往不能同时兼得。

### 第二部分：先打开终端鼠标上报

进入页面后，先往 `stdout` 写入终端控制序列：

```tsx
const enableMouseSequence = '\u001B[?1000h\u001B[?1006h'
const disableMouseSequence = '\u001B[?1000l\u001B[?1006l'

useEffect(() => {
  stdout.write(enableMouseSequence)

  return () => {
    stdout.write(disableMouseSequence)
  }
}, [stdout])
```

这里做两件事：

- `1000h`：开启鼠标按钮事件
- `1006h`：使用 SGR 扩展坐标格式

退出时要关掉，不然当前终端会残留鼠标上报状态。

### 第三部分：从 `stdin` 里解析鼠标事件

核心代码：

```tsx
const parseMouseEvents = (chunk: string): MouseEventInfo[] => {
  return [...chunk.matchAll(/\u001B\[<(\d+);(\d+);(\d+)([mM])/g)].map((match) => ({
    button: Number(match[1]),
    column: Number(match[2]),
    row: Number(match[3]),
    kind: match[4] === 'M' ? 'press' : 'release',
  }))
}
```

然后把它挂到 `stdin`：

```tsx
useEffect(() => {
  const handleData = (data: Buffer | string): void => {
    onData(data)
  }

  stdin.on('data', handleData)

  return () => {
    stdin.off('data', handleData)
  }
}, [stdin])
```

当鼠标左键按下时，终端会发一段 escape 数据。

我们把里面的：

- button
- column
- row
- press / release

拆出来，就拿到了终端里的点击坐标。

### 第四部分：把点击坐标跟 Ink 布局坐标对齐

当前代码用 `ref + yoga layout` 自己算绝对坐标。

`left`、`top` 先来自当前节点，再一路往上累加父容器偏移，直到 `ink-root`。

判断代码：

```tsx
const isInside = (column: number, row: number, bounds: Bounds): boolean => {
  const left = bounds.left + 1
  const right = bounds.left + bounds.width
  const top = bounds.top + 1
  const bottom = bounds.top + bounds.height

  return column >= left && column <= right && row >= top && row <= bottom
}

const getAbsoluteBounds = (element: DOMElement | null | undefined): Bounds | undefined => {
  if (!element) {
    return undefined
  }

  const layout = element.yogaNode?.getComputedLayout()

  if (!layout) {
    return undefined
  }

  let left = layout.left
  let top = layout.top
  let parentNode = element.parentNode

  while (parentNode && parentNode.nodeName !== 'ink-root') {
    const parentLayout = parentNode.yogaNode?.getComputedLayout()

    if (parentLayout) {
      left += parentLayout.left
      top += parentLayout.top
    }

    parentNode = parentNode.parentNode
  }

  return {
    left,
    top,
    width: layout.width,
    height: layout.height,
  }
}
```

命中后：

```tsx
setIsModalOpen(true)
```

然后 Ink 会重新渲染 modal。

## 注意事项

- 这个 Demo 依赖终端支持 mouse reporting，不是所有终端都行
- 如果你在 IDE 内置 terminal 里点了没反应，先换 iTerm2 / WezTerm 试
- 这里的 modal 是 Ink 重新渲染出来的终端盒子，不是浏览器浮层
- **当前是 primary screen buffer mode，鼠标点击经常会点不准**；见上文「为什么在 primary screen buffer 里会点不准」
- 如果你要验证“鼠标点链接 → 打开 modal”这条链路，建议临时改回 `render(<App />, { alternateScreen: true })`

## 中文完整讲解

这个 Demo 的关键，不是“怎么画一个框”，而是“怎么在终端里知道你点了哪里”。

浏览器里点链接很自然，因为 DOM 已经帮你处理好了：

- 元素有坐标
- 鼠标事件现成
- 点击命中判断现成

但 Ink 不是浏览器。

Ink 更像“用 React 写终端 UI”。

它擅长：

- 文本布局
- 键盘交互
- 状态切换

但“鼠标点某段文字”这件事，要你自己把底层补上。

所以这套做法分 4 步：

1. 开启终端鼠标上报  
终端默认不会把鼠标点击直接发给你的程序。要先写控制序列打开。

2. 从 `stdin` 收到 escape 数据  
你点一下，程序会收到一段类似 `\x1b[<0;40;12M` 的内容。

3. 解析出坐标  
这里能拿到列号、行号、按键类型。

4. 拿 Ink 布局结果做命中判断  
`getAbsoluteBounds()` 告诉你那段蓝字在终端里的矩形区域。  
坐标落进去 → `setIsModalOpen(true)`。  
React 状态一变，Ink 立刻重渲染，于是 modal 出现。

但当前 Demo 不用 alternate screen，所以第 4 步在 primary screen buffer 下经常对不准。  
界面能画出来，鼠标事件也能收到，只是**终端绝对坐标**和 **Ink 算出来的矩形**容易错位。

所以本质上，这不是“Ink 自带鼠标 modal”。

而是：

- Ink 负责画界面
- React 负责状态
- 终端 escape 负责鼠标输入
- 你自己负责命中检测

这个 Demo 现在只做最小闭环：

- 一段链接样文字
- 只占大约 5～6 行，不抢整屏
- 鼠标点击打开 modal（primary screen buffer 下命中不稳定）
- 点外面/点 close/按 `esc` 关闭

它更适合用来理解：

- Ink 怎么接终端鼠标事件
- primary screen buffer 和 alternate screen buffer 在鼠标交互上的取舍

如果你要把它当“可稳定点击”的模板，请改回 alternate screen buffer mode。
