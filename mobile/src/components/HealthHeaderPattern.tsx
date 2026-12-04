import React from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, Path, Pattern, Rect } from "react-native-svg";
/**
 * Subtle repeating healthcare vector pattern (medical cross, pulse, heart, capsule)
 * rendered behind the green dashboard header without intercepting touch events.
 */
export function HealthHeaderPattern() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern
            id="health-bg-pattern"
            width="120"
            height="120"
            patternUnits="userSpaceOnUse"
          >
            {/* Medical cross (top-left) */}
            <Path
              d="M20 12h6v8h8v6h-8v8h-6v-8h-8v-6h8z"
              fill="#FFFFFF"
              fillOpacity={0.11}
            />

            {/* Heart outline (top-right) */}
            <Path
              d="M88 22c-3.2-4.2-9.5-3.4-11.5 1.1-2-4.5-8.3-5.3-11.5-1.1-2.8 3.7-2 9 1.7 12.2l9.8 8.3 9.8-8.3c3.7-3.2 4.5-8.5 1.7-12.2z"
              stroke="#FFFFFF"
              strokeOpacity={0.12}
              strokeWidth={1.9}
              fill="none"
            />

            {/* ECG heartbeat wave (center-left) */}
            <Path
              d="M8 74h12l4-10 6 18 5-12 4 4h11"
              stroke="#FFFFFF"
              strokeOpacity={0.12}
              strokeWidth={1.9}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />

            {/* Capsule / pill (bottom-right) */}
            <Path
              d="M82 78l14-14a6 6 0 1 1 8.5 8.5l-14 14A6 6 0 1 1 82 78z"
              stroke="#FFFFFF"
              strokeOpacity={0.11}
              strokeWidth={1.9}
              fill="none"
            />
            <Path
              d="M89 71l8.5 8.5"
              stroke="#FFFFFF"
              strokeOpacity={0.11}
              strokeWidth={1.7}
            />

            {/* Small medical cross (bottom-left) */}
            <Path
              d="M28 98h4v5h5v4h-5v5h-4v-5h-5v-4h5z"
              fill="#FFFFFF"
              fillOpacity={0.10}
            />

            {/* Subtle accent dots */}
            <Circle cx={56} cy={46} r={2.2} fill="#FFFFFF" fillOpacity={0.11} />
            <Circle cx={108} cy={48} r={2} fill="#FFFFFF" fillOpacity={0.10} />
            <Circle
              cx={64}
              cy={104}
              r={2.2}
              fill="#FFFFFF"
              fillOpacity={0.10}
            />
          </Pattern>
        </Defs>
        <Rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="url(#health-bg-pattern)"
        />
      </Svg>
    </View>
  );
}
