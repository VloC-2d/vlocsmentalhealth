# SPEC 06 — `Study → Independent → Electrónica` (Mini-Duolingo "Teoría → Mesa")

## Objetivo
Construir un curso interactivo de electrónica general y aplicada dentro de `Study → Independent → Electrónica` con estética `Daylight Paper` / `Studio Mono`: camino lineal sin bifurcaciones, teoría visual con glosario clicable en popup, diagramas SVG animados mostrando corriente y caídas de tensión en vivo, micro-retos tipo Duolingo, inventario personal (`Mi Caja`) y fichas prácticas de montaje físico en mesa.

## Reglas de seguridad y fronteras
- Rama Git dedicada: `feat/electronics-duolingo`.
- Persistencia del progreso, racha propia, inventario `Mi Caja` y diario de montajes en Supabase (NUNCA `localStorage` como fuente de verdad).
- **Desacoplado de penalizaciones de `Stats`:** tiene su propia racha y progreso visual; nunca resta créditos ni exige cuotas si el usuario no entra en semana de exámenes (opcionalmente puede otorgar un bonus ligero no obligatorio al completar una lección si el usuario lo activa).
- Ejecutar `npm run typecheck && npm run build` antes de cerrar.

---

## 1. Estructura del mapa: Camino lineal en 3 Mundos ("Teoría → Mesa")
Sin bifurcaciones confusas. Un único camino progresivo organizado en **3 Mundos**:
1. **Mundo 1 — Energía y Luz** *(precargado completo en Fase 1)*:
   - Unidad 1: *Electricidad y Ley de Ohm* → **Práctica de Mesa:** Circuito con interruptor y medida básica.
   - Unidad 2: *Resistencias, Código de Colores y Divisores* → **Práctica de Mesa:** Regulador de tensión / brillo con potenciómetro o divisor.
   - Unidad 3: *LEDs, Diodos y Protección* → **Práctica de Mesa:** Semáforo o indicador multi-LED protegido en protoboard.
2. **Mundo 2 — Control y Sensores** *(estructura lista en mapa para ampliar vía JSON)*:
   - Botones y pull-up/pull-down, LDR/sensores analógicos, transistores como interruptor, condensadores y temporizador `555`.
3. **Mundo 3 — Microcontroladores** *(estructura lista en mapa para ampliar vía JSON)*:
   - Señales digitales y analógicas, PWM, Arduino/ESP32, sensores y actuadores.

- **Sub-navegación limpia dentro de `Electrónica`:** `Camino` (default) | `Mi Caja` | `Glosario` | botón `+ Importar unidad JSON`.

---

## 2. Anatomía en 3 fases de cada unidad/lección

### Fase 1 — Teoría visual con Glosario clicable + Widget de corriente en vivo
- Layout de 2 columnas aireadas en escritorio (apilado limpio en móvil) con barra de progreso superior:
  - **Columna izquierda (Teoría corta, 2–3 tarjetas):** explicación directa en español con fórmulas renderizadas con **KaTeX** y **palabras clave subrayadas** vinculadas automáticamente al Glosario central. Al hacer clic o hover sobre un término (ej. *caída de tensión*, *corriente*, *pull-down*, *polaridad*), se abre un **popover limpio** con definición llana, analogía física real y símbolo/unidad sin sacar al usuario de la lección.
  - **Columna derecha (Widget interactivo SVG — Nivel 1):**
    - Contenedor técnico oscuro suave (`#1D1E22`, radio `12px`) con diagrama vectorial claro donde se visualiza en tiempo real:
      - **Flujo de corriente animado** (partículas/flechas direccionales cuya velocidad y grosor responden en vivo a `I`),
      - **Etiquetas de voltaje / caída de tensión** sobre cada componente (`V_R`, `V_LED`, `V_total`),
      - **Estado físico visual** (ej. brillo progresivo del LED, alerta de sobrecarga/quemado si `I` supera el límite seguro).
    - Sliders interactivos debajo del diagrama (voltaje, resistencia, posición de potenciómetro) + píldora de estado (`Brillo óptimo · Seguro` / `Peligro: sobrecorriente`) + enlace externo discreto **`Abrir en Wokwi / Falstad ↗`**.
    - Widgets base requeridos en Fase 1: `ohm-loop` (Ley de Ohm), `voltage-divider` (divisor de tensión / potenciómetro), `led-resistor` (protección de LED con bandas de color dinámicas) y `series-parallel` (ramas de corriente en serie vs. paralelo).

### Fase 2 — Práctica interactiva (5–7 micro-retos, ~3–5 min)
- Sin sistema punitivo de corazones/vidas que bloquee la sesión.
- **4 mecánicas interactivas en SVG:**
  1. **Código de colores:** leer una resistencia de 4 bandas o seleccionar las bandas para obtener un valor comercial pedido.
  2. **Detecta el fallo en el circuito:** diagrama SVG con un error real (LED sin resistencia, diodo invertido, corto directo entre `+` y `GND`, resistencia mal conectada) donde el usuario pulsa directamente el componente culpable.
  3. **Cálculo práctico con valores comerciales:** elegir la resistencia comercial adecuada (`150 Ω`, `220 Ω`, `1 kΩ`, `10 kΩ`) para un caso real.
  4. **Símbolos y patillaje:** emparejar símbolo esquemático con componente real, ánodo/cátodo o función.
- **Feedback inmediato:** explicación física en 1–2 líneas al responder; cualquier reto fallado se reencola automáticamente al final de la tanda hasta dominarlo.

### Fase 3 — Práctica de Mesa (cierre físico real de cada unidad)
Ficha práctica dedicada al finalizar las micro-lecciones de una unidad, con 4 bloques claros:
1. **Materiales necesarios:** cruzados automáticamente con `Mi Caja` mostrando etiqueta verde **`Montable hoy`** o ámbar **`Te falta: [componente]`**.
2. **Esquema + pasos en protoboard:** diagrama limpio con polaridad/corrientes y pasos numerados breves (más botón opcional `Probar antes en Wokwi ↗`).
3. **Checklist de seguridad pre-encendido:** casillas marcables obligatorias antes de alimentar (ej. *"Resistencia en serie colocada"*, *"Pata larga del LED al positivo"*, *"Sin cortocircuito entre + y GND"*).
4. **Registro de taller (`Lo monté en real ✓`):** marca la práctica como completada físicamente y permite guardar una nota breve en tu diario de montaje (qué funcionó, qué falló o qué aprendiste).

---

## 3. `Mi Caja` (Inventario real de componentes) y `Glosario` central
- **`Mi Caja`:** checklist visual agrupada por categorías (`Base`: protoboard, cables jumper, multímetro, fuente/pilas; `Pasivos`: resistencias, potenciómetros, condensadores; `Luz y Sonido`: LEDs, buzzer; `Control y Sensores`: pulsadores, interruptores, LDR, transistores; `Placas`: Arduino Uno/Nano, ESP32) con posibilidad de añadir componentes propios y notas de cantidad.
- **`Glosario` central (`glossary.json`):** base de términos compartida por todo el curso. Cualquier mención marcada en las lecciones (ej. `[[caida-tension|caída de tensión]]`) activa automáticamente el popup, y la pestaña `Glosario` permite buscar y repasar términos en cualquier momento.

## 4. Motor extensible vía JSON + Paquete inicial precargado
- Definir esquema JSON limpio para `units` (id, world, order, title, lessons[], benchPractice) y botón **`+ Importar unidad JSON`** para ampliar Mundos 2 y 3 sin editar código React.
- **Precarga obligatoria en Fase 1:** las **3 unidades completas del Mundo 1** (~12–15 micro-lecciones jugables, ~25–30 términos de glosario, 4 widgets SVG con corriente animada y 3 Prácticas de Mesa completas).
- *(Fase 2 futura, fuera de este spec: Mini-Sandbox DC en rejilla con análisis nodal).*

## Criterios de verificación
1. Completar una micro-lección del Mundo 1 comprobando: popup de glosario al pulsar término subrayado, movimiento animado de corriente/voltaje al mover el slider del widget SVG y reintento automático de un reto fallado al final de la tanda.
2. Marcar y desmarcar componentes en `Mi Caja` y verificar que la Práctica de Mesa cambia dinámicamente entre `Montable hoy` y `Te falta: ...`.
3. Completar el checklist de seguridad y guardar un registro con `Lo monté en real ✓` verificando persistencia en Supabase tras recargar.
4. `npm run typecheck && npm run build` en verde.