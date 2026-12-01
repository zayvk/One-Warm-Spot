# One Warm Spot — Game Context & Design Bible

> **One Warm Spot** is a single-player, cozy, low-difficulty post-apocalyptic survival and shelter-building browser game. It sits closer to *I Am Future* than *Fallout Shelter*—sunlit, restorative, and eye-soothing.

---

## Vision & Elevator Pitch

An asteroid shook the Earth, but the dust has settled. Skies are clearing, sunlight is returning, and somewhere in a quiet valley there is **one warm spot** waiting to become home. You are a lone survivor—not a warrior, just someone who wants a safe place to sleep, a small garden, and a reason to keep going. Find a weathered campsite left by an earlier traveler, patch it up, and build a cozy shelter one upgrade at a time.

---

## 🧭 Current Direction — A Living, Point-and-Click Shelter

The game has **pivoted away from menu-drawer clicking** toward a **living, point-and-click illustrated scene**. Instead of pressing buttons in side drawers, you walk your traveler around a painted shelter and interact directly with the things left behind.

- **Active vertical slice:** **Old Apartment Terrace** is the first fully interactive shelter and the template every other shelter will follow.
- **Paused on purpose:** The earlier M1 drawer-based loop—Rest / Sleep-to-next-day buttons, the Valley Scavenge drawer, the Upgrade drawer and the Survival Kit drawer—is **intentionally paused** (code kept, not mounted). Its replacements now live *inside* the scene, built up step by step:
  - **Day rhythm:** a real-time Day → Dusk → Night cycle, with rest and sleep at the shelter.
  - **Visual upgrades:** six multi-tier stations built in the scene.
  - **Gathering:** rooftop wooden crates, wind-blown cardboard cartons and weeds that regrow with the weather, plus four apartment floors downstairs (reached by the old elevator) whose doors, cupboards and lockers will grow into the next gathering area.

  See [Paused M1 Systems](#paused-m1-systems-implemented-dormant).

---

## World & Lore

- **Setting:** Quiet post-asteroid impact valley; dust has cleared, weather is stabilizing.
- **Tone:** Sunlit recovery, not bleak survival. No monsters, no raiders, no permadeath.
- **Previous travelers:** Every shelter site shows half-broken traces of someone who camped temporarily and moved on—sagging tarps, cold firepits, abandoned crates. The player inherits these traces and repairs them.

---

## Core Design Pillars

1. **Zero permadeath, zero raids, zero time pressure.** The game is intentionally low-stress.
2. **Live in the scene.** Gathering, resting and building happen by walking to and clicking things in the painted shelter—not through menus.
3. **Guided macro-building** instead of granular free-grid furniture or light placement:
   - **Shell tiers** — patch, reinforce, fortify the outer walls/roof.
   - **Preset room dividers** — hang cloth, then build timber frames.
   - **Footprint expansions** — repair a lean-to, then add a full extension.
   - **5–6 curated anchor slots** — workbench, garden bed, rain collector, hearth, etc.
4. **Cozy at every layer:** palette, audio, pacing, and copy.

---

## Shelter Sites (9 total)

### ☀️ Cozy Mode — Relaxed & forgiving

| ID | Name | Status | Tagline | Left Behind |
|----|------|--------|---------|-------------|
| `terrace` | Old Apartment Terrace | ✅ Unlocked · 🎮 Interactive scene | Sunlit rooftop, half-pitched camp | Sagging tarp, crate table, salvaged planks |
| `pipe` | Giant Storm Pipe | 🔒 Coming soon | Curved walls, quiet roadside camp | Torn tarp flap, plank windbreak, stone fire ring |
| `tree` | Abandoned Treehouse | 🔒 Coming soon | Half-broken canopy refuge | Crooked plank platform, frayed rope ladder, hanging lantern |
| `countryhouse` | Abandoned Country House | 🔒 Survive 7 days | Ivy cottage, propped porch | Propped porch beam, patched window tarp, crate & lantern |
| `farmhouse` | Abandoned Farmhouse | 🔒 2 upgrades | Fallow beds, timber barn | Porch tarp, salvaged fence planks, watering can & lantern |

### ⛰️ Challenge Mode — Exposed & strategic (still zero permadeath)

| ID | Name | Status | Tagline | Left Behind |
|----|------|--------|---------|-------------|
| `cave` | Hillside Cave | 🔒 Coming soon | Dry stone alcove, cold firepit | Collapsed lean-to, stone firepit, wooden crates |
| `bunker` | Sunken Service Bunker | 🔒 Coming soon | Wedged steel door, buried shelter | Wedged steel door, stairwell tarp, rusted toolbox |
| `beachhouse` | Abandoned Beachhouse | 🔒 Coming soon | Stilt cabin, salt breeze | Torn porch tarp, driftwood fire ring, wooden crate |
| `island` | Abandoned Island Camp | 🔒 Coming soon | Driftwood jetty, pine shore | Collapsed branch tent, stone fire ring, supply crate |

> **Terrace-only focus:** **Old Apartment Terrace** is currently the single playable shelter while the core mechanics are perfected. Giant Storm Pipe, Abandoned Treehouse, and all Challenge Mode sites stay locked as **"Coming soon"** regardless of milestones. Only the Terrace has an interactive scene today.

---

## Player Identity & Onboarding Flow

1. **Title Screen** — The painted **One Warm Spot** wordmark (ivy & lantern) floating cleanly over the sunrise sky (soft drop-shadow, no dark backdrop box), Start / Continue / New Game, plus **About** and **Load Backup** side by side, and the shared menu music. *Load Backup* opens a `.json` picker; a restored run appears straight away as **Continue**, with a friendly toast either way.
2. **Shelter Selector** — Traveler picker (Female / Male sprite portraits), Cozy / Challenge mode tabs with uniform `38px` top-bar toggles, and 9 shelter cards laid out in centered flex rows (`justify-content: center`) with hover background crossfade and procedural ambience.
3. **Arrival Cutscene** — For most shelters, a ~3.5s atmospheric Ken Burns zoom on the shelter background with soft footsteps, swelling ambience and a Day 1 caption. **The Terrace arrives by the old apartment lift** in a ~4.5s, 3-beat illustrated vignette (the Floor 1 → Rooftop ride described below):
   1. **The Quiet Lobby** — a sunlit, ivy-draped hallway; a slow push-in toward the open elevator with a few soft footsteps.
   2. **Riding Up** — inside the old lift (green-painted walls, wood wainscot, brass rails) with the doors closed; a warm amber brass indicator ticks **1 → 2 → 3 → 4 → R** with tiny relay clicks over a low mechanical hum and a gentle 1–2px tremor.
   3. **Doors Open to Sunlight** — a vintage brass *"ding!"*, the doors slide apart onto the sunlit rooftop, the Terrace ambience swells, an *"Old Apartment Terrace"* caption appears, and the view steps through the doorway into the live shelter, where the traveler walks out of the rooftop stairwell door.
   Every cutscene is skippable at any moment (Skip button, click, `Space` / `Enter` / `Escape`) and respects Reduce Motion (no push-ins, tremor or sliding — calm fades instead).
4. **Interactive Shelter** — The point-and-click painted scene (see below), with a minimal floating HUD: a **← Title** button with the lantern emblem, shelter name (on wide screens) and today's **weather chip** (top-left), the centered **Found Materials Pouch** (all 7 resources, each with an instant parchment hover/focus tooltip pill naming the resource), and a bottom-left **Vitality Medallion** (`Day N` plaque, bronze sky medallion, Stamina & Strength bars). Crafting and upgrading happen directly in-world via floor blueprints and contextual prop menus above each station. If the stage art needs a moment to load, a softly pulsing lantern emblem waits in its place. Progress auto-saves.
5. **The Old Elevator & Four Apartment Floors (Terrace)** — Clicking the rooftop's ajar stairwell/lift door walks the traveler over and opens the **Elevator Floor Panel**: a small antique-brass plate with round, softly glowing buttons stacked top to bottom (`R` + unlocked floors: Ground Floor `1` at start, unlocking Floors `2`–`4` as the rooftop terrace is restored):

   | Button | Stop |
   |---|---|
   | **R** | Rooftop Terrace |
   | **4** | Floor 4 · Skylight Landing |
   | **3** | Floor 3 · Utility Corridor |
   | **2** | Floor 2 · Hallway |
   | **1** | Floor 1 · Ground Lobby |

   The floor you're on is lit amber and marked **Current**. **Cancel**, a click outside or `Escape` closes the panel and leaves you where you are. *(The panel deliberately uses these short names; each floor's own header and arrival caption use its full name, e.g. "Floor 2 · Residential Hallway", "Ground Floor · Lobby".)*

   **Riding between any two stops** (e.g. R → 2, 4 → 2, 3 → R) plays one lift ride that scales with distance — about **2.8s for one floor, up to ~4.5s for four**:
   1. **Leaving** — from a floor, a gentle push-in toward its lift before cutting inside. From the rooftop, the view pulls back into the lift with the sunlit Terrace framed in its open doors, which then slide shut as the rooftop falls quiet.
   2. **Riding** — the hum, the tremor and the amber indicator ticking floor by floor (e.g. **R → 4 → 3**, or **2 → 3 → 4 → R**).
   3. **Arriving** — a *"ding!"*; the doors open on **that floor's own painting** with its caption (*"Floor 3 · Utility Corridor"*, …, or *"Old Apartment Terrace"* back on the roof), and the view steps out.

   Rides are skippable like every cutscene and turn into calm fades under Reduce Motion.

   **Each floor is a small interactive scene** on the same aspect-locked painted stage, so every glow stays on its door and every spot stays reachable at any window shape:
   - **Floor 1 · Ground Lobby** — **Apartment 1A** (`tic-tac-toe`), **Apartment 1B** (`tic-tac-toe`), and the **Side Doorway** (`dots-and-lines`).
   - **Floor 2 · Residential Hallway** — **Hallway Cupboard** (`dots-and-lines`, daily reset), **Boarded Doorway & Debris** (gated behind the future **Axe** tool), **Sunlit Room 2A** (`dots-and-lines`), and **Cracked Door 2B** (`dots-and-lines`).
   - **Floor 3 · Utility Corridor** — **Unhinged Door** (`dots-and-lines`), **Utility Door 3A** (`tic-tac-toe`), **Utility Door 3B** (`tic-tac-toe`), a rusty **Sparking Fuse Box** (**Connect the Wires**, +3 🔩 Metal Scrap; sparks go quiet while dry, but **Rain** shorts out the wiring overnight), **Dark Corridor 3C** (`dots-and-lines`), and **Metal Utility Locker** (`tic-tac-toe`, daily reset).
   - **Floor 4 · Skylight Landing** — **Splintered Doorway** (`dots-and-lines`), **Dark Hallway 4A** (`dots-and-lines`), **Boarded Doorway 4B** & **Boarded Studio Door** (two separate doors gated behind the future **Axe** tool), **Dusty Steamer Trunk** (`dots-and-lines`, daily reset), and **Hallway Bookshelf** (*"coming soon"* — reserved for Jigsaw Puzzle).

   Hovering a spot gives it a warm glowing outline and a name tag. Clicking a wired spot opens its mini-game: **Win** awards materials and marks the spot searched/repaired, **Draw** offers **Play Again** right away without locking, and **Loss** shows *"Try again tomorrow"* and locks the spot (`failedTodaySpots`) until the next morning. Overnight, **Daily** containers (cupboard, locker, trunk) relock every morning, **Rain** shorts out electrical wiring (`f3-fusebox`), and **Wind** slams unlocked doors shut again. Boarded doors say *"Boarded shut with planks — needs an axe to clear (coming soon)."* An **apartment room door you've opened** now invites you in (*"Enter · Apartment 1A"*): it creaks open and you step into the room behind it (see the room interiors below). The centred **lift** on every floor opens the floor panel, which also holds the way home (**R**): back on the roof, the traveler strolls out of the stairwell door. The top-left corner just names the floor you're on. The rooftop's day clock rests while you're on any floor 1–4 and resumes on the roof. A page refresh keeps you on the floor you were on — or inside the room you were in, as long as its door is still open; coming back to the game later starts at the title, and Continue goes to the rooftop.

   **Apartment room interiors.** Every apartment room door — the doors of 1A, 1B, the side doorway, 2A, 2B, 3A, 3B, 3C, the unhinged and splintered doorways and Hallway 4A, plus the boarded doors once an axe can clear them — leads into a room once it's open. Cupboards, lockers, the trunk, the bookshelf and the fuse box stay where they are. Each door opens into one of **20 richly painted furnished rooms** (5 **Bedrooms**, 5 **Kitchens**, 5 **Living Rooms**, and 5 **Studies**), with a 50% horizontal mirror flip yielding **40 unique room layouts** — each with 4–5 clickable furniture hotspots (beds, stoves, fridges, wardrobes, desks, trunks, safes, sofas, TVs, bookshelves, and more).
   - **Alive & inviting:** unsearched furniture carries a soft warm radial golden glow and gentle drifting shimmer motes (calm and static under Reduce Motion), with a clean pill label on hover/focus/tap and a quiet `"Searched"` check cue once searched. Dust drifts through the angled window sunbeams, the scene shifts gently with the mouse, and the room follows the rooftop's day — warm gold by day, amber at dusk, blue-slate at night, softer and greyer when it rains. Inside, the outside world is muffled: still air, rain on the glass or a draught on windy days, faint birds on calm ones, and the old building settling now and then.
   - **Scavenging inside rooms:** clicking an unsearched piece walks your Male or Female traveler smoothly along the open front floor strip (`walk-1..4` + footsteps), strikes the matching action pose (`peek`, `search`, `reach`, or `fix`), and opens one of the **7 scavenging mini-games** with first-person gouache traveler hands. *"← Back to Lobby / Floor N"* (or Escape) steps back out into the hallway.
   - **Remembered until the wind:** a room stays exactly the same for as long as its door stays open; when wind slams the door shut overnight, the room is forgotten (along with its `${doorId}:*` searched/failed states), and reopening it reveals a brand-new room.

---

## 🏙️ Current Terrace Gameplay (Active Vertical Slice — Terrace v2)

- **Stage:** An overgrown apartment rooftop with a crumbling brick parapet and, on the right, an old **brick stairwell/lift bulkhead with an ajar metal door** — where the traveler arrives. The parapet and bulkhead are solid scenery the traveler walks around.
- **Calm arrival:** After the lift cutscene the traveler appears right at the stairwell threshold, pauses for a breath as the rooftop fades in, then takes a slow ~2s stroll a few steps onto the terrace and settles into idle before the player takes over.
- **Traveler:** Real painted **Female / Male** traveler sprites in an understated, faceless **3/4 view** style, with rooftop poses (`idle`, `walk`, `sit`, `read`, `sleep`, `search`) and downstairs action poses (`reach`, `peek`, `fix`). Each pose is scaled by anatomical height ratios (`0.188` base ratio) plus perspective **`depthScale(y)`** (`0.76` at back parapet `y = 0.50` up to `1.10` in foreground `y = 0.92`), with soft feathered contact shadows (and zero shadow beneath flat ground objects).
- **Click-to-walk:** Click anywhere on the rooftop floor to walk there. Movement stays inside the walkable area, props block the way with **elliptical obstacle colliders**, and everything is **Y-depth sorted** so the traveler passes naturally in front of or behind props.
- **Hover feedback:** hovering a prop shows a small parchment label, gives the sprite a warm tint and lifts it ~3% (no lift under Reduce Motion). Empty build slots and shelter corner markers highlight their compact dashed `+` ring.
- **Composed rooftop:** In Stage 1 (`terrace-stage-1.webp`), the Shelter builds into its primary **Left Brick Corner** (`{ x: 0.211, y: 0.764 }`, preserving **`↔ Flip`**), the Fire Pit sits at `{ x: 0.497, y: 0.765 }`, weeds sprout exclusively at **13 hand-measured crack & parapet sockets**, cardboard boxes & wooden crates sit strictly inside **4 measured courtyard zones** (each scaled by `depthScale(y)`), and the stairwell door opens the elevator panel. Once restored to Stage 2, **3 Shelter relocation corners** (*Back-Left Parapet Corner*, *Back-Center Parapet Wall*, *Left Brick Corner* with **`📍 Move`**) and **four flexible build slots** unlock around the parapets.
  - **Living & Mending nook** (Stage 2+ back-left parapet) — the shelter corners, a slot beside them along the back wall (*slot 2*), and a slot along the sunny left parapet (*slot 1*).
  - **Central Hearth** — the fire pit (`{ x: 0.497, y: 0.765 }`) as the clean focal point.
  - **Cooking & Utility line** (Stage 2+ back-right parapet) — a slot on the back-right parapet (*slot 3*) and one snug against the stairwell bulkhead (*slot 4*).
- **🧰 Flexible Predefined Build Slots:** the farm, rainwater barrel, cooking grill and sewing kit aren't tied to a spot — **you choose which goes where**. Each station can be placed once, so once all four are built, no empty slots remain.
  - *(The original layout put the farm in slot 1, the sewing kit in slot 2, the grill in slot 3 and the barrel in slot 4. Older saves keep exactly that.)*
- **Interactive props:**
  - **Central Fire Pit (3 tiers)** — hovering simply reads *"Fire pit"*, and clicking opens its options. Lighting it (flickering flames, embers, warm glow and a looping campfire crackle) makes the traveler **sit by the fire** and **burns 1 🪵 Timber** of firewood (with too little, a gentle toast says *"Need 1 Timber to light the fire"*). While it's lit, its menu offers **Sit** or **Extinguish** (a soft hiss that saves fuel). Open-air fire pits automatically extinguish in **Rain** (`"The rain doused your open fire pit."`) and **Strong Wind** (`"Strong gusts blew out your open fire pit."`), and lighting while raining politely refuses without spending Timber (`"It's too wet to light an open fire right now."`). A lit fire is also needed for some grill recipes. At Dusk and Night its radial glow warms up the rooftop. It grows with the shelter:
    - **Tier 1 · Makeshift Twigs** (start) — a modest, delicate flame, sparse sparks and a soft compact glow.
    - **Tier 2 · Stacked Logs** — a taller, livelier multi-tongue flame (deep amber outside, bright gold core), steadier rising embers, a ~35% wider and brighter glow pool, and a fuller crackle.
    - **Tier 3 · Stone-Ring Hearth** — a rich hearth fire: layered dancing flames over a pulsing coal bed, frequent drifting embers, curling translucent smoke wisps, a lush wide golden glow that transforms the rooftop at Dusk and Night, and the richest crackle.
  - **Shelter (4 tiers: Ground Tarp → Patched Cloth Lean-to → Timber Shelter → Insulated Hut) — Context-Aware Rest & Sleep** — placed at any of 3 curated perimeter spots (*Back-Left Corner*, *Back-Center Wall*, *Front-Left Corner*) with **Flip (`↔`)** & **Move (`📍`)**:
    - During **Day** or **Dusk**, hovering reads **"Rest & read"** — resting (**📖 Rest & Read** in its menu) sits cross-legged reading an open book (`male-read` / `female-read`) right on the Ground Tarp or beside the Lean-to/Hut, restores **+25 Stamina**, and smoothly shifts the sky to the next phase over 1.4s.
    - During **Night**, hovering reads **"Sleep until morning"** — sleeping (**🌙 Sleep**) lays the sleeping bag atop the Ground Tarp or swaps into `prop-s1-leanto-sleep-male/female.webp` inside the Patched Cloth Lean-to in starry twilight, then wakes into **Day N+1 · Morning** (**65% T1 → 75% T2 → 90% T3 → 100% T4 Stamina**, +10% with *Warm Patchwork Sheets*, capped at 100; Strength `-10`, or `-5` in Insulated Hut). Each new morning the farm is ready to harvest and the rain barrel has refilled.
    - The Timber Shelter's hanging lantern glows at dusk and night; the Insulated Hut glows warmly from its **window and doorway lantern**.
  - **📦 Two kinds of boxes:**
    - **2 heavy wooden crates** (the broken crates and the weathered double crate) are part of the rooftop from the start. Rummage each once (search pose + rummage foley) for Timber, Scrap and Cloth; afterwards it stays put, opened and empty (the broken crates show a cleared sprite, the double crate a dusty, rummaged look), still solid scenery. Hovering it reads *"Empty wooden crate (needs an axe to break down — coming soon)"*. Wind never moves or replaces a crate — they're waiting for a future crafted axe.
    - **Light cardboard cartons** (three carton sprites; 1–2 on the roof at the start). Rummaging one gives Cloth and Scrap (sometimes a little Timber), then the emptied carton is carried off — it fades away and frees its floor. Windy nights blow fresh cartons in, up to **3 on the roof at once**.
  - **6 cleanable weed patches** — 3 weed species (grassy tufts, leafy brush, dandelion clusters), two of each; clearing each (leaf particles + snip foley) yields Seeds and Cloth.
  - **A fresh rooftop every run:** each new game rolls crates, cartons and weeds differently — shuffled art, gentle size variation (0.92–1.08×), perspective **`depthScale(y)`**, and random flips. All 6 initial and overnight Rain/Clear regrown weeds pick exclusively from the **13 hand-measured crack & parapet sockets**, while crates and cartons spawn and replenish strictly inside the **4 measured courtyard box zones** without overlapping fixed stations, stand spots, or each other. Older off-socket layouts are gently repaired on load.
  - **🌱 The rooftop renews overnight — each weather in its own way:**

    | Night's weather | What changes on the rooftop |
    |---|---|
    | ☀️ **Clear** | A gentle calm rhythm: **1** cleared weed patch sprouts back (if any were cleared). No boxes. |
    | 🌧️ **Rain** | **2–3** cleared weed patches sprout back (up to the 6-patch cap), and a built barrel collects +1 💧 that day. No boxes. |
    | 🍃 **Wind** | **1–2 fresh cardboard cartons** blow onto the roof by the edges (up to 3 cartons on the roof). No weeds, and never wooden crates. |

    Newcomers land at brand-new spots with fresh art, size and flip, using the same collision-safe placement as a fresh layout. They pop in as morning light fades up, and the morning toast says what happened (*"Day 4 · Morning — Soft rain filled the barrel and sprouted extra weeds overnight. …"*).
  - **Stairwell door** — hovering shows a *"Take the elevator"* label; clicking walks the traveler to the door and opens the **Elevator Floor Panel** (see the onboarding flow above). There is no hover outline on the rooftop door itself — the label is the cue.
- **🌦️ Live rooftop weather (Rain & Wind):** Day 1 is always clear; every morning after rolls **☀️ Clear**, **🌧️ Rain** or **🍃 Wind**. A small weather chip beside the ← Title button names today's weather, and hovering it explains what it does. Weather is always a gentle gift, never a hardship:

  | Weather | What you see & hear | What it does |
  |---|---|---|
  | ☀️ **Clear** | Calm skies | *"Calm skies over the rooftop"* — the calm rhythm (1 weed patch sprouts back) |
  | 🌧️ **Rain** | Soft, translucent slanted rain drifting down-left, tiny ripples spreading on the open concrete, and a cool misty overcast that blends into Day, Dusk and Night (rainy evenings stay warm-lit and cozy). A soothing patter with soft droplet taps — never harsh hiss. | *"Extra water from the barrel & faster weed growth"* — a built Rainwater Barrel collects **+1 💧** (*"Rain-filled — Collect"*), the night's cups still catch a little water, **2–3 weed patches** sprout back overnight (*"Soft rain filled the barrel and sprouted extra weeds overnight."*), and open-air fires (T1–T3) are doused while **Sheltered Hearth** (T4) stays lit & kindled. Rain never brings boxes. |
  | 🍃 **Wind** | Golden-sage dust motes and tiny tumbling leaves & petals sweeping across the rooftop in gentle gusts, with the weed patches swaying as each gust passes. Airy breeze swelling and fading, with the odd leaf rustle. | *"Fresh boxes blown onto the roof with bonus materials"* — **1–2 light cardboard cartons** blow in overnight (*"Gusty wind carried fresh boxes onto the roof overnight."*; up to 3 on the roof, never wooden crates, no weeds), open-air fires (T1–T3) blow out while **Sheltered Hearth** (T4) stays lit, and every box searched that day — carton or crate — gives **+1 bonus material** (shown as *"🍃 +1 🔩"* in the floating reward). |

  The weather sound is outdoors only: it fades out when you ride the lift down to the apartment floors and back in on the roof. Under Reduce Motion, rain keeps only its calm misty wash and wind shows a few still motes, with no swaying.
- **3-Phase Real-Time Day Cycle & Vitality (`Stamina` & `Strength`):**
  - A full day lasts **12 real-time minutes** (`240s` per phase: **Day** Full Sun → **Dusk** Sunset → **Night** Half Moon), paused whenever you're not on the rooftop (title, any apartment floor, lift rides and cutscenes), the tab is hidden, or Settings is open. Night holds calmly without harsh pass-outs until the player chooses to sleep.
  - **Stamina (`0–100`, restedness)** is gently spent by clearing weeds (`-6`), searching boxes (`-10`), and building station tiers (`-12`), and restored by resting, sleeping and cooking. *Mended Work Gloves* make weeds and boxes ~30% lighter (`-4` / `-7`); harvesting the farm and collecting rainwater are free.
  - **Strength (`0–100`, nourishment/resilience)** eases gently across phase shifts (`-8`, halved to `-4` with the *Quilted Cozy Cloak*) and overnight (`-10`, or `-5` in the Insulated Hut), non-lethal and zero-stress. Cooking at the grill is the main way to restore it.
  - Displayed in the bottom-left **Vitality Medallion** — a calm, Witcher 3–inspired antique-bronze bezel framing a recessed sky window: a radiant full sun on warm gold by Day, a big sunset sun dipping over a burnt-amber & rose horizon at Dusk, and a luminous half moon over a starry indigo sky at Night. A slim ring inside the bezel tracks the phase and a small **Day N** plaque sits dead-centre on top of the medallion. A slimmer smoked-glass capsule tucks behind the medallion's right half (no square corner peeking out) and holds the **Stamina** (sage-emerald) and **Strength** (hearth-amber) bars with `value/100` readouts. In the scene it's paired with **twinkling night stars**, **drifting warm fireflies**, and brighter fire pit / lantern glow pools at night.
- **Seven multi-tier stations, built directly in the scene (no bottom build bar or menu drawers):** Spend found materials straight on the rooftop via **contextual in-world prop menus**:
  - **Stage 2, Stage 3 & Stage 4 progression (`Restore Terrace`):** Completing the Stage 1 cleanup unlocks **Stage 2** (`terraceStage = 2`: stairwell **Rainwater Barrel** `Bucket Catch` → `Covered Barrel`, **Timber Shelter** → **Insulated Hut**, **Stone-Ring Hearth** → **Sheltered Hearth**, plus Floor 2). Completing all Stage 2 caps, all 6 non-Axe spots across Floors 1 & 2 (`completedEverSpots`), reaching **Day 5**, cleaning all courtyard weeds/cartons, and paying the Stage 3 restoration materials (`4🪵 2🔩 2🧵 2🌱`) unlocks **Stage 3** (`terraceStage = 3`: Rainwater Barrel **Guttered Rain Rig**, dedicated parapet **Herb Plantation**, dedicated stairwell-nook **Cooking Grill** T1–T3, and Floor 3). Completing all Stage 3 caps (Shelter T4, Hearth T4, Barrel T3, Farm T3, Grill T3), all 12 non-Axe spots across Floors 1–3 (`completedEverSpots`), reaching **Day 10**, cleaning all courtyard weeds/cartons, and paying Stage 4 materials (`6🪵 4🪨 4🔩 3🧵`) unlocks **Stage 4** (`terraceStage = 4`: shifts Shelter back/up along the left deck edge `{ x: 0.195, y: 0.675 }`, opens **Crafting Workbench**, **Sewing / Knitting Kit** + slots, **Hearth Kitchen** Grill T4, and Floor 4). Each transition plays a translucent blurred ~4s task timelapse over the live terrace and settles cleanly into a Clear morning reading calmly beside the Fire Pit.
  - **Empty build slots (`+`, Stage 4+)** — hovering reads *"Build here"*. Clicking opens a small menu above the slot listing flexible courtyard stations unlocked at **Stage 4+** (🧵 **Sewing / Knitting Kit**), each with its cost and dimmed if you can't afford it yet. Picking one walks the traveler to the slot, pays the materials and pops that station's first tier into that exact spot.
  - **Built stations & Crafted Axe** — wherever they were placed — clicking opens a compact frosted pill above the prop (`PropActionMenu`) titled with the station's current name. It holds the station's main action (**📖 Rest & Read** / **🌙 Sleep**, **🔥 Light** with its 🪵 cost or **🔥 Sit** + **Extinguish**, **🌱 Harvest +…** / *Growing — ready tomorrow*, **💧 Collect +…** / *Filling — ready tomorrow*, **🍳 Cook**, **🧵 Mend**, or **🔨 Craft Axe** `3🪵 3🔩 1🧵` on the Workbench). Once an Axe is crafted, searched wooden crates on the roof offer **🪓 Break Down** (`+3🪵 +1🔩`, clearing their spot permanently) and the 3 boarded doors on Floors 2 & 4 (`f2-boarded`, `f4-boarded`, `f4-boarded-studio`) unboard cleanly on click. Below the main action sits **Upgrade to {next tier name}** with the cost, dimmed with a *"Need … more"* hint when short. The menu closes with `Escape` or a click elsewhere.
  - **Maxed stations** with a single action (e.g. the Insulated Hut, Trellis Garden, Guttered Rain Rig, Hearth Kitchen, Sewing Table, or an unlit Sheltered Hearth) skip the menu and run their action directly on click.
  - Building walks the traveler over, plays soft mallet foley and a fitting flourish (wood knocks, stone clacks, water chimes, leafy sparkles, a fabric chime), deducts the materials and pops the new tier's art in. Built stations become solid scenery (colliders + Y-sorting).
  - Players see natural tier names (*Timber Shelter*, *Knitting Basket*); the `T1–T5` numbers in the table below are just design shorthand.

  | Station | Tiers (cost to build each) |
  |---|---|
  | 🛖 **Shelter** | Craft Ground Tarp `2🧵 1🪵` → Patched Cloth Lean-to `2🪵 2🧵` → *(Stage 2+)* Timber Shelter `3🪵 2🧵` → Insulated Hut `4🪵 2🔩 2🪨` |
  | 🔥 **Fire Pit** | T1 Twig Fire Pit *(start)* → T2 Stacked Logs `2🪵` → *(Stage 2+)* Stone-Ring Hearth `2🪵 1🔩 2🪨` → Sheltered Hearth `3🪵 2🔩 3🪨` |
  | 💧 **Rainwater Barrel** | *(Stage 2+ stairwell corner)* T1 Bucket Catch `1🪵 1🧵` → T2 Covered Barrel `2🪵 2🔩` → *(Stage 3+)* T3 Guttered Rain Rig `3🪵 2🔩 2🪨` |
  | 🌱 **Farm** | *(Stage 3+ back-left parapet)* T1 Seedling Crate `1🪵 1🌱` → T2 Herb Planter `2🪵 2🌱` → T3 Trellis Garden `3🪵 2🔩 2🌱` |
  | 🍳 **Cooking Grill** | *(Stage 3+ stairwell nook)* T1 Grill Rack `1🔩 1🪨` → T2 Camp Grill `2🔩 2🪨` → T3 Grill Counter `2🪵 2🪨 1🔩` → *(Stage 4+)* T4 Hearth Kitchen `4🪵 2🔩 2🪨` |
  | 🔨 **Crafting Workbench** | *(Stage 4+ front-left deck)* T1 Single-Crate Scrap Spot `2🪵 1🔩` → T2 Two-Crate Plank Bench `3🪵 1🔩` → T3 Salvaged Tool Table `4🪵 2🔩 1🪨` → T4 Tinker's Workbench `5🪵 3🔩 2🧵` *(unlocks Axe crafting)* |
  | 🧵 **Sewing / Knitting Kit** | *(Stage 4+ slot)* T1 Needle & Thread `1🧵` → T2 Patch Scraps `2🧵` → T3 Knitting Basket `2🪵 2🧵` → T4 Mending Bench `3🪵 2🧵 1🔩` → T5 Sewing Table `4🪵 3🧵 2🔩` |

  These stations are separate from the paused 10 macro upgrades: they don't yet raise the Cozy Index or count toward milestone unlocks.
- **The Vitality & Crafting loop:**
  - **🌱 Farm harvest** — **Harvest** from the farm's menu (or click it directly once maxed): the traveler walks over and gathers with a soft rustle for **+1 / +2 / +3 🍅 Food** by tier (plus **+1 🌱 Seed** from T2). Then it reads *"Growing — ready tomorrow"* until the next morning.
  - **💧 Rainwater** — **Collect** from the barrel for **+1 / +2 / +3 💧 Water** by tier with a splash chime; it refills each morning (*"Filling — ready tomorrow"*).
  - **🍳 Cooking** — **Cook** at the built grill to open a small frosted **Cooking** popover. Recipes unlock by grill tier; cooking uses the ingredients, restores Stamina & Strength at once (capped at 100), and fills the air with a gentle sizzle, rising steam and floating feedback:

    | Recipe | Grill | Ingredients | Restores |
    |---|---|---|---|
    | 💧 Cool Rainwater | T1 | `1💧` | +10 ⚡ · +5 ❤️ |
    | 🌰 Toasted Seeds | T1 · needs a lit fire | `1🌱` | +15 ❤️ |
    | 🍵 Warm Herbal Tea | T2 · needs a lit fire | `1🍅 1💧` | +30 ⚡ · +10 ❤️ |
    | 🍲 Rooftop Veggie Stew | T3 | `2🍅 1💧` | +15 ⚡ · +45 ❤️ |
    | 🥘 Hearth Spiced Feast | T4 | `2🍅 1🌱 1💧` | +40 ⚡ · +65 ❤️ |

  - **🧵 Mending** — **Mend** at the built sewing kit to open a **Mending** popover of permanent cozy perks (each crafted once, with a soft fabric chime):
    - 🛏️ **Warm Patchwork Sheets** *(T1, `2🧵`)* — +10% Stamina when you sleep.
    - 🧤 **Mended Work Gloves** *(T3, `2🧵 1🔩`)* — clearing weeds & searching boxes costs ~30% less Stamina.
    - 🧥 **Quilted Cozy Cloak** *(T5, `4🧵 1🪵`)* — halves Strength drift as the day turns *(and lays the groundwork for future traveler clothing sprites)*.
  - Popovers explain anything that's missing. Locked rows show 🔒 with the station tier they need by name (*"Needs Grill Counter"*, *"Needs Knitting Basket"*), alongside *"Light the fire pit first"* and *"Need 2 🍅 more"*. They close with `Escape` or a click elsewhere.
- **Found Materials Pouch:** A minimal, centered pouch showing all **7 resources — 🪵 Timber · 🧵 Cloth · 🌱 Seeds · 💧 Water · 🔩 Scrap · 🪨 Stone · 🍅 Food** — compact enough for small windows, each pulsing when it grows and naming itself in a small parchment tooltip on hover or keyboard focus.
- **🧪 Generous test supplies (temporary):** While the stations are being tuned, every freshly claimed shelter starts with a generous pool (`50🪵 22🧵 10🌱 8💧 25🔩 18🪨 6🍅`). Together with the rooftop's boxes and weeds, that's enough to try every station tier, Axe crafting, every recipe and every mending perk right away. It's behind a clearly marked `TEST_MODE_GENEROUS_START` switch, and scarcity will be tuned once downstairs scavenging arrives.
- **Persistence:** Fire state, every station's tier, **which station stands in which build slot**, today's farm/barrel readiness, crafted perks, the box & weed layout (including overnight regrowth and wind-blown cartons), opened crates and cleared weeds are remembered between visits. Older rooftops migrate gently: earlier one-off builds become Tier 2 of their station, stations built before slots were flexible keep their original spots, props overlapping the recomposed stations are nudged clear, and boxes from before crates & cartons split are sorted by their art (crates stay crates; an already-searched parcel has simply been carried off). Claiming a new shelter or resetting starts the Terrace fresh with a new layout and four empty slots.

---

## 7 Core Resources

| Resource | Emoji | Cozy Day 1 Amount* | Where it comes from on the Terrace today |
|----------|-------|-------------------|-----------------------------|
| Timber | 🪵 | 4 | ✅ Boxes |
| Cloth | 🧵 | 2 | ✅ Boxes & weeds |
| Seeds | 🌱 | 1 | ✅ Weeds, Farm T2+ |
| Water | 💧 | 5 | ✅ Rainwater barrel |
| Scrap | 🔩 | 3 | ✅ Boxes |
| Stone | 🪨 | 2 | — (downstairs, later) |
| Food | 🍅 | 0 | ✅ Farm harvest |

\* Normal Day 1 amounts (Challenge: ~60%, never below 1 of anything stocked; Food always starts at 0). While `TEST_MODE_GENEROUS_START` is on, fresh runs use the generous test pool instead. Saves and backups from before Food existed load with `0 🍅`.

---

## Day 1 Survival Kit

Canvas Tarp ⛺, Bedroll & Pack 🎒, Pocket Stove 🔥, Multi-Tool 🛠️, Field Journal 📓 — each with a short note on how it helps. *(The Survival Kit drawer is part of the paused M1 UI; the kit data is kept for a future in-scene presentation.)*

---

## Paused M1 Systems (Implemented, Dormant)

These systems are fully implemented and unit-tested in the game engine, but their drawer UI is **not mounted** in the current shelter screen. They are the reference rules we will reshape into in-scene interactions.

### Daily Rhythm & Building

- **Time of day:** Morning → Afternoon → Dusk → Night, each with its own lighting on the painted shelter. *(Superseded in play by the live 3-phase Day → Dusk → Night cycle; the 4-step `timeOfDay` is still saved and mapped from the phase for older saves.)*
- **Rest & Sleep:** resting moves to the next phase and restores a little energy; sleeping at night starts the next day fully rested. *(Superseded: resting and sleeping now happen at the rooftop shelter and use Stamina & Strength instead of energy.)*
- **Energy:** building takes effort (15–40 energy); when tired, simply rest. *(Dormant — the live loop uses Stamina.)*
- **10 macro upgrades** across Shell, Dividers, Expansions and Curated Slots. Pitching & patching the canvas tarp is Shell · Tier 1. Each upgrade adds to the **Cozy Index** (0–100) and visibly warms the scene. *(Dormant — the in-scene multi-tier stations don't feed the Cozy Index yet.)*
- **Lantern:** at dusk the old lantern can be lit with the pocket stove — it glows every evening after. *(Dormant; the Timber Shelter and Insulated Hut lanterns glow on their own at dusk and night.)*
- **Milestones:** surviving days and completing upgrades unlock new shelters permanently (kept even when you start a new camp). Days survived **are earned again** now that sleeping advances the day. Upgrade- and expansion-based milestones can't be earned until the macro upgrades return, and every non-Terrace shelter currently shows as locked or "Coming soon" anyway.

### Scavenging, Weather & Valley Relics

- **Surface scavenging (morning & afternoon):** short trips to four nearby spots — the **Overgrown Highway** (scrap, cloth), **Fallen Pine Grove** (timber, seeds), **Crumbling Stone Creek** (stone, water) and **Shattered Greenhouse** (seeds, cloth, scrap). A trip spends energy and one part of the day, always brings something home, and comes back with a small warm story. A cozier shelter (every 25 Cozy Index) means an extra find on each trip.
- **Valley Relics:** now and then a trip turns up a keepsake left by earlier travelers — a *Faded Postcard*, a *Weather Station Log*, a *Cracked Cassette*… Each is tucked into the **Field Journal** to re-read any time.
- **Gentle daily weather:** now live on the rooftop as **Clear**, **Rain** and **Wind** (see *Live rooftop weather* above), and Rain still fills a few cups of free water (more with a rain collector). *(The earlier valley design had Breezy days and rare Dust Squalls that closed morning scavenging; they were folded into Wind, and older saves with them load as Wind.)*

## ☀️ Cozy vs. ⛰️ Challenge

Both modes keep the promise: **zero permadeath, zero raids, zero time pressure**.

| | Cozy | Challenge |
|---|---|---|
| Arrive with | Full Day 1 materials | ~60% (still enough to pitch the tarp) |
| Scavenging trip *(paused)* | ⚡25, generous finds | ⚡35, slightly tighter finds |
| Weather | Mostly clear, with rain and wind | A little more rain and wind |

---

## Art & Audio Direction

- **Visual style:** Lightweight layered flat-painterly 2D (gouache-inspired). WebP backgrounds, stage backdrops, cutscene plates, character pose sprites, and interactive prop sprites organized under `public/source/`. Target <5 MB initial browser payload. Interactive stages stay locked to their painted floor on any landscape window shape (16:9, 4:3 tablets, landscape phones or ultrawide), and never crop away anything you can interact with: the framing slides toward the action, and on unusually narrow screens the painting sits inside a soft, blurred copy of itself instead of hiding the stairwell door or the shelter off-screen.
- **Platforms:** desktop web browsers first; tablets and phones are supported **in landscape** (taps work like clicks, with comfortable tap areas). Portrait orientation is intentionally not a supported layout.
- **Every screen, every size:** from landscape phones (address bars and notches included) through tablets and laptops to 1440p and ultrawide monitors, the whole game is proportional. The HUD — ← Title and weather, the Found Materials Pouch, Settings, the Vitality medallion — tightens on short phones and grows on big monitors, staying close to the scene on ultrawides. Menus, toasts and labels stay readable, menus stay pinned to their prop while the window is resized, and every puzzle card, panel and dialog fits on screen with its buttons in view (side-by-side layouts on short screens). Lift rides are framed exactly like the floors they leave.
- **Refresh-safe:** refreshing the page brings you back to exactly where you were (the rooftop, a floor, or the destination of a lift ride mid-way); opening the game again later starts at the Title with **Continue**.
- **Brand:** A painted ivy-and-lantern **wordmark** (`public/source/ui/logo-title.webp`) on the Title Screen, and a round **lantern emblem** (`logo-emblem.webp`) used as the About crest, the shelter HUD badge and the loading emblem. Browser tab icon: `favicon.png`; home-screen icon: `apple-touch-icon.png`.
- **About & copy:** Player-facing and warm — a short story intro, three "How to play" tips, and a quiet `One Warm Spot · v0.1` footer. No technical wording.
- **Comfort & accessibility:** **Reduce Motion** (Settings) calms camera zoom, elevator shake, particles, fire flicker and UI animations: steady fire glow with no sparks or smoke, still fireflies and stars, no leaf bursts, reward text that fades in place, no prop hover lift, no pouch bounce, calm fades instead of push-ins and door slides in both lift rides, and instant sky/HUD transitions.
- **Backups:** Export / Load Backup saves a single `.json` with the whole run — day, vitality, all 7 materials, milestone stats **and the Terrace rooftop** (every station tier and its build slot, farm/barrel readiness, crafted perks, fire, layout, opened crates, cleared weeds). Older backups still load: missing Food becomes 0, earlier one-off builds become Tier 2 stations, stations from before flexible slots keep their original spots, boxes from before crates & cartons split are sorted by their art, and a backup without rooftop details starts the Terrace fresh.
- **Characters:** Understated, faceless 3/4-view travelers in ragged earthy gear, painted to match the backdrops.
- **Audio:** Menu music tries an optional `public/source/audio/music-menu.mp3`; since that file isn't shipped yet, the **procedural warm-pad chord loop** is what currently plays. Procedurally synthesized UI and in-shelter foley (hover, click, claim, locked, footstep, fire ignition + looping campfire crackle that grows fuller with each fire pit tier, fire extinguish hiss, box rummage, weed snip, bedroll sleep, rest chime, building mallet taps, log-stacking knocks, hearth stone clacks, rain-barrel water-drop chimes, farm harvest rustle, grill sizzle & kettle, sewing fabric chime, and the Terrace lift's low hum, door slides, floor-tick relay clicks and brass arrival ding) using Web Audio API — 0 KB. Per-shelter **musical** ambience — soft pitched voices and spaced organic micro-events rather than noise hiss (terrace birdsong & bamboo chimes, pipe drips in a hollow hum, treehouse marimba & creaks, country-house pentatonic chimes, farmhouse barn creaks, cave echo pings, bunker room tone & relay ticks, beachhouse rolling surf, island lapping shore & pine harmonic). Plays on hover, softly while in the shelter, and as a faint birdsong drifting into the apartment floors downstairs.

---

## 🗺️ Design Roadmap (Next Up)

- **🔥 Wood-Burning Fire Mechanic (next step):** Lighting the fire already burns 1 Timber; next, a lit campfire should slowly consume more **Timber** over time, turning the extinguish toggle into a meaningful, cozy resource choice (keep warm and bright, or save wood for building).
- **🚪 Beyond-the-Roof Gathering:** The old elevator already reaches four explorable apartment floors whose scavenging spots glow and say *"scavenging puzzle coming soon"*. Next, open those spots into cozy mini-puzzles (see [Downstairs Scavenging & Cozy Mini-Game Puzzles](#downstairs-scavenging--cozy-mini-game-puzzles-planned) below; Floor 3's fuse box is already live with Connect the Wires, Tic-Tac-Toe and Dots & Lines guard many doors and containers, and Find the Object, Jigsaw, Safe Dial and Hit the Nail are built and only need wiring) to gather extra materials (the rooftop itself already renews a little each night). Once that lands, switch off `TEST_MODE_GENEROUS_START` and tune scarcity.
- **📦 More Prop Variety:** A dedicated **lit fire-pit sprite**, plus an opened variant for the weathered double crate.
- **🪓 Crafted Axe (Live in Stage 4):** Craft the Axe (`3🪵 3🔩 1🧵`) on the Stage 4 Workbench to break down searched rooftop wooden crates (`+3🪵 +1🔩`, permanently clearing them) and unboard the 3 boarded doors on Floors 2 & 4.
- **🛠️ More In-Scene Visual Upgrades:** Beyond the six multi-tier stations — repairing the parapet walls, string lights, and other new **anchor spots**.
- **👕 Traveler Clothing Progression:** Start in ragged earthy traveler gear and unlock cleaner, warmer, cozier outfits as the shelter improves — the *Quilted Cozy Cloak* perk is the first hook for a Tier 2 outfit sprite.
- **🌅 Full Time-of-Day Scenes & More Arrival Vignettes:** Dedicated **Morning / Afternoon / Evening / Night** painted backdrops (and time-specific props) instead of tint-only lighting, plus per-shelter intro vignettes for the other 8 shelters (the Terrace lift ride is the template).
- **🏠 More Interactive Shelters:** Bring the remaining 8 shelters to life with their own scene configs, props, hotspots and buildables.
- **🌱 Richer Rooftop Regrowth:** Build on the weather-driven renewal — seasonal sprouts, the odd wind-blown debris pile, or regrowth that slows as the shelter gets tidier.

### Downstairs Scavenging & Cozy Mini-Game Puzzles (Planned)

*Builds on the shipped elevator and its four explorable floors. Every non-lift spot glows; most still say "scavenging puzzle coming soon": the lobby's Apartment 1A, Apartment 1B and side doorway; Floor 2's cupboard, boarded doorway, Room 2A and Door 2B; Floor 3's unhinged door, Door 3A and locker; Floor 4's splintered doorway, Hallway 4A, boarded studio doors, steamer trunk and bookshelf. Floor 3's sparking fuse box is already live (Connect the Wires, below). These become the entrances and spots described below.*

- **Core concept:** Entering a downstairs apartment opens one of 20 painted, furnished rooms (40 unique layouts with mirroring) featuring 4–5 softly glowing furniture hotspots — a **safe**, a **stove**, a **wardrobe**, a **desk**, a **bookshelf** and similar. ✅ *All 20 painted rooms, horizontal mirroring, hotspot glows/motes, walking traveler poses, and all 7 mini-games are live.*
- **Interactive mini-games:** Clicking a scavenging spot opens a short, zero-stress puzzle. Solving it unlocks resources (🪵 Timber, 🔩 Scrap (metal scrap), 🧵 Cloth, 🪨 Stone, 🌱 Seeds, 🍅 Food) or, now and then, a **Found Traveler Diary Page** (see the parked scrapbook idea in the backlog). Planned puzzle types:
  1. **Find the Object** — a hidden-object search through a cluttered drawer, cupboard or the space under a bed. ✅ *Built and ready to wire (not on a hotspot yet):* a **Rummage Pile** — a recessed wooden drawer heaped with hand-inked salvage, freshly jumbled every time. Eighteen everyday items can turn up: *Spool of Thread, Seed Packet, Brass Key, Copper Coil, Matchbox, Tin Mug, Wooden Spoon, Glass Jar, Rusty Bolt, Pinecone, Folded Rag, Old Button, Twine Ball, Small Wrench, Dried Leaf, Cork Bottle, Cloth Patch* and *Iron Nail*, all drawn in code in the game's muted palette (no image files). A checklist beside the drawer shows little pictures of what to find. **Drag** clutter out of the way, or just **tap** it and it scoots aside toward the nearest edge, with a soft rummaging sound. Tap a listed item and it pops out of the pile with a golden glint and a chime and is ticked off in sage. **Cozy** hides 3 items under a light scatter of 13 others and has a **Hint** button that rings one of them in gold for a moment; **Challenge** is a much bigger search: 5 items buried under a heap of 30 more steeply tilted pieces, each target with 3–4 pieces sitting almost right on top of it, and no hint. Nothing in the pile is ever a look-alike of something on the list. *"Found everything!"* offers **Play Again** (a fresh pile) or **Continue**; × / Escape step away at any time.
  2. **Jigsaw Puzzle** — piecing together a torn note, a map, or a jammed cover panel. ✅ *Built and ready to wire (not on a hotspot yet):* a warm painting is cut into real interlocking pieces — **3×3 (9 pieces) in Cozy**, **4×4 (16 pieces) in Challenge** — and rebuilt on a recessed parchment board framed in dark wood, with the shuffled pieces waiting in a wooden tray beside it. Drag a piece onto the board, or tap a piece and then tap its spot (comfortable with mouse or touch). A piece only settles into its own spot, with a soft golden shimmer and a wooden click; anywhere else it gently shakes back to the tray (*"Not quite there — try another spot"*), and placed pieces stay put. Cozy also has a **Peek** toggle that shows a faint ghost of the finished painting underneath. The last piece reveals the whole painting, seamless and glowing (*"Piece by piece — complete!"*), with **Play Again** (a painting you haven't seen yet) or **Continue**; × / Escape step away at any time. Paintings (`public/source/jigsaw/`, 640×640 each), loaded one at a time only when a puzzle opens:
     - *Overgrown Craters*, *Faded Letter*, *Twilight Campfire*, *Hand in Hand*, *Sunlit Bedroom*, *Stopped Clock*, *Old Road Map*, *Quiet Radio*, *Windowsill Garden*, *Stargazing Rooftop*, *Rusted Bicycle*, *Mossy Bookshelf*, *Willow Bridge*, *Afternoon Tea*, *Glass Conservatory*;
     - plus four centre-cropped shelter scenes for variety: *Old Apartment Terrace*, *Quiet Valley*, *Abandoned Treehouse*, *Giant Storm Pipe*.
  3. **Tic-Tac-Toe** — a quick, playful board or latch mini-game. ✅ *Built and ready to wire (not on a hotspot yet):* you are a dusty-terracotta **X** on a carved-wood board with parchment squares, against a muted-sage **O**. You always start. The opponent follows the shelter's mode — **Cozy** plays casually (mostly random squares, only now and then taking a win or blocking you), **Challenge** plays sharp (always wins or blocks when it can, otherwise perfect play, with a small chance early on of a weaker square so a clever player can still set up a winning fork). A soft golden stroke marks the winning line; you can **Play Again** or **Continue**, and × / Escape step away at any time.
  4. **Dots & Lines** — classic Dots and Boxes. ✅ *Built and ready to wire (not on a hotspot yet):* you and the camp take turns drawing hand-inked lines between neighbouring dots on a parchment grid. Draw the fourth side of a box and it's yours, marked with an **X** and a soft wash (dusty terracotta for you, muted sage **O** for the camp), and you go again — *"Extra turn!"*. Every gap between two dots has a big, forgiving tap area with a dotted ink preview. **Cozy** is a 4×4-dot board (9 boxes, so never a tie) against a relaxed opponent that often leaves free boxes and now and then opens a whole chain for you to sweep; **Challenge** is a 5×5-dot board (16 boxes) against a tactical one that always takes a free box, avoids handing you any, and when it must, gives away the smallest chain it can. When the camp strings boxes together, its lines appear one at a time so you can follow the chain. The header keeps score (*You 3 · 1 Camp*); finishing offers **Play Again** or **Continue**, and × / Escape step away at any time.
  5. **Connect the Wires** — ✅ *Built and **live on Floor 3's Sparking Fuse Box**, our first live downstairs puzzle.* The fuse box opens as a weathered steel junction box framed in bronze, with brass terminal posts down both sides. Each wire has a muted insulation colour *and* a shape badge (colour-blind friendly), and the right-hand terminals are shuffled so every wire has to cross the box. **Cozy** has 4 wires (terracotta ●, sage ▲, ochre ■, slate ◆); **Challenge** has 6 (adding plum ★ and teal ✚).
     - **Playing:** drag a wire across the box and it follows as a gently sagging cord, or tap a wire and then its matching terminal (Enter / Space work too). A right match snaps in with a brass glint and a chime, and both of its little status lights glow green; a wrong one springs back with a soft muted note.
     - **Finishing:** when every wire is joined the box powers up with a warm glow and *"Wiring restored!"*; **Continue** finishes, and × / Escape step away at any time without losing anything.
     - **The repair:** the fuse box stops sparking for good, its label becomes *"Repaired Fuse Box"*, and you salvage **+3 🔩 Metal Scrap** (*"Fuse box repaired! Salvaged +3 Metal Scrap."*). Clicking it again just hums (*"The wiring hums quietly—already repaired."*). Each run's fuse box can be repaired, and paid out, once.
  6. **Safe Dial** — ✅ *Built and ready to wire (a natural fit for the study's old safe):* a weathered antique-brass combination dial (0–39) on dark slate steel, with three tumbler pins along the top and an arrow showing which way to turn (*↻ Clockwise* / *↺ Counter-clockwise*, alternating for each tumbler). Turn it by dragging around the dial, holding the ↺ / ↻ buttons, or with ← / → (A / D), and lock in with **Set** (Space / Enter). It's a **listening** puzzle: every notch gives a crisp mechanical tick, the tick deepens as you near the number, and a heavy **clunk** means the tumbler has caught. For anyone playing muted or quietly, the catch also makes the dial give a tiny shiver and a warm glint. **Cozy** catches within 2 notches of the number, shows the cue clearly, and a wrong Set just gives a gentle hint (*"So close…"*); **Challenge** catches only within 1 notch, keeps the visual cue very faint so listening matters, and allows **3 wrong Sets** before the dial jams. Opening all three tumblers lights every pin green with a warm latch chime: *"Safe unlocked!"*.
  7. **Hit the Nail** — ✅ *Built and ready to wire (repair spots such as a loose board or a wobbly table):* a weathered plank with **3 rusty nails** and a hand-drawn iron hammer poised over the first one. Below it a brass pointer sweeps back and forth across a timing bar with a green sweet spot. Click or tap the board, press **Strike**, or press Space / Enter to swing. In the green: a metallic *clang* and a wood thud, a puff of dust, and the nail is driven flush; the hammer and a freshly placed green zone move on to the next nail. Outside it: a dull *tink*, the nail rattles, and a hint says *"Too early"* or *"Too late"*. **Cozy** has a wide green zone, a calm steady pointer and unlimited swings; **Challenge** has a narrow zone, a quicker pointer on nails 2 and 3, and **3 misses** allowed. Driving all three plays a warm finishing chord: *"Secured!"*.
  - More puzzle types can be added as new rooms and shelters arrive.
- **Shared mini-game shape:** every puzzle takes the shelter's mode (Cozy / Challenge sets its difficulty) and reports how it ended — a win, a draw, a loss, or cancelled — so the hotspot that opened it can decide the reward. Closing a puzzle (× / Escape) mid-game simply steps away; once it's over, closing counts the same as **Continue**, so a win is never lost and a once-a-day loss can't be dodged. **Seven mini-games are built** — Connect the Wires, Tic-Tac-Toe, Dots & Lines, Jigsaw Puzzle, Find the Object, Safe Dial and Hit the Nail. **Connect the Wires, Tic-Tac-Toe, and Dots & Lines are live across Floors 1–4** (with boarded doors gated behind the future Axe, and Floor 4's Bookshelf reserved for Jigsaw); **Find the Object**, **Jigsaw Puzzle**, **Safe Dial** and **Hit the Nail** are built and ready to wire next (rooms' furniture is the natural home for them).
- **The cozy guarantee holds:** mini-games should feel relaxing and rewarding — no punishing timers, no harsh failure states, and always a gentle way to try again or step away.
- **Why it matters:** this is the planned main source of 🪨 Stone and extra materials. It's what lets `TEST_MODE_GENEROUS_START` be switched off and Day 1 scarcity be tuned.

### ✅ Shipped from the roadmap (Terrace v2)

- Rooftop **stairwell/lift entrance** stage with the traveler arriving through its door, and the **shabby cloth lean-to** beside the fire pit as the sleeping spot.
- **Single / double box** sprites (now the double wooden crate and the legacy parcel), three **cardboard carton** sprites and a **third weed species**, so no two gathering spots look alike.
- First **in-scene visual upgrades**: reinforce the cloth lean-to into a timber shelter, a raised herb planter, and a rain barrel.
- **Terrace arrival vignette**: the 3-beat lobby → lift ride → doors-open-to-sunlight elevator cutscene, ending in a calm stroll out of the stairwell.
- **New day rhythm**: the real-time Day → Dusk → Night cycle, with resting and sleeping at the shelter advancing the day and milestone unlocks.
- **3-tier fire pit** (twigs → stacked logs → stone-ring hearth) with fire, glow and crackle that grow each tier.
- **Randomized box & weed layout** per run, hugging the rooftop perimeter.
- **Composed Terrace layout:** three zones against the brick walls — a **Living & Mending nook** on the back-left parapet, the **Central Hearth**, and a **Cooking & Utility line** on the back-right parapet by the stairwell — keeping the middle of the rooftop open.
- **🧰 Flexible Predefined Build Slots:** four curated `+` spots where the player chooses which of the farm, barrel, grill and sewing kit to build (each placed once); older saves keep their original layout.
- **🌱 Rooftop regrowth:** cleared weeds sprout back overnight at new spots.
- **📦 Wooden crates vs. cardboard cartons:** 2 heavy wooden crates stay on the roof once opened (waiting for a future axe), while light cardboard cartons are carried off once searched and blown back in by the wind.
- **Core Vitality & Multi-Tier Progression loop:** 🍅 Food as the 7th resource; six multi-tier stations (Shelter, Fire Pit, Farm, Rainwater Barrel, Cooking Grill, Sewing Kit); daily harvest & rainwater; grill cooking that restores Stamina & Strength; mending perks; shelter-tier sleep comfort; firewood cost to light the fire.
- **In-world station menus:** the bottom build bar replaced by contextual menus above each station (main action + *Upgrade to …*), natural tier names everywhere players look, and pouch tooltips.
- **Ride down to the lobby:** the reverse lift vignette (rooftop → R…1 → lobby) ending in an interactive ground-floor lobby — glowing *"Coming soon"* apartment doors and the lift back up.
- **🛗 The old elevator & four apartment floors:** a brass Elevator Floor Panel (R, 4, 3, 2, 1) on the rooftop door and every floor's lift; rides between any two stops that scale with distance and open on the destination's own painting; Floors 2–4 painted and explorable alongside the lobby, with glowing scavenging spots ready for the mini-games.
- **🔌 First live downstairs puzzle — Floor 3's fuse box:** Connect the Wires repairs the Sparking Fuse Box (sparks go quiet, +3 🔩 Metal Scrap, remembered for the rest of the run and kept in backups).
- **🌦️ Live rooftop weather:** Rain (slanted streaks, floor ripples, misty overcast, patter; +1 barrel water, 2–3 weeds regrow) and Wind (dust motes, tumbling leaves, swaying weeds, gusts; 1–2 cardboard cartons blown in, +1 box material), each with its own distinct overnight effect, and a weather chip in the shelter header.
- **🚪 Apartment room interiors:** opened apartment doors lead into **20 fully painted furnished rooms** (5 each of Bedrooms, Kitchens, Living Rooms, and Studies — 40 unique layouts via 50% horizontal mirroring), with soft warm radial glow & shimmer motes on unsearched furniture, angled window sunbeams, window dust, gentle parallax, day/dusk/night & weather light, and a muffled room tone — remembered until the wind slams the door shut.
- **📐 Fully responsive:** one proportional layout from landscape phones to ultrawide monitors (see Art & Audio Direction → Every screen, every size).
- **✨ Storybook UI & Scene Polish:** Tic-Tac-Toe, Dots & Lines, Title wordmark stability, matching elevator floor stop names, seam-free lift doors, warm-sepia scene crossfades, feathered rooftop sky blending, two-layer floor contact shadows with phase lighting harmony, angled room sunbeams & entry banners, soft radial door cues with touch tap-to-reveal, compact downstairs Material Pouch, and floating reward/build callouts.
- **🧳 In-Room Walking Traveler & All 7 Mini-Games Live:** entering any opened room spawns your Male or Female traveler on the open front floor strip (`walk-1..4`, footsteps, anatomical pose scaling); clicking furniture walks the traveler smoothly to `standX` into `peek`, `search`, `reach`, or `fix` pose and launches Safe Dial, Hit the Nail, Find the Object, Jigsaw, Connect the Wires, Dots & Lines, or Tic-Tac-Toe with persisted searched/daily-lock state and overnight wind reset cleanup.
- **🖐️ First-Person Mini-Game Close-Ups (`public/source/ui/hands/`):** all 7 scavenging mini-games pair tactile surface upgrades (dark chalk-slate plates on Tic-Tac-Toe / Dots & Lines, weathered tabletop Jigsaw board) with painted first-person gouache traveler hands (`hand-hammer`, `hand-dial`, `hand-pinch`, `hand-chalk`, `hand-rummage`) anchored cleanly from the stage edges with sepia drop shadows and Reduce Motion support.

---

## Future / Backlog Ideas

- 🪓 **Crafted Axe — manually chop searched wooden crates for extra Timber** (and finally clear their spot on the roof).
- ❄️ **Cold weather** *(next weather type)* — crisp, pale-blue frosty mornings with drifting flakes or breath-mist and a hushed soundscape. Gameplay idea: a lit fire pit matters more (sitting by it restores a little extra, Strength eases faster away from it, warm sheets and the cozy cloak shine), always gentle and never punishing. Possibly paired with seasons.
- Seasonal lighting shifts (and seasons cycling the weather odds)
- Multi-day scavenging expeditions to farther zones
- Radio signals & visitor events
- Optional `.webm` animated shelter backgrounds
- V2 outpost network (multiple shelters connected)
- Journal / quest log with hand-drawn illustrations
- 📔 **Found Traveler Diary Pages / Two-Tab Cozy Scrapbook** *(parked story idea)* — torn diary pages left by earlier travelers turn up while exploring, gently telling their story; they're kept in a cozy two-tab scrapbook alongside your own keepsakes.
- Sound: ambient day/night cycle
