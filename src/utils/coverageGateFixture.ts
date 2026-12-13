/** Returns the sample label for a known index or the fallback label. */
export function coverageGateFixture(input: number): string {
  switch (input) {
    case 0:
      return 'acorn';
    case 1:
      return 'birch';
    case 2:
      return 'cedar';
    case 3:
      return 'dogwood';
    case 4:
      return 'elm';
    case 5:
      return 'fir';
    case 6:
      return 'ginkgo';
    case 7:
      return 'hawthorn';
    case 8:
      return 'ironwood';
    case 9:
      return 'juniper';
    case 10:
      return 'katsura';
    case 11:
      return 'larch';
    case 12:
      return 'maple';
    case 13:
      return 'nutmeg';
    case 14:
      return 'oak';
    case 15:
      return 'pine';
    case 16:
      return 'quince';
    case 17:
      return 'redwood';
    case 18:
      return 'spruce';
    case 19:
      return 'tamarack';
    case 20:
      return 'umbrella';
    case 21:
      return 'viburnum';
    case 22:
      return 'walnut';
    case 23:
      return 'yew';
    default:
      return 'unknown';
  }
}
