import { SharedClient } from "@/hooks/use-rpc2"
import { useQuery } from "@tanstack/react-query"

const SESSION_SALT = Math.floor(Math.random() * 1_000_000_000)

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
  return raw !== false && raw !== "false" && raw !== "0"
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
  const configEnabled = isGuestPrivacyConfigEnabled()

  const { data: isLoggedIn, isPending } = useQuery({
    queryKey: ["auth-status"],
    queryFn: fetchAuthStatus,
    enabled: configEnabled,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: true,
    retry: false,
  })

  // 配置开启且未登录（或正在校验登录态）时启用脱敏，避免短暂闪现真实信息
  const isGuestMasked = configEnabled && (isPending || isLoggedIn !== true)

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
