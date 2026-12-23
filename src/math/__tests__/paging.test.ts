import { describe, expect, it } from '@jest/globals';

import { selectPage, visiblePages } from '../paging';

const pageSize = 400;
const base = {
  page: 2,
  pageSize,
  first: 0,
  last: 4,
  velocity: 0,
  offset: 2 * pageSize,
};

describe('selectPage', () => {
  it('stays when the page was not dragged', () => {
    expect(selectPage({ ...base, velocity: 3000 })).toBe(2);
  });

  it('settles on the nearest page after a slow drag', () => {
    expect(selectPage({ ...base, offset: 800 + 150 })).toBe(2);
    expect(selectPage({ ...base, offset: 800 + 250 })).toBe(3);
    expect(selectPage({ ...base, offset: 800 - 250 })).toBe(1);
  });

  it('turns the page on a short, quick swipe', () => {
    expect(selectPage({ ...base, offset: 800 + 120, velocity: 1000 })).toBe(3);
    expect(selectPage({ ...base, offset: 800 - 120, velocity: -1000 })).toBe(1);
  });

  it('moves at most one page however hard the fling', () => {
    expect(selectPage({ ...base, offset: 800 + 390, velocity: 20000 })).toBe(3);
    expect(selectPage({ ...base, offset: 800 - 390, velocity: -20000 })).toBe(
      1
    );
  });

  it('does not fling past the current page against the drag', () => {
    expect(selectPage({ ...base, offset: 800 + 100, velocity: -3000 })).toBe(2);
    expect(selectPage({ ...base, offset: 800 - 100, velocity: 3000 })).toBe(2);
  });

  it('stays within the first and last page', () => {
    expect(
      selectPage({ ...base, page: 0, offset: -100, velocity: -3000 })
    ).toBe(0);
    expect(selectPage({ ...base, page: 4, offset: 1700, velocity: 3000 })).toBe(
      4
    );
  });

  it('ignores velocity when the projection is zero', () => {
    expect(
      selectPage({ ...base, offset: 800 + 120, velocity: 1000, projection: 0 })
    ).toBe(2);
  });

  it('stays on the page before the gallery has a size', () => {
    expect(selectPage({ ...base, pageSize: 0 })).toBe(2);
  });

  it('works on pages before zero', () => {
    const before = { ...base, page: -3, first: -4, last: -1 };

    expect(selectPage({ ...before, offset: -1200 - 250 })).toBe(-4);
    expect(selectPage({ ...before, offset: -1200 + 250 })).toBe(-2);
  });

  describe('when the drag caught a slide on its way to the page', () => {
    const caught = { ...base, start: 800 - 60 };

    it('goes on to the next page when flung the same way', () => {
      expect(selectPage({ ...caught, offset: 800 - 20, velocity: 1500 })).toBe(
        3
      );
    });

    it('counts a quick swipe from the page the slide was going to', () => {
      const early = { ...base, start: 800 - 200 };

      expect(selectPage({ ...early, offset: 800 - 100, velocity: 1000 })).toBe(
        3
      );
      expect(selectPage({ ...early, offset: 800 - 100, velocity: 100 })).toBe(
        2
      );
    });

    it('goes back when flung back', () => {
      expect(
        selectPage({ ...caught, offset: 800 - 100, velocity: -1500 })
      ).toBe(1);
    });

    it('stays when flung against the drag', () => {
      expect(selectPage({ ...caught, offset: 800 - 20, velocity: -3000 })).toBe(
        2
      );
    });
  });
});

describe('visiblePages', () => {
  it('is the page itself at rest', () => {
    expect(visiblePages(3 * pageSize, pageSize)).toEqual({ first: 3, last: 3 });
    // A stride that does not divide evenly.
    const stride = 402 + 16 / 3;
    expect(visiblePages(7 * stride, stride)).toEqual({ first: 7, last: 7 });
    expect(visiblePages(-7 * stride, stride)).toEqual({ first: -7, last: -7 });
  });

  it('is both pages between two', () => {
    expect(visiblePages(3.1 * pageSize, pageSize)).toEqual({
      first: 3,
      last: 4,
    });
    expect(visiblePages(-1.1 * pageSize, pageSize)).toEqual({
      first: -2,
      last: -1,
    });
  });
});
