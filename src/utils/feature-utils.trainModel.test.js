import Backend from '../services/backend';
import { trainModel } from './feature-utils';

jest.mock('../services/backend');
// Jest 27 cannot resolve csv-parse's package "exports" ("csv-parse/sync").
jest.mock('csv-parse/sync', () => ({ parse: jest.fn() }), { virtual: true });

describe('feature-utils trainModel', () => {
  it('passes the setup to Backend.trainModel and returns the training ID and steps', async () => {
    Backend.trainModel.mockResolvedValue({
      'training-id': 'tr1',
      'n-steps': 42,
    });
    const studies = [{ id: 's1' }];
    const album = { album_id: 'alb1' };

    const result = await trainModel(
      7,
      5,
      12,
      studies,
      album,
      ['CT'],
      ['GTV'],
      'tok'
    );

    expect(Backend.trainModel).toHaveBeenCalledTimes(1);
    expect(Backend.trainModel).toHaveBeenCalledWith(
      'tok',
      7,
      5,
      12,
      studies,
      album,
      ['CT'],
      ['GTV']
    );
    expect(result).toEqual({ trainingID: 'tr1', nSteps: 42 });
  });

  it('propagates backend errors', async () => {
    Backend.trainModel.mockRejectedValue(new Error('Setup is not locked'));

    await expect(
      trainModel(7, null, 12, [], { album_id: 'a' }, [], [], 'tok')
    ).rejects.toThrow('Setup is not locked');
  });
});
