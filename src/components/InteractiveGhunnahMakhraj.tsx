import React, { useState, useEffect, useRef, useMemo } from 'react';
import { ArrowLeft, ArrowRight, Check, Play, RotateCcw, Square, Volume2 } from 'lucide-react';
import { getSharedTajweedAudioContext } from '../utils/tajweedAudio';
import {
  playHusaryWordAudio,
  stopHusaryWordAudio,
  subscribeHusaryAudioState,
  type HusaryAudioPlaybackState,
} from '../utils/husaryWordAudio';

interface TajweedSegment {
  text: string;
  type: 'ghunnah' | 'silent' | 'mad' | 'qalqalah' | 'normal';
}

// Arabic characters that do NOT connect to the following (left) character in cursive script
const NON_CONNECTING_FORWARD = new Set(['ا', 'أ', 'إ', 'آ', 'ٱ', 'ء', 'د', 'ذ', 'ر', 'ز', 'و', 'ؤ', 'ة', ' ']);
const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

function toArabicDigits(n: number | string): string {
  return String(n).split('').map(c => (/[0-9]/.test(c) ? ARABIC_DIGITS[+c] : c)).join('');
}

function getBaseChars(str: string): string[] {
  // Strip combining diacritics / tashkeel
  return Array.from(str).filter(ch => !/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/.test(ch));
}

function formatConnectedTajweedSegments(segments: TajweedSegment[]): TajweedSegment[] {
  if (!segments || segments.length <= 1) return segments || [];
  return segments.map((seg, i) => {
    let text = seg.text;
    const baseChars = getBaseChars(text);
    if (baseChars.length === 0) return seg;

    const firstBase = baseChars[0];
    const lastBase = baseChars[baseChars.length - 1];

    // Connect with previous segment if previous letter connects forward
    if (i > 0) {
      const prevBaseChars = getBaseChars(segments[i - 1].text);
      const prevLastBase = prevBaseChars[prevBaseChars.length - 1];
      if (prevLastBase && !NON_CONNECTING_FORWARD.has(prevLastBase) && firstBase !== ' ') {
        text = '\u200D' + text;
      }
    }

    // Connect with next segment if current last letter connects forward
    if (i < segments.length - 1) {
      const nextBaseChars = getBaseChars(segments[i + 1].text);
      const nextFirstBase = nextBaseChars[0];
      if (lastBase && !NON_CONNECTING_FORWARD.has(lastBase) && nextFirstBase !== ' ') {
        text = text + '\u200D';
      }
    }

    return { ...seg, text };
  });
}

export type GhunnahDifficultyLevel = 'سهل' | 'متوسط' | 'متقدم';

interface QuranGhunnahWord {
  id: string;
  word: string;
  letter: 'نّ' | 'مّ';
  level: GhunnahDifficultyLevel;
  segments: TajweedSegment[];
}

const GHUNNAH_WORDS: QuranGhunnahWord[] = [
  // ==========================================
  // 1. المستوى السهل: كلمات قصيرة أساسية (8 كلمات متوازنة)
  // ==========================================
  {
    id: 's1',
    word: 'عَمَّ',
    letter: 'مّ',
    level: 'سهل',
    segments: [
      { text: 'عَ', type: 'normal' },
      { text: 'مَّ', type: 'ghunnah' },
    ],
  },
  {
    id: 's2',
    word: 'إِنَّ',
    letter: 'نّ',
    level: 'سهل',
    segments: [
      { text: 'إِ', type: 'normal' },
      { text: 'نَّ', type: 'ghunnah' },
    ],
  },
  {
    id: 's3',
    word: 'ثُمَّ',
    letter: 'مّ',
    level: 'سهل',
    segments: [
      { text: 'ثُ', type: 'normal' },
      { text: 'مَّ', type: 'ghunnah' },
    ],
  },
  {
    id: 's4',
    word: 'أَنَّ',
    letter: 'نّ',
    level: 'سهل',
    segments: [
      { text: 'أَ', type: 'normal' },
      { text: 'نَّ', type: 'ghunnah' },
    ],
  },
  {
    id: 's5',
    word: 'لَمَّا',
    letter: 'مّ',
    level: 'سهل',
    segments: [
      { text: 'لَ', type: 'normal' },
      { text: 'مَّ', type: 'ghunnah' },
      { text: 'ا', type: 'normal' },
    ],
  },
  {
    id: 's6',
    word: 'مِنَّا',
    letter: 'نّ',
    level: 'سهل',
    segments: [
      { text: 'مِ', type: 'normal' },
      { text: 'نَّ', type: 'ghunnah' },
      { text: 'ا', type: 'normal' },
    ],
  },

  {
    id: 's7',
    word: 'صُمٌّ',
    letter: 'مّ',
    level: 'سهل',
    segments: [
      { text: 'صُ', type: 'normal' },
      { text: 'مٌّ', type: 'ghunnah' },
    ],
  },
  {
    id: 's8',
    word: 'ظَنَّ',
    letter: 'نّ',
    level: 'سهل',
    segments: [
      { text: 'ظَ', type: 'normal' },
      { text: 'نَّ', type: 'ghunnah' },
    ],
  },

  // ==========================================
  // 2. المستوى المتوسط: كلمات متعددة المقاطع (8 كلمات متوازنة)
  // ==========================================
  {
    id: 'm1',
    word: 'مُحَمَّدٌ',
    letter: 'مّ',
    level: 'متوسط',
    segments: [
      { text: 'مُحَ', type: 'normal' },
      { text: 'مَّ', type: 'ghunnah' },
      { text: 'دٌ', type: 'normal' },
    ],
  },
  {
    id: 'm2',
    word: 'جَهَنَّمَ',
    letter: 'نّ',
    level: 'متوسط',
    segments: [
      { text: 'جَ', type: 'normal' },
      { text: 'هَ', type: 'normal' },
      { text: 'نَّ', type: 'ghunnah' },
      { text: 'مَ', type: 'normal' },
    ],
  },
  {
    id: 'm3',
    word: 'الْمُزَّمِّلُ',
    letter: 'مّ',
    level: 'متوسط',
    segments: [
      { text: 'ا', type: 'silent' },
      { text: 'لْمُزَّ', type: 'normal' },
      { text: 'مِّ', type: 'ghunnah' },
      { text: 'لُ', type: 'normal' },
    ],
  },
  {
    id: 'm4',
    word: 'يَظُنُّونَ',
    letter: 'نّ',
    level: 'متوسط',
    segments: [
      { text: 'يَظُ', type: 'normal' },
      { text: 'نُّ', type: 'ghunnah' },
      { text: 'ونَ', type: 'normal' },
    ],
  },
  {
    id: 'm5',
    word: 'فَأُمُّهُ',
    letter: 'مّ',
    level: 'متوسط',
    segments: [
      { text: 'فَأُ', type: 'normal' },
      { text: 'مُّ', type: 'ghunnah' },
      { text: 'هُ', type: 'normal' },
    ],
  },
  {
    id: 'm6',
    word: 'يَمُنُّونَ',
    letter: 'نّ',
    level: 'متوسط',
    segments: [
      { text: 'يَ', type: 'normal' },
      { text: 'مُ', type: 'normal' },
      { text: 'نُّ', type: 'ghunnah' },
      { text: 'ونَ', type: 'normal' },
    ],
  },

  {
    id: 'm7',
    word: 'حَمَّالَةَ',
    letter: 'مّ',
    level: 'متوسط',
    segments: [
      { text: 'حَ', type: 'normal' },
      { text: 'مَّ', type: 'ghunnah' },
      { text: 'الَةَ', type: 'normal' },
    ],
  },
  {
    id: 'm8',
    word: 'كَأَنَّهُنَّ',
    letter: 'نّ',
    level: 'متوسط',
    segments: [
      { text: 'كَأَ', type: 'normal' },
      { text: 'نَّ', type: 'ghunnah' },
      { text: 'هُ', type: 'normal' },
      { text: 'نَّ', type: 'ghunnah' },
    ],
  },

  // ==========================================
  // 3. المستوى المتقدم: تراكيب وآيات قرآنية متصلة (8 تراكيب متوازنة)
  // ==========================================
  {
    id: 'adv1',
    word: 'عَمَّ يَتَسَاءَلُونَ',
    letter: 'مّ',
    level: 'متقدم',
    segments: [
      { text: 'عَ', type: 'normal' },
      { text: 'مَّ', type: 'ghunnah' },
      { text: ' يَتَسَاءَلُونَ', type: 'normal' },
    ],
  },
  {
    id: 'adv2',
    word: 'إِنَّ رَبَّهُم',
    letter: 'نّ',
    level: 'متقدم',
    segments: [
      { text: 'إِ', type: 'normal' },
      { text: 'نَّ', type: 'ghunnah' },
      { text: ' رَبَّهُم', type: 'normal' },
    ],
  },
  {
    id: 'adv3',
    word: 'ثُمَّ كَلَّا سَوْفَ',
    letter: 'مّ',
    level: 'متقدم',
    segments: [
      { text: 'ثُ', type: 'normal' },
      { text: 'مَّ', type: 'ghunnah' },
      { text: ' كَلَّا سَوْفَ', type: 'normal' },
    ],
  },
  {
    id: 'adv4',
    word: 'فَلَمَّا جَنَّ',
    letter: 'نّ',
    level: 'متقدم',
    segments: [
      { text: 'فَلَ', type: 'normal' },
      { text: 'مَّ', type: 'ghunnah' },
      { text: 'ا ', type: 'normal' },
      { text: 'جَ', type: 'normal' },
      { text: 'نَّ', type: 'ghunnah' },
    ],
  },
  {
    id: 'adv5',
    word: 'مِمَّا عَمِلَتْ',
    letter: 'مّ',
    level: 'متقدم',
    segments: [
      { text: 'مِ', type: 'normal' },
      { text: 'مَّ', type: 'ghunnah' },
      { text: 'ا عَمِلَتْ', type: 'normal' },
    ],
  },
  {
    id: 'adv6',
    word: 'إِنَّا أَعْطَيْنَاكَ',
    letter: 'نّ',
    level: 'متقدم',
    segments: [
      { text: 'إِ', type: 'normal' },
      { text: 'نَّ', type: 'ghunnah' },
      { text: 'ا أَعْطَيْنَاكَ', type: 'normal' },
    ],
  },
  {
    id: 'adv7',
    word: 'أَمَّن يُجِيبُ',
    letter: 'مّ',
    level: 'متقدم',
    segments: [
      { text: 'أَ', type: 'normal' },
      { text: 'مَّ', type: 'ghunnah' },
      { text: 'ن يُجِيبُ', type: 'normal' },
    ],
  },
  {
    id: 'adv8',
    word: 'مِنَ الْجِنَّةِ وَالنَّاسِ',
    letter: 'نّ',
    level: 'متقدم',
    segments: [
      { text: 'مِنَ الْجِ', type: 'normal' },
      { text: 'نَّ', type: 'ghunnah' },
      { text: 'ةِ وَا', type: 'normal' },
      { text: 'ل', type: 'silent' },
      { text: 'نَّ', type: 'ghunnah' },
      { text: 'اسِ', type: 'normal' },
    ],
  },
];

const DIFFICULTY_LEVELS: { key: GhunnahDifficultyLevel; label: string; count: number }[] = [
  { key: 'سهل', label: 'سهل', count: GHUNNAH_WORDS.filter(w => w.level === 'سهل').length },
  { key: 'متوسط', label: 'متوسط', count: GHUNNAH_WORDS.filter(w => w.level === 'متوسط').length },
  { key: 'متقدم', label: 'متقدم', count: GHUNNAH_WORDS.filter(w => w.level === 'متقدم').length },
];

interface GhunnahTrainerProps {
  activeLetter?: 'نّ' | 'مّ';
  onLetterSelect?: (letter: 'نّ' | 'مّ') => void;
  playChime?: (success?: boolean) => void;
}

export const InteractiveGhunnahMakhraj: React.FC<GhunnahTrainerProps> = ({
  activeLetter,
  onLetterSelect,
  playChime,
}) => {
  // Selected Level state
  const [selectedLevel, setSelectedLevel] = useState<GhunnahDifficultyLevel>(() => {
    if (typeof window === 'undefined') return 'سهل';
    try {
      const raw = window.localStorage.getItem('talakah_tajweed_ghunnah_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed?.selectedLevel === 'سهل' ||
          parsed?.selectedLevel === 'متوسط' ||
          parsed?.selectedLevel === 'متقدم'
        ) {
          return parsed.selectedLevel;
        }
        if (parsed?.selectedLevel === 'خبير') {
          return 'متقدم';
        }
      }
    } catch {
      // Ignore storage issues
    }
    return 'سهل';
  });
  // Index of active word within the currently filtered level list
  const [currentWordIdx, setCurrentWordIdx] = useState(() => {
    if (typeof window === 'undefined') return 0;
    try {
      const raw = window.localStorage.getItem('talakah_tajweed_ghunnah_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.currentWordIdx === 'number' && parsed.currentWordIdx >= 0) {
          return Math.floor(parsed.currentWordIdx);
        }
      }
    } catch {
      // Ignore storage issues
    }
    return 0;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(
        'talakah_tajweed_ghunnah_v1',
        JSON.stringify({ selectedLevel, currentWordIdx })
      );
    } catch {
      // Ignore storage issues
    }
  }, [selectedLevel, currentWordIdx]);

  // Discrete 2-beat timing & independent Sheikh / Student turn controls (no auto-transition)
  const [turnPhase, setTurnPhase] = useState<'idle' | 'sheikh' | 'student' | 'completed'>('idle');
  const [sheikhHeard, setSheikhHeard] = useState(false);
  const [timerStatus, setTimerStatus] = useState<'idle' | 'timing' | 'completed'>('idle');
  const [activeBeat, setActiveBeat] = useState<0 | 1 | 2>(0);
  const [isRestartLocked, setIsRestartLocked] = useState(false);
  const [audioState, setAudioState] = useState<HusaryAudioPlaybackState>({
    activeKey: null,
    status: 'idle',
  });

  const beatTimersRef = useRef<number[]>([]);

  useEffect(() => {
    const unsub = subscribeHusaryAudioState(setAudioState);
    return () => {
      unsub();
      stopHusaryWordAudio();
    };
  }, []);

  // Exact 2-Harakat Canonical Tajweed Timing (~650ms per harakah = 1300ms total)
  const HARAKAH_MS = 650;

  // Words filtered by selected difficulty level
  const activeLevelWords = useMemo(() => {
    return GHUNNAH_WORDS.filter(w => w.level === selectedLevel);
  }, [selectedLevel]);

  const safeWordIdx = activeLevelWords.length > 0 ? currentWordIdx % activeLevelWords.length : 0;
  const isFirstWord = safeWordIdx === 0;
  const isLastWord = activeLevelWords.length > 0 && safeWordIdx === activeLevelWords.length - 1;
  const activeWord = activeLevelWords[safeWordIdx] || activeLevelWords[0] || GHUNNAH_WORDS[0];
  const wordAudioKey = `ghunnah-trainer-${activeWord.id}`;
  const isWordAudioActive = audioState.activeKey === wordAudioKey && audioState.status !== 'idle';
  const isWordAudioLoading = audioState.activeKey === wordAudioKey && audioState.status === 'loading';
  const isWordAudioPlaying = audioState.activeKey === wordAudioKey && audioState.status === 'playing';

  // Sync external letter selection only when explicitly provided and changed
  const prevActiveLetterRef = useRef<GhunnahTrainerProps['activeLetter']>(activeLetter);
  useEffect(() => {
    if (activeLetter && activeLetter !== prevActiveLetterRef.current) {
      prevActiveLetterRef.current = activeLetter;
      const matchIdx = activeLevelWords.findIndex(w => w.letter === activeLetter);
      if (matchIdx !== -1) {
        setCurrentWordIdx(matchIdx);
      }
    }
  }, [activeLetter, activeLevelWords]);

  // Brief cooldown when arriving at the final example so rapid taps on "التالية" don't accidentally restart
  useEffect(() => {
    if (!isLastWord) {
      setIsRestartLocked(false);
      return;
    }
    setIsRestartLocked(true);
    const timerId = window.setTimeout(() => {
      setIsRestartLocked(false);
    }, 1500);
    return () => window.clearTimeout(timerId);
  }, [isLastWord, selectedLevel]);

  // Handle switching level from the top
  const handleSelectLevel = (lvl: GhunnahDifficultyLevel) => {
    stopAllTurns(true);
    setIsRestartLocked(false);
    setSelectedLevel(lvl);
    setCurrentWordIdx(0);
    const newWords = GHUNNAH_WORDS.filter(w => w.level === lvl);
    if (newWords.length > 0 && onLetterSelect) {
      onLetterSelect(newWords[0].letter);
    }
  };

  // Handle sequential transition within current level (restarts cleanly at the end)
  const handleNextWord = () => {
    if (isLastWord && isRestartLocked) return;
    stopAllTurns(true);
    const nextIdx = isLastWord ? 0 : safeWordIdx + 1;
    if (activeLevelWords.length > 0 && nextIdx === activeLevelWords.length - 1) {
      setIsRestartLocked(true);
    } else {
      setIsRestartLocked(false);
    }
    setCurrentWordIdx(nextIdx);
    if (onLetterSelect && activeLevelWords[nextIdx]) {
      onLetterSelect(activeLevelWords[nextIdx].letter);
    }
  };

  const handlePrevWord = () => {
    if (isFirstWord) return;
    stopAllTurns(true);
    const prevIdx = safeWordIdx - 1;
    setCurrentWordIdx(prevIdx);
    if (onLetterSelect && activeLevelWords[prevIdx]) {
      onLetterSelect(activeLevelWords[prevIdx].letter);
    }
  };

  // Play gentle rhythmic beat click for each harakah (audible even when screen frames lag)
  const playBeatTick = (beatNumber: 1 | 2) => {
    try {
      const ctx = getSharedTajweedAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(beatNumber === 1 ? 520 : 640, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.09, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.15);
    } catch {
      // Ignore audio issues
    }
  };

  // Play celebration success chime
  const playCelebrationChime = () => {
    try {
      const ctx = getSharedTajweedAudioContext();
      if (!ctx) {
        if (playChime) playChime(true);
        return;
      }

      const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const now = ctx.currentTime + idx * 0.08;

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);

        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.08, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now);
        osc.stop(now + 0.5);
      });
    } catch {
      if (playChime) playChime(true);
    }
  };

  const clearBeatTimers = () => {
    beatTimersRef.current.forEach((id) => window.clearTimeout(id));
    beatTimersRef.current = [];
  };

  const stopAllTurns = (resetHeard = false) => {
    stopHusaryWordAudio();
    clearBeatTimers();
    setTurnPhase('idle');
    setTimerStatus('idle');
    setActiveBeat(0);
    if (resetHeard) {
      setSheikhHeard(false);
    }
  };

  // Manual Sheikh Turn (plays recitation and marks student button ready without auto-starting)
  const handleSheikhTurn = () => {
    if (isWordAudioActive || turnPhase === 'sheikh') {
      stopAllTurns();
      return;
    }
    stopAllTurns();
    setTurnPhase('sheikh');
    playHusaryWordAudio(activeWord.word, wordAudioKey, {
      onNaturalEnd: () => {
        setTurnPhase('idle');
        setSheikhHeard(true);
      },
      onError: () => {
        setTurnPhase('idle');
      },
    });
  };

  // Manual Student Turn: Discrete 2-Harakat Ghunnah Counter (1 -> 2 -> Done)
  const handleStudentTurn = () => {
    if (timerStatus === 'timing' || turnPhase === 'student') {
      stopAllTurns();
      return;
    }
    stopAllTurns();

    setTurnPhase('student');
    setTimerStatus('timing');
    setActiveBeat(1);
    playBeatTick(1);

    const t2 = window.setTimeout(() => {
      setActiveBeat(2);
      playBeatTick(2);
    }, HARAKAH_MS);

    const tDone = window.setTimeout(() => {
      setTurnPhase('completed');
      setTimerStatus('completed');
      setSheikhHeard(false);
      playCelebrationChime();

      const tReset = window.setTimeout(() => {
        setTurnPhase('idle');
        setTimerStatus('idle');
        setActiveBeat(0);
      }, 350);
      beatTimersRef.current.push(tReset);
    }, HARAKAH_MS * 2);

    beatTimersRef.current.push(t2, tDone);
  };

  useEffect(() => {
    return () => {
      clearBeatTimers();
    };
  }, []);

  return (
    <div className="ghunnah-trainer-clean-card" id="ghunnahTrainerCard">
      {/* 1. Top Control Bar + Section Heading Above the Stage */}
      <div className="trainer-top-header">
        <div className="trainer-level-selector-row" id="trainerLevelSelectorRow">
          <div className="trainer-level-tabs" id="trainerLevelTabs" role="tablist" aria-label="اختر المستوى">
            {DIFFICULTY_LEVELS.map(lvl => {
              const isSelected = selectedLevel === lvl.key;
              return (
                <button
                  key={lvl.key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={`trainer-level-tab ${isSelected ? 'is-active' : ''}`}
                  onClick={() => handleSelectLevel(lvl.key)}
                >
                  {lvl.label}
                </button>
              );
            })}
          </div>

          {/* Word Progress Indicator inside Level */}
          <div
            className={`trainer-word-counter-badge ${isLastWord ? 'is-finished' : ''}`}
            id="trainerWordCounter"
          >
            {isLastWord && (
              <Check className="w-3.5 h-3.5 ml-0.5 text-emerald-300" strokeWidth={3} aria-hidden="true" />
            )}
            <span className={`counter-current ${isLastWord ? 'is-finished' : ''}`}>
              {toArabicDigits(safeWordIdx + 1)}
            </span>
            <span className="counter-sep">/</span>
            <span className="counter-total">{toArabicDigits(activeLevelWords.length)}</span>
          </div>
        </div>

        <div className="trainer-card-heading" id="ghunnahTrainerHeading">
          اسمع ثم جرّب بنفسك
        </div>
      </div>

      {/* 2. Center Stage: Hero Word -> Step 1 (Sheikh) -> Step 2 (2-Harakat Meter + Student) */}
      <div className="trainer-unified-stage">
        <div
          className={`trainer-beat-stage ${timerStatus === 'completed' ? 'is-completed' : ''} ${
            isWordAudioActive || turnPhase === 'sheikh' ? 'is-audio-active' : ''
          }`}
        >
          {/* Read-only Hero Quranic Word / Verse Display */}
          <div
            key={activeWord.id}
            className={`trainer-core-word ${timerStatus === 'completed' ? 'completed' : ''}`}
            id="ghunnahWordDisplay"
            dir="rtl"
          >
            <span className="inline">
              {activeWord.segments && activeWord.segments.length > 0
                ? formatConnectedTajweedSegments(activeWord.segments).map((seg, i) => (
                    <span key={i} className={`tajweed-char tajweed-${seg.type}`}>
                      {seg.text}
                    </span>
                  ))
                : activeWord.word}
            </span>
          </div>

          {/* Step 1: Listen to Sheikh */}
          <div className="trainer-sheikh-step">
            <button
              type="button"
              id="btnListenGhunnahWord"
              className={`trainer-turn-btn is-sheikh ${
                isWordAudioLoading ? 'is-loading' : isWordAudioPlaying || turnPhase === 'sheikh' ? 'is-active' : ''
              }`}
              onClick={handleSheikhTurn}
              aria-label={`استمع لتلاوة الشيخ لـ ${activeWord.word}`}
              aria-pressed={isWordAudioActive || turnPhase === 'sheikh'}
            >
              {isWordAudioPlaying || turnPhase === 'sheikh' ? (
                <>
                  <Square className="w-3.5 h-3.5 ml-1.5 fill-current shrink-0" />
                  <span>إيقاف</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4 ml-1.5 shrink-0" />
                  <span>١. استمع للشيخ</span>
                </>
              )}
            </button>
          </div>

          {/* Step 2: 2-Harakat Ghunnah Meter Paired With Student Practice Button Below */}
          <div
            className={`trainer-ghunnah-meter ${sheikhHeard ? 'is-ready' : ''} ${
              timerStatus === 'timing' ? 'is-active' : timerStatus === 'completed' ? 'is-done' : ''
            }`}
            aria-live="polite"
            aria-label="دور الطالب وقياس زمن الغنة حركتان"
          >
            <div
              className={`trainer-ghunnah-meter-label ${
                timerStatus === 'timing' ? 'is-active' : timerStatus === 'completed' ? 'is-done' : ''
              }`}
            >
              قياس زمن الغُنّة
            </div>

            <div className="trainer-beats-row">
              <div
                className={`trainer-beat-node ${
                  timerStatus === 'completed' || activeBeat === 2
                    ? 'is-done'
                    : activeBeat === 1
                    ? 'is-active'
                    : ''
                }`}
              >
                <span className="trainer-beat-circle">
                  {timerStatus === 'completed' ? (
                    <Check className="w-4 h-4" strokeWidth={3} aria-hidden="true" />
                  ) : (
                    '١'
                  )}
                </span>
              </div>

              <div
                className={`trainer-beat-connector ${
                  activeBeat === 2 || timerStatus === 'completed' ? 'is-lit' : ''
                }`}
                aria-hidden="true"
              />

              <div
                className={`trainer-beat-node ${
                  timerStatus === 'completed'
                    ? 'is-done'
                    : activeBeat === 2
                    ? 'is-active'
                    : ''
                }`}
              >
                <span className="trainer-beat-circle">
                  {timerStatus === 'completed' ? (
                    <Check className="w-4 h-4" strokeWidth={3} aria-hidden="true" />
                  ) : (
                    '٢'
                  )}
                </span>
              </div>
            </div>

            <button
              type="button"
              id="btnStudentCounterOnly"
              className={`trainer-turn-btn is-student ${
                turnPhase === 'student' || timerStatus === 'timing'
                  ? 'is-active'
                  : turnPhase === 'completed' || timerStatus === 'completed'
                  ? 'is-done'
                  : sheikhHeard
                  ? 'is-ready'
                  : ''
              }`}
              onClick={handleStudentTurn}
              aria-label="بدء عدّاد زمن الغنة لدور الطالب"
              aria-pressed={turnPhase === 'student' || timerStatus === 'timing'}
            >
              {turnPhase === 'student' || timerStatus === 'timing' ? (
                <>
                  <Square className="w-3.5 h-3.5 ml-1.5 fill-current shrink-0" />
                  <span>إيقاف</span>
                </>
              ) : turnPhase === 'completed' || timerStatus === 'completed' ? (
                <>
                  <Check className="w-4 h-4 ml-1.5 shrink-0" strokeWidth={2.8} />
                  <span>تمّت</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 ml-1.5 fill-current shrink-0" />
                  <span>٢. دور الطالب</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* 3. Bottom Navigation Bar Only: Previous & Next */}
      <div className="trainer-clean-actions">
        <button
          type="button"
          id="btnPrevGhunnahWord"
          className="trainer-nav-word-btn"
          onClick={handlePrevWord}
          disabled={isFirstWord}
          aria-disabled={isFirstWord}
          title={isFirstWord ? 'أنت على المثال الأول' : 'الانتقال للكلمة السابقة'}
        >
          <ArrowRight className="w-4 h-4 ml-1.5" />
          <span>السابقة</span>
        </button>

        <button
          type="button"
          id="btnNextGhunnahWord"
          className={`trainer-nav-word-btn ${isLastWord ? 'is-restart-end' : ''}`}
          onClick={handleNextWord}
          disabled={isLastWord && isRestartLocked}
          aria-disabled={isLastWord && isRestartLocked}
          title={
            isLastWord
              ? isRestartLocked
                ? 'انتظر لحظة لتجنب الإعادة بالخطأ'
                : 'إعادة أمثلة هذا المستوى من البداية'
              : 'الانتقال للكلمة التالية'
          }
        >
          {isLastWord ? (
            <>
              <RotateCcw className="w-3.5 h-3.5 ml-1.5" />
              <span>إعادة الأمثلة</span>
            </>
          ) : (
            <>
              <span>التالية</span>
              <ArrowLeft className="w-4 h-4 mr-1.5" />
            </>
          )}
        </button>
      </div>
    </div>
  );
};
