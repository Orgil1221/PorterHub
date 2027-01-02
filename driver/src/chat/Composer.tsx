import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, Text, TextInput, View } from 'react-native';
import { audio } from '../lib/voice';
import { colors, Notice, styles } from '../ui';
import { Recorder, type Recording } from './Recorder';

type Props = {
  error: string;
  setError: (text: string) => void;
  onText: (body: string) => Promise<boolean>;
  onVoice: (recording: Recording) => Promise<boolean>;
  onRecord: () => void;
};

export function Composer({ error, setError, onText, onVoice, onRecord }: Props) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [typing, setTyping] = useState(false);

  const record = async () => {
    setError('');
    if (!audio) return setError('Дуут мессежид аппын шинэ хувилбар хэрэгтэй. TeeverHub-ийн шинэ APK-г суулгана уу.');
    const allowed = await audio.requestRecordingPermissionsAsync().catch(() => null);
    if (!allowed?.granted) {
      if (allowed?.canAskAgain !== false) return setError('Дуут мессеж илгээхэд микрофоны зөвшөөрөл хэрэгтэй.');
      return Alert.alert('Микрофоны зөвшөөрөл', 'Утасны тохиргооноос TeeverHub-д микрофон ашиглахыг зөвшөөрнө үү.', [
        { text: 'Болих', style: 'cancel' },
        { text: 'Тохиргоо нээх', onPress: () => Linking.openSettings() },
      ]);
    }
    onRecord();
    setRecording(true);
  };

  const send = async () => {
    const body = draft.trim();
    if (!body) return;
    setSending(true);
    if (await onText(body)) setDraft('');
    setSending(false);
  };

  return (
    <View style={{ padding: 12, gap: 10, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: colors.white, boxShadow: '0 -2px 12px #16203a14' }}>
      {error !== '' && <Notice>{error}</Notice>}
      {recording ? (
        <Recorder onSend={onVoice} onClose={() => setRecording(false)} onError={setError} />
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <TextInput
              accessibilityLabel="Мессеж"
              placeholder="Мессеж бичих"
              placeholderTextColor={colors.muted}
              value={draft}
              onChangeText={setDraft}
              onFocus={() => setTyping(true)}
              onBlur={() => setTyping(false)}
              maxLength={500}
              multiline
              style={[styles.input, { minHeight: 48, maxHeight: 120, borderRadius: 24, paddingHorizontal: 18, backgroundColor: colors.ground }]}
            />
            {draft.trim() !== '' && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Илгээх"
                accessibilityState={{ disabled: sending, busy: sending }}
                disabled={sending}
                onPress={send}
                style={({ pressed }) => [{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.blue }, pressed && styles.pressed]}
              >
                {sending ? <ActivityIndicator color={colors.white} /> : <Ionicons name="send" size={20} color={colors.white} />}
              </Pressable>
            )}
          </View>
          {/* Wide enough to hit without looking. It makes room for the keyboard while typing. */}
          {!typing && draft === '' && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Дуугаар ярих"
              onPress={record}
              style={({ pressed }) => [{ height: 72, borderRadius: 24, flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.blue }, pressed && styles.pressed]}
            >
              <Ionicons name="mic" size={32} color={colors.white} />
              <Text style={[styles.title, { fontSize: 22, color: colors.white }]}>Дуугаар ярих</Text>
            </Pressable>
          )}
        </>
      )}
    </View>
  );
}
