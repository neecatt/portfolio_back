import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateEducationDto } from './create-education.dto';

const base = {
  title: 'M.Sc. Artificial Intelligence',
  description: 'Focus on speech and language',
  dateStarted: '2023-10-01',
  school: 'Example University',
  location: 'Example City',
  current: true,
};

const errorFields = async (
  body: Record<string, unknown>,
): Promise<string[]> => {
  const errors = await validate(plainToInstance(CreateEducationDto, body));
  return errors.map((error) => error.property);
};

describe('CreateEducationDto', () => {
  it('accepts ongoing studies without an end date', async () => {
    expect(await errorFields(base)).toEqual([]);
    expect(await errorFields({ ...base, dateEnded: null })).toEqual([]);
  });

  it('accepts an ISO end date', async () => {
    expect(await errorFields({ ...base, dateEnded: '2025-09-30' })).toEqual([]);
  });

  it('rejects bad dates, types and empty names', async () => {
    expect(
      await errorFields({
        ...base,
        dateStarted: 'last autumn',
        current: 'yes',
        school: '',
      }),
    ).toEqual(expect.arrayContaining(['dateStarted', 'current', 'school']));
  });
});
