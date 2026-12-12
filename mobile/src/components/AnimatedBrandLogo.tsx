import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { useTheme } from "@/theme/ThemeContext";

interface AnimatedBrandLogoProps {
  size?: "xs" | "sm" | "md" | "lg";
  animate?: boolean;
}

const SIZE_PX = {
  xs: 32,
  sm: 44,
  md: 76,
  lg: 112,
};

export function AnimatedBrandLogo({ size = "md", animate = true }: AnimatedBrandLogoProps) {
  const { colors } = useTheme();
  const px = SIZE_PX[size];

  const floatAnim = useRef(new Animated.Value(0)).current;
  const orbitAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(0.88)).current;

  useEffect(() => {
    if (!animate) return;
    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: 1,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: 2400,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const orbitLoop = Animated.loop(
      Animated.timing(orbitAnim, {
        toValue: 1,
        duration: 14000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.08,
          duration: 2800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.9,
          duration: 2800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    floatLoop.start();
    orbitLoop.start();
    pulseLoop.start();

    return () => {
      floatLoop.stop();
      orbitLoop.stop();
      pulseLoop.stop();
    };
  }, [animate, floatAnim, orbitAnim, pulseAnim]);

  const translateY = floatAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, size === "lg" ? -7 : size === "md" ? -5 : -2],
  });

  const spin = orbitAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  return (
    <View style={[styles.wrap, { width: px * 1.24, height: px * 1.24 }]}>
      {/* Soft breathing ambient glow */}
      {size !== "xs" && (
        <Animated.View
          style={[
            styles.glow,
            {
              width: px * 1.15,
              height: px * 1.15,
              borderRadius: px,
              backgroundColor: colors.primarySoft,
              transform: [{ scale: pulseAnim }],
            },
          ]}
        />
      )}

      {/* Rotating orbital halo */}
      {animate && size !== "xs" && (
        <Animated.View
          style={[
            styles.orbitWrap,
            {
              width: px * 1.18,
              height: px * 1.18,
              transform: [{ rotate: spin }],
            },
          ]}
        >
          <Svg width={px * 1.18} height={px * 1.18} viewBox="0 0 120 120">
            <Circle
              cx="60"
              cy="60"
              r="54"
              stroke={colors.primary}
              strokeOpacity={0.25}
              strokeWidth="1.5"
              strokeDasharray="6 8"
              fill="none"
            />
            <Circle cx="60" cy="6" r="3.5" fill={colors.warm} />
            <Circle cx="108" cy="86" r="2.5" fill={colors.sun} />
          </Svg>
        </Animated.View>
      )}

      {/* Floating Mind Trace Emblem */}
      <Animated.View style={{ transform: [{ translateY }] }}>
        <Svg width={px} height={px} viewBox="0 0 100 100">
          <Defs>
            <LinearGradient id="mtGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#2E6F5E" />
              <Stop offset="55%" stopColor="#4A8F7B" />
              <Stop offset="100%" stopColor="#6B8CAE" />
            </LinearGradient>
            <LinearGradient id="mtWarm" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#F2CF86" />
              <Stop offset="100%" stopColor="#C97D5D" />
            </LinearGradient>
          </Defs>

          {/* Soft circular badge */}
          <Circle cx="50" cy="50" r="46" fill="url(#mtGrad)" />
          <Circle cx="50" cy="50" r="41" fill="none" stroke="#FFFFFF" strokeOpacity={0.22} strokeWidth="1.5" />

          {/* Cradle hands / lotus petals */}
          <Path
            d="M24 58 C24 72, 36 80, 50 80 C64 80, 76 72, 76 58 C70 65, 60 69, 50 69 C40 69, 30 65, 24 58 Z"
            fill="#FFFFFF"
            fillOpacity={0.92}
          />
          {/* Calm mind waves / leaf crown */}
          <Path
            d="M50 24 C38 24, 30 33, 30 44 C30 53, 37 60, 48 61 L48 36 C48 34, 52 34, 52 36 L52 61 C63 60, 70 53, 70 44 C70 33, 62 24, 50 24 Z"
            fill="#FFFFFF"
            fillOpacity={0.95}
          />
          {/* Warm rising spark / peace dove accent */}
          <Circle cx="50" cy="20" r="5" fill="url(#mtWarm)" />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  glow: {
    position: "absolute",
  },
  orbitWrap: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
});
