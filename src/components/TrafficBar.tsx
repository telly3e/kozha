import { formatBytes } from "@/lib/format"
import dayjs from "dayjs"
import { useEffect, useRef, useState } from "react"

interface TrafficBarProps {
  used: number
  limit: number
  expiredAt: string
  limitType: string
  cycleMode?: string
  cycleStart?: string
  cycleEnd?: string
  calibrated?: boolean
}

function calcResetDaysFromExpiredAt(expiredAt: string): string {
  if (!expiredAt || expiredAt.startsWith("0000")) return "N/A"
  try {
    const day = new Date(expiredAt).getDate()
    if (!Number.isFinite(day)) return "N/A"
    const now = new Date()
    const reset = new Date(now.getFullYear(), now.getMonth(), day)
    if (reset <= now) reset.setMonth(reset.getMonth() + 1)
    return Math.ceil((reset.getTime() - now.getTime()) / 86400000) + "日"
  } catch {
    return "N/A"
  }
}

function calcResetInfo(expiredAt: string, cycleMode?: string, cycleEnd?: string): string {
  // Komari 1.7.0+: 优先使用后端 trafficledger 提供的精确周期结束时间
  if (cycleEnd && !cycleEnd.startsWith("0000")) {
    const endMs = Date.parse(cycleEnd)
    if (Number.isFinite(endMs)) {
      const diffMs = endMs - Date.now()
      if (diffMs <= 0) return "即将重置"
      if (diffMs < 3600000) return "<1小时"
      if (diffMs < 86400000) return Math.ceil(diffMs / 3600000) + "小时"
      return Math.ceil(diffMs / 86400000) + "日"
    }
  }

  if (cycleMode === "manual") {
    return "手动"
  }

  // agent 模式或旧版 Komari (< 1.7.0) 回退到按到期日推算
  return calcResetDaysFromExpiredAt(expiredAt)
}

function getCycleModeLabel(cycleMode?: string): string {
  switch (cycleMode) {
    case "monthly":
      return "按月统计"
    case "fixed_days":
      return "固定周期"
    case "manual":
      return "手动周期"
    case "agent":
      return "Agent 上报"
    default:
      return ""
  }
}

function formatCycleDate(iso?: string): string {
  if (!iso || iso.startsWith("0000")) return ""
  const parsed = dayjs(iso)
  return parsed.isValid() ? parsed.format("YYYY-MM-DD HH:mm") : ""
}

function buildTrafficTooltip(cycleMode?: string, cycleStart?: string, cycleEnd?: string, calibrated?: boolean): string | undefined {
  const parts: string[] = []
  const modeLabel = getCycleModeLabel(cycleMode)
  if (modeLabel) parts.push(`统计方式: ${modeLabel}`)

  const startStr = formatCycleDate(cycleStart)
  const endStr = formatCycleDate(cycleEnd)
  if (startStr && endStr) {
    parts.push(`周期: ${startStr} ~ ${endStr}`)
  } else if (startStr) {
    parts.push(`周期起点: ${startStr}`)
  } else if (endStr) {
    parts.push(`重置时间: ${endStr}`)
  }

  if (calibrated) parts.push("已手动校准流量")
  return parts.length > 0 ? parts.join(" · ") : undefined
}

function getTypeLabel(type: string): string {
  switch (type) {
    case "max":
      return "较大值"
    case "min":
      return "较小值"
    case "up":
      return "单向(上行)"
    case "down":
      return "单向(下行)"
    default:
      return "双向"
  }
}

function getColor(percent: number): string {
  const clamped = Math.min(100, Math.max(0, percent))
  return `hsl(${(100 - clamped) * 1.4}, 70%, 50%)`
}

export default function TrafficBar({ used, limit, expiredAt, limitType, cycleMode, cycleStart, cycleEnd, calibrated }: TrafficBarProps) {
  const [infoIndex, setInfoIndex] = useState(0)
  const [fading, setFading] = useState(false)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const win = window as unknown as Record<string, unknown>
  const showPercent = win.TrafficBarShowPercent !== false
  const showResetDay = win.TrafficBarShowResetDay !== false
  const showBillingMode = win.TrafficBarShowBillingMode !== false

  const rawPercent = limit > 0 ? Math.max(0, (used / limit) * 100) : 0
  const barPercent = Math.min(100, rawPercent)
  const percentStr = rawPercent.toFixed(2)
  const usedFormatted = formatBytes(used)
  const limitFormatted = formatBytes(limit)
  const resetInfo = calcResetInfo(expiredAt, cycleMode, cycleEnd)
  const tooltip = buildTrafficTooltip(cycleMode, cycleStart, cycleEnd, calibrated)

  // 根据设置构建要显示的信息项
  const infoItems: string[] = []
  if (showPercent) infoItems.push(`${percentStr}%`)
  if (showResetDay) infoItems.push(`流量重置: ${resetInfo}`)
  if (showBillingMode) infoItems.push(`计费: ${getTypeLabel(limitType)}`)

  const shouldCycle = infoItems.length > 1

  useEffect(() => {
    if (!shouldCycle) {
      if (timerRef.current) clearInterval(timerRef.current)
      timerRef.current = null
      return
    }
    timerRef.current = setInterval(() => {
      setFading(true)
      setTimeout(() => {
        setInfoIndex((prev) => (prev + 1) % infoItems.length)
        setFading(false)
      }, 500)
    }, 3000)
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [shouldCycle, infoItems.length])

  if (limit <= 0) return null

  return (
    <div className="space-y-1.5 w-full" title={tooltip}>
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-baseline gap-1 min-w-0">
          <span className="text-[10px] font-medium text-neutral-800 dark:text-neutral-200">{usedFormatted}</span>
          <span className="text-[10px] text-neutral-500 dark:text-neutral-400">/ {limitFormatted}</span>
          {calibrated && (
            <span className="rounded bg-amber-500/15 px-1 py-px text-[9px] font-medium leading-tight text-amber-700 dark:text-amber-300">
              已校准
            </span>
          )}
        </div>
        {infoItems.length > 0 &&
          (shouldCycle ? (
            <div
              className="text-[10px] font-medium text-neutral-600 dark:text-neutral-300 transition-opacity duration-500 shrink-0"
              style={{ opacity: fading ? 0 : 1 }}
            >
              {infoItems[infoIndex % infoItems.length]}
            </div>
          ) : (
            <span className="text-[10px] font-medium text-neutral-600 dark:text-neutral-300 shrink-0">{infoItems[0]}</span>
          ))}
      </div>
      <div className="relative h-1.5 w-full">
        <div className="absolute inset-0 bg-neutral-100 dark:bg-neutral-800 rounded-full" />
        <div
          className="absolute inset-0 rounded-full transition-all duration-300"
          style={{
            width: `${barPercent.toFixed(2)}%`,
            backgroundColor: getColor(barPercent),
          }}
        />
      </div>
    </div>
  )
}
