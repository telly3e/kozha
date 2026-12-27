import { useEffect, useState } from "react"

import autumnFallEffectUrl from "@/assets/seasonal/pixiv-autumn-fall.webp"
import halloweenEffectUrl from "@/assets/seasonal/pixiv-halloween.webp"
import springSakuraEffectUrl from "@/assets/seasonal/pixiv-spring-sakura.webp"
import summerGlowEffectUrl from "@/assets/seasonal/pixiv-summer-glow.webp"
import valentineEffectUrl from "@/assets/seasonal/pixiv-valentine.webp"
import winterSnowEffectUrl from "@/assets/seasonal/pixiv-winter-snow.webp"

export type SeasonMode = "spring" | "summer" | "autumn" | "winter" | "halloween" | "valentine" | "off"

export type ActiveSeason = Exclude<SeasonMode, "off">

const CHANGE_EVENT = "kozha-season-change"
const BREEZE_EVENT = "kozha-season-breeze"
const ACTIVE_SEASONS: ActiveSeason[] = ["spring", "summer", "autumn", "winter", "halloween", "valentine"]
const ALL_MODES: SeasonMode[] = [...ACTIVE_SEASONS, "off"]

// 触发概率配置：圣诞节、万圣节与情人节必定触发；冬季保持 33%；春/夏/秋调低至 15%
const WINTER_TRIGGER_PROBABILITY = 1 / 3
const OTHER_EFFECT_TRIGGER_PROBABILITY = 0.15

export function isChristmasDate(date = new Date()): boolean {
  const month = date.getMonth() + 1
  const day = date.getDate()
  return month === 12 && (day === 24 || day === 25)
}

export function isHalloweenDate(date = new Date()): boolean {
  const month = date.getMonth() + 1
  const day = date.getDate()
  return month === 10 && day === 31
}

export function isValentineDate(date = new Date()): boolean {
  const month = date.getMonth() + 1
  const day = date.getDate()
  return month === 2 && day === 14
}

const WINTER_ICON = isChristmasDate() ? "🎄" : Math.random() < 0.5 ? "🎄" : "☃️"

export const SEASON_META: Record<SeasonMode, { icon: string; zh: string; en: string }> = {
  spring: { icon: "💐", zh: "春 · 落樱", en: "Spring · Sakura" },
  summer: { icon: "🏖️", zh: "夏 · 萤火", en: "Summer · Fireflies" },
  autumn: { icon: "🍂", zh: "秋 · 落叶", en: "Autumn · Leaves" },
  winter: {
    icon: WINTER_ICON,
    zh: isChristmasDate() ? "圣诞 · 初雪" : "冬 · 初雪",
    en: isChristmasDate() ? "Christmas · Snow" : "Winter · Snow",
  },
  halloween: { icon: "🎃", zh: "万圣节 · 惊魂夜", en: "Halloween" },
  valentine: { icon: "💝", zh: "情人节 · 心动", en: "Valentine's Day" },
  off: { icon: "👋", zh: "点击开启当季彩蛋", en: "Click to enable seasonal easter egg" },
}

const SEASON_EFFECT_ASSETS: Record<ActiveSeason, { src: string; tileSize: number; fit: "tile" | "cover" }> = {
  spring: { src: springSakuraEffectUrl, tileSize: 800, fit: "tile" },
  summer: { src: summerGlowEffectUrl, tileSize: 600, fit: "tile" },
  autumn: { src: autumnFallEffectUrl, tileSize: 500, fit: "tile" },
  winter: { src: winterSnowEffectUrl, tileSize: 600, fit: "tile" },
  halloween: { src: halloweenEffectUrl, tileSize: 800, fit: "tile" },
  valentine: { src: valentineEffectUrl, tileSize: 800, fit: "cover" },
}

export function getCurrentNaturalSeason(date = new Date()): ActiveSeason {
  if (isValentineDate(date)) return "valentine"
  if (isHalloweenDate(date)) return "halloween"
  const month = date.getMonth() + 1
  if (month >= 3 && month <= 5) return "spring"
  if (month >= 6 && month <= 8) return "summer"
  if (month >= 9 && month <= 11) return "autumn"
  return "winter"
}

const SEASON_PARAM_ALIASES: Record<string, SeasonMode> = {
  spring: "spring",
  sakura: "spring",
  summer: "summer",
  glow: "summer",
  firefly: "summer",
  autumn: "autumn",
  fall: "autumn",
  winter: "winter",
  snow: "winter",
  christmas: "winter",
  xmas: "winter",
  halloween: "halloween",
  valentine: "valentine",
  off: "off",
  none: "off",
  "0": "off",
}

function getSeasonParamFromUrl(): SeasonMode | null {
  if (typeof window === "undefined") return null
  try {
    const raw = new URLSearchParams(window.location.search).get("season")?.trim().toLowerCase()
    if (raw && raw in SEASON_PARAM_ALIASES) {
      return SEASON_PARAM_ALIASES[raw]
    }
  } catch {
    // ignore malformed URL
  }
  return null
}

/**
 * 获取当前应对应的目标特效（默认严格按当前日期识别；若 URL 显式带 ?season=xxx 则优先展示指定特效）
 */
export function getTargetSeasonForNow(date = new Date()): ActiveSeason {
  const fromUrl = getSeasonParamFromUrl()
  if (fromUrl && fromUrl !== "off") return fromUrl
  return getCurrentNaturalSeason(date)
}

export function getSeasonTriggerProbability(season: ActiveSeason, date = new Date()): number {
  if (season === "halloween" || season === "valentine") return 1
  if (season === "winter") {
    return isChristmasDate(date) ? 1 : WINTER_TRIGGER_PROBABILITY
  }
  return OTHER_EFFECT_TRIGGER_PROBABILITY
}

export function isSeasonalEasterEggEnabled(): boolean {
  if (typeof window === "undefined") return true
  const raw = (window as unknown as Record<string, unknown>).EnableSeasonalEasterEgg
  return raw !== false && raw !== "false" && raw !== "0"
}

// 每次打开页面仅按当前时间对应的特效以对应概率触发（圣诞节、万圣节与情人节必定触发）；点击图标仅在开/关之间切换
let sessionSeasonMode: SeasonMode | null = null

export function getStoredSeasonMode(): SeasonMode {
  if (sessionSeasonMode === null) {
    const fromUrl = getSeasonParamFromUrl()
    if (fromUrl !== null) {
      sessionSeasonMode = fromUrl
    } else {
      const now = new Date()
      const target = getCurrentNaturalSeason(now)
      const probability = getSeasonTriggerProbability(target, now)
      sessionSeasonMode = Math.random() < probability ? target : "off"
    }
  }
  return sessionSeasonMode
}

export function setSeasonMode(mode: SeasonMode) {
  sessionSeasonMode = mode
  if (typeof window === "undefined") return
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: mode }))
  if (mode !== "off") {
    triggerSeasonBreeze()
  }
}

/**
 * 点击 emoji 仅在「当前时间符合的特效」开启 / 关闭之间切换，不会切换到其他季节或节日
 */
export function toggleSeasonMode(): SeasonMode {
  const current = getStoredSeasonMode()
  const next: SeasonMode = current === "off" ? getTargetSeasonForNow() : "off"
  setSeasonMode(next)
  return next
}

/** @deprecated 请优先使用 toggleSeasonMode，保留同名导出兼容旧引用 */
export function cycleSeasonMode(): SeasonMode {
  return toggleSeasonMode()
}

export function triggerSeasonBreeze() {
  if (typeof window === "undefined") return
  window.dispatchEvent(new CustomEvent(BREEZE_EVENT))
}

export function useSeasonMode(): SeasonMode {
  const [mode, setMode] = useState<SeasonMode>(getStoredSeasonMode)

  useEffect(() => {
    const onChange = (e: Event) => {
      const next = (e as CustomEvent<SeasonMode>).detail
      if (next && ALL_MODES.includes(next)) {
        setMode(next)
      } else {
        setMode(getStoredSeasonMode())
      }
    }
    const onPopState = () => {
      const fromUrl = getSeasonParamFromUrl()
      if (fromUrl !== null) {
        sessionSeasonMode = fromUrl
        setMode(fromUrl)
      }
    }
    window.addEventListener(CHANGE_EVENT, onChange)
    window.addEventListener("popstate", onPopState)
    return () => {
      window.removeEventListener(CHANGE_EVENT, onChange)
      window.removeEventListener("popstate", onPopState)
    }
  }, [])

  return mode
}

function getGridForTile(tileSize: number): { cols: number; rows: number } {
  if (typeof window === "undefined") return { cols: 2, rows: 2 }
  return {
    cols: Math.max(1, Math.ceil(window.innerWidth / tileSize)),
    rows: Math.max(1, Math.ceil(window.innerHeight / tileSize)),
  }
}

function PixivSeasonalOverlay({ season }: { season: ActiveSeason }) {
  const { src, tileSize, fit } = SEASON_EFFECT_ASSETS[season]
  const [grid, setGrid] = useState(() => getGridForTile(tileSize))
  const [reducedMotion, setReducedMotion] = useState(
    () => typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false),
  )

  useEffect(() => {
    setGrid(getGridForTile(tileSize))

    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)")
    const onMqChange = () => setReducedMotion(mq?.matches ?? false)
    mq?.addEventListener?.("change", onMqChange)

    const onResize = () => {
      setGrid(getGridForTile(tileSize))
    }
    window.addEventListener("resize", onResize)
    return () => {
      mq?.removeEventListener?.("change", onMqChange)
      window.removeEventListener("resize", onResize)
    }
  }, [tileSize])

  if (reducedMotion) return null

  const zIndexClass = season === "winter" ? "z-30" : "z-10"

  if (fit === "cover") {
    return (
      <div aria-hidden="true" className={`pointer-events-none fixed inset-0 ${zIndexClass} overflow-hidden`}>
        <img
          key={season}
          src={src}
          alt=""
          decoding="async"
          draggable={false}
          className="block h-full w-full select-none object-cover"
        />
      </div>
    )
  }

  const total = grid.cols * grid.rows
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 ${zIndexClass} overflow-hidden`}
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${grid.cols}, ${tileSize}px)`,
        gridTemplateRows: `repeat(${grid.rows}, ${tileSize}px)`,
      }}
    >
      {Array.from({ length: total }, (_, idx) => (
        <img
          key={`${season}-${idx}`}
          src={src}
          alt=""
          decoding="async"
          draggable={false}
          width={tileSize}
          height={tileSize}
          style={{ width: tileSize, height: tileSize }}
          className="block select-none"
        />
      ))}
    </div>
  )
}

export function SeasonalCanvas() {
  const mode = useSeasonMode()
  const enabled = isSeasonalEasterEggEnabled()

  if (!enabled || mode === "off") return null

  return <PixivSeasonalOverlay season={mode} />
}
