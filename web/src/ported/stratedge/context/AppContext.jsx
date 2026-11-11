import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { roadmapData } from '../data/roadmap';
import { getLevelInfo } from '../data/levels';
import { WEIGHT_GOAL } from '../data/meals';

const AppContext = createContext(null);

const DEFAULT_STATE = {
  startDate: null,
  streak: 0,
  lastActiveDate: null,
  xp: 0,
  level: 1,
  gamesPlayedToday: 0,
  gamesPlayedTotal: 0,
  roadmapChecked: {},
  routineChecked: {},
  mealChecked: {},
  gameHistory: [],
  estimationHistory: [],
  promptHistory: [],
  dailyChallengeCompleted: {},
  personalBests: {
    caseFramework: { accuracy: 0, avgTime: null },
    estimation: { accuracy: 0, attempts: 0 },
    prompt: { avgScore: 0 },
    puzzle: { solved: 0 },
  },
  onboardingComplete: false,
  achievements: [],
  streakShields: 0,
  completedResources: [],
  voyageChapters: {},
  xpLog: [],
  lastWelcomeBackShown: null,
  tennisDays: [],
  routineSettings: {
    wakeTime: '08:00',
    sleepTime: '00:00',
    tennisStart: '18:00',
    tennisEnd: '20:00',
  },
  routineOff: {},   // { [dateKey]: true } — emergency day-off
  manualLog: {},    // { [dateKey]: [{ id, text, ts }] } — free-form progress on off days
  weightLog: {},    // { [dateKey]: kg }
  proteinLog: {},   // { [dateKey]: grams actually consumed }
  weightSeeded: false,
};

export function AppProvider({ children }) {
  const [state, setState] = useState(() => {
    try {
      const saved = localStorage.getItem('stratedge_state');
      return saved ? { ...DEFAULT_STATE, ...JSON.parse(saved) } : DEFAULT_STATE;
    } catch {
      return DEFAULT_STATE;
    }
  });

  useEffect(() => {
    localStorage.setItem('stratedge_state', JSON.stringify(state));
  }, [state]);

  // Seed a starting weight anchor (once) so the trend chart has a baseline.
  useEffect(() => {
    setState(prev => {
      if (prev.weightSeeded) return prev;
      if (Object.keys(prev.weightLog || {}).length > 0) return { ...prev, weightSeeded: true };
      const key = new Date().toISOString().slice(0, 10);
      return { ...prev, weightLog: { ...prev.weightLog, [key]: WEIGHT_GOAL.startKg }, weightSeeded: true };
    });
  }, []);

  // Check and update streak
  useEffect(() => {
    const today = new Date().toDateString();
    if (state.lastActiveDate !== today) {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = yesterday.toDateString();

      setState(prev => {
        const shouldResetStreak = prev.lastActiveDate !== yesterdayStr && prev.lastActiveDate !== null;
        if (shouldResetStreak && prev.streakShields > 0) {
          // Use a shield
          return {
            ...prev,
            gamesPlayedToday: 0,
            streakShields: prev.streakShields - 1,
            // streak preserved
          };
        }
        return {
          ...prev,
          gamesPlayedToday: 0,
          streak: prev.lastActiveDate === yesterdayStr ? prev.streak : 0,
        };
      });
    }
  }, []);

  const setStartDate = useCallback((date) => {
    setState(prev => ({ ...prev, startDate: date }));
  }, []);

  const addXP = useCallback((amount) => {
    const today = new Date().toDateString();
    setState(prev => ({
      ...prev,
      xp: prev.xp + amount,
      lastActiveDate: today,
      gamesPlayedToday: prev.lastActiveDate === today ? prev.gamesPlayedToday + 1 : 1,
      gamesPlayedTotal: prev.gamesPlayedTotal + 1,
    }));
  }, []);

  const recordGameResult = useCallback((gameType, result) => {
    const today = new Date().toDateString();
    const entry = { ...result, date: today, timestamp: Date.now() };

    setState(prev => {
      const newHistory = [...(prev.gameHistory || []).slice(-99), entry];
      const lastActive = prev.lastActiveDate;

      // Update streak
      let newStreak = prev.streak;
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = yesterday.toDateString();

      if (lastActive !== today) {
        if (lastActive === yesterdayStr) {
          newStreak = prev.streak + 1;
        } else if (!lastActive) {
          newStreak = 1;
        }
      }

      return {
        ...prev,
        gameHistory: newHistory,
        lastActiveDate: today,
        streak: newStreak,
        gamesPlayedTotal: prev.gamesPlayedTotal + 1,
        gamesPlayedToday: lastActive === today ? prev.gamesPlayedToday + 1 : 1,
      };
    });
  }, []);

  const toggleRoadmapTask = useCallback((taskId) => {
    setState(prev => ({
      ...prev,
      roadmapChecked: {
        ...prev.roadmapChecked,
        [taskId]: !prev.roadmapChecked[taskId]
      }
    }));
  }, []);

  const toggleRoutineItem = useCallback((itemId) => {
    const today = new Date().toDateString();
    setState(prev => {
      const key = `${today}_${itemId}`;
      const wasChecked = prev.routineChecked[key];

      // Update streak if completing first routine item today
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = yesterday.toDateString();
      let newStreak = prev.streak;

      if (!wasChecked && prev.lastActiveDate !== today) {
        if (prev.lastActiveDate === yesterdayStr) {
          newStreak = prev.streak + 1;
        } else {
          newStreak = 1;
        }
      }

      return {
        ...prev,
        routineChecked: { ...prev.routineChecked, [key]: !wasChecked },
        lastActiveDate: today,
        streak: newStreak,
      };
    });
  }, []);

  const isRoutineItemChecked = useCallback((itemId) => {
    const today = new Date().toDateString();
    return !!state.routineChecked[`${today}_${itemId}`];
  }, [state.routineChecked]);

  const markDailyChallengeComplete = useCallback((gameType) => {
    const today = new Date().toDateString();
    setState(prev => ({
      ...prev,
      dailyChallengeCompleted: {
        ...prev.dailyChallengeCompleted,
        [`${today}_${gameType}`]: true
      }
    }));
  }, []);

  const isDailyChallengeComplete = useCallback((gameType) => {
    const today = new Date().toDateString();
    return !!state.dailyChallengeCompleted[`${today}_${gameType}`];
  }, [state.dailyChallengeCompleted]);

  const getDayNumber = useCallback(() => {
    if (!state.startDate) return null;
    const start = new Date(state.startDate);
    const today = new Date();
    const diff = Math.floor((today - start) / (1000 * 60 * 60 * 24)) + 1;
    return Math.max(1, Math.min(90, diff));
  }, [state.startDate]);

  const getPhase = useCallback(() => {
    const day = getDayNumber();
    if (!day) return null;
    if (day <= 30) return 1;
    if (day <= 60) return 2;
    return 3;
  }, [getDayNumber]);

  const getRoadmapProgress = useCallback(() => {
    let total = 0, completed = 0;
    roadmapData.phases.forEach(phase => {
      phase.weeks.forEach(week => {
        week.tasks.forEach(task => {
          total++;
          if (state.roadmapChecked[task.id]) completed++;
        });
      });
      phase.ongoing.forEach(task => {
        total++;
        if (state.roadmapChecked[task.id]) completed++;
      });
    });
    return { total, completed, pct: total ? Math.round((completed / total) * 100) : 0 };
  }, [state.roadmapChecked]);

  const unlockAchievement = useCallback((achievementId) => {
    setState(prev => {
      if (prev.achievements.includes(achievementId)) return prev;
      return { ...prev, achievements: [...prev.achievements, achievementId] };
    });
  }, []);

  const addStreakShield = useCallback(() => {
    setState(prev => ({ ...prev, streakShields: prev.streakShields + 1 }));
  }, []);

  const toggleCompletedResource = useCallback((resourceId) => {
    setState(prev => {
      const arr = prev.completedResources || [];
      return {
        ...prev,
        completedResources: arr.includes(resourceId)
          ? arr.filter(id => id !== resourceId)
          : [...arr, resourceId]
      };
    });
  }, []);

  const saveVoyageChapter = useCallback((dayNumber, chapterData) => {
    setState(prev => ({
      ...prev,
      voyageChapters: { ...prev.voyageChapters, [dayNumber]: chapterData }
    }));
  }, []);

  const toggleMealItem = useCallback((mealId) => {
    const today = new Date().toDateString();
    setState(prev => {
      const key = `${today}_${mealId}`;
      return {
        ...prev,
        mealChecked: { ...prev.mealChecked, [key]: !prev.mealChecked?.[key] },
      };
    });
  }, []);

  const isMealItemChecked = useCallback((mealId) => {
    const today = new Date().toDateString();
    return !!state.mealChecked?.[`${today}_${mealId}`];
  }, [state.mealChecked]);

  const toggleTennisDay = useCallback((dateStr) => {
    setState(prev => {
      const days = prev.tennisDays || [];
      return {
        ...prev,
        tennisDays: days.includes(dateStr)
          ? days.filter(d => d !== dateStr)
          : [...days, dateStr],
      };
    });
  }, []);

  const isTennisDay = useCallback((dateStr) => {
    return (state.tennisDays || []).includes(dateStr);
  }, [state.tennisDays]);

  const updateRoutineSettings = useCallback((patch) => {
    setState(prev => ({
      ...prev,
      routineSettings: { ...prev.routineSettings, ...patch },
    }));
  }, []);

  const toggleRoutineOff = useCallback((dateKey) => {
    setState(prev => ({
      ...prev,
      routineOff: { ...prev.routineOff, [dateKey]: !prev.routineOff?.[dateKey] },
    }));
  }, []);

  const isRoutineOff = useCallback((dateKey) => {
    return !!state.routineOff?.[dateKey];
  }, [state.routineOff]);

  const addManualLogItem = useCallback((dateKey, text) => {
    if (!text || !text.trim()) return;
    const today = new Date().toDateString();
    setState(prev => {
      const list = prev.manualLog?.[dateKey] || [];
      return {
        ...prev,
        manualLog: { ...prev.manualLog, [dateKey]: [...list, { id: `m_${Date.now()}`, text: text.trim(), ts: Date.now() }] },
        lastActiveDate: today,
      };
    });
  }, []);

  const removeManualLogItem = useCallback((dateKey, id) => {
    setState(prev => {
      const list = (prev.manualLog?.[dateKey] || []).filter(i => i.id !== id);
      return { ...prev, manualLog: { ...prev.manualLog, [dateKey]: list } };
    });
  }, []);

  const setDailyMetric = useCallback((logKey, dateKey, value) => {
    setState(prev => {
      const log = { ...(prev[logKey] || {}) };
      if (value === null || value === '' || Number.isNaN(value)) delete log[dateKey];
      else log[dateKey] = value;
      return { ...prev, [logKey]: log };
    });
  }, []);

  const setDailyWeight = useCallback((dateKey, kg) => setDailyMetric('weightLog', dateKey, kg), [setDailyMetric]);
  const setDailyProtein = useCallback((dateKey, g) => setDailyMetric('proteinLog', dateKey, g), [setDailyMetric]);

  const levelInfo = getLevelInfo(state.xp);

  return (
    <AppContext.Provider value={{
      state,
      setState,
      setStartDate,
      addXP,
      recordGameResult,
      toggleRoadmapTask,
      toggleRoutineItem,
      isRoutineItemChecked,
      markDailyChallengeComplete,
      isDailyChallengeComplete,
      getDayNumber,
      getPhase,
      getRoadmapProgress,
      levelInfo,
      unlockAchievement,
      addStreakShield,
      toggleCompletedResource,
      saveVoyageChapter,
      toggleMealItem,
      isMealItemChecked,
      toggleTennisDay,
      isTennisDay,
      updateRoutineSettings,
      toggleRoutineOff,
      isRoutineOff,
      addManualLogItem,
      removeManualLogItem,
      setDailyWeight,
      setDailyProtein,
    }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
