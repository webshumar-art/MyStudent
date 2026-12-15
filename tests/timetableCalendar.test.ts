import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getAlternatingWeekForDate,
  getClassesForDate,
  getIsoWeekday,
} from '../src/lib/timetableUtils.ts';
import type { ScheduleEntry } from '../src/types/mystudent.ts';

test('1. getIsoWeekday converts YYYY-MM-DD dates to Mon=1 .. Sun=7', () => {
  assert.equal(getIsoWeekday('2026-01-05'), 1); // Monday
  assert.equal(getIsoWeekday('2026-01-07'), 3); // Wednesday
  assert.equal(getIsoWeekday('2026-01-11'), 7); // Sunday
  assert.equal(getIsoWeekday('invalid'), null);
});

test('2. getAlternatingWeekForDate alternates Week A and Week B cleanly across weeks', () => {
  const anchor = '2026-01-05';
  assert.equal(getAlternatingWeekForDate('2026-01-05', anchor), 'A');
  assert.equal(getAlternatingWeekForDate('2026-01-09', anchor), 'A');
  assert.equal(getAlternatingWeekForDate('2026-01-12', anchor), 'B');
  assert.equal(getAlternatingWeekForDate('2026-01-19', anchor), 'A');
});

test('3. getClassesForDate excludes BREAK blocks and filters by weekday + Week A/B pattern', () => {
  const entries: ScheduleEntry[] = [
    {
      id: '1',
      dayOfWeek: 1,
      startTime: '08:30',
      endTime: '09:30',
      entryType: 'CLASS',
      weekPattern: 'ALL',
      subjectName: 'Matemáticas',
      subjectId: 'subj-math',
      classroom: '201',
      teacher: '',
      color: '#2563EB',
      notes: '',
    },
    {
      id: '2',
      dayOfWeek: 1,
      startTime: '09:30',
      endTime: '10:00',
      entryType: 'BREAK',
      weekPattern: 'ALL',
      subjectName: 'Recreo',
      subjectId: null,
      classroom: '',
      teacher: '',
      color: '#64748B',
      notes: '',
    },
    {
      id: '3',
      dayOfWeek: 1,
      startTime: '10:00',
      endTime: '11:00',
      entryType: 'CLASS',
      weekPattern: 'A',
      subjectName: 'Física Lab (Semana A)',
      subjectId: 'subj-phys',
      classroom: 'Lab 1',
      teacher: '',
      color: '#0F766E',
      notes: '',
    },
    {
      id: '4',
      dayOfWeek: 1,
      startTime: '10:00',
      endTime: '11:00',
      entryType: 'CLASS',
      weekPattern: 'B',
      subjectName: 'Química Lab (Semana B)',
      subjectId: 'subj-chem',
      classroom: 'Lab 2',
      teacher: '',
      color: '#7C3AED',
      notes: '',
    },
  ];

  // Week A Monday -> Math + Physics Lab, NEVER Recreo or Chemistry Lab
  const weekAClasses = getClassesForDate({
    entries,
    dateStr: '2026-01-05',
    alternatingEnabled: true,
    weekAStart: '2026-01-05',
  });
  assert.deepEqual(
    weekAClasses.map((c) => c.subjectName),
    ['Matemáticas', 'Física Lab (Semana A)']
  );

  // Week B Monday -> Math + Chemistry Lab
  const weekBClasses = getClassesForDate({
    entries,
    dateStr: '2026-01-12',
    alternatingEnabled: true,
    weekAStart: '2026-01-05',
  });
  assert.deepEqual(
    weekBClasses.map((c) => c.subjectName),
    ['Matemáticas', 'Química Lab (Semana B)']
  );
});
