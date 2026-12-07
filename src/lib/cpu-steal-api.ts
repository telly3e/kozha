export interface CpuStealSample {
  from: number
  time: number
  value: number
}

export interface CpuStealHistoryResult {
  available: boolean
  intervalSeconds: number
  samples: CpuStealSample[]
}

export interface CpuStealChartPoint {
  time: number
  from: number | null
  steal: number | null
}

export interface CpuStealStats {
  latest: number | null
  average: number | null
  max: number | null
  sampleCount: number
}

const PLUGIN_API_PREFIX = "/api/plugin/cpu-steal-monitor/v1"

// 记录当前页面周期内插件是否返回 404，避免对未安装插件的站点反复请求
let pluginUnavailableUntil = 0
const UNAVAILABLE_COOLDOWN_MS = 5 * 60 * 1000

export const isCpuStealMonitorEnabled = (): boolean => {
  if (typeof window === "undefined") return true
  const setting = (window as unknown as Record<string, unknown>).EnableCpuStealMonitor
  return setting !== false
}

export const fetchCpuStealHistory = async (uuid: string, hours: number): Promise<CpuStealHistoryResult> => {
  if (!uuid || !isCpuStealMonitorEnabled()) {
    return { available: false, intervalSeconds: 120, samples: [] }
  }

  if (Date.now() < pluginUnavailableUntil) {
    return { available: false, intervalSeconds: 120, samples: [] }
  }

  const to = Date.now()
  const clampedHours = Math.max(1, Math.min(90 * 24, Math.floor(hours)))
  const from = to - clampedHours * 60 * 60 * 1000
  const url = `${PLUGIN_API_PREFIX}/history?uuid=${encodeURIComponent(uuid)}&from=${from}&to=${to}`

  try {
    const response = await fetch(url, {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    })

    if (response.status === 404) {
      pluginUnavailableUntil = Date.now() + UNAVAILABLE_COOLDOWN_MS
      return { available: false, intervalSeconds: 120, samples: [] }
    }

    if (!response.ok) {
      // 403/503 等情况按规范不可将缺失误判为 0%
      return { available: false, intervalSeconds: 120, samples: [] }
    }

    const contentType = response.headers.get("content-type") || ""
    if (!contentType.includes("application/json")) {
      pluginUnavailableUntil = Date.now() + UNAVAILABLE_COOLDOWN_MS
      return { available: false, intervalSeconds: 120, samples: [] }
    }

    const raw: any = await response.json()
    const payload = raw?.data && typeof raw.data === "object" ? raw.data : raw
    if (!payload || !Array.isArray(payload.samples)) {
      return { available: false, intervalSeconds: 120, samples: [] }
    }

    const intervalSeconds =
      typeof payload.intervalSeconds === "number" && Number.isFinite(payload.intervalSeconds) && payload.intervalSeconds > 0
        ? payload.intervalSeconds
        : 120

    const samples: CpuStealSample[] = payload.samples
      .map((item: any) => ({
        from: Number(item?.from),
        time: Number(item?.time),
        value: Number(item?.value),
      }))
      .filter(
        (item: CpuStealSample) =>
          Number.isFinite(item.from) &&
          Number.isFinite(item.time) &&
          Number.isFinite(item.value) &&
          item.value >= 0 &&
          item.value <= 100,
      )
      .sort((a: CpuStealSample, b: CpuStealSample) => a.time - b.time)

    return {
      available: true,
      intervalSeconds,
      samples,
    }
  } catch {
    return { available: false, intervalSeconds: 120, samples: [] }
  }
}

export const buildCpuStealChartData = (
  samples: CpuStealSample[],
  intervalSeconds = 120,
): { points: CpuStealChartPoint[]; stats: CpuStealStats } => {
  if (samples.length === 0) {
    return {
      points: [],
      stats: { latest: null, average: null, max: null, sampleCount: 0 },
    }
  }

  // 插件契约：采样间隔超过 180 秒或断连/重启形成未知区间，禁止补零或插值，需插入 null 断点
  const gapThresholdMs = Math.max(intervalSeconds * 1000 * 1.5, 180_000)
  const points: CpuStealChartPoint[] = []

  let weightedSum = 0
  let totalDuration = 0
  let maxValue = -Infinity

  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i]
    if (i > 0) {
      const prev = samples[i - 1]
      const gap = sample.from - prev.time
      if (gap > gapThresholdMs) {
        points.push({
          time: Math.round(prev.time + gap / 2),
          from: null,
          steal: null,
        })
      }
    }

    points.push({
      time: sample.time,
      from: sample.from,
      steal: Number(sample.value.toFixed(2)),
    })

    const duration = Math.max(1, sample.time - sample.from)
    weightedSum += sample.value * duration
    totalDuration += duration
    if (sample.value > maxValue) {
      maxValue = sample.value
    }
  }

  const latest = samples[samples.length - 1].value
  const average = totalDuration > 0 ? weightedSum / totalDuration : null

  return {
    points,
    stats: {
      latest,
      average,
      max: Number.isFinite(maxValue) ? maxValue : null,
      sampleCount: samples.length,
    },
  }
}
