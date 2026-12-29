import type { BoxCatalogItem, ElectronicsUnit, ElectronicsWorldId } from './types'

export interface ElectronicsWorldMeta {
  id: ElectronicsWorldId
  title: string
  subtitle: string
  status: 'playable' | 'upcoming'
}

export const ELECTRONICS_WORLDS: ElectronicsWorldMeta[] = [
  {
    id: 1,
    title: 'Power & Light',
    subtitle: "Ohm's Law, resistors, voltage dividers, LEDs, diodes, and safe breadboard builds.",
    status: 'playable',
  },
  {
    id: 2,
    title: 'Control & Sensors',
    subtitle: 'Buttons, pull-up/pull-down networks, LDRs, transistor switching, and RC timing.',
    status: 'upcoming',
  },
  {
    id: 3,
    title: 'Microcontrollers',
    subtitle: 'Digital & analog I/O, PWM dimming, Arduino / ESP32 boards, and closed-loop actuators.',
    status: 'upcoming',
  },
]

export const MY_BOX_CATALOG: BoxCatalogItem[] = [
  // Base
  { id: 'box-breadboard', name: 'Breadboard', category: 'Base', spec: '400 or 830 tie-point solderless' },
  { id: 'box-jumpers', name: 'Jumper Wires', category: 'Base', spec: 'Male-Male & Male-Female assortment' },
  { id: 'box-multimeter', name: 'Multimeter', category: 'Base', spec: 'Digital (V, A, Ω, continuity)' },
  { id: 'box-power-supply', name: '9V / 5V Battery Supply', category: 'Base', spec: '9V clip or 5V USB breadboard rail' },

  // Passives
  { id: 'box-resistor-pack', name: 'Resistor Pack', category: 'Passives', spec: '100 Ω – 100 kΩ (¼W, E12 set)' },
  { id: 'box-pot-10k', name: '10 kΩ Potentiometer', category: 'Passives', spec: 'Linear taper, breadboard-friendly' },
  { id: 'box-caps-ceramic', name: 'Ceramic Capacitors', category: 'Passives', spec: '10 nF – 100 nF decoupling' },
  { id: 'box-caps-electrolytic', name: 'Electrolytic Capacitors', category: 'Passives', spec: '10 µF – 470 µF polarized' },

  // Light & Sound
  { id: 'box-led-red', name: 'Red LED', category: 'Light & Sound', spec: '5 mm, Vf ≈ 2.0 V, 20 mA max' },
  { id: 'box-led-green', name: 'Green LED', category: 'Light & Sound', spec: '5 mm, Vf ≈ 2.1–3.0 V' },
  { id: 'box-led-yellow', name: 'Yellow LED', category: 'Light & Sound', spec: '5 mm, Vf ≈ 2.1 V, 20 mA max' },
  { id: 'box-buzzer', name: 'Active / Passive Buzzer', category: 'Light & Sound', spec: '5 V piezo indicator' },
  { id: 'box-diode-1n4148', name: '1N4148 Diode', category: 'Light & Sound', spec: 'Fast silicon signal diode, Vf ≈ 0.7 V' },

  // Control & Sensors
  { id: 'box-push-buttons', name: 'Push Buttons', category: 'Control & Sensors', spec: 'Tactile 4-pin momentary switches' },
  { id: 'box-slide-switch', name: 'Slide Switch', category: 'Control & Sensors', spec: 'SPDT breadboard switch' },
  { id: 'box-ldr', name: 'LDR Photoresistor', category: 'Control & Sensors', spec: 'Light-dependent resistor' },
  { id: 'box-npn-2n2222', name: 'NPN 2N2222 Transistor', category: 'Control & Sensors', spec: 'General-purpose BJT switch' },

  // Boards
  { id: 'box-arduino', name: 'Arduino Uno / Nano', category: 'Boards', spec: '5 V AVR microcontroller board' },
  { id: 'box-esp32', name: 'ESP32 DevKit', category: 'Boards', spec: '3.3 V Wi-Fi / BLE microcontroller' },
]

export const BASE_ELECTRONICS_UNITS: ElectronicsUnit[] = [
  // =========================================================================
  // WORLD 1 — UNIT 1: Electricity & Ohm's Law (Playable, 4 lessons × 5 challenges)
  // =========================================================================
  {
    id: 'w1-u1',
    world: 1,
    order: 1,
    title: "Electricity & Ohm's Law",
    summary:
      'Build intuition for voltage, current, resistance, power, and series/parallel paths using interactive loops and bench checks.',
    status: 'playable',
    lessons: [
      {
        id: 'w1-u1-l1',
        unitId: 'w1-u1',
        order: 1,
        title: 'Voltage, Current & Resistance',
        subtitle: 'The three quantities that govern every circuit.',
        estMinutes: 6,
        theoryCards: [
          {
            id: 'w1-u1-l1-c1',
            title: 'Pressure, Flow & Pinch',
            body: '[[voltage|Voltage]] ($V$) is the electrical pressure pushing charges around a loop. [[current|Current]] ($I$) is how much charge passes per second, and [[resistance|Resistance]] ($R$) opposes that flow.',
          },
          {
            id: 'w1-u1-l1-c2',
            title: 'One Closed Loop',
            body: 'Charge only flows continuously when there is a complete path from the supply positive terminal back to [[gnd|GND]]. An open switch breaks the loop so current drops to $0\\text{ A}$.',
          },
        ],
        widget: { kind: 'ohm-loop', preset: { voltage: 5, resistance: 220 } },
        wokwiUrl: 'https://wokwi.com/projects/new/arduino-uno',
        challenges: [
          {
            mechanic: 'commercial-calc',
            id: 'w1-u1-l1-ch1',
            prompt: 'A 9 V battery drives a closed loop containing a single 1 kΩ resistor. What is the current?',
            formulaLatex: 'I = \\frac{V}{R} = \\frac{9\\text{ V}}{1000\\text{ }\\Omega}',
            options: [
              { id: 'a', label: '0.9 mA' },
              { id: 'b', label: '9 mA' },
              { id: 'c', label: '90 mA' },
              { id: 'd', label: '9 A' },
            ],
            correctOptionId: 'b',
            explanation: 'I = 9 V / 1000 Ω = 0.009 A = 9 mA.',
          },
          {
            mechanic: 'symbol-pinout',
            id: 'w1-u1-l1-ch2',
            prompt: 'Identify this schematic symbol representing the energy source in a DC loop.',
            symbol: 'battery',
            options: [
              { id: 'a', label: 'DC Battery / Voltage Source' },
              { id: 'b', label: 'Resistor' },
              { id: 'c', label: 'Capacitor' },
              { id: 'd', label: 'Ground reference' },
            ],
            correctOptionId: 'a',
            explanation: 'Alternating long (+) and short (−) parallel plates denote a DC battery source.',
          },
          {
            mechanic: 'spot-fault',
            id: 'w1-u1-l1-ch3',
            prompt: 'This loop connects the battery directly back to itself with no load. Tap the faulty path.',
            scene: 'short-circuit',
            faultPartId: 'bypass-wire',
            parts: [
              { id: 'battery', label: '9V Battery' },
              { id: 'switch', label: 'Closed Switch' },
              { id: 'bypass-wire', label: 'Direct + to − Jumper' },
            ],
            explanation: 'A direct wire from + to − creates a short circuit with near-zero resistance and dangerous current.',
          },
          {
            mechanic: 'color-code',
            id: 'w1-u1-l1-ch4',
            prompt: 'Read the resistance value of this common 4-band resistor.',
            mode: 'read',
            targetOhms: 1000,
            bands: ['brown', 'black', 'red', 'gold'],
            options: [100, 1000, 10000, 470],
            explanation: 'Brown (1), Black (0), Red (×100) gives 10 × 100 = 1,000 Ω (1 kΩ) ±5%.',
          },
          {
            mechanic: 'symbol-pinout',
            id: 'w1-u1-l1-ch5',
            prompt: 'Which symbol marks the 0 V common return reference node?',
            symbol: 'ground',
            options: [
              { id: 'a', label: 'Slide Switch' },
              { id: 'b', label: 'Potentiometer' },
              { id: 'c', label: 'Ground (GND)' },
              { id: 'd', label: 'Diode' },
            ],
            correctOptionId: 'c',
            explanation: 'Three stacked horizontal bars tapering downward represent Ground (GND), the 0 V reference.',
          },
        ],
      },
      {
        id: 'w1-u1-l2',
        unitId: 'w1-u1',
        order: 2,
        title: "Ohm's Law Triangle",
        subtitle: 'Solve for V, I, or R fluently in real units.',
        estMinutes: 7,
        theoryCards: [
          {
            id: 'w1-u1-l2-c1',
            title: 'Three Forms, One Rule',
            body: '[[ohms-law|Ohm\'s Law]] rearranges into three practical equations: $$V = I \\cdot R, \\quad I = \\frac{V}{R}, \\quad R = \\frac{V}{I}$$ Always convert mA to A ($\\div 1000$) and k$\\Omega$ to $\\Omega$ ($\\times 1000$) before multiplying.',
          },
          {
            id: 'w1-u1-l2-c2',
            title: 'Linear Scaling',
            body: 'If resistance doubles while [[voltage|voltage]] stays constant, [[current|current]] is cut in half. Test this immediately in the live loop widget below.',
          },
        ],
        widget: { kind: 'ohm-loop', preset: { voltage: 9, resistance: 470 } },
        wokwiUrl: 'https://wokwi.com/projects/new/arduino-uno',
        challenges: [
          {
            mechanic: 'commercial-calc',
            id: 'w1-u1-l2-ch1',
            prompt: 'You measure 15 mA through a 330 Ω resistor. What is the voltage drop across it?',
            formulaLatex: 'V = I \\cdot R = 0.015\\text{ A} \\times 330\\text{ }\\Omega',
            options: [
              { id: 'a', label: '2.2 V' },
              { id: 'b', label: '3.3 V' },
              { id: 'c', label: '4.95 V' },
              { id: 'd', label: '49.5 V' },
            ],
            correctOptionId: 'c',
            explanation: '0.015 A × 330 Ω = 4.95 V.',
          },
          {
            mechanic: 'commercial-calc',
            id: 'w1-u1-l2-ch2',
            prompt: 'A 5 V rail must deliver at most 5 mA through a resistor. Which commercial E12 value should you pick?',
            formulaLatex: 'R = \\frac{5\\text{ V}}{0.005\\text{ A}} = 1000\\text{ }\\Omega',
            options: [
              { id: 'a', label: '220 Ω' },
              { id: 'b', label: '470 Ω' },
              { id: 'c', label: '1 kΩ' },
              { id: 'd', label: '100 Ω' },
            ],
            correctOptionId: 'c',
            explanation: '5 V / 0.005 A = 1,000 Ω, which is an exact standard 1 kΩ E12 resistor.',
          },
          {
            mechanic: 'color-code',
            id: 'w1-u1-l2-ch3',
            prompt: 'Build the 4-band color code for a 470 Ω ±5% resistor.',
            mode: 'build',
            targetOhms: 470,
            bands: ['yellow', 'violet', 'brown', 'gold'],
            explanation: 'Yellow (4), Violet (7), Brown (×10), Gold (±5%) produces 470 Ω.',
          },
          {
            mechanic: 'symbol-pinout',
            id: 'w1-u1-l2-ch4',
            prompt: 'Which component is shown by this schematic symbol?',
            symbol: 'resistor',
            options: [
              { id: 'a', label: 'Fixed Resistor' },
              { id: 'b', label: 'Capacitor' },
              { id: 'c', label: 'LED' },
              { id: 'd', label: 'Switch' },
            ],
            correctOptionId: 'a',
            explanation: 'The zigzag (ANSI) or rectangle (IEC) represents a fixed non-polarized resistor.',
          },
          {
            mechanic: 'spot-fault',
            id: 'w1-u1-l2-ch5',
            prompt: 'The circuit rail is not connected back to GND so the multimeter reads erratic values. Tap the fault.',
            scene: 'floating-rail',
            faultPartId: 'gnd-link',
            parts: [
              { id: 'supply', label: '5V Supply' },
              { id: 'resistor', label: '1 kΩ Resistor' },
              { id: 'gnd-link', label: 'Disconnected Return to GND' },
            ],
            explanation: 'Without a continuous return path to GND, the node floats with no defined reference voltage.',
          },
        ],
      },
      {
        id: 'w1-u1-l3',
        unitId: 'w1-u1',
        order: 3,
        title: 'Power & Component Safety',
        subtitle: 'Why quarter-watt resistors heat up and burn.',
        estMinutes: 6,
        theoryCards: [
          {
            id: 'w1-u1-l3-c1',
            title: 'Calculating Dissipation',
            body: 'Electrical [[power|power]] dissipated as heat is $$P = V \\cdot I = I^2 R = \\frac{V^2}{R}$$ Standard breadboard resistors are rated for $0.25\\text{ W}$ (250 mW). Keep real dissipation comfortably below half the rating when possible.',
          },
          {
            id: 'w1-u1-l3-c2',
            title: 'The Heat Trap',
            body: 'Because $P = V^2 / R$, lowering resistance by half **doubles** heat. A tiny $10\\text{ }\\Omega$ resistor across a $9\\text{ V}$ battery would try to dissipate $8.1\\text{ W}$—more than 32 times its rating!',
          },
        ],
        widget: { kind: 'ohm-loop', preset: { voltage: 9, resistance: 100 } },
        wokwiUrl: 'https://wokwi.com/projects/new/arduino-uno',
        challenges: [
          {
            mechanic: 'commercial-calc',
            id: 'w1-u1-l3-ch1',
            prompt: 'A 9 V supply is placed directly across a 330 Ω ¼W resistor. Approximately how much power does it dissipate?',
            formulaLatex: 'P = \\frac{V^2}{R} = \\frac{81}{330}',
            options: [
              { id: 'a', label: '0.025 W (25 mW)' },
              { id: 'b', label: '0.12 W (120 mW)' },
              { id: 'c', label: '0.245 W (245 mW — near ¼W limit!)' },
              { id: 'd', label: '2.45 W' },
            ],
            correctOptionId: 'c',
            explanation: '9² / 330 = 81 / 330 ≈ 0.245 W, right at the 0.25 W limit of a standard resistor.',
          },
          {
            mechanic: 'commercial-calc',
            id: 'w1-u1-l3-ch2',
            prompt: 'How much power is dissipated when 20 mA flows through a 220 Ω resistor?',
            formulaLatex: 'P = I^2 R = (0.02)^2 \\times 220',
            options: [
              { id: 'a', label: '8.8 mW' },
              { id: 'b', label: '44 mW' },
              { id: 'c', label: '88 mW (safe for ¼W)' },
              { id: 'd', label: '880 mW' },
            ],
            correctOptionId: 'c',
            explanation: '(0.02)² × 220 = 0.0004 × 220 = 0.088 W = 88 mW, well below 250 mW.',
          },
          {
            mechanic: 'color-code',
            id: 'w1-u1-l3-ch3',
            prompt: 'Identify the value of this low-value current-limiting resistor.',
            mode: 'read',
            targetOhms: 100,
            bands: ['brown', 'black', 'brown', 'gold'],
            options: [10, 100, 1000, 120],
            explanation: 'Brown (1), Black (0), Brown (×10) = 100 Ω ±5%.',
          },
          {
            mechanic: 'spot-fault',
            id: 'w1-u1-l3-ch4',
            prompt: 'A jumper wire bridges directly across the battery rail beside a switch. Tap the danger.',
            scene: 'short-circuit',
            faultPartId: 'rail-bridge',
            parts: [
              { id: 'battery', label: '9V Rail' },
              { id: 'load', label: '470 Ω Resistor' },
              { id: 'rail-bridge', label: 'Accidental + to − Wire' },
            ],
            explanation: 'Bridging + directly to − bypasses the resistor and dumps massive power into the wire and battery.',
          },
          {
            mechanic: 'symbol-pinout',
            id: 'w1-u1-l3-ch5',
            prompt: 'Identify this control component used to open or close the loop safely before measuring.',
            symbol: 'switch',
            options: [
              { id: 'a', label: 'Single-Pole Switch' },
              { id: 'b', label: 'Diode' },
              { id: 'c', label: 'Fixed Resistor' },
              { id: 'd', label: 'Capacitor' },
            ],
            correctOptionId: 'a',
            explanation: 'A hinged break in the conductor line represents a mechanical switch.',
          },
        ],
      },
      {
        id: 'w1-u1-l4',
        unitId: 'w1-u1',
        order: 4,
        title: 'Series vs Parallel Paths',
        subtitle: 'Predict equivalent resistance before touching the breadboard.',
        estMinutes: 7,
        theoryCards: [
          {
            id: 'w1-u1-l4-c1',
            title: 'Series Adds Resistance',
            body: 'In [[series|series]], the same [[current|current]] flows through every component, and resistances add: $$R_{\\text{eq}} = R_1 + R_2$$ Each resistor takes a proportional [[voltage-drop|voltage drop]].',
          },
          {
            id: 'w1-u1-l4-c2',
            title: 'Parallel Lowers Resistance',
            body: 'In [[parallel|parallel]], every branch sees the full supply [[voltage|voltage]]. Opening a second lane reduces total resistance: $$\\frac{1}{R_{\\text{eq}}} = \\frac{1}{R_1} + \\frac{1}{R_2}$$ For two identical resistors $R$, $R_{\\text{eq}} = R/2$.',
          },
        ],
        widget: { kind: 'series-parallel', preset: { voltage: 5, r1: 220, r2: 220, mode: 'series' } },
        wokwiUrl: 'https://wokwi.com/projects/new/arduino-uno',
        challenges: [
          {
            mechanic: 'commercial-calc',
            id: 'w1-u1-l4-ch1',
            prompt: 'Two 1 kΩ resistors are connected in parallel across a 5 V rail. What is their equivalent resistance?',
            formulaLatex: 'R_{\\text{eq}} = \\frac{R}{2} = \\frac{1000\\text{ }\\Omega}{2}',
            options: [
              { id: 'a', label: '250 Ω' },
              { id: 'b', label: '500 Ω' },
              { id: 'c', label: '1 kΩ' },
              { id: 'd', label: '2 kΩ' },
            ],
            correctOptionId: 'b',
            explanation: 'Two identical 1 kΩ resistors in parallel halve the resistance to 500 Ω.',
          },
          {
            mechanic: 'commercial-calc',
            id: 'w1-u1-l4-ch2',
            prompt: 'A 220 Ω and a 330 Ω resistor are wired in series on a 5.5 V supply. What is the total current?',
            formulaLatex: 'I = \\frac{5.5}{220 + 330} = \\frac{5.5}{550}',
            options: [
              { id: 'a', label: '5 mA' },
              { id: 'b', label: '10 mA' },
              { id: 'c', label: '15 mA' },
              { id: 'd', label: '25 mA' },
            ],
            correctOptionId: 'b',
            explanation: 'Total series resistance is 550 Ω. 5.5 V / 550 Ω = 0.01 A = 10 mA.',
          },
          {
            mechanic: 'color-code',
            id: 'w1-u1-l4-ch3',
            prompt: 'Build the 4-band resistor code for 220 Ω ±5%.',
            mode: 'build',
            targetOhms: 220,
            bands: ['red', 'red', 'brown', 'gold'],
            explanation: 'Red (2), Red (2), Brown (×10), Gold (±5%) = 220 Ω.',
          },
          {
            mechanic: 'spot-fault',
            id: 'w1-u1-l4-ch4',
            prompt: 'One branch is missing its connection to the GND rail, leaving it completely dead. Tap it.',
            scene: 'floating-rail',
            faultPartId: 'branch-gnd',
            parts: [
              { id: 'branch-1', label: 'Top 220 Ω Branch' },
              { id: 'branch-2', label: 'Bottom 220 Ω Branch' },
              { id: 'branch-gnd', label: 'Unplugged GND Return' },
            ],
            explanation: 'In parallel circuits, each branch must independently return to the common GND node.',
          },
          {
            mechanic: 'symbol-pinout',
            id: 'w1-u1-l4-ch5',
            prompt: 'Which component stores charge across two parallel plates?',
            symbol: 'capacitor',
            options: [
              { id: 'a', label: 'Battery' },
              { id: 'b', label: 'Capacitor' },
              { id: 'c', label: 'Resistor' },
              { id: 'd', label: 'Switch' },
            ],
            correctOptionId: 'b',
            explanation: 'Two equal-length parallel lines indicate a non-polarized capacitor.',
          },
        ],
      },
    ],
    benchPractice: {
      id: 'w1-u1-bench',
      unitId: 'w1-u1',
      title: 'Switched Circuit & Multimeter Measurement',
      summary:
        'Build a simple switched resistor loop on your breadboard, measure supply voltage and resistance, and verify Ohm’s Law with your multimeter.',
      requiredItemIds: ['box-breadboard', 'box-jumpers', 'box-multimeter', 'box-power-supply', 'box-resistor-pack', 'box-slide-switch'],
      steps: [
        'Power OFF before building. Insert a 1 kΩ resistor and a slide switch in series between the + rail and GND on your breadboard.',
        'Set your multimeter to Resistance (Ω) mode with power disconnected. Measure the 1 kΩ resistor and record its exact real value.',
        'Connect your 5 V or 9 V battery supply. Switch the circuit ON and measure DC Voltage (V) across the supply rails (probes in parallel).',
        'Measure DC Voltage (V) across the resistor alone. Confirm it matches the supply voltage when the switch is closed and 0 V when open.',
        'Predict I = V / R using your measured values, then optionally break the loop to measure DC mA in series.',
      ],
      safetyChecklist: [
        'Battery disconnected while wiring and while measuring resistance (Ω).',
        'Multimeter probes inserted into COM and V/Ω ports before measuring voltage.',
        'Verified no jumper wire bridges + directly to − (short circuit check).',
      ],
      wokwiUrl: 'https://wokwi.com/projects/new/arduino-uno',
      schematicKind: 'ohm-switch',
    },
  },

  // =========================================================================
  // WORLD 1 — UNIT 2: Resistors, Color Codes & Dividers (Playable, 4 × 5)
  // =========================================================================
  {
    id: 'w1-u2',
    world: 1,
    order: 2,
    title: 'Resistors, Color Codes & Dividers',
    summary:
      'Read axial resistor bands at a glance, choose standard E12 values, and shape voltages with dividers and potentiometers.',
    status: 'playable',
    lessons: [
      {
        id: 'w1-u2-l1',
        unitId: 'w1-u2',
        order: 1,
        title: 'Reading 4-Band Color Codes',
        subtitle: 'Decode digits, multiplier, and tolerance instantly.',
        estMinutes: 6,
        theoryCards: [
          {
            id: 'w1-u2-l1-c1',
            title: 'How the 4 Bands Work',
            body: 'The [[color-code|4-band color code]] reads left to right: Band 1 = first digit, Band 2 = second digit, Band 3 = power-of-ten multiplier ($10^n$), and Band 4 = tolerance (gold = $\\pm 5\\%$).',
          },
          {
            id: 'w1-u2-l1-c2',
            title: 'Quick Anchor Values',
            body: 'Memorize three multipliers first: **Brown** = $\\times 10$ (hundreds of $\\Omega$), **Red** = $\\times 100$ (low k$\\Omega$), and **Orange** = $\\times 1\\text{ k}$ (tens of k$\\Omega$). Gold tolerance always sits at the right end.',
          },
        ],
        widget: { kind: 'ohm-loop', preset: { voltage: 5, resistance: 1000 } },
        wokwiUrl: 'https://wokwi.com/projects/new/arduino-uno',
        challenges: [
          {
            mechanic: 'color-code',
            id: 'w1-u2-l1-ch1',
            prompt: 'Decode this common LED-safe resistor.',
            mode: 'read',
            targetOhms: 330,
            bands: ['orange', 'orange', 'brown', 'gold'],
            options: [33, 330, 3300, 220],
            explanation: 'Orange (3), Orange (3), Brown (×10) = 330 Ω ±5%.',
          },
          {
            mechanic: 'color-code',
            id: 'w1-u2-l1-ch2',
            prompt: 'Decode this popular pull-up / pull-down resistor value.',
            mode: 'read',
            targetOhms: 10000,
            bands: ['brown', 'black', 'orange', 'gold'],
            options: [1000, 4700, 10000, 100000],
            explanation: 'Brown (1), Black (0), Orange (×1,000) = 10,000 Ω (10 kΩ) ±5%.',
          },
          {
            mechanic: 'color-code',
            id: 'w1-u2-l1-ch3',
            prompt: 'Assemble the bands for a 4.7 kΩ (4,700 Ω) ±5% resistor.',
            mode: 'build',
            targetOhms: 4700,
            bands: ['yellow', 'violet', 'red', 'gold'],
            explanation: 'Yellow (4), Violet (7), Red (×100), Gold (±5%) = 4,700 Ω (4.7 kΩ).',
          },
          {
            mechanic: 'commercial-calc',
            id: 'w1-u2-l1-ch4',
            prompt: 'A 1 kΩ resistor has a gold tolerance band (±5%). What is its valid measured range?',
            formulaLatex: '1000 \\pm (0.05 \\times 1000)',
            options: [
              { id: 'a', label: '990 Ω – 1,010 Ω' },
              { id: 'b', label: '950 Ω – 1,050 Ω' },
              { id: 'c', label: '900 Ω – 1,100 Ω' },
              { id: 'd', label: '800 Ω – 1,200 Ω' },
            ],
            correctOptionId: 'b',
            explanation: '±5% of 1,000 Ω is ±50 Ω, giving 950 Ω to 1,050 Ω.',
          },
          {
            mechanic: 'symbol-pinout',
            id: 'w1-u2-l1-ch5',
            prompt: 'Confirm the schematic symbol for a fixed resistor.',
            symbol: 'resistor',
            options: [
              { id: 'a', label: 'Fixed Resistor' },
              { id: 'b', label: 'Potentiometer' },
              { id: 'c', label: 'Diode' },
              { id: 'd', label: 'Ground' },
            ],
            correctOptionId: 'a',
            explanation: 'A two-terminal zigzag or box denotes a fixed-value resistor.',
          },
        ],
      },
      {
        id: 'w1-u2-l2',
        unitId: 'w1-u2',
        order: 2,
        title: 'Commercial E12 Values',
        subtitle: 'Why circuits use 220 Ω, 470 Ω, and 1 kΩ instead of 250 Ω.',
        estMinutes: 6,
        theoryCards: [
          {
            id: 'w1-u2-l2-c1',
            title: 'The E12 Standard Series',
            body: 'Manufacturers produce resistors in logarithmic steps called **E12**: 10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82 (times any power of 10). That guarantees neighboring tolerance bands overlap without wasting SKUs.',
          },
          {
            id: 'w1-u2-l2-c2',
            title: 'Rounding for Safety',
            body: 'When calculating a [[limiting-resistor|limiting resistor]], always **round up** to the next available E12 value. Rounding down increases current above your target.',
          },
        ],
        widget: { kind: 'ohm-loop', preset: { voltage: 5, resistance: 330 } },
        wokwiUrl: 'https://wokwi.com/projects/new/arduino-uno',
        challenges: [
          {
            mechanic: 'commercial-calc',
            id: 'w1-u2-l2-ch1',
            prompt: 'Your math calls for at least 185 Ω. Which standard E12 resistor should you pick?',
            options: [
              { id: 'a', label: '150 Ω' },
              { id: 'b', label: '180 Ω' },
              { id: 'c', label: '220 Ω' },
              { id: 'd', label: '100 Ω' },
            ],
            correctOptionId: 'c',
            explanation: 'Rounding up from 185 Ω lands safely on 220 Ω in the E12 series.',
          },
          {
            mechanic: 'color-code',
            id: 'w1-u2-l2-ch2',
            prompt: 'Build the color code for a 2.2 kΩ (2,200 Ω) ±5% resistor.',
            mode: 'build',
            targetOhms: 2200,
            bands: ['red', 'red', 'red', 'gold'],
            explanation: 'Red (2), Red (2), Red (×100), Gold (±5%) = 2,200 Ω (2.2 kΩ).',
          },
          {
            mechanic: 'commercial-calc',
            id: 'w1-u2-l2-ch3',
            prompt: 'Which of these values belongs to the standard E12 series?',
            options: [
              { id: 'a', label: '250 Ω' },
              { id: 'b', label: '470 Ω' },
              { id: 'c', label: '500 Ω' },
              { id: 'd', label: '750 Ω' },
            ],
            correctOptionId: 'b',
            explanation: '470 Ω (47 × 10) is a standard E12 value; 250, 500, and 750 are not.',
          },
          {
            mechanic: 'spot-fault',
            id: 'w1-u2-l2-ch4',
            prompt: 'The top resistor was accidentally bypassed by a jumper straight to the output node. Tap the fault.',
            scene: 'short-circuit',
            faultPartId: 'bypass-wire',
            parts: [
              { id: 'r1', label: 'R1 (1 kΩ)' },
              { id: 'r2', label: 'R2 (1 kΩ)' },
              { id: 'bypass-wire', label: 'Unwanted Bypass Wire' },
            ],
            explanation: 'Shorting across a resistor removes its resistance completely from the circuit.',
          },
          {
            mechanic: 'color-code',
            id: 'w1-u2-l2-ch5',
            prompt: 'Read the resistance of this high-value bias resistor.',
            mode: 'read',
            targetOhms: 100000,
            bands: ['brown', 'black', 'yellow', 'gold'],
            options: [1000, 10000, 100000, 47000],
            explanation: 'Brown (1), Black (0), Yellow (×10,000) = 100,000 Ω (100 kΩ) ±5%.',
          },
        ],
      },
      {
        id: 'w1-u2-l3',
        unitId: 'w1-u2',
        order: 3,
        title: 'The Voltage Divider',
        subtitle: 'Scale any DC voltage down with two resistors in series.',
        estMinutes: 7,
        theoryCards: [
          {
            id: 'w1-u2-l3-c1',
            title: 'The Divider Formula',
            body: 'Two [[resistor|resistors]] in [[series|series]] form a [[voltage-divider|voltage divider]]. The tap voltage between $R_1$ (top) and $R_2$ (bottom) is: $$V_{\\text{out}} = V_{\\text{in}} \\cdot \\frac{R_2}{R_1 + R_2}$$',
          },
          {
            id: 'w1-u2-l3-c2',
            title: 'Loading Effect Note',
            body: 'Voltage dividers are great for **high-impedance inputs** (like a multimeter or microcontroller pin), not for powering heavy motors directly, because current drawn from $V_{\\text{out}}$ alters the ratio.',
          },
        ],
        widget: { kind: 'voltage-divider', preset: { vin: 9, r1: 10000, r2: 10000 } },
        wokwiUrl: 'https://wokwi.com/projects/new/arduino-uno',
        challenges: [
          {
            mechanic: 'commercial-calc',
            id: 'w1-u2-l3-ch1',
            prompt: 'With Vin = 9 V, R1 = 10 kΩ, and R2 = 10 kΩ, what is Vout?',
            formulaLatex: 'V_{\\text{out}} = 9 \\cdot \\frac{10}{10 + 10}',
            options: [
              { id: 'a', label: '3.0 V' },
              { id: 'b', label: '4.5 V' },
              { id: 'c', label: '6.0 V' },
              { id: 'd', label: '9.0 V' },
            ],
            correctOptionId: 'b',
            explanation: 'Equal resistors split the supply voltage exactly in half: 4.5 V.',
          },
          {
            mechanic: 'commercial-calc',
            id: 'w1-u2-l3-ch2',
            prompt: 'With Vin = 10 V, R1 = 3 kΩ (top), and R2 = 1 kΩ (bottom), what is Vout?',
            formulaLatex: 'V_{\\text{out}} = 10 \\cdot \\frac{1}{3 + 1}',
            options: [
              { id: 'a', label: '2.5 V' },
              { id: 'b', label: '3.3 V' },
              { id: 'c', label: '5.0 V' },
              { id: 'd', label: '7.5 V' },
            ],
            correctOptionId: 'a',
            explanation: '10 × (1 / 4) = 2.5 V at the midpoint.',
          },
          {
            mechanic: 'spot-fault',
            id: 'w1-u2-l3-ch3',
            prompt: 'Vout reads the full 9 V instead of 4.5 V because R2 never reaches GND. Tap the fault.',
            scene: 'floating-rail',
            faultPartId: 'r2-gnd',
            parts: [
              { id: 'r1-top', label: 'R1 Connected to 9V' },
              { id: 'vout-tap', label: 'Vout Node' },
              { id: 'r2-gnd', label: 'R2 Bottom Pin Left Floating' },
            ],
            explanation: 'If the bottom of R2 is open, zero current flows through R1 so Vout sits at the full supply voltage.',
          },
          {
            mechanic: 'color-code',
            id: 'w1-u2-l3-ch4',
            prompt: 'Build the 4-band code for a 10 kΩ divider resistor.',
            mode: 'build',
            targetOhms: 10000,
            bands: ['brown', 'black', 'orange', 'gold'],
            explanation: 'Brown (1), Black (0), Orange (×1,000), Gold (±5%) = 10 kΩ.',
          },
          {
            mechanic: 'symbol-pinout',
            id: 'w1-u2-l3-ch5',
            prompt: 'Which symbol represents an adjustable 3-terminal voltage divider?',
            symbol: 'potentiometer',
            options: [
              { id: 'a', label: 'Fixed Resistor' },
              { id: 'b', label: 'Potentiometer' },
              { id: 'c', label: 'Switch' },
              { id: 'd', label: 'Battery' },
            ],
            correctOptionId: 'b',
            explanation: 'A resistor with a sliding wiper arrow tapping the body is a potentiometer.',
          },
        ],
      },
      {
        id: 'w1-u2-l4',
        unitId: 'w1-u2',
        order: 4,
        title: 'Potentiometers in Practice',
        subtitle: 'Dial a smooth voltage from 0 V up to Vin.',
        estMinutes: 6,
        theoryCards: [
          {
            id: 'w1-u2-l4-c1',
            title: 'Three Pins Explained',
            body: 'A [[potentiometer|potentiometer]] has two outer end pins connected across a fixed resistive track (e.g. $10\\text{ k}\\Omega$) and one middle **wiper** pin that slides smoothly between them.',
          },
          {
            id: 'w1-u2-l4-c2',
            title: 'Variable Divider Mode',
            body: 'Wire one outer pin to $V_{\\text{in}}$ and the opposite outer pin to [[gnd|GND]]. The middle wiper now outputs any [[voltage|voltage]] between $0\\text{ V}$ and $V_{\\text{in}}$ proportional to knob position.',
          },
        ],
        widget: { kind: 'voltage-divider', preset: { vin: 5, r1: 3000, r2: 7000 } },
        wokwiUrl: 'https://wokwi.com/projects/new/arduino-uno',
        challenges: [
          {
            mechanic: 'symbol-pinout',
            id: 'w1-u2-l4-ch1',
            prompt: 'Identify the component symbol with the movable wiper arrow.',
            symbol: 'potentiometer',
            options: [
              { id: 'a', label: 'Diode' },
              { id: 'b', label: 'Potentiometer' },
              { id: 'c', label: 'Capacitor' },
              { id: 'd', label: 'LED' },
            ],
            correctOptionId: 'b',
            explanation: 'The center arrow represents the mechanical wiper sliding along the resistive track.',
          },
          {
            mechanic: 'commercial-calc',
            id: 'w1-u2-l4-ch2',
            prompt: 'A 10 kΩ potentiometer across 5 V is turned to 75% toward Vcc (R1 = 2.5 kΩ, R2 = 7.5 kΩ). What does the wiper output?',
            formulaLatex: 'V_{\\text{wiper}} = 5 \\cdot \\frac{7.5}{2.5 + 7.5}',
            options: [
              { id: 'a', label: '1.25 V' },
              { id: 'b', label: '2.50 V' },
              { id: 'c', label: '3.75 V' },
              { id: 'd', label: '4.50 V' },
            ],
            correctOptionId: 'c',
            explanation: '5 × 0.75 = 3.75 V at the wiper pin.',
          },
          {
            mechanic: 'spot-fault',
            id: 'w1-u2-l4-ch3',
            prompt: 'The potentiometer outer pin connects to +5 V, the wiper to GND, and the knob heats up when turned to one end. Tap the fault.',
            scene: 'short-circuit',
            faultPartId: 'wiper-short',
            parts: [
              { id: 'outer-vcc', label: 'Outer Pin → +5V' },
              { id: 'outer-gnd', label: 'Outer Pin → Open' },
              { id: 'wiper-short', label: 'Wiper Straight to GND (0 Ω at end stop)' },
            ],
            explanation: 'At the end stop, resistance between outer pin and wiper drops near 0 Ω, shorting the supply.',
          },
          {
            mechanic: 'color-code',
            id: 'w1-u2-l4-ch4',
            prompt: 'Read the value of this matching fixed resistor.',
            mode: 'read',
            targetOhms: 4700,
            bands: ['yellow', 'violet', 'red', 'gold'],
            options: [470, 4700, 47000, 2200],
            explanation: 'Yellow (4), Violet (7), Red (×100) = 4,700 Ω (4.7 kΩ) ±5%.',
          },
          {
            mechanic: 'commercial-calc',
            id: 'w1-u2-l4-ch5',
            prompt: 'How much total current flows continuously through a 10 kΩ potentiometer connected across 5 V?',
            formulaLatex: 'I = \\frac{5\\text{ V}}{10{,}000\\text{ }\\Omega}',
            options: [
              { id: 'a', label: '0.5 mA' },
              { id: 'b', label: '5 mA' },
              { id: 'c', label: '50 mA' },
              { id: 'd', label: '0.05 mA' },
            ],
            correctOptionId: 'a',
            explanation: '5 V / 10,000 Ω = 0.0005 A = 0.5 mA — tiny and completely cool.',
          },
        ],
      },
    ],
    benchPractice: {
      id: 'w1-u2-bench',
      unitId: 'w1-u2',
      title: 'Voltage Divider / Potentiometer Dimmer',
      summary:
        'Wire a fixed 2-resistor divider first to verify the ratio formula, then swap in your 10 kΩ potentiometer to sweep Vout smoothly from 0 V to Vcc.',
      requiredItemIds: ['box-breadboard', 'box-jumpers', 'box-multimeter', 'box-power-supply', 'box-resistor-pack', 'box-pot-10k'],
      steps: [
        'Build a fixed divider using two 10 kΩ resistors in series between +5 V (or +9 V) and GND.',
        'Measure DC Voltage from GND to the midpoint node. Confirm Vout is close to half of Vin (within ±5%).',
        'Replace the top resistor with a 4.7 kΩ resistor and measure again. Verify the new value matches Vin · 10 / 14.7.',
        'Insert the 10 kΩ potentiometer: connect outer pins to +rail and GND, and clip your multimeter probe to the center wiper pin.',
        'Sweep the knob slowly from one end to the other and log min, midpoint, and max voltages in your Bench Journal.',
      ],
      safetyChecklist: [
        'Outer pins of potentiometer go to + and GND (never connect the wiper directly to GND when used as a divider).',
        'Supply voltage checked before attaching probes.',
        'Multimeter confirmed on DC Voltage (V) mode.',
      ],
      wokwiUrl: 'https://wokwi.com/projects/new/arduino-uno',
      schematicKind: 'pot-divider',
    },
  },

  // =========================================================================
  // WORLD 1 — UNIT 3: LEDs, Diodes & Protection (Playable, 4 × 5)
  // =========================================================================
  {
    id: 'w1-u3',
    world: 1,
    order: 3,
    title: 'LEDs, Diodes & Protection',
    summary:
      'Master polarity, forward voltage, current-limiting resistors, and diode protection to light LEDs safely every time.',
    status: 'playable',
    lessons: [
      {
        id: 'w1-u3-l1',
        unitId: 'w1-u3',
        order: 1,
        title: 'Polarity, Anode & Cathode',
        subtitle: 'Spot the right orientation before powering up.',
        estMinutes: 6,
        theoryCards: [
          {
            id: 'w1-u3-l1-c1',
            title: 'One-Way Devices',
            body: 'Unlike resistors, [[led|LEDs]] and [[diode|diodes]] have [[polarity|polarity]]. Conventional current must enter the [[anode|anode]] (+) and exit through the [[cathode|cathode]] (−) toward [[gnd|GND]].',
          },
          {
            id: 'w1-u3-l1-c2',
            title: 'Three Physical Clues on an LED',
            body: '1. **Longer leg** = Anode (+). 2. **Shorter leg** = Cathode (−). 3. **Flat edge** on the plastic rim also marks the Cathode (−). On a schematic, the triangle points in the direction of allowed current.',
          },
        ],
        widget: { kind: 'led-resistor', preset: { supplyV: 5, ledColor: 'red', resistor: 220 } },
        wokwiUrl: 'https://wokwi.com/projects/new/arduino-uno',
        challenges: [
          {
            mechanic: 'symbol-pinout',
            id: 'w1-u3-l1-ch1',
            prompt: 'Identify this polarized component that emits light when forward-biased.',
            symbol: 'led',
            options: [
              { id: 'a', label: 'Standard Diode' },
              { id: 'b', label: 'Light-Emitting Diode (LED)' },
              { id: 'c', label: 'Capacitor' },
              { id: 'd', label: 'Potentiometer' },
            ],
            correctOptionId: 'b',
            explanation: 'A diode triangle/bar with two outward arrows represents an LED.',
          },
          {
            mechanic: 'spot-fault',
            id: 'w1-u3-l1-ch2',
            prompt: 'This LED refuses to light even though the supply and resistor are fine. Tap the mistake.',
            scene: 'reversed-led',
            faultPartId: 'led-polarity',
            parts: [
              { id: 'supply', label: '5V Supply' },
              { id: 'resistor', label: '220 Ω Resistor' },
              { id: 'led-polarity', label: 'LED Installed Backwards' },
            ],
            explanation: 'With cathode toward +5 V, the LED is reverse-biased and blocks current completely.',
          },
          {
            mechanic: 'symbol-pinout',
            id: 'w1-u3-l1-ch3',
            prompt: 'Identify this one-way semiconductor component (no light emission).',
            symbol: 'diode',
            options: [
              { id: 'a', label: 'Resistor' },
              { id: 'b', label: 'Silicon Diode' },
              { id: 'c', label: 'Switch' },
              { id: 'd', label: 'Ground' },
            ],
            correctOptionId: 'b',
            explanation: 'A triangle pointing into a vertical bar is a standard diode; the bar marks the cathode (−).',
          },
          {
            mechanic: 'commercial-calc',
            id: 'w1-u3-l1-ch4',
            prompt: 'A red LED is connected with its longer leg toward GND and shorter leg toward +5 V. How much current flows?',
            options: [
              { id: 'a', label: '≈ 0 mA (reverse-biased)' },
              { id: 'b', label: '≈ 10 mA' },
              { id: 'c', label: '≈ 20 mA' },
              { id: 'd', label: '≈ 200 mA' },
            ],
            correctOptionId: 'a',
            explanation: 'A reverse-biased LED blocks current up to its breakdown voltage, so essentially 0 mA flows.',
          },
          {
            mechanic: 'color-code',
            id: 'w1-u3-l1-ch5',
            prompt: 'Read the value of this classic 5 V LED protection resistor.',
            mode: 'read',
            targetOhms: 220,
            bands: ['red', 'red', 'brown', 'gold'],
            options: [120, 220, 330, 2200],
            explanation: 'Red (2), Red (2), Brown (×10) = 220 Ω ±5%.',
          },
        ],
      },
      {
        id: 'w1-u3-l2',
        unitId: 'w1-u3',
        order: 2,
        title: 'Forward Voltage (Vf)',
        subtitle: 'Why red, green, and blue LEDs drop different voltages.',
        estMinutes: 6,
        theoryCards: [
          {
            id: 'w1-u3-l2-c1',
            title: 'Typical Forward Drops',
            body: 'Once conducting, a diode holds a roughly constant [[forward-voltage|forward voltage]] $V_f$: **1N4148 diode** $\\approx 0.7\\text{ V}$, **Red LED** $\\approx 2.0\\text{ V}$, **Yellow LED** $\\approx 2.1\\text{ V}$, **Green / Blue / White LED** $\\approx 3.0\\text{–}3.3\\text{ V}$.',
          },
          {
            id: 'w1-u3-l2-c2',
            title: 'What Remains for the Resistor',
            body: 'The [[voltage-drop|remaining voltage]] across the series resistor is always $V_R = V_s - V_f$. That is why a $9\\text{ V}$ supply pushes far more current than $5\\text{ V}$ if you forget to increase the resistor!',
          },
        ],
        widget: { kind: 'led-resistor', preset: { supplyV: 5, ledColor: 'green', resistor: 220 } },
        wokwiUrl: 'https://wokwi.com/projects/new/arduino-uno',
        challenges: [
          {
            mechanic: 'commercial-calc',
            id: 'w1-u3-l2-ch1',
            prompt: 'A red LED (Vf = 2.0 V) is powered from a 5 V supply with a series resistor. What voltage drops across the resistor?',
            formulaLatex: 'V_R = V_s - V_f = 5.0\\text{ V} - 2.0\\text{ V}',
            options: [
              { id: 'a', label: '2.0 V' },
              { id: 'b', label: '3.0 V' },
              { id: 'c', label: '5.0 V' },
              { id: 'd', label: '7.0 V' },
            ],
            correctOptionId: 'b',
            explanation: '5.0 V − 2.0 V = 3.0 V drops across the limiting resistor.',
          },
          {
            mechanic: 'commercial-calc',
            id: 'w1-u3-l2-ch2',
            prompt: 'A 1N4148 silicon diode drops ≈0.7 V in series with a 5 V source and a 1 kΩ resistor. What is the current?',
            formulaLatex: 'I = \\frac{5.0 - 0.7}{1000}',
            options: [
              { id: 'a', label: '0.7 mA' },
              { id: 'b', label: '4.3 mA' },
              { id: 'c', label: '5.0 mA' },
              { id: 'd', label: '5.7 mA' },
            ],
            correctOptionId: 'b',
            explanation: '(5.0 V − 0.7 V) / 1,000 Ω = 4.3 mA.',
          },
          {
            mechanic: 'spot-fault',
            id: 'w1-u3-l2-ch3',
            prompt: 'A red LED is wired straight across a 5 V supply and instantly burns out. Tap the missing protection fault.',
            scene: 'led-no-resistor',
            faultPartId: 'missing-resistor',
            parts: [
              { id: 'battery', label: '5V Supply' },
              { id: 'missing-resistor', label: 'Direct Wire (No Limiting Resistor)' },
              { id: 'led', label: 'Red LED' },
            ],
            explanation: 'Without a limiting resistor, current shoots far past 20 mA and destroys the LED junction.',
          },
          {
            mechanic: 'color-code',
            id: 'w1-u3-l2-ch4',
            prompt: 'Build the color code for a 330 Ω ±5% resistor.',
            mode: 'build',
            targetOhms: 330,
            bands: ['orange', 'orange', 'brown', 'gold'],
            explanation: 'Orange (3), Orange (3), Brown (×10), Gold (±5%) = 330 Ω.',
          },
          {
            mechanic: 'symbol-pinout',
            id: 'w1-u3-l2-ch5',
            prompt: 'Which symbol has a flat bar marking the cathode (−)?',
            symbol: 'diode',
            options: [
              { id: 'a', label: 'Diode' },
              { id: 'b', label: 'Resistor' },
              { id: 'c', label: 'Battery' },
              { id: 'd', label: 'Switch' },
            ],
            correctOptionId: 'a',
            explanation: 'On both diode schematics and physical packages, the bar/band marks the cathode (−).',
          },
        ],
      },
      {
        id: 'w1-u3-l3',
        unitId: 'w1-u3',
        order: 3,
        title: 'Sizing the Limiting Resistor',
        subtitle: 'Compute R = (Vs − Vf) / I and round up to E12.',
        estMinutes: 7,
        theoryCards: [
          {
            id: 'w1-u3-l3-c1',
            title: 'The Golden LED Equation',
            body: 'Always place a [[limiting-resistor|limiting resistor]] in series with an LED: $$R = \\frac{V_s - V_f}{I_{\\text{target}}}$$ Use $10\\text{–}15\\text{ mA}$ for bright, cool, long-lived 5 mm LEDs (absolute max is usually $20\\text{ mA}$).',
          },
          {
            id: 'w1-u3-l3-c2',
            title: 'Always Round Up',
            body: 'For a red LED ($V_f = 2.0\\text{ V}$) on a $9\\text{ V}$ battery at $15\\text{ mA}$: $R = 7 / 0.015 = 467\\text{ }\\Omega$. Round up to **470 Ω** (or **560 Ω** for extra headroom).',
          },
        ],
        widget: { kind: 'led-resistor', preset: { supplyV: 9, ledColor: 'red', resistor: 470 } },
        wokwiUrl: 'https://wokwi.com/projects/new/arduino-uno',
        challenges: [
          {
            mechanic: 'commercial-calc',
            id: 'w1-u3-l3-ch1',
            prompt: 'Red LED (Vf = 2.0 V) on a 9 V supply targeting 15 mA. Which E12 resistor do you choose?',
            formulaLatex: 'R = \\frac{9 - 2}{0.015} \\approx 467\\text{ }\\Omega',
            options: [
              { id: 'a', label: '220 Ω' },
              { id: 'b', label: '330 Ω' },
              { id: 'c', label: '470 Ω' },
              { id: 'd', label: '100 Ω' },
            ],
            correctOptionId: 'c',
            explanation: '467 Ω rounds straight up to 470 Ω, giving 14.9 mA.',
          },
          {
            mechanic: 'commercial-calc',
            id: 'w1-u3-l3-ch2',
            prompt: 'Red LED (Vf = 2.0 V) on a 5 V supply with a 330 Ω resistor. What current flows?',
            formulaLatex: 'I = \\frac{5.0 - 2.0}{330}',
            options: [
              { id: 'a', label: '≈ 9.1 mA (bright & safe)' },
              { id: 'b', label: '≈ 15.1 mA' },
              { id: 'c', label: '≈ 25.0 mA (over max)' },
              { id: 'd', label: '≈ 1.5 mA' },
            ],
            correctOptionId: 'a',
            explanation: '3.0 V / 330 Ω ≈ 0.0091 A = 9.1 mA — ideal indicator brightness.',
          },
          {
            mechanic: 'spot-fault',
            id: 'w1-u3-l3-ch3',
            prompt: 'A 9 V LED branch omits its series resistor completely. Tap the fault.',
            scene: 'led-no-resistor',
            faultPartId: 'missing-resistor',
            parts: [
              { id: 'battery', label: '9V Battery' },
              { id: 'missing-resistor', label: 'Missing Series Resistor' },
              { id: 'led', label: 'Green LED' },
            ],
            explanation: 'Every LED needs its own current-limiting resistor in series before applying 9 V.',
          },
          {
            mechanic: 'color-code',
            id: 'w1-u3-l3-ch4',
            prompt: 'Build the 4-band code for the 470 Ω protection resistor.',
            mode: 'build',
            targetOhms: 470,
            bands: ['yellow', 'violet', 'brown', 'gold'],
            explanation: 'Yellow (4), Violet (7), Brown (×10), Gold (±5%) = 470 Ω.',
          },
          {
            mechanic: 'symbol-pinout',
            id: 'w1-u3-l3-ch5',
            prompt: 'Identify the LED schematic symbol.',
            symbol: 'led',
            options: [
              { id: 'a', label: 'LED' },
              { id: 'b', label: 'Diode' },
              { id: 'c', label: 'Capacitor' },
              { id: 'd', label: 'Ground' },
            ],
            correctOptionId: 'a',
            explanation: 'Outward arrows indicate light emitted from the diode junction.',
          },
        ],
      },
      {
        id: 'w1-u3-l4',
        unitId: 'w1-u3',
        order: 4,
        title: 'Multiple LEDs & Protection Diodes',
        subtitle: 'Why parallel LEDs each need their own resistor.',
        estMinutes: 6,
        theoryCards: [
          {
            id: 'w1-u3-l4-c1',
            title: 'One Resistor per Parallel LED',
            body: 'Never share one resistor across two [[parallel|parallel]] LEDs of different colors (or even the same color). Slight $V_f$ differences cause one LED to hog all the [[current|current]] and burn out.',
          },
          {
            id: 'w1-u3-l4-c2',
            title: 'Reverse-Polarity Protection',
            body: 'Placing a [[diode|1N4148 diode]] in series with a power input blocks current if the battery is accidentally connected backwards, protecting sensitive boards at the cost of a small $\\approx 0.7\\text{ V}$ drop.',
          },
        ],
        widget: { kind: 'led-resistor', preset: { supplyV: 9, ledColor: 'yellow', resistor: 470 } },
        wokwiUrl: 'https://wokwi.com/projects/new/arduino-uno',
        challenges: [
          {
            mechanic: 'commercial-calc',
            id: 'w1-u3-l4-ch1',
            prompt: 'Two identical red LEDs (Vf = 2.0 V each) are wired in SERIES on a 9 V supply with one 330 Ω resistor. What is the current?',
            formulaLatex: 'I = \\frac{9 - (2.0 + 2.0)}{330} = \\frac{5}{330}',
            options: [
              { id: 'a', label: '≈ 6.1 mA' },
              { id: 'b', label: '≈ 15.2 mA' },
              { id: 'c', label: '≈ 21.2 mA' },
              { id: 'd', label: '≈ 27.3 mA' },
            ],
            correctOptionId: 'b',
            explanation: 'Combined forward voltage is 4.0 V, leaving 5.0 V / 330 Ω ≈ 15.2 mA.',
          },
          {
            mechanic: 'spot-fault',
            id: 'w1-u3-l4-ch2',
            prompt: 'In a 3-LED traffic indicator, the green LED never turns on while red and yellow work. Tap the fault.',
            scene: 'reversed-led',
            faultPartId: 'green-led',
            parts: [
              { id: 'red-led', label: 'Red Branch (220 Ω + LED)' },
              { id: 'yellow-led', label: 'Yellow Branch (220 Ω + LED)' },
              { id: 'green-led', label: 'Green LED Inserted Reversed' },
            ],
            explanation: 'Checking LED leg orientation (long anode to resistor/+, flat cathode to GND) immediately fixes a dark branch.',
          },
          {
            mechanic: 'commercial-calc',
            id: 'w1-u3-l4-ch3',
            prompt: 'Three parallel LED branches each draw 10 mA. What total current does the battery supply?',
            options: [
              { id: 'a', label: '10 mA' },
              { id: 'b', label: '20 mA' },
              { id: 'c', label: '30 mA' },
              { id: 'd', label: '3.3 mA' },
            ],
            correctOptionId: 'c',
            explanation: 'Parallel branch currents add together: 10 + 10 + 10 = 30 mA.',
          },
          {
            mechanic: 'color-code',
            id: 'w1-u3-l4-ch4',
            prompt: 'Read the value of this safe resistor for a 9 V LED branch.',
            mode: 'read',
            targetOhms: 1000,
            bands: ['brown', 'black', 'red', 'gold'],
            options: [100, 470, 1000, 10000],
            explanation: 'Brown (1), Black (0), Red (×100) = 1,000 Ω (1 kΩ) ±5%.',
          },
          {
            mechanic: 'spot-fault',
            id: 'w1-u3-l4-ch5',
            prompt: 'One LED branch is floating with its cathode not plugged into the GND rail. Tap the fault.',
            scene: 'floating-rail',
            faultPartId: 'cathode-gnd',
            parts: [
              { id: 'anode', label: 'Anode via 330 Ω to +5V' },
              { id: 'cathode-gnd', label: 'Cathode Row Missing GND Jumper' },
              { id: 'rail', label: 'Power Rail' },
            ],
            explanation: 'Breadboard rows break across the center ravine; verify every cathode has a jumper to the GND bus.',
          },
        ],
      },
    ],
    benchPractice: {
      id: 'w1-u3-bench',
      unitId: 'w1-u3',
      title: 'Protected Multi-LED Traffic Indicator',
      summary:
        'Build three independent protected LED branches (Red, Yellow, Green), each with its own limiting resistor, plus a series 1N4148 diode for reverse-polarity protection.',
      requiredItemIds: [
        'box-breadboard',
        'box-jumpers',
        'box-multimeter',
        'box-power-supply',
        'box-resistor-pack',
        'box-led-red',
        'box-led-yellow',
        'box-led-green',
        'box-diode-1n4148',
      ],
      steps: [
        'Insert a 1N4148 diode between the + battery lead and the breadboard + rail (band pointing toward the breadboard rail).',
        'Wire three parallel branches: Red LED, Yellow LED, and Green LED. Give EACH LED its own 330 Ω (for 5 V) or 470 Ω (for 9 V) series resistor.',
        'Check polarity of every LED twice: long leg (anode) toward resistor/+, short leg / flat edge (cathode) toward GND.',
        'Power ON. Confirm all three LEDs glow steadily without heating.',
        'Measure Vf across each LED and VR across each resistor with your multimeter; compare with the widget predictions.',
      ],
      safetyChecklist: [
        'Never power any LED without its own dedicated series limiting resistor.',
        'Confirm 1N4148 diode cathode band points downstream toward the circuit rail.',
        'Check resistor band colors (330 Ω or 470 Ω+) before turning power ON.',
      ],
      wokwiUrl: 'https://wokwi.com/projects/new/arduino-uno',
      schematicKind: 'multi-led',
    },
  },

  // =========================================================================
  // WORLD 2 — CONTROL & SENSORS (4 mapped upcoming units)
  // =========================================================================
  {
    id: 'w2-u1',
    world: 2,
    order: 1,
    title: 'Buttons & Pull-Up/Pull-Down',
    summary: 'Eliminate floating inputs using 10 kΩ pull-up and pull-down networks with tactile push buttons.',
    status: 'upcoming',
    lessons: [],
  },
  {
    id: 'w2-u2',
    world: 2,
    order: 2,
    title: 'LDR & Analog Sensors',
    summary: 'Turn light intensity into a measurable voltage using photoresistors inside voltage dividers.',
    status: 'upcoming',
    lessons: [],
  },
  {
    id: 'w2-u3',
    world: 2,
    order: 3,
    title: 'Transistors as Switches',
    summary: 'Use an NPN 2N2222 transistor to switch buzzers and higher-current loads from tiny control currents.',
    status: 'upcoming',
    lessons: [],
  },
  {
    id: 'w2-u4',
    world: 2,
    order: 4,
    title: 'Capacitors & 555 Timer',
    summary: 'Explore RC charging curves, decoupling capacitors, and classic astable/monostable timing circuits.',
    status: 'upcoming',
    lessons: [],
  },

  // =========================================================================
  // WORLD 3 — MICROCONTROLLERS (4 mapped upcoming units)
  // =========================================================================
  {
    id: 'w3-u1',
    world: 3,
    order: 1,
    title: 'Digital & Analog Signals',
    summary: 'Compare discrete HIGH/LOW logic against continuous analog readings and ADC resolution.',
    status: 'upcoming',
    lessons: [],
  },
  {
    id: 'w3-u2',
    world: 3,
    order: 2,
    title: 'PWM',
    summary: 'Control LED brightness and motor speed smoothly by modulating pulse width duty cycle.',
    status: 'upcoming',
    lessons: [],
  },
  {
    id: 'w3-u3',
    world: 3,
    order: 3,
    title: 'Arduino / ESP32',
    summary: 'Wire breadboard circuits safely to 5 V Arduino and 3.3 V ESP32 GPIO pins without damaging logic levels.',
    status: 'upcoming',
    lessons: [],
  },
  {
    id: 'w3-u4',
    world: 3,
    order: 4,
    title: 'Sensors & Actuators',
    summary: 'Combine sensor inputs, code logic, LEDs, and buzzers into responsive closed-loop hardware builds.',
    status: 'upcoming',
    lessons: [],
  },
]

const VALID_WORLDS = new Set<number>([1, 2, 3])
const VALID_STATUSES = new Set<string>(['playable', 'upcoming'])
const VALID_WIDGETS = new Set<string>(['ohm-loop', 'voltage-divider', 'led-resistor', 'series-parallel'])
const VALID_MECHANICS = new Set<string>(['color-code', 'spot-fault', 'commercial-calc', 'symbol-pinout'])

/** Strictly validate an imported ElectronicsUnit JSON payload before saving to storage. */
export function validateImportedUnitJson(
  raw: unknown,
): { ok: true; unit: ElectronicsUnit } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Root value must be a JSON object.' }
  }

  const obj = raw as Record<string, unknown>

  if (typeof obj.id !== 'string' || obj.id.trim().length === 0) {
    return { ok: false, error: 'Unit "id" must be a non-empty string.' }
  }
  if (typeof obj.world !== 'number' || !VALID_WORLDS.has(obj.world)) {
    return { ok: false, error: 'Unit "world" must be 1, 2, or 3.' }
  }
  if (typeof obj.order !== 'number' || !Number.isFinite(obj.order)) {
    return { ok: false, error: 'Unit "order" must be a finite number.' }
  }
  if (typeof obj.title !== 'string' || obj.title.trim().length === 0) {
    return { ok: false, error: 'Unit "title" must be a non-empty string.' }
  }
  if (typeof obj.summary !== 'string') {
    return { ok: false, error: 'Unit "summary" must be a string.' }
  }
  if (typeof obj.status !== 'string' || !VALID_STATUSES.has(obj.status)) {
    return { ok: false, error: 'Unit "status" must be "playable" or "upcoming".' }
  }
  if (!Array.isArray(obj.lessons)) {
    return { ok: false, error: 'Unit "lessons" must be an array.' }
  }

  for (let i = 0; i < obj.lessons.length; i++) {
    const lesson = obj.lessons[i] as Record<string, unknown> | null
    if (!lesson || typeof lesson !== 'object') {
      return { ok: false, error: `Lesson at index ${i} must be an object.` }
    }
    if (typeof lesson.id !== 'string' || !lesson.id.trim()) {
      return { ok: false, error: `Lesson at index ${i} is missing a valid "id".` }
    }
    if (typeof lesson.title !== 'string' || !lesson.title.trim()) {
      return { ok: false, error: `Lesson "${lesson.id}" is missing a valid "title".` }
    }
    const widget = lesson.widget as Record<string, unknown> | null
    if (!widget || typeof widget.kind !== 'string' || !VALID_WIDGETS.has(widget.kind)) {
      return {
        ok: false,
        error: `Lesson "${lesson.id}" must define a valid widget kind (${Array.from(VALID_WIDGETS).join(', ')}).`,
      }
    }
    if (!Array.isArray(lesson.challenges)) {
      return { ok: false, error: `Lesson "${lesson.id}" must have a "challenges" array.` }
    }
    for (let j = 0; j < lesson.challenges.length; j++) {
      const ch = lesson.challenges[j] as Record<string, unknown> | null
      if (!ch || typeof ch.mechanic !== 'string' || !VALID_MECHANICS.has(ch.mechanic)) {
        return {
          ok: false,
          error: `Challenge ${j + 1} in lesson "${lesson.id}" has an invalid mechanic.`,
        }
      }
      if (typeof ch.id !== 'string' || !ch.id.trim()) {
        return { ok: false, error: `Challenge ${j + 1} in lesson "${lesson.id}" is missing "id".` }
      }
      if (typeof ch.prompt !== 'string' || !ch.prompt.trim()) {
        return { ok: false, error: `Challenge "${ch.id}" is missing "prompt".` }
      }
    }
  }

  return { ok: true, unit: raw as ElectronicsUnit }
}
