import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { EventItem, TodoItem } from '../api';
import { getScheduleUrgencyStats } from '../domain/statistics';
import type { UrgencyGroup } from '../domain/statistics';
import { ink, muted, urgencyColors } from '../theme';
import { ProportionalBar } from './ProportionalBar';

type Props = {
  events: EventItem[];
  todos: TodoItem[];
};

export function StatisticsScreen({ events, todos }: Props) {
  const scheduleStats = useMemo(() => getScheduleUrgencyStats(events), [events]);
  const todoStats = useMemo(() => ({
    total: todos.length,
    incomplete: todos.filter(todo => !todo.completed).length,
    complete: todos.filter(todo => todo.completed).length,
  }), [todos]);

  const todoGroups = [
    { id: 'incomplete', label: '未完成', count: todoStats.incomplete, color: '#E99B36' },
    { id: 'complete', label: '已完成', count: todoStats.complete, color: '#35A879' },
  ];

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.intro}>日程和待办分开展示，比例条按各自事项数量计算。</Text>

      <SectionTitle title="日程统计" total={scheduleStats.total} />
      <View style={styles.card}>
        <ProportionalBar
          total={scheduleStats.total}
          segments={scheduleStats.groups.map(group => ({ id: group.id, value: group.count, color: group.color }))}
        />
        {scheduleStats.groups.map((group, index) => (
          <ScheduleLegend key={group.id} group={group} total={scheduleStats.total} last={index === scheduleStats.groups.length - 1} />
        ))}
      </View>
      <Text style={styles.note}>按开始时间分为 24 小时内、1–3 天、3–7 天、7–30 天和 30 天以后；重复日程按下一次未跳过的时间统计。</Text>

      <SectionTitle title="待办统计" total={todoStats.total} />
      <View style={styles.card}>
        <ProportionalBar
          total={todoStats.total}
          segments={todoGroups.map(group => ({ id: group.id, value: group.count, color: group.color }))}
        />
        {todoGroups.map((group, index) => (
          <View key={group.id} style={[styles.legendRow, index === todoGroups.length - 1 && styles.lastLegendRow]}>
            <View style={styles.legendLabel}>
              <View style={[styles.dot, { backgroundColor: group.color }]} />
              <Text style={styles.label}>{group.label}</Text>
            </View>
            <Text style={styles.count}>{group.count} 项 · {percentage(group.count, todoStats.total)}%</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function SectionTitle({ title, total }: { title: string; total: number }) {
  return <Text style={styles.sectionTitle}>{title} · {total} 项</Text>;
}

function ScheduleLegend({ group, total, last }: { group: UrgencyGroup; total: number; last: boolean }) {
  return (
    <View style={[styles.legendRow, last && styles.lastLegendRow]}>
      <View style={styles.legendLabel}>
        <View style={[styles.dot, { backgroundColor: group.color }]} />
        <Text style={styles.label}>{group.label}</Text>
        <Text style={styles.hint}>{group.hint}</Text>
      </View>
      <Text style={styles.count}>{group.count} 项 · {percentage(group.count, total)}%</Text>
    </View>
  );
}

const percentage = (count: number, total: number) => total ? Math.round(count / total * 100) : 0;

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingBottom: 28 },
  intro: { color: muted, fontSize: 13, lineHeight: 20, marginBottom: 22 },
  sectionTitle: { color: ink, fontSize: 18, fontWeight: '700', marginBottom: 10, marginLeft: 2 },
  card: { backgroundColor: 'white', borderRadius: 17, paddingHorizontal: 15, paddingVertical: 5, marginBottom: 12 },
  note: { color: muted, fontSize: 11, lineHeight: 17, marginBottom: 23 },
  legendRow: { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#f0f1ed' },
  lastLegendRow: { borderBottomWidth: 0 },
  legendLabel: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 8 },
  label: { color: ink, fontWeight: '700', fontSize: 13 },
  hint: { color: muted, fontSize: 11, marginLeft: 8 },
  count: { position: 'absolute', right: 0, top: 14, color: ink, fontSize: 12, fontWeight: '600' },
});
