import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

vi.mock('../../db/queries', () => ({
  fetchRecentGalaxyEvents: vi.fn(),
}));

import { fetchRecentGalaxyEvents } from '../../db/queries';
import { createEventsRouter } from './events';

const db = {} as any;

function buildApp() {
  const app = express();
  app.use('/events', createEventsRouter(db));
  app.use((err: any, _req: any, res: any, _next: any) => {
    res.status(err.statusCode ?? 500).json({ error: err.message });
  });
  return app;
}

beforeEach(() => {
  vi.mocked(fetchRecentGalaxyEvents).mockReset();
});

describe('GET /events', () => {
  it('returns an empty list with default pagination when there are no events', async () => {
    vi.mocked(fetchRecentGalaxyEvents).mockResolvedValue([]);

    const res = await request(buildApp()).get('/events');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ events: [], limit: 20, offset: 0 });
    expect(fetchRecentGalaxyEvents).toHaveBeenCalledWith(db, 20, 0);
  });

  it('returns recent events with the default pagination applied', async () => {
    const events = [{ id: 1, type: 'mine', player: 'GA' }];
    vi.mocked(fetchRecentGalaxyEvents).mockResolvedValue(events);

    const res = await request(buildApp()).get('/events');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ events, limit: 20, offset: 0 });
  });

  it('passes custom limit and offset query params to the query', async () => {
    vi.mocked(fetchRecentGalaxyEvents).mockResolvedValue([]);

    const res = await request(buildApp()).get('/events?limit=5&offset=10');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ events: [], limit: 5, offset: 10 });
    expect(fetchRecentGalaxyEvents).toHaveBeenCalledWith(db, 5, 10);
  });

  it('caps limit at 100', async () => {
    vi.mocked(fetchRecentGalaxyEvents).mockResolvedValue([]);

    const res = await request(buildApp()).get('/events?limit=500');

    expect(res.body.limit).toBe(100);
    expect(fetchRecentGalaxyEvents).toHaveBeenCalledWith(db, 100, 0);
  });

  it('falls back to defaults for non-numeric pagination params', async () => {
    vi.mocked(fetchRecentGalaxyEvents).mockResolvedValue([]);

    const res = await request(buildApp()).get('/events?limit=abc&offset=xyz');

    expect(res.body).toEqual({ events: [], limit: 20, offset: 0 });
    expect(fetchRecentGalaxyEvents).toHaveBeenCalledWith(db, 20, 0);
  });

  it('forwards database errors to the error handler', async () => {
    vi.mocked(fetchRecentGalaxyEvents).mockRejectedValue(
      Object.assign(new Error('db down'), { statusCode: 503 })
    );

    const res = await request(buildApp()).get('/events');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: 'db down' });
  });
});
