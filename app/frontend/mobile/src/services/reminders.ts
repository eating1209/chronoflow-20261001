import * as Notifications from 'expo-notifications';
import type { EventItem } from '../api';

import { reminderCandidates, prefix } from '../domain/reminders';

let queue: Promise<void> = Promise.resolve();

async function reconcile(events: EventItem[]) {
  const candidates = reminderCandidates(events);
  if (candidates.length) {
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && !(await Notifications.requestPermissionsAsync()).granted) throw new Error('通知权限未开启，请在系统设置中允许通知。');
  }
  const existing = (await Notifications.getAllScheduledNotificationsAsync()).filter(item => item.identifier.startsWith(prefix));
  const oldIds = new Set(existing.map(item => item.identifier));
  const wanted = new Set(candidates.map(item => item.identifier));
  const added: string[] = [];
  try {
    for (const { event, trigger, identifier } of candidates) {
      if (oldIds.has(identifier)) continue;
      await Notifications.scheduleNotificationAsync({ identifier, content: { title: event.title, body: event.address ? `详细地址：${event.address}` : event.place_name ? `地图位置：${event.place_name}` : '日程即将开始' }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: trigger } });
      added.push(identifier);
    }
  } catch (error) {
    await Promise.allSettled(added.map(id => Notifications.cancelScheduledNotificationAsync(id)));
    throw error;
  }
  await Promise.all(existing.filter(item => !wanted.has(item.identifier)).map(item => Notifications.cancelScheduledNotificationAsync(item.identifier)));
}

export function syncReminders(events: EventItem[]) {
  const operation = queue.catch(() => {}).then(() => reconcile(events));
  queue = operation;
  return operation;
}
