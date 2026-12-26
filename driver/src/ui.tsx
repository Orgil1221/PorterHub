import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';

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
};

type ButtonProps = {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  busy?: boolean;
  disabled?: boolean;
};

export function Button({ title, onPress, kind = 'primary', busy, disabled }: ButtonProps) {
  const off = busy || disabled;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [styles.button, styles[kind], (pressed || off) && { opacity: 0.6 }]}
    >
      {busy ? (
        <ActivityIndicator color={kind === 'primary' ? colors.white : colors.ink} />
      ) : (
        <Text style={[styles.buttonText, kind === 'primary' && { color: colors.white }, kind === 'danger' && { color: colors.red }]}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function Field({ label, hint, ...input }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={colors.muted} style={styles.input} {...input} />
      {hint && <Text style={styles.muted}>{hint}</Text>}
    </View>
  );
}

/** A row of options where exactly one is chosen. */
export function Choice<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: { value: T; label: string; color?: string }[];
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
            style={[styles.option, on && { backgroundColor: o.color ?? colors.ink }]}
          >
            <Text style={[styles.buttonText, on && { color: colors.white }]}>{o.label}</Text>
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
  content: { padding: 20, gap: 16 },
  title: { fontSize: 26, fontWeight: '700', color: colors.ink },
  subtitle: { fontSize: 18, fontWeight: '700', color: colors.ink },
  text: { fontSize: 16, lineHeight: 23, color: colors.ink },
  muted: { fontSize: 14, lineHeight: 20, color: colors.muted },
  label: { fontSize: 15, fontWeight: '600', color: colors.ink },
  input: {
    borderWidth: 1, borderColor: '#aab3c8', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 17, color: colors.ink, backgroundColor: colors.white,
  },
  button: { minHeight: 52, borderRadius: 14, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: colors.blue },
  secondary: { backgroundColor: colors.ground },
  danger: { backgroundColor: '#fbeae9' },
  buttonText: { fontSize: 16, fontWeight: '600', color: colors.ink, textAlign: 'center' },
  choice: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: {
    flexGrow: 1, minHeight: 50, borderRadius: 12, paddingHorizontal: 14, backgroundColor: colors.ground,
    alignItems: 'center', justifyContent: 'center',
  },
  notice: { backgroundColor: '#fff4da', color: colors.ink, borderRadius: 10, padding: 12, fontSize: 15, lineHeight: 21, overflow: 'hidden' },
});
