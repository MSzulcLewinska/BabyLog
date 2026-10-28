import { Palette } from '@/constants/theme';
import type { Measurement } from '@/lib/types';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

const CHART_HEIGHT = 190;
const PADDING_LEFT = 44;
const PADDING_RIGHT = 18;
const PADDING_TOP = 18;
const PADDING_BOTTOM = 26;
const PLOT_HEIGHT = CHART_HEIGHT - PADDING_TOP - PADDING_BOTTOM;
const FALLBACK_WIDTH = 280;
const CARD_PADDING = 16;
const CARD_BORDER = 1;
const DOT_SIZE = 10;
// Punkty nie mogą dotykać krawędzi — inaczej kropki są obcinane.
const X_INSET = DOT_SIZE / 2 + 2;

type Metric = 'weightKg' | 'heightCm';

type Series = {
  key: Metric;
  label: string;
  unit: string;
  color: string;
  values: { date: string; value: number }[];
};

const METRICS: { key: Metric; label: string; unit: string; color: string }[] = [
  { key: 'weightKg', label: 'Waga', unit: 'kg', color: '#F59E0B' },
  { key: 'heightCm', label: 'Wzrost', unit: 'cm', color: '#3B82F6' },
];

function dayNumber(date: string): number {
  const [year, month, day] = date.split('-').map(Number);
  if (!year || !month || !day) return Number.NaN;
  return Date.UTC(year, month - 1, day) / 86400000;
}

function formatDate(date: string): string {
  const [year, month, day] = date.split('-');
  if (!year || !month || !day) return date;
  return `${day}.${month}.${String(year).slice(2)}`;
}

export function GrowthChart({ measurements }: { measurements: Measurement[] }) {
  const [availableWidth, setAvailableWidth] = useState(0);

  const chartWidth = Math.max(
    (availableWidth > 0 ? availableWidth : FALLBACK_WIDTH) -
      (CARD_PADDING + CARD_BORDER) * 2,
    PADDING_LEFT + PADDING_RIGHT + 60
  );
  const plotWidth = chartWidth - PADDING_LEFT - PADDING_RIGHT;

  const series = useMemo<Series[]>(
    () =>
      METRICS.map((metric) => {
        const values = measurements
          .filter(
            (item) =>
              item[metric.key] != null &&
              Number.isFinite(item[metric.key] as number) &&
              Number.isFinite(dayNumber(item.date))
          )
          .map((item) => ({
            date: item.date,
            value: item[metric.key] as number,
          }))
          .sort((a, b) => a.date.localeCompare(b.date));
        return { ...metric, values };
      }).filter((item) => item.values.length > 0),
    [measurements]
  );

  if (series.length === 0) return null;

  const days = series.flatMap((item) =>
    item.values.map((value) => dayNumber(value.date))
  );
  const minDay = Math.min(...days);
  const maxDay = Math.max(...days);
  const span = Math.max(maxDay - minDay, 1);

  const xFor = (date: string) => {
    const day = dayNumber(date);
    if (!Number.isFinite(day)) return X_INSET;
    const ratio = (day - minDay) / span;
    return X_INSET + ratio * Math.max(plotWidth - X_INSET * 2, 1);
  };

  const yFor = (value: number, min: number, max: number) => {
    const range = Math.max(max - min, 0.1);
    const ratio = Math.min(1, Math.max(0, (value - min) / range));
    return PADDING_TOP + PLOT_HEIGHT * (1 - ratio);
  };

  return (
    <View
      style={styles.card}
      onLayout={(event) => {
        const width = event.nativeEvent.layout.width;
        if (width > 0 && Math.abs(width - availableWidth) > 0.5) {
          setAvailableWidth(width);
        }
      }}
    >
      <Text style={styles.title}>Wykres rozwoju</Text>

      {series.map((item) => {
        const values = item.values.map((entry) => entry.value);
        const rawMin = Math.min(...values);
        const rawMax = Math.max(...values);
        const padding = Math.max((rawMax - rawMin) * 0.25, 0.5);
        const min = Math.max(0, rawMin - padding);
        const max = rawMax + padding;

        const ticks = [max, (max + min) / 2, min].map((value) =>
          item.key === 'weightKg' ? value.toFixed(1) : value.toFixed(0)
        );

        const points = item.values.map((entry) => ({
          ...entry,
          x: xFor(entry.date),
          y: yFor(entry.value, min, max),
        }));

        return (
          <View key={item.key} style={styles.block}>
            <View style={styles.blockHeader}>
              <View style={[styles.legendDot, { backgroundColor: item.color }]} />
              <Text style={styles.blockTitle}>
                {item.label} ({item.unit})
              </Text>
            </View>

            <View style={styles.plotRow}>
              <View style={styles.yAxis}>
                {ticks.map((tick, tickIndex) => (
                  <Text key={`${item.key}-y-${tickIndex}`} style={styles.yLabel}>
                    {tick}
                  </Text>
                ))}
              </View>

              <View style={[styles.plotArea, { width: plotWidth }]}>
                {ticks.map((tick, index) => (
                  <View
                    key={`${item.key}-grid-${index}`}
                    style={[
                      styles.gridLine,
                      {
                        top:
                          PADDING_TOP +
                          (PLOT_HEIGHT * index) / (ticks.length - 1) -
                          0.5,
                      },
                    ]}
                  />
                ))}

                {points.map((point, index) => {
                  const previous = points[index - 1];
                  if (!previous) return null;

                  const dx = point.x - previous.x;
                  const dy = point.y - previous.y;
                  const length = Math.max(Math.hypot(dx, dy), 2);

                  // Obrót wokół środka odcinka — po obrocie końce trafiają
                  // dokładnie w punkty (previous.x/y) i (point.x/y).
                  return (
                    <View
                      key={`${item.key}-segment-${index}`}
                      style={[
                        styles.segment,
                        {
                          width: length,
                          left: (previous.x + point.x) / 2 - length / 2,
                          top: (previous.y + point.y) / 2 - 1,
                          backgroundColor: item.color,
                          transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
                        },
                      ]}
                    />
                  );
                })}

                {points.map((point, index) => (
                  <View
                    key={`${item.key}-dot-${index}`}
                    style={[
                      styles.dot,
                      {
                        left: point.x - DOT_SIZE / 2,
                        top: point.y - DOT_SIZE / 2,
                        backgroundColor: item.color,
                      },
                    ]}
                  />
                ))}
              </View>
            </View>

            <View style={[styles.xAxis, { width: plotWidth }]}>
              {points.length <= 4 ? (
                points.map((point, index) => (
                  <Text key={`${item.key}-x-${index}`} style={styles.xLabel}>
                    {formatDate(point.date)}
                  </Text>
                ))
              ) : (
                <>
                  <Text style={styles.xLabel}>{formatDate(points[0].date)}</Text>
                  <Text style={styles.xLabel}>
                    {formatDate(points[points.length - 1].date)}
                  </Text>
                </>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Palette.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    padding: 16,
    marginBottom: 18,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: Palette.text,
    marginBottom: 8,
  },
  block: {
    marginTop: 8,
  },
  blockHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  blockTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: Palette.textSecondary,
  },
  plotRow: {
    flexDirection: 'row',
    height: CHART_HEIGHT,
  },
  yAxis: {
    width: PADDING_LEFT - 6,
    justifyContent: 'space-between',
    paddingTop: PADDING_TOP - 6,
    paddingBottom: PADDING_BOTTOM,
  },
  yLabel: {
    fontSize: 10,
    color: Palette.textMuted,
    textAlign: 'right',
    paddingRight: 6,
  },
  plotArea: {
    height: CHART_HEIGHT,
    overflow: 'hidden',
  },
  gridLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: Palette.border,
  },
  segment: {
    position: 'absolute',
    height: 2,
    borderRadius: 1,
  },
  dot: {
    position: 'absolute',
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  xAxis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
    marginLeft: PADDING_LEFT,
  },
  xLabel: {
    fontSize: 10,
    color: Palette.textMuted,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
