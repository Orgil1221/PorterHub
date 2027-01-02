import Ionicons from '@expo/vector-icons/Ionicons';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';

export const colors = {
  blue: '#1d4fc4',
  amber: '#ffb21a',
  green: '#14804a',
  ink: '#16203a',
  muted: '#5a6480',
  line: '#dde2ee',
  ground: '#eef1f8',
  red: '#b3261e',
  white: '#ffffff',
  cream: '#fff4da',
  mint: '#e4f4ea',
  free: '#0f6b3c',
  busy: '#a85a00',
  star: '#b87400',
};

/** The website's typeface. On Android each weight is a family of its own. */
export const fonts = {
  Onest: require('../assets/fonts/Onest_400Regular.ttf'),
  'Onest-SemiBold': require('../assets/fonts/Onest_600SemiBold.ttf'),
  'Onest-Bold': require('../assets/fonts/Onest_700Bold.ttf'),
};
const regular = { fontFamily: 'Onest' };
const semibold = { fontFamily: 'Onest-SemiBold' };
const bold = { fontFamily: 'Onest-Bold' };

type Icon = ComponentProps<typeof Ionicons>['name'];

export function Brand({ size = 24 }: { size?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.36 }}>
      <Image source={require('../assets/logo.webp')} style={{ height: size * 1.5, width: size * 1.5 * (240 / 152) }} accessible={false} />
      <Text style={[semibold, { fontSize: size, letterSpacing: -0.5, color: colors.white }]}>
        Teever<Text style={[bold, { color: colors.amber }]}>Hub</Text>
      </Text>
    </View>
  );
}

type ButtonProps = {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  icon?: Icon;
  busy?: boolean;
  disabled?: boolean;
};

export function Button({ title, onPress, kind = 'primary', icon, busy, disabled }: ButtonProps) {
  const off = busy || disabled;
  const color = kind === 'primary' ? colors.white : kind === 'danger' ? colors.red : colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [styles.button, styles[kind], off && { opacity: 0.55 }, pressed && styles.pressed]}
    >
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={20} color={kind === 'secondary' ? colors.blue : color} />}
          <Text style={[styles.buttonText, { color }, kind === 'primary' && { fontSize: 18 }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Field({ label, prefix, style, ...input }: TextInputProps & { label: string; prefix?: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.field, focused && { borderColor: colors.blue, borderWidth: 2, paddingHorizontal: 13 }]}>
        {prefix && <Text style={[styles.text, { fontSize: 17, color: colors.muted }]}>{prefix}</Text>}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.muted}
          style={[styles.input, style]}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          {...input}
        />
      </View>
    </View>
  );
}

/** A switch between a few options where exactly one is chosen. */
export function Choice<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: readonly { value: T; label: string; color?: string; icon?: Icon }[];
  value: T | null;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <View accessibilityRole="radiogroup" style={styles.choice}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled }}
            disabled={disabled}
            onPress={() => onChange(o.value)}
            style={[styles.option, on && styles.chosen, on && o.color ? { backgroundColor: o.color } : null]}
          >
            {o.icon && <Ionicons name={o.icon} size={20} color={on ? colors.white : colors.muted} />}
            <Text numberOfLines={1} style={[styles.buttonText, { color: !on ? colors.muted : o.color ? colors.white : colors.ink }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityLiveRegion="polite" style={styles.notice}>
      {children}
    </Text>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  content: { padding: 16, gap: 16 },
  title: { ...bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.3, color: colors.ink },
  subtitle: { ...bold, fontSize: 18, lineHeight: 24, color: colors.ink },
  text: { ...regular, fontSize: 16, lineHeight: 23, color: colors.ink },
  muted: { ...regular, fontSize: 14, lineHeight: 20, color: colors.muted },
  label: { ...semibold, fontSize: 15, color: colors.ink },
  field: {
    flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, borderWidth: 1, borderColor: '#aab3c8', borderRadius: 14,
    paddingHorizontal: 14, backgroundColor: colors.white,
  },
  input: { ...regular, flex: 1, minWidth: 0, paddingVertical: 10, fontSize: 17, color: colors.ink },
  button: { flexDirection: 'row', gap: 8, minHeight: 54, borderRadius: 14, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  primary: { backgroundColor: colors.blue },
  secondary: { backgroundColor: colors.ground },
  danger: { backgroundColor: '#fbeae9' },
  buttonText: { ...semibold, flexShrink: 1, fontSize: 16, color: colors.ink, textAlign: 'center' },
  choice: { flexDirection: 'row', padding: 4, borderRadius: 18, backgroundColor: colors.ground },
  option: { flex: 1, minHeight: 48, gap: 2, paddingVertical: 6, borderRadius: 14, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  chosen: { backgroundColor: colors.white, boxShadow: '0 1px 4px #16203a26' },
  card: { borderRadius: 16, padding: 14, gap: 10, backgroundColor: colors.ground },
  sheet: { marginTop: -20, borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: colors.white, boxShadow: '0 -6px 24px #16203a1f' },
  notice: { ...regular, backgroundColor: colors.cream, color: colors.ink, borderRadius: 12, padding: 12, fontSize: 15, lineHeight: 21, overflow: 'hidden' },
});
