import { cjk } from "@streamdown/cjk"
import { useEffect, useState } from "react"
import { Streamdown } from "streamdown"
import { Link, useParams } from "react-router"
import { useTranslation } from "react-i18next"
import { CheckIcon, ChevronLeftIcon, SparklesIcon } from "lucide-react"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { DecisionOperationTable } from "@/pages/decision/decision-operation"
import { Spinner } from "@/components/ui/spinner"
import useDecisionTasks, {
  isDecisionTaskRunning,
  useStreamedDecisionAnalysis,
} from "@/hooks/use-decision-tasks"
import { cn } from "@/lib/utils"

const marketInfoSteps = [
  { active: "queryingPrice", completed: "priceQueried" },
  { active: "retrievingNews", completed: "newsRetrieved" },
  { active: "checkingFinancials", completed: "financialsChecked" },
] as const

const marketInfoStepDelay = 2500

function MarketInfoProgress() {
  const { t } = useTranslation()
  const [activeStep, setActiveStep] = useState(0)

  useEffect(() => {
    if (activeStep === marketInfoSteps.length) return

    const timer = window.setTimeout(() => {
      setActiveStep(activeStep + 1)
    }, marketInfoStepDelay)

    return () => window.clearTimeout(timer)
  }, [activeStep])

  return (
    <div className="space-y-2 py-4 text-muted-foreground">
      <p>{t("decisionDetail.fetchingReport")}</p>
      <ul className="space-y-1">
        {marketInfoSteps.slice(0, activeStep).map((step) => (
          <li key={step.active} className="flex items-center gap-2">
            <CheckIcon className="size-4" aria-hidden="true" />
            {t(`decisionDetail.loadingMessages.${step.completed}`)}
          </li>
        ))}
        <li className="flex items-center gap-2">
          <Spinner aria-hidden="true" />
          {t(
            `decisionDetail.loadingMessages.${marketInfoSteps[activeStep]?.active ?? "compilingMarketInfo"}`
          )}
        </li>
      </ul>
    </div>
  )
}

const snapshotFields = [
  { key: "price", label: "price", format: "price" },
  { key: "change", label: "change", format: "change" },
  { key: "change_pct", label: "changePct", format: "percent" },
  { key: "open", label: "open", format: "price" },
  { key: "high", label: "high", format: "price" },
  { key: "low", label: "low", format: "price" },
  { key: "prev_close", label: "prevClose", format: "price" },
  { key: "volume", label: "volume", format: "compact" },
  { key: "market_cap", label: "marketCap", format: "compact" },
] as const

function parseSnapshotNumber(raw: string | number | null | undefined) {
  if (raw == null || (typeof raw === "string" && !raw.trim())) return null
  const amount = typeof raw === "number" ? raw : Number(raw.replaceAll(",", ""))
  return Number.isFinite(amount) ? amount : null
}

function getSnapshotStats(snapshot: API.PriceSnapshot, locale?: string) {
  const fractionalPrice = Math.abs(parseSnapshotNumber(snapshot.price) ?? 1) < 1
  const pricePrecision = fractionalPrice ? 8 : 2
  const formatters = {
    price: new Intl.NumberFormat(locale, {
      maximumFractionDigits: pricePrecision,
    }),
    change: new Intl.NumberFormat(locale, {
      maximumFractionDigits: pricePrecision,
      signDisplay: "exceptZero",
    }),
    percent: new Intl.NumberFormat(locale, {
      style: "percent",
      maximumFractionDigits: 2,
      signDisplay: "exceptZero",
    }),
    compact: new Intl.NumberFormat(locale, {
      notation: "compact",
      maximumFractionDigits: 2,
    }),
  }

  return snapshotFields.flatMap(({ key, label, format }) => {
    const amount = parseSnapshotNumber(snapshot[key])
    if (amount === null) return []

    const value = formatters[format].format(
      format === "percent" ? amount / 100 : amount
    )
    const currency =
      key === "volume" || format === "percent" ? "" : snapshot.currency
    return [{ label, value: currency ? `${value} ${currency}` : value }]
  })
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return "-"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date)
}

function formatNumber(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === "") return "-"
  const numberValue = Number(String(value).replaceAll(",", ""))
  return Number.isFinite(numberValue)
    ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 }).format(
        numberValue
      )
    : String(value)
}

export function DecisionDetailPage() {
  const { taskId } = useParams<{ taskId: string }>()
  const { t, i18n } = useTranslation()
  const task = useDecisionTasks().find((record) => record.id === taskId)
  const streamedAnalysis = useStreamedDecisionAnalysis(taskId)

  if (!task) {
    return (
      <div className="py-16 text-center text-sm text-muted-foreground">
        {t("decisionDetail.notFound")}
      </div>
    )
  }

  const operation = task.operation_suggestion ?? []
  const unfinished = task.status === "pending" || task.status === "processing"
  const running = unfinished && isDecisionTaskRunning(task.id)
  const analysis = running
    ? streamedAnalysis
    : (task.analysis_content?.trim() ?? "")
  const snapshotStats = task.price_snapshot
    ? getSnapshotStats(task.price_snapshot, i18n.resolvedLanguage)
    : []

  return (
    <section className="mx-auto w-full max-w-4xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1">
            <Link to="/decision">
              <ChevronLeftIcon />
            </Link>
            {task.stock_name || task.stock_code}
          </CardTitle>
          {task.report_generated_at && (
            <CardDescription>
              {t("decisionDetail.reportDescription", {
                time: formatDateTime(task.report_generated_at),
              })}
            </CardDescription>
          )}
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-md border p-3">
              <dt className="text-xs text-muted-foreground">
                {t("decisionDetail.market")}
              </dt>
              <dd className="mt-1 font-medium">{task.market}</dd>
            </div>
            <div className="rounded-md border p-3">
              <dt className="text-xs text-muted-foreground">
                {t("decisionDetail.ticker")}
              </dt>
              <dd className="mt-1 font-medium">{task.stock_code}</dd>
            </div>
            {task.inference_source && (
              <div className="rounded-md border p-3">
                <dt className="text-xs text-muted-foreground">
                  {t("decisionDetail.inferenceSource.label")}
                </dt>
                <dd className="mt-1 flex items-center gap-1 font-medium">
                  <SparklesIcon className="size-4" />
                  {task.inference_source === "ON_DEVICE"
                    ? t("decisionDetail.inferenceSource.onDevice")
                    : t("decisionDetail.inferenceSource.inCloud")}
                </dd>
              </div>
            )}
            {snapshotStats.map(({ label, value }) => (
              <div key={label} className="min-w-0 rounded-md border p-3">
                <dt className="text-xs text-muted-foreground">
                  {t(`decisionDetail.snapshot.${label}`)}
                </dt>
                <dd className="mt-1 font-medium tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("decisionDetail.analysis")}</CardTitle>
          <CardDescription className="whitespace-pre-line">
            {t("decisionDetail.analysisDescription")}
          </CardDescription>
        </CardHeader>
        <CardContent className="border-t pt-(--card-spacing)">
          {task.status === "failed" ? (
            <div role="alert" className="text-sm text-destructive">
              {t(
                task.report
                  ? "decisionRecords.error"
                  : "decisionDetail.reportFailed"
              )}
            </div>
          ) : (
            <div className="text-sm leading-6">
              {analysis && (
                <Streamdown
                  plugins={{ cjk }}
                  mode={running ? "streaming" : "static"}
                  isAnimating={running}
                >
                  {analysis}
                </Streamdown>
              )}
              {unfinished ? (
                <div role="status">
                  {running && task.status === "pending" ? (
                    <MarketInfoProgress key={task.id} />
                  ) : (
                    <div className="flex items-center gap-2 py-4 text-muted-foreground">
                      {running && <Spinner aria-hidden="true" />}
                      {running
                        ? t("decisionDetail.loadingMessages.generatingDecision")
                        : t("decisionDetail.interrupted")}
                    </div>
                  )}
                </div>
              ) : (
                !analysis && (
                  <div className="text-muted-foreground">
                    {t("decisionDetail.noAnalysis")}
                  </div>
                )
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {task.status === "completed" ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("decisionDetail.operationSuggestion")}</CardTitle>
            <CardDescription>
              {t("decisionDetail.operationSuggestionDescription")}
            </CardDescription>
          </CardHeader>
          <CardContent className="border-t pt-(--card-spacing)">
            <div
              className={cn(
                "overflow-hidden rounded-md border bg-card",
                operation.length === 0 && "p-4"
              )}
            >
              {operation.length > 0 ? (
                <DecisionOperationTable operations={operation} />
              ) : (
                <span className="text-sm text-muted-foreground">
                  {t("decisionRecords.noOperation")}
                </span>
              )}
            </div>
            {operation.length > 0 && (
              <p className="mt-3 text-xs text-muted-foreground">
                {operation
                  .map(
                    (item) =>
                      `${item.type.toUpperCase()} · ${formatNumber(item.confidence)} confidence`
                  )
                  .join(" · ")}
              </p>
            )}
          </CardContent>
        </Card>
      ) : null}
    </section>
  )
}
