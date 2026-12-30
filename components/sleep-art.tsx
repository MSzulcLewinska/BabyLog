import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';

export const NightPalette = {
  sky: '#15152F',
  card: '#25254A',
  cardSoft: '#1E1E3E',
  line: 'rgba(255, 255, 255, 0.09)',
  text: '#F5F4FF',
  textSecondary: '#BDB9E6',
  accent: '#A79FFF',
  accentStrong: '#7C72F2',
  sun: '#FFD27A',
  dusk: '#F3A683',
};

type GlyphProps = { x?: number; y?: number; scale?: number; opacity?: number };

function place({ x = 0, y = 0, scale = 1 }: GlyphProps): string {
  return `translate(${x} ${y}) scale(${scale})`;
}

const RAYS = Array.from({ length: 8 }, (_, index) => (index * Math.PI) / 4);

/** Słońce — poranna pobudka. */
export function SunGlyph(props: GlyphProps) {
  return (
    <G transform={place(props)} opacity={props.opacity ?? 1}>
      <Circle r={5.5} fill={NightPalette.sun} />
      {RAYS.map((angle) => (
        <Line
          key={angle}
          x1={Math.cos(angle) * 8.2}
          y1={Math.sin(angle) * 8.2}
          x2={Math.cos(angle) * 10.8}
          y2={Math.sin(angle) * 10.8}
          stroke={NightPalette.sun}
          strokeWidth={1.8}
          strokeLinecap="round"
        />
      ))}
    </G>
  );
}

/** Księżyc — sen nocny. */
export function MoonGlyph(props: GlyphProps) {
  return (
    <G transform={place(props)} opacity={props.opacity ?? 1}>
      <Path
        d="M 2.2 -9 A 9 9 0 1 0 9 2.6 A 7.4 7.4 0 0 1 2.2 -9 Z"
        fill="#D9D5FF"
      />
    </G>
  );
}

/** Chmurka ze słońcem — drzemka. */
export function NapGlyph(props: GlyphProps) {
  return (
    <G transform={place(props)} opacity={props.opacity ?? 1}>
      <Circle cx={3.6} cy={-4.6} r={4.8} fill={NightPalette.sun} />
      <Path
        d="M -6.5 6.5 A 4 4 0 0 1 -6 -1.4 A 5.2 5.2 0 0 1 3.9 -1.9 A 4.4 4.4 0 0 1 5.5 6.5 Z"
        fill="#E9E7FF"
      />
    </G>
  );
}

/** Gwiazdy mają stałe miejsca — nie skaczą przy odświeżaniu ekranu. */
const STARS = Array.from({ length: 46 }, (_, index) => {
  const random = (salt: number) => {
    const value = Math.sin((index + 1) * salt) * 43758.5453;
    return value - Math.floor(value);
  };
  return {
    cx: `${(random(12.9898) * 100).toFixed(2)}%`,
    cy: `${(random(78.233) * 100).toFixed(2)}%`,
    r: 0.7 + random(39.425) * 1.1,
    opacity: 0.2 + random(93.989) * 0.5,
  };
});

export function NightSky() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%">
        {STARS.map((star, index) => (
          <Circle
            key={index}
            cx={star.cx}
            cy={star.cy}
            r={star.r}
            fill="#FFFFFF"
            opacity={star.opacity}
          />
        ))}
      </Svg>
    </View>
  );
}
