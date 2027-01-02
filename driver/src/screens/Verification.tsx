import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Image, Text, View } from 'react-native';
import { DOCUMENTS, pickPhoto, removePhotos, type Source, uploadPhoto } from '../lib/photos';
import { explain, supabase } from '../lib/supabase';
import type { Documents } from '../lib/types';
import { Button, colors, Notice, styles } from '../ui';

const WIDTH = 1600; // small print must stay readable

const LOOK = {
  none: { icon: 'ribbon', color: colors.blue, title: 'Баталгаажсан тэмдэг авах' },
  pending: { icon: 'time', color: colors.busy, title: 'Бичиг баримтыг шалгаж байна' },
  verified: { icon: 'checkmark-circle', color: colors.blue, title: 'Баталгаажсан жолооч' },
  rejected: { icon: 'alert-circle', color: colors.red, title: 'Бичиг баримт баталгаажсангүй' },
} as const;
const TEXT = {
  none: 'Жолооны үнэмлэх, машины гэрчилгээгээ шалгуулбал хэрэглэгчид нэрийн тань доор "Баталгаажсан" тэмдэг харагдана.',
  pending: 'Шалгаж дуусмагц "Баталгаажсан" тэмдэг өөрөө гарна.',
  verified: 'Хэрэглэгчид тэмдгийг тань харж байна. Нэр, улсын дугаар, машины төрлөө солибол дахин шалгуулна.',
  rejected: 'Доорх шалтгааныг засаад зургаа дахин илгээнэ үү.',
};

/** Where the driver's document check stands, with a form for sending the two photos. */
export function Verification({ userId }: { userId: string }) {
  // undefined: not loaded yet; null: nothing sent.
  const [sent, setSent] = useState<Documents | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [license, setLicense] = useState<string | null>(null);
  const [certificate, setCertificate] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('driver_documents')
      .select('license_path, certificate_path, state, note')
      .eq('driver_id', userId)
      .maybeSingle<Documents>();
    if (error) return setError(explain(error));
    setError('');
    setSent(data);
  }, [userId]);

  useEffect(() => {
    load();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    return () => sub.remove();
  }, [load]);

  const state = sent?.state ?? 'none';
  useEffect(() => {
    if (state !== 'pending') return;
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [state, load]);

  const pick = async (source: Source, set: (uri: string) => void) => {
    setError('');
    try {
      const uri = await pickPhoto(source);
      if (uri) set(uri);
    } catch (e) {
      setError(explain(e as Error));
    }
  };

  const send = async () => {
    if (!license) return setError('Жолооны үнэмлэхийнхээ зургийг оруулна уу.');
    if (!certificate) return setError('Машины гэрчилгээнийхээ зургийг оруулна уу.');
    setBusy(true);
    setError('');
    try {
      // Leftovers of an attempt that failed halfway; photos an admin may be looking at stay until the new ones are in.
      await removePhotos(DOCUMENTS, userId, sent ? [sent.license_path, sent.certificate_path] : []);
      const paths = [
        await uploadPhoto(DOCUMENTS, userId, license, WIDTH, 'license-'),
        await uploadPhoto(DOCUMENTS, userId, certificate, WIDTH, 'certificate-'),
      ];
      const { error } = await supabase.rpc('submit_documents', { p_license_path: paths[0], p_certificate_path: paths[1] });
      if (error) throw error;
      await removePhotos(DOCUMENTS, userId, paths).catch(console.warn);
      setOpen(false);
      setLicense(null);
      setCertificate(null);
      await load();
    } catch (e) {
      setError(explain(e as Error));
    }
    setBusy(false);
  };

  if (sent === undefined) return error ? <Notice>{error}</Notice> : null;
  const look = LOOK[state];
  return (
    <View style={{ gap: 12, padding: 14, borderWidth: 1, borderColor: colors.line, borderRadius: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name={look.icon} size={26} color={look.color} />
        <Text style={[styles.subtitle, { flex: 1 }]}>{look.title}</Text>
      </View>
      <Text style={styles.muted}>{TEXT[state]}</Text>
      {state === 'rejected' && !!sent?.note && <Notice>Шалтгаан: {sent.note}</Notice>}
      {open && state !== 'verified' && (
        <>
          <Paper label="Жолооны үнэмлэх" uri={license} disabled={busy} onPick={(source) => pick(source, setLicense)} />
          <Paper label="Машины гэрчилгээ" uri={certificate} disabled={busy} onPick={(source) => pick(source, setCertificate)} />
          <Text style={styles.muted}>
            Бичиг нь тод уншигдаж, дөрвөн булан нь бүтэн харагдах ёстой. Зургийг зөвхөн та болон шалгах ажилтан харна. Шалгаж дуусмагц устгана.
          </Text>
        </>
      )}
      {error !== '' && <Notice>{error}</Notice>}
      {open && state !== 'verified' && <Button title="Зөвшөөрч, илгээх" icon="send" onPress={send} busy={busy} />}
      {!open && state !== 'verified' && (
        <Button title={state === 'none' ? 'Бичиг баримт илгээх' : 'Зургаа дахин илгээх'} icon="document-text" kind="secondary" onPress={() => setOpen(true)} />
      )}
    </View>
  );
}

function Paper({ label, uri, disabled, onPick }: { label: string; uri: string | null; disabled: boolean; onPick: (source: Source) => void }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.label}>{label}</Text>
      {uri && <Image source={{ uri }} accessibilityLabel={label} resizeMode="contain" style={{ width: '100%', aspectRatio: 3 / 2, borderRadius: 14, backgroundColor: colors.ground }} />}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Button title="Зураг авах" icon="camera" kind="secondary" onPress={() => onPick('camera')} disabled={disabled} /></View>
        <View style={{ flex: 1 }}><Button title="Сангаас" icon="images" kind="secondary" onPress={() => onPick('library')} disabled={disabled} /></View>
      </View>
    </View>
  );
}
