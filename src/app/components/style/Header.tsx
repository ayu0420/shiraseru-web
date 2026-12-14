import ModeTabs from "../style/ModeTabs"
import Logo from "../style/logo"

interface HeaderProps {
  showBackButton?: boolean
  showEndButton?: boolean
  showOperatingStatus?: boolean
  onEnd?: () => void
  isOperating?: boolean
  showDateSelector?: boolean
  selectedDate?: string
  onDateChange?: (date: string) => void
  showModeTabs?: boolean
  currentMode?: "predict" | "record"
  predictHref?: string
  recordHref?: string
  labels?: { predict: string; record: string }
}

export default function Header({
  showOperatingStatus = true,
  isOperating = false,
  showModeTabs = true,
  currentMode = "predict",
  predictHref = "/ryousi/map-and-route",
  recordHref = "/ryousi/diary",
  labels,
}: HeaderProps) {

  return (
    <div
      className="fixed top-0 left-0 w-full z-50 h-[56px] bg-sky-200 px-3 md:px-4 text-white flex items-center justify-between cursor-pointer"
    >
      {/* 左 */}
      <div className="flex items-center gap-2">
        {showOperatingStatus && (
          <div className="bg-white text-black rounded px-2 py-0.5 select-none flex items-center gap-1">
            <span
              className={`w-3 h-3 rounded-full ${isOperating ? "bg-green-500" : "bg-red-500"}`}
              aria-label={isOperating ? "操業中" : "予測マップ"}
            />
            <span className="text-xs">{isOperating ? "操業中" : "予測マップ"}</span>
          </div>
        )}
      </div>

      {/* 中央は常にロゴ */}
      <div className="flex-1 flex justify-center items-center">
        <Logo />
      </div>

      {/* 右 */}
      <div className="flex items-center gap-2 md:gap-3">
        {showModeTabs && (
          <ModeTabs current={currentMode} predictHref={predictHref} recordHref={recordHref} labels={labels} className="h-9" />
        )}
      </div>
    </div>
  )
}
