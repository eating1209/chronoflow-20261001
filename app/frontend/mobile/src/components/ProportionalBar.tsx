import React from 'react';
import { StyleSheet, View } from 'react-native';

export type BarSegment = {
  id: string;
  value: number;
  color: string;
};

type Props = {
  segments: BarSegment[];
  total: number;
};

export function ProportionalBar({ segments, total }: Props) {
  return (
    <View style={styles.track}>
      {segments.map(segment => (
        <View
          key={segment.id}
          style={[
            styles.segment,
            {
              backgroundColor: segment.color,
              width: total > 0 ? `${(segment.value / total) * 100}%` : 0,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: 12,
    marginVertical: 12,
    flexDirection: 'row',
    overflow: 'hidden',
    borderRadius: 7,
    backgroundColor: '#eff1ed',
  },
  segment: {
    height: 12,
  },
});
