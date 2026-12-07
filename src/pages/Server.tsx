import AssetSummaryWidget from "@/components/AssetSummaryWidget"
import GroupSwitch from "@/components/GroupSwitch"
import ServerFlag from "@/components/ServerFlag"
import ServerCard from "@/components/ServerCard"
import ServerCardInline from "@/components/ServerCardInline"
import ServerOverview from "@/components/ServerOverview"
import VisitorCapsuleBar from "@/components/VisitorCapsuleBar"
import { Loader } from "@/components/loading/Loader"
import { GlideSelect } from "@/components/ui/glide-select"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { SORT_ORDERS, SORT_TYPES, SortOrder, SortType } from "@/context/sort-context"
import { useGuestPrivacy } from "@/hooks/use-guest-privacy"
import { useSort } from "@/hooks/use-sort"
import { useStatus } from "@/hooks/use-status"
import { useWebSocketContext } from "@/hooks/use-websocket-context"
import { fetchServerGroup } from "@/lib/nezha-api"
import { ALL_REGIONS, canShowRegionFlag, getRegionOptions, getServerRegionCode } from "@/lib/region"
import { cn, formatNezhaInfo } from "@/lib/utils"
import { NezhaWebsocketResponse } from "@/types/nezha-api"
import { ServerGroup } from "@/types/nezha-api"
import { ArrowDownIcon, ArrowUpIcon, ArrowsUpDownIcon, ChartBarSquareIcon, MapIcon, MapPinIcon, ViewColumnsIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { useQuery } from "@tanstack/react-query"
import { Suspense, lazy, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

const GlobalMap = lazy(() => import("@/components/GlobalMap"))
const ServiceTracker = lazy(() => import("@/components/ServiceTracker").then((m) => ({ default: m.ServiceTracker })))

export default function Servers() {
  const { t, i18n } = useTranslation()
  const { sortType, sortOrder, setSortOrder, setSortType } = useSort()
  const { data: groupData } = useQuery({
    queryKey: ["server-group"],
    queryFn: () => fetchServerGroup(),
  })
  const { lastMessage, connected } = useWebSocketContext()
  const { status } = useStatus()
  const { isGuestMasked } = useGuestPrivacy()
  const [showServices, setShowServices] = useState<string>("0")
  const [showMap, setShowMap] = useState<string>("0")
  const [inline, setInline] = useState<string>("0")
  const containerRef = useRef<HTMLDivElement>(null)
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false)
  const [currentGroup, setCurrentGroup] = useState<string>("All")
  const [currentRegion, setCurrentRegion] = useState<string>(ALL_REGIONS)

  const themeSettings = window as unknown as Record<string, unknown>
  const canShowServicesControl = themeSettings.ForceShowServices === true
  const showVisitorCapsule = themeSettings.ShowVisitorCapsule === true
  const showAssetCard = themeSettings.ShowAssetCard === true

  const restoreScrollPosition = () => {
    const savedPosition = sessionStorage.getItem("scrollPosition")
    if (savedPosition && containerRef.current) {
      containerRef.current.scrollTop = Number(savedPosition)
    }
  }

  const handleTagChange = (newGroup: string) => {
    setCurrentGroup(newGroup)
    sessionStorage.setItem("selectedGroup", newGroup)
    sessionStorage.setItem("scrollPosition", String(containerRef.current?.scrollTop || 0))
  }

  const handleRegionChange = (newRegion: string) => {
    setCurrentRegion(newRegion)
    sessionStorage.setItem("selectedRegion", newRegion)
    sessionStorage.setItem("scrollPosition", String(containerRef.current?.scrollTop || 0))
  }

  useEffect(() => {
    const showServicesState = localStorage.getItem("showServices")
    if (canShowServicesControl) {
      setShowServices("1")
    } else if (showServicesState !== null) {
      setShowServices("0")
    }
  }, [canShowServicesControl])

  useEffect(() => {
    const checkInlineSettings = () => {
      const isMobile = window.innerWidth < 768

      if (!isMobile) {
        const inlineState = localStorage.getItem("inline")
        if (window.ForceCardInline) {
          setInline("1")
        } else if (inlineState !== null) {
          setInline(inlineState)
        }
      }
    }

    checkInlineSettings()

    window.addEventListener("resize", checkInlineSettings)

    return () => {
      window.removeEventListener("resize", checkInlineSettings)
    }
  }, [])

  useEffect(() => {
    const showMapState = localStorage.getItem("showMap")
    if (window.ForceShowMap) {
      setShowMap("1")
    } else if (showMapState !== null) {
      setShowMap(showMapState)
    }
  }, [])

  useEffect(() => {
    const savedGroup = sessionStorage.getItem("selectedGroup") || "All"
    const savedRegion = sessionStorage.getItem("selectedRegion") || ALL_REGIONS
    setCurrentGroup(savedGroup)
    setCurrentRegion(savedRegion)

    restoreScrollPosition()
  }, [])

  const nezhaWsData = lastMessage ? (JSON.parse(lastMessage.data) as NezhaWebsocketResponse) : null

  const groupTabs = [
    "All",
    ...(groupData?.data
      ?.filter((item: ServerGroup) => {
        return Array.isArray(item.servers) && item.servers.some((serverId) => nezhaWsData?.servers?.some((server) => server.id === serverId))
      })
      ?.map((item: ServerGroup) => item.group.name) || []),
  ]
  if (!connected && !lastMessage) {
    return (
      <div className="flex flex-col items-center min-h-96 justify-center ">
        <div className="font-semibold flex items-center gap-2 text-sm">
          <Loader visible={true} />
          {/* {t("info.websocketConnecting")} */}
        </div>
      </div>
    )
  }

  if (!nezhaWsData) {
    return (
      <div className="flex flex-col items-center justify-center ">
        <p className="font-semibold text-sm">{t("info.processing")}</p>
      </div>
    )
  }

  const groupFilteredServers =
    nezhaWsData?.servers?.filter((server) => {
      if (currentGroup === "All") return true
      const group = groupData?.data?.find(
        (g: ServerGroup) => g.group.name === currentGroup && Array.isArray(g.servers) && g.servers.includes(server.id),
      )
      return !!group
    }) || []
  const regionLocale = i18n.language?.toLowerCase().startsWith("zh") ? "zh" : "en"
  const regionOptions = getRegionOptions(groupFilteredServers, regionLocale)
  const activeRegion = regionOptions.some((region) => region.code === currentRegion) ? currentRegion : ALL_REGIONS
  const selectedRegion = regionOptions.find((region) => region.code === activeRegion) || regionOptions[0]
  const formatGroupLabel = (group: string) => (group === "All" ? t("toolbar.all", "全部") : group)
  const getRegionTriggerLabel = (region?: { code: string; name: string }) => {
    if (!region || region.code === ALL_REGIONS) return t("toolbar.region", regionLocale === "zh" ? "地区" : "Region")
    return region.name || region.code.toUpperCase()
  }
  const getRegionMenuLabel = (region?: { code: string; name: string }) => {
    if (!region || region.code === ALL_REGIONS) return regionLocale === "zh" ? "所有地区" : "All Regions"
    return region.name || region.code.toUpperCase()
  }
  const isRegionFiltered = activeRegion !== ALL_REGIONS
  const isSortActive = sortType !== "default"
  const getSortTypeLabel = (type: string) => t(`toolbar.sortTypes.${type}`, type)
  const getSortOrderLabel = (order: string) => t(`toolbar.sortOrders.${order}`, order)
  const regionFilteredServers =
    activeRegion === ALL_REGIONS ? groupFilteredServers : groupFilteredServers.filter((server) => getServerRegionCode(server) === activeRegion)
  let filteredServers = regionFilteredServers

  const totalServers = filteredServers.length || 0
  const onlineServers = filteredServers.filter((server) => formatNezhaInfo(nezhaWsData.now, server).online)?.length || 0
  const offlineServers = filteredServers.filter((server) => !formatNezhaInfo(nezhaWsData.now, server).online)?.length || 0
  const up =
    filteredServers.reduce(
      (total, server) => (formatNezhaInfo(nezhaWsData.now, server).online ? total + (server.state?.net_out_transfer ?? 0) : total),
      0,
    ) || 0
  const down =
    filteredServers.reduce(
      (total, server) => (formatNezhaInfo(nezhaWsData.now, server).online ? total + (server.state?.net_in_transfer ?? 0) : total),
      0,
    ) || 0

  const upSpeed =
    filteredServers.reduce(
      (total, server) => (formatNezhaInfo(nezhaWsData.now, server).online ? total + (server.state?.net_out_speed ?? 0) : total),
      0,
    ) || 0
  const downSpeed =
    filteredServers.reduce(
      (total, server) => (formatNezhaInfo(nezhaWsData.now, server).online ? total + (server.state?.net_in_speed ?? 0) : total),
      0,
    ) || 0

  filteredServers =
    status === "all"
      ? filteredServers
      : filteredServers.filter((server) => [status].includes(formatNezhaInfo(nezhaWsData.now, server).online ? "online" : "offline"))

  filteredServers = filteredServers.sort((a, b) => {
    const serverAInfo = formatNezhaInfo(nezhaWsData.now, a)
    const serverBInfo = formatNezhaInfo(nezhaWsData.now, b)

    if (sortType !== "name") {
      // 仅在非 "name" 排序时，先按在线状态排序
      if (!serverAInfo.online && serverBInfo.online) return 1
      if (serverAInfo.online && !serverBInfo.online) return -1
      if (!serverAInfo.online && !serverBInfo.online) {
        // 如果两者都离线，可以继续按照其他条件排序，或者保持原序
        // 这里选择保持原序
        return 0
      }
    }

    let comparison = 0

    switch (sortType) {
      case "name":
        comparison = a.name.localeCompare(b.name)
        break
      case "uptime":
        comparison = (a.state?.uptime ?? 0) - (b.state?.uptime ?? 0)
        break
      case "system":
        comparison = a.host.platform.localeCompare(b.host.platform)
        break
      case "cpu":
        comparison = (a.state?.cpu ?? 0) - (b.state?.cpu ?? 0)
        break
      case "mem":
        comparison = (formatNezhaInfo(nezhaWsData.now, a).mem ?? 0) - (formatNezhaInfo(nezhaWsData.now, b).mem ?? 0)
        break
      case "disk":
        comparison = (formatNezhaInfo(nezhaWsData.now, a).disk ?? 0) - (formatNezhaInfo(nezhaWsData.now, b).disk ?? 0)
        break
      case "up":
        comparison = (a.state?.net_out_speed ?? 0) - (b.state?.net_out_speed ?? 0)
        break
      case "down":
        comparison = (a.state?.net_in_speed ?? 0) - (b.state?.net_in_speed ?? 0)
        break
      case "up total":
        comparison = (a.state?.net_out_transfer ?? 0) - (b.state?.net_out_transfer ?? 0)
        break
      case "down total":
        comparison = (a.state?.net_in_transfer ?? 0) - (b.state?.net_in_transfer ?? 0)
        break
      default:
        comparison = (a.display_index ?? 0) - (b.display_index ?? 0)
    }

    return sortOrder === "asc" ? comparison : -comparison
  })

  return (
    <div className="mx-auto w-full max-w-5xl px-0">
      <ServerOverview
        total={totalServers}
        online={onlineServers}
        offline={offlineServers}
        up={up}
        down={down}
        upSpeed={upSpeed}
        downSpeed={downSpeed}
      />
      {showVisitorCapsule && <VisitorCapsuleBar />}
      {showAssetCard && !isGuestMasked && <AssetSummaryWidget now={nezhaWsData.now} servers={regionFilteredServers} />}
      <div className="mt-6 flex flex-wrap items-center gap-2 server-overview-controls">
        {/* 左侧视图开关组合胶囊 */}
        <div className="inline-flex h-9 shrink-0 items-center gap-0.5 rounded-full border border-black/[0.06] bg-white/75 p-[3px] shadow-sm backdrop-blur-md dark:border-white/[0.08] dark:bg-stone-900/65">
          <button
            type="button"
            title={t("toolbar.toggleMap", "显示/隐藏全球地图")}
            aria-label={t("toolbar.toggleMap", "显示/隐藏全球地图")}
            onClick={() => {
              setShowMap(showMap === "0" ? "1" : "0")
              localStorage.setItem("showMap", showMap === "0" ? "1" : "0")
            }}
            className={cn(
              "flex h-[28px] w-[28px] cursor-pointer items-center justify-center rounded-full transition-all",
              showMap === "1"
                ? "bg-stone-900 text-white shadow-sm dark:bg-white dark:text-stone-900"
                : "text-stone-600 hover:bg-black/[0.05] hover:text-stone-900 dark:text-stone-300 dark:hover:bg-white/[0.08] dark:hover:text-white",
            )}
          >
            <MapIcon className="size-[14px]" />
          </button>
          {canShowServicesControl && (
            <button
              type="button"
              title={t("toolbar.toggleServices", "显示/隐藏服务监控")}
              aria-label={t("toolbar.toggleServices", "显示/隐藏服务监控")}
              onClick={() => {
                setShowServices(showServices === "0" ? "1" : "0")
                localStorage.setItem("showServices", showServices === "0" ? "1" : "0")
              }}
              className={cn(
                "flex h-[28px] w-[28px] cursor-pointer items-center justify-center rounded-full transition-all",
                showServices === "1"
                  ? "bg-stone-900 text-white shadow-sm dark:bg-white dark:text-stone-900"
                  : "text-stone-600 hover:bg-black/[0.05] hover:text-stone-900 dark:text-stone-300 dark:hover:bg-white/[0.08] dark:hover:text-white",
              )}
            >
              <ChartBarSquareIcon className="size-[14px]" />
            </button>
          )}
          <button
            type="button"
            title={t("toolbar.toggleInline", "切换行内/卡片布局")}
            aria-label={t("toolbar.toggleInline", "切换行内/卡片布局")}
            onClick={() => {
              setInline(inline === "0" ? "1" : "0")
              localStorage.setItem("inline", inline === "0" ? "1" : "0")
            }}
            className={cn(
              "flex h-[28px] w-[28px] cursor-pointer items-center justify-center rounded-full transition-all",
              inline === "1"
                ? "bg-stone-900 text-white shadow-sm dark:bg-white dark:text-stone-900"
                : "text-stone-600 hover:bg-black/[0.05] hover:text-stone-900 dark:text-stone-300 dark:hover:bg-white/[0.08] dark:hover:text-white",
            )}
          >
            <ViewColumnsIcon className="size-[14px]" />
          </button>
        </div>

        {/* 移动端分组下拉（Glide Select） */}
        {groupTabs.length > 1 && (
          <div className="z-30 sm:hidden">
            <GlideSelect
              value={currentGroup}
              onValueChange={handleTagChange}
              ariaLabel={t("toolbar.all", "分组")}
              options={groupTabs.map((group) => ({
                value: group,
                label: formatGroupLabel(group),
              }))}
              triggerContent={<span className="min-w-0 truncate leading-none">{formatGroupLabel(currentGroup)}</span>}
              triggerClassName="h-9 min-w-[76px] max-w-[min(16rem,calc(100vw-2rem))] rounded-full border border-black/[0.06] bg-white/75 px-3.5 text-[13px] font-medium text-stone-800 shadow-sm backdrop-blur-md hover:bg-white/90 dark:border-white/[0.08] dark:bg-stone-900/65 dark:text-stone-100 dark:hover:bg-stone-800/80"
            />
          </div>
        )}

        {/* 桌面端分组橡胶滑动胶囊（Rubber Segment） */}
        {groupTabs.length > 1 && (
          <div className="hidden max-w-full min-w-0 sm:block">
            <GroupSwitch tabs={groupTabs} currentTab={currentGroup} setCurrentTab={handleTagChange} formatLabel={formatGroupLabel} />
          </div>
        )}

        {/* 地区筛选胶囊（Glide Select + 选中高亮 + 一键清除） */}
        {regionOptions.length > 1 && (
          <div className="z-30 inline-flex items-center">
            <div
              className={cn(
                "inline-flex h-9 items-center rounded-full border shadow-sm backdrop-blur-md transition-colors",
                isRegionFiltered
                  ? "border-black/15 bg-white text-stone-950 dark:border-white/20 dark:bg-stone-800 dark:text-white"
                  : "border-black/[0.06] bg-white/75 text-stone-700 hover:bg-white/90 dark:border-white/[0.08] dark:bg-stone-900/65 dark:text-stone-200 dark:hover:bg-stone-800/80",
              )}
            >
              <GlideSelect
                value={activeRegion}
                onValueChange={handleRegionChange}
                ariaLabel={t("toolbar.region", "地区")}
                options={regionOptions.map((region) => ({
                  value: region.code,
                  label: getRegionMenuLabel(region),
                  icon:
                    region.code !== ALL_REGIONS && canShowRegionFlag(region.code) ? (
                      <ServerFlag country_code={region.code} className="text-[14px] leading-none" />
                    ) : undefined,
                  meta: region.count,
                }))}
                triggerContent={
                  <>
                    {canShowRegionFlag(activeRegion) ? (
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                        <ServerFlag country_code={activeRegion} className="text-[14px] leading-none" />
                      </span>
                    ) : (
                      <MapPinIcon className="size-[14px] shrink-0 text-stone-500 dark:text-stone-400" />
                    )}
                    <span className="min-w-0 truncate leading-none">{getRegionTriggerLabel(selectedRegion)}</span>
                  </>
                }
                triggerClassName={cn(
                  "h-full max-w-[min(14rem,calc(100vw-4rem))] rounded-full bg-transparent px-3 text-[13px] font-medium text-inherit",
                  isRegionFiltered ? "pr-2" : "pr-2.5",
                )}
                menuClassName="min-w-[164px]"
              />
              {isRegionFiltered && (
                <button
                  type="button"
                  title={t("toolbar.clearRegion", "清除地区筛选")}
                  aria-label={t("toolbar.clearRegion", "清除地区筛选")}
                  onClick={() => handleRegionChange(ALL_REGIONS)}
                  className="mr-1.5 flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-stone-500 transition-colors hover:bg-stone-900/10 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-white/15 dark:hover:text-white"
                >
                  <XMarkIcon className="size-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* 排序胶囊按钮 */}
        <Popover onOpenChange={setSettingsOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(
                "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium shadow-sm backdrop-blur-md transition-colors",
                isSortActive
                  ? "border-black/15 bg-white text-stone-950 dark:border-white/20 dark:bg-stone-800 dark:text-white"
                  : settingsOpen
                    ? "border-black/10 bg-white/95 text-stone-900 dark:border-white/15 dark:bg-stone-800/90 dark:text-white"
                    : "border-black/[0.06] bg-white/75 text-stone-700 hover:bg-white/90 dark:border-white/[0.08] dark:bg-stone-900/65 dark:text-stone-200 dark:hover:bg-stone-800/80",
              )}
            >
              <span className="whitespace-nowrap leading-none">
                {sortType === "default" ? t("toolbar.sort", "排序") : getSortTypeLabel(sortType)}
              </span>
              {sortOrder === "asc" && isSortActive ? (
                <ArrowUpIcon className="size-[14px] shrink-0 opacity-80" />
              ) : sortOrder === "desc" && isSortActive ? (
                <ArrowDownIcon className="size-[14px] shrink-0 opacity-80" />
              ) : (
                <ArrowsUpDownIcon className="size-[14px] shrink-0 opacity-65" />
              )}
            </button>
          </PopoverTrigger>
          <PopoverContent
            className="w-[240px] rounded-xl p-4"
            onPointerDownOutside={(e) => {
              if ((e.target as HTMLElement | null)?.closest?.("[data-glide-select-menu]")) {
                e.preventDefault()
              }
            }}
            onInteractOutside={(e) => {
              if ((e.target as HTMLElement | null)?.closest?.("[data-glide-select-menu]")) {
                e.preventDefault()
              }
            }}
          >
            <div className="space-y-4">
              <div className="space-y-2">
                <Label className="text-xs font-medium text-muted-foreground">{t("toolbar.sortBy", "排序方式")}</Label>
                <GlideSelect
                  value={sortType}
                  onValueChange={(value) => setSortType(value as SortType)}
                  ariaLabel={t("toolbar.sortBy", "排序方式")}
                  options={SORT_TYPES.map((type) => ({
                    value: type,
                    label: getSortTypeLabel(type),
                  }))}
                  triggerContent={<span className="truncate">{getSortTypeLabel(sortType)}</span>}
                  triggerClassName="h-8 w-full rounded-lg border border-input bg-background px-2.5 text-xs font-medium hover:bg-accent/60"
                  menuClassName="min-w-[208px]"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-medium text-muted-foreground">{t("toolbar.sortOrder", "排序顺序")}</Label>
                <GlideSelect
                  value={sortOrder}
                  onValueChange={(value) => setSortOrder(value as SortOrder)}
                  disabled={sortType === "default"}
                  ariaLabel={t("toolbar.sortOrder", "排序顺序")}
                  options={SORT_ORDERS.map((order) => ({
                    value: order,
                    label: getSortOrderLabel(order),
                  }))}
                  triggerContent={<span className="truncate">{getSortOrderLabel(sortOrder)}</span>}
                  triggerClassName="h-8 w-full rounded-lg border border-input bg-background px-2.5 text-xs font-medium hover:bg-accent/60"
                  menuClassName="min-w-[208px]"
                />
              </div>
            </div>
          </PopoverContent>
        </Popover>
      </div>
      {showMap === "1" && (
        <Suspense fallback={null}>
          <GlobalMap now={nezhaWsData.now} serverList={nezhaWsData?.servers || []} />
        </Suspense>
      )}
      {canShowServicesControl && showServices === "1" && (
        <Suspense fallback={null}>
          <ServiceTracker serverList={filteredServers} />
        </Suspense>
      )}
      {inline === "1" && (
        <section ref={containerRef} className="flex flex-col gap-2 overflow-x-scroll scrollbar-hidden mt-6 server-inline-list">
          {filteredServers.map((serverInfo) => (
            <ServerCardInline now={nezhaWsData.now} key={serverInfo.id} serverInfo={serverInfo} />
          ))}
        </section>
      )}
      {inline === "0" && (
        <section ref={containerRef} className="grid grid-cols-1 gap-2 md:grid-cols-2 mt-6 server-card-list">
          {filteredServers.map((serverInfo) => (
            <ServerCard now={nezhaWsData.now} key={serverInfo.id} serverInfo={serverInfo} />
          ))}
        </section>
      )}
    </div>
  )
}
