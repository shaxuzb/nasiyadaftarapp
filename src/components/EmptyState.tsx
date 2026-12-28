import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Appear } from './motion';
import { useTheme } from '../hooks/useTheme';
import { spacing, typography } from '../theme';
import { ms } from "../theme/scale";

interface Props {
  iconName:    keyof typeof Ionicons.glyphMap;
  title:       string;
  description?: string;
  action?:     React.ReactNode;
}

export function EmptyState({ iconName, title, description, action }: Props) {
  const theme = useTheme();

  return (
    <Appear style={styles.container}>
      <View style={[styles.iconWrap, { backgroundColor: theme.primaryLight }]}>
        <Ionicons name={iconName} size={34} color={theme.primary} />
      </View>
      <Text style={[typography.headingMedium, styles.title, { color: theme.text }]}>
        {title}
      </Text>
      {description ? (
        <Text style={[typography.bodyMedium, styles.desc, { color: theme.textSecondary }]}>
          {description}
        </Text>
      ) : null}
      {action ? <View style={styles.actionWrap}>{action}</View> : null}
    </Appear>
  );
}

const styles = StyleSheet.create({
  container: {
    flex:           1,
    alignItems:     'center',
    justifyContent: 'center',
    paddingVertical: ms(53),
    paddingHorizontal: ms(28),
  },
  iconWrap: {
    width:         ms(71),
    height:        ms(71),
    borderRadius:  ms(38),
    alignItems:    'center',
    justifyContent:'center',
    marginBottom:  spacing.lg,
  },
  title: {
    textAlign:    'center',
    marginBottom: spacing.sm,
  },
  desc: {
    textAlign:   'center',
    lineHeight:  ms(22),
  },
  actionWrap: {
    marginTop: spacing.lg,
    width: '100%',
  },
});