import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { ImageSourcePropType } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Audio } from 'expo-av';

type Card = {
  id: string;
  key: string;
  face: ImageSourcePropType;
  isMatched: boolean;
};
type ThemeId = 'classic' | 'cool' | 'candy';

const CARD_IMAGES: ImageSourcePropType[] = [
  require('./assets/cards/card1.png'),
  require('./assets/cards/card2.png'),
  require('./assets/cards/card3.png'),
  require('./assets/cards/card4.png'),
  require('./assets/cards/card5.png'),
  require('./assets/cards/card6.png'),
  require('./assets/cards/card7.png'),
  require('./assets/cards/card8.png'),
  require('./assets/cards/card9.png'),
  require('./assets/cards/card10.png'),
  require('./assets/cards/card11.png'),
  require('./assets/cards/card12.png'),
];

const THEME_POOLS: Record<ThemeId, ImageSourcePropType[]> = {
  classic: CARD_IMAGES,
  cool: [CARD_IMAGES[2], CARD_IMAGES[4], CARD_IMAGES[1], CARD_IMAGES[7], CARD_IMAGES[11], CARD_IMAGES[9], CARD_IMAGES[6], CARD_IMAGES[10], CARD_IMAGES[3], CARD_IMAGES[0], CARD_IMAGES[8], CARD_IMAGES[5]],
  candy: [CARD_IMAGES[5], CARD_IMAGES[8], CARD_IMAGES[10], CARD_IMAGES[0], CARD_IMAGES[6], CARD_IMAGES[3], CARD_IMAGES[9], CARD_IMAGES[2], CARD_IMAGES[11], CARD_IMAGES[1], CARD_IMAGES[7], CARD_IMAGES[4]],
};
const getPoolForLevel = (level: number, theme: ThemeId) => {
  const source = THEME_POOLS[theme];
  if (level < 4) return source.slice(0, 6);
  if (level < 8) return source.slice(0, 9);
  return source;
};

const pairCountForLevel = (level: number) => {
  const growth = Math.floor((level - 1) / 3);
  return Math.min(4 + growth, 10);
};

const shuffle = <T,>(arr: T[]) => {
  const clone = [...arr];
  for (let i = clone.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [clone[i], clone[j]] = [clone[j], clone[i]];
  }
  return clone;
};

function buildDeck(level: number, theme: ThemeId): Card[] {
  const pairCount = pairCountForLevel(level);
  const pool = shuffle(getPoolForLevel(level, theme)).slice(0, pairCount);
  return shuffle(
    pool.flatMap((face, idx) => [
      { id: `${idx}-a`, key: `${idx}`, face, isMatched: false },
      { id: `${idx}-b`, key: `${idx}`, face, isMatched: false },
    ])
  );
}

function GameScreen() {
  const insets = useSafeAreaInsets();
  const [showIntro, setShowIntro] = useState(true);
  const [level, setLevel] = useState(1);
  const [theme, setTheme] = useState<ThemeId>('classic');
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [timeLeft, setTimeLeft] = useState(75);
  const [previewLeft, setPreviewLeft] = useState(5);
  const [gameOver, setGameOver] = useState(false);
  const [cards, setCards] = useState<Card[]>(() => buildDeck(1, 'classic'));
  const [opened, setOpened] = useState<string[]>([]);
  const [vanishingIds, setVanishingIds] = useState<string[]>([]);

  const matchPulse = useRef(new Animated.Value(0)).current;
  const introOpacity = useRef(new Animated.Value(1)).current;
  const introScale = useRef(new Animated.Value(0.92)).current;
  const vanishAnims = useRef<Record<string, Animated.Value>>({});
  const soundsRef = useRef<{
    tap?: Audio.Sound;
    match?: Audio.Sound;
    mismatch?: Audio.Sound;
    levelup?: Audio.Sound;
    gameover?: Audio.Sound;
  }>({});
  const prevGameOver = useRef(false);
  const isPreview = previewLeft > 0;
  const matchedCount = useMemo(() => cards.filter((c) => c.isMatched).length, [cards]);
  const progress = cards.length ? matchedCount / cards.length : 0;
  const cardCount = cards.length;
  const cardSizePct = useMemo(() => {
    if (cardCount <= 8) return 22;
    if (cardCount <= 12) return 21;
    if (cardCount <= 16) return 19;
    return 17.5;
  }, [cardCount]);
  const cardGap = cardCount <= 12 ? 5 : 4;

  const ensureVanishAnim = (id: string) => {
    if (!vanishAnims.current[id]) vanishAnims.current[id] = new Animated.Value(0);
    return vanishAnims.current[id];
  };

  const startVanish = (ids: string[], onDone: () => void) => {
    setVanishingIds((prev) => [...new Set([...prev, ...ids])]);
    const anims = ids.map((id) => ensureVanishAnim(id));
    anims.forEach((anim) => anim.setValue(0));
    Animated.parallel(
      anims.map((anim) =>
        Animated.timing(anim, {
          toValue: 1,
          duration: 380,
          useNativeDriver: true,
        })
      )
    ).start(() => {
      setVanishingIds((prev) => prev.filter((id) => !ids.includes(id)));
      onDone();
    });
  };

  useEffect(() => {
    Animated.timing(introScale, {
      toValue: 1,
      duration: 700,
      useNativeDriver: true,
    }).start();

    const hold = setTimeout(() => {
      Animated.timing(introOpacity, {
        toValue: 0,
        duration: 420,
        useNativeDriver: true,
      }).start(() => setShowIntro(false));
    }, 1200);

    return () => clearTimeout(hold);
  }, [introOpacity, introScale]);

  useEffect(() => {
    const loadSounds = async () => {
      const [tap, match, mismatch, levelup, gameover] = await Promise.all([
        Audio.Sound.createAsync(require('./assets/sfx/tap.wav')),
        Audio.Sound.createAsync(require('./assets/sfx/match.wav')),
        Audio.Sound.createAsync(require('./assets/sfx/mismatch.wav')),
        Audio.Sound.createAsync(require('./assets/sfx/levelup.wav')),
        Audio.Sound.createAsync(require('./assets/sfx/gameover.wav')),
      ]);
      soundsRef.current = {
        tap: tap.sound,
        match: match.sound,
        mismatch: mismatch.sound,
        levelup: levelup.sound,
        gameover: gameover.sound,
      };
    };

    loadSounds().catch(() => null);
    return () => {
      Object.values(soundsRef.current).forEach((s) => s?.unloadAsync().catch(() => null));
    };
  }, []);

  const playSfx = async (name: keyof typeof soundsRef.current) => {
    const s = soundsRef.current[name];
    if (!s) return;
    try {
      await s.replayAsync();
    } catch {
      // ignore sound playback errors to keep gameplay smooth
    }
  };

  useEffect(() => {
    if (gameOver) return;
    const t = setInterval(() => {
      setPreviewLeft((prev) => {
        if (prev > 0) return prev - 1;
        setTimeLeft((ttl) => ttl - 1);
        return prev;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [gameOver]);

  useEffect(() => {
    if (timeLeft <= 0) setGameOver(true);
  }, [timeLeft]);

  useEffect(() => {
    if (gameOver && !prevGameOver.current) {
      playSfx('gameover');
    }
    prevGameOver.current = gameOver;
  }, [gameOver]);

  useEffect(() => {
    if (matchedCount === cards.length && cards.length > 0) {
      const nextLevel = level + 1;
      setLevel(nextLevel);
      setCards(buildDeck(nextLevel, theme));
      setOpened([]);
      setPreviewLeft(5);
      setTimeLeft((prev) => prev + 15);
      setCombo(0);
      const levelMultiplier = 1 + (level - 1) * 0.15;
      const clearBonus = Math.round((100 + level * 10) * levelMultiplier);
      setScore((prev) => prev + clearBonus);
      playSfx('levelup');
      setVanishingIds([]);
      vanishAnims.current = {};
    }
  }, [matchedCount, cards.length, level, theme]);

  const pulse = () => {
    matchPulse.setValue(0);
    Animated.sequence([
      Animated.timing(matchPulse, { toValue: 1, duration: 160, useNativeDriver: true }),
      Animated.timing(matchPulse, { toValue: 0, duration: 220, useNativeDriver: true }),
    ]).start();
  };

  const onPressCard = (id: string) => {
    if (isPreview || gameOver || opened.length >= 2 || vanishingIds.length > 0) return;
    playSfx('tap');
    const current = cards.find((c) => c.id === id);
    if (!current || current.isMatched || opened.includes(id)) return;

    const nextOpened = [...opened, id];
    setOpened(nextOpened);
    if (nextOpened.length < 2) return;

    const [firstId, secondId] = nextOpened;
    const first = cards.find((c) => c.id === firstId);
    const second = cards.find((c) => c.id === secondId);
    if (!first || !second) {
      setOpened([]);
      return;
    }

    if (first.key === second.key) {
      const matchedIds = [first.id, second.id];
      startVanish(matchedIds, () => {
        setCards((prev) => prev.map((c) => (matchedIds.includes(c.id) ? { ...c, isMatched: true } : c)));
      });
      const newCombo = combo + 1;
      setCombo(newCombo);
      const levelMultiplier = 1 + (level - 1) * 0.15;
      const matchPoints = Math.round((20 + newCombo * 5) * levelMultiplier);
      setScore((prev) => prev + matchPoints);
      playSfx('match');
      pulse();
      setOpened([]);
      return;
    }

    setCombo(0);
    playSfx('mismatch');
    setTimeout(() => setOpened([]), 600);
  };

  const restart = () => {
    setLevel(1);
    setScore(0);
    setCombo(0);
    setTimeLeft(75);
    setPreviewLeft(5);
    setGameOver(false);
    setOpened([]);
    setVanishingIds([]);
    vanishAnims.current = {};
    setCards(buildDeck(1, theme));
  };
  const changeTheme = (nextTheme: ThemeId) => {
    if (nextTheme === theme) return;
    setTheme(nextTheme);
    setLevel(1);
    setScore(0);
    setCombo(0);
    setTimeLeft(75);
    setPreviewLeft(5);
    setGameOver(false);
    setOpened([]);
    setVanishingIds([]);
    vanishAnims.current = {};
    setCards(buildDeck(1, nextTheme));
  };

  if (showIntro) {
    return (
      <SafeAreaView style={styles.root}>
        <StatusBar style="light" />
        <View pointerEvents="none" style={styles.bgOrbA} />
        <View pointerEvents="none" style={styles.bgOrbB} />
        <Animated.View
          style={[
            styles.introWrap,
            {
              opacity: introOpacity,
              transform: [{ scale: introScale }],
            },
          ]}
        >
          <Text style={styles.introTitle}>TwinTap</Text>
          <Text style={styles.introSubtitle}>Memory Challenge</Text>
          <View style={styles.introCardsRow}>
            <Image source={CARD_IMAGES[0]} style={styles.introCard} />
            <Image source={CARD_IMAGES[4]} style={styles.introCard} />
            <Image source={CARD_IMAGES[8]} style={styles.introCard} />
          </View>
          <Text style={styles.introHint}>Loading game...</Text>
        </Animated.View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <StatusBar style="light" />

      <View pointerEvents="none" style={styles.bgOrbA} />
      <View pointerEvents="none" style={styles.bgOrbB} />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 16) }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerWrap}>
          <Text style={styles.title}>TwinTap</Text>
          <Text style={styles.subtitle}>Match pairs, stack combos, beat the clock</Text>
          <View style={styles.themeRow}>
            <Pressable onPress={() => changeTheme('classic')} style={[styles.themeChip, theme === 'classic' && styles.themeChipActive]}>
              <Text style={[styles.themeChipText, theme === 'classic' && styles.themeChipTextActive]}>Classic</Text>
            </Pressable>
            <Pressable onPress={() => changeTheme('cool')} style={[styles.themeChip, theme === 'cool' && styles.themeChipActive]}>
              <Text style={[styles.themeChipText, theme === 'cool' && styles.themeChipTextActive]}>Cool</Text>
            </Pressable>
            <Pressable onPress={() => changeTheme('candy')} style={[styles.themeChip, theme === 'candy' && styles.themeChipActive]}>
              <Text style={[styles.themeChipText, theme === 'candy' && styles.themeChipTextActive]}>Candy</Text>
            </Pressable>
          </View>
        </View>

      <View style={styles.hudRow}>
        <View style={styles.hudCard}>
          <Text style={styles.hudLabel}>LEVEL</Text>
          <Text style={styles.hudValue}>{level}</Text>
        </View>
        <View style={styles.hudCard}>
          <Text style={styles.hudLabel}>SCORE</Text>
          <Text style={styles.hudValue}>{score}</Text>
        </View>
        <View style={styles.hudCard}>
          <Text style={styles.hudLabel}>TIME</Text>
          <Text style={styles.hudValue}>{Math.max(timeLeft, 0)}s</Text>
        </View>
      </View>

      <View style={styles.progressWrap}>
        <View style={styles.progressBarBase}>
          <View style={[styles.progressBarFill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      </View>

      <Text style={styles.stateText}>
        {gameOver ? 'Time is up. Try again.' : isPreview ? `Memorize: ${previewLeft}s` : `Combo x${combo}`}
      </Text>

      <Animated.View
        style={[
          styles.grid,
          { transform: [{ scale: matchPulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.035] }) }] },
        ]}
      >
        {cards.map((card) => {
          const show = isPreview || opened.includes(card.id) || card.isMatched;
          const vanishAnim = ensureVanishAnim(card.id);
          const isVanishing = vanishingIds.includes(card.id);
          return (
            <Pressable
              key={card.id}
              onPress={() => onPressCard(card.id)}
              style={[
                styles.card,
                { width: `${cardSizePct}%`, margin: cardGap },
                card.isMatched && styles.cardMatched,
              ]}
            >
              <Animated.View
                style={[
                  styles.faceWrap,
                  isVanishing && {
                    opacity: vanishAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
                    transform: [
                      { scale: vanishAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.7] }) },
                      { translateY: vanishAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -12] }) },
                    ],
                  },
                ]}
              >
                {show ? <Image source={card.face} style={styles.faceImage} resizeMode="cover" /> : <Text style={styles.hidden}>?</Text>}
                {isVanishing && (
                  <View pointerEvents="none" style={styles.smokeLayer}>
                    {[0, 1, 2].map((i) => (
                      <Animated.View
                        key={`${card.id}-smoke-${i}`}
                        style={[
                          styles.smokePuff,
                          {
                            left: `${20 + i * 24}%`,
                            opacity: vanishAnim.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0.6, 0.35, 0] }),
                            transform: [
                              { translateY: vanishAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -18 - i * 8] }) },
                              { scale: vanishAnim.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.3 + i * 0.12] }) },
                            ],
                          },
                        ]}
                      />
                    ))}
                  </View>
                )}
              </Animated.View>
            </Pressable>
          );
        })}
      </Animated.View>

        <View style={styles.bottomRow}>
          <View style={styles.tipCard}>
            <Text style={styles.tipTitle}>Tip</Text>
            <Text style={styles.tipText}>Fast streaks give bonus score.</Text>
          </View>
          <Pressable style={styles.restartBtn} onPress={restart}>
            <Text style={styles.restartText}>{gameOver ? 'Play Again' : 'Reset'}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <GameScreen />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0b1220',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  scroll: {
    width: '100%',
  },
  scrollContent: {
    paddingBottom: 16,
  },
  bgOrbA: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: '#1d4ed855',
    top: -40,
    left: -70,
  },
  bgOrbB: {
    position: 'absolute',
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: '#14b8a655',
    bottom: -100,
    right: -90,
  },
  headerWrap: {
    width: '100%',
    marginTop: 6,
    marginBottom: 8,
  },
  title: {
    color: '#f8fbff',
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  subtitle: {
    color: '#9bb2d6',
    marginTop: 2,
    fontSize: 13,
  },
  themeRow: {
    flexDirection: 'row',
    marginTop: 10,
  },
  themeChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#3a4f73',
    marginRight: 8,
    backgroundColor: '#101a2d',
  },
  themeChipActive: {
    backgroundColor: '#2b63ff',
    borderColor: '#5d88ff',
  },
  themeChipText: {
    color: '#b9c9e8',
    fontSize: 12,
    fontWeight: '700',
  },
  themeChipTextActive: {
    color: '#ffffff',
  },
  hudRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  hudCard: {
    width: '31%',
    backgroundColor: '#111a2e',
    borderWidth: 1,
    borderColor: '#2f466e',
    borderRadius: 12,
    paddingVertical: 8,
    alignItems: 'center',
  },
  hudLabel: {
    color: '#8ca5ce',
    fontSize: 10,
    fontWeight: '700',
  },
  hudValue: {
    color: '#eaf1ff',
    fontSize: 18,
    fontWeight: '800',
    marginTop: 1,
  },
  progressWrap: {
    width: '100%',
    marginTop: 10,
  },
  progressBarBase: {
    width: '100%',
    height: 10,
    borderRadius: 999,
    backgroundColor: '#1d2942',
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#32d29a',
  },
  stateText: {
    color: '#dbe8ff',
    marginTop: 10,
    marginBottom: 10,
    fontSize: 14,
    fontWeight: '700',
  },
  grid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    backgroundColor: '#10192b99',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#2b4066',
    paddingVertical: 6,
  },
  card: {
    aspectRatio: 1,
    borderRadius: 12,
    backgroundColor: '#16233b',
    borderWidth: 1,
    borderColor: '#385684',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cardMatched: {
    opacity: 0.2,
  },
  faceWrap: {
    width: '100%',
    height: '100%',
    borderRadius: 10,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceImage: {
    width: '100%',
    height: '100%',
    borderRadius: 10,
  },
  smokeLayer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smokePuff: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#e6eef9',
  },
  hidden: {
    color: '#9ab0dd',
    fontWeight: '900',
    fontSize: 30,
  },
  bottomRow: {
    width: '100%',
    marginTop: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 5,
    elevation: 5,
  },
  tipCard: {
    width: '66%',
    backgroundColor: '#111a2e',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#2f466e',
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  tipTitle: {
    color: '#9ec4ff',
    fontSize: 11,
    fontWeight: '800',
  },
  tipText: {
    color: '#d5e2fb',
    fontSize: 12,
    marginTop: 2,
  },
  restartBtn: {
    width: '30%',
    backgroundColor: '#2b63ff',
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: 'center',
  },
  restartText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 12,
  },
  introWrap: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  introTitle: {
    fontSize: 54,
    fontWeight: '900',
    color: '#f8fbff',
    letterSpacing: 0.8,
  },
  introSubtitle: {
    color: '#9ec4ff',
    fontSize: 18,
    marginTop: 2,
    marginBottom: 18,
    fontWeight: '700',
  },
  introCardsRow: {
    flexDirection: 'row',
  },
  introCard: {
    width: 74,
    height: 74,
    borderRadius: 16,
    marginHorizontal: 6,
    borderWidth: 2,
    borderColor: '#ffffff66',
  },
  introHint: {
    marginTop: 16,
    color: '#cfe0ff',
    fontSize: 14,
  },
});
