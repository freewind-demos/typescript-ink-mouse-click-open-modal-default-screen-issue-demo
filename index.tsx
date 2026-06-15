import {
  Box,
  render,
  Text,
  useApp,
  useInput,
  useStdin,
  useStdout,
  useWindowSize,
  type DOMElement,
} from 'ink'
import { type FC, useEffect, useEffectEvent, useRef, useState } from 'react'

type Bounds = {
  left: number
  top: number
  width: number
  height: number
}

type MouseEventInfo = {
  button: number
  column: number
  row: number
  kind: 'press' | 'release'
}

const enableMouseSequence = '\u001B[?1000h\u001B[?1006h'
const disableMouseSequence = '\u001B[?1000l\u001B[?1006l'
const modalTitle = 'Ink mouse modal demo'
const closedAppHeight = 6
const modalContentLines = 6
const modalExtraLines = 2
const modalHeight = modalContentLines + modalExtraLines

const parseMouseEvents = (chunk: string): MouseEventInfo[] => {
  return [...chunk.matchAll(/\u001B\[<(\d+);(\d+);(\d+)([mM])/g)].map((match) => ({
    button: Number(match[1]),
    column: Number(match[2]),
    row: Number(match[3]),
    kind: match[4] === 'M' ? 'press' : 'release',
  }))
}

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

const App: FC = () => {
  const { exit } = useApp()
  const { stdin, setRawMode, isRawModeSupported } = useStdin()
  const { stdout } = useStdout()
  const { columns } = useWindowSize()
  const linkRef = useRef<DOMElement>(null!)
  const modalRef = useRef<DOMElement>(null!)
  const closeRef = useRef<DOMElement>(null!)
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false)
  const [lastAction, setLastAction] = useState<string>('用鼠标左键点中间蓝字')
  const modalWidth = Math.min(Math.max(columns - 4, 28), 56)

  useEffect(() => {
    if (!isRawModeSupported) {
      return
    }

    setRawMode(true)

    return () => {
      setRawMode(false)
    }
  }, [isRawModeSupported, setRawMode])

  useEffect(() => {
    stdout.write(enableMouseSequence)

    return () => {
      stdout.write(disableMouseSequence)
    }
  }, [stdout])

  const onData = useEffectEvent((data: Buffer | string) => {
    const text = Buffer.isBuffer(data) ? data.toString('utf8') : data
    const mouseEvents = parseMouseEvents(text)

    for (const mouseEvent of mouseEvents) {
      setLastAction(`mouse ${mouseEvent.kind} at ${mouseEvent.column},${mouseEvent.row}`)

      if (mouseEvent.kind !== 'press' || mouseEvent.button !== 0) {
        continue
      }

      const linkBounds = getAbsoluteBounds(linkRef.current)
      const modalBounds = getAbsoluteBounds(modalRef.current)
      const closeBounds = getAbsoluteBounds(closeRef.current)

      if (
        !isModalOpen &&
        linkBounds &&
        isInside(mouseEvent.column, mouseEvent.row, linkBounds)
      ) {
        setIsModalOpen(true)
        setLastAction(`open at ${mouseEvent.column},${mouseEvent.row}`)
        return
      }

      if (!isModalOpen || !modalBounds) {
        continue
      }

      if (closeBounds && isInside(mouseEvent.column, mouseEvent.row, closeBounds)) {
        setIsModalOpen(false)
        setLastAction(`close at ${mouseEvent.column},${mouseEvent.row}`)
        return
      }

      if (!isInside(mouseEvent.column, mouseEvent.row, modalBounds)) {
        setIsModalOpen(false)
        setLastAction(`mask close at ${mouseEvent.column},${mouseEvent.row}`)
      }
    }
  })

  useEffect(() => {
    const handleData = (data: Buffer | string): void => {
      onData(data)
    }

    stdin.on('data', handleData)

    return () => {
      stdin.off('data', handleData)
    }
  }, [stdin])

  useInput((input, key) => {
    if (input === 'q') {
      exit()
      return
    }

    if (key.escape && isModalOpen) {
      setIsModalOpen(false)
      setLastAction('esc close')
      return
    }

    if (key.escape) {
      exit()
    }
  })

  if (!isRawModeSupported) {
    return (
      <Box width={columns}>
        <Text color="red">当前终端不支持 raw mode</Text>
      </Box>
    )
  }

  return (
    <Box flexDirection="column" width={columns} height={isModalOpen ? modalHeight : closedAppHeight}>
      {isModalOpen ? (
        <Box
          ref={modalRef}
          width={modalWidth}
          height={modalHeight}
          flexDirection="column"
          borderStyle="round"
          borderColor="cyan"
          paddingX={2}
          paddingY={1}
        >
          <Text bold>{modalTitle}</Text>
          <Text>你点了中间那段像链接的文字。</Text>
          <Text>这是用终端鼠标 escape 解析出来的 click 事件。</Text>
          <Text dimColor>点外面关闭，或按 esc，或点下面 close。</Text>
          <Box marginTop={1} ref={closeRef} paddingX={1}>
            <Text color="blue" underline>
              close modal
            </Text>
          </Box>
          <Text dimColor>last action: {lastAction}</Text>
        </Box>
      ) : (
        <Box flexDirection="column">
          <Box ref={linkRef} paddingX={1}>
            <Text color="blue" underline>
              https://open-modal.demo
            </Text>
          </Box>
          <Text dimColor>{'mouse left click -> open modal'}</Text>
          <Text dimColor>{`last action: ${lastAction}`}</Text>
          <Text dimColor>{'q / esc -> exit'}</Text>
        </Box>
      )}
    </Box>
  )
}

render(<App />)
