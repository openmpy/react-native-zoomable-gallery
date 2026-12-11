import { describe, expect, it } from '@jest/globals';

import { selectPage } from '../paging';

const pageSize = 400;
const base = {
  index: 2,
  pageSize,
  count: 5,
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
      selectPage({ ...base, index: 0, offset: -100, velocity: -3000 })
    ).toBe(0);
    expect(
      selectPage({ ...base, index: 4, offset: 1700, velocity: 3000 })
    ).toBe(4);
  });

  it('ignores velocity when the projection is zero', () => {
    expect(
      selectPage({ ...base, offset: 800 + 120, velocity: 1000, projection: 0 })
    ).toBe(2);
  });

  it('returns the first page for an empty gallery', () => {
    expect(selectPage({ ...base, count: 0 })).toBe(0);
    expect(selectPage({ ...base, pageSize: 0 })).toBe(0);
  });
});
