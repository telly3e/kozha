import { ModeToggle } from "@/components/ThemeSwitcher"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { useBackground } from "@/hooks/use-background"
import { useWebSocketContext } from "@/hooks/use-websocket-context"
import { fetchSetting } from "@/lib/nezha-api"
import { cn } from "@/lib/utils"
import NumberFlow, { NumberFlowGroup } from "@number-flow/react"
import { useQuery } from "@tanstack/react-query"
import { AnimatePresence, m } from "framer-motion"
import { ImageMinus, LogIn } from "lucide-react"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"

import { LanguageSwitcher } from "./LanguageSwitcher"
import {
  SEASON_META,
  getTargetSeasonForNow,
  isSeasonalEasterEggEnabled,
  toggleSeasonMode,
  useSeasonMode,
} from "./SeasonalEasterEgg"
import { SearchButton } from "./SearchButton"
import { LoadingSpinner } from "./loading/Loader"
import { Button } from "./ui/button"

function Header() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { backgroundImage, updateBackground } = useBackground()

  const { data: settingData, isLoading } = useQuery({
    queryKey: ["setting"],
    queryFn: () => fetchSetting(),
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  })

  //const { lastMessage, connected } = useWebSocketContext()

  //const onlineCount = connected ? (lastMessage ? JSON.parse(lastMessage.data).online || 0 : 0) : "..."

  const siteName = settingData?.data?.config?.site_name

  // @ts-expect-error CustomLogo is a global variable
  const customLogo = window.CustomLogo || "/favicon.ico"

  const customDesc = settingData?.data?.config?.site_desc || (window as any).CustomDesc || "Komari Monitor"

  const customMobileBackgroundImage = window.CustomMobileBackgroundImage !== "" ? window.CustomMobileBackgroundImage : undefined

  useEffect(() => {
    const link = document.querySelector("link[rel*='icon']") || document.createElement("link")
    // @ts-expect-error set link.type
    link.type = "image/x-icon"
    // @ts-expect-error set link.rel
    link.rel = "shortcut icon"
    // @ts-expect-error set link.href
    link.href = customLogo
    document.getElementsByTagName("head")[0].appendChild(link)
  }, [customLogo])

  useEffect(() => {
    if (siteName) {
      document.title = siteName
    }
  }, [siteName])

  const handleBackgroundToggle = () => {
    if (window.CustomBackgroundImage) {
      // Store the current background image before removing it
      sessionStorage.setItem("savedBackgroundImage", window.CustomBackgroundImage)
      updateBackground(undefined)
    } else {
      // Restore the saved background image
      const savedImage = sessionStorage.getItem("savedBackgroundImage")
      if (savedImage) {
        updateBackground(savedImage)
      }
    }
  }

  const customBackgroundImage = backgroundImage

  return (
    <div className="mx-auto w-full max-w-5xl">
      <section className="flex items-center justify-between header-top">
        <section
          onClick={() => {
            sessionStorage.removeItem("selectedGroup")
            navigate("/")
          }}
          className="cursor-pointer flex items-center sm:text-base text-sm font-medium"
        >
          <div className="mr-1 flex flex-row items-center justify-start header-logo">
            <img
              width={40}
              height={40}
              alt="apple-touch-icon"
              src={customLogo}
              className="relative m-0! border-2 border-transparent h-6 w-6 object-cover object-top p-0!"
            />
          </div>
          {isLoading ? <Skeleton className="h-6 w-20 rounded-[5px] bg-muted-foreground/10 animate-none" /> : siteName || "Komari Monitor"}
          <Separator orientation="vertical" className="mx-2 hidden h-4 w-[1px] md:block" />
          <p className="hidden text-sm font-medium opacity-40 md:block">{customDesc}</p>
        </section>
        <section className="flex items-center gap-2 header-handles">
          <div className="hidden sm:flex items-center gap-2">
            <Links />
            <DashboardLink />
          </div>
          <SearchButton />
          <LanguageSwitcher />
          <ModeToggle />
          {(customBackgroundImage || sessionStorage.getItem("savedBackgroundImage")) && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleBackgroundToggle}
              className={cn("rounded-full px-[9px] bg-white dark:bg-black", {
                "bg-white/70 dark:bg-black/70": customBackgroundImage,
                "hidden sm:block": customMobileBackgroundImage,
              })}
            >
              <ImageMinus className="w-4 h-4" />
            </Button>
          )}
          <a href="/admin" target="_blank">
            <Button
              variant="outline"
              size="sm"
              className={cn("rounded-full px-[9px] bg-white dark:bg-black", {
                "bg-white/70 dark:bg-black/70": customBackgroundImage,
              })}
              title={t("login")}
            >
              {/* {connected ? onlineCount : <Loader visible={true} />} */}
              {/* <p className="text-muted-foreground">{connected ? t("online") : t("offline")}</p> */}
              {/* <span
              className={cn("h-2 w-2 rounded-full bg-green-500", {
                "bg-red-500": !connected,
              })}
            ></span> */}
              <LogIn />
            </Button>
          </a>
        </section>
      </section>
      <div className="w-full flex justify-between sm:hidden mt-1">
        <DashboardLink />
        <Links />
      </div>
      <Overview />
    </div>
  )
}

type links = {
  link: string
  name: string
}

function Links() {
  // @ts-expect-error CustomLinks is a global variable
  const customLinks = window.CustomLinks as string

  let links: links[] | null = null
  if (customLinks) {
    try {
      const parsed = JSON.parse(customLinks)
      if (Array.isArray(parsed)) {
        links = parsed.filter((item): item is links => Boolean(item && typeof item.link === "string" && typeof item.name === "string"))
      }
    } catch {
      console.warn("CustomLinks JSON 格式无效，已忽略")
    }
  }

  if (!links) return null

  return (
    <div className="flex items-center gap-2 w-fit">
      {links.map((link, index) => {
        return (
          <a
            key={index}
            href={link.link}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 text-sm font-medium opacity-50 transition-opacity hover:opacity-100"
          >
            {link.name}
          </a>
        )
      })}
    </div>
  )
}

export function RefreshToast() {
  const { t } = useTranslation()
  const navigate = useNavigate()

  const { needReconnect } = useWebSocketContext()

  if (!needReconnect) {
    return null
  }

  if (needReconnect) {
    sessionStorage.removeItem("needRefresh")
    setTimeout(() => {
      navigate(0)
    }, 1000)
  }

  return (
    <AnimatePresence>
      <m.div
        initial={{ opacity: 0, filter: "blur(10px)", scale: 0.8 }}
        animate={{ opacity: 1, filter: "blur(0px)", scale: 1 }}
        exit={{ opacity: 0, filter: "blur(10px)", scale: 0.8 }}
        transition={{ type: "spring", duration: 0.8 }}
        className="fixed left-1/2 -translate-x-1/2 top-8 z-[999] flex items-center justify-between gap-4 rounded-[50px] border-[1px] border-solid bg-white px-2 py-1.5 shadow-xl shadow-black/5 dark:border-stone-700 dark:bg-stone-800 dark:shadow-none"
      >
        <section className="flex items-center gap-1.5">
          <LoadingSpinner />
          <p className="text-[12.5px] font-medium">{t("refreshing")}...</p>
        </section>
      </m.div>
    </AnimatePresence>
  )
}

function DashboardLink() {
  // 登录交给Komari后台处理
  // const { t } = useTranslation()
  // const { setNeedReconnect } = useWebSocketContext()
  // const previousLoginState = useRef<boolean | null>(null)
  // const {
  //   data: userData,
  //   isFetched,
  //   isLoadingError,
  //   isError,
  //   refetch,
  // } = useQuery({
  //   queryKey: ["login-user"],
  //   queryFn: () => fetchLoginUser(),
  //   refetchOnMount: false,
  //   refetchOnWindowFocus: true,
  //   refetchIntervalInBackground: true,
  //   refetchInterval: 1000 * 30,
  //   retry: 0,
  // })

  // const isLogin = isError ? false : userData ? !!userData?.data?.id && !!document.cookie : false

  // if (isLoadingError) {
  //   previousLoginState.current = isLogin
  // }

  // useEffect(() => {
  //   refetch()
  // }, [document.cookie])

  // useEffect(() => {
  //   if (isFetched || isError) {
  //     // 只有当登录状态发生变化时才设置needReconnect
  //     if (previousLoginState.current !== null && previousLoginState.current !== isLogin) {
  //       setNeedReconnect(true)
  //     }
  //     previousLoginState.current = isLogin
  //   }
  // }, [isLogin])

  return (
    <></>
    // <div className="flex items-center gap-2">
    //   <a
    //     href={"/dashboard"}
    //     rel="noopener noreferrer"
    //     className="flex items-center text-nowrap gap-1 text-sm font-medium opacity-50 transition-opacity hover:opacity-100"
    //   >
    //     {!isLogin && t("login")}
    //     {isLogin && t("dashboard")}
    //   </a>
    // </div>
  )
}

const getClockTime = () => {
  const now = new Date()
  return { hh: now.getHours(), mm: now.getMinutes(), ss: now.getSeconds() }
}

function Overview() {
  const { t, i18n } = useTranslation()
  const seasonMode = useSeasonMode()
  const seasonalEnabled = isSeasonalEasterEggEnabled()
  const isZh = i18n.language?.toLowerCase().startsWith("zh")
  const seasonInfo = SEASON_META[seasonMode]
  const targetSeasonInfo = SEASON_META[getTargetSeasonForNow()]
  const seasonTooltip =
    seasonMode === "off"
      ? isZh
        ? `点击开启「${targetSeasonInfo.zh}」彩蛋`
        : `Click to enable ${targetSeasonInfo.en}`
      : isZh
        ? `${seasonInfo.zh} · 点击关闭彩蛋`
        : `${seasonInfo.en} · Click to turn off`
  const [time, setTime] = useState(getClockTime)

  useEffect(() => {
    const timer = setInterval(() => {
      setTime(getClockTime())
    }, 1000)

    return () => clearInterval(timer)
  }, [])
  return (
    <section className={"mt-10 flex flex-col md:mt-16 header-timer"}>
      <p className="flex items-center gap-1.5 text-base font-semibold">
        {seasonalEnabled ? (
          <button
            type="button"
            onClick={() => toggleSeasonMode()}
            title={seasonTooltip}
            aria-label={isZh ? "开关当季彩蛋" : "Toggle seasonal easter egg"}
            className="inline-flex cursor-pointer select-none items-center justify-center transition-transform duration-200 hover:scale-125 active:scale-95"
          >
            {seasonInfo.icon}
          </button>
        ) : (
          <span>👋</span>
        )}
        <span>{t("overview")}</span>
      </p>
      <div className="flex items-center gap-1.5">
        <p className="text-sm font-medium opacity-50">{t("whereTheTimeIs")}</p>
        <NumberFlowGroup>
          <div style={{ fontVariantNumeric: "tabular-nums" }} className="flex text-sm font-medium mt-0.5">
            <NumberFlow trend={1} value={time.hh} format={{ minimumIntegerDigits: 2 }} />
            <NumberFlow prefix=":" trend={1} value={time.mm} digits={{ 1: { max: 5 } }} format={{ minimumIntegerDigits: 2 }} />
            <p className="mt-[0.5px]">:{time.ss.toString().padStart(2, "0")}</p>
          </div>
        </NumberFlowGroup>
      </div>
    </section>
  )
}
export default Header
