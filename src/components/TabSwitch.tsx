import { useTranslation } from "react-i18next"
import GroupSwitch from "./GroupSwitch"

export default function TabSwitch({
  tabs,
  currentTab,
  setCurrentTab,
}: {
  tabs: string[]
  currentTab: string
  setCurrentTab: (tab: string) => void
}) {
  const { t } = useTranslation()

  return (
    <div className="server-info-tab">
      <GroupSwitch
        tabs={tabs}
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        storageKey=""
        formatLabel={(tab) => t("tabSwitch." + tab)}
      />
    </div>
  )
}
