import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import { GlideSelect } from "@/components/ui/glide-select"
import { buildCpuStealChartData, fetchCpuStealHistory, isCpuStealMonitorEnabled } from "@/lib/cpu-steal-api"
import { cn, formatTime } from "@/lib/utils"
import { useQuery } from "@tanstack/react-query"
import * as React from "react"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts"

const STEAL_TIME_OPTIONS = [
  { hours: 1, label: "1h" },
  { hours: 12, label: "12h" },
  { hours: 24, label: "24h" },
  { hours: 168, label: "7d" },
  { hours: 720, label: "30d" },
]

const getStealToneClass = (value: number | null): string => {
  if (value === null) return "text-muted-foreground"
  if (value >= 15) return "text-red-500 dark:text-red-400"
  if (value >= 5) return "text-amber-500 dark:text-amber-400"
  return "text-emerald-600 dark:text-emerald-400"
}

export function CpuStealChart({ uuid }: { uuid?: string }) {
  const { t } = useTranslation()
  const [hours, setHours] = React.useState(24)
  const enabled = Boolean(uuid) && isCpuStealMonitorEnabled()

  const customBackgroundImage = (window.CustomBackgroundImage as string) !== "" ? window.CustomBackgroundImage : undefined

  React.useEffect(() => {
    setHours(24)
  }, [uuid])

  const { data } = useQuery({
    queryKey: ["cpu-steal-history", uuid, hours],
    queryFn: () => fetchCpuStealHistory(uuid!, hours),
    enabled,
    retry: false,
    staleTime: 60 * 1000,
    refetchInterval: 120 * 1000,
    refetchOnWindowFocus: false,
  })

  const { points, stats } = useMemo(
    () => buildCpuStealChartData(data?.samples ?? [], data?.intervalSeconds ?? 120),
    [data?.samples, data?.intervalSeconds],
  )

  // 未启用或未安装 cpu-steal-monitor 插件时静默隐藏，不干扰原生图表
  if (!enabled || !data?.available) {
    return null
  }

  const yAxisMax = stats.max !== null ? Math.min(100, Math.max(5, Math.ceil(stats.max * 1.25))) : 10

  const chartConfig = {
    steal: {
      label: "CPU Steal",
      color: "hsl(var(--chart-3))",
    },
  } satisfies ChartConfig

  return (
    <Card
      className={cn("mt-3", {
        "bg-card/70": customBackgroundImage,
      })}
    >
      <CardHeader className="flex flex-col gap-2 space-y-0 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <CardTitle className="text-md font-medium">{t("serverDetailChart.cpuSteal", "CPU Steal")}</CardTitle>
            <span className={cn("text-xs font-semibold tabular-nums", getStealToneClass(stats.latest))}>
              {stats.latest !== null ? `${stats.latest.toFixed(2)}%` : "--"}
            </span>
          </div>
          <CardDescription className="text-xs flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums">
            <span>
              {t("serverDetailChart.cpuStealAvg", "Avg")}: {stats.average !== null ? `${stats.average.toFixed(2)}%` : "--"}
            </span>
            <span>
              {t("serverDetailChart.cpuStealMax", "Max")}: {stats.max !== null ? `${stats.max.toFixed(2)}%` : "--"}
            </span>
            <span>
              {t("serverDetailChart.cpuStealSamples", "Samples")}: {stats.sampleCount}
            </span>
          </CardDescription>
        </div>
        <GlideSelect
          value={String(hours)}
          onValueChange={(v) => setHours(Number(v))}
          ariaLabel="CPU Steal time range"
          options={STEAL_TIME_OPTIONS.map((opt) => ({
            value: String(opt.hours),
            label: opt.label,
          }))}
          triggerContent={<span>{STEAL_TIME_OPTIONS.find((opt) => opt.hours === hours)?.label ?? `${hours}h`}</span>}
          triggerClassName="h-7 min-w-[68px] rounded-lg border border-input bg-background px-2.5 text-xs font-medium hover:bg-accent/60"
          menuClassName="min-w-[88px]"
        />
      </CardHeader>
      <CardContent className="px-4 pb-4 pt-0 sm:px-6">
        {points.length === 0 ? (
          <div className="flex h-[140px] items-center justify-center text-xs text-muted-foreground">
            {t("serverDetailChart.cpuStealNoData", "暂无 CPU Steal 采样数据（首次采样需等待 2 分钟，且 Agent 需开启远程执行）")}
          </div>
        ) : (
          <ChartContainer config={chartConfig} className="aspect-auto h-[160px] w-full">
            <AreaChart accessibilityLayer data={points} margin={{ top: 10, left: 12, right: 12 }}>
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="time"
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
              <YAxis
                tickLine={false}
                axisLine={false}
                tickMargin={10}
                domain={[0, yAxisMax]}
                tickFormatter={(value) => `${value}%`}
              />
              <ChartTooltip
                isAnimationActive={false}
                content={
                  <ChartTooltipContent
                    indicator="line"
                    labelKey="time"
                    labelFormatter={(_, payload) => {
                      const ts = payload?.[0]?.payload?.time
                      return ts ? formatTime(ts) : ""
                    }}
                    formatter={(value) => {
                      const num = value === null || value === undefined ? null : Number(value)
                      const text = num !== null && Number.isFinite(num) ? `${num.toFixed(2)}%` : "--"
                      return (
                        <div className="flex flex-1 items-center justify-between leading-none">
                          <span className="text-muted-foreground">CPU Steal</span>
                          <span className="ml-2 font-medium text-foreground tabular-nums">{text}</span>
                        </div>
                      )
                    }}
                  />
                }
              />
              <Area
                isAnimationActive={false}
                dataKey="steal"
                type="linear"
                connectNulls={false}
                fill="hsl(var(--chart-3))"
                fillOpacity={0.25}
                stroke="hsl(var(--chart-3))"
                strokeWidth={1.5}
              />
            </AreaChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}
