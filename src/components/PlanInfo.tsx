import { PublicNoteData, cn } from "@/lib/utils"

const TAG_BASE = "inline-flex items-center w-fit rounded-md px-1.5 py-[3px] text-[10px] font-medium leading-none ring-1 ring-inset"

const TAG_COLORS: Record<string, string> = {
  gray: "bg-stone-500/10 text-stone-700 ring-stone-500/20 dark:bg-stone-400/15 dark:text-stone-300 dark:ring-stone-400/25",
  gold: "bg-amber-500/12 text-amber-700 ring-amber-500/25 dark:bg-amber-400/15 dark:text-amber-300 dark:ring-amber-400/25",
  bronze: "bg-amber-600/12 text-amber-800 ring-amber-600/25 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/25",
  brown: "bg-amber-700/12 text-amber-900 ring-amber-700/25 dark:bg-amber-600/15 dark:text-amber-200 dark:ring-amber-500/25",
  yellow: "bg-yellow-500/12 text-yellow-700 ring-yellow-500/25 dark:bg-yellow-400/15 dark:text-yellow-300 dark:ring-yellow-400/25",
  amber: "bg-amber-500/12 text-amber-700 ring-amber-500/25 dark:bg-amber-400/15 dark:text-amber-300 dark:ring-amber-400/25",
  orange: "bg-orange-500/12 text-orange-700 ring-orange-500/25 dark:bg-orange-400/15 dark:text-orange-300 dark:ring-orange-400/25",
  tomato: "bg-red-500/10 text-red-700 ring-red-500/20 dark:bg-red-400/15 dark:text-red-300 dark:ring-red-400/25",
  red: "bg-red-500/10 text-red-700 ring-red-500/20 dark:bg-red-400/15 dark:text-red-300 dark:ring-red-400/25",
  ruby: "bg-rose-500/10 text-rose-700 ring-rose-500/20 dark:bg-rose-400/15 dark:text-rose-300 dark:ring-rose-400/25",
  crimson: "bg-rose-500/10 text-rose-700 ring-rose-500/20 dark:bg-rose-400/15 dark:text-rose-300 dark:ring-rose-400/25",
  pink: "bg-pink-500/10 text-pink-700 ring-pink-500/20 dark:bg-pink-400/15 dark:text-pink-300 dark:ring-pink-400/25",
  plum: "bg-fuchsia-500/10 text-fuchsia-700 ring-fuchsia-500/20 dark:bg-fuchsia-400/15 dark:text-fuchsia-300 dark:ring-fuchsia-400/25",
  purple: "bg-purple-500/10 text-purple-700 ring-purple-500/20 dark:bg-purple-400/15 dark:text-purple-300 dark:ring-purple-400/25",
  violet: "bg-violet-500/10 text-violet-700 ring-violet-500/20 dark:bg-violet-400/15 dark:text-violet-300 dark:ring-violet-400/25",
  iris: "bg-indigo-500/10 text-indigo-700 ring-indigo-500/20 dark:bg-indigo-400/15 dark:text-indigo-300 dark:ring-indigo-400/25",
  indigo: "bg-indigo-500/10 text-indigo-700 ring-indigo-500/20 dark:bg-indigo-400/15 dark:text-indigo-300 dark:ring-indigo-400/25",
  blue: "bg-blue-500/10 text-blue-700 ring-blue-500/20 dark:bg-blue-400/15 dark:text-blue-300 dark:ring-blue-400/25",
  cyan: "bg-cyan-500/10 text-cyan-700 ring-cyan-500/20 dark:bg-cyan-400/15 dark:text-cyan-300 dark:ring-cyan-400/25",
  teal: "bg-teal-500/10 text-teal-700 ring-teal-500/20 dark:bg-teal-400/15 dark:text-teal-300 dark:ring-teal-400/25",
  jade: "bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:bg-emerald-400/15 dark:text-emerald-300 dark:ring-emerald-400/25",
  green: "bg-green-500/10 text-green-700 ring-green-500/20 dark:bg-green-400/15 dark:text-green-300 dark:ring-green-400/25",
  grass: "bg-green-500/10 text-green-700 ring-green-500/20 dark:bg-green-400/15 dark:text-green-300 dark:ring-green-400/25",
  lime: "bg-lime-500/12 text-lime-700 ring-lime-500/25 dark:bg-lime-400/15 dark:text-lime-300 dark:ring-lime-400/25",
  mint: "bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:bg-emerald-400/15 dark:text-emerald-300 dark:ring-emerald-400/25",
  sky: "bg-sky-500/10 text-sky-700 ring-sky-500/20 dark:bg-sky-400/15 dark:text-sky-300 dark:ring-sky-400/25",
}

// 用于自动分配的颜色池（视觉上区分度较高的颜色）
const AUTO_COLOR_POOL = [
  "blue", "teal", "violet", "cyan", "orange", "pink", "indigo", "jade",
  "amber", "ruby", "sky", "plum", "lime", "crimson", "gold", "iris",
]

function hashString(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0
  }
  return Math.abs(hash)
}

function parseExtraTag(tag: string): { text: string; colorClass: string } {
  const colonIndex = tag.indexOf(":")
  if (colonIndex > 0) {
    const maybeColor = tag.substring(0, colonIndex).toLowerCase()
    if (TAG_COLORS[maybeColor]) {
      return { text: tag.substring(colonIndex + 1).trim(), colorClass: TAG_COLORS[maybeColor] }
    }
  }
  // 没有指定颜色时，根据文本哈希自动分配
  const text = tag.trim()
  const colorKey = AUTO_COLOR_POOL[hashString(text) % AUTO_COLOR_POOL.length]
  return { text, colorClass: TAG_COLORS[colorKey] }
}

export default function PlanInfo({ parsedData }: { parsedData: PublicNoteData }) {
  if (!parsedData || !parsedData.planDataMod) {
    return null
  }

  const win = window as unknown as Record<string, unknown>
  const hideIPv4IPv6 = win.HideIPv4IPv6Tag === true
  const hideTrafficVol = win.HideTrafficVolTag === true

  const extraList = parsedData.planDataMod.extra
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)

  return (
    <section className="mt-1 flex flex-wrap items-center gap-1">
      {parsedData.planDataMod.bandwidth !== "" && (
        <span className={cn(TAG_BASE, TAG_COLORS.blue)}>{parsedData.planDataMod.bandwidth}</span>
      )}
      {!hideTrafficVol && parsedData.planDataMod.trafficVol !== "" && (
        <span className={cn(TAG_BASE, TAG_COLORS.green)}>{parsedData.planDataMod.trafficVol}</span>
      )}
      {!hideIPv4IPv6 && parsedData.planDataMod.IPv4 === "1" && (
        <span className={cn(TAG_BASE, TAG_COLORS.purple)}>IPv4</span>
      )}
      {!hideIPv4IPv6 && parsedData.planDataMod.IPv6 === "1" && (
        <span className={cn(TAG_BASE, TAG_COLORS.pink)}>IPv6</span>
      )}
      {parsedData.planDataMod.networkRoute && (
        <span className={cn(TAG_BASE, TAG_COLORS.blue)}>
          {parsedData.planDataMod.networkRoute.split(",").map((route, index) => {
            return route + (index === parsedData.planDataMod!.networkRoute.split(",").length - 1 ? "" : "｜")
          })}
        </span>
      )}
      {extraList.map((extra, index) => {
        const { text, colorClass } = parseExtraTag(extra)
        return (
          <span key={index} className={cn(TAG_BASE, colorClass)}>
            {text}
          </span>
        )
      })}
    </section>
  )
}
