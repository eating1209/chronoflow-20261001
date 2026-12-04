export const API_URL = process.env.EXPO_PUBLIC_API_URL || 'https://chronocloud.top:18443';

export type Recurrence = { interval: number; unit: 'day' | 'week' | 'month' | 'year'; end_type: 'never' | 'date' | 'count'; end_value?: string | number };
export type EventItem = {
  id: number; user_id: number; title: string; start_at: string; notes?: string | null;
  place_name?: string | null; address?: string | null; latitude?: number | null; longitude?: number | null;
  recurrence?: Recurrence | null; reminder_minutes?: number | null; skipped_dates: string[];
};
export type TodoItem = { id: number; user_id: number; title: string; completed: boolean };
export type ChatConversation = {
  id: number; title: string; updated_at: string; message_count: number;
  context_tokens: number; context_window_tokens: number; context_usage_percent: number;
  compacted_message_count: number; last_compacted_at: string | null;
};
export type ChatToolCall = { id: string; name: string; status: 'started' | 'delta' | 'completed' | 'failed'; input?: unknown; output?: unknown };
export type ChatToolCallAudit = { id: string; tool_name: string; status: ChatToolCall['status']; arguments: unknown; result_summary: string | null; error_message: string | null };
export type ChatMessageItem = { id: number; role: 'user' | 'assistant'; content: string; metadata: { reasoning?: string[]; toolCallIds?: string[] }; created_at: string };
export type AccountProfile = {
  id: number;
  phone: string;
  nickname: string;
  nickname_change_available_at: string | null;
  email: string | null;
  real_name_verified: boolean;
  real_name_configured: boolean;
  real_name_status: 'verified' | 'pending' | 'unverified';
  real_name: string | null;
  real_name_id_number_masked: string | null;
};

export async function api<T>(path: string, token?: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init.headers },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || '请求失败，请稍后重试');
  return data as T;
}
