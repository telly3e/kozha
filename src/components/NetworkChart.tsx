"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartConfig, ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { useGuestPrivacy } from "@/hooks/use-guest-privacy"
import { fetchMonitor, fetchPingRetentionHours } from "@/lib/nezha-api"
import { cn, formatTime } from "@/lib/utils"
import { MonitorResponse, NezhaMonitor, ServerMonitorChart } from "@/types/nezha-api"
import { useQuery } from "@tanstack/react-query"
import * as React from "react"
import { useCallback, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { Area, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from "recharts"

import NetworkChartLoading from "./NetworkChartLoading"
import { GlideSelect } from "./ui/glide-select"
import { Label } from "./ui/label"
import { Switch } from "./ui/switch"

interface ResultItem {
  created_at: number
  [key: string]: number | null
}

/**
 * Helper method to calculate packet loss from delay data
 */
const calculatePacketLoss = (delays: Array<number | null | undefined>): number[] => {
  if (!delays || delays.length === 0) return []

  const packetLossRates: number[] = []
  const windowSize = Math.min(10, Math.max(3, Math.floor(delays.length / 10)))
  const timeoutThreshold = 3000
  const extremeDelayThreshold = 10000

  for (let i = 0; i < delays.length; i++) {
    const currentDelay = delays[i]
    let lossRate = 0

    if (currentDelay === 0 || currentDelay === null || currentDelay === undefined) {
      lossRate = 100
    } else if (currentDelay >= extremeDelayThreshold) {
      lossRate = Math.min(95, 60 + (currentDelay - extremeDelayThreshold) / 1000)
    } else if (currentDelay >= timeoutThreshold) {
      lossRate = Math.min(50, (currentDelay - timeoutThreshold) / 200)
    } else {
      const start = Math.max(0, i - Math.floor(windowSize / 2))
      const end = Math.min(delays.length, i + Math.ceil(windowSize / 2))
      const windowDelays = delays.slice(start, end).filter((d): d is number => typeof d === "number" && d > 0)

      if (windowDelays.length > 2) {
        const mean = windowDelays.reduce((sum, d) => sum + d, 0) / windowDelays.length
        const variance = windowDelays.reduce((sum, d) => sum + (d - mean) ** 2, 0) / windowDelays.length
        const standardDeviation = Math.sqrt(variance)
        const coefficientOfVariation = standardDeviation / mean

        if (coefficientOfVariation > 0.8) {
          lossRate = Math.min(25, coefficientOfVariation * 15)
        } else if (coefficientOfVariation > 0.5) {
          lossRate = Math.min(10, coefficientOfVariation * 8)
        } else if (coefficientOfVariation > 0.3) {
          lossRate = Math.min(5, coefficientOfVariation * 5)
        }

        if (currentDelay > mean * 2.5) {
          lossRate += Math.min(15, (currentDelay / mean - 2.5) * 10)
        }
      }
    }

    if (i > 0) {
      const alpha = 0.3
      lossRate = alpha * lossRate + (1 - alpha) * packetLossRates[i - 1]
    }

    packetLossRates.push(Math.max(0, Math.min(100, lossRate)))
  }

  return packetLossRates.map((rate) => Number(rate.toFixed(2)))
}

type TimeOption = {
  hours: number
  label: string
}

const BASE_TIME_OPTIONS: TimeOption[] = [
  { hours: 1, label: "1h" },
  { hours: 12, label: "12h" },
  { hours: 24, label: "24h" },
  { hours: 72, label: "3d" },
  { hours: 168, label: "7d" },
  { hours: 720, label: "30d" },
]

const calculateWeightedAverageDelay = (
  points: Array<{ avg_delay: number | null; packet_loss?: number | null; sample_count?: number | null }>,
): number | null => {
  let weightedDelay = 0
  let sampleCount = 0

  for (const point of points) {
    if (typeof point.avg_delay !== "number" || !Number.isFinite(point.avg_delay)) continue

    const hasSampleCount = typeof point.sample_count === "number" && Number.isFinite(point.sample_count) && point.sample_count > 0
    if (hasSampleCount) {
      // 按成功探测数 (count * (1 - loss)) 加权，与 Komari 1.7.0 后端 ValidCount 口径一致
      const lossRatio =
        typeof point.packet_loss === "number" && Number.isFinite(point.packet_loss)
          ? Math.min(1, Math.max(0, point.packet_loss / 100))
          : 0
      const validCount = (point.sample_count as number) * (1 - lossRatio)
      if (validCount <= 0) continue
      weightedDelay += point.avg_delay * validCount
      sampleCount += validCount
    } else {
      weightedDelay += point.avg_delay
      sampleCount += 1
    }
  }

  return sampleCount > 0 ? weightedDelay / sampleCount : null
}

const formatRetentionLabel = (hours: number): string => {
  if (hours % 24 === 0) return `${hours / 24}d`
  if (hours > 24) return `${Math.floor(hours / 24)}d${hours % 24}h`
  return `${hours}h`
}

const buildTimeOptions = (retentionHours?: number | null): TimeOption[] => {
  if (retentionHours === 0) return [BASE_TIME_OPTIONS[0]]
  if (retentionHours === null || retentionHours === undefined) return BASE_TIME_OPTIONS

  const retention = Number(retentionHours)
  if (!Number.isFinite(retention) || retention < 0) return BASE_TIME_OPTIONS

  const maxHours = Math.max(1, Math.floor(retention))
  const options = BASE_TIME_OPTIONS.filter((option) => option.hours <= maxHours)
  if (!options.some((option) => option.hours === maxHours)) {
    options.push({ hours: maxHours, label: formatRetentionLabel(maxHours) })
  }

  return options.sort((a, b) => a.hours - b.hours)
}

export function NetworkChart({
  server_id,
  show,
  onAvailabilityChange,
}: {
  server_id: number
  show: boolean
  onAvailabilityChange?: (hasData: boolean) => void
}) {
  const { t } = useTranslation()
  const { getDisplayName } = useGuestPrivacy()
  const [hours, setHours] = React.useState(24)
  const { data: pingRetentionHours } = useQuery({
    queryKey: ["ping-retention-hours"],
    queryFn: fetchPingRetentionHours,
    enabled: show,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  })
  const timeOptions = useMemo(() => buildTimeOptions(pingRetentionHours), [pingRetentionHours])
  const queryHours = hours

  const { data: fetchedMonitorData } = useQuery({
    queryKey: ["monitor", server_id, queryHours],
    queryFn: () => fetchMonitor(server_id, queryHours),
    enabled: show,
    staleTime: 60000,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
    refetchInterval: 60000,
  })

  React.useEffect(() => {
    setHours(24)
  }, [server_id])

  React.useEffect(() => {
    const availableHours = timeOptions.map((option) => option.hours)
    if (availableHours.includes(hours)) return

    const nextHours = availableHours.includes(24) ? 24 : Math.max(...availableHours)
    setHours(nextHours)
  }, [hours, timeOptions])

  const monitorData = useMemo(() => (fetchedMonitorData ? filterMonitorData(fetchedMonitorData, hours) : null), [fetchedMonitorData, hours])
  const hasMonitorData = fetchedMonitorData?.success ? Boolean(fetchedMonitorData.data?.length) : undefined

  React.useEffect(() => {
    if (hasMonitorData !== undefined) {
      onAvailabilityChange?.(hasMonitorData)
    }
  }, [hasMonitorData, onAvailabilityChange])

  if (!monitorData) return <NetworkChartLoading />

  if (monitorData?.success && (!monitorData.data || monitorData.data.length === 0)) {
    return (
      <div className="flex flex-col items-center justify-center py-16">
        <p className="text-sm font-medium text-muted-foreground">{t("monitor.noData", "该服务器未配置延迟检测")}</p>
      </div>
    )
  }

  const transformedData = transformData(monitorData.data)

  const formattedData = formatData(monitorData.data)

  const chartDataKey = Object.keys(transformedData)

  const initChartConfig = {
    avg_delay: {
      label: t("monitor.avgDelay"),
    },
    ...chartDataKey.reduce((acc, key) => {
      acc[key] = {
        label: key,
      }
      return acc
    }, {} as ChartConfig),
  } satisfies ChartConfig

  return (
    <NetworkChartClient
      chartDataKey={chartDataKey}
      chartConfig={initChartConfig}
      chartData={transformedData}
      serverName={getDisplayName({ id: server_id, name: monitorData.data[0].server_name })}
      formattedData={formattedData}
      hours={hours}
      timeOptions={timeOptions}
      onHoursChange={setHours}
    />
  )
}

export const NetworkChartClient = React.memo(function NetworkChart({
  chartDataKey,
  chartConfig,
  chartData,
  serverName,
  formattedData,
  hours,
  timeOptions,
  onHoursChange,
}: {
  chartDataKey: string[]
  chartConfig: ChartConfig
  chartData: ServerMonitorChart
  serverName: string
  formattedData: ResultItem[]
  hours: number
  timeOptions: TimeOption[]
  onHoursChange: (hours: number) => void
}) {
  const { t } = useTranslation()

  const customBackgroundImage = (window.CustomBackgroundImage as string) !== "" ? window.CustomBackgroundImage : undefined

  const forcePeakCutEnabled = (window.ForcePeakCutEnabled as boolean) ?? false

  // Change from string to string array for multi-selection
  const [activeCharts, setActiveCharts] = React.useState<string[]>([])
  const [hiddenCharts, setHiddenCharts] = React.useState<Set<string>>(new Set())
  const [isPeakEnabled, setIsPeakEnabled] = React.useState(forcePeakCutEnabled)

  // Function to clear all selected charts
  const clearAllSelections = useCallback(() => {
    setActiveCharts([])
    setHiddenCharts(new Set())
  }, [])

  const handleLegendClick = useCallback((dataKey: string) => {
    setHiddenCharts((prev) => {
      const next = new Set(prev)
      if (next.has(dataKey)) {
        next.delete(dataKey)
      } else {
        next.add(dataKey)
      }
      return next
    })
  }, [])

  // Updated to handle multiple selections
  const handleButtonClick = useCallback((chart: string) => {
    setHiddenCharts(new Set())
    setActiveCharts((prev) => {
      // If chart is already selected, remove it
      if (prev.includes(chart)) {
        return prev.filter((c) => c !== chart)
      }
      // Otherwise, add it to selected charts
      return [...prev, chart]
    })
  }, [])

  const getColorByIndex = useCallback(
    (chart: string) => {
      const index = chartDataKey.indexOf(chart)
      return `hsl(var(--chart-${(index % 10) + 1}))`
    },
    [chartDataKey],
  )

  const chartButtons = useMemo(
    () =>
      chartDataKey.map((key) => {
        const monitorData = chartData[key]
        const averageDelay = calculateWeightedAverageDelay(monitorData)

        // Metric API 的 packet_loss 是按采样桶聚合的，使用桶内样本数加权。
        const packetLossStats = monitorData.reduce(
          (stats, item) => {
            if (typeof item.packet_loss !== "number") return stats
            const weight = typeof item.sample_count === "number" && item.sample_count > 0 ? item.sample_count : 1
            return {
              weightedLoss: stats.weightedLoss + item.packet_loss * weight,
              weight: stats.weight + weight,
            }
          },
          { weightedLoss: 0, weight: 0 },
        )
        const avgPacketLoss = packetLossStats.weight > 0 ? packetLossStats.weightedLoss / packetLossStats.weight : null

        return (
          <button
            key={key}
            data-active={activeCharts.includes(key)}
            className={`relative z-30 flex cursor-pointer grow basis-0 flex-col justify-center gap-1 border-b border-neutral-200 dark:border-neutral-800 px-6 py-4 text-left transition-colors hover:bg-stone-900/[0.04] dark:hover:bg-white/[0.06] data-[active=true]:bg-stone-900/[0.09] dark:data-[active=true]:bg-white/[0.12] data-[active=true]:shadow-[inset_0_-2px_0_0_hsl(var(--foreground))] sm:border-l sm:border-t-0 sm:px-6`}
            onClick={() => handleButtonClick(key)}
          >
            <span className="whitespace-nowrap text-xs text-muted-foreground">{key}</span>
            <div className="flex flex-col gap-0.5">
              <span className="text-md font-bold leading-none sm:text-lg">{typeof averageDelay === "number" ? `${averageDelay.toFixed(2)}ms` : "--"}</span>
              {avgPacketLoss !== null && <span className="text-xs text-muted-foreground">{avgPacketLoss.toFixed(2)}% avg loss</span>}
            </div>
          </button>
        )
      }),
    [chartDataKey, activeCharts, chartData, handleButtonClick],
  )

  const chartElements = useMemo(() => {
    const elements = []

    // If exactly one chart is selected, show delay line and packet loss area
    if (activeCharts.length === 1) {
      const chart = activeCharts[0]
      elements.push(
        <Area
          key="packet-loss-area"
          isAnimationActive={false}
          dataKey="packet_loss"
          stroke="none"
          fill="hsl(45, 100%, 60%)"
          fillOpacity={0.3}
          yAxisId="packet-loss"
          connectNulls={false}
        />,
        <Line
          key="delay-line"
          isAnimationActive={false}
          strokeWidth={1}
          type="linear"
          dot={false}
          dataKey="avg_delay"
          name={t("monitor.avgDelay", "Avg Delay")}
          stroke={getColorByIndex(chart)}
          yAxisId="delay"
          connectNulls={false}
        />,
      )
    } else if (activeCharts.length > 1) {
      // Multiple charts selected - show only delay lines for selected monitors
      elements.push(
        ...activeCharts.map((chart) => (
          <Line
            key={chart}
            isAnimationActive={false}
            strokeWidth={1}
            type="linear"
            dot={false}
            dataKey={(item: ResultItem) => item[chart]}
            stroke={getColorByIndex(chart)}
            name={chart}
            connectNulls={false}
            yAxisId="delay"
            hide={hiddenCharts.has(chart)}
          />
        )),
      )
    } else {
      // No selection - show all charts (default view)
      elements.push(
        ...chartDataKey.map((key) => (
          <Line
            key={key}
            isAnimationActive={false}
            strokeWidth={1}
            type="linear"
            dot={false}
            dataKey={(item: ResultItem) => item[key]}
            stroke={getColorByIndex(key)}
            name={key}
            connectNulls={false}
            yAxisId="delay"
            hide={hiddenCharts.has(key)}
          />
        )),
      )
    }

    return elements
  }, [activeCharts, chartDataKey, getColorByIndex, hiddenCharts])

  const processedData = useMemo(() => {
    // Special handling for single chart selection
    let baseData = formattedData
    if (activeCharts.length === 1) {
      const selectedChart = activeCharts[0]
      baseData = chartData[selectedChart].map((item) => ({
        created_at: item.created_at,
        avg_delay: item.avg_delay,
        packet_loss: item.packet_loss ?? null,
      }))
    }

    if (!isPeakEnabled) {
      return baseData
    }

    // For peak cutting, use the base data
    const data = baseData

    const windowSize = 11 // 增加窗口大小以获取更好的统计效果
    const alpha = 0.3 // EWMA平滑因子

    // 辅助函数：计算中位数
    const getMedian = (arr: number[]) => {
      const sorted = [...arr].sort((a, b) => a - b)
      const mid = Math.floor(sorted.length / 2)
      return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
    }

    // 辅助函数：异常值处理
    const processValues = (values: number[]) => {
      if (values.length === 0) return null

      const median = getMedian(values)
      const deviations = values.map((v) => Math.abs(v - median))
      const medianDeviation = getMedian(deviations) * 1.4826 // MAD估计器

      // 使用中位数绝对偏差(MAD)进行异常值检测
      const validValues = values.filter(
        (v) =>
          Math.abs(v - median) <= 3 * medianDeviation && // 更严格的异常值判定
          v <= median * 3, // 限制最大值不超过中位数的3倍
      )

      if (validValues.length === 0) return median // 如果没有有效值，返回中位数

      // 计算EWMA
      let ewma = validValues[0]
      for (let i = 1; i < validValues.length; i++) {
        ewma = alpha * validValues[i] + (1 - alpha) * ewma
      }

      return ewma
    }

    // 初始化EWMA历史值
    const ewmaHistory: { [key: string]: number } = {}

    return data.map((point, index) => {
      if (index < windowSize - 1) return point

      const window = data.slice(index - windowSize + 1, index + 1)
      const smoothed = { ...point } as ResultItem

      // Special handling for single chart selection
      if (activeCharts.length === 1) {
        if (point.avg_delay === null || point.avg_delay === undefined) {
          delete ewmaHistory.avg_delay
          return smoothed
        }

        // Process avg_delay for single chart
        const values = window.map((w) => w.avg_delay as number).filter((v) => v !== undefined && v !== null)

        if (values.length > 0) {
          const processed = processValues(values)
          if (processed !== null) {
            if (ewmaHistory.avg_delay === undefined) {
              ewmaHistory.avg_delay = processed
            } else {
              ewmaHistory.avg_delay = alpha * processed + (1 - alpha) * ewmaHistory.avg_delay
            }
            smoothed.avg_delay = ewmaHistory.avg_delay
          }
        }
      } else {
        // Process all chart keys or just the selected ones
        const keysToProcess = activeCharts.length > 0 ? activeCharts : chartDataKey

        keysToProcess.forEach((key) => {
          if (point[key] === null || point[key] === undefined) {
            delete ewmaHistory[key]
            return
          }

          const values = window.map((w) => w[key]).filter((v) => v !== undefined && v !== null) as number[]

          if (values.length > 0) {
            const processed = processValues(values)
            if (processed !== null) {
              // Apply EWMA smoothing
              if (ewmaHistory[key] === undefined) {
                ewmaHistory[key] = processed
              } else {
                ewmaHistory[key] = alpha * processed + (1 - alpha) * ewmaHistory[key]
              }
              smoothed[key] = ewmaHistory[key]
            }
          }
        })
      }

      return smoothed
    })
  }, [isPeakEnabled, activeCharts, formattedData, chartData, chartDataKey])

  return (
    <Card
      className={cn({
        "bg-card/70": customBackgroundImage,
      })}
    >
      <CardHeader className="flex flex-col items-stretch space-y-0 p-0 sm:flex-row">
        <div className="flex flex-none flex-col justify-center gap-1 border-b px-6 py-4">
          <CardTitle className="flex flex-none items-center gap-0.5 text-md">{serverName}</CardTitle>
          <CardDescription className="text-xs">
            {chartDataKey.length} {t("monitor.monitorCount")}
          </CardDescription>
          <div className="flex items-center mt-0.5 space-x-3">
            <GlideSelect
              value={String(hours)}
              onValueChange={(v) => onHoursChange(Number(v))}
              ariaLabel="Time range"
              options={timeOptions.map((opt) => ({
                value: String(opt.hours),
                label: opt.label,
              }))}
              triggerContent={<span>{timeOptions.find((opt) => opt.hours === hours)?.label ?? `${hours}h`}</span>}
              triggerClassName="h-7 min-w-[68px] rounded-lg border border-input bg-background px-2.5 text-xs font-medium hover:bg-accent/60"
              menuClassName="min-w-[88px]"
            />
            <div className="flex items-center space-x-2">
              <Switch id="Peak" checked={isPeakEnabled} onCheckedChange={setIsPeakEnabled} />
              <Label className="text-xs" htmlFor="Peak">
                Peak cut
              </Label>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap w-full">{chartButtons}</div>
      </CardHeader>
      <CardContent className="pr-2 pl-0 py-4 sm:pt-6 sm:pb-6 sm:pr-6 sm:pl-2">
        <div className="relative">
          {activeCharts.length > 0 && (
            <button
              className="absolute -top-2 right-1 z-10 text-xs px-2 py-1 bg-stone-100/80 dark:bg-stone-800/80 backdrop-blur-sm rounded-[5px] text-muted-foreground hover:text-foreground transition-colors"
              onClick={clearAllSelections}
            >
              {t("monitor.clearSelections", "Clear")} ({activeCharts.length})
            </button>
          )}
          <ChartContainer config={chartConfig} className="aspect-auto h-[250px] w-full">
            <ComposedChart accessibilityLayer data={processedData} margin={{ left: 12, right: 12 }}>
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="created_at"
                type="number"
                scale="time"
                domain={["dataMin", "dataMax"]}
                tickLine={true}
                tickSize={3}
                axisLine={false}
                tickMargin={8}
                minTickGap={60}
                tickCount={7}
                tickFormatter={(value) => {
                  const date = new Date(value)
                  const pad = (n: number) => String(n).padStart(2, "0")
                  if (hours > 24) {
                    return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
                  }
                  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
                }}
              />
              <YAxis yAxisId="delay" tickLine={false} axisLine={false} tickMargin={15} minTickGap={20} tickFormatter={(value) => `${value}ms`} />
              {activeCharts.length === 1 && (
                <YAxis
                  yAxisId="packet-loss"
                  orientation="right"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={15}
                  minTickGap={20}
                  tickFormatter={(value) => `${value}%`}
                />
              )}
              <ChartTooltip
                isAnimationActive={false}
                content={
                  <ChartTooltipContent
                    indicator={"line"}
                    labelKey="created_at"
                    labelFormatter={(_, payload) => {
                      const ts = payload?.[0]?.payload?.created_at
                      return ts ? formatTime(ts) : ""
                    }}
                    formatter={(value, name) => {
                      let formattedValue: string
                      let label: string
                      const numericValue = value === null || value === undefined ? null : Number(value)
                      const formattedNumber = numericValue !== null && Number.isFinite(numericValue) ? numericValue.toFixed(2) : "--"

                      if (name === "packet_loss") {
                        formattedValue = formattedNumber === "--" ? "--" : `${formattedNumber}%`
                        label = t("monitor.packetLoss", "Packet Loss")
                      } else if (name === "avg_delay") {
                        formattedValue = formattedNumber === "--" ? "--" : `${formattedNumber}ms`
                        label = t("monitor.avgDelay", "Avg Delay")
                      } else {
                        // For monitor names (in multi-chart view) - delay data
                        formattedValue = formattedNumber === "--" ? "--" : `${formattedNumber}ms`
                        label = name as string
                      }

                      return (
                        <div className="flex flex-1 items-center justify-between leading-none">
                          <span className="text-muted-foreground">{label}</span>
                          <span className="ml-2 font-medium text-foreground tabular-nums">{formattedValue}</span>
                        </div>
                      )
                    }}
                  />
                }
              />
              {activeCharts.length !== 1 && <ChartLegend content={<ChartLegendContent hiddenKeys={hiddenCharts} onClickLegend={handleLegendClick} />} />}
              {chartElements}
            </ComposedChart>
          </ChartContainer>
        </div>
      </CardContent>
    </Card>
  )
})

const transformData = (data: NezhaMonitor[]) => {
  const monitorData: ServerMonitorChart = {}

  data.forEach((item) => {
    const monitorName = item.monitor_name

    if (!monitorData[monitorName]) {
      monitorData[monitorName] = []
    }

    // Calculate packet loss from delay data if not provided
    const packetLoss = item.packet_loss || calculatePacketLoss(item.avg_delay)

    for (let i = 0; i < item.created_at.length; i++) {
      monitorData[monitorName].push({
        created_at: item.created_at[i],
        avg_delay: item.avg_delay[i],
        packet_loss: packetLoss[i],
        sample_count: item.sample_count?.[i],
      })
    }
  })

  return monitorData
}

const filterMonitorData = (monitorData: MonitorResponse, hours: number): MonitorResponse => {
  const cutoff = Date.now() - hours * 60 * 60 * 1000

  return {
    ...monitorData,
    data: monitorData.data
      .map((item) => {
        const created_at: number[] = []
        const avg_delay: Array<number | null> = []
        const packet_loss: Array<number | null> | undefined = item.packet_loss ? [] : undefined
        const sample_count: Array<number | null> | undefined = item.sample_count ? [] : undefined

        item.created_at.forEach((time, index) => {
          if (time < cutoff) return

          created_at.push(time)
          avg_delay.push(item.avg_delay[index])
          packet_loss?.push(item.packet_loss?.[index] ?? null)
          sample_count?.push(item.sample_count?.[index] ?? null)
        })

        return {
          ...item,
          created_at,
          avg_delay,
          packet_loss,
          sample_count,
        }
      })
      .filter((item) => item.created_at.length > 0),
  }
}

const formatData = (rawData: NezhaMonitor[]) => {
  const result: { [time: number]: ResultItem } = {}

  const allTimes = new Set<number>()
  rawData.forEach((item) => {
    item.created_at.forEach((time) => allTimes.add(time))
  })

  const allTimeArray = Array.from(allTimes).sort((a, b) => a - b)

  rawData.forEach((item) => {
    const { monitor_name, created_at, avg_delay } = item

    // Calculate packet loss if not provided
    const packetLoss = item.packet_loss || calculatePacketLoss(avg_delay)
    const valuesByTime = new Map<number, { delay: number | null; packetLoss: number | null }>()

    created_at.forEach((time, index) => {
      valuesByTime.set(time, {
        delay: avg_delay[index],
        packetLoss: packetLoss[index] ?? null,
      })
    })

    allTimeArray.forEach((time) => {
      if (!result[time]) {
        result[time] = { created_at: time }
      }

      const value = valuesByTime.get(time)
      result[time][monitor_name] = value?.delay ?? null
      // Add packet loss data if available
      if (packetLoss) {
        result[time][`${monitor_name}_packet_loss`] = value?.packetLoss ?? null
      }
    })
  })

  return Object.values(result).sort((a, b) => a.created_at - b.created_at)
}
