import type {
  AiDecisionOutput,
  FirebaseInferenceSource,
} from "@/lib/firebase-ai"

export type LocalDecisionRecord = API.DecisionTask & {
  report: string
  report_generated_at?: string
  source_sections: string[]
  inference_source?: FirebaseInferenceSource
  metadata?: { label: string; value: string }[]
}

const STORAGE_KEY = "easyalpha-ai-decision-records"
const recordListeners = new Set<() => void>()
let storedValue: string | null | undefined
let records: LocalDecisionRecord[] = []

export function subscribeToDecisionRecords(listener: () => void) {
  recordListeners.add(listener)
  function onStorage(event: StorageEvent) {
    if (event.key === STORAGE_KEY || event.key === null) listener()
  }
  window.addEventListener("storage", onStorage)
  return () => {
    recordListeners.delete(listener)
    window.removeEventListener("storage", onStorage)
  }
}

export function getLocalDecisionRecords(): LocalDecisionRecord[] {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    if (value !== storedValue) {
      const parsed: unknown = value ? JSON.parse(value) : []
      records = Array.isArray(parsed) ? parsed : []
      storedValue = value
    }
  } catch (error) {
    console.error("Failed to load local AI decision records:", error)
  }
  return records
}

export function getLocalDecisionRecord(id: string) {
  return getLocalDecisionRecords().find((record) => record.id === id) ?? null
}

function persistDecisionRecords(nextRecords: LocalDecisionRecord[]) {
  const value = JSON.stringify(nextRecords)
  localStorage.setItem(STORAGE_KEY, value)
  storedValue = value
}

export function deleteLocalDecisionRecord(id: string) {
  const currentRecords = getLocalDecisionRecords()
  const nextRecords = currentRecords.filter((record) => record.id !== id)
  if (nextRecords.length === currentRecords.length) return

  persistDecisionRecords(nextRecords)
  records = nextRecords
  recordListeners.forEach((listener) => listener())
}

export function saveLocalDecisionRecord(record: LocalDecisionRecord) {
  records = [
    record,
    ...getLocalDecisionRecords().filter((item) => item.id !== record.id),
  ].slice(0, 100)
  try {
    persistDecisionRecords(records)
  } catch (error) {
    console.error("Failed to save local AI decision record:", error)
  }
  recordListeners.forEach((listener) => listener())
  return record
}

export function updateLocalDecisionRecord(
  id: string,
  patch: Partial<LocalDecisionRecord>
) {
  const current = getLocalDecisionRecord(id)
  if (!current) return null
  return saveLocalDecisionRecord({
    ...current,
    ...patch,
    id,
    updated_at: new Date().toISOString(),
  })
}

export function createLocalDecisionRecord(input: {
  ticker: string
  stockName?: string
  market: string
  metadata?: { label: string; value: string }[]
}) {
  return saveLocalDecisionRecord({
    id: crypto.randomUUID(),
    stock_code: input.ticker,
    stock_name: input.stockName || input.ticker,
    status: "pending",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    market: input.market,
    report: "",
    source_sections: [],
    metadata: input.metadata,
  })
}

export function completeLocalDecisionRecord(
  id: string,
  output: AiDecisionOutput & { inferenceSource: FirebaseInferenceSource }
) {
  return updateLocalDecisionRecord(id, {
    status: "completed",
    analysis_content: output.analysis,
    operation_suggestion: output.operation,
    inference_source: output.inferenceSource,
  })
}

export function failLocalDecisionRecord(id: string) {
  return updateLocalDecisionRecord(id, {
    status: "failed",
  })
}
