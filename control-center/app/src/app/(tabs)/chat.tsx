import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import type { Message } from '../../api/types';
import { Screen } from '../../components/Screen';
import { EmptyState, Row, Text } from '../../components/ui';
import { actorId, humanize, timeAgo } from '../../lib/format';
import { sendMessage, useApp } from '../../state/app';
import { useTheme } from '../../theme/ThemeProvider';
import { MIN_TOUCH, radius, space, teamColor, type } from '../../theme/tokens';

type ChatItem = Message & { pending?: boolean };
const TEAMS = [undefined, 'core', 'studio', 'tech'] as const;

export default function Chat() {
  const { c } = useTheme();
  const messages = useApp((s) => s.cache.messages);
  const outbox = useApp((s) => s.outbox);
  const agents = useApp((s) => s.cache.agents);
  const online = useApp((s) => s.online);
  const [text, setText] = useState('');
  const [team, setTeam] = useState<string | undefined>(undefined);

  const items: ChatItem[] = useMemo(() => {
    const sent = new Set(messages.map((m) => m.clientId).filter(Boolean));
    const pending: ChatItem[] = outbox
      .filter((o) => o.kind === 'message' && !sent.has(o.clientId))
      .map((o) => ({ id: `pending-${o.clientId}`, ts: o.createdAt, from: 'owner', text: o.kind === 'message' ? o.text : '', clientId: o.clientId, team: o.kind === 'message' ? o.team : undefined, pending: true }));
    return [...messages, ...pending].sort((a, b) => a.ts.localeCompare(b.ts)).reverse();
  }, [messages, outbox]);

  const send = () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    void sendMessage(t, team);
  };
  const nameOf = (from: string) => agents.find((a) => a.id === actorId(from))?.name ?? actorId(from);

  return (
    <Screen title="Chat" subtitle="Talk to MmannXdream and the teams" scroll={false}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
        <FlatList
          inverted
          data={items}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: space.lg, gap: space.sm, flexGrow: 1 }}
          ListEmptyComponent={<EmptyState icon="chatbubbles" title="No messages yet" body="Give the teams an instruction. They read it on their next check-in." />}
          renderItem={({ item }) => <Bubble m={item} mine={item.from === 'owner'} name={nameOf(item.from)} online={online} agentTeam={agents.find((a) => a.id === actorId(item.from))?.team} />}
        />
        <View style={{ borderTopWidth: 1, borderColor: c.border, backgroundColor: c.surface, padding: space.sm, gap: space.sm }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }} accessibilityLabel="Send to">
            {TEAMS.map((t) => {
              const active = team === t;
              const color = t ? teamColor(c, t) : c.primary;
              return (
                <Pressable
                  key={t ?? 'all'}
                  onPress={() => setTeam(t)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`Send to ${t ? humanize(t) + ' team' : 'everyone'}`}
                  style={{ minHeight: 36, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: active ? color : c.border, backgroundColor: active ? c.surfaceAlt : 'transparent', justifyContent: 'center' }}
                >
                  <Text variant="small" style={{ color: active ? color : c.textMuted, fontWeight: active ? '700' : '500' }}>
                    {t ? humanize(t) : 'Everyone'}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Row gap={space.sm} style={{ alignItems: 'flex-end' }}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={online ? 'Message the teams…' : 'Offline: messages will be queued'}
              placeholderTextColor={c.textMuted}
              multiline
              accessibilityLabel="Message"
              maxFontSizeMultiplier={1.6}
              style={[type.body, { flex: 1, color: c.text, backgroundColor: c.surfaceAlt, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, paddingHorizontal: space.md, paddingVertical: 11, minHeight: MIN_TOUCH + 4, maxHeight: 140 }]}
            />
            <Pressable
              onPress={send}
              disabled={!text.trim()}
              accessibilityRole="button"
              accessibilityLabel="Send message"
              style={{ width: MIN_TOUCH + 4, height: MIN_TOUCH + 4, borderRadius: radius.md, backgroundColor: text.trim() ? c.primary : c.border, alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons name="send" size={20} color={text.trim() ? c.onPrimary : c.textMuted} />
            </Pressable>
          </Row>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Bubble({ m, mine, name, online, agentTeam }: { m: ChatItem; mine: boolean; name: string; online: boolean; agentTeam?: string }) {
  const { c } = useTheme();
  const accent = mine ? c.primary : teamColor(c, agentTeam ?? m.team);
  const status = m.pending ? (online ? 'Sending…' : 'Waiting for connection') : m.readByAgentsAt ? 'Read by agents' : mine ? 'Sent' : '';
  return (
    <View
      accessible
      accessibilityLabel={`${mine ? 'You' : name}: ${m.text}. ${timeAgo(m.ts)}. ${status}`}
      style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '86%', gap: 2 }}
    >
      {!mine ? (
        <Text variant="caption" style={{ color: accent, marginLeft: space.xs }}>
          {name}
        </Text>
      ) : null}
      <View
        style={{
          backgroundColor: mine ? c.primary : c.surface,
          borderColor: mine ? c.primary : c.border,
          borderLeftColor: accent,
          borderLeftWidth: mine ? 1 : 4,
          borderWidth: 1,
          borderRadius: radius.lg,
          borderBottomRightRadius: mine ? 4 : radius.lg,
          borderBottomLeftRadius: mine ? radius.lg : 4,
          paddingHorizontal: space.md,
          paddingVertical: space.sm,
          opacity: m.pending ? 0.75 : 1,
        }}
      >
        <Text style={{ color: mine ? c.onPrimary : c.text }}>{m.text}</Text>
      </View>
      <Row gap={4} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', marginHorizontal: space.xs }}>
        {m.pending ? <Ionicons name={online ? 'time-outline' : 'cloud-offline-outline'} size={13} color={online ? c.textMuted : c.warning} /> : null}
        <Text variant="small" style={{ fontSize: 12, color: m.pending && !online ? c.warning : c.textMuted }}>
          {[m.team && mine ? `to ${humanize(m.team)}` : '', timeAgo(m.ts), status].filter(Boolean).join(' · ')}
        </Text>
      </Row>
    </View>
  );
}
