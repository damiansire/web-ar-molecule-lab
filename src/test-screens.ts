/**
 * Window sizes that the tests of the game screen go through, in CSS pixels: phones upright
 * and on their side, tablets, laptops and an ultrawide.
 */
export const SCREENS = [
  [360, 780], [412, 839], [839, 412], [768, 1024], [1024, 768], [1663, 875], [3396, 1355],
  // The same phones with the bars of the browser, and other sizes a window can have.
  [320, 568], [360, 560], [360, 640], [412, 720], [568, 320], [667, 375], [720, 330], [915, 412],
  [500, 500], [600, 960], [620, 550], [680, 560], [900, 900], [1280, 720], [1366, 650], [1663, 400], [1920, 1080],
  // A phone with its screen split in two.
  [360, 363], [363, 360], [412, 380], [412, 420], [320, 325], [280, 285],
] as const;
