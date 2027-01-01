import { keyNotice } from './garmin-key';

const at = (day: string) => keyNotice('2028-01-01', day);

describe('keyNotice', () => {
  it('says nothing without a date or long before', () => {
    expect(keyNotice(null, '2027-12-31')).toBeNull();
    expect(at('2027-12-01')).toBeNull();
  });

  it.each([
    ['2027-12-02', '30', 'in 30 days'],
    ['2027-12-10', '30', 'in 22 days'],
    ['2027-12-18', '14', 'in 14 days'],
    ['2027-12-25', '7', 'in 7 days'],
    ['2027-12-29', '3', 'in 3 days'],
    ['2027-12-30', '2', 'in 2 days'],
    ['2027-12-31', '1', 'tomorrow'],
    ['2028-01-01', '0', 'today'],
  ])('on %s: warning %s, %s', (day, stage, when) =>
    expect(at(day)).toMatchObject({
      stage,
      title: `Your Garmin key expires ${when}`,
    }),
  );

  it('says it once it has expired', () => {
    expect(at('2028-01-02')?.stage).toBe('expired');
    expect(at('2028-03-01')?.stage).toBe('expired');
  });
});
