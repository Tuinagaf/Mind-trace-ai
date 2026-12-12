import React, { useEffect, useRef } from "react";
import { Animated, Easing, Image, StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { useTheme } from "@/theme/ThemeContext";

const BRAND_LOGO_SRC = require("../../assets/logotachnen.png");

interface AnimatedBrandLogoProps {
  size?: "xs" | "sm" | "md" | "lg";
  animate?: boolean;
  showPedestal?: boolean;
}

const SIZE_PX = {
  xs: 34,
  sm: 44,
  md: 96,
  lg: 164,
};

const SPARKLES = [
  { top: "10%", left: "14%", size: 12, phase: 0 },
  { top: "16%", right: "12%", size: 10, phase: 0.25 },
  { bottom: "26%", left: "8%", size: 9, phase: 0.5 },
  { bottom: "22%", right: "10%", size: 11, phase: 0.75 },
];

export function AnimatedBrandLogo({
  size = "md",
  animate = true,
  showPedestal,
}: AnimatedBrandLogoProps) {
  const { colors, mode } = useTheme();
  const isDark = mode === "dark";
  const px = SIZE_PX[size];
  const renderPedestal = showPedestal ?? size === "lg";
  const showOrbits = animate && (size === "md" || size === "lg");

  const floatAnim = useRef(new Animated.Value(0)).current;
  const orbitPrimary = useRef(new Animated.Value(0)).current;
  const orbitSecondary = useRef(new Animated.Value(0)).current;
  const glowAnim = useRef(new Animated.Value(0)).current;
  const sparkleAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!animate) return;

    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: 1,
          duration: 2600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: 2600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const orbit1Loop = Animated.loop(
      Animated.timing(orbitPrimary, {
        toValue: 1,
        duration: 16000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const orbit2Loop = Animated.loop(
      Animated.timing(orbitSecondary, {
        toValue: 1,
        duration: 22000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(glowAnim, {
          toValue: 1,
          duration: 3000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(glowAnim, {
          toValue: 0,
          duration: 3000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const sparkleLoop = Animated.loop(
      Animated.timing(sparkleAnim, {
        toValue: 1,
        duration: 4200,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    floatLoop.start();
    if (showOrbits) {
      orbit1Loop.start();
      orbit2Loop.start();
      glowLoop.start();
      sparkleLoop.start();
    }

    return () => {
      floatLoop.stop();
      orbit1Loop.stop();
      orbit2Loop.stop();
      glowLoop.stop();
      sparkleLoop.stop();
    };
  }, [animate, showOrbits, floatAnim, orbitPrimary, orbitSecondary, glowAnim, sparkleAnim]);

  const translateY = floatAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, size === "lg" ? -10 : size === "md" ? -6 : -2],
  });

  const gentleTilt = floatAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ["-1.2deg", "0deg", "1.2deg"],
  });

  const shadowScale = floatAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0.84],
  });

  const shadowOpacity = floatAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.34, 0.16],
  });

  const spin1 = orbitPrimary.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  const spin2 = orbitSecondary.interpolate({
    inputRange: [0, 1],
    outputRange: ["360deg", "0deg"],
  });

  const glowScale = glowAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.92, 1.09],
  });

  const glowOpacity = glowAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.45, 0.82],
  });

  // Compact sizes (xs, sm) mirror Web BrandLogo.tsx cleanly
  if (size === "xs" || size === "sm") {
    return (
      <View style={[styles.compactWrap, { width: px, height: px }]}>
        <Animated.View style={{ transform: [{ translateY: animate ? translateY : 0 }] }}>
          <Image
            source={BRAND_LOGO_SRC}
            style={{ width: px, height: px }}
            resizeMode="contain"
          />
        </Animated.View>
      </View>
    );
  }

  const stageW = px * 1.48;
  const stageH = renderPedestal ? px * 1.44 : px * 1.32;
  const ring1 = px * 1.34;
  const ring2 = px * 1.18;

  return (
    <View style={[styles.stage, { width: stageW, height: stageH }]}>
      {/* 1. Ambient Soft Glow behind logo (matches Web hero-ambient-glow) */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.ambientGlow,
          {
            width: px * 1.12,
            height: px * 1.12,
            borderRadius: px,
            backgroundColor: isDark ? "rgba(74, 184, 154, 0.18)" : "rgba(56, 178, 172, 0.18)",
            opacity: glowOpacity,
            transform: [{ scale: glowScale }],
          },
        ]}
      />

      {/* 2. Dual Orbit Light Rings (matches Web hero-orbit-primary & secondary) */}
      {showOrbits && (
        <>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.orbitLayer,
              {
                width: ring1,
                height: ring1,
                transform: [{ scaleY: 0.42 }, { rotate: spin1 }],
              },
            ]}
          >
            <Svg width={ring1} height={ring1} viewBox="0 0 120 120">
              <Circle
                cx="60"
                cy="60"
                r="55"
                stroke={isDark ? "#5EEAD4" : "#0EA5E9"}
                strokeOpacity={0.34}
                strokeWidth="1.4"
                fill="none"
              />
              <Circle cx="60" cy="5" r="3.6" fill={isDark ? "#5EEAD4" : "#0EA5E9"} />
            </Svg>
          </Animated.View>

          <Animated.View
            pointerEvents="none"
            style={[
              styles.orbitLayer,
              {
                width: ring2,
                height: ring2,
                transform: [{ rotate: "-22deg" }, { scaleY: 0.46 }, { rotate: spin2 }],
              },
            ]}
          >
            <Svg width={ring2} height={ring2} viewBox="0 0 120 120">
              <Circle
                cx="60"
                cy="60"
                r="55"
                stroke={isDark ? "#7DD3FC" : "#0F766E"}
                strokeOpacity={0.26}
                strokeWidth="1.2"
                strokeDasharray="6 6"
                fill="none"
              />
              <Circle cx="60" cy="115" r="3" fill={isDark ? "#7DD3FC" : "#0F766E"} />
            </Svg>
          </Animated.View>

          {/* 3. Staggered Gentle 4-Point Sparkles (matches Web hero-sparkle) */}
          {SPARKLES.map((sp, i) => {
            const p = sp.phase;
            const pMid = (p + 0.25) % 1;
            const spOpacity = sparkleAnim.interpolate({
              inputRange: [0, 0.25, 0.5, 0.75, 1],
              outputRange:
                i === 0
                  ? [0.2, 1, 0.25, 0.2, 0.2]
                  : i === 1
                  ? [0.2, 0.2, 1, 0.25, 0.2]
                  : i === 2
                  ? [0.25, 0.2, 0.2, 1, 0.25]
                  : [1, 0.25, 0.2, 0.2, 1],
            });
            const spScale = sparkleAnim.interpolate({
              inputRange: [0, 0.25, 0.5, 0.75, 1],
              outputRange:
                pMid > 0.5 ? [0.7, 0.9, 1.18, 0.85, 0.7] : [0.85, 1.18, 0.75, 0.9, 0.85],
            });
            return (
              <Animated.View
                key={`sp-${i}`}
                pointerEvents="none"
                style={[
                  styles.sparkleWrap,
                  {
                    top: sp.top as any,
                    bottom: sp.bottom as any,
                    left: sp.left as any,
                    right: sp.right as any,
                    opacity: spOpacity,
                    transform: [{ scale: spScale }],
                  },
                ]}
              >
                <Svg width={sp.size} height={sp.size} viewBox="0 0 24 24">
                  <Path
                    d="M12 2L14.2 9.8L22 12L14.2 14.2L12 22L9.8 14.2L2 12L9.8 9.8L12 2Z"
                    fill={isDark ? "#7DD3FC" : "#0EA5E9"}
                  />
                </Svg>
              </Animated.View>
            );
          })}
        </>
      )}

      {/* 4. Floating Official Transparent Brand Logo (logotachnen.png) */}
      <Animated.View
        style={{
          zIndex: 20,
          marginTop: renderPedestal ? -10 : 0,
          transform: [{ translateY }, { rotate: gentleTilt }],
        }}
      >
        <Image
          source={BRAND_LOGO_SRC}
          style={{ width: px, height: px }}
          resizeMode="contain"
        />
      </Animated.View>

      {/* 5. Pearl-White / Soft-Glass 3D Pedestal underneath logo (matches Web AnimatedLogo3D) */}
      {renderPedestal && (
        <View
          pointerEvents="none"
          style={[
            styles.pedestalOuter,
            {
              width: px * 0.96,
              height: px * 0.23,
              marginTop: -12,
              backgroundColor: isDark ? "#1C2926" : "#F4FAF8",
              borderColor: isDark ? "rgba(94,234,212,0.28)" : "rgba(15,118,110,0.22)",
            },
          ]}
        >
          <View
            style={[
              styles.pedestalInnerRing,
              {
                borderColor: isDark ? "rgba(94,234,212,0.16)" : "rgba(56,189,248,0.28)",
              },
            ]}
          />
          <Animated.View
            style={[
              styles.pedestalShadow,
              {
                backgroundColor: isDark ? "#000000" : colors.primary,
                opacity: shadowOpacity,
                transform: [{ scaleX: shadowScale }],
              },
            ]}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  compactWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  stage: {
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  ambientGlow: {
    position: "absolute",
  },
  orbitLayer: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 5,
  },
  sparkleWrap: {
    position: "absolute",
    zIndex: 15,
  },
  pedestalOuter: {
    borderRadius: 999,
    borderWidth: 1.2,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
    shadowColor: "#0F766E",
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  pedestalInnerRing: {
    position: "absolute",
    top: 4,
    bottom: 4,
    left: 6,
    right: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  pedestalShadow: {
    width: "54%",
    height: "42%",
    borderRadius: 999,
  },
});
