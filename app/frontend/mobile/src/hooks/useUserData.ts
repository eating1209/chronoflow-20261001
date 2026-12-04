import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { api } from '../api';
import type { AccountProfile, EventItem, TodoItem } from '../api';
import { syncReminders } from '../services/reminders';

export function useUserData() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [account, setAccount] = useState<AccountProfile | null>(null);
  const generation = useRef(0);

  const load = useCallback(async (token: string) => {
    const requestGeneration = ++generation.current;
    const [nextEvents, nextTodos, profile] = await Promise.all([
      api<EventItem[]>('/events', token),
      api<TodoItem[]>('/todos', token),
      api<AccountProfile>('/auth/me', token),
    ]);

    if (requestGeneration !== generation.current) return;
    setEvents(nextEvents);
    setTodos(nextTodos);
    setAccount(profile);
    void syncReminders(nextEvents).catch(error => Alert.alert('提醒同步失败', error instanceof Error ? error.message : '请稍后重新打开应用以重试。'));
  }, []);

  const clear = useCallback(() => {
    generation.current += 1;
    setEvents([]); setTodos([]); setAccount(null);
    void syncReminders([]).catch(() => Alert.alert('提醒清理失败', '请检查系统通知设置后重试。'));
  }, []);

  return { events, todos, account, setAccount, load, clear };
}
