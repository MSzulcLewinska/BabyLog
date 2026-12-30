import {
  MoonGlyph,
  NapGlyph,
  NightPalette,
  SunGlyph,
} from '@/components/sleep-art';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg';

export type RingItem = {
  key: string;
  start: number;
  end: number;
  /** done/active — zapisany sen; planned — przewidywany; wake — przebudzenie. */
  state: 'done' | 'active' | 'planned' | 'wake';
  /** Godziny przy łuku — tylko dla najważniejszego elementu, żeby nie było tłoku. */
  labels?: [string, string];
};

type SleepRingProps = {
  mode: 'day' | 'night';
  from: number;
  to: number;
  now: number;
  items: RingItem[];
  startLabel: string;
  endLabel: string;
  /** Tekst w środku pierścienia. */
  children: ReactNode;
};

// SVG nie dziedziczy czcionki — bez nazwy przeglądarka bierze szeryfową.
const FONT = Platform.OS === 'ios' ? undefined : 'sans-serif';

const WIDTH = 360;
const HEIGHT = 334;
const CX = 180;
const CY = 176;
const RADIUS = 132;
const BAND = 34;
/** Łuk zaczyna się na dole po lewej i biegnie zegarowo na dół po prawej. */
const START_ANGLE = 125;
const SWEEP = 290;

function point(angle: number, radius = RADIUS): [number, number] {
  const radians = (angle * Math.PI) / 180;
  return [CX + Math.cos(radians) * radius, CY + Math.sin(radians) * radius];
}

const at = ([x, y]: [number, number]) => `${x.toFixed(2)} ${y.toFixed(2)}`;

function arc(from: number, to: number): string {
  const large = to - from > 180 ? 1 : 0;
  return `M ${at(point(from))} A ${RADIUS} ${RADIUS} 0 ${large} 1 ${at(point(to))}`;
}

/** Zaokrąglona pastylka wygięta wzdłuż łuku. */
function capsule(from: number, to: number, thickness: number): string {
  const half = thickness / 2;
  const outer = RADIUS + half;
  const inner = RADIUS - half;
  const end = Math.max(to, from + 0.01);
  const large = end - from > 180 ? 1 : 0;
  return [
    `M ${at(point(from, outer))}`,
    `A ${outer} ${outer} 0 ${large} 1 ${at(point(end, outer))}`,
    `A ${half} ${half} 0 0 1 ${at(point(end, inner))}`,
    `A ${inner} ${inner} 0 ${large} 0 ${at(point(from, inner))}`,
    `A ${half} ${half} 0 0 1 ${at(point(from, outer))}`,
    'Z',
  ].join(' ');
}

function RingLabel({ angle, text }: { angle: number; text: string }) {
  const [x, y] = point(angle, RADIUS + BAND / 2 + 13);
  // Napis biegnie wzdłuż łuku, ale nigdy do góry nogami.
  let rotation = (angle + 90) % 360;
  if (rotation > 90 && rotation < 270) rotation -= 180;
  return (
    <SvgText
      x={0}
      y={0}
      transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rotation.toFixed(1)})`}
      fill={NightPalette.accent}
      fontSize={13}
      fontFamily={FONT}
          fontWeight="600"
      textAnchor="middle"
      alignmentBaseline="middle"
    >
      {text}
    </SvgText>
  );
}

export function SleepRing({
  mode,
  from,
  to,
  now,
  items,
  startLabel,
  endLabel,
  children,
}: SleepRingProps) {
  const length = Math.max(1, to - from);
  const angleOf = (ms: number) =>
    START_ANGLE + SWEEP * Math.min(1, Math.max(0, (ms - from) / length));

  const nowAngle = angleOf(now);
  const [startX, startY] = point(START_ANGLE);
  const [endX, endY] = point(START_ANGLE + SWEEP);
  const isDay = mode === 'day';
  const StartGlyph = isDay ? SunGlyph : MoonGlyph;
  const EndGlyph = isDay ? MoonGlyph : SunGlyph;
  const startColor = isDay ? NightPalette.sun : NightPalette.accent;
  const endColor = isDay ? NightPalette.accent : NightPalette.sun;

  return (
    <View style={styles.wrap}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
        <Path
          d={arc(START_ANGLE, START_ANGLE + SWEEP)}
          stroke="#FFFFFF"
          strokeOpacity={0.06}
          strokeWidth={BAND}
          strokeLinecap="round"
          fill="none"
        />
        {nowAngle > START_ANGLE + 0.5 ? (
          <Path
            d={arc(START_ANGLE, nowAngle)}
            stroke={NightPalette.accent}
            strokeOpacity={isDay ? 0.16 : 0.3}
            strokeWidth={BAND}
            strokeLinecap="round"
            fill="none"
          />
        ) : null}

        {items.map((item) => {
          const start = angleOf(item.start);
          const end = angleOf(Math.max(item.end, item.start));
          const [x, y] = point((start + end) / 2);

          if (item.state === 'wake') {
            return (
              <Path
                key={item.key}
                d={capsule(start, end, 14)}
                fill={NightPalette.dusk}
              />
            );
          }

          const planned = item.state === 'planned';
          return (
            <G key={item.key}>
              <Path
                d={capsule(start, end, BAND)}
                fill={planned ? '#24244C' : '#39357A'}
                stroke={planned ? NightPalette.accent : '#C9C4FF'}
                strokeWidth={item.state === 'active' ? 3 : 2}
                strokeDasharray={planned ? '0.1 6' : undefined}
                strokeLinecap="round"
              />
              <NapGlyph x={x} y={y} scale={0.95} opacity={planned ? 0.75 : 1} />
              {item.labels ? (
                <>
                  <RingLabel angle={start - 5} text={item.labels[0]} />
                  <RingLabel angle={end + 5} text={item.labels[1]} />
                </>
              ) : null}
            </G>
          );
        })}

        {now >= from && now <= to ? (
          <Circle
            cx={point(nowAngle)[0]}
            cy={point(nowAngle)[1]}
            r={5}
            fill="#FFFFFF"
          />
        ) : null}

        <Circle
          cx={startX}
          cy={startY}
          r={20}
          fill="#2C2A50"
          stroke={startColor}
          strokeWidth={2.5}
        />
        <StartGlyph x={startX} y={startY} scale={0.95} />
        <Circle
          cx={endX}
          cy={endY}
          r={20}
          fill="#2C2A50"
          stroke={endColor}
          strokeWidth={2.5}
          strokeDasharray="0.1 6"
          strokeLinecap="round"
        />
        <EndGlyph x={endX} y={endY} scale={0.95} />
        <SvgText
          x={startX}
          y={startY + 38}
          fill={startColor}
          fontSize={14}
          fontFamily={FONT}
          fontWeight="600"
          textAnchor="middle"
        >
          {startLabel}
        </SvgText>
        <SvgText
          x={endX}
          y={endY + 38}
          fill={endColor}
          fontSize={14}
          fontFamily={FONT}
          fontWeight="600"
          textAnchor="middle"
        >
          {endLabel}
        </SvgText>
      </Svg>
      <View style={styles.center} pointerEvents="none">
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    aspectRatio: WIDTH / HEIGHT,
  },
  center: {
    position: 'absolute',
    left: '20%',
    right: '20%',
    top: '22%',
    bottom: '24%',
    justifyContent: 'center',
  },
});
