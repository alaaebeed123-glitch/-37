import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Headphones,
  Layers,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Search,
  Volume2,
  X,
} from 'lucide-react';

import { NoonMeemSection } from '../NoonMeemSection';
import { QalqalahSection } from '../QalqalahSection';
import { NoonSakinahSection } from '../NoonSakinahSection';
import { MushafProgram, prefetchMushafDataset } from '../MushafProgram';
import { type MushafLetterUnit } from '../MushafLineRow';
import { useAnnotationActions, type TajweedBookletOptions } from '../annotation';
import {
  LATHAWIYA_WORD_BANK,
  WORDS_STAGE_META,
  WORDS_STAGE_ORDER,
  buildAudioQuizStages,
  buildLathawiyaLevel1Cards,
  buildLathawiyaWordsStage,
  buildLathawiyaWordsStages,
  getTargetTokenIndices,
  isLathawiyaTargetTile,
  tokenizeLathawiya,
  type LathawiyaAudioQuizItem,
  type WordBankItem,
  type WordsStageNumber,
} from '../../utils/lathawiyaChallenge';
import { toArabicDigits, tokenizeMushafText } from '../../utils/mushafData';
import { playChime, playTabSwitch, triggerConfetti } from '../../utils/feedbackEffects';
import {
  playHusaryWordAudio,
  stopHusaryWordAudio,
  subscribeHusaryAudioState,
  type HusaryAudioPlaybackState,
} from '../../utils/husaryWordAudio';
import { LATHAWIYA_HUSARY_AUDIO_MAP } from '../../data/lathawiyaHusaryAudioMap';
import {
  LATHAWIYA_TARGETS,
  TAJWEED_TABS_CONFIG,
  TAJWEED_TAB_ORDER,
  panelVariants,
  staggerItemVariants,
  type TajweedTabId,
} from './tajweedConfig';

type LetterUnit = MushafLetterUnit;
const tokenize = (text: string): LetterUnit[] => tokenizeMushafText(text, LATHAWIYA_TARGETS);

type LathawiyaHighlightKey =
  | 'lathawiya-emerald'
  | 'lathawiya-amber'
  | 'lathawiya-sky'
  | 'lathawiya-contrast';

const IS_BLINK_TEXT_SHAPER =
  typeof navigator !== 'undefined' &&
  !/iPhone|iPad|iPod/i.test(navigator.userAgent) &&
  /Chrome\/|Chromium\/|Edg\/|OPR\//.test(navigator.userAgent);

const lathawiyaHighlightRanges: Record<LathawiyaHighlightKey, Set<Range>> = {
  'lathawiya-emerald': new Set(),
  'lathawiya-amber': new Set(),
  'lathawiya-sky': new Set(),
  'lathawiya-contrast': new Set(),
};

function syncLathawiyaCssHighlights(): void {
  if (typeof CSS === 'undefined' || !('highlights' in CSS) || typeof Highlight === 'undefined') {
    return;
  }
  const hlRegistry = (CSS as unknown as { highlights: Map<string, Highlight> }).highlights;
  (Object.keys(lathawiyaHighlightRanges) as LathawiyaHighlightKey[]).forEach((key) => {
    const ranges = lathawiyaHighlightRanges[key];
    if (ranges.size > 0) {
      hlRegistry.set(key, new Highlight(...Array.from(ranges)));
    } else {
      hlRegistry.delete(key);
    }
  });
}

const LathawiyaPairWord: React.FC<{
  before?: string;
  target: string;
  after?: string;
  variant: 'target' | 'contrast';
  theme: 'emerald' | 'amber' | 'sky';
  title: string;
  audioState: HusaryAudioPlaybackState;
}> = ({ before = '', target, after = '', variant, theme, title, audioState }) => {
  const chipRef = useRef<HTMLSpanElement | null>(null);
  const fullText = `${before}${target}${after}`;
  const audioKey = `pair:${fullText}`;
  const isThisActive = audioState.activeKey === audioKey && audioState.status !== 'idle';
  const isThisLoading = audioState.activeKey === audioKey && audioState.status === 'loading';
  const isThisPlaying = audioState.activeKey === audioKey && audioState.status === 'playing';
  const surahRef = LATHAWIYA_HUSARY_AUDIO_MAP[fullText]?.surah;
  const highlightKey: LathawiyaHighlightKey =
    variant === 'contrast' ? 'lathawiya-contrast' : `lathawiya-${theme}`;

  useLayoutEffect(() => {
    if (IS_BLINK_TEXT_SHAPER) return;
    const el = chipRef.current;
    const textNode = el?.firstChild;
    if (!textNode || textNode.nodeType !== Node.TEXT_NODE) return;

    const start = before.length;
    const end = Math.min(textNode.textContent?.length ?? 0, start + target.length);
    if (end <= start) return;

    const range = document.createRange();
    range.setStart(textNode, start);
    range.setEnd(textNode, end);
    lathawiyaHighlightRanges[highlightKey].add(range);
    syncLathawiyaCssHighlights();

    return () => {
      lathawiyaHighlightRanges[highlightKey].delete(range);
      syncLathawiyaCssHighlights();
    };
  }, [before, target, after, highlightKey]);

  return (
    <button
      type="button"
      className={`lathawiya-word-chip ${variant === 'target' ? 'is-target' : 'is-contrast'} ${isThisLoading ? 'is-audio-loading' : ''} ${isThisPlaying ? 'is-audio-playing' : ''}`}
      dir="rtl"
      title={surahRef ? `${title} · استمع إلى نطق الكلمة (${surahRef})` : `${title} · استمع إلى نطق الكلمة`}
      aria-pressed={isThisActive}
      onClick={() => playHusaryWordAudio(fullText, audioKey)}
    >
      <span ref={chipRef} className="lathawiya-word-text">
        {IS_BLINK_TEXT_SHAPER ? (
          <>
            {before}
            <span className={`highlight-target-char ${variant === 'target' ? 'correct' : 'contrast'}`}>
              {target}
            </span>
            {after}
          </>
        ) : (
          fullText
        )}
      </span>
      <span className="lathawiya-word-audio-icon" aria-hidden="true">
        {isThisLoading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Volume2 className="w-3.5 h-3.5" />
        )}
      </span>
    </button>
  );
};

const LATHAWIYA_CONFUSION_SPOTLIGHTS: ReadonlyArray<{
  letter: 'ث' | 'ذ' | 'ظ';
  confusedWith: string;
  theme: 'emerald' | 'amber' | 'sky';
  target: {
    before?: string;
    char: string;
    after?: string;
    word: string;
  };
  contrast: {
    before?: string;
    char: string;
    after?: string;
    word: string;
  };
}> = [
  {
    letter: 'ث',
    confusedWith: 'س',
    theme: 'emerald',
    target: {
      before: 'يَلْبَ',
      char: 'ثُ',
      after: 'ونَ',
      word: 'يَلْبَثُونَ',
    },
    contrast: {
      before: 'يَلْبِ',
      char: 'سُ',
      after: 'ونَ',
      word: 'يَلْبِسُونَ',
    },
  },
  {
    letter: 'ذ',
    confusedWith: 'ز',
    theme: 'amber',
    target: {
      before: '',
      char: 'ذَ',
      after: 'رْعًا',
      word: 'ذَرْعًا',
    },
    contrast: {
      before: '',
      char: 'زَ',
      after: 'رْعًا',
      word: 'زَرْعًا',
    },
  },
  {
    letter: 'ظ',
    confusedWith: 'ض',
    theme: 'sky',
    target: {
      before: '',
      char: 'ظَ',
      after: 'لَّ',
      word: 'ظَلَّ',
    },
    contrast: {
      before: '',
      char: 'ضَ',
      after: 'لَّ',
      word: 'ضَلَّ',
    },
  },
];

interface TajweedProgramProps {
  isActive?: boolean;
  currentTopic: string;
  activeTab: TajweedTabId;
  onTabChange: (tab: TajweedTabId) => void;
}

export const TajweedProgram: React.FC<TajweedProgramProps> = ({
  isActive = true,
  currentTopic,
  activeTab,
  onTabChange,
}) => {
  const { setFallbackSurfaceId, registerTajweedExportProvider } = useAnnotationActions();

  const [tabDirection, setTabDirection] = useState<1 | -1>(1);
  const prevTabRef = useRef<TajweedTabId>(activeTab);
  const [activeSubTab, setActiveSubTab] = useState<'surah' | 'free'>(() => {
    if (typeof window === 'undefined') return 'surah';
    try {
      return window.localStorage.getItem('talakah_tajweed_lathawiya_subtab_v1') === 'free'
        ? 'free'
        : 'surah';
    } catch {
      return 'surah';
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('talakah_tajweed_lathawiya_subtab_v1', activeSubTab);
    } catch {
      // Ignore storage issues
    }
  }, [activeSubTab]);

  // Offscreen A4 PDF booklet export state (Huroof Lathawiya pilot)
  const [activeBookletRender, setActiveBookletRender] = useState<{
    Component: React.ComponentType<{ options: TajweedBookletOptions }>;
    options: TajweedBookletOptions;
  } | null>(null);
  const bookletHostRef = useRef<HTMLDivElement | null>(null);
  const bookletMountedResolverRef = useRef<(() => void) | null>(null);

  // Progress state
  const [progress, setProgress] = useState({
    explain: false,
    level1: false,
    words: false,
    apply: false,
  });

  // Tab 1 state
  const [makhrajPlaying, setMakhrajPlaying] = useState(false);
  const [activeConfusionTab, setActiveConfusionTab] = useState<'ث' | 'ذ' | 'ظ'>('ث');
  const [husaryAudioState, setHusaryAudioState] = useState<HusaryAudioPlaybackState>({
    activeKey: null,
    status: 'idle',
  });

  useEffect(() => {
    const unsubHusary = subscribeHusaryAudioState(setHusaryAudioState);
    return () => {
      unsubHusary();
      stopHusaryWordAudio();
    };
  }, []);

  // Tab 2: Level 1 State
  const [level1Cards, setLevel1Cards] = useState<string[]>([]);
  const level1TotalTargets = level1Cards.filter((ch) => isLathawiyaTargetTile(ch)).length || 5;
  const [level1CorrectSet, setLevel1CorrectSet] = useState<Set<number>>(new Set());
  const [level1Revealed, setLevel1Revealed] = useState(false);
  const [level1WrongIndex, setLevel1WrongIndex] = useState<number | null>(null);
  const [level1InitialDuration, setLevel1InitialDuration] = useState(30);
  const [level1TimeLeft, setLevel1TimeLeft] = useState(30);
  const [level1Score, setLevel1Score] = useState(0);
  const [level1Active, setLevel1Active] = useState(true);
  const [level1TimerStatus, setLevel1TimerStatus] = useState<'idle' | 'running' | 'paused' | 'finished'>('idle');
  const [durationPopoverOpen, setDurationPopoverOpen] = useState(false);
  const timerClockWrapperRef = useRef<HTMLDivElement>(null);

  // Tab 3: Level 2 Word Practice Sub-mode ('extract' | 'audio')
  const [wordsSubTab, setWordsSubTab] = useState<'extract' | 'audio'>('extract');
  const [noonMeemWordsSubTab, setNoonMeemWordsSubTab] = useState<'extract' | 'audio'>('extract');
  const [noonMeemApplySubTab, setNoonMeemApplySubTab] = useState<'surah' | 'free'>('surah');

  // Tab 3 - Mode 1: 3-Stage Single-Word Extraction State (6 / 6 / 8 Quranic examples)
  const [extractStage, setExtractStage] = useState<WordsStageNumber>(1);
  const [wordsStages, setWordsStages] = useState<Record<WordsStageNumber, WordBankItem[]>>(() =>
    buildLathawiyaWordsStages(LATHAWIYA_WORD_BANK)
  );
  const [extractProgressByStage, setExtractProgressByStage] = useState<
    Record<
      WordsStageNumber,
      {
        idx: number;
        completed: Set<number>;
        hadMistake: Set<number>;
        firstTry: Set<number>;
        summaryOpen: boolean;
      }
    >
  >(() => ({
    1: { idx: 0, completed: new Set(), hadMistake: new Set(), firstTry: new Set(), summaryOpen: false },
    2: { idx: 0, completed: new Set(), hadMistake: new Set(), firstTry: new Set(), summaryOpen: false },
    3: { idx: 0, completed: new Set(), hadMistake: new Set(), firstTry: new Set(), summaryOpen: false },
  }));
  const wordsSession = wordsStages[extractStage];
  const currentExtractProgress = extractProgressByStage[extractStage];
  const wordIdx = currentExtractProgress.idx;
  const wordsCompletedSet = currentExtractProgress.completed;
  const wordsHadMistakeSet = currentExtractProgress.hadMistake;
  const wordsFirstTrySet = currentExtractProgress.firstTry;
  const wordsSummaryOpen = currentExtractProgress.summaryOpen;

  const [wordFoundLetters, setWordFoundLetters] = useState<Set<number>>(new Set());
  const [wordWrongLetterIdx, setWordWrongLetterIdx] = useState<number | null>(null);
  const [wordNoneWrong, setWordNoneWrong] = useState(false);
  const [wordNoneCorrect, setWordNoneCorrect] = useState(false);
  const [wordRevealed, setWordRevealed] = useState(false);
  const wordWrongTimeoutRef = useRef<number | null>(null);

  // Tab 3 - Mode 2: 3-Stage Minimal-Pair Auditory Discrimination State (4 / 4 / 4 audio questions)
  const [audioStage, setAudioStage] = useState<WordsStageNumber>(1);
  const [audioStages, setAudioStages] = useState<Record<WordsStageNumber, LathawiyaAudioQuizItem[]>>(
    () => buildAudioQuizStages()
  );
  const [audioProgressByStage, setAudioProgressByStage] = useState<
    Record<
      WordsStageNumber,
      {
        idx: number;
        answers: Record<number, string>;
        summaryOpen: boolean;
      }
    >
  >(() => ({
    1: { idx: 0, answers: {}, summaryOpen: false },
    2: { idx: 0, answers: {}, summaryOpen: false },
    3: { idx: 0, answers: {}, summaryOpen: false },
  }));
  const audioQuizSession = audioStages[audioStage];
  const currentAudioProgress = audioProgressByStage[audioStage];
  const audioQuizIdx = currentAudioProgress.idx;
  const audioQuizAnswers = currentAudioProgress.answers;
  const audioQuizSummaryOpen = currentAudioProgress.summaryOpen;

  // Tab 4: Free Ayat State
  const [freeText, setFreeText] = useState('');
  const [appliedFreeText, setAppliedFreeText] = useState('');
  const [freeCorrectSet, setFreeCorrectSet] = useState<Set<number>>(new Set());
  const [freeRevealed, setFreeRevealed] = useState(false);
  const [freeStatus, setFreeStatus] = useState<{ msg: string; kind: 'ok' | 'bad' | null }>({
    msg: '',
    kind: null,
  });
  const [freeWrongIdx, setFreeWrongIdx] = useState<number | null>(null);

  // Sync direction whenever activeTab changes
  useEffect(() => {
    const oldIdx = TAJWEED_TAB_ORDER.indexOf(prevTabRef.current);
    const newIdx = TAJWEED_TAB_ORDER.indexOf(activeTab);
    if (oldIdx !== newIdx) {
      setTabDirection(newIdx > oldIdx ? 1 : -1);
      prevTabRef.current = activeTab;
    }
  }, [activeTab]);

  const handleTabChange = (newTab: TajweedTabId) => {
    if (newTab === activeTab) return;
    stopHusaryWordAudio();
    const oldIdx = TAJWEED_TAB_ORDER.indexOf(activeTab);
    const newIdx = TAJWEED_TAB_ORDER.indexOf(newTab);
    setTabDirection(newIdx > oldIdx ? 1 : -1);
    prevTabRef.current = newTab;
    playTabSwitch();
    onTabChange(newTab);
  };

  // Sync annotation surface ID with active Tajweed topic & tab
  useEffect(() => {
    if (!isActive) return;
    const isNoonMeem = currentTopic === 'noon_meem';
    const resolvedApplySub = isNoonMeem ? noonMeemApplySubTab : activeSubTab;
    const resolvedWordsSub = isNoonMeem ? noonMeemWordsSubTab : wordsSubTab;
    const subKey =
      activeTab === 'apply'
        ? resolvedApplySub
        : activeTab === 'words'
        ? resolvedWordsSub
        : 'main';
    const surfaceKey = `tajweed:${currentTopic}:${activeTab}:${subKey}`;
    setFallbackSurfaceId(surfaceKey);
  }, [
    isActive,
    currentTopic,
    activeTab,
    activeSubTab,
    wordsSubTab,
    noonMeemApplySubTab,
    noonMeemWordsSubTab,
    setFallbackSurfaceId,
  ]);

  useEffect(() => {
    if (!isActive) {
      stopHusaryWordAudio();
      setDurationPopoverOpen(false);
      setLevel1TimerStatus((prev) => (prev === 'running' ? 'paused' : prev));
    }
  }, [isActive]);

  useEffect(() => {
    if (!activeBookletRender || !bookletMountedResolverRef.current) return;
    let cancelled = false;
    const resolve = bookletMountedResolverRef.current;
    bookletMountedResolverRef.current = null;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!cancelled) resolve();
      });
    });
    return () => {
      cancelled = true;
    };
  }, [activeBookletRender]);

  // Register A4 PDF/PNG Booklet (Explanation + Exercises) export provider for supported lessons
  useEffect(() => {
    if (!isActive || (currentTopic !== 'lathawiya' && currentTopic !== 'noon_meem')) {
      registerTajweedExportProvider(null);
      return;
    }

    const isNoonMeemTopic = currentTopic === 'noon_meem';

    registerTajweedExportProvider({
      topicId: isNoonMeemTopic ? 'noon_meem' : 'lathawiya',
      topicTitle: isNoonMeemTopic ? 'النون والميم المشددتان' : 'الحروف اللثوية',
      pageCount: 2,
      renderBookletPages: async (options) => {
        const [
          { ensureTajweedBookletFontsReady },
          { validateTajweedBookletPages },
        ] = await Promise.all([
          import('./booklet/bookletFonts'),
          import('./booklet/bookletLayoutGuard'),
        ]);
        const BookletComponent = isNoonMeemTopic
          ? (await import('./booklet/NoonMeemBookletPages')).NoonMeemBookletPages
          : (await import('./booklet/LathawiyaBookletPages')).LathawiyaBookletPages;
        await ensureTajweedBookletFontsReady();

        await new Promise<void>((resolve) => {
          bookletMountedResolverRef.current = resolve;
          setActiveBookletRender({
            Component: BookletComponent,
            options,
          });
        });

        await new Promise<void>((resolve) => window.setTimeout(resolve, 80));
        await ensureTajweedBookletFontsReady();
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        );

        const hostEl = bookletHostRef.current;
        let pages = hostEl
          ? Array.from(hostEl.querySelectorAll<HTMLElement>('[data-booklet-page]'))
          : [];

        let validation = validateTajweedBookletPages(pages);
        if (!validation.valid) {
          // Allow one extra settle cycle in case automatic compact/split recovery just committed
          await new Promise<void>((resolve) => window.setTimeout(resolve, 110));
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          );
          pages = hostEl
            ? Array.from(hostEl.querySelectorAll<HTMLElement>('[data-booklet-page]'))
            : [];
          validation = validateTajweedBookletPages(pages);
        }

        if (!validation.valid) {
          setActiveBookletRender(null);
          throw new Error(`BOOKLET_LAYOUT_OVERFLOW:${validation.issues[0]?.message ?? 'تجاوز المحتوى حدود صفحة الطباعة A4.'}`);
        }

        const scope = options.scope ?? 'full';
        const suffix = [
          scope === 'homework' ? 'homework' : 'booklet',
          options.theme === 'royal' ? 'royal' : 'light',
          options.includeAnswers ? 'answers' : 'workbook',
        ].join('-');
        const slug = isNoonMeemTopic ? 'noon-meem' : 'lathawiya';

        return {
          pages,
          backgroundHex: options.theme === 'royal' ? '#002087' : '#FAF8F2',
          filename: `safara-tajweed-${slug}-${suffix}.${options.format ?? 'pdf'}`,
          cleanup: () => {
            setActiveBookletRender(null);
          },
        };
      },
    });

    return () => {
      registerTajweedExportProvider(null);
    };
  }, [isActive, currentTopic, registerTajweedExportProvider]);

  // Keyboard navigation between tabs (Arrow Left / Arrow Right)
  useEffect(() => {
    if (!isActive) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) {
        return;
      }
      const curIdx = TAJWEED_TAB_ORDER.indexOf(activeTab);
      if (e.key === 'ArrowLeft' && curIdx < TAJWEED_TAB_ORDER.length - 1) {
        handleTabChange(TAJWEED_TAB_ORDER[curIdx + 1]);
      } else if (e.key === 'ArrowRight' && curIdx > 0) {
        handleTabChange(TAJWEED_TAB_ORDER[curIdx - 1]);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isActive, activeTab]);

  useEffect(() => {
    if (!isActive || !durationPopoverOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (timerClockWrapperRef.current && !timerClockWrapperRef.current.contains(e.target as Node)) {
        setDurationPopoverOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDurationPopoverOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isActive, durationPopoverOpen]);

  useEffect(() => {
    if (activeTab !== 'letters') {
      setDurationPopoverOpen(false);
    }
  }, [activeTab]);

  const startLevel1Round = () => {
    const pool = buildLathawiyaLevel1Cards();
    setLevel1Cards(pool);
    setLevel1CorrectSet(new Set());
    setLevel1Revealed(false);
    setLevel1WrongIndex(null);
    setLevel1TimeLeft(level1InitialDuration);
    setLevel1Active(true);
    setLevel1TimerStatus('idle');
    setDurationPopoverOpen(false);
  };

  const handleStartOrPauseTimer = () => {
    setDurationPopoverOpen(false);
    if (level1TimerStatus === 'idle') {
      setLevel1TimerStatus('running');
    } else if (level1TimerStatus === 'running') {
      setLevel1TimerStatus('paused');
    } else if (level1TimerStatus === 'paused') {
      setLevel1TimerStatus('running');
    } else if (level1TimerStatus === 'finished') {
      startLevel1Round();
    }
  };

  const handleResetTimer = () => {
    setDurationPopoverOpen(false);
    setLevel1TimeLeft(level1InitialDuration);
    setLevel1CorrectSet(new Set());
    setLevel1Revealed(false);
    setLevel1WrongIndex(null);
    setLevel1Active(true);
    setLevel1TimerStatus('idle');
  };

  const handleSelectPresetDuration = (seconds: number) => {
    if (level1TimerStatus === 'finished' || level1Revealed) {
      setLevel1Cards(buildLathawiyaLevel1Cards());
    }
    setLevel1InitialDuration(seconds);
    setLevel1TimeLeft(seconds);
    setLevel1Active(true);
    setLevel1TimerStatus('idle');
    setLevel1CorrectSet(new Set());
    setLevel1Revealed(false);
    setLevel1WrongIndex(null);
    setDurationPopoverOpen(false);
  };

  const applyWordStateForIndex = (
    targetIdx: number,
    session: readonly WordBankItem[],
    completedSet: ReadonlySet<number>
  ) => {
    if (wordWrongTimeoutRef.current !== null) {
      window.clearTimeout(wordWrongTimeoutRef.current);
      wordWrongTimeoutRef.current = null;
    }
    setWordWrongLetterIdx(null);
    setWordNoneWrong(false);
    setWordRevealed(false);

    if (completedSet.has(targetIdx)) {
      const targetItem = session[targetIdx];
      if (targetItem?.has) {
        const targetIndices = getTargetTokenIndices(tokenizeLathawiya(targetItem.w));
        setWordFoundLetters(new Set(targetIndices));
        setWordNoneCorrect(false);
      } else {
        setWordFoundLetters(new Set());
        setWordNoneCorrect(true);
      }
      return;
    }

    setWordFoundLetters(new Set());
    setWordNoneCorrect(false);
  };

  const startWordsSession = (targetStage: WordsStageNumber = extractStage) => {
    stopHusaryWordAudio();
    const excluded = new Set<string>();
    WORDS_STAGE_ORDER.forEach((s) => {
      if (s !== targetStage) {
        wordsStages[s].forEach((item) => excluded.add(item.w));
      }
    });
    const nextStageItems = buildLathawiyaWordsStage(targetStage, excluded, LATHAWIYA_WORD_BANK);
    const emptyCompleted = new Set<number>();
    setWordsStages((prev) => ({ ...prev, [targetStage]: nextStageItems }));
    setExtractProgressByStage((prev) => ({
      ...prev,
      [targetStage]: {
        idx: 0,
        completed: emptyCompleted,
        hadMistake: new Set(),
        firstTry: new Set(),
        summaryOpen: false,
      },
    }));
    if (targetStage === extractStage) {
      applyWordStateForIndex(0, nextStageItems, emptyCompleted);
    }
  };

  const handleExtractStageChange = (nextStage: WordsStageNumber) => {
    if (nextStage === extractStage) return;
    stopHusaryWordAudio();
    playTabSwitch();
    setExtractStage(nextStage);
    const nextProg = extractProgressByStage[nextStage];
    applyWordStateForIndex(nextProg.idx, wordsStages[nextStage], nextProg.completed);
  };

  const startAudioQuizSession = (targetStage: WordsStageNumber = audioStage) => {
    stopHusaryWordAudio();
    const regenerated = buildAudioQuizStages()[targetStage];
    setAudioStages((prev) => ({ ...prev, [targetStage]: regenerated }));
    setAudioProgressByStage((prev) => ({
      ...prev,
      [targetStage]: { idx: 0, answers: {}, summaryOpen: false },
    }));
  };

  const handleAudioStageChange = (nextStage: WordsStageNumber) => {
    if (nextStage === audioStage) return;
    stopHusaryWordAudio();
    playTabSwitch();
    setAudioStage(nextStage);
  };

  const handleWordsSubTabChange = (nextSub: 'extract' | 'audio') => {
    if (nextSub === wordsSubTab) return;
    stopHusaryWordAudio();
    playTabSwitch();
    setWordsSubTab(nextSub);
  };

  useEffect(() => {
    startLevel1Round();
  }, []);

  useEffect(() => {
    if (!isActive || activeTab !== 'letters' || !level1Active || level1TimerStatus !== 'running') return;
    const timer = setInterval(() => {
      setLevel1TimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [isActive, activeTab, level1Active, level1TimerStatus]);

  useEffect(() => {
    if (activeTab === 'letters' && level1TimerStatus === 'running' && level1TimeLeft <= 0) {
      setLevel1Active(false);
      setLevel1TimerStatus('finished');
      playChime(false);
    }
  }, [activeTab, level1TimeLeft, level1TimerStatus]);

  const currentWordItem = wordsSession[wordIdx] || LATHAWIYA_WORD_BANK[0];
  const currentWordTokens = tokenizeLathawiya(currentWordItem.w);
  const currentWordTargetIndices = getTargetTokenIndices(currentWordTokens);

  const handleLevel1Click = (ch: string, index: number) => {
    if (!level1Active || level1CorrectSet.has(index)) return;

    if (level1TimerStatus === 'idle' || level1TimerStatus === 'paused') {
      setLevel1TimerStatus('running');
    }

    if (isLathawiyaTargetTile(ch)) {
      playChime(true);
      const nextSet = new Set(level1CorrectSet);
      nextSet.add(index);
      setLevel1CorrectSet(nextSet);
      setLevel1Score(level1Score + 10);

      if (nextSet.size >= level1TotalTargets) {
        setLevel1Active(false);
        setLevel1TimerStatus('finished');
        triggerConfetti();
        if (!progress.level1) {
          setProgress((p) => ({ ...p, level1: true }));
        }
      }
    } else {
      playChime(false);
      setLevel1WrongIndex(index);
      setTimeout(() => setLevel1WrongIndex(null), 450);
    }
  };

  const handleWordLetterTap = (isTarget: boolean, idx: number) => {
    if (wordFoundLetters.has(idx) || wordsCompletedSet.has(wordIdx)) return;

    if (wordWrongTimeoutRef.current !== null) {
      window.clearTimeout(wordWrongTimeoutRef.current);
      wordWrongTimeoutRef.current = null;
    }

    if (isTarget) {
      playChime(true);
      setWordWrongLetterIdx(null);
      setWordNoneWrong(false);
      const nextFound = new Set(wordFoundLetters);
      nextFound.add(idx);
      setWordFoundLetters(nextFound);

      if (nextFound.size >= currentWordTargetIndices.length && currentWordTargetIndices.length > 0) {
        const activeStage = extractStage;
        const tappedWordIdx = wordIdx;
        const totalInStage = wordsStages[activeStage].length;
        const nextCompletedSize = wordsCompletedSet.has(tappedWordIdx)
          ? wordsCompletedSet.size
          : wordsCompletedSet.size + 1;

        setExtractProgressByStage((prev) => {
          const cur = prev[activeStage];
          const nextCompleted = new Set(cur.completed);
          nextCompleted.add(tappedWordIdx);
          const nextFirstTry = new Set(cur.firstTry);
          if (!cur.hadMistake.has(tappedWordIdx) && !wordRevealed) {
            nextFirstTry.add(tappedWordIdx);
          }
          return {
            ...prev,
            [activeStage]: {
              ...cur,
              completed: nextCompleted,
              firstTry: nextFirstTry,
            },
          };
        });

        if (nextCompletedSize === totalInStage) {
          triggerConfetti();
          if (!progress.words) {
            setProgress((p) => ({ ...p, words: true }));
          }
        }
      }
    } else {
      playChime(false);
      const activeStage = extractStage;
      const tappedWordIdx = wordIdx;
      setExtractProgressByStage((prev) => {
        const cur = prev[activeStage];
        const nextHadMistake = new Set(cur.hadMistake);
        nextHadMistake.add(tappedWordIdx);
        return {
          ...prev,
          [activeStage]: { ...cur, hadMistake: nextHadMistake },
        };
      });
      setWordWrongLetterIdx(idx);
      wordWrongTimeoutRef.current = window.setTimeout(() => {
        setWordWrongLetterIdx(null);
      }, 2200);
    }
  };

  const handleWordNoneClick = () => {
    if (wordsCompletedSet.has(wordIdx)) return;

    if (wordWrongTimeoutRef.current !== null) {
      window.clearTimeout(wordWrongTimeoutRef.current);
      wordWrongTimeoutRef.current = null;
    }

    const activeStage = extractStage;
    const activeWordIdx = wordIdx;
    const totalInStage = wordsStages[activeStage].length;

    if (!currentWordItem.has) {
      playChime(true);
      setWordWrongLetterIdx(null);
      setWordNoneWrong(false);
      setWordNoneCorrect(true);
      const nextCompletedSize = wordsCompletedSet.has(activeWordIdx)
        ? wordsCompletedSet.size
        : wordsCompletedSet.size + 1;

      setExtractProgressByStage((prev) => {
        const cur = prev[activeStage];
        const nextCompleted = new Set(cur.completed);
        nextCompleted.add(activeWordIdx);
        const nextFirstTry = new Set(cur.firstTry);
        if (!cur.hadMistake.has(activeWordIdx) && !wordRevealed) {
          nextFirstTry.add(activeWordIdx);
        }
        return {
          ...prev,
          [activeStage]: {
            ...cur,
            completed: nextCompleted,
            firstTry: nextFirstTry,
          },
        };
      });

      if (nextCompletedSize === totalInStage) {
        triggerConfetti();
        if (!progress.words) {
          setProgress((p) => ({ ...p, words: true }));
        }
      }
    } else {
      playChime(false);
      setExtractProgressByStage((prev) => {
        const cur = prev[activeStage];
        const nextHadMistake = new Set(cur.hadMistake);
        nextHadMistake.add(activeWordIdx);
        return {
          ...prev,
          [activeStage]: { ...cur, hadMistake: nextHadMistake },
        };
      });
      setWordNoneWrong(true);
      wordWrongTimeoutRef.current = window.setTimeout(() => {
        setWordNoneWrong(false);
      }, 2200);
    }
  };

  const handleWordsPrev = () => {
    if (wordIdx <= 0) return;
    stopHusaryWordAudio();
    const prevIdx = wordIdx - 1;
    const activeStage = extractStage;
    setExtractProgressByStage((prev) => ({
      ...prev,
      [activeStage]: { ...prev[activeStage], idx: prevIdx },
    }));
    applyWordStateForIndex(prevIdx, wordsSession, wordsCompletedSet);
  };

  const handleWordsNext = () => {
    stopHusaryWordAudio();
    const activeStage = extractStage;
    if (wordIdx < wordsSession.length - 1) {
      const nextIdx = wordIdx + 1;
      setExtractProgressByStage((prev) => ({
        ...prev,
        [activeStage]: { ...prev[activeStage], idx: nextIdx },
      }));
      applyWordStateForIndex(nextIdx, wordsSession, wordsCompletedSet);
    } else if (wordsCompletedSet.size === wordsSession.length) {
      setExtractProgressByStage((prev) => ({
        ...prev,
        [activeStage]: { ...prev[activeStage], summaryOpen: true },
      }));
    } else {
      const firstUnfinished = wordsSession.findIndex((_, i) => !wordsCompletedSet.has(i));
      if (firstUnfinished !== -1 && firstUnfinished !== wordIdx) {
        setExtractProgressByStage((prev) => ({
          ...prev,
          [activeStage]: { ...prev[activeStage], idx: firstUnfinished },
        }));
        applyWordStateForIndex(firstUnfinished, wordsSession, wordsCompletedSet);
      } else {
        startWordsSession(activeStage);
      }
    }
  };

  const currentAudioQuizItem = audioQuizSession[audioQuizIdx] || audioQuizSession[0];
  const selectedAudioAnswer = audioQuizAnswers[audioQuizIdx] ?? null;
  const isAudioQuizAnswered = selectedAudioAnswer !== null;
  const audioQuizCorrectCount = audioQuizSession.reduce(
    (count, item, idx) => count + (audioQuizAnswers[idx] === item.spokenWord ? 1 : 0),
    0
  );
  const audioQuizAnsweredCount = Object.keys(audioQuizAnswers).length;

  const handleAudioQuizSelect = (chosenWord: string) => {
    if (isAudioQuizAnswered || !currentAudioQuizItem) return;
    const isCorrect = chosenWord === currentAudioQuizItem.spokenWord;
    playChime(isCorrect);
    const activeStage = audioStage;
    const activeQIdx = audioQuizIdx;
    const totalInStage = audioStages[activeStage].length;
    const nextAnswers = { ...audioQuizAnswers, [activeQIdx]: chosenWord };

    setAudioProgressByStage((prev) => ({
      ...prev,
      [activeStage]: { ...prev[activeStage], answers: nextAnswers },
    }));

    if (Object.keys(nextAnswers).length === totalInStage) {
      triggerConfetti();
      if (!progress.words) {
        setProgress((p) => ({ ...p, words: true }));
      }
    }
  };

  const handleAudioQuizPrev = () => {
    if (audioQuizIdx <= 0) return;
    stopHusaryWordAudio();
    const prevIdx = audioQuizIdx - 1;
    const activeStage = audioStage;
    setAudioProgressByStage((prev) => ({
      ...prev,
      [activeStage]: { ...prev[activeStage], idx: prevIdx },
    }));
  };

  const handleAudioQuizNext = () => {
    stopHusaryWordAudio();
    const activeStage = audioStage;
    if (audioQuizIdx < audioQuizSession.length - 1) {
      const nextIdx = audioQuizIdx + 1;
      setAudioProgressByStage((prev) => ({
        ...prev,
        [activeStage]: { ...prev[activeStage], idx: nextIdx },
      }));
    } else if (audioQuizAnsweredCount === audioQuizSession.length) {
      setAudioProgressByStage((prev) => ({
        ...prev,
        [activeStage]: { ...prev[activeStage], summaryOpen: true },
      }));
    } else {
      const firstUnanswered = audioQuizSession.findIndex((_, idx) => audioQuizAnswers[idx] === undefined);
      if (firstUnanswered !== -1) {
        setAudioProgressByStage((prev) => ({
          ...prev,
          [activeStage]: { ...prev[activeStage], idx: firstUnanswered },
        }));
      } else {
        setAudioProgressByStage((prev) => ({
          ...prev,
          [activeStage]: { ...prev[activeStage], summaryOpen: true },
        }));
      }
    }
  };

  const freeTokens = tokenize(appliedFreeText);
  const freeTotalTargets = freeTokens.filter((t) => t.type === 'letter' && t.isTarget).length;

  const handleFreeLetterClick = (unit: LetterUnit, idx: number) => {
    if (freeCorrectSet.has(idx)) {
      const next = new Set(freeCorrectSet);
      next.delete(idx);
      setFreeCorrectSet(next);
      setFreeStatus({ msg: '', kind: null });
      return;
    }

    if (unit.isTarget) {
      playChime(true);
      const next = new Set(freeCorrectSet);
      next.add(idx);
      setFreeCorrectSet(next);
      setFreeStatus({ msg: 'أحسنت! هذا حرف لثوي ✓', kind: 'ok' });
      if (next.size === freeTotalTargets && freeTotalTargets > 0) {
        setFreeStatus({ msg: 'أحسنت! وجدت كل الحروف اللثوية ✓', kind: 'ok' });
        triggerConfetti();
        if (!progress.apply) {
          setProgress((p) => ({ ...p, apply: true }));
        }
      }
    } else {
      playChime(false);
      setFreeWrongIdx(idx);
      setFreeStatus({ msg: 'حاول مرة أخرى، هذا ليس حرفًا لثويًا', kind: 'bad' });
      setTimeout(() => setFreeWrongIdx(null), 450);
    }
  };

  const playMakhraj = () => {
    setMakhrajPlaying(true);
    const ids = ['mkAnim1', 'mkAnim2', 'mkAnim3', 'mkAnim4', 'mkAnim5', 'mkAnim6', 'mkAnim7', 'mkAnim8', 'mkAnim9', 'mkAnimAir'];
    ids.forEach((id) => {
      const el = document.getElementById(id) as unknown as { beginElement?: () => void };
      if (el && typeof el.beginElement === 'function') {
        el.beginElement();
      }
    });
    playChime(true);
    setTimeout(() => {
      setMakhrajPlaying(false);
    }, 3800);
    if (!progress.explain) {
      setProgress((p) => ({ ...p, explain: true }));
    }
  };

  const handleLetterCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const cardEl = e.currentTarget;
    cardEl.classList.remove('tapped', 'card-active');
    void cardEl.offsetWidth;
    cardEl.classList.add('tapped', 'card-active');

    const rect = cardEl.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const size = Math.max(rect.width, rect.height) * 1.7;
    const ripple = document.createElement('span');
    ripple.className = 'ripple';
    ripple.style.width = ripple.style.height = `${size}px`;
    ripple.style.left = `${x - size / 2}px`;
    ripple.style.top = `${y - size / 2}px`;
    cardEl.appendChild(ripple);
    setTimeout(() => ripple.remove(), 650);

    playChime(true);
  };

  return (
    <>
      <div className="unified-hero-pod" id="unified-hero-pod">
        <section className="lesson-hero-title-area" id="lesson-main-heading-area">
          <h1 className="lesson-primary-heading">
            {currentTopic === 'noon_sakinah'
              ? 'النون الساكنة والتنوين'
              : currentTopic === 'qalqalah'
              ? 'حروف القلقلة'
              : currentTopic === 'noon_meem'
              ? 'النون والميم المشددتان'
              : 'الحروف اللثوية'}
          </h1>

          <div className="lesson-title-deco-line" aria-hidden="true">
            <span className="deco-line-half"></span>
            <span className="deco-rosette">✦</span>
            <span className="deco-line-half deco-line-r"></span>
          </div>
        </section>

        <nav className="tabs" id="main-nav-tabs">
          {TAJWEED_TABS_CONFIG.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                id={`tab-btn-${tab.id}`}
                className={`tab-btn ${isActive ? 'active' : ''}`}
                onMouseEnter={tab.id === 'apply' ? () => prefetchMushafDataset() : undefined}
                onFocus={tab.id === 'apply' ? () => prefetchMushafDataset() : undefined}
                onClick={() => handleTabChange(tab.id)}
              >
                {isActive && (
                  <motion.div
                    layoutId="activeTabPill"
                    className="active-tab-highlight-pill"
                    transition={{
                      type: 'spring',
                      stiffness: 420,
                      damping: 32,
                    }}
                  />
                )}
                <span className="tab-label-text">{tab.title}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {currentTopic === 'noon_sakinah' ? (
        <NoonSakinahSection
          activeTab={activeTab}
          tabDirection={tabDirection}
          onTabChange={handleTabChange}
          playChime={playChime}
          triggerConfetti={triggerConfetti}
          toArabicDigits={toArabicDigits}
        />
      ) : currentTopic === 'qalqalah' ? (
        <QalqalahSection
          isActive={isActive}
          activeTab={activeTab}
          tabDirection={tabDirection}
          onTabChange={handleTabChange}
          playChime={playChime}
          triggerConfetti={triggerConfetti}
          toArabicDigits={toArabicDigits}
        />
      ) : currentTopic === 'noon_meem' ? (
        <NoonMeemSection
          isActive={isActive}
          activeTab={activeTab}
          tabDirection={tabDirection}
          onTabChange={handleTabChange}
          onWordsSubTabChange={setNoonMeemWordsSubTab}
          onApplySubTabChange={setNoonMeemApplySubTab}
          playChime={playChime}
          triggerConfetti={triggerConfetti}
        />
      ) : (
        <AnimatePresence initial={false} mode="wait" custom={tabDirection}>
            {activeTab === 'explain' && (
              <motion.section
                key="explain"
                className="panel active"
                id="panel-explain"
                custom={tabDirection}
                variants={panelVariants}
                initial="enter"
                animate="center"
                exit="exit"
              >
                <div className="card explain-card" id="card-explain-overview">
                  <div className="explain-grid" id="explain-main-grid">
                  <motion.div variants={staggerItemVariants} className="explain-col-letters" id="explain-col-letters">
                    <header className="explain-col-header" id="col-header-letters">
                      <h2 className="intro-subheading subheading-prominent theme-emerald">
                        <span className="subheading-accent-bar" aria-hidden="true" />
                        <span className="subheading-text">ما هي الحروف اللثوية؟</span>
                      </h2>
                      <div className="letters-definition-card" id="letters-def-card">
                        <div className="def-hook-row" id="def-part-intro">
                          <div className="def-hook-pill">
                            <span className="def-hook-statement">هي ثلاثة أحرف فقط:</span>
                          </div>
                        </div>

                        <div className="def-makhraj-row" id="def-part-makhraj">
                          <div className="def-makhraj-box">
                            <span className="def-makhraj-tag">إزاي ننطقها صح؟</span>
                            <span className="def-makhraj-instruction">اجعل طرف لسانك يخرج ليُسلّم على أسنانك العلوية</span>
                          </div>
                        </div>
                      </div>
                    </header>

                    <div className="letters-trio" id="letters-trio-showcase">
                      {[
                        { cls: 'c1', id: 'letter-card-tha', letter: 'ث', name: 'ثاء' },
                        { cls: 'c2', id: 'letter-card-thal', letter: 'ذ', name: 'ذال' },
                        { cls: 'c3', id: 'letter-card-dha', letter: 'ظ', name: 'ظاء' },
                      ].map((item) => (
                          <div key={item.id} className="card-glow-wrap">
                            <div
                              className={`letter-card ${item.cls}`}
                              id={item.id}
                              onClick={handleLetterCardClick}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  e.currentTarget.click();
                                }
                              }}
                              onMouseMove={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                const x = e.clientX - rect.left;
                                const y = e.clientY - rect.top;
                                const centerX = rect.width / 2;
                                const centerY = rect.height / 2;
                                const rotateX = ((y - centerY) / centerY) * -5;
                                const rotateY = ((x - centerX) / centerX) * 5;
                                e.currentTarget.style.setProperty('--mouse-x', `${(x / rect.width) * 100}%`);
                                e.currentTarget.style.setProperty('--mouse-y', `${(y / rect.height) * 100}%`);
                                e.currentTarget.style.transform = `perspective(800px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) translateY(-4px) scale(1.012)`;
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.transform = '';
                                e.currentTarget.style.removeProperty('--mouse-x');
                                e.currentTarget.style.removeProperty('--mouse-y');
                              }}
                              role="button"
                              tabIndex={0}
                              aria-label={`حرف ${item.name}`}
                            >
                              <div className="card-shimmer-highlight" aria-hidden="true" />
                              <svg className="deco-pattern" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                                <circle cx="100" cy="20" r="52" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" opacity="0.35" />
                                <circle cx="100" cy="20" r="38" stroke="currentColor" strokeWidth="1.2" opacity="0.45" />
                                <circle cx="100" cy="20" r="22" stroke="currentColor" strokeWidth="1" opacity="0.5" />
                                <circle cx="100" cy="20" r="8" fill="currentColor" opacity="0.25" />
                                <rect x="76" y="-4" width="48" height="48" rx="6" transform="rotate(45 100 20)" stroke="currentColor" strokeWidth="1" opacity="0.4" />
                                <rect x="76" y="-4" width="48" height="48" rx="6" stroke="currentColor" strokeWidth="1" opacity="0.4" />
                                <path d="M100 -35 V75 M45 20 H155 M61 -19 L139 59 M61 59 L139 -19" stroke="currentColor" strokeWidth="0.8" opacity="0.3" />
                              </svg>
                              <div className="glyph">{item.letter}</div>
                              <div className="glyph-name">{item.name}</div>
                            </div>
                          </div>
                        ))}
                    </div>
                  </motion.div>

                  <motion.div variants={staggerItemVariants} className="explain-col-makhraj" id="explain-col-makhraj">
                    <header className="explain-col-header" id="col-header-makhraj">
                      <h2 className="intro-subheading subheading-prominent theme-amber">
                        <span className="subheading-accent-bar" aria-hidden="true" />
                        <span className="subheading-text">كيف ننطقها بشكل صحيح؟</span>
                      </h2>
                    </header>

                    <div className="makhraj-frame" id="makhrajFrame">
                      <svg viewBox="0 0 340 260" xmlns="http://www.w3.org/2000/svg">
                        <defs>
                          <radialGradient id="tongueGrad" cx="30%" cy="22%" r="95%">
                            <stop offset="0%" stopColor="#FFC9AE">
                              <animate id="mkAnim1" attributeName="stop-color" dur="3.625s" repeatCount="1" keyTimes="0;0.2414;0.3793;0.6552;0.8103;1" values="#FFC9AE;#FFBA9C;#FFB08D;#FFB08D;#FFBA9C;#FFC9AE" begin="indefinite" />
                            </stop>
                            <stop offset="16%" stopColor="#FF9A72">
                              <animate id="mkAnim2" attributeName="stop-color" dur="3.625s" repeatCount="1" keyTimes="0;0.2414;0.3793;0.6552;0.8103;1" values="#FF9A72;#FF8B62;#FF8256;#FF8256;#FF8B62;#FF9A72" begin="indefinite" />
                            </stop>
                            <stop offset="45%" stopColor="#F0623A">
                              <animate id="mkAnim3" attributeName="stop-color" dur="3.625s" repeatCount="1" keyTimes="0;0.2414;0.3793;0.6552;0.8103;1" values="#F0623A;#E85A33;#E14E2C;#E14E2C;#E85A33;#F0623A" begin="indefinite" />
                            </stop>
                            <stop offset="75%" stopColor="#D9502A">
                              <animate id="mkAnim4" attributeName="stop-color" dur="3.625s" repeatCount="1" keyTimes="0;0.2414;0.3793;0.6552;0.8103;1" values="#D9502A;#D04624;#C73E1D;#C73E1D;#D04624;#D9502A" begin="indefinite" />
                            </stop>
                            <stop offset="100%" stopColor="#A6371A">
                              <animate id="mkAnim5" attributeName="stop-color" dur="3.625s" repeatCount="1" keyTimes="0;0.2414;0.3793;0.6552;0.8103;1" values="#A6371A;#9D3117;#902B12;#902B12;#9D3117;#A6371A" begin="indefinite" />
                            </stop>
                          </radialGradient>

                          <radialGradient id="floorGrad" cx="38%" cy="20%" r="90%">
                            <stop offset="0%" stopColor="#F2B3A6" />
                            <stop offset="45%" stopColor="#D98C82" />
                            <stop offset="80%" stopColor="#C17C6E" />
                            <stop offset="100%" stopColor="#A85E52" />
                          </radialGradient>

                          <filter id="steamBlur" x="-100%" y="-100%" width="320%" height="320%">
                            <feGaussianBlur stdDeviation="1.3" />
                          </filter>
                          <radialGradient id="wispGrad" cx="32%" cy="32%" r="70%">
                            <stop offset="0%" stopColor="#FFFDF6" stopOpacity="0.95" />
                            <stop offset="55%" stopColor="#F3E3B8" stopOpacity="0.6" />
                            <stop offset="100%" stopColor="#E7C766" stopOpacity="0" />
                          </radialGradient>
                        </defs>

                        <g transform="translate(0,0)">
                          <path
                            d="M 246,96 C 200,60 185,88 168,74 C 140,52 95,60 72,92 C 50,124 50,168 74,198 C 100,230 150,238 190,222 C 220,210 238,192 250,166"
                            fill="none"
                            stroke="#E7C766"
                            strokeWidth="10"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />

                          <path d="M 262,112 C 280,124 280,146 262,158" fill="none" stroke="#9CA8A3" strokeWidth="1.5" />

                          <g id="upperTeeth">
                            <rect x="252" y="86" width="14" height="26" rx="4" fill="#F3E8D0" stroke="#E7C766" strokeWidth="2" />
                            <rect x="270" y="86" width="14" height="26" rx="4" fill="#F3E8D0" stroke="#E7C766" strokeWidth="2" />
                          </g>
                          <g id="lowerTeeth">
                            <rect x="252" y="150" width="14" height="26" rx="4" fill="#F3E8D0" stroke="#E7C766" strokeWidth="2" />
                            <rect x="270" y="150" width="14" height="26" rx="4" fill="#F3E8D0" stroke="#E7C766" strokeWidth="2" />
                          </g>

                          <path
                            d="M 74,198 C 100,230 150,238 190,222 C 220,210 238,192 250,166 C 246,172 200,182 150,192 C 110,200 90,196 74,198 Z"
                            fill="url(#floorGrad)"
                            stroke="#A85E52"
                            strokeWidth="1.2"
                          />

                          <ellipse id="mkShadow" cx="150" cy="196" rx="72" ry="8" fill="rgba(20,15,10,0.18)" opacity="0">
                            <animate
                              id="mkAnim6"
                              attributeName="opacity"
                              dur="3.625s"
                              repeatCount="1"
                              keyTimes="0;0.2414;0.3793;0.6552;0.8103;1"
                              values="0;0.85;1;1;0.85;0"
                              begin="indefinite"
                            />
                          </ellipse>

                          <g id="mkTongue">
                            <path
                              d="M 88 150 C 72 168 74 196 108 200 C 155 212 200 192 218 178 C 236 164 228 158 210 148 C 197 134 176 126 153 125 C 131 124 106 132 88 150 Z"
                              fill="url(#tongueGrad)"
                              stroke="#C4431F"
                              strokeWidth="2"
                            >
                              <animate
                                id="mkAnim7"
                                attributeName="d"
                                dur="3.625s"
                                repeatCount="1"
                                calcMode="spline"
                                keyTimes="0;0.2414;0.3793;0.6552;0.8103;1"
                                keySplines="0.42 0 1 1;0 0 0.58 1;0 0 1 1;0.42 0 1 1;0 0 0.58 1"
                                values="
                                  M 88 150 C 72 168 74 196 108 200 C 155 212 200 192 218 178 C 236 164 228 158 210 148 C 197 134 176 126 153 125 C 131 124 106 132 88 150 Z;
                                  M 88 153 C 67 165 75 198 107 202 C 153 213 193 194 212 177 C 230 163 229 152 222 140 C 216 128 203 120 190 119 C 177 118 146 119 88 153 Z;
                                  M 88 158 C 66 168 76 202 105 206 C 150 214 180 198 200 176 C 220 160 236 144 248 130 C 256 122 262 118 266 114 C 270 110 220 98 88 158 Z;
                                  M 88 158 C 66 168 76 202 105 206 C 150 214 180 198 200 176 C 220 160 236 144 248 130 C 256 122 262 118 266 114 C 270 110 220 98 88 158 Z;
                                  M 88 155 C 66 164 75 200 106 204 C 152 213 186 196 206 177 C 222 161 232 148 240 138 C 246 130 250 124 250 120 C 250 114 210 104 88 155 Z;
                                  M 88 150 C 72 168 74 196 108 200 C 155 212 200 192 218 178 C 236 164 228 158 210 148 C 197 134 176 126 153 125 C 131 124 106 132 88 150 Z"
                                begin="indefinite"
                              />
                            </path>
                            <path
                              d="M 88 150 C 72 168 74 196 108 200 C 155 212 200 192 218 178 C 236 164 228 158 210 148 C 197 134 176 126 153 125 C 131 124 106 132 88 150 Z"
                              fill="none"
                              stroke="#7A2410"
                              strokeWidth="1.5"
                              opacity="0.22"
                            >
                              <animate
                                id="mkAnim8"
                                attributeName="d"
                                dur="3.625s"
                                repeatCount="1"
                                calcMode="spline"
                                keyTimes="0;0.2414;0.3793;0.6552;0.8103;1"
                                keySplines="0.42 0 1 1;0 0 0.58 1;0 0 1 1;0.42 0 1 1;0 0 0.58 1"
                                values="
                                  M 88 150 C 72 168 74 196 108 200 C 155 212 200 192 218 178 C 236 164 228 158 210 148 C 197 134 176 126 153 125 C 131 124 106 132 88 150 Z;
                                  M 88 153 C 67 165 75 198 107 202 C 153 213 193 194 212 177 C 230 163 229 152 222 140 C 216 128 203 120 190 119 C 177 118 146 119 88 153 Z;
                                  M 88 158 C 66 168 76 202 105 206 C 150 214 180 198 200 176 C 220 160 236 144 248 130 C 256 122 262 118 266 114 C 270 110 220 98 88 158 Z;
                                  M 88 158 C 66 168 76 202 105 206 C 150 214 180 198 200 176 C 220 160 236 144 248 130 C 256 122 262 118 266 114 C 270 110 220 98 88 158 Z;
                                  M 88 155 C 66 164 75 200 106 204 C 152 213 186 196 206 177 C 222 161 232 148 240 138 C 246 130 250 124 250 120 C 250 114 210 104 88 155 Z;
                                  M 88 150 C 72 168 74 196 108 200 C 155 212 200 192 218 178 C 236 164 228 158 210 148 C 197 134 176 126 153 125 C 131 124 106 132 88 150 Z"
                                begin="indefinite"
                              />
                            </path>
                            <path
                              d="M 105 190 C 130 165 165 145 205 148"
                              fill="none"
                              stroke="#C4431F"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              opacity="0.55"
                            >
                              <animate
                                id="mkAnim9"
                                attributeName="d"
                                dur="3.625s"
                                repeatCount="1"
                                calcMode="spline"
                                keyTimes="0;0.2414;0.3793;0.6552;0.8103;1"
                                keySplines="0.42 0 1 1;0 0 0.58 1;0 0 1 1;0.42 0 1 1;0 0 0.58 1"
                                values="
                                  M 105 190 C 130 165 165 145 202 150;
                                  M 103 192 C 130 168 172 148 214 144;
                                  M 100 195 C 130 175 185 148 238 134;
                                  M 100 195 C 130 175 185 148 238 134;
                                  M 102 193 C 130 172 178 146 230 142;
                                  M 105 190 C 130 165 165 145 202 150"
                                begin="indefinite"
                              />
                            </path>
                          </g>

                          <g id="mkAirflow" opacity="0">
                            <animate
                              id="mkAnimAir"
                              attributeName="opacity"
                              dur="3.625s"
                              repeatCount="1"
                              keyTimes="0;0.3793;0.45;0.6552;0.8;1"
                              values="0;0;1;1;0.3;0"
                              begin="indefinite"
                            />
                            <g filter="url(#steamBlur)">
                              <ellipse rx="2.5" ry="1.6" fill="url(#wispGrad)">
                                <animateMotion dur="1.1s" repeatCount="indefinite" begin="0s" rotate="auto" path="M268,124 C 290,110 314,94 336,80" />
                                <animate attributeName="rx" dur="1.1s" repeatCount="indefinite" begin="0s" values="2.5;6.5;10" />
                                <animate attributeName="ry" dur="1.1s" repeatCount="indefinite" begin="0s" values="1.4;3.2;4.8" />
                                <animate attributeName="opacity" dur="1.1s" repeatCount="indefinite" begin="0s" values="0;0.85;0" />
                              </ellipse>
                              <ellipse rx="3" ry="1.8" fill="url(#wispGrad)">
                                <animateMotion dur="1.25s" repeatCount="indefinite" begin="0.2s" rotate="auto" path="M268,132 C 294,124 320,114 344,104" />
                                <animate attributeName="rx" dur="1.25s" repeatCount="indefinite" begin="0.2s" values="3;7.5;12" />
                                <animate attributeName="ry" dur="1.25s" repeatCount="indefinite" begin="0.2s" values="1.6;3.6;5.6" />
                                <animate attributeName="opacity" dur="1.25s" repeatCount="indefinite" begin="0.2s" values="0;0.9;0" />
                              </ellipse>
                              <ellipse rx="2.5" ry="1.6" fill="url(#wispGrad)">
                                <animateMotion dur="1.15s" repeatCount="indefinite" begin="0.35s" rotate="auto" path="M268,140 C 292,142 314,140 334,132" />
                                <animate attributeName="rx" dur="1.15s" repeatCount="indefinite" begin="0.35s" values="2.5;6;9.5" />
                                <animate attributeName="ry" dur="1.15s" repeatCount="indefinite" begin="0.35s" values="1.4;3;4.6" />
                                <animate attributeName="opacity" dur="1.15s" repeatCount="indefinite" begin="0.35s" values="0;0.8;0" />
                              </ellipse>
                            </g>
                          </g>

                          <line x1="270" y1="60" x2="270" y2="82" stroke="#CFE3DD" strokeWidth="1.5" />
                          <text x="270" y="50" textAnchor="middle" fill="#F7F1E1" fontFamily="Cairo, sans-serif" fontSize="13" fontWeight="700">الثنايا العليا</text>

                          <text x="100" y="245" textAnchor="middle" fill="#F7F1E1" fontFamily="Cairo, sans-serif" fontSize="13" fontWeight="700">اللسان</text>
                          <line x1="100" y1="233" x2="100" y2="192" stroke="#CFE3DD" strokeWidth="1.5" />
                        </g>
                      </svg>

                      <button
                        type="button"
                        id="mkPlayBtn"
                        className="mk-play-btn"
                        onClick={playMakhraj}
                        disabled={makhrajPlaying}
                        aria-label="شغّل الحركة"
                      >
                        <svg viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                          <path d="M8 5v14l11-7z" />
                        </svg>
                      </button>
                    </div>
                  </motion.div>
                </div>
              </div>

              <motion.div variants={staggerItemVariants} className="lathawiya-bottom-vowels-bar" id="lathawiya-bottom-vowels-bar">
                <div className="vowels-bar-header" id="vowels-bar-header">
                  <div className="subheading-prominent theme-sky !mb-0" id="vowels-bar-title-tag">
                    <span className="subheading-accent-bar" aria-hidden="true" />
                    <h3 className="subheading-text m-0">احذر الخلط الصوتي — قارن الحرف بنظيره</h3>
                  </div>
                </div>

                {(() => {
                  const activeSpotlight =
                    LATHAWIYA_CONFUSION_SPOTLIGHTS.find((item) => item.letter === activeConfusionTab) ??
                    LATHAWIYA_CONFUSION_SPOTLIGHTS[0];

                  return (
                    <div className="lathawiya-spotlight-shell" id="vowels-compact-grid">
                      <div className="lathawiya-confusion-tabs" role="tablist" aria-label="اختر الحرف اللثوي للمقارنة">
                        {LATHAWIYA_CONFUSION_SPOTLIGHTS.map((item) => {
                          const isSelected = item.letter === activeSpotlight.letter;
                          return (
                            <button
                              key={item.letter}
                              type="button"
                              role="tab"
                              aria-selected={isSelected}
                              className={`lathawiya-confusion-tab theme-${item.theme} ${isSelected ? 'is-active' : ''}`}
                              onClick={() => setActiveConfusionTab(item.letter)}
                            >
                              <span className="lathawiya-tab-letter">{item.letter}</span>
                              <span className="lathawiya-tab-neq" aria-hidden="true">≠</span>
                              <span className="lathawiya-tab-contrast">{item.confusedWith}</span>
                            </button>
                          );
                        })}
                      </div>

                      <div
                        className={`lathawiya-spotlight-card theme-${activeSpotlight.theme}`}
                        role="tabpanel"
                        id={`col-letter-${activeSpotlight.letter}`}
                      >
                        <div className="lathawiya-spotlight-pair">
                          <div className="lathawiya-spotlight-side">
                            <span className="lathawiya-subhead-label is-target">
                              النطق الصحيح
                            </span>
                            <span
                              className="lathawiya-prep-letter is-target"
                              dir="rtl"
                              aria-label={`اقرأ الحرف أولًا: ${activeSpotlight.target.char}`}
                            >
                              {activeSpotlight.target.char}
                            </span>
                            <LathawiyaPairWord
                              before={activeSpotlight.target.before}
                              target={activeSpotlight.target.char}
                              after={activeSpotlight.target.after}
                              variant="target"
                              theme={activeSpotlight.theme}
                              title={`النطق الصحيح لحرف ${activeSpotlight.letter}: ${activeSpotlight.target.word}`}
                              audioState={husaryAudioState}
                            />
                          </div>

                          <span className="lathawiya-pair-neq" aria-label="لا تساوي">≠</span>

                          <div className="lathawiya-spotlight-side">
                            <span className="lathawiya-subhead-label is-contrast">
                              حرف مُشابه
                            </span>
                            <span
                              className="lathawiya-prep-letter is-contrast"
                              dir="rtl"
                              aria-label={`اقرأ الحرف أولًا: ${activeSpotlight.contrast.char}`}
                            >
                              {activeSpotlight.contrast.char}
                            </span>
                            <LathawiyaPairWord
                              before={activeSpotlight.contrast.before}
                              target={activeSpotlight.contrast.char}
                              after={activeSpotlight.contrast.after}
                              variant="contrast"
                              theme={activeSpotlight.theme}
                              title={`حرف ${activeSpotlight.confusedWith} المُشابه: ${activeSpotlight.contrast.word}`}
                              audioState={husaryAudioState}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </motion.div>
            </motion.section>
          )}

          {activeTab === 'letters' && (
            <motion.section
              key="letters"
              className="panel active"
              id="panel-letters"
              custom={tabDirection}
              variants={panelVariants}
              initial="enter"
              animate="center"
              exit="exit"
            >
              <div className="card" id="card-level1-game">
                <svg className="card-level1-deco" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                  <circle cx="100" cy="20" r="52" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" opacity="0.35" />
                  <circle cx="100" cy="20" r="38" stroke="currentColor" strokeWidth="1.2" opacity="0.45" />
                  <circle cx="100" cy="20" r="22" stroke="currentColor" strokeWidth="1" opacity="0.5" />
                  <rect x="76" y="-4" width="48" height="48" rx="6" transform="rotate(45 100 20)" stroke="currentColor" strokeWidth="1" opacity="0.4" />
                  <rect x="76" y="-4" width="48" height="48" rx="6" stroke="currentColor" strokeWidth="1" opacity="0.4" />
                </svg>
                <motion.h2 variants={staggerItemVariants} className="intro-heading">
                  <span className="ih-row">
                    <span className="ih-line"></span>
                    <span className="ih-diamond"></span>
                    <span className="ih-badge badge-search" aria-hidden="true">
                      <Search className="ih-badge-icon" />
                    </span>
                    <span className="ih-text">ابحث عن الحروف اللثوية</span>
                    <span className="ih-diamond"></span>
                    <span className="ih-line ih-line-r"></span>
                  </span>
                </motion.h2>

                {(() => {
                  const ratio = Math.max(0, Math.min(1, level1TimeLeft / level1InitialDuration));
                  const isWon = level1CorrectSet.size === level1TotalTargets;
                  const isExpired = level1TimerStatus === 'finished' && !isWon;
                  const isDanger = level1TimerStatus === 'running' && level1TimeLeft <= 5;
                  const isWarn = level1TimerStatus === 'running' && level1TimeLeft <= 10 && level1TimeLeft > 5;
                  const urgencyClass = isWon
                    ? 'won'
                    : isExpired
                    ? 'expired'
                    : isDanger
                    ? 'danger'
                    : isWarn
                    ? 'warning'
                    : level1TimerStatus;

                  return (
                    <motion.div variants={staggerItemVariants} className="challenge-timer-row" id="letters-stats-row">
                      <div className={`challenge-timer-dock ${urgencyClass}`} id="letters-pro-timer-dock">
                        <div className="challenge-timer-main">
                          <div className="challenge-timer-actions">
                            <button
                              type="button"
                              className="challenge-timer-btn primary pill-action"
                              onClick={handleStartOrPauseTimer}
                              title={
                                level1TimerStatus === 'running'
                                  ? 'إيقاف مؤقت'
                                  : level1TimerStatus === 'finished'
                                  ? 'جولة جديدة'
                                  : level1TimerStatus === 'paused'
                                  ? 'استئناف المؤقت'
                                  : 'بدء المؤقت'
                              }
                              aria-label={
                                level1TimerStatus === 'running'
                                  ? 'إيقاف مؤقت'
                                  : level1TimerStatus === 'finished'
                                  ? 'جولة جديدة'
                                  : level1TimerStatus === 'paused'
                                  ? 'استئناف المؤقت'
                                  : 'بدء المؤقت'
                              }
                            >
                              {level1TimerStatus === 'running' ? (
                                <Pause className="w-3.5 h-3.5" fill="currentColor" strokeWidth={1.5} />
                              ) : level1TimerStatus === 'finished' ? (
                                <RotateCcw className="w-3.5 h-3.5" strokeWidth={2.4} />
                              ) : (
                                <Play className="w-3.5 h-3.5" fill="currentColor" strokeWidth={1.5} />
                              )}
                              <span className="challenge-timer-btn-text">
                                {level1TimerStatus === 'running'
                                  ? 'إيقاف'
                                  : level1TimerStatus === 'finished'
                                  ? 'جديد'
                                  : level1TimerStatus === 'paused'
                                  ? 'استئناف'
                                  : 'بدء'}
                              </span>
                            </button>
                            <button
                              type="button"
                              className="challenge-timer-btn circle-reset"
                              onClick={handleResetTimer}
                              title="إعادة ضبط المؤقت"
                              aria-label="إعادة ضبط المؤقت"
                              disabled={level1TimeLeft === level1InitialDuration && level1TimerStatus === 'idle'}
                            >
                              <RotateCcw className="w-4 h-4" strokeWidth={2.2} />
                            </button>
                          </div>

                          <div className="challenge-clock-anchor" ref={timerClockWrapperRef}>
                            <button
                              type="button"
                              className={`challenge-timer-clock ${durationPopoverOpen ? 'open' : ''}`}
                              id="letters-timer-value"
                              onClick={() => setDurationPopoverOpen((prev) => !prev)}
                              aria-expanded={durationPopoverOpen}
                              aria-haspopup="true"
                              title="اضغط لاختيار مدة المؤقت"
                            >
                              <span className="challenge-timer-digits">
                                {toArabicDigits(String(Math.floor(level1TimeLeft / 60)).padStart(2, '0'))}
                                <span className="challenge-timer-colon">:</span>
                                {toArabicDigits(String(level1TimeLeft % 60).padStart(2, '0'))}
                              </span>
                              <ChevronDown
                                className={`challenge-clock-chevron ${durationPopoverOpen ? 'rotated' : ''}`}
                                aria-hidden="true"
                              />
                            </button>

                            <AnimatePresence>
                              {durationPopoverOpen && (
                                <div className="challenge-duration-popover-pos">
                                  <motion.div
                                    className="challenge-duration-popover"
                                    role="group"
                                    aria-label="اختيار مدة الاختبار"
                                    style={{ transformOrigin: 'top center' }}
                                    initial={{ opacity: 0, y: -8, scale: 0.95 }}
                                    animate={{
                                      opacity: 1,
                                      y: 0,
                                      scale: 1,
                                      transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
                                    }}
                                    exit={{
                                      opacity: 0,
                                      y: -5,
                                      scale: 0.96,
                                      transition: { duration: 0.15, ease: [0.4, 0, 1, 1] },
                                    }}
                                  >
                                    <div className="challenge-duration-group">
                                      {[15, 30, 45, 60].map((sec) => {
                                        const isActive = level1InitialDuration === sec;
                                        return (
                                          <motion.button
                                            key={sec}
                                            type="button"
                                            className={`challenge-duration-btn ${isActive ? 'active' : ''}`}
                                            onClick={() => handleSelectPresetDuration(sec)}
                                            aria-pressed={isActive}
                                            aria-label={`${toArabicDigits(sec)} ثانية`}
                                            whileTap={{ scale: 0.96 }}
                                            transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
                                          >
                                            <span className="challenge-duration-label">
                                              <span className="challenge-duration-num">{toArabicDigits(sec)}</span>
                                            </span>
                                            {isActive && (
                                              <motion.span
                                                layoutId="appleDurationPill"
                                                className="challenge-duration-pill"
                                                transition={{ type: 'spring', stiffness: 520, damping: 41, mass: 0.8 }}
                                                aria-hidden="true"
                                              />
                                            )}
                                          </motion.button>
                                        );
                                      })}
                                    </div>
                                  </motion.div>
                                </div>
                              )}
                            </AnimatePresence>
                          </div>

                          <div
                            className={`challenge-found-nodes ${isWon ? 'complete' : ''}`}
                            aria-live="polite"
                            aria-label={`تم اكتشاف ${toArabicDigits(level1CorrectSet.size)} من ${toArabicDigits(level1TotalTargets)} حروف`}
                            title={`المكتشف: ${toArabicDigits(level1CorrectSet.size)} من ${toArabicDigits(level1TotalTargets)}`}
                          >
                            {Array.from({ length: level1TotalTargets }, (_, slotIdx) => {
                              const isFound = slotIdx < level1CorrectSet.size;
                              return (
                                <span
                                  key={slotIdx}
                                  className={`challenge-found-node ${isFound ? 'found' : ''}`}
                                  aria-hidden="true"
                                />
                              );
                            })}
                          </div>
                        </div>

                        <div
                          className="challenge-timer-track"
                          role="progressbar"
                          aria-valuemin={0}
                          aria-valuemax={level1InitialDuration}
                          aria-valuenow={level1TimeLeft}
                          aria-label="الوقت المتبقي"
                        >
                          <div
                            className="challenge-timer-fill"
                            style={{ transform: `scaleX(${ratio})` }}
                          />
                        </div>
                      </div>
                    </motion.div>
                  );
                })()}

                <motion.div variants={staggerItemVariants} className="letter-grid" id="letters-grid">
                  {level1Cards.map((ch, idx) => {
                    const isCorrect = level1CorrectSet.has(idx);
                    const isRevealed = level1Revealed && isLathawiyaTargetTile(ch) && !isCorrect;
                    const isWrong = level1WrongIndex === idx;

                    return (
                      <div
                        key={idx}
                        className={`tile-slot ${isCorrect ? 'is-correct' : ''} ${isRevealed ? 'is-revealed' : ''} ${isWrong ? 'is-wrong' : ''}`}
                      >
                        <div
                          id={`letter-tile-${idx}`}
                          role="button"
                          tabIndex={0}
                          aria-label={`بطاقة ${toArabicDigits(idx + 1)}: حرف ${ch}`}
                          className={`tile-btn ${isCorrect ? 'correct' : ''} ${isRevealed ? 'revealed' : ''} ${isWrong ? 'wrong' : ''}`}
                          onClick={() => handleLevel1Click(ch, idx)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleLevel1Click(ch, idx);
                            }
                          }}
                        >
                          <svg className="tile-deco-pattern" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                            <circle cx="100" cy="20" r="52" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" opacity="0.35" />
                            <circle cx="100" cy="20" r="38" stroke="currentColor" strokeWidth="1.2" opacity="0.45" />
                            <circle cx="100" cy="20" r="22" stroke="currentColor" strokeWidth="1" opacity="0.5" />
                            <circle cx="100" cy="20" r="8" fill="currentColor" opacity="0.25" />
                            <rect x="76" y="-4" width="48" height="48" rx="6" transform="rotate(45 100 20)" stroke="currentColor" strokeWidth="1" opacity="0.4" />
                            <rect x="76" y="-4" width="48" height="48" rx="6" stroke="currentColor" strokeWidth="1" opacity="0.4" />
                          </svg>
                          <span className="tile-bg-num" aria-hidden="true">{toArabicDigits(idx + 1)}</span>
                          <span className="tile-glyph">{ch}</span>
                        </div>
                      </div>
                    );
                  })}
                </motion.div>

                <motion.div variants={staggerItemVariants} className="controls-row" id="letters-controls">
                  <button
                    type="button"
                    className="btn"
                    id="letters-reveal"
                    onClick={() => setLevel1Revealed(true)}
                  >
                    إظهار الحل
                  </button>
                  <button
                    type="button"
                    className="btn primary"
                    id="letters-new"
                    onClick={startLevel1Round}
                  >
                    بطاقات جديدة
                  </button>
                </motion.div>
              </div>
            </motion.section>
          )}

          {activeTab === 'words' && (
            <motion.section
              key="words"
              className="panel active"
              id="panel-words"
              custom={tabDirection}
              variants={panelVariants}
              initial="enter"
              animate="center"
              exit="exit"
            >
              <div className="card" id="card-level2-words">
                <svg className="card-level1-deco" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                  <circle cx="100" cy="20" r="52" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" opacity="0.35" />
                  <circle cx="100" cy="20" r="38" stroke="currentColor" strokeWidth="1.2" opacity="0.45" />
                  <circle cx="100" cy="20" r="22" stroke="currentColor" strokeWidth="1" opacity="0.5" />
                  <rect x="76" y="-4" width="48" height="48" rx="6" transform="rotate(45 100 20)" stroke="currentColor" strokeWidth="1" opacity="0.4" />
                  <rect x="76" y="-4" width="48" height="48" rx="6" stroke="currentColor" strokeWidth="1" opacity="0.4" />
                </svg>
                <motion.h2 variants={staggerItemVariants} className="intro-heading">
                  <span className="ih-row">
                    <span className="ih-line"></span>
                    <span className="ih-diamond"></span>
                    <span className="ih-badge badge-words" aria-hidden="true">
                      {wordsSubTab === 'audio' ? (
                        <Headphones className="ih-badge-icon" />
                      ) : (
                        <Layers className="ih-badge-icon" />
                      )}
                    </span>
                    <span className="ih-text">
                      {wordsSubTab === 'audio'
                        ? 'ميّز الحرف اللثوي بالسمع'
                        : 'ابحث عن الحرف اللثوي داخل الكلمة'}
                    </span>
                    <span className="ih-diamond"></span>
                    <span className="ih-line ih-line-r"></span>
                  </span>
                </motion.h2>

                <motion.div
                  variants={staggerItemVariants}
                  className="sub-tabs apply-segmented-group"
                  id="words-sub-tabs"
                  role="tablist"
                  aria-label="اختر نوع التدريب في الكلمات"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={wordsSubTab === 'extract'}
                    id="words-sub-tab-extract"
                    className={`sub-tab-btn ${wordsSubTab === 'extract' ? 'active' : ''}`}
                    onClick={() => handleWordsSubTabChange('extract')}
                  >
                    {wordsSubTab === 'extract' && (
                      <motion.span
                        layoutId="wordsSubTabPill"
                        className="apply-subtab-pill"
                        transition={{ type: 'spring', stiffness: 520, damping: 41, mass: 0.8 }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="apply-subtab-label">استخراج الحرف</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={wordsSubTab === 'audio'}
                    id="words-sub-tab-audio"
                    className={`sub-tab-btn ${wordsSubTab === 'audio' ? 'active' : ''}`}
                    onClick={() => handleWordsSubTabChange('audio')}
                  >
                    {wordsSubTab === 'audio' && (
                      <motion.span
                        layoutId="wordsSubTabPill"
                        className="apply-subtab-pill"
                        transition={{ type: 'spring', stiffness: 520, damping: 41, mass: 0.8 }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="apply-subtab-label">التمييز السمعي</span>
                  </button>
                </motion.div>

                <motion.div
                  variants={staggerItemVariants}
                  className="words-stage-bar"
                  id="words-stage-bar"
                  role="tablist"
                  aria-label={
                    wordsSubTab === 'extract'
                      ? 'مراحل تدريب استخراج الحرف'
                      : 'مراحل تدريب التمييز السمعي'
                  }
                >
                  {WORDS_STAGE_ORDER.map((stageNum) => {
                    const meta = WORDS_STAGE_META[stageNum];
                    const activeStage = wordsSubTab === 'extract' ? extractStage : audioStage;
                    const isSelected = activeStage === stageNum;
                    const isDone =
                      wordsSubTab === 'extract'
                        ? extractProgressByStage[stageNum].completed.size === wordsStages[stageNum].length
                        : Object.keys(audioProgressByStage[stageNum].answers).length === audioStages[stageNum].length;

                    return (
                      <button
                        key={`${wordsSubTab}-stage-${stageNum}`}
                        type="button"
                        role="tab"
                        id={`words-stage-btn-${stageNum}`}
                        aria-selected={isSelected}
                        className={`words-stage-btn ${isSelected ? 'is-active' : ''} ${isDone ? 'is-done' : ''}`}
                        onClick={() =>
                          wordsSubTab === 'extract'
                            ? handleExtractStageChange(stageNum)
                            : handleAudioStageChange(stageNum)
                        }
                      >
                        <span className="words-stage-btn-top">
                          <span className="words-stage-btn-num">{meta.title}</span>
                          {isDone && (
                            <span className="words-stage-btn-check" aria-label="مكتملة">
                              <Check className="w-3.5 h-3.5" strokeWidth={2.8} />
                            </span>
                          )}
                        </span>
                        <span className="words-stage-btn-sub">{meta.badge}</span>
                      </button>
                    );
                  })}
                </motion.div>

                {wordsSubTab === 'extract' ? (
                  wordsSummaryOpen ? (
                    <motion.div
                      variants={staggerItemVariants}
                      className="words-summary-card"
                      id="words-extract-summary"
                    >
                      <div className="words-summary-icon" aria-hidden="true">
                        <Check className="w-6 h-6" strokeWidth={2.8} />
                      </div>
                      <h3 className="words-summary-title">
                        {extractStage < 3
                          ? `أحسنت! أتممت ${WORDS_STAGE_META[extractStage].title} (${WORDS_STAGE_META[extractStage].badge})`
                          : 'أحسنت! أتممت تدريب استخراج الحرف'}
                      </h3>
                      <div className="words-summary-metrics">
                        <div className="words-summary-metric">
                          <span className="words-summary-label">الأمثلة المكتملة</span>
                          <span className="words-summary-value">
                            {toArabicDigits(wordsCompletedSet.size)} / {toArabicDigits(wordsSession.length)}
                          </span>
                        </div>
                        <span className="words-summary-divider" aria-hidden="true" />
                        <div className="words-summary-metric">
                          <span className="words-summary-label">من المحاولة الأولى</span>
                          <span className="words-summary-value">
                            {toArabicDigits(wordsFirstTrySet.size)} / {toArabicDigits(wordsSession.length)}
                          </span>
                        </div>
                      </div>
                      <div className="controls-row words-summary-actions">
                        <button
                          type="button"
                          className="btn"
                          onClick={() =>
                            setExtractProgressByStage((prev) => ({
                              ...prev,
                              [extractStage]: { ...prev[extractStage], summaryOpen: false },
                            }))
                          }
                        >
                          مراجعة الأمثلة
                        </button>
                        <button
                          type="button"
                          className="btn"
                          onClick={() => startWordsSession(extractStage)}
                        >
                          أمثلة جديدة
                        </button>
                        {extractStage < 3 ? (
                          <button
                            type="button"
                            className="btn primary"
                            onClick={() => handleExtractStageChange((extractStage + 1) as WordsStageNumber)}
                          >
                            المرحلة التالية: {WORDS_STAGE_META[(extractStage + 1) as WordsStageNumber].title}
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn"
                              onClick={() => handleWordsSubTabChange('audio')}
                            >
                              جرّب التمييز السمعي
                            </button>
                            <button
                              type="button"
                              className="btn primary"
                              onClick={() => handleTabChange('apply')}
                            >
                              المرحلة التالية: طبّق في القرآن
                            </button>
                          </>
                        )}
                      </div>
                    </motion.div>
                  ) : (
                    <>
                      <motion.div variants={staggerItemVariants} className="words-progress-row" id="words-progress-row">
                        <button
                          type="button"
                          id="words-prev-btn"
                          className="words-step-back-btn"
                          onClick={handleWordsPrev}
                          disabled={wordIdx === 0}
                          aria-label="المثال السابق"
                          title="المثال السابق"
                        >
                          <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>السابق</span>
                        </button>
                        <div
                          className="words-progress-pill"
                          aria-live="polite"
                          aria-label={`المثال ${toArabicDigits(wordIdx + 1)} من ${toArabicDigits(wordsSession.length)}`}
                        >
                          <span className="words-progress-count">
                            المثال {toArabicDigits(wordIdx + 1)} من {toArabicDigits(wordsSession.length)}
                          </span>
                        </div>
                      </motion.div>

                      <motion.div variants={staggerItemVariants} className="words-single-stage" id="words-grid">
                        <div
                          id="word-tile-1"
                          className={`tile-btn word-extract-card ${
                            wordsCompletedSet.has(wordIdx)
                              ? currentWordItem.has
                                ? 'is-solved'
                                : 'is-solved-none'
                              : wordWrongLetterIdx !== null || wordNoneWrong
                              ? 'is-wrong'
                              : ''
                          }`}
                        >
                          <svg className="tile-deco-pattern" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                            <circle cx="100" cy="20" r="52" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" opacity="0.35" />
                            <circle cx="100" cy="20" r="38" stroke="currentColor" strokeWidth="1.2" opacity="0.45" />
                            <circle cx="100" cy="20" r="22" stroke="currentColor" strokeWidth="1" opacity="0.5" />
                            <circle cx="100" cy="20" r="8" fill="currentColor" opacity="0.25" />
                            <rect x="76" y="-4" width="48" height="48" rx="6" transform="rotate(45 100 20)" stroke="currentColor" strokeWidth="1" opacity="0.4" />
                            <rect x="76" y="-4" width="48" height="48" rx="6" stroke="currentColor" strokeWidth="1" opacity="0.4" />
                          </svg>
                          {wordsCompletedSet.has(wordIdx) && currentWordItem.has && (
                            <span className="word-extract-done-badge" aria-label="تم تحديد الحرف اللثوي الصحيح">
                              <Check className="w-4 h-4" strokeWidth={2.8} />
                            </span>
                          )}
                          {wordsCompletedSet.has(wordIdx) && !currentWordItem.has && (
                            <span className="word-extract-none-badge" aria-label="الكلمة خالية من الحروف اللثوية">
                              <Check className="w-3.5 h-3.5" strokeWidth={2.8} />
                              <span>خالية من اللثوية</span>
                            </span>
                          )}
                          {!wordsCompletedSet.has(wordIdx) && (wordWrongLetterIdx !== null || wordNoneWrong) && (
                            <span className="word-extract-wrong-badge" aria-label="إجابة خاطئة">
                              <X className="w-4 h-4" strokeWidth={2.8} />
                            </span>
                          )}
                          <span className="tile-glyph word-extract-glyph" dir="rtl">
                            {currentWordTokens.map((token, tIdx) => {
                              if (token.type === 'space') {
                                return <React.Fragment key={tIdx}> </React.Fragment>;
                              }
                              const isCorrect = wordFoundLetters.has(tIdx);
                              const isRevealed = wordRevealed && token.isTarget && !isCorrect;
                              const isWrong = wordWrongLetterIdx === tIdx;

                              return (
                                <span
                                  key={`${wordIdx}-${tIdx}`}
                                  id={`word-letter-${tIdx}`}
                                  role="button"
                                  tabIndex={0}
                                  aria-label={`حرف ${token.base}`}
                                  className={`word-extract-letter ${isCorrect ? 'correct' : ''} ${isRevealed ? 'revealed' : ''} ${isWrong ? 'wrong' : ''}`}
                                  onClick={() => handleWordLetterTap(token.isTarget, tIdx)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      handleWordLetterTap(token.isTarget, tIdx);
                                    }
                                  }}
                                >
                                  {token.base + token.extra}
                                </span>
                              );
                            })}
                          </span>
                          {(() => {
                            const wordAudioKey = `word:s${extractStage}:${wordIdx}:${currentWordItem.w}`;
                            const isWordLoading =
                              husaryAudioState.activeKey === wordAudioKey && husaryAudioState.status === 'loading';
                            const isWordPlaying =
                              husaryAudioState.activeKey === wordAudioKey && husaryAudioState.status === 'playing';
                            return (
                              <button
                                type="button"
                                id="word-audio-play-btn"
                                className={`word-extract-audio-btn ${isWordLoading ? 'is-loading' : ''} ${isWordPlaying ? 'is-playing' : ''}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  playHusaryWordAudio(currentWordItem.w, wordAudioKey);
                                }}
                                aria-pressed={isWordLoading || isWordPlaying}
                                title={`استمع إلى نطق الكلمة منفردة (${currentWordItem.surah})`}
                              >
                                {isWordLoading ? (
                                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                                ) : (
                                  <Volume2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                                )}
                                <span>
                                  {isWordLoading
                                    ? 'جارٍ التحميل...'
                                    : isWordPlaying
                                    ? 'جارٍ النطق...'
                                    : 'استمع لنطق الكلمة'}
                                </span>
                              </button>
                            );
                          })()}
                        </div>
                      </motion.div>

                      <motion.div
                        variants={staggerItemVariants}
                        className="controls-row words-unified-controls"
                        id="words-controls"
                      >
                        <button
                          type="button"
                          id="words-none-btn"
                          className={`word-none-choice-btn ${wordNoneCorrect ? 'correct' : ''} ${wordRevealed && !currentWordItem.has && !wordNoneCorrect ? 'revealed' : ''} ${wordNoneWrong ? 'wrong' : ''}`}
                          onClick={handleWordNoneClick}
                        >
                          <span>لا يوجد حرف لثوي</span>
                        </button>
                        <span className="words-controls-sep" aria-hidden="true" />
                        <button
                          type="button"
                          className="btn"
                          id="words-reveal"
                          onClick={() => {
                            if (!wordsCompletedSet.has(wordIdx)) {
                              const activeStage = extractStage;
                              const activeWordIdx = wordIdx;
                              setExtractProgressByStage((prev) => {
                                const cur = prev[activeStage];
                                const nextHadMistake = new Set(cur.hadMistake);
                                nextHadMistake.add(activeWordIdx);
                                return {
                                  ...prev,
                                  [activeStage]: { ...cur, hadMistake: nextHadMistake },
                                };
                              });
                            }
                            setWordRevealed(true);
                          }}
                        >
                          إظهار الحل
                        </button>
                        <button
                          type="button"
                          className="btn primary"
                          id="words-next"
                          onClick={handleWordsNext}
                        >
                          {wordIdx < wordsSession.length - 1
                            ? 'المثال التالي'
                            : wordsCompletedSet.size === wordsSession.length
                            ? 'عرض النتيجة'
                            : wordsSession.some((_, i) => !wordsCompletedSet.has(i) && i !== wordIdx)
                            ? 'إكمال الأمثلة'
                            : 'أمثلة جديدة'}
                        </button>
                      </motion.div>
                    </>
                  )
                ) : audioQuizSummaryOpen ? (
                  <motion.div
                    variants={staggerItemVariants}
                    className="words-summary-card"
                    id="audio-quiz-summary"
                  >
                    <div className="words-summary-icon" aria-hidden="true">
                      <Check className="w-6 h-6" strokeWidth={2.8} />
                    </div>
                    <h3 className="words-summary-title">
                      {audioStage < 3
                        ? `أحسنت! أتممت ${WORDS_STAGE_META[audioStage].title} (${WORDS_STAGE_META[audioStage].badge})`
                        : 'أتممت اختبار التمييز السمعي'}
                    </h3>
                    <div className="words-summary-metrics">
                      <div className="words-summary-metric">
                        <span className="words-summary-label">النتيجة</span>
                        <span className="words-summary-value">
                          {toArabicDigits(audioQuizCorrectCount)} / {toArabicDigits(audioQuizSession.length)}
                        </span>
                      </div>
                      {(['ث', 'ذ', 'ظ'] as const).map((letter) => {
                        const group = audioQuizSession
                          .map((q, i) => ({ q, i }))
                          .filter(({ q }) => q.targetLetter === letter);
                        if (group.length === 0) return null;
                        const groupCorrect = group.filter(
                          ({ q, i }) => audioQuizAnswers[i] === q.spokenWord
                        ).length;
                        const pairLabel =
                          letter === 'ث' ? 'ث / س' : letter === 'ذ' ? 'ذ / ز' : 'ظ / ض';
                        return (
                          <React.Fragment key={letter}>
                            <span className="words-summary-divider" aria-hidden="true" />
                            <div className="words-summary-metric">
                              <span className="words-summary-label">{pairLabel}</span>
                              <span className="words-summary-value">
                                {toArabicDigits(groupCorrect)} / {toArabicDigits(group.length)}
                              </span>
                            </div>
                          </React.Fragment>
                        );
                      })}
                    </div>
                    <div className="controls-row words-summary-actions">
                      <button
                        type="button"
                        className="btn"
                        onClick={() =>
                          setAudioProgressByStage((prev) => ({
                            ...prev,
                            [audioStage]: { ...prev[audioStage], summaryOpen: false },
                          }))
                        }
                      >
                        مراجعة الإجابات
                      </button>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => startAudioQuizSession(audioStage)}
                      >
                        جولة سمعية جديدة
                      </button>
                      {audioStage < 3 ? (
                        <button
                          type="button"
                          className="btn primary"
                          onClick={() => handleAudioStageChange((audioStage + 1) as WordsStageNumber)}
                        >
                          المرحلة التالية: {WORDS_STAGE_META[(audioStage + 1) as WordsStageNumber].title}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn"
                            onClick={() => handleWordsSubTabChange('extract')}
                          >
                            العودة لاستخراج الحرف
                          </button>
                          <button
                            type="button"
                            className="btn primary"
                            onClick={() => handleTabChange('apply')}
                          >
                            المرحلة التالية: طبّق في القرآن
                          </button>
                        </>
                      )}
                    </div>
                  </motion.div>
                ) : (
                  <>
                    <motion.div variants={staggerItemVariants} className="words-progress-row" id="audio-quiz-progress-row">
                      <button
                        type="button"
                        id="audio-quiz-prev-btn"
                        className="words-step-back-btn"
                        onClick={handleAudioQuizPrev}
                        disabled={audioQuizIdx === 0}
                        aria-label="السؤال السابق"
                        title="السؤال السابق"
                      >
                        <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>السابق</span>
                      </button>
                      <div
                        className="words-progress-pill"
                        aria-live="polite"
                        aria-label={`السؤال ${toArabicDigits(audioQuizIdx + 1)} من ${toArabicDigits(audioQuizSession.length)}`}
                      >
                        <span className="words-progress-count">
                          السؤال {toArabicDigits(audioQuizIdx + 1)} من {toArabicDigits(audioQuizSession.length)}
                        </span>
                      </div>
                    </motion.div>

                    <motion.div variants={staggerItemVariants} className="audio-quiz-stage" id="audio-quiz-stage">
                      <div className="audio-quiz-prompt-card">
                        {(() => {
                          const promptAudioKey = `audio-quiz:prompt:s${audioStage}:${audioQuizIdx}:${currentAudioQuizItem.spokenWord}`;
                          const isPromptLoading =
                            husaryAudioState.activeKey === promptAudioKey && husaryAudioState.status === 'loading';
                          const isPromptPlaying =
                            husaryAudioState.activeKey === promptAudioKey && husaryAudioState.status === 'playing';
                          return (
                            <button
                              type="button"
                              id="audio-quiz-play-btn"
                              className={`word-extract-audio-btn audio-quiz-main-play ${isPromptLoading ? 'is-loading' : ''} ${isPromptPlaying ? 'is-playing' : ''}`}
                              onClick={() => playHusaryWordAudio(currentAudioQuizItem.spokenWord, promptAudioKey)}
                              aria-pressed={isPromptLoading || isPromptPlaying}
                            >
                              {isPromptLoading ? (
                                <Loader2 className="w-5 h-5 animate-spin shrink-0" aria-hidden="true" />
                              ) : (
                                <Volume2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                              )}
                              <span>
                                {isPromptLoading
                                  ? 'جارٍ التحميل...'
                                  : isPromptPlaying
                                  ? 'جارٍ النطق...'
                                  : 'استمع للكلمة'}
                              </span>
                            </button>
                          );
                        })()}
                      </div>

                      <div className="audio-quiz-options" role="group" aria-label="خيارات الكلمة">
                        {currentAudioQuizItem.options.map((opt, optIdx) => {
                          const isSelected = selectedAudioAnswer === opt.word;
                          const isRightChoice = opt.word === currentAudioQuizItem.spokenWord;
                          const isOptionCorrect = isAudioQuizAnswered && isRightChoice;
                          const isOptionWrong = isAudioQuizAnswered && isSelected && !isRightChoice;
                          const replayKey = `audio-quiz:opt:s${audioStage}:${audioQuizIdx}:${opt.word}`;
                          const isOptLoading =
                            husaryAudioState.activeKey === replayKey && husaryAudioState.status === 'loading';
                          const isOptPlaying =
                            husaryAudioState.activeKey === replayKey && husaryAudioState.status === 'playing';

                          return (
                            <div
                              key={`${audioStage}-${audioQuizIdx}-${opt.word}`}
                              id={`audio-choice-${optIdx}`}
                              role="button"
                              tabIndex={0}
                              aria-pressed={isSelected}
                              className={`tile-btn audio-quiz-choice-card ${isOptionCorrect ? 'is-correct' : ''} ${isOptionWrong ? 'is-wrong' : ''} ${isAudioQuizAnswered ? 'is-answered' : ''}`}
                              onClick={() => {
                                if (!isAudioQuizAnswered) {
                                  handleAudioQuizSelect(opt.word);
                                } else {
                                  playHusaryWordAudio(opt.word, replayKey);
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  if (!isAudioQuizAnswered) {
                                    handleAudioQuizSelect(opt.word);
                                  } else {
                                    playHusaryWordAudio(opt.word, replayKey);
                                  }
                                }
                              }}
                            >
                              {isOptionCorrect && (
                                <span className="word-extract-done-badge" aria-label="الإجابة الصحيحة">
                                  <Check className="w-4 h-4" strokeWidth={2.8} />
                                </span>
                              )}
                              {isOptionWrong && (
                                <span className="word-extract-wrong-badge" aria-label="اختيار خاطئ">
                                  <X className="w-4 h-4" strokeWidth={2.8} />
                                </span>
                              )}
                              <span className="audio-quiz-choice-word" dir="rtl">
                                {opt.word}
                              </span>
                              <span
                                className={`audio-quiz-choice-compare ${isAudioQuizAnswered ? '' : 'is-placeholder'}`}
                                aria-hidden={!isAudioQuizAnswered}
                              >
                                {isOptLoading ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                                ) : (
                                  <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                )}
                                <span>
                                  {isOptPlaying ? 'جارٍ النطق...' : 'اسمع للمقارنة'}
                                </span>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </motion.div>

                    <motion.div
                      variants={staggerItemVariants}
                      className="controls-row words-unified-controls"
                      id="audio-quiz-controls"
                    >
                      <button
                        type="button"
                        className="btn"
                        id="audio-quiz-restart"
                        onClick={() => startAudioQuizSession(audioStage)}
                      >
                        جولة جديدة
                      </button>
                      <button
                        type="button"
                        className="btn primary"
                        id="audio-quiz-next"
                        disabled={!isAudioQuizAnswered}
                        onClick={handleAudioQuizNext}
                      >
                        {audioQuizIdx < audioQuizSession.length - 1
                          ? 'السؤال التالي'
                          : audioQuizAnsweredCount === audioQuizSession.length
                          ? 'عرض النتيجة'
                          : 'إكمال الأسئلة'}
                      </button>
                    </motion.div>
                  </>
                )}
              </div>
            </motion.section>
          )}

          {activeTab === 'apply' && (
            <motion.section
              key="apply"
              className="panel active"
              id="panel-apply"
              custom={tabDirection}
              variants={panelVariants}
              initial="enter"
              animate="center"
              exit="exit"
            >
              <div className="card" id="card-level3-apply">
                <svg className="card-level1-deco" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                  <circle cx="100" cy="20" r="52" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" opacity="0.35" />
                  <circle cx="100" cy="20" r="38" stroke="currentColor" strokeWidth="1.2" opacity="0.45" />
                  <circle cx="100" cy="20" r="22" stroke="currentColor" strokeWidth="1" opacity="0.5" />
                  <rect x="76" y="-4" width="48" height="48" rx="6" transform="rotate(45 100 20)" stroke="currentColor" strokeWidth="1" opacity="0.4" />
                  <rect x="76" y="-4" width="48" height="48" rx="6" stroke="currentColor" strokeWidth="1" opacity="0.4" />
                </svg>
                <motion.h2 variants={staggerItemVariants} className="intro-heading">
                  <span className="ih-row">
                    <span className="ih-line"></span>
                    <span className="ih-diamond"></span>
                    <span className="ih-badge badge-quran" aria-hidden="true">
                      <BookOpen className="ih-badge-icon" />
                    </span>
                    <span className="ih-text">طبّق داخل القرآن الكريم</span>
                    <span className="ih-diamond"></span>
                    <span className="ih-line ih-line-r"></span>
                  </span>
                </motion.h2>

                <motion.div variants={staggerItemVariants} className="sub-tabs apply-segmented-group" id="apply-sub-tabs" role="tablist" aria-label="اختر طريقة التطبيق">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeSubTab === 'surah'}
                    id="sub-tab-btn-surah"
                    className={`sub-tab-btn ${activeSubTab === 'surah' ? 'active' : ''}`}
                    onClick={() => setActiveSubTab('surah')}
                  >
                    {activeSubTab === 'surah' && (
                      <motion.span
                        layoutId="applySubTabPill"
                        className="apply-subtab-pill"
                        transition={{ type: 'spring', stiffness: 520, damping: 41, mass: 0.8 }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="apply-subtab-label">المصحف الشريف</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeSubTab === 'free'}
                    id="sub-tab-btn-free"
                    className={`sub-tab-btn ${activeSubTab === 'free' ? 'active' : ''}`}
                    onClick={() => setActiveSubTab('free')}
                  >
                    {activeSubTab === 'free' && (
                      <motion.span
                        layoutId="applySubTabPill"
                        className="apply-subtab-pill"
                        transition={{ type: 'spring', stiffness: 520, damping: 41, mass: 0.8 }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="apply-subtab-label">آية من اختيارك</span>
                  </button>
                </motion.div>

                {activeSubTab === 'surah' && (
                  <MushafProgram
                    variant="embedded"
                    isActive={isActive && currentTopic === 'lathawiya' && activeTab === 'apply' && activeSubTab === 'surah'}
                    initialTajweed={true}
                    practiceConfig={{
                      targetLetters: LATHAWIYA_TARGETS,
                      targetLabel: 'الحروف اللثوية',
                      hitMessage: 'أحسنت! هذا حرف لثوي ✓',
                      missMessage: 'حاول مرة أخرى، هذا ليس حرفًا لثويًا',
                      completeSingleMessage: 'ممتاز! وجدت كل الحروف اللثوية في هذه الصفحة ✓',
                      onPracticeComplete: () => {
                        if (!progress.apply) {
                          setProgress((p) => ({ ...p, apply: true }));
                        }
                      },
                    }}
                    onPlayChime={playChime}
                    onTriggerConfetti={triggerConfetti}
                  />
                )}

                <div className={`sub-panel ${activeSubTab === 'free' ? 'active' : ''}`} id="sub-free">
                  <motion.div variants={staggerItemVariants} className="apply-free-input-wrap">
                    <label className="field-label" htmlFor="free-input">
                      الصق أو اكتب أي آية من القرآن الكريم:
                    </label>
                    <textarea
                      id="free-input"
                      rows={3}
                      value={freeText}
                      onChange={(e) => setFreeText(e.target.value)}
                      placeholder="مثال: وَلَقَدْ يَسَّرْنَا الْقُرْآنَ لِلذِّكْرِ فَهَلْ مِنْ مُدَّكِرٍ"
                    ></textarea>
                  </motion.div>

                  <motion.div variants={staggerItemVariants} className="controls-row" id="free-apply-row">
                    <button
                      type="button"
                      className="btn primary"
                      id="free-apply"
                      onClick={() => {
                        const trimmed = freeText.trim();
                        if (!trimmed) {
                          setFreeStatus({ msg: 'اكتب أو الصق آية أولًا', kind: 'bad' });
                          setAppliedFreeText('');
                          setFreeCorrectSet(new Set());
                          return;
                        }
                        setAppliedFreeText(trimmed);
                        setFreeCorrectSet(new Set());
                        setFreeRevealed(false);
                        setFreeStatus({ msg: '', kind: null });
                      }}
                    >
                      تطبيق
                    </button>
                  </motion.div>

                  {!appliedFreeText && freeStatus.msg && (
                    <motion.div
                      variants={staggerItemVariants}
                      role="status"
                      aria-live="polite"
                      className={`status-line word-extract-feedback ${freeStatus.kind === 'bad' ? 'is-wrong' : 'is-correct-letter'}`}
                      id="free-status"
                    >
                      {freeStatus.kind === 'bad' ? (
                        <X className="w-4 h-4 shrink-0" strokeWidth={2.6} />
                      ) : (
                        <Check className="w-4 h-4 shrink-0" strokeWidth={2.6} />
                      )}
                      <span>{freeStatus.msg}</span>
                    </motion.div>
                  )}

                  {appliedFreeText && (
                    <>
                      <motion.div variants={staggerItemVariants} className="apply-toolbar-row" id="free-toolbar-row">
                        <div className="instruction">
                          اضغط على <span className="apply-instruction-accent">الحروف اللثوية</span> في النص
                        </div>

                        <div
                          className={`counter-pill ${freeTotalTargets > 0 && freeCorrectSet.size === freeTotalTargets ? 'is-complete' : ''}`}
                          id="free-counter"
                          aria-live="polite"
                        >
                          وجدت {toArabicDigits(freeCorrectSet.size)} من {toArabicDigits(freeTotalTargets)}
                        </div>
                      </motion.div>

                      <motion.div
                        variants={staggerItemVariants}
                        className={`quran-frame ${freeTotalTargets > 0 && freeCorrectSet.size === freeTotalTargets ? 'is-solved' : ''}`}
                        id="free-frame"
                      >
                        <svg className="tile-deco-pattern" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                          <circle cx="100" cy="20" r="52" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" opacity="0.35" />
                          <circle cx="100" cy="20" r="38" stroke="currentColor" strokeWidth="1.2" opacity="0.45" />
                          <circle cx="100" cy="20" r="22" stroke="currentColor" strokeWidth="1" opacity="0.5" />
                          <circle cx="100" cy="20" r="8" fill="currentColor" opacity="0.25" />
                          <rect x="76" y="-4" width="48" height="48" rx="6" transform="rotate(45 100 20)" stroke="currentColor" strokeWidth="1" opacity="0.4" />
                          <rect x="76" y="-4" width="48" height="48" rx="6" stroke="currentColor" strokeWidth="1" opacity="0.4" />
                        </svg>
                        <div className="quran-frame-content">
                          <div className="ayah">
                            {freeTokens.map((token, idx) => {
                              if (token.type === 'space') {
                                return <React.Fragment key={idx}> </React.Fragment>;
                              }
                              if (token.type === 'symbol') {
                                return (
                                  <span key={idx} className="mushaf-symbol" aria-hidden="true">
                                    {token.base + token.extra}
                                  </span>
                                );
                              }
                              const isCorrect = freeCorrectSet.has(idx);
                              const isRevealed = freeRevealed && token.isTarget && !isCorrect;
                              const isWrong = freeWrongIdx === idx;

                              return (
                                <span
                                  key={idx}
                                  id={`free-letter-${idx}`}
                                  className={`letter-unit ${isCorrect ? 'correct' : ''} ${isRevealed ? 'revealed' : ''} ${isWrong ? 'wrong' : ''}`}
                                  onClick={() => handleFreeLetterClick(token, idx)}
                                >
                                  {token.base + token.extra}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      </motion.div>

                      {freeStatus.msg && (
                        <motion.div
                          variants={staggerItemVariants}
                          role="status"
                          aria-live="polite"
                          className={`status-line word-extract-feedback ${freeStatus.kind === 'bad' ? 'is-wrong' : 'is-correct-letter'}`}
                          id="free-status"
                        >
                          {freeStatus.kind === 'bad' ? (
                            <X className="w-4 h-4 shrink-0" strokeWidth={2.6} />
                          ) : (
                            <Check className="w-4 h-4 shrink-0" strokeWidth={2.6} />
                          )}
                          <span>{freeStatus.msg}</span>
                        </motion.div>
                      )}

                      <motion.div variants={staggerItemVariants} className="controls-row" id="free-controls">
                        <button
                          type="button"
                          className="btn"
                          id="free-reveal"
                          onClick={() => setFreeRevealed(true)}
                        >
                          إظهار الحل
                        </button>
                      </motion.div>
                    </>
                  )}
                </div>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      )}

      {activeBookletRender && (
        <div ref={bookletHostRef} className="tajweed-bk-export-host" aria-hidden="true">
          <activeBookletRender.Component options={activeBookletRender.options} />
        </div>
      )}
    </>
  );
};

export default TajweedProgram;
