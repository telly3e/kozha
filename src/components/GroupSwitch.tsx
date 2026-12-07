import { cn } from "@/lib/utils"
import { animate, m, useMotionValue, useTransform } from "framer-motion"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"

type SlotRect = {
  left: number
  right: number
  width: number
}

export default function GroupSwitch({
  tabs,
  currentTab,
  setCurrentTab,
  storageKey = "selectedGroup",
  formatLabel,
}: {
  tabs: string[]
  currentTab: string
  setCurrentTab: (tab: string) => void
  storageKey?: string
  formatLabel?: (tab: string) => string
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([])
  const slotsRef = useRef<SlotRect[]>([])
  const prevIndexRef = useRef<number>(-1)
  const initializedRef = useRef(false)
  const lastTrackWidthRef = useRef<number>(0)
  const [hasMeasured, setHasMeasured] = useState(false)

  // 稳定 key，避免 2 秒 WS 轮询产生的新 tabs 数组引用打断弹簧动画
  const tabsKey = tabs.join("\u0000")
  const activeIndex = Math.max(0, tabs.indexOf(currentTab))
  const activeIndexRef = useRef(activeIndex)
  activeIndexRef.current = activeIndex

  // 拖拽状态
  const dragStateRef = useRef<{
    pointerId: number
    startX: number
    baseLeft: number
    baseWidth: number
    dragging: boolean
  } | null>(null)
  const suppressClickRef = useRef(false)

  // Rubber Segment 双边缘弹簧：前缘快速冲出、后缘明显滞后并带轻微过冲，形成液态橡胶流动拉伸感
  const thumbLeft = useMotionValue(0)
  const thumbRight = useMotionValue(0)
  const targetWidthMv = useMotionValue(48)

  const thumbWidth = useTransform([thumbLeft, thumbRight], ([l, r]: number[]) => Math.max(24, r - l))
  // 拉伸时纵向微压扁（体积守恒），落位后回弹到 1
  const thumbScaleY = useTransform([thumbWidth, targetWidthMv], ([w, tw]: number[]) => {
    if (!tw || tw <= 0) return 1
    const stretch = Math.max(0, (w - tw) / Math.max(tw, 36))
    return Math.max(0.86, 1 - stretch * 0.09)
  })

  const measureSlots = useCallback(() => {
    const slots = tabs.map((_, index) => {
      const el = buttonRefs.current[index]
      if (!el) return { left: 0, right: 0, width: 0 }
      return {
        left: el.offsetLeft,
        right: el.offsetLeft + el.offsetWidth,
        width: el.offsetWidth,
      }
    })
    slotsRef.current = slots
    const active = slots[activeIndexRef.current]
    if (active && active.width > 0) {
      setHasMeasured(true)
    }
    return slots
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabsKey])

  const moveThumbTo = useCallback(
    (index: number, instant = false) => {
      const slots = slotsRef.current
      const target = slots[index]
      if (!target || target.width <= 0) return

      targetWidthMv.set(target.width)

      if (instant || !initializedRef.current) {
        thumbLeft.jump(target.left)
        thumbRight.jump(target.right)
        initializedRef.current = true
        prevIndexRef.current = index
        return
      }

      const prevIndex = prevIndexRef.current
      const movingRight = index >= prevIndex

      // 前缘极快冲向目标边缘，后缘延迟跟进并带弹性收尾，呈现原版 Rubber Segment 流动拉伸手感
      const leadSpring = { type: "spring" as const, stiffness: 540, damping: 28, mass: 0.65 }
      const trailSpring = { type: "spring" as const, stiffness: 210, damping: 21, mass: 1.05 }

      if (movingRight) {
        animate(thumbRight, target.right, leadSpring)
        animate(thumbLeft, target.left, trailSpring)
      } else {
        animate(thumbLeft, target.left, leadSpring)
        animate(thumbRight, target.right, trailSpring)
      }

      prevIndexRef.current = index
    },
    [targetWidthMv, thumbLeft, thumbRight],
  )

  // 仅当 activeIndex 或 tabs 实际内容变化时触发动画（不会因父组件重渲染被重置）
  useLayoutEffect(() => {
    measureSlots()
    moveThumbTo(activeIndex, !initializedRef.current)
  }, [activeIndex, tabsKey, measureSlots, moveThumbTo])

  // 仅在容器真实尺寸变化时重算位置，不把 activeIndex 放进依赖，避免刚点击就被 ResizeObserver 瞬移打断
  useEffect(() => {
    const track = trackRef.current
    if (!track || typeof ResizeObserver === "undefined") return

    lastTrackWidthRef.current = track.offsetWidth
    const observer = new ResizeObserver(() => {
      const nextWidth = track.offsetWidth
      if (nextWidth === lastTrackWidthRef.current) return
      lastTrackWidthRef.current = nextWidth
      measureSlots()
      moveThumbTo(activeIndexRef.current, true)
    })
    observer.observe(track)
    return () => observer.disconnect()
  }, [measureSlots, moveThumbTo])

  useEffect(() => {
    const container = scrollRef.current
    if (!container) return

    const onWheel = (e: WheelEvent) => {
      if (container.scrollWidth <= container.clientWidth) return
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault()
        container.scrollLeft += e.deltaY
      }
    }

    container.addEventListener("wheel", onWheel, { passive: false })
    return () => container.removeEventListener("wheel", onWheel)
  }, [tabsKey])

  useEffect(() => {
    if (!storageKey) return
    const savedTab = sessionStorage.getItem(storageKey)
    if (savedTab && tabs.includes(savedTab) && savedTab !== currentTab) {
      setCurrentTab(savedTab)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey, tabsKey])

  useEffect(() => {
    const currentBtn = buttonRefs.current[activeIndex]
    const container = scrollRef.current
    if (container && currentBtn) {
      const centeredLeft = currentBtn.offsetLeft - container.clientWidth / 2 + currentBtn.clientWidth / 2
      container.scrollTo({
        left: Math.max(0, centeredLeft),
        behavior: "smooth",
      })
    }
  }, [activeIndex, tabsKey])

  // 支持按住滑块左右拖拽切换分组
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || tabs.length <= 1) return
    const activeSlot = slotsRef.current[activeIndex]
    if (!activeSlot) return

    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      baseLeft: activeSlot.left,
      baseWidth: activeSlot.width,
      dragging: false,
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current
    if (!drag || drag.pointerId !== e.pointerId) return

    const dx = e.clientX - drag.startX
    if (!drag.dragging && Math.abs(dx) < 6) return

    if (!drag.dragging) {
      drag.dragging = true
      suppressClickRef.current = true
      e.currentTarget.setPointerCapture?.(e.pointerId)
    }

    const slots = slotsRef.current
    if (slots.length === 0) return
    const minLeft = slots[0].left
    const maxRight = slots[slots.length - 1].right

    let nextLeft = drag.baseLeft + dx
    let nextRight = nextLeft + drag.baseWidth

    // 边界橡皮筋阻尼
    if (nextLeft < minLeft) {
      const overshoot = minLeft - nextLeft
      nextLeft = minLeft - overshoot * 0.22
      nextRight = nextLeft + drag.baseWidth - overshoot * 0.08
    } else if (nextRight > maxRight) {
      const overshoot = nextRight - maxRight
      nextRight = maxRight + overshoot * 0.22
      nextLeft = nextRight - drag.baseWidth + overshoot * 0.08
    }

    thumbLeft.set(nextLeft)
    thumbRight.set(nextRight)
  }

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    dragStateRef.current = null

    if (!drag.dragging) return
    e.currentTarget.releasePointerCapture?.(e.pointerId)

    const slots = slotsRef.current
    const center = (thumbLeft.get() + thumbRight.get()) / 2
    let nearestIndex = activeIndex
    let minDist = Infinity
    slots.forEach((slot, idx) => {
      const slotCenter = (slot.left + slot.right) / 2
      const dist = Math.abs(slotCenter - center)
      if (dist < minDist) {
        minDist = dist
        nearestIndex = idx
      }
    })

    if (nearestIndex !== activeIndex && tabs[nearestIndex]) {
      setCurrentTab(tabs[nearestIndex])
    } else {
      moveThumbTo(activeIndex, false)
    }

    window.setTimeout(() => {
      suppressClickRef.current = false
    }, 0)
  }

  return (
    <div
      ref={scrollRef}
      className="z-30 flex h-9 max-w-full items-center overflow-x-auto scrollbar-hidden rounded-full border border-black/[0.06] bg-white/75 p-[3px] shadow-sm backdrop-blur-md dark:border-white/[0.08] dark:bg-stone-900/65"
    >
      <div
        ref={trackRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        className="relative flex select-none items-center gap-0.5 touch-pan-y"
      >
        {hasMeasured && (
          <m.div
            aria-hidden="true"
            style={{
              left: thumbLeft,
              width: thumbWidth,
              scaleY: thumbScaleY,
            }}
            className="pointer-events-none absolute top-0 bottom-0 z-10 rounded-full bg-white shadow-sm ring-1 ring-black/[0.05] dark:bg-stone-700/95 dark:ring-white/[0.08]"
          />
        )}
        {tabs.map((tab: string, index: number) => {
          const isActive = currentTab === tab
          const label = formatLabel ? formatLabel(tab) : tab

          return (
            <button
              type="button"
              key={tab}
              ref={(el) => {
                buttonRefs.current[index] = el
              }}
              onClick={() => {
                if (suppressClickRef.current) return
                setCurrentTab(tab)
              }}
              className={cn(
                "relative z-20 flex h-[28px] shrink-0 cursor-pointer items-center justify-center rounded-full px-3 text-[13px] font-medium transition-colors duration-200 focus-visible:outline-none",
                isActive
                  ? "text-stone-900 dark:text-white"
                  : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200",
              )}
            >
              <span className="whitespace-nowrap leading-none">{label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
