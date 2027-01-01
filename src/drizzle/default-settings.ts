import { type Settings } from './schema.types';

/** What a new account starts with. */
export const DEFAULT_SETTINGS: Settings = {
  aboutMe: {
    birthday: null,
    gender: null,
    heightCm: null,
    weightKg: null,
    street: null,
    postcode: null,
    town: null,
    work: null,
    food: null,
    description: null,
  },
  targets: {
    kcal: null,
    protein: null,
    carbs: null,
    fat: null,
    waterMl: 2000,
    sportMinutes: 30,
  },
  rhythm: {
    workday: { bed: null, wake: null },
    weekend: { bed: null, wake: null },
    windDown: 30,
    anchors: [],
  },
  week: {
    sports: [
      { name: 'Fresh air', times: 3, minutes: 30 },
      { name: 'Football', times: 1, minutes: 120 },
    ],
    work: { times: 5, minutes: 90 },
    todos: { times: 3, minutes: 30 },
    friends: { times: 3, minutes: 120 },
    free: { times: 3, minutes: 60 },
    unwind: [
      { name: 'Drawing', minutes: 45 },
      { name: 'Playing guitar', minutes: 30 },
      { name: 'Coloring', minutes: 45 },
      { name: 'Playing a game', minutes: 60 },
      { name: 'Watching TV', minutes: 60 },
    ],
  },
  pushes: {
    morning: '08:00',
    food: '12:30',
    lettingGo: '20:30',
    evening: '21:30',
    checkup: true,
  },
  maxTone: 'balanced',
  pauses: [],
  emergencyContacts: [],
  areas: [
    { id: 'care', name: 'Taking care of myself' },
    { id: 'work', name: 'School and work' },
    { id: 'learning', name: 'Learning' },
  ],
  goalText: null,
  garminKeyExpires: null,
  calendars: [],
  calendarBlocks: [],
};
