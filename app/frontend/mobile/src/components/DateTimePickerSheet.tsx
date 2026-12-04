import React from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import DatePicker from 'react-native-date-picker';
import { green, ink, line } from '../theme';

type Target = 'startDate' | 'startTime' | 'recurrenceEnd';
type Props = { target: Target | null; value: Date; minimumDate?: Date; onChange: (value: Date) => void; onCancel: () => void; onConfirm: () => void };

export function DateTimePickerSheet({ target, value, minimumDate, onChange, onCancel, onConfirm }: Props) {
  const { width } = useWindowDimensions();
  return <Modal visible={target !== null} transparent animationType="slide" onRequestClose={onCancel}>
    <View style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="关闭选择器" accessibilityRole="button" />
      <View style={styles.sheet}>
        {target && <DatePicker date={value} mode={target === 'startTime' ? 'time' : 'date'} locale="zh" is24hourSource="locale" minimumDate={target === 'recurrenceEnd' ? minimumDate : undefined} dividerColor="#d0d0ce" onDateChange={onChange} style={{ width: Math.min(width - 40, 430), height: 210, alignSelf: 'center' }} />}
        <View style={styles.actions}>
          <Pressable onPress={onCancel} style={styles.cancel} accessibilityRole="button"><Text style={styles.cancelText}>取消</Text></Pressable>
          <Pressable onPress={onConfirm} style={styles.confirm} accessibilityRole="button"><Text style={styles.confirmText}>确定</Text></Pressable>
        </View>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.36)' },
  sheet: { backgroundColor: '#ffffff', borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingHorizontal: 20, paddingTop: 16, paddingBottom: Platform.OS === 'android' ? 32 : 26 },
  actions: { flexDirection: 'row', gap: 12, paddingTop: 16, borderTopWidth: 1, borderTopColor: line },
  cancel: { flex: 1, minHeight: 48, borderRadius: 8, backgroundColor: '#f2f2f1', alignItems: 'center', justifyContent: 'center' },
  cancelText: { color: ink, fontSize: 14, fontWeight: '700' },
  confirm: { flex: 1, minHeight: 48, borderRadius: 8, backgroundColor: green, alignItems: 'center', justifyContent: 'center' },
  confirmText: { color: 'white', fontSize: 14, fontWeight: '700' },
});
