import type { Object3D } from 'three';

/** Objects that are drawn some frames and others not: they are hidden, never made again. */
export class Pool<T extends Object3D> {
  private readonly make: () => T;
  private readonly parent: Object3D;
  private readonly items: T[] = [];
  private used = 0;

  constructor(parent: Object3D, make: () => T) {
    this.parent = parent;
    this.make = make;
  }

  next(): T {
    let item = this.items[this.used];
    if (!item) {
      item = this.make();
      this.items.push(item);
      this.parent.add(item);
    }
    item.visible = true;
    this.used++;
    return item;
  }

  /** Hides the ones nobody asked for since the last call. */
  endFrame(): void {
    for (let i = this.used; i < this.items.length; i++) this.items[i].visible = false;
    this.used = 0;
  }
}
