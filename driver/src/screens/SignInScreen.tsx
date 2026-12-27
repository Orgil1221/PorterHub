import { useState } from 'react';
import { Image, KeyboardAvoidingView, ScrollView, Text, View } from 'react-native';
import { DEMO, DEMO_CODE } from '../lib/demo';
import { explain, supabase } from '../lib/supabase';
import { truckPhoto } from '../lib/trucks';
import { Brand, Button, colors, Field, Notice, styles } from '../ui';

export function SignInScreen() {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (request: () => PromiseLike<{ error: { message: string; code?: string } | null }>, onDone?: () => void) => {
    setBusy(true);
    setError('');
    const result = await request();
    setBusy(false);
    if (result.error) setError(explain(result.error));
    else onDone?.();
  };

  const number = `+976${phone}`;
  const sendCode = () => run(() => supabase.auth.signInWithOtp({ phone: number }), () => setSent(true));
  const verify = () => run(() => supabase.auth.verifyOtp({ phone: number, token: code, type: 'sms' }));

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={{ height: 210, padding: 16, overflow: 'hidden', backgroundColor: colors.blue }}>
          <Brand size={28} />
          <Image source={truckPhoto('bongo')} style={{ position: 'absolute', left: 4, bottom: 26, width: 150, height: 150 }} resizeMode="contain" />
          <Image source={truckPhoto('amjirgaa', true)} style={{ position: 'absolute', right: -6, bottom: 4, width: 210, height: 210 }} resizeMode="contain" />
        </View>
        <View style={[styles.sheet, styles.content, { flex: 1, paddingTop: 24 }]}>
          <Text style={styles.title}>TeeverHub Жолооч</Text>
          {sent ? (
            <>
              <Text style={styles.text}>{DEMO ? `Туршилтын горим: SMS ирэхгүй. Код нь ${DEMO_CODE}.` : `${phone} дугаарт ирсэн 6 оронтой кодыг оруулна уу.`}</Text>
              <Field
                label="Код"
                value={code}
                onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
                keyboardType="number-pad"
                autoComplete="sms-otp"
                maxLength={6}
                autoFocus
                style={{ fontFamily: 'Onest-SemiBold', fontSize: 26, letterSpacing: 9, textAlign: 'center' }}
              />
              {error !== '' && <Notice>{error}</Notice>}
              <Button title="Нэвтрэх" onPress={verify} busy={busy} disabled={code.length !== 6} />
              <Button
                title="Дугаар солих эсвэл дахин код авах"
                kind="secondary"
                disabled={busy}
                onPress={() => {
                  setSent(false);
                  setCode('');
                  setError('');
                }}
              />
            </>
          ) : (
            <>
              <Text style={styles.text}>Утасны дугаараа оруулбал нэвтрэх код SMS-ээр ирнэ.</Text>
              <Field
                label="Утасны дугаар"
                prefix="+976"
                value={phone}
                onChangeText={(v) => setPhone(v.replace(/\D/g, ''))}
                keyboardType="phone-pad"
                autoComplete="tel-national"
                placeholder="8 оронтой дугаар"
                maxLength={8}
              />
              {error !== '' && <Notice>{error}</Notice>}
              <Button title="Код авах" onPress={sendCode} busy={busy} disabled={phone.length !== 8} />
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
