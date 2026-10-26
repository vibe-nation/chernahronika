import { sincePreviousEvent } from './event-categories';

describe('sincePreviousEvent', () => {
  const events = [
    { date: '1989-11-10' },
    { date: '2000-01-01', category: 'attempt' as const },
    { date: '2000-02-04', category: 'murder' as const },
    { date: '2000-02-04', category: 'accident' as const },
    { date: '2001-02-05', category: 'murder' as const },
  ];

  it('names the previous event by its own category', () => {
    expect(sincePreviousEvent(events[2], events)).toBe('1 месец и 3 дни от предишния опит за убийство');
  });

  it('joins the last part with „и“ and skips a same-day event', () => {
    expect(sincePreviousEvent(events[3], events)).toBe('1 месец и 3 дни от предишния опит за убийство');
    expect(sincePreviousEvent(events[4], events)).toBe('1 година и 1 ден от предишното убийство');
  });

  it('is null for the first categorised event and for an uncategorised one', () => {
    expect(sincePreviousEvent(events[1], events)).toBeNull();
    expect(sincePreviousEvent(events[0], events)).toBeNull();
  });
});
