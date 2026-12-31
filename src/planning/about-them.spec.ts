import { DEFAULT_SETTINGS } from '../drizzle/default-settings';
import { aboutThem } from './about-them';

const { aboutMe: nothing } = DEFAULT_SETTINGS;

describe('aboutThem', () => {
  it('gives the age, also just before and on the birthday', () => {
    const born = { ...nothing, birthday: '2000-03-12' };
    expect(aboutThem(born, '2027-03-11').age).toBe(26);
    expect(aboutThem(born, '2027-03-12')).toEqual({
      age: 27,
      birthday: '12 Mar',
    });
  });

  it('gives the town, but not the rest of the address', () => {
    const home = {
      ...nothing,
      street: 'Example Street 1',
      postcode: '1000',
      town: 'Brussels',
    };
    expect(aboutThem(home, '2027-03-12')).toEqual({ livesIn: 'Brussels' });
  });

  it('leaves out what is not filled in', () => {
    expect(aboutThem(nothing, '2027-03-12')).toEqual({});
    expect(
      aboutThem({ ...nothing, work: 'Student', food: '' }, '2027-03-12'),
    ).toEqual({ workOrStudy: 'Student' });
  });
});
