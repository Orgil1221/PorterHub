import type { Session } from '@supabase/supabase-js';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { DEMO } from './lib/demo';
import { configured, supabase } from './lib/supabase';
import { stopTracking } from './lib/tracking';
import type { Driver, VehicleType } from './lib/types';
import { MainScreen } from './screens/MainScreen';
import { ProfileForm } from './screens/ProfileForm';
import { SignInScreen } from './screens/SignInScreen';
import { WaitingScreen } from './screens/WaitingScreen';
import { Button, colors, fonts, Notice, styles } from './ui';

export default function App() {
  const [loaded, failed] = useFonts(fonts);
  if (!loaded && !failed) return null; // a moment; the fonts are inside the app
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={styles.screen}>
        {DEMO && (
          <Text style={[styles.muted, { textAlign: 'center', paddingVertical: 3, fontSize: 13, color: colors.ink, backgroundColor: colors.cream }]}>
            Туршилтын горим: бүх мэдээлэл зохиомол
          </Text>
        )}
        {configured ? <Root /> : <NotConfigured />}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function NotConfigured() {
  return (
    <View style={styles.content}>
      <Notice>Апп серверийн тохиргоогүй бүтээгдсэн байна. README файлын зааврыг үзнэ үү.</Notice>
    </View>
  );
}

function Root() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (!next) stopTracking().catch(console.warn);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (session === undefined) return <Loading />;
  if (!session) return <SignInScreen />;
  return <SignedIn key={session.user.id} userId={session.user.id} />;
}

function Loading() {
  return <ActivityIndicator style={{ flex: 1 }} size="large" color={colors.blue} />;
}

function SignedIn({ userId }: { userId: string }) {
  // undefined: not loaded yet; null: signed in but not registered.
  const [driver, setDriver] = useState<Driver | null | undefined>(undefined);
  const [types, setTypes] = useState<VehicleType[]>([]);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);

  const reload = useCallback(async () => {
    const [row, list] = await Promise.all([
      supabase
        .from('drivers')
        .select('id, name, phone, vehicle_type, vehicle_model, plate, body, insured, photo_path, approval, review_note, status')
        .eq('id', userId)
        .maybeSingle<Driver>(),
      supabase.from('vehicle_types').select('code, name, active').order('sort'),
    ]);
    if (row.error || list.error) return setFailed(true);
    setFailed(false);
    setTypes(list.data);
    setDriver(row.data);
  }, [userId]);

  useEffect(() => {
    reload();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') reload();
    });
    return () => sub.remove();
  }, [reload]);

  if (driver === undefined) {
    if (!failed) return <Loading />;
    return (
      <View style={styles.content}>
        <Notice>Холбогдож чадсангүй. Интернэтээ шалгана уу.</Notice>
        <Button title="Дахин оролдох" onPress={reload} />
      </View>
    );
  }

  if (!driver || editing) {
    return (
      <ProfileForm
        userId={userId}
        driver={driver}
        types={types}
        onCancel={driver ? () => setEditing(false) : undefined}
        onSaved={async () => {
          await stopTracking();
          await reload();
          setEditing(false);
        }}
      />
    );
  }

  if (driver.approval !== 'approved') {
    return <WaitingScreen userId={userId} approval={driver.approval} note={driver.review_note} onRefresh={reload} onEdit={() => setEditing(true)} />;
  }
  return <MainScreen driver={driver} types={types} reload={reload} onEdit={() => setEditing(true)} />;
}
