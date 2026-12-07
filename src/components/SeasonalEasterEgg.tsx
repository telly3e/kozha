import { useEffect, useRef, useState } from "react"

export type SeasonMode = "spring" | "summer" | "autumn" | "winter" | "off"

const CHANGE_EVENT = "kozha-season-change"
const BREEZE_EVENT = "kozha-season-breeze"
const SEASON_CYCLE: SeasonMode[] = ["spring", "summer", "autumn", "winter", "off"]
const WINTER_ICON = Math.random() < 0.5 ? "🎄" : "☃️"

export const SEASON_META: Record<SeasonMode, { icon: string; zh: string; en: string }> = {
  spring: { icon: "💐", zh: "春 · 落樱", en: "Spring · Sakura" },
  summer: { icon: "🏖️", zh: "夏 · 萤火", en: "Summer · Fireflies" },
  autumn: { icon: "🍂", zh: "秋 · 落叶", en: "Autumn · Leaves" },
  winter: { icon: WINTER_ICON, zh: "冬 · 初雪", en: "Winter · Snow" },
  off: { icon: "👋", zh: "点击触发四季彩蛋", en: "Click for seasonal easter egg" },
}

export function getCurrentNaturalSeason(date = new Date()): Exclude<SeasonMode, "off"> {
  const month = date.getMonth() + 1
  if (month >= 3 && month <= 5) return "spring"
  if (month >= 6 && month <= 8) return "summer"
  if (month >= 9 && month <= 11) return "autumn"
  return "winter"
}

export function isSeasonalEasterEggEnabled(): boolean {
  if (typeof window === "undefined") return true
  const raw = (window as unknown as Record<string, unknown>).EnableSeasonalEasterEgg
  return raw !== false && raw !== "false" && raw !== "0"
}

// 每次打开页面有 33% 概率自动触发当季彩蛋，其余 67% 默认关闭（仍可点击图标手动切换）
let sessionSeasonMode: SeasonMode | null = null

export function getStoredSeasonMode(): SeasonMode {
  if (sessionSeasonMode === null) {
    sessionSeasonMode = Math.random() < 1 / 3 ? getCurrentNaturalSeason() : "off"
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

export function cycleSeasonMode(): SeasonMode {
  const current = getStoredSeasonMode()
  const idx = SEASON_CYCLE.indexOf(current)
  const next = SEASON_CYCLE[(idx + 1) % SEASON_CYCLE.length]
  setSeasonMode(next)
  return next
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
      if (next && SEASON_CYCLE.includes(next)) {
        setMode(next)
      } else {
        setMode(getStoredSeasonMode())
      }
    }
    window.addEventListener(CHANGE_EVENT, onChange)
    return () => window.removeEventListener(CHANGE_EVENT, onChange)
  }, [])

  return mode
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  alpha: number
  angle: number
  spin: number
  phase: number
  phaseSpeed: number
  color: string
  glowColor: string
}

const SPRING_COLORS = ["rgba(255, 206, 222, 1)", "rgba(255, 228, 236, 1)", "rgba(252, 185, 208, 1)"]
const AUTUMN_COLORS = ["rgba(235, 134, 72, 1)", "rgba(214, 94, 62, 1)", "rgba(242, 178, 86, 1)", "rgba(186, 78, 58, 1)"]
const SUMMER_COLORS = [
  { core: "rgba(255, 245, 180, 1)", glow: "rgba(250, 224, 110, 0.55)" },
  { core: "rgba(218, 255, 185, 1)", glow: "rgba(166, 240, 128, 0.45)" },
]

function createParticle(season: Exclude<SeasonMode, "off">, width: number, height: number, randomY: boolean): Particle {
  const x = Math.random() * width
  const y = randomY ? Math.random() * height : season === "summer" ? Math.random() * height : -16 - Math.random() * 60

  if (season === "spring") {
    return {
      x,
      y,
      vx: 0.25 + Math.random() * 0.45,
      vy: 0.45 + Math.random() * 0.55,
      size: 4 + Math.random() * 4.5,
      alpha: 0.35 + Math.random() * 0.4,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.035,
      phase: Math.random() * Math.PI * 2,
      phaseSpeed: 0.015 + Math.random() * 0.015,
      color: SPRING_COLORS[Math.floor(Math.random() * SPRING_COLORS.length)],
      glowColor: "",
    }
  }

  if (season === "summer") {
    const palette = SUMMER_COLORS[Math.floor(Math.random() * SUMMER_COLORS.length)]
    return {
      x,
      y,
      vx: (Math.random() - 0.5) * 0.32,
      vy: -0.18 - Math.random() * 0.22,
      size: 2.2 + Math.random() * 2.4,
      alpha: 0.25 + Math.random() * 0.55,
      angle: 0,
      spin: 0,
      phase: Math.random() * Math.PI * 2,
      phaseSpeed: 0.02 + Math.random() * 0.025,
      color: palette.core,
      glowColor: palette.glow,
    }
  }

  if (season === "autumn") {
    return {
      x,
      y,
      vx: 0.3 + Math.random() * 0.55,
      vy: 0.5 + Math.random() * 0.65,
      size: 5 + Math.random() * 5,
      alpha: 0.38 + Math.random() * 0.42,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.03,
      phase: Math.random() * Math.PI * 2,
      phaseSpeed: 0.014 + Math.random() * 0.016,
      color: AUTUMN_COLORS[Math.floor(Math.random() * AUTUMN_COLORS.length)],
      glowColor: "",
    }
  }

  // winter
  const depth = Math.random()
  return {
    x,
    y,
    vx: (Math.random() - 0.5) * 0.25,
    vy: 0.32 + depth * 0.68,
    size: 1.5 + depth * 2.8,
    alpha: 0.3 + depth * 0.52,
    angle: 0,
    spin: 0,
    phase: Math.random() * Math.PI * 2,
    phaseSpeed: 0.01 + Math.random() * 0.015,
    color: "rgba(255, 255, 255, 1)",
    glowColor: "rgba(235, 245, 255, 0.35)",
  }
}

export function SeasonalCanvas() {
  const mode = useSeasonMode()
  const enabled = isSeasonalEasterEggEnabled()
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!enabled || mode === "off") return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
    if (reduceMotion) return

    let width = window.innerWidth
    let height = window.innerHeight
    let dpr = Math.min(window.devicePixelRatio || 1, 2)
    let windBoost = 0
    let raf = 0

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.round(width * dpr))
      canvas.height = Math.max(1, Math.round(height * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()

    const count = mode === "winter" ? 28 : mode === "summer" ? 20 : 22
    const particles: Particle[] = Array.from({ length: count }, () => createParticle(mode, width, height, true))

    const onBreeze = () => {
      windBoost = 3.2
    }

    const drawParticle = (p: Particle) => {
      ctx.save()
      if (mode === "summer") {
        const pulse = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(p.phase))
        const alpha = p.alpha * pulse
        const radius = p.size * 4.2
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius)
        grad.addColorStop(0, p.color)
        grad.addColorStop(0.35, p.glowColor)
        grad.addColorStop(1, "rgba(255, 255, 200, 0)")
        ctx.globalAlpha = alpha
        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2)
        ctx.fill()
      } else if (mode === "winter") {
        ctx.globalAlpha = p.alpha
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * 1.9)
        grad.addColorStop(0, "rgba(255, 255, 255, 0.95)")
        grad.addColorStop(0.55, "rgba(240, 246, 255, 0.45)")
        grad.addColorStop(1, "rgba(240, 246, 255, 0)")
        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * 1.9, 0, Math.PI * 2)
        ctx.fill()
      } else if (mode === "spring") {
        // 精致小樱花瓣
        ctx.translate(p.x, p.y)
        ctx.rotate(p.angle)
        ctx.globalAlpha = p.alpha
        ctx.fillStyle = p.color
        ctx.beginPath()
        ctx.moveTo(0, -p.size * 0.6)
        ctx.bezierCurveTo(p.size * 0.75, -p.size * 0.8, p.size * 0.9, p.size * 0.35, 0, p.size * 0.75)
        ctx.bezierCurveTo(-p.size * 0.9, p.size * 0.35, -p.size * 0.75, -p.size * 0.8, 0, -p.size * 0.6)
        ctx.fill()
      } else {
        // 秋叶（柔和椭叶形态）
        ctx.translate(p.x, p.y)
        ctx.rotate(p.angle)
        ctx.globalAlpha = p.alpha
        ctx.fillStyle = p.color
        ctx.beginPath()
        ctx.moveTo(0, -p.size * 0.8)
        ctx.quadraticCurveTo(p.size * 0.75, 0, 0, p.size * 0.85)
        ctx.quadraticCurveTo(-p.size * 0.75, 0, 0, -p.size * 0.8)
        ctx.fill()
      }
      ctx.restore()
    }

    const tick = () => {
      raf = 0
      if (document.hidden) return

      ctx.clearRect(0, 0, width, height)
      windBoost *= 0.97

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i]
        p.phase += p.phaseSpeed
        p.angle += p.spin + windBoost * 0.012

        const sway = Math.sin(p.phase) * (mode === "summer" ? 0.35 : 0.45)
        p.x += p.vx + sway + windBoost
        p.y += p.vy + (mode === "summer" ? Math.cos(p.phase * 0.8) * 0.18 : 0)

        drawParticle(p)

        if (mode === "summer") {
          if (p.y < -20) p.y = height + 16
          if (p.x < -20) p.x = width + 16
          if (p.x > width + 20) p.x = -16
        } else {
          if (p.y > height + 20 || p.x > width + 40 || p.x < -40) {
            particles[i] = createParticle(mode, width, height, false)
            if (windBoost > 0.5) {
              particles[i].x = Math.random() * width * 0.8
            }
          }
        }
      }

      raf = requestAnimationFrame(tick)
    }

    const onVisibility = () => {
      if (!document.hidden && !raf) {
        raf = requestAnimationFrame(tick)
      }
    }

    window.addEventListener("resize", resize)
    window.addEventListener(BREEZE_EVENT, onBreeze)
    document.addEventListener("visibilitychange", onVisibility)
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener("resize", resize)
      window.removeEventListener(BREEZE_EVENT, onBreeze)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [enabled, mode])

  if (!enabled || mode === "off") return null

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-10 h-full w-full"
    />
  )
}
