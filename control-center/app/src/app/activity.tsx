import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, View } from 'react-native';
import type { Event, Severity } from '../api/types';
import { EventRow } from '../components/domain';
import { Screen } from '../components/Screen';
import { Button, EmptyState, Field, Text } from '../components/ui';
import { humanize } from '../lib/format';
import { hrefFor } from '../services/push';
import { getClient, markRead, messageForError, useApp } from '../state/app';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space } from '../theme/tokens';

const PAGE = 30;
const KINDS = ['approval.requested', 'approval.decided', 'approval.executed', 'message', 'task.completed', 'report', 'error', 'agent.disabled', 'control.paused', 'login', 'download'];

function Chips<T extends string>({ label, options, value, onChange }: { label: string; options: (T | '')[]; value: T | ''; onChange: (v: T | '') => void }) {
  const { c } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs, paddingHorizontal: space.lg }} accessibilityLabel={label}>
      {options.map((o) => {
        const active = o === value;
        return (
          <Pressable
            key={o || 'all'}
            onPress={() => onChange(o)}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${label}: ${o ? humanize(o) : 'All'}`}
            style={{ minHeight: 36, paddingHorizontal: space.md, justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: active ? c.primary : c.border, backgroundColor: active ? c.surfaceAlt : 'transparent' }}
          >
            <Text variant="small" style={{ color: active ? c.primary : c.textMuted, fontWeight: active ? '700' : '500' }}>
              {o ? humanize(o) : `Any ${label.toLowerCase()}`}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function localFilter(events: Event[], f: { q: string; severity: string; team: string; kind: string }) {
  const q = f.q.toLowerCase();
  return events
    .filter((e) => (!f.severity || e.severity === f.severity) && (!f.team || e.team === f.team) && (!f.kind || e.kind === f.kind))
    .filter((e) => !q || `${e.title} ${e.body ?? ''} ${e.actor}`.toLowerCase().includes(q))
    .slice()
    .reverse();
}

export default function Activity() {
  const online = useApp((s) => s.online);
  const cached = useApp((s) => s.cache.events);
  const readIds = useApp((s) => s.readIds);
  const [q, setQ] = useState('');
  const [severity, setSeverity] = useState<Severity | ''>('');
  const [team, setTeam] = useState<string | ''>('');
  const [kind, setKind] = useState<string | ''>('');
  const [items, setItems] = useState<Event[]>([]);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);

  const load = useCallback(
    async (reset: boolean) => {
      const filters = { q, severity, team, kind };
      const client = getClient();
      if (!online || !client) {
        setItems(localFilter(cached, filters));
        setDone(true);
        return;
      }
      const my = ++reqId.current;
      setLoading(true);
      setError(null);
      try {
        const before = reset ? undefined : items.length ? Math.min(...items.map((e) => e.seq)) : undefined;
        const page = await client.events({ q: q || undefined, severity: severity || undefined, team: team || undefined, kind: kind || undefined, before, limit: PAGE });
        if (my !== reqId.current) return;
        const sorted = [...page].sort((a, b) => b.seq - a.seq);
        setItems((prev) => (reset ? sorted : [...prev, ...sorted.filter((e) => !prev.some((p) => p.id === e.id))]));
        setDone(page.length < PAGE);
      } catch (e) {
        if (my !== reqId.current) return;
        setError(messageForError(e));
        if (reset) setItems(localFilter(cached, filters));
      } finally {
        if (my === reqId.current) setLoading(false);
      }
    },
    [q, severity, team, kind, online, cached, items],
  );

  // Debounced reload when filters change.
  useEffect(() => {
    const t = setTimeout(() => void load(true), q ? 300 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, severity, team, kind, online]);

  return (
    <Screen title="Activity log" back scroll={false}>
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
        <Field label="Search" value={q} onChangeText={setQ} placeholder="Search titles, details, agents" autoCorrect={false} returnKeyType="search" />
      </View>
      <View style={{ gap: space.xs }}>
        <Chips label="Severity" options={['', 'urgent', 'update', 'report']} value={severity} onChange={(v) => setSeverity(v as Severity | '')} />
        <Chips label="Team" options={['', 'core', 'studio', 'tech']} value={team} onChange={setTeam} />
        <Chips label="Kind" options={['', ...KINDS]} value={kind} onChange={setKind} />
      </View>
      {!online ? (
        <Text variant="small" tone="muted" style={{ paddingHorizontal: space.lg, paddingTop: space.sm }}>
          Offline: searching the {cached.length} events stored on this device.
        </Text>
      ) : null}
      {error ? (
        <Text variant="small" tone="urgent" style={{ paddingHorizontal: space.lg, paddingTop: space.sm }}>
          {error}
        </Text>
      ) : null}
      <FlatList
        data={items}
        keyExtractor={(e) => e.id}
        contentContainerStyle={{ padding: space.lg, gap: space.sm, flexGrow: 1 }}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (!loading && !done && online) void load(false);
        }}
        renderItem={({ item }) => (
          <EventRow
            ev={item}
            unread={!readIds[item.id]}
            onPress={() => {
              markRead([item.id]);
              const href = hrefFor({ eventId: item.id, refType: item.refType, refId: item.refId });
              if (href) router.push(href as never);
            }}
          />
        )}
        ListEmptyComponent={loading ? undefined : <EmptyState icon="search" title="No matching events" body="Try a different search or filter." />}
        ListFooterComponent={
          loading ? (
            <ActivityIndicator style={{ margin: space.lg }} />
          ) : !done && items.length ? (
            <Button label="Load older" kind="secondary" onPress={() => void load(false)} />
          ) : undefined
        }
      />
    </Screen>
  );
}
