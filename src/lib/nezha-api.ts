import { SharedClient } from "@/hooks/use-rpc2"
import { LoginUserResponse, MonitorResponse, ServerGroupResponse, ServiceData, ServiceResponse, SettingResponse, NezhaMonitor } from "@/types/nezha-api"
import dayjs from "dayjs"

import { getKomariNodes, uuidToNumber } from "./utils"

//let lastestRefreshTokenAt = 0

const MONITOR_TARGET_POINTS = 500

const monitorTargetPointsForHours = (hours: number): number => {
  const rangeHours = Math.max(1, Math.ceil(hours))
  if (rangeHours <= 12) return rangeHours * 60
  if (rangeHours <= 24) return rangeHours * 20
  return rangeHours * 2
}

type MonitorPoint = {
  time: number
  delay: number | null
  packetLoss: number | null
}

const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

const insertOfflineGaps = (monitor: NezhaMonitor): NezhaMonitor => {
  const len = monitor.created_at.length
  if (len < 2) return monitor

  const deltas: number[] = []
  for (let i = 1; i < len; i++) {
    const dt = monitor.created_at[i] - monitor.created_at[i - 1]
    if (dt > 0) deltas.push(dt)
  }
  if (deltas.length === 0) return monitor

  deltas.sort((a, b) => a - b)
  const medianStep = deltas[Math.floor(deltas.length / 2)]
  // 超过正常采样间隔 2.5 倍（且至少 3 分钟）视为离线/断采缺口，插入 null 断点确保图表断线
  const gapThreshold = Math.max(medianStep * 2.5, 3 * 60 * 1000)

  const created_at: number[] = []
  const avg_delay: Array<number | null> = []
  const packet_loss: Array<number | null> | undefined = monitor.packet_loss ? [] : undefined
  const sample_count: Array<number | null> | undefined = monitor.sample_count ? [] : undefined

  for (let i = 0; i < len; i++) {
    if (i > 0) {
      const prevTime = monitor.created_at[i - 1]
      const currTime = monitor.created_at[i]
      const prevDelay = monitor.avg_delay[i - 1]
      const currDelay = monitor.avg_delay[i]
      if (currTime - prevTime > gapThreshold && prevDelay !== null && currDelay !== null) {
        created_at.push(Math.round(prevTime + (currTime - prevTime) / 2))
        avg_delay.push(null)
        packet_loss?.push(null)
        sample_count?.push(0)
      }
    }

    created_at.push(monitor.created_at[i])
    avg_delay.push(monitor.avg_delay[i])
    packet_loss?.push(monitor.packet_loss?.[i] ?? null)
    sample_count?.push(monitor.sample_count?.[i] ?? null)
  }

  return {
    ...monitor,
    created_at,
    avg_delay,
    packet_loss,
    sample_count,
  }
}

const alignAndDownsampleMonitorSeries = (series: NezhaMonitor[], targetPoints = MONITOR_TARGET_POINTS): NezhaMonitor[] => {
  const pointSeries = series.map((item) => ({
    item,
    points: item.created_at
      .map((time, index) => {
        const rawDelay = item.avg_delay[index]
        const rawLoss = item.packet_loss?.[index]
        return {
          time,
          delay: typeof rawDelay === "number" && Number.isFinite(rawDelay) ? rawDelay : null,
          packetLoss: typeof rawLoss === "number" && Number.isFinite(rawLoss) ? rawLoss : null,
        }
      })
      .filter((point) => Number.isFinite(point.time))
      .sort((a, b) => a.time - b.time),
  }))

  const nonEmptySeries = pointSeries.filter(({ points }) => points.length > 0)
  if (nonEmptySeries.length === 0) return series

  const start = Math.min(...nonEmptySeries.map(({ points }) => points[0].time))
  const end = Math.max(...nonEmptySeries.map(({ points }) => points[points.length - 1].time))
  const maxSeriesLength = Math.max(...nonEmptySeries.map(({ points }) => points.length))
  const pointCount = Math.min(targetPoints, Math.max(2, maxSeriesLength))

  if (start === end || pointCount <= 1) {
    return series.map((item) => ({
      ...item,
      created_at: [start],
      avg_delay: [item.avg_delay[item.avg_delay.length - 1] ?? null],
      packet_loss: [item.packet_loss?.[item.packet_loss.length - 1] ?? null],
    }))
  }

  const step = (end - start) / (pointCount - 1)
  const commonTimes = Array.from({ length: pointCount }, (_, index) => Math.round(start + step * index))
  commonTimes[0] = start
  commonTimes[commonTimes.length - 1] = end

  return pointSeries.map(({ item, points }) => {
    if (points.length === 0) {
      return {
        ...item,
        created_at: commonTimes,
        avg_delay: commonTimes.map(() => null),
        packet_loss: commonTimes.map(() => null),
      }
    }

    let bucketCursor = 0

    const sampled = commonTimes.map((time, index) => {
      const lowerBound = index === 0 ? time - step / 2 : (commonTimes[index - 1] + time) / 2
      const upperBound = index === commonTimes.length - 1 ? time + step / 2 : (time + commonTimes[index + 1]) / 2

      while (bucketCursor < points.length && points[bucketCursor].time < lowerBound) {
        bucketCursor++
      }

      const bucket: MonitorPoint[] = []
      let scanCursor = bucketCursor
      while (scanCursor < points.length && points[scanCursor].time <= upperBound) {
        bucket.push(points[scanCursor])
        scanCursor++
      }

      if (bucket.length > 0) {
        const validDelays = bucket.map((point) => point.delay).filter((d): d is number => d !== null)
        const validLosses = bucket.map((point) => point.packetLoss).filter((l): l is number => l !== null)
        return {
          delay: validDelays.length > 0 ? Number(average(validDelays).toFixed(2)) : null,
          packetLoss: validLosses.length > 0 ? Math.max(...validLosses) : null,
        }
      }

      // 空桶代表机器离线或无探测数据，保留 null 以在图表中真实断线，不再借用最近邻填平
      return {
        delay: null,
        packetLoss: null,
      }
    })

    return {
      ...item,
      created_at: commonTimes,
      avg_delay: sampled.map((point) => point.delay),
      packet_loss: sampled.map((point) => point.packetLoss),
    }
  })
}

type PingTask = {
  id?: number | string
  weight?: number
  name?: string
  clients?: string[]
}

type PingRecord = {
  task_id?: number | string
  time?: string
  value?: number | string | null
}

type PingResult = {
  tasks?: PingTask[]
  records?: PingRecord[]
}

const toTaskId = (value: unknown): number | null => {
  const id = Number(value)
  return Number.isFinite(id) ? id : null
}

const toOptionalFiniteNumber = (value: unknown): number | undefined => {
  if (value === undefined || value === null || value === "") return undefined
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}

const getPingRecords = async (uuid: string, hours: number, httpOnly = false): Promise<PingResult> => {
  const client = SharedClient()
  const call = <TResult>(method: string, params: unknown) =>
    httpOnly ? client.callViaHTTP<any, TResult>(method, params) : client.call<any, TResult>(method, params)

  // 1.2.x 的公开接口会同时返回 tasks，适合主题在未登录/私有站点模式下使用。
  try {
    const result = await call<PingResult>("public:getPingRecords", {
      uuid,
      hours: String(hours),
    })
    if (result && Array.isArray(result.records)) {
      return result
    }
  } catch {
    // 旧版本没有 public:getPingRecords 时回退到兼容 RPC。
  }

  return call<PingResult>("common:getRecords", {
    type: "ping",
    uuid,
    maxCount: -1,
    hours,
  })
}

const getPublicPingTasks = async (httpOnly = false): Promise<PingTask[]> => {
  try {
    const client = SharedClient()
    const result: any = httpOnly
      ? await client.callViaHTTP("public:getPublicPingTasks", undefined, { timeout: 30000 })
      : await client.call("public:getPublicPingTasks")
    const tasks: PingTask[] = []
    for (const task of Array.isArray(result) ? result : []) {
      const id = toTaskId(task?.id)
      if (id !== null) {
        tasks.push({
          id,
          weight: toOptionalFiniteNumber(task?.weight),
          name: task?.name ? String(task.name) : undefined,
          clients: Array.isArray(task?.clients) ? task.clients.map(String) : undefined,
        })
      }
    }

    // Komari 1.3.1 returns the same order explicitly through weight. Only
    // adopt it when it agrees with the legacy response order; otherwise keep
    // the legacy order so an incompatible backend cannot reshuffle charts.
    const hasCompleteWeights = tasks.length > 0 && tasks.every((task) => typeof task.weight === "number")
    if (!hasCompleteWeights) return tasks

    const weightSortedTasks = [...tasks].sort((a, b) => {
      const weightOrder = (a.weight as number) - (b.weight as number)
      if (weightOrder !== 0) return weightOrder
      return (toTaskId(a.id) ?? Number.MAX_SAFE_INTEGER) - (toTaskId(b.id) ?? Number.MAX_SAFE_INTEGER)
    })
    const matchesLegacyOrder = weightSortedTasks.every((task, index) => task.id === tasks[index]?.id)
    return matchesLegacyOrder ? weightSortedTasks : tasks
  } catch {
    return []
  }
}

const getPingTaskName = (taskId: number, tasks: PingTask[], fallback?: unknown): string => {
  const task = tasks.find((item) => toTaskId(item.id) === taskId)
  return task?.name || (typeof fallback === "string" && fallback.trim() ? fallback : `task_${taskId}`)
}

const PING_LATENCY_METRIC = "ping.latency_ms"
const PING_LOSS_METRIC = "ping.loss"

interface KomariMetricPoint {
  time?: string
  value?: number | null
  count?: number
  tag?: Record<string, string>
  tags?: Record<string, string>
}

interface KomariMetricSeries {
  metric_key?: string
  entity_id?: string
  tag?: Record<string, string>
  tags?: Record<string, string>
  points?: KomariMetricPoint[]
}

interface KomariMetricResponse {
  series?: KomariMetricSeries[]
}

interface PingLossSample {
  ratio: number
  count: number
}

const metricSeriesTags = (series: KomariMetricSeries): Record<string, string> => {
  const point = series.points?.find((item) => item.tags || item.tag)
  return series.tags || series.tag || point?.tags || point?.tag || {}
}

const metricTaskId = (series: KomariMetricSeries): string => String(metricSeriesTags(series).task_id || "")

const metricSeriesKey = (series: KomariMetricSeries): string => `${series.entity_id || ""}\u0000${metricTaskId(series)}`

const metricPointCount = (point: KomariMetricPoint): number => {
  const count = Number(point.count)
  return Number.isFinite(count) && count > 0 ? count : 1
}

const metricPointTime = (point: KomariMetricPoint): number | null => {
  const time = Date.parse(point.time || "")
  return Number.isFinite(time) ? time : null
}

const clampLossRatio = (value: unknown): number => {
  const ratio = Number(value)
  return Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0
}

const buildPingLossLookup = (seriesList: KomariMetricSeries[]): Map<string, Map<number, PingLossSample>> => {
  const lookup = new Map<string, Map<number, PingLossSample>>()

  for (const series of seriesList) {
    if (series.metric_key !== PING_LOSS_METRIC || !metricTaskId(series)) continue
    const points = new Map<number, PingLossSample>()
    for (const point of series.points || []) {
      const time = metricPointTime(point)
      if (time === null || point.value === null || point.value === undefined) continue
      points.set(time, { ratio: clampLossRatio(point.value), count: metricPointCount(point) })
    }
    lookup.set(metricSeriesKey(series), points)
  }

  return lookup
}

const latencyWithoutLoss = (
  value: unknown,
  count: number,
  loss?: PingLossSample,
  backendExcludesLoss = false,
): number | null => {
  const average = Number(value)
  if (!Number.isFinite(average)) return null
  if (!loss) return average >= 0 ? average : null

  const lost = count * loss.ratio
  const valid = count - lost
  if (valid <= 0) return null

  // Komari 1.7.0+ (PR #729) 已在服务端排除 -1 ms 丢包探测，不能再次做反向补偿。
  if (backendExcludesLoss) {
    return average >= 0 ? average : null
  }

  // Komari < 1.7.0 的 ping.latency_ms 聚合均值混入了 -1 丢包值，需还原成功探测均值。
  const latency = (average * count + lost) / valid
  return Number.isFinite(latency) && latency >= 0 ? latency : null
}

const buildMonitorSeries = (result: PingResult | PingRecord[], serverId: number, serverName: string, targetPoints = MONITOR_TARGET_POINTS): NezhaMonitor[] => {
  const tasks = Array.isArray(result) ? [] : Array.isArray(result?.tasks) ? result.tasks : []
  const records = Array.isArray(result) ? result : Array.isArray(result?.records) ? result.records : []
  const seriesByTask = new Map<number, NezhaMonitor>()

  for (const task of tasks) {
    const taskId = toTaskId(task.id)
    if (taskId === null) continue
    seriesByTask.set(taskId, {
      monitor_id: taskId,
      monitor_name: task.name || `task_${taskId}`,
      server_id: serverId,
      server_name: serverName,
      created_at: [],
      avg_delay: [],
    })
  }

  for (const record of records) {
    const taskId = toTaskId(record.task_id) ?? 0
    if (!seriesByTask.has(taskId)) {
      seriesByTask.set(taskId, {
        monitor_id: taskId,
        monitor_name: getPingTaskName(taskId, tasks, (record as PingRecord & { name?: string }).name),
        server_id: serverId,
        server_name: serverName,
        created_at: [],
        avg_delay: [],
      })
    }

    const time = Date.parse(String(record.time || ""))
    const value = Number(record.value)
    if (!Number.isFinite(time) || !Number.isFinite(value)) continue

    const series = seriesByTask.get(taskId)!
    series.created_at.push(time)
    series.avg_delay.push(value)
  }

  const fullData = Array.from(seriesByTask.values()).map((series) => {
    const points = series.created_at
      .map((time, index) => ({ time, value: series.avg_delay[index] ?? 0 }))
      .sort((a, b) => a.time - b.time)
    const rawValues = points.map((point) => point.value)

    // 负值代表 Ping 失败：保留为丢包信号，延迟设为 null 让图表真实断线，不再用 lastGood 填平。
    const packetLoss: Array<number | null> = []
    const delays: Array<number | null> = []
    let ema = 0
    for (const value of rawValues) {
      const lost = value < 0
      ema = 0.3 * (lost ? 100 : 0) + 0.7 * ema
      packetLoss.push(Number(ema.toFixed(2)))
      delays.push(lost ? null : value)
    }

    return insertOfflineGaps({
      ...series,
      created_at: points.map((point) => point.time),
      avg_delay: delays,
      packet_loss: packetLoss,
    })
  })

  return alignAndDownsampleMonitorSeries(fullData, targetPoints)
}

const fetchPingMetricSeries = async (
  params: Record<string, unknown>,
  maxPoints: number,
  fillEmpty = false,
): Promise<{ series: KomariMetricSeries[]; tasks: PingTask[] }> => {
  const client = SharedClient()
  const result = await client.callViaHTTP<Record<string, unknown>, KomariMetricResponse>(
    "public:queryMetrics",
    {
      metric_keys: [PING_LATENCY_METRIC, PING_LOSS_METRIC],
      ...params,
      downsample: true,
      max_points: maxPoints,
      aggregation: "avg",
      fill_empty: fillEmpty,
    },
    { timeout: 30000 },
  )
  const tasks = await getPublicPingTasks(true)
  const taskClients = new Map(
    tasks
      .filter((task) => Array.isArray(task.clients))
      .map((task) => [String(task.id), new Set(task.clients)]) as Array<[string, Set<string>]>,
  )
  const series = Array.isArray(result?.series)
    ? result.series.filter((item) => {
        const clients = taskClients.get(metricTaskId(item))
        return !!item.entity_id && (!taskClients.size || !!clients?.has(item.entity_id))
      })
    : []

  return { series, tasks }
}

const monitorDataFromMetricSeries = (
  seriesList: KomariMetricSeries[],
  tasks: PingTask[],
  serverId: number,
  serverName: string,
  backendExcludesLoss = false,
): NezhaMonitor[] => {
  const taskNames = new Map(tasks.map((task) => [String(task.id), task.name || `task_${task.id}`]))
  const taskOrder = new Map(tasks.map((task, index) => [String(task.id), index]))
  const lossLookup = buildPingLossLookup(seriesList)
  const monitors: NezhaMonitor[] = []
  const monitorTaskIds = new Map<NezhaMonitor, string>()

  for (const series of seriesList) {
    const taskId = metricTaskId(series)
    if (series.metric_key !== PING_LATENCY_METRIC || !taskId) continue

    const points = [...(series.points || [])].sort((a, b) => (metricPointTime(a) || 0) - (metricPointTime(b) || 0))
    const lossPoints = lossLookup.get(metricSeriesKey(series))
    const numericTaskId = Number(taskId)
    const monitorId = Number.isFinite(numericTaskId) ? numericTaskId : -(monitors.length + 1)
    const tags = metricSeriesTags(series)
    const monitor: NezhaMonitor = {
      monitor_id: monitorId,
      monitor_name: taskNames.get(taskId) || tags.name || `task_${taskId}`,
      server_id: serverId,
      server_name: serverName,
      created_at: [],
      avg_delay: [],
      packet_loss: [],
      sample_count: [],
    }
    for (const point of points) {
      const time = metricPointTime(point)
      if (time === null) continue
      const loss = lossPoints?.get(time)

      // 后端 fill_empty: true 返回的空桶直接保留为 null，让图表在离线区间真实断线
      if (point.value === null || point.value === undefined) {
        monitor.created_at.push(time)
        monitor.avg_delay.push(null)
        monitor.packet_loss!.push(loss ? loss.ratio * 100 : null)
        monitor.sample_count!.push(loss?.count ?? 0)
        continue
      }

      const count = metricPointCount(point)
      const latency = latencyWithoutLoss(point.value, count, loss, backendExcludesLoss)

      monitor.created_at.push(time)
      // 100% 丢包时 latency 为 null，不再用 lastGood 向前填充
      monitor.avg_delay.push(latency)
      monitor.packet_loss!.push((loss?.ratio ?? (Number(point.value) < 0 ? 1 : 0)) * 100)
      monitor.sample_count!.push(loss?.count ?? count)
    }

    if (monitor.created_at.length > 0) {
      const normalized = insertOfflineGaps(monitor)
      monitors.push(normalized)
      monitorTaskIds.set(normalized, taskId)
    }
  }

  return monitors.sort((a, b) => {
    const aOrder = taskOrder.get(monitorTaskIds.get(a) || '') ?? Number.MAX_SAFE_INTEGER
    const bOrder = taskOrder.get(monitorTaskIds.get(b) || '') ?? Number.MAX_SAFE_INTEGER
    return aOrder - bOrder || a.monitor_id - b.monitor_id || a.monitor_name.localeCompare(b.monitor_name)
  })
}

const serviceDataFromMetricSeries = (
  seriesList: KomariMetricSeries[],
  tasks: PingTask[],
  entityIds: string[],
  backendExcludesLoss = false,
): Record<string, ServiceData> => {
  const DAY_MS = 24 * 60 * 60 * 1000
  const HOUR_MS = 60 * 60 * 1000
  const now = Math.floor(Date.now() / HOUR_MS) * HOUR_MS
  const entitySet = new Set(entityIds)
  const lossLookup = buildPingLossLookup(seriesList)
  const taskNames = new Map(tasks.map((task) => [String(task.id), task.name || `Task ${task.id}`]))
  const accumulators = new Map<string, { up: number[]; down: number[]; delaySum: number[]; delayCount: number[] }>()

  const ensureTask = (taskId: string) => {
    let accumulator = accumulators.get(taskId)
    if (!accumulator) {
      accumulator = {
        up: new Array(30).fill(0),
        down: new Array(30).fill(0),
        delaySum: new Array(30).fill(0),
        delayCount: new Array(30).fill(0),
      }
      accumulators.set(taskId, accumulator)
    }
    return accumulator
  }

  const dayIndexFor = (time: number) => 29 - Math.floor(Math.max(0, now - time) / DAY_MS)

  for (const task of tasks) {
    if ((task.clients || []).some((entityId) => entitySet.has(entityId))) ensureTask(String(task.id))
  }

  for (const series of seriesList) {
    const taskId = metricTaskId(series)
    if (series.metric_key !== PING_LOSS_METRIC || !taskId) continue
    const accumulator = ensureTask(taskId)

    for (const point of series.points || []) {
      const time = metricPointTime(point)
      if (time === null || point.value === null || point.value === undefined) continue
      const dayIndex = dayIndexFor(time)
      if (dayIndex < 0 || dayIndex > 29) continue
      const count = metricPointCount(point)
      const lost = count * clampLossRatio(point.value)
      accumulator.up[dayIndex] += count - lost
      accumulator.down[dayIndex] += lost
    }
  }

  for (const series of seriesList) {
    const taskId = metricTaskId(series)
    if (series.metric_key !== PING_LATENCY_METRIC || !taskId) continue
    const accumulator = ensureTask(taskId)
    const lossPoints = lossLookup.get(metricSeriesKey(series))

    for (const point of series.points || []) {
      const time = metricPointTime(point)
      if (time === null || point.value === null || point.value === undefined) continue
      const dayIndex = dayIndexFor(time)
      if (dayIndex < 0 || dayIndex > 29) continue
      const count = metricPointCount(point)
      const loss = lossPoints?.get(time)

      // 如果该时间点没有对应的 ping.loss，按延迟值中的 -1 兼容旧数据。
      if (!loss) {
        if (Number(point.value) < 0) accumulator.down[dayIndex] += count
        else accumulator.up[dayIndex] += count
      }

      const latency = latencyWithoutLoss(point.value, count, loss, backendExcludesLoss)
      const validCount = loss ? count * (1 - loss.ratio) : Number(point.value) >= 0 ? count : 0
      if (latency !== null && validCount > 0) {
        accumulator.delaySum[dayIndex] += latency * validCount
        accumulator.delayCount[dayIndex] += validCount
      }
    }
  }

  const services: Record<string, ServiceData> = {}
  for (const [taskId, accumulator] of accumulators) {
    const delay = accumulator.delaySum.map((sum, index) => (accumulator.delayCount[index] > 0 ? sum / accumulator.delayCount[index] : 0))
    services[taskId] = {
      service_name: taskNames.get(taskId) || `Task ${taskId}`,
      current_up: accumulator.up[29] > 0 ? 1 : 0,
      current_down: accumulator.down[29] > 0 ? 1 : 0,
      total_up: accumulator.up.reduce((sum, value) => sum + value, 0),
      total_down: accumulator.down.reduce((sum, value) => sum + value, 0),
      delay,
      up: accumulator.up,
      down: accumulator.down,
    }
  }

  return services
}

const parseOrderedList = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value
      .map(String)
      .map((item) => item.trim())
      .filter(Boolean)
  }
  if (typeof value !== "string" || !value.trim()) return []

  try {
    const parsed = JSON.parse(value)
    if (Array.isArray(parsed)) {
      return parsed
        .map(String)
        .map((item) => item.trim())
        .filter(Boolean)
    }
  } catch {
    // 回退到分隔符解析
  }

  return value
    .split(/[\n,，;；|]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

const sortGroupsByThemeOrder = (groups: string[]): string[] => {
  const win = typeof window === "undefined" ? {} : (window as unknown as Record<string, unknown>)
  const order = parseOrderedList(win.GroupOrder)
  const orderMap = new Map(order.map((name, index) => [name, index]))

  return [...groups].sort((a, b) => {
    const ai = orderMap.has(a) ? orderMap.get(a)! : Number.MAX_SAFE_INTEGER
    const bi = orderMap.has(b) ? orderMap.get(b)! : Number.MAX_SAFE_INTEGER
    if (ai !== bi) return ai - bi
    return a.localeCompare(b)
  })
}

export const fetchServerGroup = async (): Promise<ServerGroupResponse> => {
  const kmNodes: Record<string, any> = await getKomariNodes()

  if (kmNodes?.error) {
    throw new Error(kmNodes.error)
  }
  // extract groups
  let groups: string[] = []
  Object.entries(kmNodes).forEach(([, value]) => {
    if (value.group && !groups.includes(value.group)) {
      groups.push(value.group)
    }
  })
  groups = sortGroupsByThemeOrder(groups)

  const data: ServerGroupResponse = {
    success: true,
    data: [
      ...groups.map((group, index) => ({
        group: {
          id: index,
          created_at: dayjs().format(),
          updated_at: dayjs().format(),
          name: group,
        },
        servers: Object.entries(kmNodes)
          .filter(([, value]) => value.group === group)
          .map(([key]) => uuidToNumber(key)),
      })),
    ],
  }
  return data
}

export const fetchLoginUser = async (): Promise<LoginUserResponse> => {
  const km_me = await SharedClient().call("common:getMe")
  if (km_me.error) {
    throw new Error(km_me.error)
  }
  const data: LoginUserResponse = {
    success: true,
    data: {
      id: uuidToNumber(km_me.uuid),
      username: km_me.username,
      password: "********",
      created_at: dayjs().format(),
      updated_at: dayjs().format(),
    },
  }
  return data
}
export const fetchMonitor = async (server_id: number, hours: number = 24): Promise<MonitorResponse> => {
  // 获取 uuid 和服务器名称
  const km_nodes: Record<string, any> = await getKomariNodes()
  if (km_nodes?.error) {
    throw new Error(km_nodes.error)
  }
  const uuid = Object.keys(km_nodes).find((id) => uuidToNumber(id) === server_id)
  if (!uuid) {
    return { success: true, data: [] }
  }
  const serverName = km_nodes[uuid]?.name || String(server_id)

  try {
    const maxPoints = monitorTargetPointsForHours(hours)
    const [metricData, backendExcludesLoss] = await Promise.all([
      fetchPingMetricSeries({ entity_id: uuid, hours }, maxPoints, true),
      isPingLatencyLossExcluded(),
    ])
    return {
      success: true,
      data: monitorDataFromMetricSeries(metricData.series, metricData.tasks, server_id, serverName, backendExcludesLoss),
    }
  } catch {
    // Komari 1.2.5 及更早版本没有 Metric API，回退到 Ping records。
  }

  const data = buildMonitorSeries(await getPingRecords(uuid, hours), server_id, serverName, monitorTargetPointsForHours(hours)).filter(
    (s) => s.created_at.length > 0,
  )

  // 避免空的 avg_delay
  for (const s of data) {
    if (s.created_at.length === 0) {
      s.avg_delay = [0]
      s.packet_loss = [0]
      s.created_at = [Date.now()]
    }
  }

  return { success: true, data }
}
export const fetchServerUptime = async (): Promise<ServiceResponse> => {
  const kmNodes: Record<string, any> = await getKomariNodes()

  // 一次查询所有服务器的 load 记录（按 UUID 分组），用于判断服务器在线状态
  const result: any = await SharedClient().call("common:getRecords", {
    type: "load",
    load_type: "cpu",
    hours: 720,
    maxCount: -1,
  })

  const records: Record<string, any[]> = result?.records || {}
  const now = Date.now()
  const DAY_MS = 24 * 60 * 60 * 1000
  const HOUR_MS = 60 * 60 * 1000
  const todayElapsedHours = new Date().getHours() + 1

  const services: Record<string, ServiceData> = {}

  for (const [uuid, clientRecords] of Object.entries(records)) {
    const serverName = kmNodes[uuid]?.name || uuid
    const serverId = uuidToNumber(uuid)

    const up = new Array(30).fill(0)
    const down = new Array(30).fill(0)
    const delay = new Array(30).fill(0)

    for (let dayIdx = 0; dayIdx < 30; dayIdx++) {
      const dayStart = now - (30 - dayIdx) * DAY_MS
      const dayEnd = dayStart + DAY_MS

      // 统计当天每个小时是否有记录
      const hoursWithRecords = new Set<number>()
      for (const rec of clientRecords) {
        const ts = Date.parse(rec.time)
        if (ts >= dayStart && ts < dayEnd) {
          hoursWithRecords.add(Math.floor((ts - dayStart) / HOUR_MS))
        }
      }

      // 今天只算已过去的小时数
      const expectedHours = dayIdx === 29 ? todayElapsedHours : 24
      up[dayIdx] = hoursWithRecords.size
      down[dayIdx] = Math.max(0, expectedHours - hoursWithRecords.size)
    }

    services[String(serverId)] = {
      service_name: serverName,
      current_up: up[29] > 0 ? 1 : 0,
      current_down: up[29] === 0 ? 1 : 0,
      total_up: up.reduce((a, b) => a + b, 0),
      total_down: down.reduce((a, b) => a + b, 0),
      delay,
      up,
      down,
    }
  }

  // 补充没有 load 记录但存在于节点列表中的服务器（全部离线）
  for (const [uuid] of Object.entries(kmNodes)) {
    const serverId = uuidToNumber(uuid)
    if (!services[String(serverId)]) {
      services[String(serverId)] = {
        service_name: kmNodes[uuid]?.name || uuid,
        current_up: 0,
        current_down: 1,
        total_up: 0,
        total_down: 720,
        delay: new Array(30).fill(0),
        up: new Array(30).fill(0),
        down: new Array(30).fill(24),
      }
    }
  }

  return {
    success: true,
    data: { services, cycle_transfer_stats: {} },
  }
}

export const fetchService = async (): Promise<ServiceResponse> => {
  const kmNodes: Record<string, any> = await getKomariNodes()
  const uuids = Object.keys(kmNodes || {})

  if (uuids.length === 0) {
    return { success: true, data: { services: {}, cycle_transfer_stats: {} } }
  }

  try {
    const [metricData, backendExcludesLoss] = await Promise.all([
      fetchPingMetricSeries({ entity_ids: uuids, hours: 720 }, 720),
      isPingLatencyLossExcluded(),
    ])
    return {
      success: true,
      data: {
        services: serviceDataFromMetricSeries(metricData.series, metricData.tasks, uuids, backendExcludesLoss),
        cycle_transfer_stats: {},
      },
    }
  } catch {
    // 旧版 Komari 没有 Metric API 时继续使用 Ping records 兼容路径。
  }

  const allTasks: Array<{ id: number; name?: string }> = []
  const allRecords: Array<PingRecord & { task_id: number }> = []
  const seenTaskIds = new Set<number>()

  // 逐个查询，避免并发请求压垮后端
  for (const uuid of uuids) {
    try {
      const result = await getPingRecords(uuid, 720, true)
      const tasks = Array.isArray(result?.tasks) ? result.tasks : []
      const records = Array.isArray(result?.records) ? result.records : []
      for (const t of tasks) {
        const taskId = toTaskId(t.id)
        if (taskId !== null && !seenTaskIds.has(taskId)) {
          seenTaskIds.add(taskId)
          allTasks.push({ id: taskId, name: t.name })
        }
      }

      for (const record of records) {
        const taskId = toTaskId(record.task_id)
        if (taskId === null) continue
        // common:getRecords 没有 tasks 时，从 records 反推一个可展示的任务。
        if (!seenTaskIds.has(taskId)) {
          seenTaskIds.add(taskId)
          allTasks.push({ id: taskId, name: `Task ${taskId}` })
        }
        allRecords.push({ ...record, task_id: taskId })
      }
    } catch {
      // 单个节点失败不影响整体
    }
  }

  const services: Record<string, ServiceData> = {}
  const now = Date.now()
  const DAY_MS = 24 * 60 * 60 * 1000

  for (const task of allTasks) {
    const taskId = task.id

    const up = new Array(30).fill(0)
    const down = new Array(30).fill(0)
    const delaySum = new Array(30).fill(0)
    const delayCnt = new Array(30).fill(0)

    for (const rec of allRecords) {
      if (rec.task_id !== taskId) continue
      const ts = Date.parse(String(rec.time || ""))
      if (!Number.isFinite(ts)) continue
      const dayIndex = 29 - Math.floor((now - ts) / DAY_MS)
      if (dayIndex < 0 || dayIndex > 29) continue
      const val = Number(rec.value)
      if (!Number.isFinite(val)) continue
      if (val >= 0) {
        up[dayIndex]++
        delaySum[dayIndex] += val
        delayCnt[dayIndex]++
      } else {
        down[dayIndex]++
      }
    }

    const delay = delaySum.map((s, i) => (delayCnt[i] > 0 ? s / delayCnt[i] : 0))

    const totalUp = up.reduce((a, b) => a + b, 0)
    const totalDown = down.reduce((a, b) => a + b, 0)

    services[String(task.id)] = {
      service_name: task.name || `Task ${task.id}`,
      current_up: up[29] > 0 ? 1 : 0,
      current_down: down[29] > 0 ? 1 : 0,
      total_up: totalUp,
      total_down: totalDown,
      delay,
      up,
      down,
    }
  }

  return {
    success: true,
    data: { services, cycle_transfer_stats: {} },
  }
}

const getPublicInfo = async (): Promise<any> => {
  // 官方新版前端使用 /api/public，私有站点访客也能读取主题配置。
  try {
    const response = await fetch("/api/public", { credentials: "same-origin" })
    if (response.ok) {
      const payload: any = await response.json()
      const info = payload?.data?.data ?? payload?.data ?? payload
      if (info && typeof info === "object" && !Array.isArray(info) && !info.error) {
        return info
      }
    }
  } catch {
    // 回退到 RPC，兼容旧版 Komari 或自定义反向代理。
  }

  const info = await SharedClient().call("common:getPublicInfo")
  if (info?.error) throw new Error(info.error)
  return info
}

let versionInfoCache: any = null
let versionInfoPromise: Promise<any> | null = null

const getVersionInfo = async (): Promise<any> => {
  if (versionInfoCache) return versionInfoCache
  if (versionInfoPromise) return versionInfoPromise

  versionInfoPromise = (async () => {
    try {
      const version = await SharedClient().call("public:getVersion")
      if (version?.version) {
        versionInfoCache = version
        return version
      }
    } catch {
      // 旧版没有 public:getVersion 时回退。
    }
    const fallback = await SharedClient().call("common:getVersion")
    if (fallback?.version) {
      versionInfoCache = fallback
    }
    return fallback
  })().finally(() => {
    versionInfoPromise = null
  })

  return versionInfoPromise
}

// Komari 1.7.0 (以及 2026-12-19 起的 Snapshot，对应 PR #729) 已在服务端排除 -1 ms 丢包探测。
export const versionExcludesPingLossInLatency = (version: unknown): boolean => {
  if (typeof version !== "string") return false
  const trimmed = version.trim()
  if (!trimmed) return false

  const semver = trimmed.match(/^v?(\d+)\.(\d+)(?:\.(\d+))?/i)
  if (semver) {
    const major = Number(semver[1])
    const minor = Number(semver[2])
    return major > 1 || (major === 1 && minor >= 7)
  }

  const snapshot = trimmed.match(/^snapshot-(\d{6})/i)
  if (snapshot) {
    return Number(snapshot[1]) >= 261219
  }

  return false
}

const isPingLatencyLossExcluded = async (): Promise<boolean> => {
  try {
    const info = await getVersionInfo()
    return versionExcludesPingLossInLatency(info?.version)
  } catch {
    return false
  }
}

export const fetchPingRetentionHours = async (): Promise<number | null> => {
  try {
    const definitions: any = await SharedClient().call("public:listMetricDefinitions")
    if (Array.isArray(definitions)) {
      const pingDefinitions = definitions.filter((item: any) => item?.name === "ping.latency_ms" || item?.name === "ping.loss")
      const pingRetentions = pingDefinitions
        .map((item: any) => Number(item.retention_days) * 24)
        .filter((hours: number) => Number.isFinite(hours) && hours >= 0)

      if (pingRetentions.length > 0) {
        return Math.min(...pingRetentions)
      }

      // 新版接口明确返回了指标定义但没有可用的 Ping 保留数据，不能再回退到旧版的宽泛设置。
      if (pingDefinitions.length > 0) return 0
    }
  } catch {
    // 旧版没有 Metric API 时使用站点 Ping 记录保留时长。
  }

  try {
    const publicInfo = await getPublicInfo()
    const hours = Number(publicInfo?.ping_record_preserve_time)
    return Number.isFinite(hours) && hours > 0 ? hours : null
  } catch {
    return null
  }
}

export const updateThemeSetting = async (key: string, value: unknown): Promise<void> => {
  const win = window as unknown as Record<string, unknown>
  const current = (win.__themeSettings as Record<string, unknown>) || {}
  const updated = { ...current, [key]: value }
  const themeName = typeof win.__themeName === "string" && win.__themeName.trim() ? win.__themeName.trim() : "kozha"
  const res = await fetch(`/api/admin/theme/settings?theme=${encodeURIComponent(themeName)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(updated),
  })
  if (!res.ok) throw new Error("Failed to update theme settings")
  // 同步本地状态
  win.__themeSettings = updated
  win[key] = value
}

export const fetchSetting = async (): Promise<SettingResponse> => {
  const km_public = await getPublicInfo()
  if (typeof km_public?.theme === "string" && km_public.theme.trim()) {
    ;(window as unknown as Record<string, unknown>).__themeName = km_public.theme.trim()
  }
  // Apply managed theme configuration to window.* variables
  const themeSettings = km_public.theme_settings
  if (themeSettings && typeof themeSettings === "object") {
    ;(window as unknown as Record<string, unknown>).__themeSettings = { ...themeSettings }
    for (const [key, value] of Object.entries(themeSettings)) {
      ;(window as unknown as Record<string, unknown>)[key] = value
    }
  }
  const km_version = await getVersionInfo()
  const km_data: SettingResponse = {
    success: true,
    data: {
      config: {
        debug: false,
        language: "zh-CN",
        site_name: km_public.sitename,
        site_desc: km_public.description || "",
        user_template: "",
        admin_template: "",
        custom_code: "", // km_public.custom_head 当作为主题时，Komari会自动在Head中插入该代码，留空即可
      },
      version: km_version.version || "unknown",
    },
  }
  return km_data
}
