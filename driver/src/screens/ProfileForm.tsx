import Ionicons from '@expo/vector-icons/Ionicons';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Pressable, ScrollView, Text, View } from 'react-native';
import { CONSENT_POINTS, CONSENT_VERSION } from '../lib/consent';
import { BUCKET, removePhotos } from '../lib/photos';
import { explain, supabase } from '../lib/supabase';
import { truckPhoto } from '../lib/trucks';
import { BODIES, hasBodyChoice, type Driver, type VehicleType } from '../lib/types';
import { Button, Choice, colors, Field, Notice, styles } from '../ui';

async function uploadPhoto(userId: string, uri: string): Promise<string> {
  const image = await ImageManipulator.manipulate(uri).resize({ width: 1024 }).renderAsync();
  const small = await image.saveAsync({ compress: 0.75, format: SaveFormat.JPEG });
  const bytes = await (await fetch(small.uri)).arrayBuffer();
  const path = `${userId}/${Date.now()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: 'image/jpeg' });
  if (error) throw error;
  return path;
}

const INSURED = [
  { value: 'yes', label: 'Даатгалтай' },
  { value: 'no', label: 'Даатгалгүй' },
] as const;

type Props = {
  userId: string;
  driver: Driver | null;
  types: VehicleType[];
  onCancel?: () => void;
  onSaved: () => Promise<void>;
};

export function ProfileForm({ userId, driver, types, onCancel, onSaved }: Props) {
  const [name, setName] = useState(driver?.name ?? '');
  const [type, setType] = useState<string | null>(driver?.vehicle_type ?? null);
  const [model, setModel] = useState(driver?.vehicle_model ?? '');
  const [plate, setPlate] = useState(driver?.plate ?? '');
  const [body, setBody] = useState<string | null>(driver?.body ?? null);
  const [insured, setInsured] = useState<boolean | null>(driver?.insured ?? null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const savedPhoto = driver?.photo_path
    ? supabase.storage.from(BUCKET).getPublicUrl(driver.photo_path).data.publicUrl
    : null;
  const shown = photo ?? savedPhoto;

  const pick = async (source: 'camera' | 'library') => {
    setError('');
    if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
      return setError('Камер ашиглах зөвшөөрөл өгөөгүй байна. Зургийн сангаас сонгож болно.');
    }
    const open = source === 'camera' ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
    const result = await open({ mediaTypes: ['images'] });
    if (!result.canceled) setPhoto(result.assets[0].uri);
  };

  const missing =
    name.trim().length < 2 ? 'Нэрээ оруулна уу.'
    : !type ? 'Машины төрлөө сонгоно уу.'
    : hasBodyChoice(type) && !body ? 'Тэвшнийхээ төрлийг сонгоно уу.'
    : plate.replace(/\s/g, '').length < 4 ? 'Улсын дугаараа оруулна уу.'
    : insured === null ? 'Ачааны даатгалтай эсэхээ сонгоно уу.'
    : !shown ? 'Машиныхаа зургийг оруулна уу.'
    : !agreed ? 'Байршил дамжуулах зөвшөөрлийг тэмдэглэнэ үү.'
    : '';

  const save = async () => {
    if (missing) return setError(missing);
    setBusy(true);
    setError('');
    try {
      if (photo) await removePhotos(userId); // Leftovers from earlier changes; the current photo stays.
      const { error } = await supabase.rpc('save_profile', {
        p_name: name,
        p_vehicle_type: type,
        p_vehicle_model: model,
        p_plate: plate,
        p_photo_path: photo ? await uploadPhoto(userId, photo) : null,
        p_consent_version: CONSENT_VERSION,
        p_body: hasBodyChoice(type) ? body : null,
        p_insured: insured,
      });
      if (error) throw error;
      await onSaved();
    } catch (e) {
      setError(explain(e as Error));
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{driver ? 'Мэдээллээ засах' : 'Жолоочийн бүртгэл'}</Text>
        {driver && <Text style={styles.muted}>Хадгалсны дараа мэдээллийг дахин шалгаж зөвшөөрнө.</Text>}
        <Field label="Нэр" value={name} onChangeText={setName} maxLength={60} autoComplete="name" />
        <View style={{ gap: 6 }}>
          <Text style={styles.label}>Машины төрөл</Text>
          <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -4 }}>
            {types.filter((t) => t.active || t.code === driver?.vehicle_type).map((t) => {
              const on = t.code === type;
              return (
                <View key={t.code} style={{ width: '33.33%', padding: 4 }}>
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={t.name}
                    onPress={() => setType(t.code)}
                    style={({ pressed }) => [
                      { flex: 1, alignItems: 'center', gap: 2, padding: 6, paddingBottom: 8, borderRadius: 16, borderWidth: 2, borderColor: on ? colors.blue : colors.ground, backgroundColor: on ? colors.white : colors.ground },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Image source={truckPhoto(t.code)} style={{ width: '100%', height: 64 }} resizeMode="contain" />
                    <Text numberOfLines={2} style={[styles.label, { fontSize: 14, textAlign: 'center' }, on && { color: colors.blue }]}>{t.name}</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
        {hasBodyChoice(type) && (
          <View style={{ gap: 6 }}>
            <Text style={styles.label}>Тэвш</Text>
            <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
              {BODIES.map((b) => {
                const on = b.code === body;
                return (
                  <Pressable
                    key={b.code}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    onPress={() => setBody(b.code)}
                    style={({ pressed }) => [
                      { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 14, borderWidth: 2, borderColor: on ? colors.blue : colors.ground, backgroundColor: on ? colors.white : colors.ground },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.label, on && { color: colors.blue }]}>{b.name}</Text>
                    <Text style={styles.muted}>{b.detail}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
        <View style={{ gap: 6 }}>
          <Text style={styles.label}>Ачааны даатгал</Text>
          <Choice options={INSURED} value={insured === null ? null : insured ? 'yes' : 'no'} onChange={(v) => setInsured(v === 'yes')} />
          <Text style={styles.muted}>Хэрэглэгчид харагдана. Хүчинтэй даатгалтай бол л "Даатгалтай" гэж сонгоно уу.</Text>
        </View>
        <Field label="Загвар, даац (заавал биш)" value={model} onChangeText={setModel} maxLength={60} placeholder="Hyundai Porter 2, 1 тонн" />
        <Field label="Улсын дугаар" value={plate} onChangeText={setPlate} maxLength={12} autoCapitalize="characters" placeholder="1234 УБА" />

        <View style={{ gap: 8 }}>
          <Text style={styles.label}>Машины зураг</Text>
          {shown && <Image source={{ uri: shown }} accessibilityLabel="Машины зураг" style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 14 }} />}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button title="Зураг авах" icon="camera" kind="secondary" onPress={() => pick('camera')} /></View>
            <View style={{ flex: 1 }}><Button title="Сангаас" icon="images" kind="secondary" onPress={() => pick('library')} /></View>
          </View>
        </View>

        <View style={{ gap: 8, backgroundColor: colors.ground, borderRadius: 16, padding: 14 }}>
          <Text style={styles.subtitle}>Байршлын зөвшөөрөл</Text>
          {CONSENT_POINTS.map((point) => (
            <Text key={point} style={styles.muted}>{point}</Text>
          ))}
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agreed }}
            onPress={() => setAgreed(!agreed)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}
          >
            <View
              style={{
                width: 26, height: 26, borderRadius: 7, borderWidth: 2, borderColor: colors.blue,
                backgroundColor: agreed ? colors.blue : colors.white, alignItems: 'center', justifyContent: 'center',
              }}
            >
              {agreed && <Ionicons name="checkmark" size={18} color={colors.white} />}
            </View>
            <Text style={[styles.text, { flex: 1 }]}>Уншсан, зөвшөөрч байна</Text>
          </Pressable>
        </View>

        {error !== '' && <Notice>{error}</Notice>}
        <Button title={driver ? 'Хадгалах' : 'Бүртгүүлэх'} onPress={save} busy={busy} />
        {onCancel && <Button title="Болих" kind="secondary" onPress={onCancel} disabled={busy} />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
