// Editable Memory & Check-in Outcomes sheet for the native Coach: shows every active note the
// Coach remembers plus open check-ins and recent closed outcomes. Every edit or removal runs
// through the engine's action log so it is Undo-able and immediately refreshes Coach context.
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MemoryCard, MemoryTopic } from '../../engine/model';
import { memoryPeriod } from '../../engine/derived';
import { dateWords, dayKeyAt, deviceTz } from '../../engine/time';
import { noteWords, readWord } from '../../coach/learned-words';
import { dismissibleCheckIns, recentCheckInOutcomes } from '../../coach/check-in';
import { springs } from '../../motion/tokens';
import { F, type Ink } from '../home/look';
import { UNDER_SHEET, useShadeTap } from '../ui/ModalSheet';
import { Press } from '../ui/Press';
import { Icon } from './parts';
import type { Session } from './session';
import { Scrolls } from '../ui/scroll';

const TOPIC: Record<MemoryTopic, [string, string]> = {
  about: ['About you', 'Om dig'], goal: ['Goal', 'Mål'], promise: ['Promise', 'Aftale'], preference: ['Preference', 'Ønske'], health: ['Health', 'Helbred'], life: ['Life', 'Hverdag'],
};

type Fill = { backgroundColor: string; borderColor: string; borderTopColor: string };

export function MemorySheet({
  s, ink, fill, onClose, say, onChanged,
}: {
  s: Session; ink: Ink; fill: Fill; onClose: () => void; say: (msg: string) => void; onChanged: () => void;
}) {
  const { engine, lang, t } = s;
  const da = lang() === 'da';
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [lastUndo, setLastUndo] = useState<string | null>(null);
  const [, setTick] = useState(0);

  const y = useSharedValue(1);
  const closeRef = useRef(() => {});
  closeRef.current = () => {
    Keyboard.dismiss();
    y.value = withSpring(1, { ...springs.sheet, overshootClamping: true }, (done) => {
      'worklet';
      if (done) scheduleOnRN(onClose);
    });
  };
  useEffect(() => { y.value = withSpring(0, springs.sheet); }, [y]);
  const shadeTap = useShadeTap(() => y.value < 0.05, () => closeRef.current());
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { closeRef.current(); return true; });
    return () => sub.remove();
  }, []);

  // its own height and the gap under it, measured: a long list began half in sight and blinked away at the end
  const far = useSharedValue(height);
  const panel = useAnimatedStyle(() => ({ transform: [{ translateY: y.value * far.value }] }));
  const scrim = useAnimatedStyle(() => ({ opacity: 1 - y.value }));

  const now = Date.now();
  const records = engine.allRecords();
  const dayStart = engine.all('settings')[0]?.dayStartHour ?? 0;
  const today = dayKeyAt(now, deviceTz(), dayStart);
  const notes = engine.all('memory')
    .filter((m) => memoryPeriod(m, today) !== 'ended')
    .sort((a, b) => b.lastSeen - a.lastSeen);
  const openChecks = dismissibleCheckIns(records, now);
  const outcomes = recentCheckInOutcomes(records, now);

  const saveEdit = async (m: MemoryCard) => {
    const next = draft.trim();
    if (next.length < 2 || next.length > 200 || next === m.text) { setEditingId(null); return; }
    const res = await engine.commit({
      type: 'coach.memoryEdit',
      label: da ? `rettede noten til ${noteWords(next)}` : `updated note to ${noteWords(next)}`,
      source: 'tap',
      ops: [{
        op: 'update', id: m.id, ifRev: m.rev,
        set: { text: next, lastSeen: Date.now(), was: [...(m.was ?? []), { text: m.text, at: Date.now() }] },
      }],
    });
    setEditingId(null);
    if (res.status === 'saved' && res.action) {
      setLastUndo(res.action.id);
      say(da ? 'Note opdateret.' : 'Note updated.');
      onChanged();
      setTick((x) => x + 1);
    }
  };

  const forget = async (m: MemoryCard) => {
    const res = await engine.commit({
      type: 'coach.forget',
      label: da ? `glemte ${noteWords(m.text)}` : `forgot ${noteWords(m.text)}`,
      source: 'tap',
      ops: [{ op: 'delete', id: m.id, ifRev: m.rev }],
    });
    if (res.status === 'saved' && res.action) {
      setLastUndo(res.action.id);
      say(da ? 'Note fjernet.' : 'Note removed.');
      onChanged();
      setTick((x) => x + 1);
    }
  };

  const dismissCheckIn = async (id: string, rev: number) => {
    const res = await engine.commit({
      type: 'coach.close_check_in',
      label: da ? 'afsluttede opfølgningen' : 'closed the check-in',
      source: 'tap',
      ops: [{ op: 'update', id, ifRev: rev, set: { stage: 'dismissed' } }],
    });
    if (res.status === 'saved' && res.action) {
      setLastUndo(res.action.id);
      say(da ? 'Opfølgning afsluttet.' : 'Check-in dismissed.');
      onChanged();
      setTick((x) => x + 1);
    }
  };

  const undoLast = async () => {
    if (!lastUndo) return;
    const res = await engine.undo(lastUndo, { source: 'tap' });
    if (res.status === 'saved') {
      setLastUndo(null);
      say(t('undone'));
      onChanged();
      setTick((x) => x + 1);
    }
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(6,8,20,0.34)' }, scrim]}>
        <Pressable style={StyleSheet.absoluteFill} {...shadeTap} accessibilityLabel={t('close')} />
      </Animated.View>
      <Animated.View onLayout={(e) => { far.value = e.nativeEvent.layout.height + insets.bottom + 24; }} style={[st.wrap, { bottom: insets.bottom + UNDER_SHEET }, panel]}>
        {/* a number, not a percentage: inside an auto-height parent a % max height is ignored and a long list ran off the screen */}
        <View style={[st.sheet, fill, { maxHeight: Math.round(height * 0.78) - insets.top }]}>
          <View style={st.header}>
            <Text style={[st.h, { color: ink.ink, flex: 1 }]}>{da ? 'Hukommelse og opfølgninger' : 'Memory & check-ins'}</Text>
            {lastUndo && (
              <Press on="fixed" label={t('undo')} onPress={() => void undoLast()} style={[st.smallBtn, { backgroundColor: ink.button }]}>
                <Text style={[st.smallBtnT, { color: ink.buttonInk }]}>{t('undo')}</Text>
              </Press>
            )}
            <Press on="fixed" label={t('close')} onPress={() => closeRef.current()} style={[st.round, { backgroundColor: ink.track }]}>
              <Icon name="close" color={ink.ink} />
            </Press>
          </View>

          <Scrolls>{(moves) => <ScrollView {...moves} showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingBottom: 8 }}>
            <Text style={[st.section, { color: ink.soft }]}>
              {da ? `Aktive noter (${notes.length})` : `Active notes (${notes.length})`}
            </Text>
            {!notes.length && (
              <Text style={[st.small, { color: ink.soft }]}>
                {da ? 'Coachen husker ingen personlige noter endnu.' : 'No personal notes remembered yet.'}
              </Text>
            )}
            {notes.map((m) => (
              <View key={m.id} style={[st.item, { borderColor: ink.track }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={[st.tag, { color: ink.soft, borderColor: ink.track }]}>{readWord(m.text) ? (da ? 'Dit ord' : 'Your word') : TOPIC[m.topic][da ? 1 : 0]}</Text>
                  {!!m.validUntil && <Text style={[st.meta, { color: ink.soft }]}>{da ? 'til' : 'until'} {dateWords(m.validUntil, today, da ? 'da' : 'en')}</Text>}
                </View>
                {editingId === m.id ? (
                  <View style={{ gap: 8 }}>
                    <TextInput
                      value={draft} onChangeText={setDraft} maxLength={200} multiline autoFocus
                      style={[st.input, { color: ink.ink, backgroundColor: ink.track }]}
                    />
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Press label={t('save')} onPress={() => void saveEdit(m)} style={[st.smallBtn, { backgroundColor: ink.button }]}>
                        <Text style={[st.smallBtnT, { color: ink.buttonInk }]}>{t('save')}</Text>
                      </Press>
                      <Press label={t('cancel')} onPress={() => setEditingId(null)} style={[st.smallBtn, { backgroundColor: ink.track }]}>
                        <Text style={[st.smallBtnT, { color: ink.ink }]}>{t('cancel')}</Text>
                      </Press>
                    </View>
                  </View>
                ) : (
                  <>
                    <Text style={[st.body, { color: ink.ink }]}>{m.text}</Text>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Press label={da ? 'Redigér' : 'Edit'} onPress={() => { setEditingId(m.id); setDraft(m.text); }} style={[st.smallBtn, { backgroundColor: ink.track }]}>
                        <Text style={[st.smallBtnT, { color: ink.ink }]}>{da ? 'Redigér' : 'Edit'}</Text>
                      </Press>
                      <Press label={da ? 'Glem' : 'Forget'} onPress={() => void forget(m)} style={[st.smallBtn, { backgroundColor: ink.track }]}>
                        <Text style={[st.smallBtnT, { color: ink.soft }]}>{da ? 'Glem' : 'Forget'}</Text>
                      </Press>
                    </View>
                  </>
                )}
              </View>
            ))}

            {openChecks.length > 0 && (
              <>
                <Text style={[st.section, { color: ink.soft, marginTop: 4 }]}>
                  {da ? `Planlagte opfølgninger (${openChecks.length})` : `Scheduled check-ins (${openChecks.length})`}
                </Text>
                {openChecks.map((item) => (
                  <View key={item.id} style={[st.item, { borderColor: ink.track }]}>
                    <Text style={[st.meta, { color: ink.soft }]}>
                      {da ? `Efter ${item.checkIn?.after === 'wrestling' ? 'brydning' : 'træning'}` : `After ${item.checkIn?.after === 'wrestling' ? 'wrestling' : 'workout'}`}
                      {item.checkIn?.eventDay ? ` · ${dateWords(item.checkIn.eventDay, today, da ? 'da' : 'en')}` : ''}
                    </Text>
                    <Text style={[st.body, { color: ink.ink }]}>{item.text}</Text>
                    <Press label={da ? 'Afslut' : 'Dismiss'} onPress={() => void dismissCheckIn(item.id, item.rev)} style={[st.smallBtn, { backgroundColor: ink.track, alignSelf: 'flex-start' }]}>
                      <Text style={[st.smallBtnT, { color: ink.soft }]}>{da ? 'Afslut' : 'Dismiss'}</Text>
                    </Press>
                  </View>
                ))}
              </>
            )}

            {outcomes.length > 0 && (
              <>
                <Text style={[st.section, { color: ink.soft, marginTop: 4 }]}>
                  {da ? 'Seneste erfaringer' : 'Recent outcomes'}
                </Text>
                {outcomes.map((o, idx) => (
                  <View key={`${o.day}-${idx}`} style={[st.item, { borderColor: ink.track }]}>
                    <Text style={[st.meta, { color: ink.soft }]}>{dateWords(o.day, today, da ? 'da' : 'en')} · {o.question}</Text>
                    <Text style={[st.body, { color: ink.ink }]}>{o.text}</Text>
                  </View>
                ))}
              </>
            )}
          </ScrollView>}</Scrolls>
        </View>
      </Animated.View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12 },
  sheet: { borderRadius: 30, borderWidth: StyleSheet.hairlineWidth, padding: 20, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  h: { fontFamily: F.semibold, fontSize: 18, letterSpacing: -0.3 },
  section: { fontFamily: F.semibold, fontSize: 12.5, textTransform: 'uppercase', letterSpacing: 0.6 },
  item: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, padding: 13, gap: 8 },
  tag: { fontFamily: F.medium, fontSize: 11.5, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth },
  meta: { fontFamily: F.regular, fontSize: 12.5 },
  body: { fontFamily: F.regular, fontSize: 15, lineHeight: 21 },
  small: { fontFamily: F.regular, fontSize: 13.5, lineHeight: 19 },
  input: { minHeight: 44, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, fontFamily: F.regular, fontSize: 15 },
  smallBtn: { minHeight: 36, paddingHorizontal: 14, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  smallBtnT: { fontFamily: F.medium, fontSize: 13.5 },
});
