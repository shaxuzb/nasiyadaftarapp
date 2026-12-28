import { TextStyle } from 'react-native';
import { ms } from './scale';

export const typography: Record<string, TextStyle> = {
  displayLarge: {
    fontSize:   ms(32),
    fontWeight: '800',
    letterSpacing: -0.5,
    lineHeight: ms(40),
  },
  displayMedium: {
    fontSize:   ms(26),
    fontWeight: '700',
    letterSpacing: -0.3,
    lineHeight: ms(34),
  },
  headingLarge: {
    fontSize:   ms(22),
    fontWeight: '700',
    letterSpacing: -0.2,
    lineHeight: ms(30),
  },
  headingMedium: {
    fontSize:   ms(18),
    fontWeight: '700',
    letterSpacing: -0.1,
    lineHeight: ms(26),
  },
  headingSmall: {
    fontSize:   ms(15),
    fontWeight: '600',
    lineHeight: ms(22),
  },
  bodyLarge: {
    fontSize:   ms(16),
    fontWeight: '400',
    lineHeight: ms(24),
  },
  bodyMedium: {
    fontSize:   ms(14),
    fontWeight: '400',
    lineHeight: ms(18),
  },
  bodySmall: {
    fontSize:   ms(13),
    fontWeight: '400',
    lineHeight: ms(19),
  },
  caption: {
    fontSize:   ms(12),
    fontWeight: '400',
    lineHeight: ms(17),
  },
  label: {
    fontSize:   ms(14),
    fontWeight: '600',
    letterSpacing: 0.2,
    lineHeight: ms(18),
  },
  labelSmall: {
    fontSize:   ms(12),
    fontWeight: '600',
    letterSpacing: 0.5,
    lineHeight: ms(16),
  },
  mono: {
    fontSize:   ms(15),
    fontWeight: '600',
    letterSpacing: -0.3,
    lineHeight: ms(22),
  },
};
