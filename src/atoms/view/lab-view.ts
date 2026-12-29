/** Draws the whole experiment on a transparent canvas, over the camera. */
import {
  AmbientLight, Color, DirectionalLight, DoubleSide, Mesh, MeshBasicMaterial, NeutralToneMapping, PerspectiveCamera,
  PMREMGenerator, Quaternion, RingGeometry, Scene, Vector3, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { centreOf } from '../body';
import { isGas, SHOWN_S, type GasFormula, type Lab, type LabEvent } from '../lab';
import { CANDLE, ROOM_HEIGHT, type Stage } from '../stage';
import { AtomsView } from './atoms-view';
import { CandleView } from './candle-view';
import { Puffs, type PuffLook } from './puffs';
import { WaterView } from './water-view';

/** A long lens: what is at the sides looks as round as what is in the middle. */
const FIELD_OF_VIEW = 24;
const CAMERA_Z = ROOM_HEIGHT / 2 / Math.tan((FIELD_OF_VIEW / 2) * (Math.PI / 180));
/** More pixels than this cost a lot and nobody sees them behind a moving hand. */
const MOST_PIXEL_RATIO = 1.5;
const SMOKE_S = 1.6;
const BETWEEN_WISPS_S = 0.09;
/** Of the ring, for a palm of size 1: it goes around the palm without getting to the fingers. */
const RING_RADIUS = 0.4;
const SMALLEST_RING = 0.5;
const BIGGEST_RING = 1.6;
/** How much of the ring is seen at least, also when the palm is seen from its side. */
const THINNEST_RING = 0.35;
/** The detector answers less often than the screen is drawn. */
const PALM_FOLLOW_RATE = 25;

const SPARK: PuffLook = { color: new Color('#fff2b0'), solid: 0, opacity: 1, from: 0.34, to: 0.05, lifeS: 0.5 };
const CLASH: PuffLook = { color: new Color('#a5d8ff'), solid: 0, opacity: 0.9, from: 0.3, to: 0.05, lifeS: 0.35 };
const SMOKE: PuffLook = { color: new Color('#c3c9d2'), solid: 1, opacity: 0.34, from: 0.25, to: 1.5, lifeS: 2 };
const GAS: Record<GasFormula, PuffLook> = {
  'O₂': { color: new Color('#ff8f7a'), solid: 0.15, opacity: 0.55, from: 0.7, to: 0.4, lifeS: 0.9 },
  'CO₂': { color: new Color('#b9c2d0'), solid: 1, opacity: 0.5, from: 0.7, to: 1.5, lifeS: 1.3 },
};
/** What a gas lets out on its way to the candle: it shows where it has something to do. */
const WISP: Record<GasFormula, PuffLook> = {
  'O₂': { ...GAS['O₂'], opacity: 0.4, from: 0.3, to: 0.15, lifeS: 1.5 },
  'CO₂': { ...GAS['CO₂'], opacity: 0.3, from: 0.3, to: 0.4, lifeS: 1.5 },
};

const _spot = /*@__PURE__*/ new Vector3();
const _facing = /*@__PURE__*/ new Vector3();
const _turn = /*@__PURE__*/ new Quaternion();
const TO_THE_PERSON = /*@__PURE__*/ new Vector3(0, 0, 1);

export class LabView {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 1, CAMERA_Z * 2);
  private readonly atoms: AtomsView;
  private readonly candle: CandleView;
  private readonly water: WaterView;
  private readonly puffs: Puffs;
  private readonly palmRing = new Mesh(
    new RingGeometry(0.93, 1, 64),
    new MeshBasicMaterial({ color: '#ffffff', transparent: true, depthTest: false, side: DoubleSide }),
  );
  private readonly flameSpot = new Vector3(CANDLE.x, CANDLE.flameY, 0);
  private ringRadius = SMALLEST_RING;
  private smokeLeft = 0;
  private untilWisp = 0;
  private time = 0;

  /** Throws if the browser has no WebGL. */
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = NeutralToneMapping;
    this.camera.position.z = CAMERA_Z;

    const environment = new PMREMGenerator(this.renderer);
    this.scene.environment = environment.fromScene(new RoomEnvironment(), 0.03).texture;
    this.scene.environmentIntensity = 0.55;
    environment.dispose();
    const lamp = new DirectionalLight('#ffffff', 1.6);
    lamp.position.set(-3, 6, 8);
    this.scene.add(lamp, new AmbientLight('#ffffff', 0.35));

    this.atoms = new AtomsView(this.scene, this.camera.position);
    this.candle = new CandleView(this.scene);
    this.water = new WaterView(this.scene, this.renderer);
    this.puffs = new Puffs(this.scene);
    this.scene.add(this.palmRing);
  }

  resize(stage: Stage): void {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, MOST_PIXEL_RATIO));
    this.renderer.setSize(stage.width, stage.height, false);
    this.camera.aspect = stage.width / stage.height;
    this.camera.updateProjectionMatrix();
    this.water.resize(stage, this.renderer.getPixelRatio());
    this.puffs.resize((stage.height * this.renderer.getPixelRatio()) / ROOM_HEIGHT);
  }

  react(event: LabEvent): void {
    switch (event.type) {
      case 'closed':
        this.puffs.burst(SPARK, centreOf(event.body, _spot), 26, 7);
        break;
      case 'bounced':
        this.puffs.burst(CLASH, _spot.set(event.x, event.y, 0.6), 12, 5);
        break;
      case 'gas':
        this.puffs.burst(GAS[event.formula], event.from, 40, 3.5, this.flameSpot);
        break;
      case 'candle':
        if (event.state === 'out') this.smokeLeft = SMOKE_S;
        break;
      case 'bonded': {
        const { a, b } = event.bond;
        this.puffs.burst(SPARK, _spot.addVectors(a.position, b.position).divideScalar(2), 14, 5);
        break;
      }
      case 'appeared':
        this.puffs.burst(SPARK, centreOf(event.body, _spot), 16, 4);
        break;
      case 'becameWater':
      case 'spilled':
        break;
      default: {
        const unhandled: never = event;
        throw new Error(`Event without a drawing: ${JSON.stringify(unhandled)}`);
      }
    }
  }

  draw(lab: Lab, dt: number): void {
    this.time += dt;
    this.letOutSmoke(dt);
    this.letOutWisps(lab, dt);
    this.drawPalm(lab, dt);
    this.atoms.draw(lab.hand.bodies, dt);
    this.candle.draw(lab.candle.flame, dt);
    this.water.draw(lab.water, lab.candle.flame);
    this.puffs.draw(dt);
    this.renderer.render(this.scene, this.camera);
  }

  /** Where the first atom will appear. A hand that has something needs no ring. */
  private drawPalm({ hand: { palm, body }, water }: Lab, dt: number): void {
    const { position, quaternion, visible, scale, material } = this.palmRing;
    this.palmRing.visible = palm.present && body === null && !water.isInHand;
    if (!this.palmRing.visible) return;
    // It goes to a new hand at once: what glides over the room looks like something to catch.
    const share = visible ? 1 - Math.exp(-PALM_FOLLOW_RATE * dt) : 1;
    position.lerp(palm.position, share);
    _facing.copy(palm.facing);
    // Seen from its side, the detector doubts between the palm and the back. From here the ring is
    // the same for both, so it always looks at the person: going from one to the other would close it.
    _facing.setZ(Math.max(THINNEST_RING, Math.abs(_facing.z))).normalize();
    quaternion.slerp(_turn.setFromUnitVectors(TO_THE_PERSON, _facing), share);
    const radius = Math.min(BIGGEST_RING, Math.max(SMALLEST_RING, palm.size * RING_RADIUS));
    this.ringRadius += (radius - this.ringRadius) * share;
    const beat = 0.5 + 0.5 * Math.sin(this.time * 4);
    scale.setScalar(this.ringRadius * (1 + 0.08 * beat));
    material.opacity = 0.55 + 0.35 * beat;
  }

  private letOutSmoke(dt: number): void {
    if (this.smokeLeft <= 0) return;
    this.smokeLeft -= dt;
    _spot.set(CANDLE.x + (Math.random() - 0.5) * 0.1, CANDLE.waxTop + 0.25, 0.1);
    this.puffs.add(SMOKE, _spot, (Math.random() - 0.5) * 0.9, 3.2 + Math.random());
  }

  private letOutWisps(lab: Lab, dt: number): void {
    this.untilWisp -= dt;
    if (this.untilWisp > 0) return;
    this.untilWisp = BETWEEN_WISPS_S;
    if (lab.candle.state === 'out') return;
    const { body } = lab.hand;
    if (!body?.molecule || !isGas(body.molecule.formula) || body.sinceBond < SHOWN_S) return;
    centreOf(body, _spot);
    this.puffs.add(WISP[body.molecule.formula], _spot, Math.random() - 0.5, Math.random() - 0.5, this.flameSpot);
  }
}
