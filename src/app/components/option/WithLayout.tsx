// components/WithLayout.tsx
'use client'

import VhSetter from '@/app/components/option/VhSetter'
import Header from '@/app/components/style/Header'

interface WithLayoutProps {
  children: React.ReactNode
  showHeader?: boolean
  showFooter?: boolean
  showMaruFooter?: boolean
  showGyokyouFooter?: boolean
  isOperating?: boolean
  showEndButton?: boolean
  showOperatingStatus?: boolean
  showBackButton?: boolean
  onEnd?: () => void

  maruFooterLabel?: string
  maruFooterPath?: string

  // DateSelector 用
  showDateSelector?: boolean
  selectedDate?: string
  onDateChange?: (date: string) => void

  // 予測/記録タブ用（Headerへそのまま渡す）
  showModeTabs?: boolean
  currentMode?: 'predict' | 'record'
  predictHref?: string
  recordHref?: string
  modeTabLabels?: { predict: string; record: string }
}

export default function WithLayout({
  children,
  showHeader = true,
  showFooter = true,
  showGyokyouFooter = false,
  isOperating = false,
  showEndButton = false,
  showOperatingStatus = true,
  showBackButton = false,
  onEnd,


  // DateSelector 用
  showDateSelector = false,
  selectedDate,
  onDateChange,

  // 予測/記録タブ用
  showModeTabs = true,
  currentMode = 'predict',
  predictHref = '/ryousi/map-and-route',
  recordHref = '/ryousi/diary',
  modeTabLabels = { predict: "予測", record: "記録" },
}: WithLayoutProps) {
  return (
    <>
      <VhSetter />
      <div
        className="flex flex-col"
        style={{ height: 'calc(var(--vh, 1vh) * 100)' }}
      >
        {showHeader && (
          <Header
            isOperating={isOperating}
            showEndButton={showEndButton}
            showOperatingStatus={showOperatingStatus}
            showBackButton={showBackButton}
            onEnd={onEnd}

            // 予測/記録タブ
            showModeTabs={showModeTabs}
            currentMode={currentMode}
            predictHref={predictHref}
            recordHref={recordHref}
            labels={modeTabLabels}

            // DateSelector
            showDateSelector={showDateSelector}
            selectedDate={selectedDate}
            onDateChange={onDateChange}
          />
        )}

        <main
          className={`flex-1 ${
            showHeader ? 'pt-[56px]' : ''
          } ${showFooter ? 'pb-[50px]' : ''}${
            showGyokyouFooter ? 'pb-[50px]' : ''
          }`}
        >
          {children}
        </main>

      </div>
    </>
  )
}
