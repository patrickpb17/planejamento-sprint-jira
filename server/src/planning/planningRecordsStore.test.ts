import { describe, expect, test } from 'vitest';
import type { JsonFileStore } from '../storage/jsonFileStore.js';
import { createPlanningRecord, deletePlanningRecord, readPlanningRecords, updatePlanningRecord } from './planningRecordsStore.js';

function fakeStore(): JsonFileStore {
  const files = new Map<string, unknown>();
  return {
    read: async (name, fallback) => (files.has(name) ? (files.get(name) as never) : fallback),
    update: async (name, fallback, mutate) => {
      const current = files.has(name) ? files.get(name) : fallback;
      const next = mutate(current as never);
      files.set(name, next);
      return next as never;
    },
  };
}

describe('planningRecordsStore', () => {
  test('starts empty', async () => {
    expect(await readPlanningRecords(fakeStore())).toEqual({});
  });

  test('creates a record with a generated id and createdAt, and it shows up on read', async () => {
    const store = fakeStore();
    const record = await createPlanningRecord(store, { name: 'Sprint 12', date: '2026-12-01', sprintIds: ['1', '2'] });

    expect(record.id).toBeTruthy();
    expect(record.createdAt).toBeTruthy();
    expect(record.name).toBe('Sprint 12');
    expect(record.date).toBe('2026-12-01');
    expect(record.sprintIds).toEqual(['1', '2']);

    expect(await readPlanningRecords(store)).toEqual({ [record.id]: record });
  });

  test('creating more than one record keeps both', async () => {
    const store = fakeStore();
    const a = await createPlanningRecord(store, { name: 'A', date: '2026-12-01', sprintIds: ['1'] });
    const b = await createPlanningRecord(store, { name: 'B', date: '2026-12-02', sprintIds: ['2'] });

    const records = await readPlanningRecords(store);
    expect(Object.keys(records).sort()).toEqual([a.id, b.id].sort());
  });

  test('deletes a record by id, leaving the others untouched', async () => {
    const store = fakeStore();
    const a = await createPlanningRecord(store, { name: 'A', date: '2026-12-01', sprintIds: ['1'] });
    const b = await createPlanningRecord(store, { name: 'B', date: '2026-12-02', sprintIds: ['2'] });

    await deletePlanningRecord(store, a.id);

    expect(await readPlanningRecords(store)).toEqual({ [b.id]: b });
  });

  test('deleting an id that does not exist is a no-op', async () => {
    const store = fakeStore();
    const a = await createPlanningRecord(store, { name: 'A', date: '2026-12-01', sprintIds: ['1'] });

    await deletePlanningRecord(store, 'nao-existe');

    expect(await readPlanningRecords(store)).toEqual({ [a.id]: a });
  });

  test('renames a record, keeping its other fields untouched', async () => {
    const store = fakeStore();
    const a = await createPlanningRecord(store, { name: 'A', date: '2026-12-01', sprintIds: ['1'] });

    const updated = await updatePlanningRecord(store, a.id, { name: 'A renomeado' });

    expect(updated).toEqual({ ...a, name: 'A renomeado' });
    expect(await readPlanningRecords(store)).toEqual({ [a.id]: updated });
  });

  test('adds sprintIds to a record, keeping its other fields untouched', async () => {
    const store = fakeStore();
    const a = await createPlanningRecord(store, { name: 'A', date: '2026-12-01', sprintIds: ['1'] });

    const updated = await updatePlanningRecord(store, a.id, { sprintIds: ['1', '2'] });

    expect(updated).toEqual({ ...a, sprintIds: ['1', '2'] });
    expect(await readPlanningRecords(store)).toEqual({ [a.id]: updated });
  });

  test('updating an id that does not exist returns null and creates nothing', async () => {
    const store = fakeStore();

    const updated = await updatePlanningRecord(store, 'nao-existe', { name: 'Novo nome' });

    expect(updated).toBeNull();
    expect(await readPlanningRecords(store)).toEqual({});
  });
});
