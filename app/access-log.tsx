import { BackHeader } from '@/components/back-header';
import { Palette } from '@/constants/theme';
import { getAccessLogs } from '@/lib/storage';
import { formatTime } from '@/lib/dates';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

type LogRow = {
  id: string;
  member_name: string | null;
  role: string | null;
  device_id: string | null;
  created_at: string;
};

function formatDateTime(value: string) {
  try {
    const date = new Date(value);
    const day = date.toLocaleDateString('pl-PL');
    const time = formatTime(date);
    return `${day} ${time}`;
  } catch {
    return value;
  }
}

export default function AccessLogScreen() {
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getAccessLogs(200);
      setLogs(data as LogRow[]);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  return (
    <View style={styles.screen}>
      <BackHeader title="Dziennik logowań" />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={() => void load()} />
        }
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.hint}>
          Historia wejść do profilu dziecka. Widoczna tylko dla właściciela.
        </Text>

        <View style={styles.card}>
          {logs.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>Brak wpisów</Text>
            </View>
          ) : (
            logs.map((item, index) => (
              <View
                key={`${item.id ?? 'log'}-${item.created_at}-${index}`}
                style={[styles.row, index === logs.length - 1 && styles.lastRow]}
              >
                <View style={styles.info}>
                  <Text style={styles.name}>
                    {item.member_name || 'Nieznany'}
                    {item.role === 'owner' ? ' • Właściciel' : item.role === 'member' ? ' • Opiekun' : item.role === 'observer' ? ' • Obserwator' : ''}
                  </Text>
                  <Text style={styles.sub}>
                    Urządzenie: {item.device_id?.slice(0, 8) || '—'}
                  </Text>
                </View>
                <Text style={styles.time}>{formatDateTime(item.created_at)}</Text>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  content: {
    paddingHorizontal: 18,
    paddingBottom: 40,
  },
  hint: {
    fontSize: 13,
    color: Palette.textMuted,
    marginTop: 12,
    marginBottom: 14,
    paddingHorizontal: 4,
  },
  card: {
    backgroundColor: Palette.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F2F0',
    gap: 12,
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  info: {
    flex: 1,
  },
  name: {
    fontSize: 15,
    fontWeight: '600',
    color: Palette.text,
  },
  sub: {
    fontSize: 12,
    color: Palette.textMuted,
    marginTop: 2,
  },
  time: {
    fontSize: 12,
    color: Palette.textSecondary,
    textAlign: 'right',
  },
  empty: {
    padding: 18,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: Palette.textMuted,
  },
});
