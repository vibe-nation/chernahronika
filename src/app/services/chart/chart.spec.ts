import { ROLES_MAX_VISIBLE_ROWS, ROLES_SLIDER_ID, rolesWindowStart, timeline } from './chart';

const SPAN = ROLES_MAX_VISIBLE_ROWS - 1;

describe('rolesWindowStart', () => {
  it('keeps the window where it is while the lane is inside it', () => {
    expect(rolesWindowStart(12, 10, 100)).toBe(10);
    expect(rolesWindowStart(10 + SPAN, 10, 100)).toBe(10);
    expect(rolesWindowStart(null, 10, 100)).toBe(10);
  });

  it('lands a lane above the window at its top and one below at its bottom', () => {
    expect(rolesWindowStart(3, 10, 100)).toBe(3);
    expect(rolesWindowStart(10 + SPAN + 5, 10, 100)).toBe(10 + 5);
  });

  it('clamps to the rows there are, and to zero when they all fit', () => {
    expect(rolesWindowStart(null, 80, 60)).toBe(60 - 1 - SPAN);
    expect(rolesWindowStart(59, 0, 60)).toBe(60 - 1 - SPAN);
    expect(rolesWindowStart(null, 7, ROLES_MAX_VISIBLE_ROWS)).toBe(0);
    expect(rolesWindowStart(5, 3, 20)).toBe(0);
  });
});

describe('timeline', () => {
  const rows = (count: number) => ({ labels: Array.from({ length: count }, (_, i) => `Ред ${i}`), isGroupStart: Array(count).fill(true) });

  it('opens the roles slider on the window it is given, so a rebuild keeps the reader’s place', () => {
    const option = timeline([], rows(60), 6, true, 95, 100, 10);
    const slider = option.dataZoom.find((dz: any) => dz.id === ROLES_SLIDER_ID);

    expect(slider.startValue).toBe(10);
    expect(slider.endValue).toBe(10 + SPAN);
  });

  it('adds no slider while the rows fit', () => {
    const option = timeline([], rows(ROLES_MAX_VISIBLE_ROWS), 6, true, 95, 100, 10);

    expect(option.dataZoom.some((dz: any) => dz.id === ROLES_SLIDER_ID)).toBeFalse();
  });

  it('starts the time axis where it is told, so the data decides how far back the chart reaches', () => {
    const option = timeline([], rows(5), 6, true, 0, 100, 0, '1875-01-01');

    expect(option.xAxis[0].min).toBe('1875-01-01');
  });
});
