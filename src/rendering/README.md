# Optional WebGPU renderer

Add Venture uses one WGSL mercury reflection function for the player's
hull, shield, enemies and projectiles. A transparent WebGPU layer draws
the player above the Quil game canvas. The ship turns to fire, recoils
and holds its heading. The 112-pixel ship and ring layer renders at three
samples per axis per game pixel. A distance field joins swept wings and
two engine pods to the keel. The canopy is recessed into the metal. The wings
flex and the twin jets lengthen during recoil. Canvas draws a matching
gradient version when WebGPU is unavailable or an equation passes over
the player.

A second WebGPU pass at startup renders a 32-frame loop for each arithmetic
and memory hull plus 32 lighting angles for droplets. These share a single
1152 × 2016 texture. The silhouettes flex, forming bridges to small beads
around the rim. Each hull samples the loop with its own phase on game time.
Quil draws the equation on the dark centre and the moving drops along their
paths. Canvas gradients and rounded shapes cover shader startup and devices
without WebGPU.

Wrong nonempty answers provoke the partial-answer target or the closest
enemy. Addition sends a three-drop burst, subtraction a fast single drop,
multiplication four spreading drops and division a twin helix. Each attack
costs one shield on arrival. Correct answers launch a mercury drop from
the player's nose. Normal shots arrive after 0.18 seconds, Twin Arc after
0.24 seconds and Nova after 0.38 seconds. Selected ships remain at their
impact coordinates during flight and cannot be targeted twice. Removal,
points, impact audio and streak rewards resolve at arrival. A wrong answer
during flight still resets the streak. Pausing freezes the simulation and
replay clears pending shots.

The incoming drop flattens on a hull or the visible weapon ring,
then sprays smaller beads back towards the source. A reusable buffer captures
the struck silhouette without the equation. Distorted Voronoi cells divide it
into up to 26 parcels for a direct hit, 29 for Twin Arc and 38 for Nova.
Pixel coverage determines mass, centre and inertia. Opposing impulses at
shared edges disperse the liquid along the strike.

The 2D approximation steps at 120 Hz on game time. Droplets stretch along
their path, then oscillate around a circular shape. Thin connections contract
and break. A shared field keeps both fragments and spray across waves,
including spray from shield hits. Slow contacts merge after 90 ms, with
120 ms for fine jets to separate. Faster contacts exchange momentum and
spin. A sweep along the x axis skips distant pairs. The shield deflects
debris without any additional damage. A steep rebound glances sideways
so a drop cannot balance on the crown. Local eddies turn the initial blast,
and drag falls away over 0.85 seconds. Fragments keep their lateral momentum
as a common downward acceleration bends their paths. The acceleration scales
with viewport height. Fast drops stretch in their direction of travel.
Drops retain their area until collected, merged or fully offscreen.
Pause freezes the field and starting a new flight clears it.

Enemy ships can absorb loose mercury long after the blast. Each moving hull, including individual stack levels
and memory vessels, tests contacts against a cached alpha mask of its
current shape. The sweep finds the earliest contact within the physics
step. Neighbouring coverage samples estimate the surface normal. Relative
velocity across the rim sets compression, and velocity along it sets slip.

Absorption is a local approximation of surface tension. The neck widens
as the droplet flattens. Larger droplets drain more slowly. The foot of
the neck tracks the animated rim. During a join, a live WebGPU pass shades
the hull and droplets as one continuous surface. Highlights follow the
changing curvature as two small crests travel along the lip and decay.
A shared scratch texture and upload buffer handle successive hulls.
Canvas uses the same timing and slip with a curved gradient meniscus.

The first hull touched reserves the drop's volume once. The simulation
treats the original hull as a sheet of unit thickness, with its area taken
from the alpha mask on first contact. Absorption reverses the radius
contraction used in fracture. As the bead drains, the projected hull area
increases in proportion to volume. The outline, collision mask and point
of impact grow together. Each axis can grow by 40% before additional metal
adds thickness to preserve space between equations. Breaking the hull
redistributes its full volume, including partially absorbed drops.
Equation text, answers, score and shields are unaffected by absorption.

Normal player shots, Twin Arc and Nova sweep their curved paths for loose
beads before impact. The head and tail grow with collected area. The
display radius approaches twice the unloaded radius, and all collected
area returns to the twenty spray beads on impact. Pickups leave flight
time, targeting and damage unchanged.

Run `node --test test/rendering/venture_{drops,fracture,fusion}.test.cjs` for these checks.

The mercury ring around the player indicates special weapon readiness.
It uses the same checks as the buttons. Twin Arc requires two targetable
enemies and two shields. It lights the ring blue with two beads on the
left. With three targetable enemies and three shields, Nova adds violet
to the right half with three beads. With neither weapon available, only
the ship is drawn. The ring can pass behind a nearby equation.

Shots and harmless debris touch the ring at 36 pixels or approach the ship
at 16 pixels while the ring is off. The hit splash stays at the contact
radius even if the resulting damage switches the ring off. Damage, hit
timing and targeting are independent of ring visibility.

With a production build served locally, run
`EUCLID_URL=http://127.0.0.1:8132/ node test/rendering/venture_combat.browser.mjs`
using Playwright and Chrome with WebGPU. The test checks the ship, shield, animated hulls, droplet trails and impact spray,
persistent debris, bullet growth, absorption, weapon readiness colours,
pausing in flight, damage and score timing on desktop and emulated mobile,
including mobile with WebGPU disabled. A two-wave run verifies shield
rewards, the reserve requirement and the cost of using Nova.

Weapon-name captions are omitted under enemy ships. Stacks start at wave 4 and remain one moving target: solve the lower equation first, then apply the upper
ships’ operations and adjacent operands, in bottom-to-top order. A lower `4 + 9` with upper `× 3` needs
`39`. An upward connector indicates the order; normal arithmetic precedence
does not override it. Stacks only produce nonnegative whole-number answers,
use the upper operation for retaliation, and grant one kill/streak reward. All
hulls disappear and produce impact effects together. Spawn spacing accounts
for the taller formation, including on mobile. Waves 4–11 allow two steps,
waves 12–19 up to three, waves 20–27 up to four, and wave 28 onward up to five.
Short viewports cap the depth to keep the complete formation in view. Stacked
hull centres are 54 pixels apart. All enemy types now spawn fully above the
canvas and move into view at their normal flight speed. Stacks enter bottom
hull first, with their upper hulls following. Ships still wholly above the
canvas cannot be targeted by answers or special weapons. Enemy flight continues to the bottom edge;
a formation costs one shield only after its topmost hull has fully left the
canvas, rather than on reaching the player ship. Split keypad buttons have
8-pixel gaps (single-panel layouts use 6 pixels). Equations and stacked operands
are drawn as single-line, high-contrast 18px cockpit readouts. A broad chamfered
armoured core gives the digits clear space and padding; colour-coded weapon
mounts and short illuminated edge strips frame it. Longer equations widen the
hull rather than shrinking or wrapping the text. Division uses `/` throughout. Split panel
backgrounds are nearly transparent, with drag bounds accounting
for the taller panels. Answers
remain within the current wave’s normal answer range, including intermediate
results; stack frequency gradually rises to 40%.

Stacked formations have a pulsing blue-violet electric perimeter with a moving
spark and thin flickering circuit lines. It encloses all hulls and reaches below
the base equation, so its lower edge is visible as the first ship enters. The
outline has no fill, follows the formation, and uses game time so pausing freezes
it. Single ships have no perimeter; its appearance never depends on typed input.

On mobile, separate enemy formations are vertically staggered across lanes.
Spawn spacing includes the full height of the formation ahead, and movement
maintains that gap so faster memory ships cannot catch up with other enemies.
This also keeps cockpit equations apart near the touch pads. Desktop
flight spacing remains unchanged.

Memory enemies appear from wave 10. Waves 10–16 allow one pair, waves 17–23
allow up to two, and wave 24 onward up to three. Only one pair can be
outstanding at a time. Their chance starts at 5% and gradually reaches 20%;
the first preview is always the second arrival. Further previews can only
start while at least four ordinary slots remain. Two ordinary arrivals are
reserved until the queued shadow returns, keeping the pair out of the finale. A gold oval beacon
labelled REMEMBER M10 (for example) shows an ordinary equation. It cannot
be targeted by answers or special weapons and leaves safely without damage or
streak changes. Three game seconds after it fully exits, its magenta RECALL M10
shadow is queued to return, with the equation replaced by `?`. Enter the
remembered answer to hit it; incorrect answers provoke its operation’s weapon,
and letting the shadow fully leave costs one shield. The pair occupies one
wave slot; wave completion waits for queued shadows. Pauses freeze the recall
delay, and replay clears it. Matching markers connect the pair while the silhouettes deliberately differ. The preview
has an orbiting light and LET PASS instruction; the return has a fragmented
magenta triangular shell, trailing triangular echoes, a large question mark and FIRE ANSWER
instruction. The gold preview stays oval; the magenta return is triangular. Both designs
are distinct from the armed arithmetic ships.

On viewports up to 1024px and devices with a coarse primary pointer (including
iPads in landscape), Add Venture has a single-row header: a burger-only sketch menu, compact score
(★), wave (W), shields (◆) and shield-charge counters, plus fullscreen,
start/pause/restart and Settings icons. Button titles and accessible names
describe their actions. Flight data updates through the native controls; the
old canvas HUD rows are removed on these devices. Desktop layouts retain the labelled menu, game controls,
Settings button and separate canvas HUD. Resizing updates the presentation.

During play, the current digits and cursor appear as large, faint text at the
centre of the canvas, without a box or border. The readout draws behind ships
and effects so it does not cover the action. Its position and colour do not depend
on whether an answer matches. Typing no longer highlights enemies or aims the
ship towards a matching answer; the ship aims when it actually fires. Delete
updates the readout, firing clears its digits, and menus/settings or pausing
hide it. The duplicate answer beneath the ship is suppressed during play.

Flight speed is fixed at the opening-wave rate for every enemy, including
memory previews. Enemies enter as soon as entry spacing allows, without a fixed
spawn delay. Entry spacing applies across all lanes on desktop as well as mobile,
so enemies arrive individually rather than launching a whole row. Ordinary escorts keep arrivals moving while a memory recall is
waiting, without consuming the two ordinary arrivals reserved after recall.
Waves 1–5 warm up with addition/subtraction upper operand limits of
10, 15, 20, 30 and 40. Multiplication factor upper limits are respectively
4×5, 5×6, 6×8, 8×10 and 10×12 (all lower bounds remain 2).
Waves 6–15 gradually expand the warm-up limits: addition/subtraction upper
operands grow from 42 to 60, and multiplication upper factors from 10×13 to
12×20. Waves 16–25 expand addition/subtraction from 64 to 100 and multiplication
from 12×28 to 12×100. These limits rise every wave rather than unlocking the
whole tier at once. Later waves retain the full second-tier limits.
Division reverses those multiplication pairs. All answers, including intermediate
stack results, are integers of at least 2. Base equations cannot repeat within
a wave, even after destruction; swapped addition/multiplication operands count
as duplicates. Memory recalls deliberately reuse their remembered answer. Wave size
grows by one every two waves, up to 16. Stack chance starts at 10% on wave 4
and increases by two percentage points every two waves, up to 40%. Waves 4
and 5 have the same stack chance. Memory ships start separately at wave 10. Stack answers remain within the normal wave range.

Flights begin with three shields and can hold five. Every eight correct answers
restores one shield; wrong answers reset charge, while charge carries across
waves. A wave completed without wrong answers or damage restores one shield
unless that wave already granted a streak shield. Wave rewards are checked once.
At the cap, shields are never banked. The HUD shows shield charge, and restoration
has a message and rising audio cue. Replay resets reward progress.
Shield restoration also triggers a 2.2-second constellation animation.
Sparks gather at the player, and a +1 SHIELD callout identifies the reward.
A six-sided highlight appears only if a special is available. The overlay is drawn on the Quil
canvas with either combat renderer. It freezes while gameplay is suspended,
expires during play, and resets on a new flight; a full shield bank triggers no
restoration animation.

The perfect-wave bonus can occur before eight correct answers (wave 1 has six
enemies); its callout explicitly says PERFECT WAVE / +1 SHIELD BONUS. The streak
rule still requires eight correct answers and resets on a wrong answer.
Twin Arc (Q or its touch button) costs one shield and destroys two distinct random
enemies; Nova Strike (W) costs two and destroys three. A weapon requires enough
targets and must leave one shield in reserve. Kills earn 50 points each, preserve
existing charge, and do not build charge or qualify the wave for a perfect bonus.
Incoming enemy projectiles remain active. Each launch has a coloured pulse,
targeted combat effects, and a distinct sound. Weapons are blocked while paused
or editing settings and unavailable outside active play.
Arc's 0.85-second effect sends blue droplets along two curved paths.
Nova's 1.8-second sequence launches curling violet droplets and applies a
stronger impulse at each target, with an edge pulse on impact.
Captured target positions remap on resize and clear on a new flight.

From wave 4, Flight ended offers Power on at `death wave - 2` or Restart from
scratch at wave 1. Deaths on waves 1–3 show a simple click/Enter restart instead.
Both start a fresh flight with three shields, zero score, and cleared
enemies, projectiles, and charge; best score and control preferences remain.
Enter selects Power on, R selects Restart, and background taps do not restart
when the recovery choices are shown.
The touch pads are hidden while the recovery choices are displayed.

Add Venture also synthesizes its soundtrack and effects with Web Audio. Audio is
unlocked by a launch/resume gesture. The Settings menu offers mute and independent
music/effects levels, saved locally when storage is available. A minor-key bass
and arpeggio loop gains hats, kick, and snare in later waves. Each enemy weapon
has a distinct timbre; player shots, impacts, shield damage, sector completion,
and game over have separate cues. Impact sound follows projectile arrival.
Pausing, opening the sketch menu, hiding the page, and leaving the game stop
scheduled voices and suspend audio. Replay reuses a single AudioContext. Games
still work when the browser has no Web Audio support. No audio files are loaded.
Opening Settings automatically freezes gameplay and answer input while music keeps
playing for volume preview. The effects slider previews a short player shot.
Closing Settings resumes play, unless the game was manually paused.

On touch screens, new users get split pads: two columns and three rows on each side. Left rows are `1 2`, `3 4`,
`Delete 5`; right rows are `6 7`, `8 9`, `0 Fire`. Settings offers Split, Left, and Right layouts beside
the audio controls. Saved choices are preserved. The pads have translucent
backgrounds and only keys plus small drag grips; enemy flight passes behind
controls without reacting to their placement. Drag either grip vertically to
adjust thumb reach. Height is saved locally when storage is available and
clamped after rotation. Keyboard users can focus a grip and use Up/Down, Home,
or End. Short screens use two columns per split half. Single-pad layouts move
the ship to the opposite side; split mode centres it.
Keys register on pointer contact, so thumb drift cannot cancel an already entered
digit. Compatibility clicks are ignored to avoid double entry, while keyboard
and assistive-technology clicks remain supported. A brief press flash follows
accepted input; touch hover styling, text selection and keypad panning are disabled.
Run keypad input regressions with `node --test test/rendering/venture_controls.test.cjs`.
Short screens use fewer keypad rows. The sketch background extends through the large viewport behind browser chrome,
while gameplay and controls stay within the visible viewport. The sketch
respects display safe areas; the sketch menu becomes compact on phones and uses
two columns in landscape. On iPhone, use Safari's Share → Add to Home Screen,
then launch Euclid from its icon to hide Safari's address toolbar. A normal
browser tab retains browser-controlled bars.

All sketches launch and resize using the shared `viewport/canvas-height` helper,
which covers the host's large viewport. Both Canvas and GPU layers extend behind
translucent browser toolbars. Bottom captions use the visible viewport height.
Home Screen mode uses the orientation-correct screen size as a minimum when
Safari reports a shorter layout viewport. Canvas dimensions follow the measured
host; the document has no fixed-height clipping and canvases have no CSS height
cap. The document background and Safari theme colour follow the active sketch.
iPhone Safari does not allow websites to hide the URL bar automatically;
Home Screen launch is required for the standalone view.

Emergence Garden replaces La Cross in the same registry slot. Its continuous
Gray–Scott cell field uses nutrient and activity channels with local eight-neighbour
diffusion, cooperative nutrient consumption and decay. The outer edges wrap;
painted walls reflect diffusion. Shapes, spreading fronts and steady patterns arise
from the update rule, rather than scripted organisms. This is neither Lenia nor
a trained NCA, and rule mutation is user-directed experimentation, not inherited
biological evolution.

Rules opens live controls for nutrient renewal, nutrient diffusion, activity decay, activity spreading,
available nutrients and cooperative growth. Reef, Threads, Pearls and Waves are
starting rule sets; selecting one changes the rules without resetting the field.
Mutate rules makes small changes to the current feed/decay/spreading values. New
seeds keeps the rules; Clear field leaves a blank world. Extinction is allowed:
there is no hidden reseeding. Seed, Feed, Erase, Wall and Fertility brushes use interpolated pointer strokes,
including while paused. Set the Fertility brush to Rich, Poor or Normal in Rules
to paint how quickly each patch renews nutrients. The Fertility view shows the
painted terrain. Space pauses; 1–5 select brushes;
R replants. The rules panel scrolls within the visible mobile viewport.

Save discovery stores an optional user name, the complete Float32 field,
dimensions, rules and step count in local storage. Restore selected discovery brings them back together.
The last three worlds stay on the current device; missing/full storage is reported
without stopping the simulation. Rule and snapshot keys remain stable across
advanced compilation. Restoring an invalid snapshot is rejected.

WebGPU compute uses ping-pong storage buffers for the same local update as the
CPU. A separate compute pass applies batched brush stamps. A fragment shader
interpolates the field for display. Only one submitted frame is kept in flight;
GPU checkpoints every 1.5 seconds allow CPU recovery following device loss.
Startup and unavailable adapters use Canvas/CPU. A failed GPU backend is not
repeatedly reinitialized. Grid resolution is bounded (longest side 256 desktop,
192 touch), and CPU updates cap at six per frame. Time flow adjusts updates per
frame, so elapsed simulation steps rather than wall time are the reproducible
measure. Resizing changes the display without clearing the field. Leaving the
sketch releases the device and listeners.

Run model and input checks with `node --test test/rendering/*.test.cjs`.
GPU numerical parity can be checked by evolving the same seeded Float32 field
on CPU and GPU and reading back the latter; small floating-point differences
are expected. A real GPU presentation surface is still needed to verify device
rendering and performance, separately from compute correctness.

### Archived cellular-sea renderer

Figget-A-Balls now runs the Canvas 2D exploration prototype described in
[`../sketches/FIGGET.md`](../sketches/FIGGET.md). The ecosystem renderer and
builder modules remain available but are no longer mounted by that app.
The following notes describe the previous cellular-sea implementation, not
its current UI.

The previous Figget-A-Balls attempted WebGPU rendering on startup. Its FPS readout showed
`Starting WebGPU`, `WebGPU`, or `Canvas`. The simulation, population tuning,
builder, and controls remain on the CPU; this change accelerates drawing only.

The renderer draws bonds from an index buffer and cells as instanced glowing
quads. Positions and the three type colours are uploaded each frame. The existing
Canvas renderer is used while the GPU starts, when no adapter is available, or
after a GPU error or device loss. Switching sketches or reseeding destroys the
old GPU device and removes its canvas. No new package dependencies are required.

WebGPU requires a secure context (HTTPS or localhost), browser support, and an
available adapter. GitHub Pages supplies HTTPS. A browser exposing `navigator.gpu`
can still have no usable adapter, so API presence alone is not a success check.

To check a supported device, open Figget-A-Balls and confirm `WebGPU` in its
readout. Exercise the builder, colour changes, empty populations, reseeding,
resizing, and switching away and back. Inspect the console for validation errors.
Compare FPS with the same manual population and Canvas rendering before claiming
a speedup. Physics remains CPU-bound, and GPU rendering is not necessarily faster
for small populations.

Cellular Origins replaces Prime Gardens in the first registry slot. It is a
seeded, bounded agent ecosystem rendered in Canvas 2D. Initial conditions contain
120 cells from 12 founding lineages and 260 microbes. Limits of 320 cells and
650 microbes bound CPU work; reproduction stops at capacity rather than deleting
arbitrary individuals. Extinction is allowed, without hidden respawning.

Each cell inherits six continuous traits (speed, sensing, engulfment, sharing,
defence and adhesion) and 32 controller weights. The controller maps eight inputs
(food gradients, microbial/signal directions, kin directions, energy and a bias)
to four tanh outputs governing movement, engulfment and signalling. There is no
reinforcement learning, caste assignment or reward for immunity. A 64×44 nutrient
and chemical-signal grid supports local foraging and signalling. A periodic spatial
hash limits neighbour queries. Nearby relatives can adhere and conservatively
share energy. A kin cluster means at least three connected relatives; it is not
a separate simulated multicellular organism.

Movement, sensing, defence, adhesion, signalling and reproduction consume energy.
Food uptake and engulfment provide energy; microbial contact and ageing can kill
cells. Defence reduces contact damage and incurs an ongoing configurable cost.
Parents split their available energy with offspring and pay a division cost.
Offspring retain lineage and parent IDs and independently mutate traits and
controller weights. Lineage colours, deformation, birth/engulfment rings and
brief damage flashes show actual state/events, with no rendering randomness
feeding back into the simulation.

The Experiment panel changes food renewal, microbial harm, defence cost, sharing
and mutation probability live. Tap a cell to inspect energy, age, ancestry,
generation, offspring, feeding and sharing totals and its six traits. Inspect,
Feed and Inoculate work with mouse, pen or touch; Space pauses and 1–3 select
tools. The panel scrolls on mobile, including when gestures begin on sliders.
The living field, defence-investment and chemical-signal views describe different
aspects of the same state. Resizing changes the display without resetting biology;
cell glyphs remain round and legible in portrait layouts.

Start matched run resets to the chosen seed and baseline starting rules, with
Evolving, Mutation disabled, No harmful microbes, or No defence cost conditions.
Controls share initial cells and the initial RNG sequence. The previous run stays
on the population chart. Restart with live rules explicitly adopts edited rules
as the new baseline. Comparisons are illustrative single-seed runs; protective
specialisation is a hypothesis to test, not a guaranteed outcome or a biological
reconstruction. The model is separate from the field-based Emergence Garden.

Physics advances in fixed 0.05-second steps. A seeded generator controls all
initialisation, motion and mutations. Rule edits and manual interventions record
the simulation step. Replay current run reconstructs the initial world, applies
the recorded interventions and pauses at the original step, including any paused
end-step edits. Intervening during replay resumes a live experiment and discards
future replay events. Export experiment downloads versioned JSON with the seed,
baseline/current rules, steps, interventions, lineage totals and up to 600 recent
one-second population/trait-history samples. JSON/config keys are stable under
advanced compilation. Export is data for analysis and reproduction, not a full
biological claim or a cloud save. Leaving the sketch releases its DOM listeners.

`node --test test/rendering/origins_model.test.cjs` covers exact replay,
matched starting conditions, inheritance, bounded mutation, defence costs,
conservative sharing, explicit inoculation/extinction and five-minute runs.

Cellular Origins audit fixes (model v2): microbes consume nutrients from their
post-movement tile. This changes trajectories, so exports identify the model
version; v1 and v2 seeds need not produce identical runs. Trait baselines are
retained from the initial population even after old history samples expire.
Extinct populations export null trait and energy averages instead of artificial
zeroes. The chart fills the current retained time window, clips previous-run
samples to the same timestamps and labels both axes' ranges. Comparisons without
matching samples are indicated. Dead-cell inspectors hide stale trait/energy bars.
Disabled experimental tools cannot be reselected by keyboard, and starting a run
normalizes its seed to the displayed unsigned 32-bit range. Per-frame accumulated
time is bounded to twelve fixed steps: overloaded devices slow simulated time
instead of building an unbounded catch-up backlog.
