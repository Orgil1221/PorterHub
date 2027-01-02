import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';
import { DEMO, demoFetch } from './demo';

const url = DEMO ? 'https://demo.invalid' : process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = DEMO ? 'demo' : process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const configured = Boolean(url && key);

export const supabase = createClient(url || 'http://not-configured.invalid', key || 'none', {
  auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
  global: DEMO ? { fetch: demoFetch } : {},
});

AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});

const MESSAGES: Record<string, string> = {
  not_approved: 'Таны бүртгэл одоогоор зөвшөөрөгдөөгүй байна.',
  blocked: 'Таны бүртгэл хаагдсан байна.',
  phone_not_verified: 'Утасны дугаараа дахин баталгаажуулна уу.',
  call_not_found: 'Энэ дуудлагад аль хэдийн хариулсан байна.',
  ad_closed: 'Энэ зар хаагдсан байна.',
  too_many_ads: 'Өнөөдөр хэт олон зарын дугаар авлаа. Маргааш дахин оролдоно уу.',
  order_gone: 'Энэ захиалгыг өөр жолооч авсан эсвэл хэрэглэгч цуцалсан байна.',
  not_free: 'Захиалга авахын тулд "Сул" төлөвт байх хэрэгтэй.',
  too_many_orders: 'Өнөөдөр хэт олон захиалга авлаа. Маргааш дахин оролдоно уу.',
  finish_first: 'Эхлээд өмнө авсан захиалгадаа хариулна уу.',
  slow_down: 'Хэт олон мессеж илгээлээ. Нэг минут хүлээнэ үү.',
  group_not_found: 'Та энэ группд байхгүй байна.',
  group_full: 'Нэг группд 100 хүртэл жолооч байж болно.',
  not_owner: 'Зөвхөн группын эзэн гишүүн хасаж болно.',
  too_many_groups: 'Өнөөдөр хэт олон групп үүсгэлээ. Маргааш дахин оролдоно уу.',
  otp_expired: 'Код буруу эсвэл хугацаа нь дууссан байна.',
  over_sms_send_rate_limit: 'Код саяхан илгээсэн. Нэг минутын дараа дахин оролдоно уу.',
  sms_send_failed: 'Код илгээж чадсангүй. Түр хүлээгээд дахин оролдоно уу.',
};

/** What to tell the driver about a failed request. */
export function explain(error: { message: string; code?: string }): string {
  return MESSAGES[error.code ?? ''] ?? MESSAGES[error.message] ?? 'Холбогдож чадсангүй. Интернэтээ шалгаад дахин оролдоно уу.';
}
