import { TEETH, type Tooth, type ToothRecord } from '@/lib/teeth';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, {
  Defs,
  G,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';

const VIEW_W = 360;
const VIEW_H = 224;
const CX = 180;
const STEPS = 60;

/** Łuk zębów: wysokość linii dziąsła na przodzie i na boku. */
const UPPER_ARCH = { front: 62, side: 34 };
const LOWER_ARCH = { front: 162, side: 190 };
/** Połowa szerokości łuku — zęby prawie się stykają. */
const SPAN = 134;
/** Kąt pochylenia zęba na skraju łuku. */
const TILT = 10;
/** O ile ząb jest wsunięty za linię dziąsła. */
const SINK = 3;
/** Szerokość pola dotyku jednego zęba. */
const CELL_W = (2 * SPAN) / 9;

const HEIGHT: Record<Tooth['kind'], number> = {
  incisor: 32,
  canine: 36,
  molar: 28,
};

/** Kształt korony rysowany od linii dziąsła (y = 0) w dół. */
const TOOTH_PATH: Record<Tooth['kind'], string> = {
  incisor:
    'M -10 0 C -10 4 -12 6 -13.2 9 C -14 11 -14 14 -14 17 L -14 24 Q -14 31 -6.5 31 L 6.5 31 Q 14 31 14 24 L 14 17 C 14 14 14 11 13.2 9 C 12 6 10 4 10 0 Z',
  canine:
    'M -9.5 0 C -9.5 4 -11 6 -12 9 C -13 12 -13 15 -13 18 L -13 21 Q -13 26 -8.5 28 Q -4 30 0 35 Q 4 30 8.5 28 Q 13 26 13 21 L 13 18 C 13 15 13 12 12 9 C 11 6 9.5 4 9.5 0 Z',
  molar:
    'M -10.5 0 C -10.5 4 -12.5 6 -14 9 C -15 11 -15 14 -15 17 L -15 21 Q -15 27 -8 27 L -2.5 27 Q 0 24.5 2.5 27 L 8 27 Q 15 27 15 21 L 15 17 C 15 14 15 11 14 9 C 12.5 6 10.5 4 10.5 0 Z',
};

function tFor(slot: number): number {
  return (slot - 4.5) / 4.5;
}

function archY(t: number, jaw: Tooth['jaw']): number {
  const { front, side } = jaw === 'upper' ? UPPER_ARCH : LOWER_ARCH;
  return front + (side - front) * t * t;
}

function archPath(jaw: Tooth['jaw']): string {
  const points: string[] = [];
  for (let i = 0; i <= STEPS; i += 1) {
    const t = -1 + (2 * i) / STEPS;
    const x = CX + SPAN * t;
    const y = archY(t, jaw);
    points.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return points.join(' ');
}

type Props = {
  records: ToothRecord[];
  selectedId?: string | null;
  onPressTooth: (tooth: Tooth) => void;
};

export function TeethChart({ records, selectedId, onPressTooth }: Props) {
  const byId = useMemo(() => {
    const map = new Map<string, ToothRecord>();
    for (const record of records) map.set(record.toothId, record);
    return map;
  }, [records]);

  const upperArch = useMemo(() => archPath('upper'), []);
  const lowerArch = useMemo(() => archPath('lower'), []);

  return (
    <View style={styles.wrap}>
      <Svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        preserveAspectRatio="xMidYMid meet"
      >
        <Defs>
          <LinearGradient id="chartBg" x1="0" y1="0" x2="0.35" y2="1">
            <Stop offset="0" stopColor="#FFFDFB" />
            <Stop offset="0.55" stopColor="#F8FCF8" />
            <Stop offset="1" stopColor="#EFF8F2" />
          </LinearGradient>

          <LinearGradient id="gumLine" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#F0B2B8" stopOpacity="0" />
            <Stop offset="0.16" stopColor="#F0B2B8" />
            <Stop offset="0.84" stopColor="#F0B2B8" />
            <Stop offset="1" stopColor="#F0B2B8" stopOpacity="0" />
          </LinearGradient>

          <LinearGradient id="toothWhite" x1="0" y1="0" x2="0.2" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" />
            <Stop offset="0.62" stopColor="#FEFDFB" />
            <Stop offset="1" stopColor="#F8F2E9" />
          </LinearGradient>

          <LinearGradient id="toothPending" x1="0" y1="0" x2="0.2" y2="1">
            <Stop offset="0" stopColor="#F2F6F3" />
            <Stop offset="1" stopColor="#E2EAE5" />
          </LinearGradient>
        </Defs>

        <Rect
          x={0}
          y={0}
          width={VIEW_W}
          height={VIEW_H}
          rx={24}
          fill="url(#chartBg)"
        />

        {/* linia dziąsła */}
        <Path
          d={upperArch}
          stroke="url(#gumLine)"
          strokeWidth={13}
          strokeLinecap="round"
          fill="none"
          opacity={0.75}
        />
        <Path
          d={lowerArch}
          stroke="url(#gumLine)"
          strokeWidth={13}
          strokeLinecap="round"
          fill="none"
          opacity={0.75}
        />

        {/* zęby */}
        {TEETH.map((tooth) => {
          const record = byId.get(tooth.id);
          const erupted = Boolean(record);
          const selected = selectedId === tooth.id;
          const t = tFor(tooth.slot);
          const x = CX + SPAN * t;
          const y = archY(t, tooth.jaw);
          const h = HEIGHT[tooth.kind];
          const upper = tooth.jaw === 'upper';
          const angle = (upper ? -1 : 1) * t * TILT;
          const d = TOOTH_PATH[tooth.kind];

          return (
            <G
              key={tooth.id}
              transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${angle.toFixed(
                2
              )}) ${upper ? '' : 'scale(1 -1) '}translate(0 ${
                upper ? SINK : -SINK
              })`}
            >
              {/* miękki cień pod zębem */}
              <Path
                d={d}
                fill="#B39A98"
                opacity={erupted ? 0.2 : 0.12}
                transform="translate(1 3)"
              />

              <Path
                d={d}
                fill={erupted ? 'url(#toothWhite)' : 'url(#toothPending)'}
                stroke={erupted ? '#E9DAC7' : '#D3DFD8'}
                strokeWidth={1.15}
                strokeLinejoin="round"
              />

              {erupted ? (
                <Path
                  d={`M -7.5 ${h * 0.58} Q -3.5 ${h * 0.5} 1 ${h * 0.6}`}
                  stroke="#FFFFFF"
                  strokeWidth={2.6}
                  strokeLinecap="round"
                  fill="none"
                  opacity={0.85}
                />
              ) : null}

              {selected ? (
                <>
                  <Path d={d} fill="#34C759" opacity={0.14} />
                  <Path
                    d={d}
                    fill="none"
                    stroke="#34C759"
                    strokeWidth={2.6}
                    strokeLinejoin="round"
                  />
                </>
              ) : null}
            </G>
          );
        })}
      </Svg>

      {/* Pola dotyku — zwykłe Pressable, żeby stukanie działało pewnie na Androidzie i iOS. */}
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        {TEETH.map((tooth) => {
          const t = tFor(tooth.slot);
          const h = HEIGHT[tooth.kind];
          const x = CX + SPAN * t;
          const y = archY(t, tooth.jaw);
          const cellH = h + 14;
          const left = x - CELL_W / 2;
          const top = tooth.jaw === 'upper' ? y - 4 : y - cellH + 4;

          return (
            <Pressable
              key={tooth.id}
              onPress={() => onPressTooth(tooth)}
              accessibilityRole="button"
              accessibilityLabel={tooth.label}
              style={{
                position: 'absolute',
                left: `${(left / VIEW_W) * 100}%`,
                top: `${(top / VIEW_H) * 100}%`,
                width: `${(CELL_W / VIEW_W) * 100}%`,
                height: `${(cellH / VIEW_H) * 100}%`,
              }}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    aspectRatio: VIEW_W / VIEW_H,
    borderRadius: 22,
    overflow: 'hidden',
  },
});
