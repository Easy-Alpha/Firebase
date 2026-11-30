import request from "umi-request"
import { AUTH_TOKEN_STORAGE_KEY } from "@/hooks/use-user.ts"

export const ApiPrefix = "/stock_screener_api"
export const AlphaApiPrefix = `${ApiPrefix}/alpha`

export const getToken = (): string | null => {
  try {
    return localStorage.getItem(AUTH_TOKEN_STORAGE_KEY)
  } catch (error) {
    console.error("Failed to get token from localStorage:", error)
    return null
  }
}

request.interceptors.request.use((url, options) => {
  return {
    url: url,
    options: {
      ...options,
      headers: {
        ...options.headers,
        ...{ Authorization: `Bearer ${getToken()}` },
      },
    },
  }
})

export const queryStockScreener = async (data: {
  market: string
  query: string
}) => {
  return request.post<API.ScreenerResult>(`${ApiPrefix}/screener`, {
    data,
  })
}

export const getStockScreenerResult = async ({
  screenId,
}: {
  screenId: string
}) => {
  return request.get<API.ScreenerResult>(`${ApiPrefix}/screener/${screenId}`)
}

export const getDefaultStockScreener = async ({
  market,
}: {
  market: string
}) => {
  return request.get<API.DefaultScreenerResult>(
    `${ApiPrefix}/screener/default?market=${market}`
  )
}

export const searchStock = async ({
  market,
  keyword,
}: {
  market: string
  keyword: string
}) => {
  return request.get<API.ScreenerResultRow[]>(
    `${ApiPrefix}/screener/search?market=${encodeURIComponent(market)}&keyword=${encodeURIComponent(keyword)}`
  )
}

export const getCurrentUser = async () => {
  return await request.get<API.User>(`${ApiPrefix}/auth/currentUser`)
}

export const createWalletChallenge = (
  data: {
    namespace: "eip155"
    address: string
    chain_id: string
    purpose: "login"
  },
  signal?: AbortSignal
) =>
  request.post<API.WalletChallenge>(`${ApiPrefix}/auth/wallet/challenge`, {
    data,
    credentials: "include",
    signal,
  })

export const verifyWalletSignature = (
  data: { challenge_id: string; signature: string },
  signal?: AbortSignal
) =>
  request.post<API.WalletAuthResponse>(`${ApiPrefix}/auth/wallet/verify`, {
    data,
    credentials: "include",
    signal,
  })

export const getBillingSummary = async () => {
  return request.get<API.BillingSummary>(`${ApiPrefix}/billing/me`)
}

export const createBillingCheckout = async (
  interval: "monthly" | "yearly",
  urls: {
    successUrl: string
    cancelUrl: string
  }
) => {
  return request.post<{ url: string }>(`${ApiPrefix}/billing/checkout`, {
    data: {
      interval,
      success_url: urls.successUrl,
      cancel_url: urls.cancelUrl,
    },
  })
}

export const createBillingPortal = async (returnUrl: string) => {
  return request.post<{ url: string }>(`${ApiPrefix}/billing/portal`, {
    data: { return_url: returnUrl },
  })
}

export const createPaymentOrder = async (data: {
  interval: "monthly" | "yearly"
  payerAddress: string
  idempotencyKey: string
}) => {
  return request.post<API.PaymentOrder>(`${ApiPrefix}/billing/payment-orders`, {
    data: {
      provider: "crypto",
      plan: "pro",
      interval: data.interval,
      chain: "monad",
      asset: "MON",
      payer_address: data.payerAddress,
    },
    headers: { "Idempotency-Key": data.idempotencyKey },
  })
}

export const verifyPaymentOrder = async (orderId: string, txHash: string) => {
  return request.post<API.PaymentOrder>(
    `${ApiPrefix}/billing/payment-orders/${orderId}/verify`,
    { data: { tx_hash: txHash } }
  )
}

export const getPaymentOrder = async (
  orderId: string,
  signal?: AbortSignal
) => {
  return request.get<API.PaymentOrder>(
    `${ApiPrefix}/billing/payment-orders/${orderId}`,
    { signal }
  )
}

export const getQuotaError = (error: unknown) => {
  const requestError = error as {
    response?: { status?: number }
    data?: {
      detail?: { code?: string; feature?: string; reset_at?: string }
    }
  }
  const detail = requestError?.data?.detail
  return requestError?.response?.status === 429 &&
    detail?.code === "daily_quota_exceeded"
    ? detail
    : null
}

export const getDecisionAIInput = async (data: {
  ticker: string
  market: string
}) => {
  const params = new URLSearchParams({
    ticker: data.ticker,
    market: data.market,
  })
  return request.get<API.DecisionAIInput>(
    `${ApiPrefix}/decision/report/ai-input?${params.toString()}`,
    { timeout: 60_000 }
  )
}

export const getAgentConversations = async (params?: {
  limit?: number
  cursor?: string
}) => {
  const search = new URLSearchParams()
  if (params?.limit) search.set("limit", String(params.limit))
  if (params?.cursor) search.set("cursor", params.cursor)
  const query = search.toString()

  return request.get<API.AgentConversationPage>(
    `${ApiPrefix}/agent/conversations${query ? `?${query}` : ""}`
  )
}

export const getAgentMessages = async ({
  conversationId,
  limit,
  cursor,
}: {
  conversationId: string
  limit?: number
  cursor?: string
}) => {
  const search = new URLSearchParams()
  if (limit) search.set("limit", String(limit))
  if (cursor) search.set("cursor", cursor)
  const query = search.toString()

  return request.get<API.AgentMessagePage>(
    `${ApiPrefix}/agent/conversations/${conversationId}/messages${query ? `?${query}` : ""}`
  )
}

export const renameAgentConversation = async ({
  conversationId,
  title,
}: {
  conversationId: string
  title: string
}) => {
  return request.patch<API.AgentConversation>(
    `${ApiPrefix}/agent/conversations/${conversationId}`,
    { data: { title } }
  )
}

export const deleteAgentConversation = async (conversationId: string) => {
  return request.delete<API.DeleteAgentConversationResponse>(
    `${ApiPrefix}/agent/conversations/${conversationId}`
  )
}

export const createAgentRun = async (data: {
  conversation_id?: string | null
  content: string
  client_message_id: string
}) => {
  return request.post<API.AgentRunResponse>(`${ApiPrefix}/agent/runs`, {
    data,
  })
}

export const getActiveAgentRuns = async () => {
  return request.get<API.AgentRunDetail[]>(`${ApiPrefix}/agent/runs/active`)
}

export const createAlphaChat = async (data: {
  content: string
  request_id: string
}) => request.post<API.AlphaChatAccepted>(`${AlphaApiPrefix}/chats`, { data })

export const getAlphaChats = async (limit = 100) =>
  request.get<API.AlphaChat[]>(`${AlphaApiPrefix}/chats?limit=${limit}`)

export const getAlphaChatMessages = async ({
  chatId,
  beforeTurn,
  limit = 20,
}: {
  chatId: string
  beforeTurn?: number
  limit?: number
}) => {
  const params = new URLSearchParams({ limit: String(limit) })
  if (beforeTurn != null) params.set("before_turn", String(beforeTurn))
  return request.get<API.AlphaChatHistory>(
    `${AlphaApiPrefix}/chats/${chatId}/messages?${params.toString()}`
  )
}

export const sendAlphaMessage = async (data: {
  chatId: string
  content: string
  request_id: string
}) =>
  request.post<API.AlphaChatAccepted>(
    `${AlphaApiPrefix}/chats/${data.chatId}/messages`,
    { data: { content: data.content, request_id: data.request_id } }
  )

export const getAlphaRun = async (chatId: string, runId: string) =>
  request.get<API.AlphaChatRun>(
    `${AlphaApiPrefix}/chats/${chatId}/runs/${runId}`
  )

export const deleteAlphaChat = async (chatId: string) =>
  request.delete<{ message: string }>(`${AlphaApiPrefix}/chats/${chatId}`)

export const getAlphaFactors = async () =>
  request.get<API.AlphaFactor[]>(`${AlphaApiPrefix}/factors`)

export const getAlphaBacktestDetail = async (factorId: string) =>
  request.get<API.AlphaBacktest>(
    `${AlphaApiPrefix}/factors/${factorId}/backtest`
  )

export const cancelAgentRun = async (runId: string) => {
  return request.post<{ run_id: string; status: string }>(
    `${ApiPrefix}/agent/runs/${runId}/cancel`
  )
}
