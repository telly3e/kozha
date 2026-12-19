import type { SVGProps } from "react"

const SHORT_KEYWORD_MAX_LEN = 4
const shortKeywordRegexCache = new Map<string, RegExp>()

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/**
 * 匹配操作系统关键词：
 * - 长关键词（> 4 字符）直接子串匹配；
 * - 短关键词（<= 4 字符，如 win、deb、arch、nix、bsd、alma、dsm、qts 等）要求左侧不为字母/数字、右侧不为字母，
 *   避免误匹配无关单词内部（如 darwin 误命中 win、aarch64 误命中 arch）。
 */
function matchesOsKeyword(normalizedInput: string, keyword: string): boolean {
  if (keyword.length > SHORT_KEYWORD_MAX_LEN) {
    return normalizedInput.includes(keyword)
  }
  let re = shortKeywordRegexCache.get(keyword)
  if (!re) {
    re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(keyword)}(?:$|[^a-z])`)
    shortKeywordRegexCache.set(keyword, re)
  }
  return re.test(normalizedInput)
}

function matchesAnyKeyword(normalizedInput: string, keywords: string[]): boolean {
  return keywords.some((keyword) => matchesOsKeyword(normalizedInput, keyword))
}

export function isWindowsOs(platform: string): boolean {
  const p = (platform || "").toLowerCase().trim()
  if (!p) return false
  // 排除 macOS / Darwin，避免误判
  if (matchesAnyKeyword(p, ["darwin", "macos", "mac os", "apple"])) return false
  return matchesAnyKeyword(p, ["windows", "win", "microsoft"])
}

interface OsRule {
  logo: string
  name: string
  keywords: string[]
}

const OS_RULES: OsRule[] = [
  { logo: "apple", name: "macOS", keywords: ["darwin", "mac os", "macos", "apple"] },
  { logo: "almalinux", name: "AlmaLinux", keywords: ["almalinux", "alma"] },
  { logo: "alpine", name: "Alpine", keywords: ["alpine"] },
  { logo: "aosc", name: "AOSC OS", keywords: ["aosc"] },
  { logo: "rocky-linux", name: "Rocky Linux", keywords: ["rocky"] },
  { logo: "centos", name: "CentOS", keywords: ["centos", "cent os"] },
  { logo: "redhat", name: "Oracle Linux", keywords: ["oracle"] },
  { logo: "redhat", name: "Red Hat", keywords: ["amazon linux", "amazon", "rhel", "red hat", "redhat"] },
  { logo: "fedora", name: "Fedora", keywords: ["fedora"] },
  { logo: "opensuse", name: "openSUSE", keywords: ["opensuse", "suse"] },
  { logo: "archlinux", name: "Arch Linux", keywords: ["archlinux", "arch linux", "arch"] },
  { logo: "artix", name: "Artix", keywords: ["artix"] },
  { logo: "manjaro", name: "Manjaro", keywords: ["manjaro"] },
  { logo: "kali-linux", name: "Kali Linux", keywords: ["kali", "kail"] },
  { logo: "linuxmint", name: "Linux Mint", keywords: ["linux mint", "linuxmint", "mint"] },
  { logo: "pop-os", name: "Pop!_OS", keywords: ["pop-os", "pop!_os", "popos"] },
  { logo: "elementary", name: "elementaryOS", keywords: ["elementary"] },
  { logo: "zorin", name: "Zorin", keywords: ["zorin"] },
  { logo: "deepin", name: "Deepin", keywords: ["deepin"] },
  { logo: "ubuntu", name: "Ubuntu", keywords: ["ubuntu"] },
  { logo: "debian", name: "Proxmox VE", keywords: ["proxmox", "pve"] },
  { logo: "debian", name: "Armbian", keywords: ["armbian"] },
  { logo: "debian", name: "fnOS", keywords: ["fnos", "fnnas"] },
  { logo: "devuan", name: "Devuan", keywords: ["devuan"] },
  { logo: "raspberry-pi", name: "Raspberry Pi OS", keywords: ["raspbian", "raspberry"] },
  { logo: "debian", name: "Debian", keywords: ["debian", "deb"] },
  { logo: "nixos", name: "NixOS", keywords: ["nixos", "nix os", "nix"] },
  { logo: "freebsd", name: "FreeBSD", keywords: ["freebsd"] },
  { logo: "openbsd", name: "OpenBSD", keywords: ["openbsd"] },
  { logo: "gentoo", name: "Gentoo", keywords: ["gentoo"] },
  { logo: "void", name: "Void", keywords: ["void"] },
  { logo: "slackware", name: "Unraid", keywords: ["unraid"] },
  { logo: "slackware", name: "Slackware", keywords: ["slackware"] },
  { logo: "coreos", name: "CoreOS", keywords: ["coreos"] },
  { logo: "solus", name: "Solus", keywords: ["solus"] },
  { logo: "mageia", name: "Mageia", keywords: ["mageia"] },
  { logo: "illumos", name: "illumos", keywords: ["illumos"] },
  { logo: "gnu-guix", name: "Guix", keywords: ["gnu-guix", "guix"] },
  { logo: "tux", name: "iStoreOS", keywords: ["istoreos", "istore"] },
  { logo: "tux", name: "ImmortalWrt", keywords: ["immortalwrt", "immortal"] },
  { logo: "tux", name: "OpenWrt", keywords: ["openwrt", "open wrt", "open-wrt", "qwrt"] },
  { logo: "tux", name: "Synology DSM", keywords: ["synology", "dsm"] },
  { logo: "tux", name: "QTS", keywords: ["quts", "qnap", "qts"] },
  { logo: "tux", name: "OpenCloudOS", keywords: ["opencloud"] },
  { logo: "tux", name: "openEuler", keywords: ["openeuler"] },
  { logo: "tux", name: "EulerOS", keywords: ["euleros", "euler os", "huawei"] },
  { logo: "tux", name: "Alibaba Linux", keywords: ["aliyun", "alinux", "alibaba"] },
]

const KNOWN_FONT_LOGOS = new Set([
  "almalinux",
  "alpine",
  "aosc",
  "apple",
  "archlinux",
  "archlabs",
  "artix",
  "budgie",
  "centos",
  "coreos",
  "debian",
  "deepin",
  "devuan",
  "docker",
  "elementary",
  "fedora",
  "ferris",
  "flathub",
  "freebsd",
  "gentoo",
  "gnu-guix",
  "illumos",
  "kali-linux",
  "linuxmint",
  "mageia",
  "mandriva",
  "manjaro",
  "nixos",
  "openbsd",
  "opensuse",
  "pop-os",
  "raspberry-pi",
  "redhat",
  "rocky-linux",
  "sabayon",
  "slackware",
  "snappy",
  "solus",
  "tux",
  "ubuntu",
  "void",
  "zorin",
])

export function GetFontLogoClass(platform: string): string {
  const p = (platform || "").toLowerCase().trim()
  if (!p) return "tux"
  if (KNOWN_FONT_LOGOS.has(p)) return p

  for (const rule of OS_RULES) {
    if (matchesAnyKeyword(p, rule.keywords)) {
      return rule.logo
    }
  }

  return "tux"
}

export function GetOsName(platform: string): string {
  const p = (platform || "").toLowerCase().trim()
  if (!p) return "Linux"
  if (isWindowsOs(p)) return "Windows"

  for (const rule of OS_RULES) {
    if (matchesAnyKeyword(p, rule.keywords)) {
      return rule.name
    }
  }

  if (KNOWN_FONT_LOGOS.has(p)) {
    return p.charAt(0).toUpperCase() + p.slice(1)
  }

  return "Linux"
}

export function MageMicrosoftWindows(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" {...props}>
      <path
        fill="currentColor"
        d="M2.75 7.189V2.865c0-.102 0-.115.115-.115h8.622c.128 0 .14 0 .14.128V11.5c0 .128 0 .128-.14.128H2.865c-.102 0-.115 0-.115-.116zM7.189 21.25H2.865c-.102 0-.115 0-.115-.116V12.59c0-.128 0-.128.128-.128h8.635c.102 0 .115 0 .115.115v8.57c0 .09 0 .103-.116.103zM21.25 7.189v4.31c0 .116 0 .116-.116.116h-8.557c-.102 0-.128 0-.128-.115V2.865c0-.09 0-.102.115-.102h8.48c.206 0 .206 0 .206.205zm-8.763 9.661v-4.273c0-.09 0-.115.103-.09h8.621c.026 0 0 .09 0 .142v8.518a.06.06 0 0 1-.017.06a.06.06 0 0 1-.06.017H12.54s-.09 0-.077-.09V16.85z"
      ></path>
    </svg>
  )
}
