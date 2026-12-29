/** The element that the page has to have: without it, better to know which one than to fail later. */
export function find<T extends Element>(selector: string, type: new () => T, from: ParentNode = document): T {
  const element = from.querySelector(selector);
  if (!(element instanceof type)) throw new Error(`The page has no ${selector}`);
  return element;
}
