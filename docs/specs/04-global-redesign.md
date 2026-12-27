# SPEC 04 — Rediseño Global de Daily OS (`Daylight Paper` + `Studio Mono`)

## Objetivo
Transformar toda la interfaz de Daily OS hacia un diseño de producto moderno, sereno y escaneable —abandonando el look de terminal negro puro (`#000000`), los bordes duros de 1px, los prefijos `01/`–`04/` y los formularios abiertos permanentemente— **sin modificar la lógica de negocio, fórmulas de `Stats`, esquema de Supabase ni endpoints de `api/`**.

## Reglas de seguridad y fronteras (obligatorio)
- **NO tocar:** lógica de cálculo en `src/gamification/` (`academicEngine.ts`, motores de XP/cuota/bóveda/baterías), migraciones SQL en `supabase/`, endpoints en `api/gamification/*`, ni archivos del Agente de IOAI (`IOAI_PLAN.md`, `DailyOS-Data/learning/`).
- **NO usar `localStorage` como fuente de verdad de datos de negocio** (solo permitido para preferencia visual de tema `light`/`dark` y estado colapsado de la sidebar si no se persiste en perfil).
- Trabajar en rama dedicada: `feat/global-redesign`.
- Ejecutar `npm run typecheck` y `npm run build` en verde antes de cerrar cada fase.

---

## 1. Sistema Visual Dual (actualizar `DESIGN_SYSTEM.md`)
Implementar variables CSS en `:root` y `[data-theme="dark"]` / `[data-theme="light"]` con transición suave:

### Modo Claro — `Daylight Paper` (default de día)
- `--bg-canvas`: `#F6F5F0` (papel cálido, nunca blanco puro `#FFFFFF` de fondo)
- `--bg-surface`: `#FFFFFF` (tarjetas elevadas con sombra muy suave `0 1px 3px rgba(28,27,25,0.05)` y borde sutil `rgba(28,27,25,0.07)`)
- `--bg-subtle`: `#EFECE6` (pills, inputs suaves, hover)
- `--text-primary`: `#1C1B19` | `--text-secondary`: `#6B6860`
- `--accent`: `#7C5CFC` (lavanda/ciruela refinada, nunca neón)

### Modo Oscuro — `Studio Mono` (default de noche)
- `--bg-canvas`: `#141413` (carbón cálido mate, cero `#000000` puro)
- `--bg-surface`: `#1D1D1B` (tarjetas con radio `16px–20px` y borde `rgba(255,255,255,0.06)`)
- `--bg-subtle`: `#262623`
- `--text-primary`: `#F2F0EB` | `--text-secondary`: `#9A968E`
- `--accent`: `#A78BFA` (lavanda suave)

### Semántica y Tipografía (compartidas)
- Estados: Esmeralda suave `#22C55E` / `#16A34A` (éxito / `≥9`), Ámbar `#F59E0B` (foco / exámenes / cargado), Rojo suave `#EF4444` (alerta real / tocado / `<7`).
- Tipografía: **Serif editorial** en títulos principales de página (`Dashboard`, `Study`, `Planning`, `Practice`, `Stats`), **Sans-serif limpia** en toda la interfaz, **tabular-nums** solo en cifras, relojes y notas (fuera monospace generalizada en botones y párrafos).
- **Regla de revelación progresiva:** cero formularios de edición, configuración o historiales largos abiertos por defecto; moverlos a modales, drawers o popovers (`+ Añadir`, `Config`, `Editar`).
- **Cero prefijos `01/`, `02/`, `03/`** en tarjetas o pestañas, y **cero relojes duplicados** dentro de `Stats`.

---

## 2. Shell Global y Navegación
- **Sidebar izquierda colapsable:**
  - **Modo colapsado por defecto (`~56px`):** solo iconos con tooltip limpio (`Dashboard`, `Study`, `Planning`, `Personal`, `Practice`, `Stats`), botón discreto `>` para expandir a `~210px` con etiquetas, y abajo: **Toggle Claro/Oscuro** (sol/luna) + indicador compacto del `TopbarTimerWidget`.
  - En móvil/pantalla estrecha: mantener navegación inferior limpia.
- **Pop-ups automáticos de recordatorio:**
  - `5S Check-in`: aparece como modal automático al abrir la app por primera vez en el día si no está registrado aún (con botón discreto `"Más tarde"`).
  - `Night Close`: aparece como modal automático a partir de las `21:00` si el día sigue abierto (con botón discreto `"Más tarde"`).

---

## 3. Rediseño Pantalla por Pantalla

### A. `Dashboard` (Portada `100vh` + Scroll obligatorio hacia el resumen)
1. **Portada (`min-height: 100vh`, centrada):**
   - Mantiene la frase *"Quiet rooms build louder futures."* y la ilustración de las manos adaptada a modo claro y oscuro.
   - Debajo, **widget compacto `Right Now`** (bloque actual del horario / tarea prioritaria + `Next: ...` + botón único `Start →`).
   - Indicador sutil en el borde inferior (`Scroll ↓`) — el contenido del Dashboard **no asoma por encima del corte**, requiere scroll voluntario.
2. **Zona de Dashboard (al hacer scroll):**
   - **Barra de Captura Rápida:** 4 píldoras clicables (`+ Nota rápida`, `+ Tarea`, `+ Gasto/Ingreso`, `+ Entreno`) que abren un modal ligero de captura.
   - **Banner condicional (solo si aplica):** si el usuario está en `Debtor` / `Comeback`, franja discreta arriba; si está al día, oculto al 100%.
   - **Grid principal semi-independiente:**
     - **`Agenda` (`Planning →`):** Toggle superior **`Lista | Timeline | Semana`**. Sin texto repetido (punto de color para la asignatura, sin repetir nombre de asignatura ni "Hoy" dos veces). En vista `Timeline`, horizonte limpio de días con barra de `Hoy`. En vista `Semana`, tira `L–D` donde **al clicar un día se expande debajo** el detalle de esa semana/día.
     - **`Finanzas` (`Ver finanzas →`):** Dos cifras limpias lado a lado (**`Total`** y **`Para gastar`** — eliminar etiqueta *"Colchón libre"*), balance del mes, barra de progreso Interrail (`850 €`) y botón `+ Registrar` (formulario en modal).
     - **`Hábitos · Hoy`:** Tarjeta compacta con 3–4 checks rápidos clicables del día (Lectura, Mental, Entreno, Check-in).
   - **Bloque inferior — Mini-vista en vivo de `Stats` (`Abrir Stats →`):**
     - Mismos componentes reales de `Stats` en formato compacto: Hexágono + Rango (`A` / nota numérica + llama), anillo de cuota (`124 / 180 cr`) y barras limpias `Físico %` / `Mental %`.
     - **Eliminar** textos de relleno (*"Cuota Semanal"*, *"INDEX"* y texto del horario del sábado).
     - *Nota:* sacar `Social Media Leaks` del Dashboard (se mantiene dentro de `Stats` hasta configurar el Atajo de iOS).

### B. `Stats`
- Reducir las 8 pestañas superiores a **6 pestañas limpias con subrayado**:
  1. `Overview`
  2. `Physical` *(agrupa `Gym Logger`, `Club & Home` y `GAM Tree` con sub-selector limpio interno)*
  3. `Academic` *(mantener identidad por color de asignatura, semáforo de notas, editor de ponderaciones en drawer/modal y botones Editar/Borrar)*
  4. `IOAI`
  5. `Library`
  6. `Mental`
- Mover formularios abiertos (añadir gasto/ingreso Interrail, fugas manuales, edición) a popovers/modales limpios (`+ Add`, `Log`, `Edit`).

### C. `Study`
- Pestañas limpias con subrayado: `Overview`, `Class`, `IOAI`, `Independent` *(dejar `Notes` para la Fase 2 post-rediseño)*.
- **`Study → Class`:** Reemplazar cajas negras con iniciales gigantes por tarjetas limpias en grid de 3 columnas: punto de color + nombre de asignatura + píldora de nota actual (con tag `Foco` en ámbar si `< 7.5`), subtítulo útil (próximo examen/clase) y chips discretos de salto en 1 clic (`Lab`, `Lab 3D`, `PAU`, `Notas`).
- Mantener intactos los motores de `Physics Lab`, `Diédrico 2D+3D`, `Ejercicios PAU` y el lector de las 81 lecciones IOAI, heredando las nuevas variables de color/tipografía.

### D. `Planning`
- Cabecera limpia con píldora `X / Y hoy` y botón primario `+ Nueva tarea`.
- Selector minimalista `Lista | Semana | Mes | Timeline`.
- Dos tarjetas principales aireadas: arriba `Tareas y Exámenes` (filtros `Hoy | Pendientes | Exámenes`, filas separadas por hairlines suaves y botón discreto `Corregir` en exámenes); abajo calendario limpio con bloques pastel legibles en ambos temas.

### E. `Practice` (Hub inicial + Vistas Zen)
- **Pantalla inicial obligatoria — `Practice Hub`:**
  - Cabecera con título `Practice`, subtítulo `Elige tu sesión de entrenamiento`, píldora de progreso diario (`Agilidad Mental · X / 15 cr hoy`) y enlace `Ver Stats Mental →`.
  - Grid `2×2` de 4 tarjetas espaciosas con icono sutil, descripción en 1 línea, PR/dato vivo y estado de créditos (`✓ +5 cr` / `Pendiente · +5 cr`): **`Typing Lab`**, **`Zetamac`**, **`Timed Practice`** y **`Whiteboard Lab`**.
- **Al entrar a cualquier herramienta:** cabecera mínima con enlace **`← Practice`** para volver al Hub + tabs discretas si se desea cambiar rápido.
- **`Zetamac` en Modo Zen:** barra fina de tiempo violeta en el borde superior de la tarjeta, barra superior silenciosa (`PR · Media · 0/5 cr` | temporizador | botón `Config` con popover para operaciones/duración/rangos), operación gigante centrada, input limpio con auto-avance debajo, contador de aciertos y acordeón colapsado `Últimos sprints` abajo.

---

## Plan de ejecución en 4 commits incrementales (en `feat/global-redesign`)
1. **Fase 1 (Base y Shell):** Actualizar `DESIGN_SYSTEM.md`, crear tokens `Daylight Paper` + `Studio Mono`, montar la sidebar colapsable (`56px`/`210px`), el toggle de tema y los pop-ups automáticos de `5S Check-in` / `Night Close`.
2. **Fase 2 (`Dashboard`):** Construir portada `100vh` + scroll hacia Captura rápida, `Agenda` (`Lista | Timeline | Semana` expandible), `Finanzas` (`Total` / `Para gastar`), `Hábitos` y mini-vista limpia de `Stats`.
3. **Fase 3 (`Stats` y `Planning`):** Agrupar `Stats` en 6 pestañas (`Physical` unificado), limpiar `Overview`/`Academic` y rediseñar `Planning`.
4. **Fase 4 (`Study` y `Practice`):** Rediseñar tarjetas de `Study → Class`, montar el nuevo `Practice Hub` (`2×2`) y aplicar Modo Zen a `Zetamac` y al resto de herramientas.