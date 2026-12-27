import { SharedClient } from "@/hooks/use-rpc2"
import { useQuery } from "@tanstack/react-query"
import { useLocation } from "react-router-dom"

const SESSION_SALT = Math.floor(Math.random() * 1_000_000_000)
const PRIVACY_BYPASS_SESSION_KEY = "kozha-privacy-bypass"

const FALSY_PARAM_VALUES = new Set(["0", "false", "off", "no"])
const TRUTHY_PARAM_VALUES = new Set(["1", "true", "on", "yes"])

const ADJECTIVES = [
  "Oak", "Pine", "Cedar", "Maple", "Birch", "Willow", "Moss", "Fern",
  "Frost", "Mist", "Cloud", "Aurora", "Drift", "Breeze", "Dawn", "Dusk",
  "Amber", "Ivory", "Slate", "Silver", "Velvet", "Lumen", "Echo", "Nova",
  "Pulse", "Prism", "Orbit", "Zenith", "Solis", "Vesper", "Zephyr", "Aether",
]

const NOUNS = [
  "Node", "Core", "Edge", "Link", "Gate", "Beacon", "Relay", "Spark",
  "Leaf", "Peak", "Cove", "Vale", "Brook", "Crest", "Glade", "Haven",
]

function hashWithSalt(input: string): number {
  let hash = 2166136261 ^ SESSION_SALT
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function getMaskedServerName(key: string | number): string {
  const h1 = hashWithSalt(String(key))
  const h2 = hashWithSalt(`${key}#2`)
  const adj = ADJECTIVES[h1 % ADJECTIVES.length]
  const noun = NOUNS[h2 % NOUNS.length]
  const num = String(((h1 >>> 8) % 90) + 10)
  return `${adj}-${noun}-${num}`
}

export function isGuestPrivacyConfigEnabled(): boolean {
  if (typeof window === "undefined") return false
  const raw = (window as unknown as Record<string, unknown>).EnableGuestPrivacyMode
  return raw === true || raw === "true" || raw === "1"
}

/**
 * 检查是否通过 URL 参数临时绕过游客隐私脱敏模式（仅当前标签页会话有效，关闭标签页自动恢复）：
 * - 绕过：?privacy=0 / ?privacy=off / ?privacy=false / ?unmask=1 / ?unmask=true
 * - 恢复：?privacy=1 / ?privacy=on / ?privacy=true / ?unmask=0 / ?unmask=false
 */
export function isGuestPrivacyBypassed(search?: string): boolean {
  if (typeof window === "undefined") return false
  try {
    const params = new URLSearchParams(search ?? window.location.search)

    const privacyParam = params.get("privacy")?.trim().toLowerCase()
    if (privacyParam !== undefined) {
      if (FALSY_PARAM_VALUES.has(privacyParam)) {
        sessionStorage.setItem(PRIVACY_BYPASS_SESSION_KEY, "1")
        return true
      }
      if (TRUTHY_PARAM_VALUES.has(privacyParam)) {
        sessionStorage.removeItem(PRIVACY_BYPASS_SESSION_KEY)
        return false
      }
    }

    const unmaskParam = params.get("unmask")?.trim().toLowerCase()
    if (unmaskParam !== undefined) {
      if (unmaskParam === "" || TRUTHY_PARAM_VALUES.has(unmaskParam)) {
        sessionStorage.setItem(PRIVACY_BYPASS_SESSION_KEY, "1")
        return true
      }
      if (FALSY_PARAM_VALUES.has(unmaskParam)) {
        sessionStorage.removeItem(PRIVACY_BYPASS_SESSION_KEY)
        return false
      }
    }

    return sessionStorage.getItem(PRIVACY_BYPASS_SESSION_KEY) === "1"
  } catch {
    return false
  }
}

export async function fetchAuthStatus(): Promise<boolean> {
  try {
    const me: any = await SharedClient().call("common:getMe")
    if (me && !me.error) {
      if (typeof me.logged_in === "boolean") return me.logged_in
      if (typeof me.username === "string" && me.username.trim()) return true
      if (typeof me.uuid === "string" && me.uuid.trim()) return true
    }
  } catch {
    // 回退到 /api/me
  }

  try {
    const res = await fetch("/api/me", { credentials: "same-origin" })
    if (res.ok) {
      const payload: any = await res.json()
      const data = payload?.data ?? payload
      if (typeof data?.logged_in === "boolean") return data.logged_in
      if (typeof data?.username === "string" && data.username.trim()) return true
      if (typeof data?.uuid === "string" && data.uuid.trim()) return true
    }
  } catch {
    // 未登录
  }

  return false
}

export function useGuestPrivacy() {
  const { search } = useLocation()
  const configEnabled = isGuestPrivacyConfigEnabled()
  const bypassed = isGuestPrivacyBypassed(search)

  const { data: isLoggedIn, isPending } = useQuery({
    queryKey: ["auth-status"],
    queryFn: fetchAuthStatus,
    enabled: configEnabled && !bypassed,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: true,
    retry: false,
  })

  // 配置开启、未通过 URL 临时绕过且未登录（或正在校验登录态）时启用脱敏，避免短暂闪现真实信息
  const isGuestMasked = configEnabled && !bypassed && (isPending || isLoggedIn !== true)

  const getDisplayName = (server: { id: number; uuid?: string; name: string }) => {
    if (!isGuestMasked) return server.name
    return getMaskedServerName(server.id)
  }

  return {
    isGuestMasked,
    isLoggedIn: isLoggedIn === true,
    getDisplayName,
  }
}
