import { Link } from "react-router"
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table"
import { useCreation } from "ahooks"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { getStockQuoteUrl2 } from "@/lib/utils"
import NaverLogo from "@/assets/logo-naver.png"
import YahooLogo from "@/assets/logo-yahoo-finance.png"
import { DecisionOperationBadge } from "@/pages/decision/decision-operation"
import useDecisionTasks, {
  isDecisionTaskRunning,
} from "@/hooks/use-decision-tasks"
import useUser from "@/hooks/use-user.ts"
import { LogInIcon, SparklesIcon } from "lucide-react"
import { RainbowButton } from "@/components/ui/rainbow-button.tsx"
import * as React from "react"
import { NewAiAnalysisDrawer } from "@/pages/decision/new-ai-analysis-drawer"
import {
  deleteLocalDecisionRecord,
  type LocalDecisionRecord,
} from "@/lib/decision-storage"

function formatDateTime(value: string | null | undefined) {
  if (!value) {
    return "-"
  }

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }

  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date)
}

export function DecisionRecordsPage() {
  const { t } = useTranslation()

  const { isAuthenticated, isLoading, setSignInModalOpen } = useUser()
  const records = useDecisionTasks()
  const [newAnalysisOpen, setNewAnalysisOpen] = React.useState(false)
  const [deleteTarget, setDeleteTarget] =
    React.useState<LocalDecisionRecord | null>(null)

  function handleDelete() {
    if (!deleteTarget) return

    try {
      deleteLocalDecisionRecord(deleteTarget.id)
      setDeleteTarget(null)
    } catch (error) {
      console.error("Failed to delete AI decision record:", error)
      toast.error(t("decisionRecords.deleteError"))
    }
  }

  const columns = useCreation<ColumnDef<LocalDecisionRecord>[]>(
    () => [
      {
        accessorKey: "stock_name",
        header: t("decisionRecords.columns.stock"),
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <Link
              className="hover:underline"
              to={`/decision/${row.original.id}`}
            >
              {row.original.stock_name || row.original.stock_code || "-"}
            </Link>
            {row.original.market === "korea" && (
              <a
                className="cursor-pointer"
                rel="noreferrer"
                target="_blank"
                href={getStockQuoteUrl2(row.original.stock_code, "korea")}
              >
                <img className="h-4 w-4 rounded" src={NaverLogo} />
              </a>
            )}
            {row.original.market === "america" && (
              <a
                className="cursor-pointer"
                rel="noreferrer"
                target="_blank"
                href={getStockQuoteUrl2(
                  row.original.stock_code,
                  row.original.market
                )}
              >
                <img className="h-4 w-4 rounded" src={YahooLogo} />
              </a>
            )}
          </div>
        ),
      },
      {
        accessorKey: "inference_source",
        header: t("decisionRecords.columns.source"),
        cell: ({ row }) => {
          const source = row.original.inference_source
          if (!source) return "-"
          return source === "ON_DEVICE"
            ? t("decisionDetail.inferenceSource.onDevice")
            : t("decisionDetail.inferenceSource.inCloud")
        },
      },
      {
        accessorKey: "operation_suggestion",
        header: t("decisionRecords.columns.operation"),
        cell: ({ row }) => {
          const { id, status, operation_suggestion } = row.original
          if (status === "pending" || status === "processing") {
            return isDecisionTaskRunning(id)
              ? t(`decisionDetail.status.${status}`)
              : t("decisionDetail.interrupted")
          }
          if (status === "failed") return t("decisionDetail.status.failed")
          return operation_suggestion?.length ? (
            <DecisionOperationBadge operations={operation_suggestion} />
          ) : (
            "-"
          )
        },
      },
      {
        accessorKey: "created_at",
        header: t("decisionRecords.columns.createdAt"),
        cell: ({ row }) => formatDateTime(row.original.created_at),
      },
      {
        id: "actions",
        header: t("decisionRecords.columns.actions"),
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <Button asChild size="sm" variant="outline">
              <Link to={`/decision/${row.original.id}`}>
                {t("decisionRecords.view")}
              </Link>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => setDeleteTarget(row.original)}
            >
              {t("chat.deleteConfirm")}
            </Button>
          </div>
        ),
      },
    ],
    [t]
  )

  const table = useReactTable({
    data: isAuthenticated ? records : [],
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (record) => record.id,
  })

  return (
    <section className="w-full">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">
          {t("decisionRecords.title")}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("decisionRecords.description")}
        </p>
      </div>

      <RainbowButton
        className="mb-3"
        onClick={async () => {
          if (!isAuthenticated) {
            setSignInModalOpen(true)
            return
          }
          setNewAnalysisOpen(true)
        }}
      >
        <SparklesIcon data-icon="inline-start" />
        {t("decisionRecords.newAiAnalysis")}
      </RainbowButton>

      <NewAiAnalysisDrawer
        open={newAnalysisOpen}
        onOpenChange={setNewAnalysisOpen}
      />

      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{t("decisionRecords.deleteTitle")}</DialogTitle>
            <DialogDescription>
              {t("decisionRecords.deleteDescription", {
                stock: deleteTarget?.stock_name || deleteTarget?.stock_code,
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                {t("chat.deleteCancel")}
              </Button>
            </DialogClose>
            <Button type="button" variant="destructive" onClick={handleDelete}>
              {t("chat.deleteConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="overflow-hidden rounded-md border bg-card">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id}>
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext()
                        )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell
                  className="h-28 text-center text-muted-foreground"
                  colSpan={columns.length}
                >
                  {t("decisionRecords.loading")}
                </TableCell>
              </TableRow>
            ) : table.getRowModel().rows.length > 0 ? (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext()
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell
                  className="h-28 text-center text-muted-foreground"
                  colSpan={columns.length}
                >
                  {isAuthenticated ? (
                    t("decisionRecords.empty")
                  ) : (
                    <Button onClick={() => setSignInModalOpen(true)}>
                      <LogInIcon />
                      <span className="truncate group-data-[collapsible=icon]:hidden">
                        {t("auth.login")}
                      </span>
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </section>
  )
}
