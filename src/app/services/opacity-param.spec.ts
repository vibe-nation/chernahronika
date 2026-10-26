import { clampDimOpacity, readOpacityParam, writeOpacityParam } from './opacity-param';

const defaults = { idle: 100, selected: 40 };

describe('clampDimOpacity', () => {
  it('rounds to the slider step', () => {
    expect(clampDimOpacity(35)).toBe(40);
    expect(clampDimOpacity(47)).toBe(50);
    expect(clampDimOpacity(93)).toBe(90);
  });

  it('keeps the value inside the slider bounds', () => {
    expect(clampDimOpacity(3)).toBe(10);
    expect(clampDimOpacity(400)).toBe(100);
  });
});

describe('readOpacityParam', () => {
  it('reads the resting value and the lit value', () => {
    expect(readOpacityParam('70-30', defaults)).toEqual({ idle: 70, selected: 30 });
    expect(readOpacityParam('100-10', defaults)).toEqual({ idle: 100, selected: 10 });
  });

  it('brings a hand-edited link onto the slider', () => {
    expect(readOpacityParam('73-500', defaults)).toEqual({ idle: 70, selected: 100 });
  });

  it('falls back when the param is missing or is not a pair', () => {
    expect(readOpacityParam(null, defaults)).toBe(defaults);
    expect(readOpacityParam('', defaults)).toBe(defaults);
    expect(readOpacityParam('70', defaults)).toBe(defaults);
    expect(readOpacityParam('a-b', defaults)).toBe(defaults);
    expect(readOpacityParam('70-30-10', defaults)).toBe(defaults);
  });
});

describe('writeOpacityParam', () => {
  it('writes a pair the way it is read back', () => {
    const written = writeOpacityParam({ idle: 70, selected: 30 }, defaults);
    expect(written).toBe('70-30');
    expect(readOpacityParam(written, defaults)).toEqual({ idle: 70, selected: 30 });
  });

  it('leaves a link at the defaults clean', () => {
    expect(writeOpacityParam({ idle: 100, selected: 40 }, defaults)).toBeNull();
  });

  it('writes both values when only one of them differs', () => {
    expect(writeOpacityParam({ idle: 100, selected: 60 }, defaults)).toBe('100-60');
  });
});
