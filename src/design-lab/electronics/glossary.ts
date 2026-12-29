import type { GlossaryTerm } from './types'

export const GLOSSARY_TERMS: GlossaryTerm[] = [
  {
    id: 'voltage',
    term: 'Voltage',
    symbol: 'V',
    unit: 'V (Volt)',
    category: 'Fundamentals',
    definition:
      'Electric potential difference between two points in a circuit; it measures the energy per unit charge available to push electrons.',
    analogy: 'Like water pressure pushing liquid through a pipe from a higher tank to a lower one.',
  },
  {
    id: 'current',
    term: 'Current',
    symbol: 'I',
    unit: 'A (Ampere)',
    category: 'Fundamentals',
    definition:
      'Rate at which electric charge flows past a point in a conductor. Conventional current flows from positive (+) to negative (−).',
    analogy: 'Like the flow rate of water (liters per second) moving through a hose.',
  },
  {
    id: 'resistance',
    term: 'Resistance',
    symbol: 'R',
    unit: 'Ω (Ohm)',
    category: 'Fundamentals',
    definition:
      'Opposition a material or component offers to the flow of electric current, converting part of the electrical energy into heat.',
    analogy: 'Like a narrow pinch in a garden hose that restricts how much water can get through.',
  },
  {
    id: 'voltage-drop',
    term: 'Voltage Drop',
    symbol: 'ΔV',
    unit: 'V (Volt)',
    category: 'Fundamentals',
    definition:
      'The reduction in electric potential across a component when current passes through it. In any closed loop, all drops add up to the supply voltage.',
    analogy: 'Like the height lost at each waterfall step along a river on its way down to sea level.',
  },
  {
    id: 'ohms-law',
    term: "Ohm's Law",
    symbol: 'V = I · R',
    category: 'Fundamentals',
    definition:
      'Fundamental relation linking voltage, current, and resistance in a linear conductor: V = I · R, I = V / R, and R = V / I.',
    analogy: 'Higher pressure pushes more flow; a narrower pipe cuts the flow for the same pressure.',
  },
  {
    id: 'power',
    term: 'Power',
    symbol: 'P',
    unit: 'W (Watt)',
    category: 'Fundamentals',
    definition:
      'Rate at which electrical energy is transferred or dissipated as heat or light: P = V · I = I² · R = V² / R.',
    analogy: 'Like how fast a water wheel does work, combining both the pressure and the flow rate.',
  },
  {
    id: 'resistor',
    term: 'Resistor',
    symbol: 'R',
    unit: 'Ω (Ohm)',
    category: 'Components',
    definition:
      'Passive, non-polarized component built to provide a known resistance for limiting current, dropping voltage, or setting bias levels.',
    analogy: 'A fixed valve installed in a pipe to guarantee the flow never exceeds a safe speed.',
  },
  {
    id: 'color-code',
    term: 'Color Code',
    category: 'Signals & Tools',
    definition:
      'Standard 4-band (or 5-band) painted ring system on axial resistors encoding significant digits, a power-of-ten multiplier, and manufacturing tolerance.',
    analogy: 'A compact printed barcode wrapped around a tiny cylinder where numbers would be unreadable.',
  },
  {
    id: 'voltage-divider',
    term: 'Voltage Divider',
    symbol: 'Vout',
    unit: 'V (Volt)',
    category: 'Circuits',
    definition:
      'Two resistors connected in series across a supply that split the input voltage proportionally: Vout = Vin · R2 / (R1 + R2).',
    analogy: 'A two-step ramp where the height of the middle landing depends on the ratio of the two steps.',
  },
  {
    id: 'potentiometer',
    term: 'Potentiometer',
    symbol: 'POT',
    unit: 'Ω (Ohm)',
    category: 'Components',
    definition:
      'Three-terminal variable resistor with a sliding wiper that moves along a resistive track, acting as an adjustable voltage divider or rheostat.',
    analogy: 'A faucet handle that lets you smoothly dial the split between two output pipes.',
  },
  {
    id: 'breadboard',
    term: 'Breadboard',
    category: 'Signals & Tools',
    definition:
      'Solderless prototyping grid with hidden metal spring clips connecting 5-hole terminal strips and long side power rails.',
    analogy: 'Reusable LEGO baseplate for electronics where wires snap together without permanent glue.',
  },
  {
    id: 'series',
    term: 'Series',
    category: 'Circuits',
    definition:
      'Components connected end-to-end along a single path so the exact same current flows through each one, while resistances add: Req = R1 + R2 + …',
    analogy: 'One-lane road with multiple toll booths: every car must pass through every booth in order.',
  },
  {
    id: 'parallel',
    term: 'Parallel',
    category: 'Circuits',
    definition:
      'Components connected across the same two nodes so they share the exact same voltage while current splits across branches: 1/Req = 1/R1 + 1/R2 + …',
    analogy: 'Multiple highway lanes side by side: opening another lane lowers overall traffic resistance.',
  },
  {
    id: 'led',
    term: 'LED',
    symbol: 'LED',
    category: 'Components',
    definition:
      'Light-Emitting Diode: a polarized semiconductor junction that emits visible or infrared light when forward-biased with a current-limiting resistor.',
    analogy: 'A tiny one-way skylight that glows whenever water flows through it in the right direction.',
  },
  {
    id: 'diode',
    term: 'Diode',
    symbol: 'D',
    category: 'Components',
    definition:
      'Two-terminal semiconductor component that conducts current easily in one direction (forward bias) and blocks it in the opposite direction (reverse bias).',
    analogy: 'A mechanical check valve that lets water move forward but slams shut if flow reverses.',
  },
  {
    id: 'polarity',
    term: 'Polarity',
    category: 'Fundamentals',
    definition:
      'Directional orientation of positive (+) and negative (−) terminals required by components such as LEDs, diodes, batteries, and electrolytic capacitors.',
    analogy: 'Like a one-way turnstile: plugging it in backwards stops the system or damages the part.',
  },
  {
    id: 'anode',
    term: 'Anode',
    symbol: '+',
    category: 'Components',
    definition:
      'The positive lead of a diode or LED where conventional current enters. On a new LED, the anode is typically the longer leg.',
    analogy: 'The upstream entrance gate where current steps into a one-way component.',
  },
  {
    id: 'cathode',
    term: 'Cathode',
    symbol: '−',
    category: 'Components',
    definition:
      'The negative lead of a diode or LED where conventional current exits. Marked by a band on standard diodes and a flat rim / shorter leg on LEDs.',
    analogy: 'The downstream exit gate pointing toward ground.',
  },
  {
    id: 'forward-voltage',
    term: 'Forward Voltage',
    symbol: 'Vf',
    unit: 'V (Volt)',
    category: 'Fundamentals',
    definition:
      'Typical voltage drop required across a diode or LED before significant current begins to flow (≈0.7 V for silicon diodes, ≈1.8–3.3 V for LEDs depending on color).',
    analogy: 'The small push needed to crack open a spring-loaded check valve.',
  },
  {
    id: 'limiting-resistor',
    term: 'Limiting Resistor',
    symbol: 'Rlim',
    unit: 'Ω (Ohm)',
    category: 'Circuits',
    definition:
      'Resistor placed in series with an LED or delicate load to cap current at a safe value: R = (Vs − Vf) / I, rounded up to the next standard E12 value.',
    analogy: 'A speed governor fitted before a delicate turbine so pressure spikes never tear it apart.',
  },
  {
    id: 'short-circuit',
    term: 'Short Circuit',
    category: 'Circuits',
    definition:
      'Unintended near-zero-resistance path directly across a power source, causing excessive current, rapid heating, blown fuses, or damaged batteries.',
    analogy: 'A wide-open breach straight from the top of a dam to the bottom, draining everything at once.',
  },
  {
    id: 'gnd',
    term: 'GND (Ground)',
    symbol: 'GND',
    unit: '0 V',
    category: 'Circuits',
    definition:
      'The common 0 V reference node in a circuit against which all other node voltages are measured and to which return current flows.',
    analogy: 'Sea level on a topographic map: every other elevation is measured relative to it.',
  },
  {
    id: 'pull-up',
    term: 'Pull-Up Resistor',
    symbol: 'Rpu',
    unit: 'Ω (Ohm)',
    category: 'Circuits',
    definition:
      'High-value resistor (commonly 10 kΩ) tying an input pin gently to Vcc so it reads a clean HIGH until a button or switch pulls it to GND.',
    analogy: 'A light spring holding a door firmly open until your hand pushes it closed.',
  },
  {
    id: 'pull-down',
    term: 'Pull-Down Resistor',
    symbol: 'Rpd',
    unit: 'Ω (Ohm)',
    category: 'Circuits',
    definition:
      'High-value resistor (commonly 10 kΩ) tying an input pin gently to GND so it reads a stable LOW instead of floating unpredictably when no button is pressed.',
    analogy: 'A light spring holding a door gently closed until you actively pull it open.',
  },
  {
    id: 'capacitor',
    term: 'Capacitor',
    symbol: 'C',
    unit: 'F (Farad)',
    category: 'Components',
    definition:
      'Two-plate component that stores energy in an electric field, smoothing voltage ripples, filtering noise, and forming timing networks.',
    analogy: 'A small rechargeable water tower that absorbs sudden surges and fills brief dips.',
  },
  {
    id: 'transistor',
    term: 'Transistor',
    symbol: 'Q',
    category: 'Components',
    definition:
      'Three-terminal semiconductor device (such as an NPN 2N2222) that uses a small control current or voltage to switch or amplify a much larger load current.',
    analogy: 'A delicate finger tapping a lever that opens a massive floodgate.',
  },
  {
    id: 'pwm',
    term: 'PWM',
    symbol: 'PWM',
    unit: '% Duty',
    category: 'Signals & Tools',
    definition:
      'Pulse-Width Modulation: rapidly switching a digital pin ON and OFF at a fixed frequency, adjusting the ON fraction (duty cycle) to emulate analog dimming or motor speed.',
    analogy: 'Flipping a light switch faster than the eye can see to control perceived brightness.',
  },
  {
    id: 'multimeter',
    term: 'Multimeter',
    symbol: 'DMM',
    category: 'Signals & Tools',
    definition:
      'Bench diagnostic instrument that measures voltage (in parallel), current (in series), resistance (power off), and continuity across circuit nodes.',
    analogy: 'The stethoscope and tape measure of an electronics workbench.',
  },
]

export const GLOSSARY_MAP: Record<string, GlossaryTerm> = Object.fromEntries(
  GLOSSARY_TERMS.map((entry) => [entry.id, entry]),
)

export function getGlossaryTerm(id: string): GlossaryTerm | undefined {
  return GLOSSARY_MAP[id]
}
